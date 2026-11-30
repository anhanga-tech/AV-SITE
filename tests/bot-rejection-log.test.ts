import test from 'node:test';
import assert from 'node:assert/strict';

import {
    BOT_REJECTION_TTL_SECONDS,
    botRejectionKey,
    recordBotRejection,
} from '../lib/bot-rejection-log.ts';
import type { RedisClientLike } from '../lib/redis-client.ts';

// Descarte anti-robô consultável: o formulário responde 200 igual ao sucesso,
// e o registro por requestId é o que mostra que o envio foi descartado.

function fakeRedis(fail = false) {
    const writes: Array<{ key: string; value: string; opts: unknown }> = [];
    const client = {
        set: async (key: string, value: string, opts: unknown) => {
            if (fail) throw new Error('redis down');
            writes.push({ key, value, opts });
            return 'OK';
        },
    } as unknown as RedisClientLike;
    return { client, writes };
}

test('recordBotRejection grava por requestId com TTL de 7 dias e sem dado pessoal', async () => {
    const { client, writes } = fakeRedis();
    await recordBotRejection(client, {
        requestId: 'req-1',
        form: 'SUBMIT_CONTACT',
        reason: 'timing',
        elapsedMs: 812,
        at: '2026-11-30T17:00:00.000Z',
    });

    assert.equal(writes.length, 1);
    assert.equal(writes[0].key, botRejectionKey('req-1'));
    assert.equal(writes[0].key, 'bot-rejected:req-1');
    assert.deepEqual(writes[0].opts, { ex: BOT_REJECTION_TTL_SECONDS });
    assert.deepEqual(JSON.parse(writes[0].value), {
        requestId: 'req-1',
        form: 'SUBMIT_CONTACT',
        reason: 'timing',
        elapsedMs: 812,
        at: '2026-11-30T17:00:00.000Z',
    });
});

test('recordBotRejection sem Redis ou com Redis fora não lança', async () => {
    await recordBotRejection(null, { requestId: 'r', form: 'f', reason: 'honeypot', elapsedMs: null, at: 'x' });
    await assert.doesNotReject(
        recordBotRejection(fakeRedis(true).client, { requestId: 'r', form: 'f', reason: 'honeypot', elapsedMs: null, at: 'x' }),
    );
});

