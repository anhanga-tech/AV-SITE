import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';

import { CacauWaitlist } from '../components/parques-brasil/CacauWaitlist.tsx';
import { useLeadCapture, type LeadFormType } from '../hooks/useLeadCapture.ts';
import { useQuizCapture } from '../hooks/useQuizCapture.ts';
import { useWaitlistCapture } from '../hooks/useWaitlistCapture.ts';
import { HONEYPOT_FIELD } from '../lib/bot-detection.ts';

/*
  Issue #2326: um 2xx sozinho não confirma o envio. Só `ok: true` no JSON libera
  a tela de sucesso e os eventos de conversão.
*/

type SubmitResult = { ok: boolean; code?: string; error?: string; status?: number };
type FormHook = {
    isSubmitting: boolean;
    error: string | null;
    honeypotProps: ReturnType<typeof useQuizCapture>['honeypotProps'];
    submit: () => Promise<SubmitResult>;
};

const QUIZ_INPUT = {
    firstName: 'Maria',
    lastName: 'Silva',
    email: 'maria@example.com',
    profileKey: 'explorador',
    profileName: 'Explorador',
    bantSummary: 'Quiz',
};

function useQuizForm(): FormHook {
    const { submitQuiz, ...rest } = useQuizCapture();
    return { ...rest, submit: () => submitQuiz(QUIZ_INPUT) };
}

function useWaitlistForm(): FormHook {
    const { submitWaitlist, ...rest } = useWaitlistCapture();
    return {
        ...rest,
        submit: () => submitWaitlist({ name: 'Maria Silva', email: 'maria@example.com', sourcePage: '/lollapalooza' }),
    };
}

function submitLeadAs(submitLead: ReturnType<typeof useLeadCapture>['submitLead'], formType: LeadFormType) {
    return submitLead({
        firstName: 'Maria',
        lastName: 'Silva',
        email: 'maria@example.com',
        whatsapp: '11988314487',
        bantSummary: 'Resumo',
        destination: 'Corporativo',
    }, { formType });
}

function useCorporateForm(): FormHook {
    const { submitLead, ...rest } = useLeadCapture();
    return { ...rest, submit: () => submitLeadAs(submitLead, 'corporate_lead') };
}

const FORMS = [
    { name: 'quiz', useForm: useQuizForm, conversionEvent: 'quiz_lead' },
    { name: 'lista de espera', useForm: useWaitlistForm, conversionEvent: 'waitlist_signup' },
    { name: 'lead', useForm: useCorporateForm, conversionEvent: 'generate_lead' },
];

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
});
const html = (status: number) => () => new Response('<!doctype html><title>Anhangá</title>', {
    status,
    headers: { 'Content-Type': 'text/html' },
});

const FAILURES: Array<{ name: string; respond: () => Response; code: string; status: number }> = [
    { name: '200 com HTML', respond: html(200), code: 'UNCONFIRMED', status: 200 },
    { name: '200 com corpo vazio', respond: () => new Response('', { status: 200 }), code: 'UNCONFIRMED', status: 200 },
    { name: '204 sem corpo', respond: () => new Response(null, { status: 204 }), code: 'UNCONFIRMED', status: 204 },
    { name: '200 com JSON inválido', respond: () => new Response('{"ok": tr', { status: 200 }), code: 'UNCONFIRMED', status: 200 },
    { name: '200 com JSON null', respond: json(null), code: 'UNCONFIRMED', status: 200 },
    { name: '200 sem o campo ok', respond: json({ requestId: 'r' }), code: 'UNCONFIRMED', status: 200 },
    { name: '200 com ok em texto', respond: json({ ok: 'true' }), code: 'UNCONFIRMED', status: 200 },
    { name: '200 com ok: false', respond: json({ ok: false, code: 'ODOO_ERROR', error: 'Falhou' }), code: 'ODOO_ERROR', status: 200 },
    { name: '400', respond: json({ ok: false, code: 'VALIDATION_ERROR', error: 'Inválido' }, 400), code: 'VALIDATION_ERROR', status: 400 },
    { name: '429', respond: json({ ok: false, code: 'RATE_LIMIT_EXCEEDED', error: 'Aguarde' }, 429), code: 'RATE_LIMIT_EXCEEDED', status: 429 },
    { name: '502 com HTML', respond: html(502), code: 'API_ERROR', status: 502 },
    { name: '500 com ok: true', respond: json({ ok: true }, 500), code: 'API_ERROR', status: 500 },
];

const originalFetch = globalThis.fetch;
let dataLayer: Array<Record<string, unknown>> = [];

function stubFetch(...responses: Array<() => Response>) {
    let call = 0;
    globalThis.fetch = (async () => responses[Math.min(call++, responses.length - 1)]()) as typeof fetch;
}

const countEvents = (event: string) => dataLayer.filter((entry) => entry.event === event).length;

async function submitWith(form: { current: FormHook }): Promise<SubmitResult> {
    let result: SubmitResult | undefined;
    await act(async () => {
        result = await form.current.submit();
    });
    assert.ok(result);
    return result;
}

beforeEach(() => {
    dataLayer = [];
    (window as unknown as { dataLayer: unknown[] }).dataLayer = dataLayer;
});

afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    delete (window as unknown as { dataLayer?: unknown[] }).dataLayer;
});

for (const { name, useForm, conversionEvent } of FORMS) {
    for (const failure of FAILURES) {
        test(`${name}: ${failure.name} não confirma o envio, não converte e permite reenviar`, async () => {
            stubFetch(failure.respond, json({ ok: true, requestId: 'req-retry' }));
            const { result: form } = renderHook(useForm);

            const failed = await submitWith(form);

            assert.equal(failed.ok, false);
            assert.equal(failed.code, failure.code);
            assert.equal(failed.status, failure.status);
            assert.ok(failed.error);
            if (failure.status < 300) {
                assert.doesNotMatch(failed.error, /<|\{/, 'corpo cru do 2xx não pode ir para a tela');
            }
            assert.equal(form.current.error, failed.error);
            assert.equal(form.current.isSubmitting, false);
            assert.equal(countEvents(conversionEvent), 0);
            assert.equal(countEvents('form_submission'), 0);

            const retried = await submitWith(form);

            assert.equal(retried.ok, true);
            assert.equal(form.current.error, null);
            assert.equal(countEvents(conversionEvent), 1);
            assert.equal(countEvents('form_submission'), 1);
        });
    }

    for (const status of [200, 201]) {
        test(`${name}: ${status} com ok: true confirma e converte uma única vez`, async () => {
            stubFetch(json({ ok: true, requestId: 'req-1' }, status));
            const { result: form } = renderHook(useForm);

            assert.equal((await submitWith(form)).ok, true);
            assert.equal(form.current.isSubmitting, false);
            assert.equal(countEvents(conversionEvent), 1);
            assert.equal(countEvents('form_submission'), 1);
        });
    }

    test(`${name}: honeypot preenchido continua recebendo o sucesso espelhado pelo servidor`, async () => {
        stubFetch(json({ ok: true, requestId: 'req-bot' }));
        const { result: form } = renderHook(useForm);
        const honeypot = document.createElement('input');
        honeypot.name = HONEYPOT_FIELD;
        honeypot.value = 'https://spam.example';
        form.current.honeypotProps.ref.current = honeypot;

        assert.equal((await submitWith(form)).ok, true);
    });
}

test('quiz: enriquecimento confirmado não repete a conversão', async () => {
    stubFetch(json({ ok: true, requestId: 'req-1' }));
    const { result: quiz } = renderHook(() => useQuizCapture());

    await act(async () => {
        await quiz.current.submitQuiz(QUIZ_INPUT);
        const enriched = await quiz.current.submitQuiz({ ...QUIZ_INPUT, whatsapp: '11988314487' }, { trackConversion: false });
        assert.equal(enriched.ok, true);
    });

    assert.equal(countEvents('quiz_lead'), 1);
    assert.equal(countEvents('form_submission'), 1);
});

test('chatbot: envio rápido demais segue sem confirmação mesmo com ok: true', async () => {
    stubFetch(json({ ok: true, requestId: 'req-bot' }, 201));
    const { result: lead } = renderHook(() => useLeadCapture());

    await act(async () => {
        const result = await submitLeadAs(lead.current.submitLead, 'ai_chatbot_lead');
        assert.equal(result.ok, false);
        assert.equal(result.ok === false && result.code, 'UNCONFIRMED');
    });

    assert.equal(countEvents('generate_lead'), 0);
    assert.equal(countEvents('form_submission'), 0);
});

test('lista do Cacau Park: 200 com HTML mostra erro, mantém os dados e aceita nova tentativa', async () => {
    stubFetch(html(200), json({ ok: true, requestId: 'req-2' }, 201));
    render(React.createElement(CacauWaitlist));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Ana Souza' } });
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@exemplo.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Me avise' }));

    await waitFor(() => assert.ok(screen.getByText(/Não foi possível confirmar o envio/)));
    assert.equal(screen.getByRole('status').textContent, '');
    assert.equal((screen.getByLabelText('Nome') as HTMLInputElement).value, 'Ana Souza');
    assert.equal((screen.getByLabelText('E-mail') as HTMLInputElement).value, 'ana@exemplo.com');
    assert.equal(countEvents('waitlist_signup'), 0);

    fireEvent.click(screen.getByRole('button', { name: 'Me avise' }));

    await waitFor(() => assert.match(screen.getByRole('status').textContent ?? '', /Pronto/));
    assert.equal(countEvents('waitlist_signup'), 1);
});
