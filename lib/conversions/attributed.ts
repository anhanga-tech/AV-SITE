import { hasActiveAdsReceipt } from '../consent-store';
import { sendGoogleConversion } from './google';
import { sendMetaConversion } from './meta';
import { getRedisClient, type RedisClientLike } from '../redis-client';
import { isSafeTrackingValue } from '../../utils/piiRedaction';

// A successful provider survives retries of the other one. If the worker
// stops after sending, the same transaction/event ID is used on retry.
async function deliver(redis: RedisClientLike, key: string, ttl: number, send: () => Promise<{ success: boolean }>) {
  if (!await redis.set(key, 'pending', { nx: true, ex: 60 })) {
    return (await redis.mget(key))[0] === 'sent';
  }
  if (!(await send()).success) {
    await redis.del(key);
    return false;
  }
  return Boolean(await redis.set(key, 'sent', { ex: ttl }));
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

type Conversion = {
  metadata: Record<string, unknown>;
  timestamp?: string;
} & (
  | { source: 'cal'; uid: string; value: number; event: 'purchase' }
  | { source: 'odoo'; uid: string; value: number; event: 'purchase' | 'lead_qualificado' }
);

export async function sendAttributedConversion(input: Conversion) {
  const { metadata: m, event, source, uid, timestamp, value } = input;
  const qualified = event === 'lead_qualificado';
  const id = source === 'cal' ? uid : qualified ? `qualified_${uid}` : `purchase_${uid}`;
  const ttl = (source === 'cal' ? 7 : 365 * 5) * 86400;
  // Metadata can be supplied by the visitor, even on a signed booking.
  const cid = identifier(m.cid, /^\d{1,20}\.\d{1,15}$/);
  const ads = typeof m.ads_receipt === 'string' && await hasActiveAdsReceipt(m.ads_receipt);
  // CRM conversions always require an active measurement grant.
  if (source === 'odoo' && !ads) return 'NO_CONSENT';
  const fbp = ads ? identifier(m.fbp, /^fb\.\d\.\d{10,13}\.\d{1,20}$/) : undefined;
  const fbc = ads ? identifier(m.fbc, /^fb\.\d\.\d{10,13}\.[\w-]{1,255}$/) : undefined;
  const fbclid = ads ? clickId(m.fbclid) : undefined;
  if (!cid && !fbp && !fbc && !fbclid) return 'NO_ATTRIBUTION';

  const redis = await getRedisClient();
  if (!redis) return 'STORE_UNAVAILABLE';
  const common = { currency: 'BRL', value };
  const results = await Promise.allSettled([
    cid && deliver(redis, `${source}:ga4:${id}`, ttl, () => sendGoogleConversion(event, {
      ...common, clientId: cid, sessionId: identifier(m.sid, /^\d{1,15}$/),
      timestampMicros: source === 'odoo' && timestamp ? Date.parse(timestamp) * 1000 : undefined,
      transactionId: source === 'cal' ? `cal_${id}` : id,
      gclid: ads ? clickId(m.gclid) : undefined,
      campaign: ads ? {
        source: campaignValue(m.utm_source), medium: campaignValue(m.utm_medium),
        campaign: campaignValue(m.utm_campaign), term: campaignValue(m.utm_term),
        content: campaignValue(m.utm_content),
      } : undefined,
    })),
    (fbp || fbc || fbclid) && deliver(redis, `${source}:meta:${id}`, ttl, () => sendMetaConversion({
      ...common, eventName: qualified ? 'QualifiedLead' : 'Purchase', eventId: id, timestamp, fbp, fbc, fbclid,
      actionSource: source === 'odoo' ? 'system_generated' : 'website',
    })),
  ]);
  return results.every(r => r.status === 'fulfilled' && r.value !== false)
    ? 'OK' : 'RETRY';
}
