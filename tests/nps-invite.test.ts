import test from 'node:test';
import assert from 'node:assert/strict';
import { createOpaqueNpsToken, isOpaqueNpsToken, readOpaqueNpsToken, verifyLegacyNpsInviteToken } from '../lib/nps-invite.ts';
import { createLegacyNpsToken } from './nps-legacy-token.ts';

const SECRET = 'a-test-secret';

test('verifyLegacyNpsInviteToken still reads a valid link sent before the opaque format', async () => {
    const token = await createLegacyNpsToken({ email: 'ana@example.com', firstname: 'Ana' }, SECRET);
    const result = await verifyLegacyNpsInviteToken(token, SECRET);

    assert.equal(result.valid, true);
    if (!result.valid) return;
    assert.equal(result.payload.email, 'ana@example.com');
    assert.equal(result.payload.firstname, 'Ana');
    assert.ok(result.payload.exp > Date.now());
    assert.ok(result.payload.jti.length > 0);
});

test('verifyLegacyNpsInviteToken rejects a token signed with a different secret', async () => {
    const token = await createLegacyNpsToken({ email: 'ana@example.com', firstname: 'Ana' }, SECRET);
    const result = await verifyLegacyNpsInviteToken(token, 'a-different-secret');

    assert.equal(result.valid, false);
    if (result.valid) return;
    assert.equal(result.reason, 'signature_mismatch');
});

test('verifyLegacyNpsInviteToken rejects an altered payload even with a correct-looking signature', async () => {
    const token = await createLegacyNpsToken({ email: 'ana@example.com', firstname: 'Ana' }, SECRET);
    const [payloadB64, signature] = token.split('.');
    // Flip a character in the payload without re-signing.
    const tampered = `${payloadB64.slice(0, -1)}${payloadB64.slice(-1) === 'a' ? 'b' : 'a'}.${signature}`;

    const result = await verifyLegacyNpsInviteToken(tampered, SECRET);
    assert.equal(result.valid, false);
});

test('verifyLegacyNpsInviteToken rejects an expired token', async () => {
    const token = await createLegacyNpsToken({ email: 'ana@example.com', firstname: 'Ana', expiresInMs: -1000 }, SECRET);
    const result = await verifyLegacyNpsInviteToken(token, SECRET);

    assert.equal(result.valid, false);
    if (result.valid) return;
    assert.equal(result.reason, 'expired');
});

test('verifyLegacyNpsInviteToken rejects a malformed token (wrong shape)', async () => {
    for (const malformed of ['', 'no-dot-separator', 'a.b.c', '.', 'a.']) {
        const result = await verifyLegacyNpsInviteToken(malformed, SECRET);
        assert.equal(result.valid, false, `expected "${malformed}" to be rejected`);
    }
});

test('verifyLegacyNpsInviteToken rejects a payload missing required fields', async () => {
    const encoder = new TextEncoder();
    const fakePayload = btoa(String.fromCharCode(...encoder.encode(JSON.stringify({ email: 'ana@example.com' }))))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const result = await verifyLegacyNpsInviteToken(`${fakePayload}.somesignature`, SECRET);

    assert.equal(result.valid, false);
    if (result.valid) return;
    assert.equal(result.reason, 'malformed');
});

test('verifyLegacyNpsInviteToken rejects a non-finite exp instead of treating it as never-expiring', async () => {
    // `1e999` is valid JSON (a numeric literal that overflows on parse), and
    // JSON.parse('{"exp":1e999}') yields `Infinity` — typeof 'number', but not
    // finite. `Date.now() > Infinity` is always false, so a naive
    // `typeof exp === 'number'` shape check would treat this token as never
    // expiring. (A literal `NaN` can't survive this path: JSON has no NaN
    // literal, and JSON.stringify(NaN) itself collapses to `null`, which the
    // shape check already rejected before this fix — `1e999`/`Infinity` is
    // the actual reachable case.)
    const rawJson = '{"email":"ana@example.com","firstname":"Ana","exp":1e999,"jti":"fake-jti"}';
    const encoder = new TextEncoder();
    const payloadB64 = btoa(String.fromCharCode(...encoder.encode(rawJson)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const result = await verifyLegacyNpsInviteToken(`${payloadB64}.somesignature`, SECRET);

    assert.equal(result.valid, false);
    if (result.valid) return;
    assert.equal(result.reason, 'malformed');
});

test('an opaque token round-trips its id, and each one is different', async () => {
    const a = await createOpaqueNpsToken(SECRET);
    const b = await createOpaqueNpsToken(SECRET);

    assert.equal(isOpaqueNpsToken(a.token), true);
    assert.equal(await readOpaqueNpsToken(a.token, SECRET), a.id);
    assert.ok(Buffer.from(a.id, 'base64url').length >= 16, 'at least 128 random bits');
    assert.notEqual(a.id, b.id);
});

test('an opaque token is rejected when forged, altered or malformed', async () => {
    const { token, id } = await createOpaqueNpsToken(SECRET);
    const [, , signature] = token.split('.');
    const otherId = (await createOpaqueNpsToken(SECRET)).id;

    assert.equal(await readOpaqueNpsToken(token, 'a-different-secret'), null);
    for (const bad of [`v2.${otherId}.${signature}`, `v2.${id}`, `v2.${id}.`, `v2..${signature}`, `v3.${id}.${signature}`, `${token}.x`, 'v2.a.b', '']) {
        assert.equal(await readOpaqueNpsToken(bad, SECRET), null, bad);
    }
});

test('neither format passes as the other', async () => {
    const { token } = await createOpaqueNpsToken(SECRET);
    const legacy = await createLegacyNpsToken({ email: 'ana@example.com', firstname: 'Ana' }, SECRET);

    assert.equal((await verifyLegacyNpsInviteToken(token, SECRET)).valid, false);
    assert.equal(isOpaqueNpsToken(legacy), false);
    assert.equal(await readOpaqueNpsToken(legacy, SECRET), null);
});
