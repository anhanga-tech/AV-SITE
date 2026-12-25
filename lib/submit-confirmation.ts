/**
 * Client-side confirmation contract for the public `submit-*` endpoints.
 *
 * An HTTP 2xx alone does not prove the submission was recorded: a proxy, a
 * stale deploy or an SPA fallback can answer 200 with HTML or an empty body.
 * Only a 2xx carrying the JSON field `ok: true` counts. Silent bot drops
 * mirror that same envelope on purpose, so they still read as confirmed here.
 */

/** Client-side code for a 2xx that does not carry `ok: true`. */
const UNCONFIRMED_SUBMIT_CODE = 'UNCONFIRMED';
const UNCONFIRMED_SUBMIT_ERROR = 'Não foi possível confirmar o envio. Tente novamente.';

/** Parses the JSON body as an object; unreadable or non-object bodies become `{}`. */
export function parseSubmitBody(body: string): Record<string, unknown> {
    try {
        const data: unknown = JSON.parse(body);
        return data !== null && typeof data === 'object' ? data as Record<string, unknown> : {};
    } catch {
        return {};
    }
}

export function isSubmitConfirmed(response: Pick<Response, 'ok'>, data: { ok?: unknown }): boolean {
    return response.ok && data.ok === true;
}

/** Error copy and code for a response that failed {@link isSubmitConfirmed}. */
export function describeSubmitFailure(
    response: Pick<Response, 'ok' | 'status'>,
    data: { error?: unknown; code?: unknown },
    httpErrorPrefix: string,
): { error: string; code: string } {
    const fallbackError = response.ok ? UNCONFIRMED_SUBMIT_ERROR : `${httpErrorPrefix} (status ${response.status}).`;
    const fallbackCode = response.ok ? UNCONFIRMED_SUBMIT_CODE : 'API_ERROR';
    return {
        error: typeof data.error === 'string' ? data.error : fallbackError,
        code: typeof data.code === 'string' ? data.code : fallbackCode,
    };
}
