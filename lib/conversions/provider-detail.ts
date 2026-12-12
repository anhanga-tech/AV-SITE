/**
 * Reads an upstream provider error body and caps its length at the trust
 * boundary before returning it to the caller. The body can echo submitted
 * fields, so the conversion handlers only log status and stage.
 *
 * See docs/standards/security.md — "Truncate large upstream error details
 * before storing or logging them."
 */

/**
 * Upper bound for an outbound conversion-provider call (Meta CAPI, GA4 MP).
 * Without a deadline a stalled upstream keeps the handler awaiting until the
 * platform kills the request, hanging the caller's flow (e.g. purchase-dispatch).
 */
export const PROVIDER_FETCH_TIMEOUT_MS = 8_000;

/** Max characters of upstream error detail kept for logging / error strings. */
export const MAX_PROVIDER_DETAIL_LENGTH = 300;

const TRUNCATION_SUFFIX = '… [truncated]';

/**
 * Caps an already-read provider error detail at {@link MAX_PROVIDER_DETAIL_LENGTH}.
 * Use this when the detail does not come from a `Response` body — e.g. a
 * JSON-RPC fault message (`services/odoo.ts`), where the untrusted, unbounded
 * string arrives inside a parsed payload rather than as raw text.
 */
export function truncateProviderDetail(
  detail: string,
  maxLength: number = MAX_PROVIDER_DETAIL_LENGTH,
): string {
  if (detail.length <= maxLength) {
    return detail;
  }
  return `${detail.slice(0, maxLength)}${TRUNCATION_SUFFIX}`;
}

/**
 * Fetches the response body as text (never throws) and truncates it to
 * {@link MAX_PROVIDER_DETAIL_LENGTH}. Returns an empty string when the body
 * cannot be read.
 */
export async function readTruncatedProviderDetail(
  response: Response,
  maxLength: number = MAX_PROVIDER_DETAIL_LENGTH,
): Promise<string> {
  const detail = await response.text().catch(() => '');
  return truncateProviderDetail(detail, maxLength);
}
