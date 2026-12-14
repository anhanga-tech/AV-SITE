import { logger } from '../logger';
import { PROVIDER_FETCH_TIMEOUT_MS, readTruncatedProviderDetail } from './provider-detail';

type GA4EventName = 'lead_qualificado' | 'close_convert_lead' | 'purchase';

interface GA4ConversionPayload {
  clientId?: string | null;
  sessionId?: string | null;
  gclid?: string | null;
  destination?: string;
  value?: number;
  currency?: string;
  campaign?: { source?: string; medium?: string; campaign?: string; term?: string; content?: string };
  denyAds?: boolean;
  timestampMicros?: number;
  transactionId?: string | null;
}

type GA4ConversionResult = { success: boolean; error?: string };

const DEFAULT_CURRENCY = 'BRL';
const GA4_COLLECT_URL = process.env.GA4_DEBUG_MODE === 'true' ? 'https://www.google-analytics.com/debug/mp/collect' : 'https://www.google-analytics.com/mp/collect';

function buildGA4EventParams(payload: GA4ConversionPayload): Record<string, unknown> {
  const params: Record<string, unknown> = {
    currency: payload.currency ?? DEFAULT_CURRENCY,
    value: Number.isFinite(payload.value) ? payload.value : 0,
  };

  if (payload.campaign) Object.assign(params, payload.campaign);
  if (payload.sessionId) params.session_id = payload.sessionId;
  if (payload.destination) params.destination = payload.destination;
  if (payload.gclid) params.gclid = payload.gclid;
  if (payload.transactionId) params.transaction_id = payload.transactionId;

  return params;
}

function buildGA4RequestBody(eventName: GA4EventName, clientId: string, payload: GA4ConversionPayload): Record<string, unknown> {
  return {
    client_id: clientId,
    ...(payload.denyAds ? { consent: { ad_user_data: 'DENIED', ad_personalization: 'DENIED' } } : {}),
    timestamp_micros: payload.timestampMicros,
    events: [{
      name: eventName,
      params: buildGA4EventParams(payload),
    }],
  };
}

function buildGA4Url(measurementId: string, apiSecret: string): string {
  return `${GA4_COLLECT_URL}?measurement_id=${measurementId}&api_secret=${apiSecret}`;
}

export async function sendGoogleConversion(
  eventName: GA4EventName,
  payload: GA4ConversionPayload,
): Promise<GA4ConversionResult> {
  const measurementId = process.env.GA4_MEASUREMENT_ID;
  const apiSecret = process.env.GA4_API_SECRET;

  if (!measurementId || !apiSecret) {
    logger.warn('[GA4 MP] vars não configuradas — pulando');
    return { success: false, error: 'Missing configuration' };
  }

  if (!payload.clientId) {
    logger.warn('[GA4 MP] clientId ausente — pulando');
    return { success: false, error: 'Missing clientId' };
  }

  try {
    const url = buildGA4Url(measurementId, apiSecret);
    const body = buildGA4RequestBody(eventName, payload.clientId, payload);

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PROVIDER_FETCH_TIMEOUT_MS),
    });

    if (!res.ok) {
      // Untrusted, unbounded upstream body — truncate at the boundary before it
      // returning it to the caller. Never log a response that can echo the input.
      const detail = await readTruncatedProviderDetail(res);
      logger.error(`[GA4 MP] Status inesperado: ${res.status}`);
      return { success: false, error: `HTTP ${res.status}${detail ? `: ${detail}` : ''}` };
    }

    logger.info(`[GA4 MP] ${eventName} enviado com sucesso`);
    return { success: true };
  } catch (error) {
    logger.error('[GA4 MP] Falha ao enviar evento');
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
