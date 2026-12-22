import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { render, renderHook, fireEvent, act, cleanup, screen, waitFor } from '@testing-library/react';

import { CorpContactForm } from '../components/landings/corporativo/CorpContactForm.tsx';
import { useRetryEventId } from '../components/landings/corporativo/useRetryEventId.ts';

/*
  O Odoo deduplica `crm.lead` por event_id. Se a resposta de um envio gravado se
  perde, o reenvio dos mesmos dados precisa repetir o id; dados editados ou
  recusados precisam de um id novo.
*/

type Reply = () => Response | Promise<Response>;

const jsonReply = (status: number, body: unknown): Reply => () =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const success = jsonReply(200, { ok: true, requestId: 'req-1' });
const odooFailure = jsonReply(502, { ok: false, code: 'ODOO_ERROR', error: 'odoo upstream failed' });
const networkFailure: Reply = () => Promise.reject(new TypeError('Failed to fetch'));

const previousFetch = globalThis.fetch;
let sentIds: string[] = [];
let replies: Reply[] = [];

beforeEach(() => {
    sentIds = [];
    replies = [];
    globalThis.fetch = (async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as { event_id?: string };
        assert.ok(body.event_id, 'todo envio deve levar event_id');
        sentIds.push(body.event_id);
        const reply = replies.shift();
        assert.ok(reply, 'envio inesperado');
        return reply();
    }) as typeof fetch;
});

afterEach(() => {
    cleanup();
    globalThis.fetch = previousFetch;
});

function fill(label: RegExp, value: string) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function renderFilledForm() {
    render(React.createElement(CorpContactForm, { whatsappUrl: 'https://wa.me/5511955021519' }));
    fill(/^Nome/, 'Maria');
    fill(/^Sobrenome/, 'Santos');
    fill(/^E-mail/, 'maria@empresa.com.br');
    fill(/^WhatsApp/, '11988314487');
    fireEvent.click(screen.getByRole('checkbox'));
}

function clickSubmit() {
    fireEvent.click(screen.getByRole('button', { name: /Quero ser contatado/ }));
}

async function submitExpectingFailure() {
    const attempt = sentIds.length + 1;
    clickSubmit();
    await waitFor(() => {
        assert.equal(sentIds.length, attempt);
        assert.ok(screen.getByRole('alert'));
    });
}

async function submitExpectingSuccess() {
    clickSubmit();
    // Compara booleano, não o nó: ao falhar, o assert serializaria o DOM inteiro.
    await waitFor(() => assert.ok(screen.queryByRole('checkbox') === null));
}

for (const [name, failure] of [
    ['5xx', odooFailure],
    ['erro de rede', networkFailure],
    ['429', jsonReply(429, { ok: false, code: 'RATE_LIMITED', error: 'limite' })],
] as const) {
    test(`corporativo repete o event_id ao reenviar os mesmos dados após ${name}`, async () => {
        replies = [failure, success];
        renderFilledForm();
        await submitExpectingFailure();
        await submitExpectingSuccess();

        assert.equal(sentIds.length, 2);
        assert.equal(sentIds[1], sentIds[0]);
    });
}

test('corporativo gera novo event_id após rejeição definitiva 4xx', async () => {
    replies = [jsonReply(400, { ok: false, code: 'VALIDATION_ERROR', error: 'inválido' }), success];
    renderFilledForm();
    await submitExpectingFailure();
    await submitExpectingSuccess();

    assert.equal(sentIds.length, 2);
    assert.notEqual(sentIds[1], sentIds[0]);
});

for (const [name, edit] of [
    ['um campo obrigatório', () => fill(/^Nome/, 'Mariana')],
    ['um campo opcional', () => fill(/^Empresa/, 'Empresa Teste')],
    ['o aceite LGPD', () => {
        fireEvent.click(screen.getByRole('checkbox'));
        fireEvent.click(screen.getByRole('checkbox'));
    }],
] as const) {
    test(`corporativo gera novo event_id ao editar ${name} após falha ambígua`, async () => {
        replies = [odooFailure, success];
        renderFilledForm();
        await submitExpectingFailure();
        edit();
        await submitExpectingSuccess();

        assert.equal(sentIds.length, 2);
        assert.notEqual(sentIds[1], sentIds[0]);
    });
}

test('corporativo mantém o event_id se a edição ocorrer durante o envio, quando o formulário a ignora', async () => {
    let failRequest: ((reason: Error) => void) | undefined;
    replies = [() => new Promise<Response>((_resolve, reject) => { failRequest = reject; }), success];
    renderFilledForm();
    clickSubmit();
    await waitFor(() => assert.ok(failRequest));

    fill(/^Nome/, 'Mariana');
    await act(async () => failRequest?.(new TypeError('Failed to fetch')));
    await waitFor(() => assert.ok(screen.getByRole('alert')));
    assert.equal((screen.getByLabelText(/^Nome/) as HTMLInputElement).value, 'Maria');
    await submitExpectingSuccess();

    assert.equal(sentIds.length, 2);
    assert.equal(sentIds[1], sentIds[0]);
});

test('useRetryEventId repete o id após UNCONFIRMED e o troca depois de sucesso', () => {
    const { result } = renderHook(() => useRetryEventId());
    const first = result.current.getEventId();

    result.current.settleEventId({ ok: false, code: 'UNCONFIRMED', error: 'sem confirmação', status: 200 });
    assert.equal(result.current.getEventId(), first);

    // O fluxo do chatbot devolve UNCONFIRMED sem status.
    result.current.settleEventId({ ok: false, code: 'UNCONFIRMED', error: 'sem confirmação' });
    assert.equal(result.current.getEventId(), first);

    result.current.settleEventId({ ok: true, requestId: 'req-1' });
    assert.notEqual(result.current.getEventId(), first);
});
