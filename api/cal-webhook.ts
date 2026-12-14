import { z } from 'zod';
import { sendAttributedConversion } from '../lib/conversions/attributed';
import { fetchPaidCalBooking } from '../services/cal-booking';
import { logger } from '../lib/logger';
import { createRequestId, readBodyWithLimit } from '../lib/network';

const booking = z.object({
  createdAt: z.iso.datetime({ offset: true }),
  payload: z.object({
    uid: z.string().regex(/^[\w-]{6,100}$/),
    eventTypeId: z.number().int().positive(),
    price: z.number().int().optional(),
    currency: z.string().optional(),
  }),
});

async function authenticated(body: Uint8Array<ArrayBuffer>, hex: string, secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(hex)) return false;
  const signature = Uint8Array.from(hex.match(/../g)!, pair => parseInt(pair, 16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, signature, body);
}

export default async function handler(request: Request): Promise<Response> {
  const requestId = createRequestId();
  function response(status: number, code: string) {
    if (status === 503) logger.warn('CAL_WEBHOOK', { requestId, code });
    return Response.json({ ok: status < 400, code, requestId }, { status, headers: { 'X-Request-Id': requestId } });
  }
  if (request.method !== 'POST') return response(405, 'METHOD');
  const secret = process.env.CAL_WEBHOOK_SECRET?.trim();
  const apiKey = process.env.CAL_API_KEY?.trim();
  const price = process.env.CAL_PRICE_CENTS ?? '';
  const eventType = process.env.CAL_EVENT_TYPE_ID ?? '';
  if (process.env.CAL_WEBHOOK_ENABLED !== 'true' || !secret || !apiKey ||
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
  const { payload, createdAt } = parsed.data;
  // The signed payload's metadata is Cal.com's payment metadata; attribution
  // comes from the booking itself. Only the lookup status is logged.
  const lookup = await fetchPaidCalBooking(payload.uid, eventType, apiKey);
  if (lookup.kind === 'retry') {
    logger.warn('CAL_BOOKING_LOOKUP', { requestId, status: lookup.status });
    return response(503, 'RETRY');
  }
  if (lookup.kind === 'ignored') return response(200, 'IGNORED');
  try {
    const result = await sendAttributedConversion({
      source: 'cal', uid: payload.uid, event: 'purchase', value: Number(price) / 100,
      timestamp: createdAt, metadata: lookup.metadata,
    });
    return response(result === 'RETRY' || result === 'STORE_UNAVAILABLE' ? 503 : 200, result);
  } catch {
    return response(503, 'RETRY');
  }
}
