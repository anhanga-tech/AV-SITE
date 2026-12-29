import test, { before } from 'node:test';
import assert from 'node:assert/strict';

import { checkAccessToken, type AccessConfig } from '../lib/access-jwt.ts';

// Issue #2034: the internal proposal form trusts only tokens Cloudflare Access
// signed for its own application.

const CONFIG: AccessConfig = { teamDomain: 'https://team.example', audience: 'form-aud' };
const NOW = Date.UTC(2026, 11, 29, 12);
const SECONDS = NOW / 1000;
const VALID = { iss: CONFIG.teamDomain, aud: ['other-aud', CONFIG.audience], exp: SECONDS + 60, nbf: SECONDS };
const ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };

let keys: CryptoKeyPair;
let strangerKeys: CryptoKeyPair;
let certs: unknown;

before(async () => {
    keys = await crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify']);
    strangerKeys = await crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify']);
    certs = { keys: [{ ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'key-1' }], public_certs: [] };
});

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

async function token(claims: unknown = VALID, options: { header?: unknown; signer?: CryptoKey } = {}): Promise<string> {
    const signed = `${encode(options.header ?? { alg: 'RS256', kid: 'key-1' })}.${encode(claims)}`;
    const signature = await crypto.subtle.sign(ALGORITHM.name, options.signer ?? keys.privateKey, Buffer.from(signed));
    return `${signed}.${Buffer.from(signature).toString('base64url')}`;
}

function setup(t: test.TestContext, respond: () => Response = () => Response.json(certs)) {
    const urls: string[] = [];
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return respond();
    });
    const check = (value?: string) => checkAccessToken(
        new Request('https://site.example/', { headers: value ? { 'cf-access-jwt-assertion': value } : {} }),
        CONFIG,
        NOW,
    );
    return { urls, check };
}

test('a token signed by the team for this application is allowed', async (t) => {
    const { check, urls } = setup(t);
    assert.equal(await check(await token()), 'allowed');
    assert.deepEqual(urls, ['https://team.example/cdn-cgi/access/certs']);
});

test('a missing, malformed, expired or foreign token is denied without fetching keys', async (t) => {
    const { check, urls } = setup(t);
    const refused = [
        undefined,
        'not-a-token',
        'a.b.c',
        await token({ ...VALID, aud: 'another-app' }),
        await token({ ...VALID, iss: 'https://evil.example' }),
        await token({ ...VALID, exp: SECONDS }),
        await token({ ...VALID, nbf: SECONDS + 3600 }),
        await token({ iss: VALID.iss, aud: VALID.aud }),
        await token(VALID, { header: { alg: 'none', kid: 'key-1' } }),
        await token(VALID, { header: { alg: 'HS256', kid: 'key-1' } }),
    ];
    for (const value of refused) assert.equal(await check(value), 'denied');
    assert.deepEqual(urls, []);
});

test('a forged signature, an unknown key and an edited payload are denied', async (t) => {
    const { check } = setup(t);
    assert.equal(await check(await token(VALID, { signer: strangerKeys.privateKey })), 'denied');
    assert.equal(await check(await token(VALID, { header: { alg: 'RS256', kid: 'key-2' } })), 'denied');
    const [header, , signature] = (await token()).split('.');
    assert.equal(await check(`${header}.${encode({ ...VALID, exp: SECONDS + 9999 })}.${signature}`), 'denied');
});

test('when the keys cannot be read, access is not granted', async (t) => {
    const { check } = setup(t, () => new Response('down', { status: 500 }));
    assert.equal(await check(await token()), 'unavailable');
});
