/**
 * Oposição à medição de audiência (Art. 18, § 2º, LGPD; issue #1663).
 *
 * O estado vive num cookie, e não no localStorage, porque três leitores dependem dele:
 * o gate do Traks em index.html, os geradores de client id e o gatilho de bloqueio do GA4
 * no Zaraz, que roda na borda e só enxerga cookies. Nome e valor são contrato com a
 * configuração do Zaraz (docs/ops/analytics-opt-out.md).
 */
export const ANALYTICS_OPT_OUT_COOKIE = 'anhanga_analytics_optout';

// 400 dias é o teto do Chrome. A visita seguinte renova (persistAnalyticsOptOut).
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;
const ROOT_DOMAIN = 'anhanga.tur.br';

/** Domínio comum aos subdomínios de produção, ou null em dev e nas prévias. */
export function sharedCookieDomain(hostname: string): string | null {
  return hostname === ROOT_DOMAIN || hostname.endsWith(`.${ROOT_DOMAIN}`) ? ROOT_DOMAIN : null;
}

/** Serve ao navegador e ao servidor: os dois precisam gravar o mesmo cookie. */
export function analyticsOptOutCookie(optedOut: boolean, hostname: string, secure: boolean): string {
  const domain = sharedCookieDomain(hostname);
  return [
    `${ANALYTICS_OPT_OUT_COOKIE}=${optedOut ? '1' : ''}`,
    `Max-Age=${optedOut ? MAX_AGE_SECONDS : 0}`,
    'Path=/',
    ...(domain ? [`Domain=${domain}`] : []),
    'SameSite=Lax',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

export function hasAnalyticsOptOut(): boolean {
  if (typeof document === 'undefined') return false;
  return (document.cookie ?? '').split(';').some((cookie) => cookie.trim() === `${ANALYTICS_OPT_OUT_COOKIE}=1`);
}

let renewal: AbortController | null = null;

export function writeAnalyticsOptOut(optedOut: boolean): void {
  // Uma renovação ainda em curso regravaria a recusa por cima da escolha nova.
  renewal?.abort();
  document.cookie = analyticsOptOutCookie(optedOut, window.location.hostname, window.location.protocol === 'https:');
}

/**
 * Regrava a recusa pelo servidor. O Safari apaga em 7 dias o cookie criado por JavaScript,
 * e só o servidor alcança os cookies HttpOnly do GA4 no Zaraz.
 */
export async function persistAnalyticsOptOut(): Promise<void> {
  if (!hasAnalyticsOptOut()) return;
  renewal?.abort();
  renewal = new AbortController();
  try {
    // Sem keepalive: a renovação precisa morrer com a página, pelo mesmo motivo do abort.
    await fetch('/api/analytics-opt-out', { method: 'POST', signal: renewal.signal });
  } catch {
    // O cookie local já vale; a próxima visita tenta de novo.
  }
}
