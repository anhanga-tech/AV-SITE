export type ErrorCaptureContext = {
    extra: Record<string, unknown>;
    tags?: Record<string, string>;
};

type ErrorTracker = (error: unknown, context?: ErrorCaptureContext) => string | void;

const REDACTED_VALUE = '[redacted]';
const TRUNCATED_VALUE = '[truncated]';
// Any log data (console output + captured errors) flows through here on its way
// to Sentry, so this is the last-line net for the secrets/PII the security
// standard says must never be logged. Kept broad on purpose: `api[-_]?key` also
// catches `apiKey`, and `signature` covers webhook signatures (NPS invite
// HMAC) — both are named in docs/standards/security.md but were not
// previously redacted.
// Match whole field names so diagnostic flags like hasBantSummary and skip survive.
const PRIVATE_FIELD = /^(?:client[-_]?ip|first[-_]?name|last[-_]?name|originCity|destination|dates|baggagePreference|bantSummary|observations?|notes?|profileKey|campaignName|utms?)$/i;
const ATTRIBUTION_KEY = /^(?:(?:utm|hsa)_.*|utmSource|utmMedium|utmCampaign|utmTerm|utmContent|gclid|dclid|fbclid|msclkid|ttclid|wbraid|gbraid|_?fbc|_?fbp|cid|sid|ga_client_id|ga_session_id)$/i;
const SENSITIVE_KEY_PATTERN = /(?:api[-_]?key|authorization|bearer|cookie|credential|email|mail|password|phone|secret|senha|signature|token|telefone|whatsapp)/i;

const noopErrorTracker: ErrorTracker = () => undefined;

let errorTracker: ErrorTracker = noopErrorTracker;

function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null) return false;
    // Only literal/plain objects. Native objects (Date, RegExp, Map, URL, …) are
    // left untouched by the sanitizer so logs keep their meaningful values instead
    // of being flattened into `{}`.
    const proto = Object.getPrototypeOf(value);
    return proto === null || proto === Object.prototype;
}

export function sanitizeForErrorTracking(value: unknown, depth = 0): unknown {
    if (depth > 4) return TRUNCATED_VALUE;

    if (value instanceof Error) {
        return {
            name: value.name,
            message: value.message,
        };
    }

    if (Array.isArray(value)) {
        return value.map((item) => sanitizeForErrorTracking(item, depth + 1));
    }

    if (isPlainObject(value)) {
        return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [
                key,
                isPrivateKey(key) ? REDACTED_VALUE : sanitizeForErrorTracking(item, depth + 1),
            ])
        );
    }

    return value;
}

/**
 * Redacts credential-bearing query-string values from a URL before it reaches
 * telemetry.
 *
 * `sanitizeForErrorTracking` only guards structured log payloads, so a secret
 * carried in a URL was never covered: the signed NPS invite link
 * (`/nps?token=…`, lib/nps-invite.ts) is a bearer credential that authorizes
 * writing to a customer's CRM record, and Sentry attaches the raw
 * `event.request.url` to every error AND to every sampled transaction
 * (`tracesSampleRate: 0.1` on both the browser and the Pages middleware).
 * Since issue #1666 the edge answers `/nps?token=…` with a redirect to a clean
 * `/nps/` (lib/nps-invite-redirect.ts), but that first request still reaches
 * the Pages middleware with the token in its URL — so this stays necessary.
 *
 * Keep parameter names for diagnostics while removing attribution values.
 */
// Names that carry a credential in a URL but are far too generic to add to
// SENSITIVE_KEY_PATTERN, which also guards structured log payloads: nearly every
// JSON response in this codebase carries a `code` field
// (`{ ok: false, code: 'VALIDATION_ERROR' }`), so redacting it there would erase
// the error taxonomy. In a URL, `code`/`state` are the GitHub OAuth callback's
// authorization code and CSRF state (api/auth/callback.ts) — the code is
// exchangeable for a `repo,user`-scoped token until it is spent. `previa` is the
// signed internal-preview link of a proposal (lib/proposal-preview.ts). `input`
// is the tRPC batch payload of the Infotravel API (services/infotravel.ts),
// which carries the booking token twice.
const SENSITIVE_URL_PARAM_PATTERN = /^(?:code|state|previa|input)$/i;

function isPrivateKey(key: string): boolean {
    return SENSITIVE_KEY_PATTERN.test(key) || PRIVATE_FIELD.test(key) || ATTRIBUTION_KEY.test(key);
}

function isSensitiveParamName(rawKey: string): boolean {
    // A percent-encoded name still reaches the app decoded — `?%74oken=` is read
    // as `token` by URLSearchParams — so match on the decoded spelling.
    // decodeURIComponent throws on a malformed `%` sequence, and a scrubber must
    // never throw inside beforeSend; fall back to the raw spelling.
    let key: string;
    try {
        key = decodeURIComponent(rawKey);
    } catch {
        key = rawKey;
    }

    return isPrivateKey(key) || SENSITIVE_URL_PARAM_PATTERN.test(key);
}

/** Redacts values in a raw `a=1&b=2` query string, preserving each key verbatim. */
function scrubQueryPairs(query: string): string {
    return query
        .split('&')
        .map((pair) => {
            const separator = pair.indexOf('=');
            if (separator < 0) return pair;
            const key = pair.slice(0, separator);
            return isSensitiveParamName(key) ? `${key}=${REDACTED_VALUE}` : pair;
        })
        .join('&');
}

function percentEncodableChar(char: string): string {
    const encodings = new Set([char.toLowerCase(), char.toUpperCase()].map(
        (variant) => `%${variant.charCodeAt(0).toString(16)}`,
    ));
    const literal = char === '/' ? '\\/' : char;
    return `(?:${literal}|${[...encodings].join('|')})`;
}

/**
 * Path segments that are themselves a credential. The proposal link
 * (`/proposta/<id>`, issue #1894) has no token in its query: the random id IS
 * the bearer secret that opens the page, and Sentry reports the path in
 * `request.url`, the span name, `url.path` and the error's `transaction`.
 * Case-insensitive, any character of `/proposta/` may arrive percent-encoded
 * (`%2F`, `/%70roposta/`) and the separator may repeat (`/proposta//<id>`): a
 * spelling the route would never serve still carries the id in the URL, so it
 * is redacted rather than leaked. Double encoding (`%2570roposta`) is not
 * matched; it would take a second decode for anything to read it as the route.
 */
const SENSITIVE_PATH_PATTERN = new RegExp(
    `(${[...'/proposta'].map(percentEncodableChar).join('')}${percentEncodableChar('/')}+)[^/?#\\s]+`,
    'gi',
);

function scrubSensitivePath(value: string): string {
    return value.replace(SENSITIVE_PATH_PATTERN, `$1${REDACTED_VALUE}`);
}

export function scrubSensitiveUrl(rawUrl: string): string {
    const url = scrubSensitivePath(rawUrl);
    const queryStart = url.indexOf('?');
    if (queryStart < 0) return url;

    const hashStart = url.indexOf('#', queryStart);
    const query = hashStart < 0 ? url.slice(queryStart + 1) : url.slice(queryStart + 1, hashStart);
    const scrubbed = scrubQueryPairs(query);

    return `${url.slice(0, queryStart + 1)}${scrubbed}${hashStart < 0 ? '' : url.slice(hashStart)}`;
}

/** Sentry's `QueryParams`: a raw query string, a key→value map, or pairs. */
export type QueryParamsLike = string | Record<string, string> | Array<[string, string]>;

export function scrubQueryParams(query: QueryParamsLike): QueryParamsLike {
    if (typeof query === 'string') return scrubQueryPairs(query);

    if (Array.isArray(query)) {
        return query.map(([key, value]): [string, string] =>
            isSensitiveParamName(key) ? [key, REDACTED_VALUE] : [key, value]
        );
    }

    return Object.fromEntries(
        Object.entries(query).map(([key, value]) => [key, isSensitiveParamName(key) ? REDACTED_VALUE : value])
    );
}

// Keys under which a Sentry SDK stores a raw URL: navigation breadcrumbs use
// `from`/`to`, fetch/xhr breadcrumbs use `url`, and tracing spans use the
// OpenTelemetry `url.full` / `http.url` attributes. `url.path` (set by the
// Cloudflare request span) and the legacy `http.target` carry only the path,
// which matters for path credentials (SENSITIVE_PATH_PATTERN).
const URL_DATA_KEYS: readonly string[] = ['from', 'to', 'url', 'url.full', 'http.url', 'url.path', 'http.target'];

// Headers whose value is a full URL, so they carry the referring page's query
// string. `Referrer-Policy: strict-origin-when-cross-origin` (public/_headers)
// strips the path only CROSS-origin — a same-origin request still sends the
// full URL. Before issue #1666 `NpsPage` posted to `/api/submit-nps` from
// `/nps?token=…`, so that request's `Referer` carried the invite credential;
// the page now loads on a clean `/nps/`, and this stays as defense in depth.
const URL_HEADER_NAMES = new Set(['referer', 'referrer']);

function isUrlDataKey(key: string): boolean {
    if (URL_DATA_KEYS.includes(key)) return true;
    // Span attributes namespace headers as `http.request.header.referer`.
    return URL_HEADER_NAMES.has(key.slice(key.lastIndexOf('.') + 1).toLowerCase());
}

/** Structural subset of a Sentry event — keeps this module free of an SDK import
 *  so the Cloudflare Pages middleware and the browser bundle can share it. */
type UrlBearingEvent = {
    transaction?: string;
    request?: { url?: string; query_string?: QueryParamsLike; headers?: Record<string, string> };
    contexts?: { trace?: { data?: Record<string, unknown> } };
    spans?: Array<{ data?: Record<string, unknown> }>;
};

export function scrubUrlBag<T extends Record<string, unknown>>(bag: T | undefined): T | undefined {
    if (!bag) return bag;

    let scrubbed: T | undefined;
    for (const [key, value] of Object.entries(bag)) {
        if (typeof value !== 'string' || !isUrlDataKey(key)) continue;
        const safe = scrubSensitiveUrl(value);
        if (safe === value) continue;
        scrubbed ??= { ...bag };
        (scrubbed as Record<string, unknown>)[key] = safe;
    }

    return scrubbed ?? bag;
}

/** Redacts URL-bearing request headers (see URL_HEADER_NAMES). */
function scrubRequestHeaders(
    headers: Record<string, string> | undefined,
): Record<string, string> | undefined {
    if (!headers) return headers;

    let scrubbed: Record<string, string> | undefined;
    for (const [name, value] of Object.entries(headers)) {
        if (typeof value !== 'string' || !URL_HEADER_NAMES.has(name.toLowerCase())) continue;
        const safe = scrubSensitiveUrl(value);
        if (safe === value) continue;
        scrubbed ??= { ...headers };
        scrubbed[name] = safe;
    }

    return scrubbed ?? headers;
}

/**
 * Strips credentials out of every URL an event carries (see scrubSensitiveUrl).
 * Applies to errors AND transactions — a sampled pageload/request transaction
 * reports `request.url` even when nothing went wrong.
 */
export function scrubEventUrls<T extends UrlBearingEvent>(event: T): T {
    // An error raised inside a request span is named after that span
    // (`GET /proposta/<id>`), so the path rides here as well as in `request.url`.
    if (event.transaction) {
        event.transaction = scrubSensitiveUrl(event.transaction);
    }

    const request = event.request;
    if (request) {
        event.request = {
            ...request,
            ...(request.url ? { url: scrubSensitiveUrl(request.url) } : {}),
            // `@sentry/cloudflare` builds `event.request` through
            // `winterCGRequestToRequestData`, which derives `query_string` from the
            // same URL but stores it as its own field. Redacting only `url` would
            // leave the credential fully intact on the server path.
            ...(request.query_string ? { query_string: scrubQueryParams(request.query_string) } : {}),
            // Headers ride along too: `requestdata.js` includes them by default
            // and strips only `cookie`/IP headers, never `referer`.
            ...(request.headers ? { headers: scrubRequestHeaders(request.headers) } : {}),
        };
    }

    const trace = event.contexts?.trace;
    if (trace?.data) {
        event.contexts = { ...event.contexts, trace: { ...trace, data: scrubUrlBag(trace.data) } };
    }

    // Child spans of a sampled transaction carry outbound request URLs in their
    // attributes. That matters here beyond the NPS token: the GA4 Measurement
    // Protocol offers no alternative to `api_secret` in the query string
    // (lib/conversions/google.ts), so that secret rides in a span URL by design.
    if (event.spans) {
        event.spans = event.spans.map((span) =>
            span.data ? { ...span, data: scrubUrlBag(span.data) } : span
        );
    }

    return event;
}

// Span attributes whose value is a bare query string (no `?`), not a full URL.
const QUERY_ATTRIBUTE_KEYS = new Set(['url.query', 'http.query']);
const SEGMENT_NAME_ATTRIBUTE = 'sentry.segment.name';

/** Structural subset of the SDK v11 `StreamedSpanJSON` — see UrlBearingEvent. */
type UrlBearingSpan = {
    name: string;
    attributes: Record<string, unknown>;
};

/**
 * `beforeSendSpan` scrubber for SDK v11 span streaming (the default
 * `traceLifecycle: 'stream'`), where `beforeSendTransaction` is never invoked.
 * Each span is sent on its own, so URLs ride in `attributes` (`url.full`,
 * `url.query`, `http.request.header.referer`) and, for some spans, in `name`.
 *
 * The SDK's own `dataCollection.urlQueryParams` filter already masks names
 * containing `token`/`secret`/`key`, but not the OAuth `code`/`state`
 * (SENSITIVE_URL_PARAM_PATTERN) — so this stays the authoritative net.
 * `beforeSendSpan` cannot drop a span, so this must always return one.
 */
export function scrubSpanUrls<T extends UrlBearingSpan>(span: T): T {
    const name = scrubSensitiveUrl(span.name);
    let attributes = scrubUrlBag(span.attributes) ?? span.attributes;

    // Every span repeats its segment's name as `sentry.segment.name`, copied
    // from the segment *before* this hook runs on it — scrubbing only `name`
    // would leave the raw segment name on all of its children.
    const segmentName = attributes[SEGMENT_NAME_ATTRIBUTE];
    if (typeof segmentName === 'string') {
        const safe = scrubSensitiveUrl(segmentName);
        if (safe !== segmentName) {
            attributes = attributes === span.attributes ? { ...attributes } : attributes;
            attributes[SEGMENT_NAME_ATTRIBUTE] = safe;
        }
    }

    for (const key of QUERY_ATTRIBUTE_KEYS) {
        const value = attributes[key];
        if (typeof value !== 'string') continue;
        // Attributes may arrive with or without the leading `?`.
        const prefix = value.startsWith('?') ? '?' : '';
        const safe = `${prefix}${scrubQueryParams(value.slice(prefix.length)) as string}`;
        if (safe === value) continue;
        attributes = attributes === span.attributes ? { ...attributes } : attributes;
        attributes[key] = safe;
    }

    if (name === span.name && attributes === span.attributes) return span;
    return { ...span, name, attributes };
}

/**
 * Explicit SDK v11 `dataCollection`, pinned to the v10 default.
 *
 * v11 replaced `sendDefaultPii` with `dataCollection` and made the *unset*
 * default permissive: cookies, request/response bodies and user info are all
 * collected. On the Pages middleware that would include lead-form bodies
 * (name, phone, e-mail). Widening any of this is a deliberate, reviewed
 * decision — not something an SDK bump should do silently.
 *
 * Typed structurally (no SDK import) so both entry points can share it.
 */
const V10_HEADER_DENYLIST = ['forwarded', '-ip', 'remote-', 'via', '-user'];

export const SENTRY_DATA_COLLECTION: {
    userInfo: boolean;
    cookies: boolean;
    httpHeaders: { request: { deny: string[] }; response: { deny: string[] } };
    httpBodies: never[];
    urlQueryParams: boolean;
    genAI: { inputs: boolean; outputs: boolean };
    databaseQueryData: boolean;
    queues: boolean;
    graphQL: { document: boolean; variables: boolean };
} = {
    userInfo: false,
    cookies: false,
    httpHeaders: {
        request: { deny: [...V10_HEADER_DENYLIST, 'referer'] },
        response: { deny: [...V10_HEADER_DENYLIST] },
    },
    httpBodies: [],
    // `true` is the v10 default: the SDK still masks its built-in sensitive
    // names (token/secret/key/auth/…). Do NOT add a `deny` list here — the SDK
    // matches by *substring*, so `code` would also mask `promo_code` and the
    // header fragments would mask unrelated parameters. OAuth code/state are
    // matched exactly by our own hooks (SENSITIVE_URL_PARAM_PATTERN).
    urlQueryParams: true,
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    graphQL: { document: false, variables: false },
};

/** Breadcrumb scrubber shaped structurally so the Worker bundle can use it
 *  without importing the browser SDK's `Breadcrumb` type. */
export function scrubBreadcrumbUrls<T extends { data?: Record<string, unknown> }>(breadcrumb: T): T {
    const scrubbed = scrubUrlBag(breadcrumb.data);
    return scrubbed === breadcrumb.data ? breadcrumb : { ...breadcrumb, data: scrubbed };
}

export function captureLoggerError(message: string, data?: unknown, tags?: Record<string, string>): void {
    if (errorTracker === noopErrorTracker) return;

    const error = data instanceof Error ? data : new Error(message);
    const extra: Record<string, unknown> = { message };

    if (data !== undefined && !(data instanceof Error)) {
        extra.data = sanitizeForErrorTracking(data);
    }

    errorTracker(error, tags ? { extra, tags } : { extra });
}

export function setErrorTracker(tracker: ErrorTracker): void {
    errorTracker = tracker;
}

export function clearErrorTracker(): void {
    errorTracker = noopErrorTracker;
}

export function setErrorTrackerForTests(tracker: ErrorTracker): void {
    errorTracker = tracker;
}

export function resetErrorTrackerForTests(): void {
    clearErrorTracker();
}
