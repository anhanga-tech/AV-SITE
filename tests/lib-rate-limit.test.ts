import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRateLimit, type RateLimitRedis } from '../lib/rate-limit.ts';
import { setErrorTrackerForTests, resetErrorTrackerForTests } from '../lib/error-tracking.ts';

function uid(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Deletes UPSTASH env vars for the duration of a test and restores them in after(). */
function useInMemoryFallback(t: { after: (fn: () => void) => void }): void {
    const savedUrl = process.env.UPSTASH_REDIS_REST_URL;
    const savedToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    t.after(() => {
        if (savedUrl === undefined) {
            delete process.env.UPSTASH_REDIS_REST_URL;
        } else {
            process.env.UPSTASH_REDIS_REST_URL = savedUrl;
        }
        if (savedToken === undefined) {
            delete process.env.UPSTASH_REDIS_REST_TOKEN;
        } else {
            process.env.UPSTASH_REDIS_REST_TOKEN = savedToken;
        }
    });
}

test('rate limit allows first request in window', async (t) => {
    useInMemoryFallback(t);

    const result = await checkRateLimit(`10.0.0.${uid()}`, {
        limit: 5,
        windowMs: 60_000,
        prefix: `test-rl-first-${uid()}`,
    });

    assert.equal(result.allowed, true);
    assert.equal(result.remaining, 4);
    assert.ok(result.resetIn > 0);
});

test('rate limit allows all requests within limit', async (t) => {
    useInMemoryFallback(t);

    const ip = `10.1.0.${uid()}`;
    const prefix = `test-rl-within-${uid()}`;
    const limit = 3;

    for (let i = 0; i < limit; i++) {
        const result = await checkRateLimit(ip, { limit, windowMs: 60_000, prefix });
        assert.equal(result.allowed, true, `request ${i + 1} should be allowed`);
    }
});

test('rate limit blocks request that exceeds limit and returns retryAfter', async (t) => {
    useInMemoryFallback(t);

    const ip = `10.2.0.${uid()}`;
    const prefix = `test-rl-exceed-${uid()}`;

    for (let i = 0; i < 3; i++) {
        await checkRateLimit(ip, { limit: 3, windowMs: 60_000, prefix });
    }

    const exceeded = await checkRateLimit(ip, { limit: 3, windowMs: 60_000, prefix });

    assert.equal(exceeded.allowed, false);
    assert.equal(exceeded.remaining, 0);
    assert.ok(exceeded.resetIn > 0, 'resetIn should indicate when to retry');
});

test('rate limit correctly decrements remaining count on each request', async (t) => {
    useInMemoryFallback(t);

    const ip = `10.3.0.${uid()}`;
    const prefix = `test-rl-decrement-${uid()}`;
    const limit = 5;

    for (let i = 0; i < limit; i++) {
        const result = await checkRateLimit(ip, { limit, windowMs: 60_000, prefix });
        assert.equal(result.remaining, limit - (i + 1));
    }
});

test('rate limit resets counter after window expires', async (t) => {
    useInMemoryFallback(t);

    const ip = `10.4.0.${uid()}`;
    const prefix = `test-rl-reset-${uid()}`;

    // Exhaust limit with a short window
    for (let i = 0; i < 2; i++) {
        await checkRateLimit(ip, { limit: 2, windowMs: 10, prefix });
    }

    const blocked = await checkRateLimit(ip, { limit: 2, windowMs: 10, prefix });
    assert.equal(blocked.allowed, false);

    // Wait for window to expire
    await new Promise((resolve) => setTimeout(resolve, 30));

    const fresh = await checkRateLimit(ip, { limit: 2, windowMs: 10, prefix });
    assert.equal(fresh.allowed, true, 'should be allowed in new window');
    assert.equal(fresh.remaining, 1);
});

test('in-memory fallback works correctly without Redis configured', async (t) => {
    useInMemoryFallback(t);

    const ip = `10.5.0.${uid()}`;
    const prefix = `test-rl-fallback-${uid()}`;

    const r1 = await checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix });
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);

    const r2 = await checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix });
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);

    const r3 = await checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix });
    assert.equal(r3.allowed, false);
});

// --- Edge runtime safe-fail tests ---

/** Sets CF_PAGES for the duration of a test to simulate edge runtime. */
function useEdgeRuntime(t: { after: (fn: () => void) => void }): void {
    const saved = process.env.CF_PAGES;
    process.env.CF_PAGES = '1';
    t.after(() => {
        if (saved === undefined) delete process.env.CF_PAGES;
        else process.env.CF_PAGES = saved;
    });
}

test('edge runtime: denies when Redis is not configured (safe-fail)', async (t) => {
    useEdgeRuntime(t);
    useInMemoryFallback(t);
    useRateLimitSecret(t, 'test-rate-limit-secret');

    const result = await checkRateLimit(`edge-${uid()}`, {
        limit: 100,
        windowMs: 60_000,
        prefix: `test-rl-edge-no-redis-${uid()}`,
    });

    assert.equal(result.allowed, false, 'should deny when Redis is absent on edge runtime');
    assert.equal(result.remaining, 0);
    assert.ok(result.resetIn > 0);
});

test('edge runtime: in-memory fallback is not used (safe-fail preserves deny across calls)', async (t) => {
    useEdgeRuntime(t);
    useInMemoryFallback(t);
    useRateLimitSecret(t, 'test-rate-limit-secret');

    const ip = `edge-multi-${uid()}`;
    const prefix = `test-rl-edge-multi-${uid()}`;

    // Multiple requests should all be denied, not counted against in-memory store
    for (let i = 0; i < 3; i++) {
        const result = await checkRateLimit(ip, { limit: 100, windowMs: 60_000, prefix });
        assert.equal(result.allowed, false, `request ${i + 1} should be denied on edge without Redis`);
    }
});

test('local dev: in-memory fallback still works when edge runtime is not detected', async (t) => {
    // Ensure neither CF_PAGES nor VERCEL_ENV is set (local dev scenario)
    const savedCf = process.env.CF_PAGES;
    const savedVercel = process.env.VERCEL_ENV;
    delete process.env.CF_PAGES;
    delete process.env.VERCEL_ENV;
    t.after(() => {
        if (savedCf === undefined) delete process.env.CF_PAGES;
        else process.env.CF_PAGES = savedCf;
        if (savedVercel === undefined) delete process.env.VERCEL_ENV;
        else process.env.VERCEL_ENV = savedVercel;
    });
    useInMemoryFallback(t);

    const ip = `local-${uid()}`;
    const prefix = `test-rl-local-dev-${uid()}`;

    const r1 = await checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix });
    assert.equal(r1.allowed, true, 'first request should be allowed in local dev');

    const r2 = await checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix });
    assert.equal(r2.allowed, true);

    const r3 = await checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix });
    assert.equal(r3.allowed, false, 'request over limit should be blocked in local dev');
});

test('in-memory store GC runs when size exceeds 2000 and cleans expired entries', async (t) => {
    useInMemoryFallback(t);

    // Create 2100 entries with a 1ms window so they expire almost immediately.
    // The store accumulates entries from all tests in this process, so total
    // size will exceed the GC threshold (2000) once these are added.
    const gcPrefix = `test-rl-gc-${uid()}`;

    for (let i = 0; i < 2100; i++) {
        await checkRateLimit(`gc-ip-${i}-${uid()}`, {
            limit: 1,
            windowMs: 1,
            prefix: gcPrefix,
        });
    }

    // Wait for entries to expire
    await new Promise((resolve) => setTimeout(resolve, 15));

    // This call triggers GC (store.size > 2000). After cleanup, the new
    // request should go through normally since it's a fresh key.
    const result = await checkRateLimit(`gc-trigger-${uid()}`, {
        limit: 5,
        windowMs: 60_000,
        prefix: `test-rl-post-gc-${uid()}`,
    });

    assert.equal(result.allowed, true);
    assert.equal(result.remaining, 4);
});

// --- Pseudonymous storage key (issue #1642) ---

function useRateLimitSecret(t: { after: (fn: () => void) => void }, secret: string | undefined): void {
    const saved = process.env.RATE_LIMIT_KEY_SECRET;
    if (secret === undefined) delete process.env.RATE_LIMIT_KEY_SECRET;
    else process.env.RATE_LIMIT_KEY_SECRET = secret;
    t.after(() => {
        if (saved === undefined) delete process.env.RATE_LIMIT_KEY_SECRET;
        else process.env.RATE_LIMIT_KEY_SECRET = saved;
    });
}

interface FakeRedis {
    client: RateLimitRedis;
    incrKeys: string[];
    incrCalls: number;
    /** Number of `exec()` round trips (one per limiter check). */
    execCalls: number;
    /** Standalone `expire()` round trips outside the pipeline. */
    standaloneExpireCalls: number;
}

function createFakeRedis(options?: { failExec?: boolean }): FakeRedis {
    const counts = new Map<string, { count: number; ttl: number }>();
    const incrKeys: string[] = [];
    let execCalls = 0;
    let standaloneExpireCalls = 0;
    const client: RateLimitRedis = {
        pipeline() {
            const ops: Array<() => number> = [];
            return {
                incr(key: string) {
                    incrKeys.push(key);
                    const entry = counts.get(key) ?? { count: 0, ttl: -1 };
                    entry.count += 1;
                    counts.set(key, entry);
                    ops.push(() => entry.count);
                },
                expire(key: string, seconds: number, option?: 'NX') {
                    ops.push(() => {
                        const entry = counts.get(key);
                        if (!entry) return 0;
                        if (option === 'NX' && entry.ttl >= 0) return 0;
                        entry.ttl = seconds;
                        return 1;
                    });
                },
                ttl(key: string) {
                    ops.push(() => counts.get(key)?.ttl ?? -1);
                },
                async exec() {
                    execCalls += 1;
                    if (options?.failExec) throw new Error('redis unavailable');
                    return ops.map((op) => op());
                },
            };
        },
        async expire(key: string, seconds: number) {
            standaloneExpireCalls += 1;
            const entry = counts.get(key);
            if (entry) entry.ttl = seconds;
            return 1;
        },
    };
    return {
        client,
        incrKeys,
        get incrCalls() {
            return incrKeys.length;
        },
        get execCalls() {
            return execCalls;
        },
        get standaloneExpireCalls() {
            return standaloneExpireCalls;
        },
    };
}

test('first hit in a window sets the expiry inside the same Redis round trip', async (t) => {
    useRateLimitSecret(t, 'test-rate-limit-secret');
    const redis = createFakeRedis();
    const ip = `203.0.113.${uid()}`;
    const prefix = `test-rl-one-rtt-${uid()}`;

    const first = await checkRateLimit(ip, { limit: 5, windowMs: 60_000, prefix }, redis.client);
    const second = await checkRateLimit(ip, { limit: 5, windowMs: 60_000, prefix }, redis.client);

    assert.equal(redis.execCalls, 2, 'one pipeline round trip per check');
    assert.equal(redis.standaloneExpireCalls, 0, 'no extra sequential EXPIRE round trip');
    assert.equal(first.resetIn, 60_000, 'first hit reports the full window');
    assert.equal(second.resetIn, 60_000);
    assert.equal(second.remaining, 3);
});

test('redis key is an HMAC of the IP, stable per client, and distinct across clients', async (t) => {
    useRateLimitSecret(t, 'test-rate-limit-secret');
    const redis = createFakeRedis();
    const prefix = `test-rl-hmac-${uid()}`;
    const ipA = `203.0.113.${uid()}`;
    const ipB = `198.51.100.${uid()}`;

    const first = await checkRateLimit(ipA, { limit: 5, windowMs: 60_000, prefix }, redis.client);
    const second = await checkRateLimit(ipA, { limit: 5, windowMs: 60_000, prefix }, redis.client);
    const other = await checkRateLimit(ipB, { limit: 5, windowMs: 60_000, prefix }, redis.client);

    assert.equal(redis.incrKeys.length, 3);
    assert.equal(redis.incrKeys[0], redis.incrKeys[1], 'the same IP must reuse the same Redis key');
    assert.notEqual(redis.incrKeys[0], redis.incrKeys[2], 'different IPs must not share a Redis key');
    for (const key of redis.incrKeys) {
        assert.equal(key.includes(ipA), false, `Redis key must not contain ${ipA}`);
        assert.equal(key.includes(ipB), false, `Redis key must not contain ${ipB}`);
        assert.match(key, new RegExp(`^${prefix}:[0-9a-f]{32}$`));
    }
    assert.equal(first.subjectKey, second.subjectKey);
    assert.notEqual(first.subjectKey, other.subjectKey);
    assert.equal(redis.incrKeys[0], `${prefix}:${first.subjectKey}`);
});

test('redis counters still enforce the limit after the IP is pseudonymized', async (t) => {
    useRateLimitSecret(t, 'test-rate-limit-secret');
    const redis = createFakeRedis();
    const ip = `203.0.113.${uid()}`;
    const prefix = `test-rl-hmac-limit-${uid()}`;

    const first = await checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix }, redis.client);
    const second = await checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix }, redis.client);
    const third = await checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix }, redis.client);

    assert.equal(first.allowed, true);
    assert.equal(first.remaining, 1);
    assert.equal(second.allowed, true);
    assert.equal(second.remaining, 0);
    assert.equal(third.allowed, false);
    assert.equal(third.remaining, 0);
    assert.equal(redis.incrKeys.every((key) => key === redis.incrKeys[0]), true);
});

test('subject key changes when RATE_LIMIT_KEY_SECRET changes', async (t) => {
    const ip = `203.0.113.${uid()}`;
    const prefix = `test-rl-secret-rotation-${uid()}`;

    useRateLimitSecret(t, 'secret-a');
    const withA = await checkRateLimit(ip, { limit: 5, windowMs: 60_000, prefix });
    process.env.RATE_LIMIT_KEY_SECRET = 'secret-b';
    const withB = await checkRateLimit(ip, { limit: 5, windowMs: 60_000, prefix });

    assert.notEqual(withA.subjectKey, withB.subjectKey);
    assert.match(withA.subjectKey ?? '', /^[0-9a-f]{32}$/);
    assert.match(withB.subjectKey ?? '', /^[0-9a-f]{32}$/);
});

test('edge runtime without RATE_LIMIT_KEY_SECRET denies before touching Redis and does not log the IP', async (t) => {
    useEdgeRuntime(t);
    useRateLimitSecret(t, undefined);
    const redis = createFakeRedis();
    const ip = `203.0.113.${uid()}`;
    const prefix = `test-rl-missing-secret-${uid()}`;
    const reports: unknown[] = [];

    setErrorTrackerForTests((_error, context) => {
        reports.push(context);
    });
    t.after(() => resetErrorTrackerForTests());

    const result = await checkRateLimit(ip, { limit: 5, windowMs: 60_000, prefix }, redis.client);

    assert.equal(result.allowed, false);
    assert.equal(result.serviceUnavailable, true);
    assert.equal(result.subjectKey, undefined);
    assert.equal(redis.incrCalls, 0, 'Redis must not be written when the key secret is missing');

    const serialized = JSON.stringify(reports);
    assert.equal(serialized.includes(ip), false);
    assert.match(serialized, /RATE_LIMIT_KEY_SECRET/);
    assert.match(serialized, new RegExp(prefix));
});

test('edge runtime Redis errors log the subject key and not the plaintext IP', async (t) => {
    useEdgeRuntime(t);
    useRateLimitSecret(t, 'test-rate-limit-secret');
    const redis = createFakeRedis({ failExec: true });
    const ip = `198.51.100.${uid()}`;
    const prefix = `test-rl-redis-error-log-${uid()}`;
    const reports: unknown[] = [];

    setErrorTrackerForTests((_error, context) => {
        reports.push(context);
    });
    t.after(() => resetErrorTrackerForTests());

    const result = await checkRateLimit(ip, { limit: 5, windowMs: 60_000, prefix }, redis.client);

    assert.equal(result.allowed, false);
    assert.equal(result.serviceUnavailable, true);
    assert.match(result.subjectKey ?? '', /^[0-9a-f]{32}$/);

    const serialized = JSON.stringify(reports);
    assert.equal(serialized.includes(ip), false);
    assert.equal(serialized.includes(result.subjectKey ?? 'missing-subject-key'), true);
});

test('IPv6 addresses of the same /64 share one bucket; other networks do not', async (t) => {
    useRateLimitSecret(t, 'test-rate-limit-secret');
    const redis = createFakeRedis();
    const prefix = `test-rl-v6-${uid()}`;
    const check = (ip: string) => checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix }, redis.client);

    const first = await check('2001:db8:1:2::1');
    const second = await check('2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd');
    const third = await check('2001:db8:1:2:ffff::9');
    const neighbor = await check('2001:db8:1:3::1');

    assert.equal(first.subjectKey, second.subjectKey);
    assert.equal(first.subjectKey, third.subjectKey);
    assert.equal(third.allowed, false);
    assert.notEqual(first.subjectKey, neighbor.subjectKey);
    assert.equal(neighbor.allowed, true);
});

test('IPv4-mapped IPv6 uses the IPv4 bucket, and distinct mapped addresses stay apart', async (t) => {
    useRateLimitSecret(t, 'test-rate-limit-secret');
    const redis = createFakeRedis();
    const prefix = `test-rl-v4mapped-${uid()}`;
    const check = (ip: string) => checkRateLimit(ip, { limit: 2, windowMs: 60_000, prefix }, redis.client);

    const plain = await check('192.0.2.10');
    const mapped = await check('::ffff:192.0.2.10');
    const other = await check('::ffff:192.0.2.11');

    assert.equal(mapped.subjectKey, plain.subjectKey);
    assert.notEqual(other.subjectKey, plain.subjectKey);
});

test('a malformed address keeps its own bucket instead of throwing', async (t) => {
    useRateLimitSecret(t, 'test-rate-limit-secret');
    const redis = createFakeRedis();
    const prefix = `test-rl-v6-bad-${uid()}`;
    const options = { limit: 2, windowMs: 60_000, prefix };

    const bad = await checkRateLimit('not:an:ip', options, redis.client);
    const unknown = await checkRateLimit('unknown', options, redis.client);

    assert.equal(bad.allowed, true);
    assert.notEqual(bad.subjectKey, unknown.subjectKey);
});
