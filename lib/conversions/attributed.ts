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

const CAL_SOURCE_PATH = String.raw`\/(?:links|consultoria-de-viagem)\/?$`;
const SITE_SOURCE_URL = new RegExp(String.raw`^https:\/\/(?:www\.)?anhanga\.tur\.br` + CAL_SOURCE_PATH);
// Homologation only: a Pages preview alias of this project. Production never sets
// CAL_PREVIEW_SOURCE_ORIGIN (guarded by tests against wrangler.toml).
const PREVIEW_ORIGIN = /^https:\/\/[a-z0-9-]{1,63}\.av-site-8ex\.pages\.dev$/;

function calSourceUrl(value: unknown) {
  if (identifier(value, SITE_SOURCE_URL)) return value as string;
  const origin = process.env.CAL_PREVIEW_SOURCE_ORIGIN?.trim() ?? '';
  if (!PREVIEW_ORIGIN.test(origin) || typeof value !== 'string' || !value.startsWith(origin)) return undefined;
  return new RegExp(`^${CAL_SOURCE_PATH}`).test(value.slice(origin.length)) ? value : undefined;
}

type Conversion = {
  metadata: Record<string, unknown>;
  timestamp: string;
} & (
  | { source: 'cal'; uid: string; value: number; event: 'purchase' }
  | { source: 'odoo'; uid: string; value: number; event: 'purchase' | 'lead_qualificado' }
);

export async function sendAttributedConversion(input: Conversion) {
  const { metadata: m, event, source, uid } = input;
  let { timestamp, value } = input;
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
  const clientUserAgent = source === 'cal' ? identifier(m.client_ua, /^[ -~]{1,512}$/) : undefined;
  const eventSourceUrl = source === 'cal' ? calSourceUrl(m.source_url) : undefined;
  const meta = (fbp || fbc || fbclid) && (source === 'odoo' || (clientUserAgent && eventSourceUrl));
  if (!cid && !meta) return 'NO_ATTRIBUTION';

  const redis = await getRedisClient();
  if (!redis) return 'STORE_UNAVAILABLE';
  if (source === 'odoo') {
    // Freeze only the economic facts. Re-evaluate consent and ownership on every delivery.
    const key = `odoo:facts:${id}`;
    if (!await redis.set(key, JSON.stringify({ timestamp, value }), { nx: true, ex: 72 * 3600 })) {
      const [stored] = await redis.mget(key);
      const facts = typeof stored === 'string' ? JSON.parse(stored) : stored;
      if (!Number.isFinite(facts?.value) || !Number.isFinite(Date.parse(facts?.timestamp))) return 'STORE_UNAVAILABLE';
      if (Date.now() - Date.parse(facts.timestamp) > 72 * 3600_000) return 'STALE';
      ({ timestamp, value } = facts);
    }
  }
  const common = { currency: 'BRL', value };
  const results = await Promise.allSettled([
    cid && deliver(redis, `${source}:ga4:${id}`, ttl, () => sendGoogleConversion(event, {
      ...common, clientId: cid, sessionId: identifier(m.sid, /^\d{1,15}$/),
      timestampMicros: Date.parse(timestamp) * 1000, denyAds: !ads,
      transactionId: source === 'cal' ? `cal_${id}` : id,
      gclid: ads ? clickId(m.gclid) : undefined,
      campaign: ads ? {
        source: campaignValue(m.utm_source), medium: campaignValue(m.utm_medium),
        campaign: campaignValue(m.utm_campaign), term: campaignValue(m.utm_term),
        content: campaignValue(m.utm_content),
      } : undefined,
    })),
    meta && deliver(redis, `${source}:meta:${id}`, ttl, () => sendMetaConversion({
      ...common, eventName: qualified ? 'QualifiedLead' : 'Purchase', eventId: id, timestamp, fbp, fbc, fbclid,
      clientUserAgent, eventSourceUrl,
      actionSource: source === 'odoo' ? 'system_generated' : 'website',
    })),
  ]);
  return results.every(r => r.status === 'fulfilled' && r.value !== false)
    ? 'OK' : 'RETRY';
}
