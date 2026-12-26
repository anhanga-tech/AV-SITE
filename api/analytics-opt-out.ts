/**
 * POST /api/analytics-opt-out — grava pelo servidor a recusa da medição de audiência e apaga
 * os cookies HttpOnly do GA4 no Zaraz. Só grava a recusa: reativar é ação local do painel,
 * então uma requisição forjada não consegue religar a medição de ninguém.
 *
 * Sem rate limit de propósito: não lê corpo, não chama provedor e não grava nada no servidor.
 */
import { analyticsOptOutCookie, sharedCookieDomain } from '../lib/analytics-opt-out';
import { buildCorsHeaders, buildJsonResponse, createRequestId } from '../lib/network';

const ZARAZ_GA4_COOKIE = /^cfzs?_google-analytics[\w-]*$/;

function expiredZarazCookies(request: Request, hostname: string): string[] {
    const names = (request.headers.get('cookie') ?? '')
        .split(';')
        .map((cookie) => cookie.split('=')[0].trim())
        .filter((name) => ZARAZ_GA4_COOKIE.test(name));
    // Apagar exige o mesmo Domain da criação, que o navegador não informa.
    const shared = sharedCookieDomain(hostname);
    const domains = new Set(['', `; Domain=${hostname}`, ...(shared ? [`; Domain=${shared}`] : [])]);
    return [...new Set(names)].flatMap((name) => [...domains].map(
        (domain) => `${name}=; Max-Age=0; Path=/${domain}; HttpOnly; Secure; SameSite=Lax`,
    ));
}

export default async function handler(request: Request): Promise<Response> {
    const requestId = createRequestId();
    const cors = buildCorsHeaders();

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') {
        return buildJsonResponse({ ok: false, requestId, code: 'METHOD_NOT_ALLOWED', error: 'Método não permitido.' }, 405, cors, { requestId });
    }

    // Outro site não pode desligar a medição por um formulário enviado no navegador do visitante.
    if (request.headers.get('sec-fetch-site') === 'cross-site') {
        return buildJsonResponse({ ok: false, requestId, code: 'FORBIDDEN', error: 'Origem não permitida.' }, 403, cors, { requestId });
    }

    const { hostname, protocol } = new URL(request.url);
    const response = buildJsonResponse({ ok: true, requestId }, 200, { ...cors, 'Cache-Control': 'no-store' }, { requestId });
    response.headers.append('Set-Cookie', analyticsOptOutCookie(true, hostname, protocol === 'https:'));
    for (const cookie of expiredZarazCookies(request, hostname)) response.headers.append('Set-Cookie', cookie);
    return response;
}
