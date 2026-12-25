/**
 * Server-side half of the NPS invitation (issue #1814). The link carries only a
 * random id (`v2.<id>.<hmac>`, lib/nps-invite.ts); who it belongs to is here.
 *
 * One Redis key per invite, `nps:invite:rec:<sha256(id)>`: hashed, so a dump of
 * the store can't be turned back into working links. The record holds the Odoo
 * `res.partner` id, the first name for the greeting, and the expiry — never the
 * e-mail. Its TTL is the invite's validity, it is deleted once the survey is
 * answered, and deleting it earlier revokes that one invite.
 *
 * Single use stays in lib/nps-invite-replay.ts, keyed by the same hash.
 *
 * Never log the token, the id or the partner id.
 */
import { z } from 'zod';

import { logger } from './logger';
import {
    createOpaqueNpsToken,
    isOpaqueNpsToken,
    NPS_INVITE_DEFAULT_MAX_AGE_MS,
    readOpaqueNpsToken,
    verifyLegacyNpsInviteToken,
} from './nps-invite';
import { getRedisClient, isEdgeRuntime, type RedisClientLike } from './redis-client';

const RECORD_KEY_PREFIX = 'nps:invite:rec';

export type NpsInviteRedis = Pick<RedisClientLike, 'set' | 'mget' | 'del'>;

export interface NpsInviteStoreDeps {
    redis?: NpsInviteRedis;
}

const recordSchema = z.object({
    partnerId: z.number().int().positive(),
    firstname: z.string().min(1).max(100),
    /** Expiry, epoch milliseconds. */
    exp: z.number().int().positive(),
});

interface InviteBase {
    firstname: string;
    /** Expiry, epoch milliseconds. */
    exp: number;
    /** Single-use key for lib/nps-invite-replay.ts; safe to log. */
    useId: string;
}

/** `opaque` writes to one known Odoo contact; `legacy` still matches by e-mail. */
export type NpsInvite =
    | (InviteBase & { kind: 'opaque'; partnerId: number })
    | (InviteBase & { kind: 'legacy'; email: string });

export type NpsInviteLookup =
    | { status: 'valid'; invite: NpsInvite }
    | { status: 'invalid'; reason: 'malformed' | 'signature_mismatch' | 'expired' | 'not_found' }
    /** The store couldn't be read: the invite may well be good, so don't call it invalid. */
    | { status: 'unavailable' };

// Local dev and tests only: module state resets per request on edge runtimes.
const inMemoryRecords = new Map<string, string>();
const inMemoryRedis: NpsInviteRedis = {
    async set(key: string, value: string) {
        inMemoryRecords.set(key, value);
        return 'OK';
    },
    async mget(...keys: string[]) {
        return keys.map((key) => inMemoryRecords.get(key) ?? null);
    },
    async del(key: string) {
        inMemoryRecords.delete(key);
    },
};

async function resolveRedis(deps: NpsInviteStoreDeps): Promise<NpsInviteRedis> {
    const redis = deps.redis ?? (await getRedisClient());
    if (redis) return redis;
    if (isEdgeRuntime()) throw new Error('NPS_INVITE_STORE: Redis unavailable');
    return inMemoryRedis;
}

async function hashId(id: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function recordKey(hash: string): string {
    return `${RECORD_KEY_PREFIX}:${hash}`;
}

/** Upstash deserializes JSON on read; the in-memory store returns the string written. */
function parseRecord(value: unknown): z.infer<typeof recordSchema> | null {
    let candidate = value;
    if (typeof value === 'string') {
        try {
            candidate = JSON.parse(value);
        } catch {
            return null;
        }
    }
    return recordSchema.safeParse(candidate).data ?? null;
}

/** Stores a new invite and returns its token. Throws when the store can't be written. */
export async function issueNpsInvite(
    params: { partnerId: number; firstname: string; expiresInMs?: number },
    secret: string,
    deps: NpsInviteStoreDeps = {},
): Promise<{ token: string; expiresAt: number }> {
    const lifetimeMs = params.expiresInMs ?? NPS_INVITE_DEFAULT_MAX_AGE_MS;
    const expiresAt = Math.floor(Date.now() + lifetimeMs);
    const record = recordSchema.parse({
        partnerId: params.partnerId,
        firstname: params.firstname.trim(),
        exp: expiresAt,
    });
    const [redis, { token, id }] = await Promise.all([resolveRedis(deps), createOpaqueNpsToken(secret)]);
    const stored = await redis.set(recordKey(await hashId(id)), JSON.stringify(record), {
        ex: Math.max(1, Math.ceil(lifetimeMs / 1000)),
    });
    if (stored !== 'OK') throw new Error('NPS_INVITE_STORE: invite not stored');
    return { token, expiresAt };
}

async function resolveOpaque(token: string, secret: string, deps: NpsInviteStoreDeps): Promise<NpsInviteLookup> {
    const id = await readOpaqueNpsToken(token, secret);
    if (!id) return { status: 'invalid', reason: 'signature_mismatch' };

    const hash = await hashId(id);
    let stored: unknown;
    try {
        const redis = await resolveRedis(deps);
        [stored] = await redis.mget(recordKey(hash));
    } catch (error) {
        logger.error('NPS_INVITE_STORE', {
            stage: 'read_failed',
            errorName: error instanceof Error ? error.name : typeof error,
        });
        return { status: 'unavailable' };
    }

    const record = parseRecord(stored);
    if (!record) return { status: 'invalid', reason: 'not_found' };
    if (Date.now() > record.exp) return { status: 'invalid', reason: 'expired' };
    return { status: 'valid', invite: { kind: 'opaque', ...record, useId: hash } };
}

/** Resolves a link's token, current or legacy. Does not check single use. */
export async function resolveNpsInvite(
    token: string,
    secret: string,
    deps: NpsInviteStoreDeps = {},
): Promise<NpsInviteLookup> {
    if (isOpaqueNpsToken(token)) return resolveOpaque(token, secret, deps);

    const legacy = await verifyLegacyNpsInviteToken(token, secret);
    if (!legacy.valid) return { status: 'invalid', reason: legacy.reason };
    const { email, firstname, exp, jti } = legacy.payload;
    return { status: 'valid', invite: { kind: 'legacy', email, firstname, exp, useId: jti } };
}

/**
 * Deletes one invite's record, so its link stops working. Also run after a
 * successful submit, to drop the first name as soon as it has no use. Returns
 * false for a legacy or forged token, which has no record to delete.
 */
export async function revokeNpsInvite(
    token: string,
    secret: string,
    deps: NpsInviteStoreDeps = {},
): Promise<boolean> {
    const id = await readOpaqueNpsToken(token, secret);
    if (!id) return false;
    const redis = await resolveRedis(deps);
    await redis.del(recordKey(await hashId(id)));
    return true;
}
