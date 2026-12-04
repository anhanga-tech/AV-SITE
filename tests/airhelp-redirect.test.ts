import test from 'node:test';
import assert from 'node:assert/strict';
import { AIRHELP_PARTNER_URL, handleAirhelpRequest } from '../lib/airhelp-redirect.ts';
import { onRequest } from '../functions/[[path]].ts';

const ORIGIN = 'https://www.anhanga.tur.br';
const VARIANTS = ['/airhelp', '/AirHelp', '/AIRHELP', '/Airhelp', '/aIrHeLp'];

test('the partner URL keeps the literal partner code', () => {
    assert.equal(AIRHELP_PARTNER_URL, 'https://funnel.airhelp.com/partners/anhanga_tur');
});

for (const path of VARIANTS.flatMap((p) => [p, `${p}/`])) {
    test(`${path} answers 302 to the AirHelp partner funnel, uncached`, () => {
        const response = handleAirhelpRequest(new Request(`${ORIGIN}${path}`));
        assert.ok(response);
        assert.equal(response.status, 302);
        assert.equal(response.headers.get('Location'), AIRHELP_PARTNER_URL);
        assert.equal(response.headers.get('Cache-Control'), 'no-store');
        assert.equal(response.headers.get('Set-Cookie'), null);
    });
}

test('HEAD redirects too; other methods fall through', () => {
    assert.equal(handleAirhelpRequest(new Request(`${ORIGIN}/airhelp`, { method: 'HEAD' }))?.status, 302);
    assert.equal(handleAirhelpRequest(new Request(`${ORIGIN}/airhelp`, { method: 'POST' })), null);
});

test('similar paths are not redirected', () => {
    for (const path of ['/airhelps', '/airhelp/x', '/blog/airhelp', '/air-help', '/']) {
        assert.equal(handleAirhelpRequest(new Request(`${ORIGIN}${path}`)), null, path);
    }
});

test('a query string is not forwarded to the partner', () => {
    const response = handleAirhelpRequest(new Request(`${ORIGIN}/airhelp/?utm_source=x`));
    assert.equal(response?.headers.get('Location'), AIRHELP_PARTNER_URL);
});

test('the catch-all Pages function answers /AirHelp/ before serving the SPA', async () => {
    let nextCalled = false;
    const response = await onRequest({
        request: new Request(`${ORIGIN}/AirHelp/`),
        next: async () => {
            nextCalled = true;
            return new Response('spa');
        },
        env: {},
    });
    assert.equal(nextCalled, false);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), AIRHELP_PARTNER_URL);
});
