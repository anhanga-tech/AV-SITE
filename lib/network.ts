/**
 * Common network utilities for Edge Functions.
 */

export function createRequestId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }

    return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Reads and parses a JSON body, refusing anything above `maxBytes`.
 *
 * Security: `request.json()` buffers the whole body before any schema runs, so
 * an unauthenticated caller could make every request cost a multi-MB parse.
 * The cap is enforced on the declared Content-Length first and again while
 * streaming (a client can lie or use chunked encoding). Throws on oversize or
 * invalid JSON, so existing `try { request.json() } catch` call sites keep
 * their 400 path unchanged.
 */
export async function readJsonBodyWithLimit(request: Request, maxBytes: number): Promise<unknown> {
    return JSON.parse(new TextDecoder().decode(await readBodyWithLimit(request, maxBytes)));
}

// Keep the original bytes for webhook signature verification.
export async function readBodyWithLimit(request: Request, maxBytes: number) {
    const declared = Number(request.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
        throw new RangeError('PAYLOAD_TOO_LARGE');
    }

    const reader = request.body?.getReader();
    if (!reader) throw new SyntaxError('EMPTY_BODY');

    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > maxBytes) {
            await reader.cancel().catch(() => undefined);
            throw new RangeError('PAYLOAD_TOO_LARGE');
        }
        chunks.push(value);
    }

    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return merged;
}

const DEFAULT_ALLOWED_ORIGIN = 'https://www.anhanga.tur.br';
const LOCAL_ORIGIN_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Returns the candidate origin only if it is a single, valid HTTPS origin
 * (no path/query), or an http://localhost / http://127.0.0.1 origin for
 * local development. Anything else (including '*' or comma-separated
 * lists) falls back to the default origin.
 */
function resolveAllowedOrigin(candidate?: string): string {
    if (!candidate) return DEFAULT_ALLOWED_ORIGIN;

    let parsed: URL;
    try {
        parsed = new URL(candidate);
    } catch {
        return DEFAULT_ALLOWED_ORIGIN;
    }

    if (parsed.pathname !== '/' && parsed.pathname !== '') return DEFAULT_ALLOWED_ORIGIN;
    if (parsed.search || parsed.hash) return DEFAULT_ALLOWED_ORIGIN;

    if (parsed.protocol === 'https:') return parsed.origin;

    if (parsed.protocol === 'http:' && LOCAL_ORIGIN_HOSTNAMES.has(parsed.hostname)) {
        return parsed.origin;
    }

    return DEFAULT_ALLOWED_ORIGIN;
}

/**
 * Normalizes and builds CORS headers for the response.
 */
export function buildCorsHeaders(allowedOrigin?: string): Record<string, string> {
    return {
        'Access-Control-Allow-Origin': resolveAllowedOrigin(allowedOrigin || process.env.ALLOWED_ORIGIN),
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Expose-Headers':
            'RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, X-RateLimit-Remaining, X-RateLimit-Reset, X-Request-Id',
    };
}

/**
 * Builds standard rate-limit response headers (IETF draft-ietf-httpapi-ratelimit-headers
 * convention: unprefixed `RateLimit-*`) so callers — including AI agents — can self-throttle.
 * Kept alongside the legacy `X-RateLimit-*` headers some handlers already emit, for compatibility.
 */
export function buildRateLimitHeaders(
    rateLimit: { remaining: number; resetIn: number },
    limit: number,
): Record<string, string> {
    const resetSeconds = String(Math.ceil(rateLimit.resetIn / 1000));
    return {
        'RateLimit-Limit': String(limit),
        'RateLimit-Remaining': String(Math.max(0, rateLimit.remaining)),
        'RateLimit-Reset': resetSeconds,
    };
}

/**
 * Resposta JSON padrão dos handlers. O header X-Request-Id é resolvido assim:
 * - options.requestId === null  → suprime o header.
 * - options.requestId é string  → usa esse valor.
 * - options.requestId ausente   → auto-deriva de body.requestId (se string).
 */
export function buildJsonResponse<T = unknown>(
    body: T,
    status: number,
    corsHeaders: Record<string, string>,
    options: { requestId?: string | null } = {},
): Response {
    let requestId: string | undefined;
    if (options.requestId === null) {
        requestId = undefined;
    } else if (typeof options.requestId === 'string') {
        requestId = options.requestId;
    } else if (
        body !== null &&
        typeof body === 'object' &&
        'requestId' in body &&
        typeof (body as { requestId?: unknown }).requestId === 'string'
    ) {
        requestId = (body as { requestId: string }).requestId;
    }

    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json',
            ...(requestId ? { 'X-Request-Id': requestId } : {}),
            ...corsHeaders,
        },
    });
}

/**
 * Builds a structured JSON error response.
 */
export function buildJsonError(status: number, code: string, message: string): Response {
    return new Response(JSON.stringify({ error: code, message }), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

/**
 * Extracts the client IP from the request headers.
 * Prioritizes Cloudflare's edge-provided header before legacy fallbacks.
 */
export function getClientIP(request: Request): string {
    const cfConnectingIP = getTrimmedHeader(request, 'cf-connecting-ip');
    if (cfConnectingIP) {
        return cfConnectingIP;
    }

    const realIP = getTrimmedHeader(request, 'x-real-ip');
    if (realIP) {
        return realIP;
    }

    const vercelForwardedFor = getTrimmedHeader(request, 'x-vercel-forwarded-for');
    if (vercelForwardedFor) {
        return vercelForwardedFor.split(',')[0].trim();
    }

    const forwardedFor = getTrimmedHeader(request, 'x-forwarded-for');
    if (forwardedFor) {
        const ips: string[] = [];
        for (const ip of forwardedFor.split(',')) {
            const trimmed = ip.trim();
            if (trimmed) {
                ips.push(trimmed);
            }
        }
        // XFF is only reached in local dev or on platforms that don't set
        // cf-connecting-ip / x-vercel-forwarded-for. In those contexts,
        // the leftmost IP is the original client (RFC 7239). Spoofing via a
        // client-controlled XFF value is irrelevant in local dev and not a
        // concern on Cloudflare/Vercel because those headers take priority above.
        return ips[0] || 'unknown';
    }

    return 'unknown';
}

function getTrimmedHeader(request: Request, headerName: string): string | undefined {
    const value = request.headers.get(headerName)?.trim();
    return value || undefined;
}
