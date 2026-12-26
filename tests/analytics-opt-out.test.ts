import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/analytics-opt-out.ts';
import { ANALYTICS_OPT_OUT_COOKIE, analyticsOptOutCookie } from '../lib/analytics-opt-out.ts';

const post = (cookie = '', url = 'https://www.anhanga.tur.br/api/analytics-opt-out') =>
  handler(new Request(url, { method: 'POST', headers: cookie ? { cookie } : {} }));

test('o nome e o valor do cookie seguem o contrato com o gatilho do Zaraz', () => {
  assert.match(analyticsOptOutCookie(true, 'www.anhanga.tur.br', true), /^anhanga_analytics_optout=1;/);
});

test('a recusa vale em todos os subdomínios de produção e só no host fora deles', () => {
  assert.match(analyticsOptOutCookie(true, 'www.anhanga.tur.br', true), /; Domain=anhanga\.tur\.br;/);
  assert.match(analyticsOptOutCookie(true, 'anhanga.tur.br', true), /; Domain=anhanga\.tur\.br;/);
  assert.doesNotMatch(analyticsOptOutCookie(true, 'fakeanhanga.tur.br', true), /Domain=/);
  assert.doesNotMatch(analyticsOptOutCookie(true, '127.0.0.1', false), /Domain=|Secure/);
});

test('o servidor grava a recusa por 400 dias, legível pelo gate do Traks', async () => {
  const response = await post();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const [cookie, ...rest] = response.headers.getSetCookie();
  assert.equal(cookie, analyticsOptOutCookie(true, 'www.anhanga.tur.br', true));
  assert.match(cookie, /Max-Age=34560000/);
  assert.doesNotMatch(cookie, /HttpOnly/);
  assert.deepEqual(rest, []);
});

test('o servidor apaga só os cookies do GA4 no Zaraz', async () => {
  const response = await post('cfz_google-analytics_v4=abc; cfzs_google-analytics_v4=def; cfz_facebook-pixel=x; zaraz-consent=y; tracking_data=z');
  const cookies = response.headers.getSetCookie().join('\n');
  for (const domain of ['', '; Domain=www.anhanga.tur.br', '; Domain=anhanga.tur.br']) {
    assert.ok(cookies.includes(`cfz_google-analytics_v4=; Max-Age=0; Path=/${domain}; HttpOnly`), domain || 'host-only');
  }
  const names = response.headers.getSetCookie().slice(1).map((cookie) => {
    assert.match(cookie, /Max-Age=0; Path=\//);
    return cookie.split('=')[0];
  });
  assert.deepEqual([...new Set(names)], ['cfz_google-analytics_v4', 'cfzs_google-analytics_v4']);
});

test('só aceita POST e nunca religa a medição', async () => {
  const response = await handler(new Request('https://www.anhanga.tur.br/api/analytics-opt-out'));
  assert.equal(response.status, 405);
  assert.equal(response.headers.getSetCookie().length, 0);
  const forged = await handler(new Request('https://www.anhanga.tur.br/api/analytics-opt-out?optedOut=false', { method: 'POST', body: '{"optedOut":false}' }));
  assert.ok(forged.headers.getSetCookie()[0].startsWith(`${ANALYTICS_OPT_OUT_COOKIE}=1;`));
});

test('recusa pedido vindo de outro site', async () => {
  const response = await handler(new Request('https://www.anhanga.tur.br/api/analytics-opt-out', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'cross-site' },
  }));
  assert.equal(response.status, 403);
  assert.equal(response.headers.getSetCookie().length, 0);
});
