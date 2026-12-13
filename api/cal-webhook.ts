import { z } from 'zod';
import { hasActiveAdsReceipt } from '../lib/consent-store';
import { sendGoogleConversion } from '../lib/conversions/google';
import { sendMetaConversion } from '../lib/conversions/meta';
import { readBodyWithLimit } from '../lib/network';
import { getRedisClient, type RedisClientLike } from '../lib/redis-client';
import { isSafeTrackingValue } from '../utils/piiRedaction';

const booking = z.object({
  createdAt: z.iso.datetime({ offset: true }),
  payload: z.object({
    uid: z.string().regex(/^[\w-]{6,100}$/),
    eventTypeId: z.number().int().positive(),
    price: z.number().int().optional(),
    currency: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).nullish(),
  }),
});

function response(status: number, code: string) {
  return Response.json({ ok: status < 400, code }, { status });
}

async function authenticated(body: Uint8Array<ArrayBuffer>, hex: string, secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(hex)) return false;
  const signature = Uint8Array.from(hex.match(/../g)!, pair => parseInt(pair, 16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, signature, body);
}

// A successful provider survives retries of the other one. If the worker
// stops after sending, the same transaction/event ID is used on retry.
async function deliver(redis: RedisClientLike, key: string, send: () => Promise<{ success: boolean }>) {
  if (!await redis.set(key, 'pending', { nx: true, ex: 60 })) {
    return (await redis.mget(key))[0] === 'sent';
  }
  if (!(await send()).success) {
    await redis.del(key);
    return false;
  }
  return Boolean(await redis.set(key, 'sent', { ex: 7 * 86400 }));
}

function campaignValue(value: unknown) {
  return typeof value === 'string' && /^[\p{L}\p{N}_. +~-]{1,128}$/u.test(value)
    && isSafeTrackingValue(value) ? value : undefined;
}

function clickId(value: unknown) {
  return typeof value === 'string' && /^[\w-]{1,255}$/.test(value) && isSafeTrackingValue(value)
    ? value : undefined;
}

function identifier(value: unknown, pattern: RegExp) {
  return typeof value === 'string' && pattern.test(value) ? value : undefined;
}

async function dispatch({ createdAt, payload }: z.infer<typeof booking>, value: number) {
  const m = payload.metadata ?? {};
  // Metadata can be supplied by the visitor, even on a signed booking.
  const cid = identifier(m.cid, /^\d{1,20}\.\d{1,15}$/);
  const ads = typeof m.ads_receipt === 'string' && await hasActiveAdsReceipt(m.ads_receipt);
  const fbp = ads ? identifier(m.fbp, /^fb\.\d\.\d{10,13}\.\d{1,20}$/) : undefined;
  const fbc = ads ? identifier(m.fbc, /^fb\.\d\.\d{10,13}\.[\w-]{1,255}$/) : undefined;
  const fbclid = ads ? clickId(m.fbclid) : undefined;
  if (!cid && !fbp && !fbc && !fbclid) return response(200, 'NO_ATTRIBUTION');

  const redis = await getRedisClient();
  if (!redis) return response(503, 'STORE_UNAVAILABLE');
  const common = { currency: 'BRL', value };
  const results = await Promise.allSettled([
    cid && deliver(redis, `cal:ga4:${payload.uid}`, () => sendGoogleConversion('purchase', {
      ...common, clientId: cid, sessionId: identifier(m.sid, /^\d{1,15}$/),
      transactionId: `cal_${payload.uid}`,
      gclid: ads ? clickId(m.gclid) : undefined,
      campaign: ads ? {
        source: campaignValue(m.utm_source), medium: campaignValue(m.utm_medium),
        campaign: campaignValue(m.utm_campaign), term: campaignValue(m.utm_term),
        content: campaignValue(m.utm_content),
      } : undefined,
    })),
    (fbp || fbc || fbclid) && deliver(redis, `cal:meta:${payload.uid}`, () => sendMetaConversion({
      ...common, eventName: 'Purchase', eventId: payload.uid, timestamp: createdAt, fbp, fbc, fbclid,
    })),
  ]);
  return results.every(r => r.status === 'fulfilled' && r.value !== false)
    ? response(200, 'OK') : response(503, 'RETRY');
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') return response(405, 'METHOD');
  const secret = process.env.CAL_WEBHOOK_SECRET?.trim();
  const price = process.env.CAL_PRICE_CENTS ?? '';
  const eventType = process.env.CAL_EVENT_TYPE_ID ?? '';
  if (process.env.CAL_WEBHOOK_ENABLED !== 'true' || !secret ||
      /^(false|0)$/i.test(process.env.PURCHASE_DISPATCH_ENABLED?.trim() ?? '') ||
      !/^[1-9]\d{0,7}$/.test(price) || !/^[1-9]\d*$/.test(eventType)) {
    return response(503, 'DISABLED');
  }
  let raw;
  try {
    const bytes = await readBodyWithLimit(request, 128 * 1024);
    if (!await authenticated(bytes, request.headers.get('X-Cal-Signature-256') ?? '', secret)) {
      return response(401, 'UNAUTHORIZED');
    }
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    return response(error instanceof RangeError ? 413 : 400, 'INVALID_BODY');
  }
  if (raw?.triggerEvent !== 'BOOKING_PAID') return response(200, 'IGNORED');
  const parsed = booking.safeParse(raw);
  if (!parsed.success) return response(400, 'INVALID_BOOKING');
  if (String(parsed.data.payload.eventTypeId) !== eventType) return response(200, 'IGNORED');
  const { price: quoted, currency } = parsed.data.payload;
  if ((quoted !== undefined && quoted !== Number(price)) ||
      (currency !== undefined && currency.toUpperCase() !== 'BRL')) {
    return response(422, 'PRICE_MISMATCH');
  }
  const age = Date.now() - Date.parse(parsed.data.createdAt);
  if (age < -300_000 || age > 72 * 3600_000) return response(400, 'STALE');
  try {
    return await dispatch(parsed.data, Number(price) / 100);
  } catch {
    return response(503, 'RETRY');
  }
}
