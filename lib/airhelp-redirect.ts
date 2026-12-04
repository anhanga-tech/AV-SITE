/**
 * Edge redirect for the AirHelp partner link: `/airhelp` sends the person to
 * the AirHelp partner funnel with the Anhangá partner code.
 *
 * Lives in the catch-all function (not `public/_redirects`) so the match is
 * case-insensitive (`/AirHelp`, `/AIRHELP/`) with an optional trailing slash.
 * 302 + `no-store` keeps the destination changeable: no browser or edge cache
 * holds on to it.
 *
 * No click counting on purpose: a counter would be a new processing activity
 * (see `/o/<slug>`, RIPD Atividade 6) and needs the LGPD docs updated first.
 */
export const AIRHELP_PARTNER_URL = 'https://funnel.airhelp.com/partners/anhanga_tur';

const AIRHELP_PATH = '/airhelp';

export function isAirhelpRequest(request: Request): boolean {
    if (request.method !== 'GET' && request.method !== 'HEAD') return false;
    const pathname = new URL(request.url).pathname.toLowerCase().replace(/\/+$/, '');
    return pathname === AIRHELP_PATH;
}

/** Returns the partner redirect, or `null` when the request isn't for `/airhelp`. */
export function handleAirhelpRequest(request: Request): Response | null {
    if (!isAirhelpRequest(request)) return null;
    return new Response(null, {
        status: 302,
        headers: {
            Location: AIRHELP_PARTNER_URL,
            'Cache-Control': 'no-store',
            'X-Robots-Tag': 'noindex',
        },
    });
}
