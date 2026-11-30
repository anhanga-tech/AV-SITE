import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
    BOT_REJECTION_TTL_SECONDS,
    botRejectionKey,
    recordBotRejection,
} from '../lib/bot-rejection-log.ts';
import { useAntiBot } from '../hooks/useAntiBot.ts';
import { ELAPSED_TIME_FIELD } from '../lib/bot-detection.ts';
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

test('useAntiBot.restartTimer passa a medir o tempo desde a abertura do formulário', () => {
    const realNow = Date.now;
    let now = 1_000_000;
    Date.now = () => now;
    try {
        let elapsedBefore = -1;
        let elapsedAfter = -1;
        const Harness: React.FC = () => {
            const { getAntiBotFields, restartTimer } = useAntiBot();
            now += 60_000; // visita longa antes de abrir o formulário
            elapsedBefore = getAntiBotFields()[ELAPSED_TIME_FIELD];
            restartTimer();
            now += 1_000; // envio 1 s depois de abrir
            elapsedAfter = getAntiBotFields()[ELAPSED_TIME_FIELD];
            return null;
        };
        renderToStaticMarkup(React.createElement(Harness));
        assert.equal(elapsedBefore, 60_000, 'sem restart, conta desde a montagem');
        assert.equal(elapsedAfter, 1_000, 'depois do restart, conta desde a abertura');
    } finally {
        Date.now = realNow;
    }
});
