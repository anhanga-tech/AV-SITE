import test from 'node:test';
import assert from 'node:assert/strict';
import { issueNpsInvite, resolveNpsInvite, revokeNpsInvite, type NpsInviteRedis } from '../lib/nps-invite-store.ts';
import { createLegacyNpsToken } from './nps-legacy-token.ts';

const SECRET = 'a-test-secret';

/** Like Upstash: JSON written as a string comes back parsed. */
function fakeRedis() {
    const values = new Map<string, string>();
    const ttls = new Map<string, number>();
    let reads = 0;
    const redis: NpsInviteRedis = {
        async set(key: string, value: string, opts: { ex: number }) {
            values.set(key, value);
            ttls.set(key, opts.ex);
            return 'OK';
        },
        async mget(...keys: string[]) {
            reads += 1;
            return keys.map((key) => (values.has(key) ? JSON.parse(values.get(key)!) : null));
        },
        async del(key: string) {
            values.delete(key);
        },
    };
    return { redis, values, ttls, reads: () => reads };
}

test('an issued invite resolves to its contact, and lives as long as its validity', async () => {
    const { redis, ttls } = fakeRedis();
    const { token, expiresAt } = await issueNpsInvite({ partnerId: 7, firstname: ' Ana ', expiresInMs: 60_000 }, SECRET, { redis });
    const lookup = await resolveNpsInvite(token, SECRET, { redis });

    assert.ok(lookup.status === 'valid' && lookup.invite.kind === 'opaque');
    assert.equal(lookup.invite.partnerId, 7);
    assert.equal(lookup.invite.firstname, 'Ana');
    assert.equal(lookup.invite.exp, expiresAt);
    assert.deepEqual([...ttls.values()], [60]);
});

test('a dump of the store holds no usable link', async () => {
    const { redis, values } = fakeRedis();
    const { token } = await issueNpsInvite({ partnerId: 7, firstname: 'Ana' }, SECRET, { redis });
    const [, id, signature] = token.split('.');
    const dump = JSON.stringify([...values]);

    assert.ok(!dump.includes(id) && !dump.includes(signature));
    assert.match([...values.keys()][0], /^nps:invite:rec:[0-9a-f]{64}$/);
});

test('revoking one invite leaves the others working', async () => {
    const { redis } = fakeRedis();
    const a = await issueNpsInvite({ partnerId: 1, firstname: 'Ana' }, SECRET, { redis });
    const b = await issueNpsInvite({ partnerId: 2, firstname: 'Bia' }, SECRET, { redis });

    assert.equal(await revokeNpsInvite(a.token, 'wrong-secret', { redis }), false);
    assert.equal(await revokeNpsInvite(a.token, SECRET, { redis }), true);

    assert.deepEqual(await resolveNpsInvite(a.token, SECRET, { redis }), { status: 'invalid', reason: 'not_found' });
    assert.equal((await resolveNpsInvite(b.token, SECRET, { redis })).status, 'valid');
});

test('a forged token is rejected before the store is read', async () => {
    const { redis, reads } = fakeRedis();
    const { token } = await issueNpsInvite({ partnerId: 1, firstname: 'Ana' }, 'wrong-secret', { redis });

    assert.equal((await resolveNpsInvite(token, SECRET, { redis })).status, 'invalid');
    assert.equal(reads(), 0);
});

test('an expired or corrupted record is not accepted', async () => {
    const { redis, values } = fakeRedis();
    const expired = await issueNpsInvite({ partnerId: 1, firstname: 'Ana', expiresInMs: -1000 }, SECRET, { redis });
    assert.deepEqual(await resolveNpsInvite(expired.token, SECRET, { redis }), { status: 'invalid', reason: 'expired' });

    values.set([...values.keys()][0], '{"partnerId":"1"}');
    assert.deepEqual(await resolveNpsInvite(expired.token, SECRET, { redis }), { status: 'invalid', reason: 'not_found' });
});

test('a store failure is "unavailable", not "invalid", and logs nothing from the invite', async (t) => {
    const { redis } = fakeRedis();
    const { token } = await issueNpsInvite({ partnerId: 1, firstname: 'Ana' }, SECRET, { redis });
    const logged = t.mock.method(console, 'error', () => {});
    const broken: NpsInviteRedis = { ...redis, mget: async () => { throw new Error(`boom ${token}`); } };

    assert.deepEqual(await resolveNpsInvite(token, SECRET, { redis: broken }), { status: 'unavailable' });
    assert.ok(!JSON.stringify(logged.mock.calls.map((call) => call.arguments)).includes(token));
});

test('a legacy token resolves by e-mail and has nothing to revoke', async () => {
    const { redis, reads } = fakeRedis();
    const token = await createLegacyNpsToken({ email: 'ana@example.com', firstname: 'Ana' }, SECRET);
    const lookup = await resolveNpsInvite(token, SECRET, { redis });

    assert.ok(lookup.status === 'valid' && lookup.invite.kind === 'legacy');
    assert.equal(lookup.invite.email, 'ana@example.com');
    assert.equal(reads(), 0);
    assert.equal(await revokeNpsInvite(token, SECRET, { redis }), false);
});
