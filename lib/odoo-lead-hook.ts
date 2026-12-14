import { z } from 'zod';

import { buildJsonResponse, buildRateLimitHeaders, createRequestId, getClientIP, readJsonBodyWithLimit } from './network';
import { checkRateLimit } from './rate-limit';
import { logger } from './logger';
import { timingSafeEqual } from './security';

const RATE_LIMIT_MAX_REQUESTS = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_BODY_BYTES = 4_096;
const RESPONSE_HEADERS = { 'Cache-Control': 'no-store' };

const BodySchema = z.object({
    _model: z.literal('crm.lead'),
    _id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

type ErrorCode =
    | 'METHOD_NOT_ALLOWED'
    | 'CONFIG_ERROR'
    | 'UNAUTHORIZED'
    | 'RATE_LIMIT_EXCEEDED'
    | 'SERVICE_UNAVAILABLE'
    | 'VALIDATION_ERROR';

function json(body: Record<string, unknown>, status: number, requestId: string, headers: Record<string, string> = {}): Response {
    return buildJsonResponse(body, status, { ...RESPONSE_HEADERS, ...headers }, { requestId });
}

function fail(requestId: string, status: number, code: ErrorCode, error: string, headers?: Record<string, string>): Response {
    return json({ ok: false, requestId, code, error }, status, requestId, headers);
}

async function readJson(request: Request): Promise<{ ok: true; value: unknown } | { ok: false }> {
    try {
        return { ok: true, value: await readJsonBodyWithLimit(request, MAX_BODY_BYTES) };
    } catch {
        return { ok: false };
    }
}

interface LeadHook {
    scope: string;
    prefix: string;
    secret: string | null;
    waitUntil?: (promise: Promise<unknown>) => void;
    run: (id: number) => Promise<{ status: string }>;
}

// Odoo sends a fixed JSON envelope, cannot set headers and times out
// quickly. Accept only the lead ID and do the trusted read in waitUntil.
export async function handleLeadHook(request: Request, hook: LeadHook): Promise<Response> {
    const requestId = createRequestId();

    if (request.method !== 'POST') {
        return fail(requestId, 405, 'METHOD_NOT_ALLOWED', 'Método não permitido.', { Allow: 'POST' });
    }

    const rate = await checkRateLimit(getClientIP(request), {
        limit: RATE_LIMIT_MAX_REQUESTS,
        windowMs: RATE_LIMIT_WINDOW_MS,
        prefix: hook.prefix,
    });
    if (!rate.allowed) {
        logger.warn(hook.scope, { requestId, stage: 'rate_limited', subjectKey: rate.subjectKey });
        if (rate.serviceUnavailable) {
            return fail(requestId, 503, 'SERVICE_UNAVAILABLE', 'Serviço temporariamente indisponível.');
        }
        return fail(requestId, 429, 'RATE_LIMIT_EXCEEDED', 'Muitas requisições. Tente novamente em breve.', {
            'Retry-After': String(Math.ceil(rate.resetIn / 1000)),
            ...buildRateLimitHeaders({ ...rate, remaining: 0 }, RATE_LIMIT_MAX_REQUESTS),
        });
    }

    const secret = hook.secret;
    if (!secret) {
        logger.error(hook.scope, { requestId, stage: 'config_missing' });
        return fail(requestId, 500, 'CONFIG_ERROR', 'Endpoint não configurado.');
    }

    const provided = new URL(request.url).searchParams.get('secret') ?? '';
    if (!provided || !timingSafeEqual(provided, secret)) {
        logger.warn(hook.scope, { requestId, stage: 'unauthorized' });
        return fail(requestId, 401, 'UNAUTHORIZED', 'Não autorizado.');
    }

    const raw = await readJson(request);
    const parsed = raw.ok ? BodySchema.safeParse(raw.value) : null;
    if (!parsed?.success) {
        logger.warn(hook.scope, { requestId, stage: 'validation_failed' });
        return fail(requestId, 400, 'VALIDATION_ERROR', 'Pedido inválido.');
    }

    const reference = hook.scope === 'ODOO_CONVERSION_HOOK' ? { opportunityId: parsed.data._id } : {};
    const work = hook.run(parsed.data._id).then((outcome) => {
        if (['RETRY', 'STORE_UNAVAILABLE'].includes(outcome.status)) {
            logger.warn(hook.scope, { requestId, ...reference, stage: 'delivery_failed', status: outcome.status });
        } else {
            logger.info(hook.scope, { requestId, stage: 'done', status: outcome.status });
        }
    }).catch(() => {
        logger.error(hook.scope, { requestId, ...reference, stage: 'processing_failed' });
    });
    if (hook.waitUntil) hook.waitUntil(work);
    else await work;

    return json({ ok: true, requestId }, 202, requestId);
}
