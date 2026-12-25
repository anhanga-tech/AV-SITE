import './helpers/dom-setup.ts';

import test, { afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { act, cleanup, renderHook } from '@testing-library/react';

import { useContactForm } from '../hooks/useContactForm.ts';
import { useLeadCapture } from '../hooks/useLeadCapture.ts';
import { useQuizCapture } from '../hooks/useQuizCapture.ts';
import { useWaitlistCapture } from '../hooks/useWaitlistCapture.ts';
import { isDefinitiveRejection, SUBMIT_TIMEOUT_MS } from '../lib/submit-request.ts';
import { TOTAL_DEADLINE_MS } from '../services/odoo.ts';

/*
  Issue #2335: os quatro formulários desistem de uma resposta que não chega,
  liberam nova tentativa e contam cada conversão uma única vez.
*/

type Form = { isSubmitting: boolean; error: string | null; submit: () => Promise<unknown> };
type Reply = (signal: AbortSignal) => Promise<Response>;

function useContact(): Form {
    const { submit, setField, isSubmitting, error, fields } = useContactForm({ source: 'teste' });
    if (!fields.firstName) {
        // Só no primeiro render: o hook não aceita valores iniciais.
        queueMicrotask(() => {
            setField('firstName', 'Maria Silva');
            setField('whatsapp', '11988314487');
        });
    }
    return { isSubmitting, error, submit: () => submit('callback') };
}

function useLead(): Form {
    const { submitLead, isSubmitting, error } = useLeadCapture();
    return {
        isSubmitting,
        error,
        submit: () => submitLead({
            firstName: 'Maria',
            lastName: 'Silva',
            email: 'maria@example.com',
            whatsapp: '11988314487',
            bantSummary: 'Resumo',
            destination: 'Corporativo',
        }, { formType: 'corporate_lead', eventId: 'lead_fixo' }),
    };
}

function useQuiz(): Form {
    const { submitQuiz, isSubmitting, error } = useQuizCapture();
    return {
        isSubmitting,
        error,
        submit: () => submitQuiz({
            firstName: 'Maria',
            lastName: 'Silva',
            email: 'maria@example.com',
            profileKey: 'explorador',
            profileName: 'Explorador',
            bantSummary: 'Quiz',
        }),
    };
}

function useWaitlist(): Form {
    const { submitWaitlist, isSubmitting, error } = useWaitlistCapture();
    return {
        isSubmitting,
        error,
        submit: () => submitWaitlist({ name: 'Maria Silva', email: 'maria@example.com', sourcePage: '/lollapalooza' }),
    };
}

const FORMS = [
    { name: 'contato', useForm: useContact },
    { name: 'lead', useForm: useLead },
    { name: 'quiz', useForm: useQuiz },
    { name: 'lista de espera', useForm: useWaitlist },
];

const abortError = () => new DOMException('This operation was aborted', 'AbortError');

const confirmed: Reply = async () => new Response(JSON.stringify({ ok: true, requestId: 'req-1' }), { status: 200 });

/** Nunca responde; só termina quando o prazo aborta, como um fetch real. */
const hangs: Reply = (signal) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(abortError()));
});

/** Manda os cabeçalhos e trava no corpo. */
const hangsOnBody: Reply = async (signal) => new Response(new ReadableStream({
    start(controller) {
        signal.addEventListener('abort', () => controller.error(abortError()));
    },
}), { status: 200 });

const originalFetch = globalThis.fetch;
let dataLayer: Array<Record<string, unknown>> = [];
let bodies: Array<Record<string, unknown>> = [];
let signals: AbortSignal[] = [];

function stubFetch(...replies: Reply[]) {
    globalThis.fetch = (async (_input, init) => {
        assert.ok(init?.signal, 'todo envio precisa de prazo');
        signals.push(init.signal);
        bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        const reply = replies.shift();
        assert.ok(reply, 'envio inesperado');
        return reply(init.signal);
    }) as typeof fetch;
}

const conversions = () => dataLayer.filter((entry) => entry.event === 'form_submission').length;

async function flush() {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
}

async function mount(useForm: () => Form) {
    const { result, unmount } = renderHook(useForm);
    await act(flush);
    return { form: result, unmount };
}

async function start(form: { current: Form }) {
    await act(async () => {
        void form.current.submit();
        await flush();
    });
}

async function advance(ms: number) {
    await act(async () => {
        mock.timers.tick(ms);
        await flush();
    });
}

beforeEach(() => {
    dataLayer = [];
    bodies = [];
    signals = [];
    (window as unknown as { dataLayer: unknown[] }).dataLayer = dataLayer;
    mock.timers.enable({ apis: ['setTimeout'] });
});

afterEach(() => {
    mock.timers.reset();
    cleanup();
    globalThis.fetch = originalFetch;
    delete (window as unknown as { dataLayer?: unknown[] }).dataLayer;
});

test('o navegador espera mais que o orçamento do servidor com o Odoo', () => {
    assert.ok(SUBMIT_TIMEOUT_MS >= TOTAL_DEADLINE_MS + 5_000);
});

test('só um 4xx definitivo libera um event_id novo', () => {
    for (const status of [400, 403, 422]) assert.equal(isDefinitiveRejection(status), true, String(status));
    for (const status of [undefined, 200, 408, 429, 500, 502, 504]) {
        assert.equal(isDefinitiveRejection(status), false, String(status));
    }
});

for (const { name, useForm } of FORMS) {
    for (const [stage, reply] of [['sem resposta', hangs], ['corpo travado', hangsOnBody]] as const) {
        test(`${name}: ${stage} estoura o prazo, avisa e aceita nova tentativa com uma só conversão`, async () => {
            stubFetch(reply, confirmed);
            const { form } = await mount(useForm);

            await start(form);
            await advance(SUBMIT_TIMEOUT_MS - 1);
            assert.equal(form.current.isSubmitting, true);
            assert.equal(signals[0].aborted, false);

            await advance(1);
            assert.equal(signals[0].aborted, true);
            assert.equal(form.current.isSubmitting, false);
            assert.match(form.current.error ?? '', /demorou mais que o normal/);
            assert.equal(conversions(), 0);

            await start(form);
            assert.equal(form.current.error, null);
            assert.equal(form.current.isSubmitting, false);
            assert.equal(conversions(), 1);
        });
    }

    test(`${name}: resposta lenta dentro do prazo confirma, e o prazo não dispara depois`, async () => {
        let respond: (() => void) | undefined;
        stubFetch((signal) => new Promise((resolve) => {
            respond = () => void confirmed(signal).then(resolve);
        }));
        const { form } = await mount(useForm);

        await start(form);
        await advance(SUBMIT_TIMEOUT_MS - 1);
        respond?.();
        await act(flush);
        await advance(SUBMIT_TIMEOUT_MS);

        assert.equal(signals[0].aborted, false);
        assert.equal(form.current.error, null);
        assert.equal(conversions(), 1);
    });

    test(`${name}: clique duplo envia uma única vez`, async () => {
        stubFetch(confirmed);
        const { form } = await mount(useForm);

        await act(async () => {
            void form.current.submit();
            void form.current.submit();
            await flush();
        });

        assert.equal(bodies.length, 1);
        assert.equal(conversions(), 1);
    });

    test(`${name}: sair da página não derruba o envio em andamento`, async () => {
        stubFetch(hangs);
        const { form, unmount } = await mount(useForm);

        await start(form);
        unmount();
        await flush();

        assert.equal(signals[0].aborted, false);
    });
}

const unconfirmed: Reply = async () => new Response('<!doctype html>', { status: 200 });
const failsWith = (status: number): Reply => async () =>
    new Response(JSON.stringify({ ok: false, code: 'ERRO', error: 'Falhou' }), { status });

for (const [name, reply, keepsId] of [
    ['prazo estourado', hangs, true],
    ['2xx sem confirmação', unconfirmed, true],
    ['429', failsWith(429), true],
    ['502', failsWith(502), true],
    ['400', failsWith(400), false],
] as const) {
    test(`contato: reenvio após ${name} ${keepsId ? 'repete' : 'troca'} o eventId`, async () => {
        stubFetch(reply, confirmed);
        const { form } = await mount(useContact);

        await start(form);
        await advance(SUBMIT_TIMEOUT_MS);
        await start(form);

        assert.equal(bodies.length, 2);
        assert.ok(bodies[0].eventId);
        assert.equal(bodies[0].eventId === bodies[1].eventId, keepsId);
    });
}

test('contato: fechar o modal ignora o resultado tardio sem derrubar o envio', async () => {
    stubFetch(hangs);
    const { result } = renderHook(() => useContactForm({ source: 'teste' }));
    act(() => {
        result.current.setField('firstName', 'Maria Silva');
        result.current.setField('whatsapp', '11988314487');
    });
    await act(async () => {
        void result.current.submit('callback');
        await flush();
    });

    act(() => result.current.reset());
    assert.equal(result.current.isSubmitting, false);
    assert.equal(signals[0].aborted, false);

    await advance(SUBMIT_TIMEOUT_MS);
    assert.equal(result.current.error, null);
    assert.equal(conversions(), 0);
});

test('contato: prazo estourado fecha a aba reservada para o WhatsApp', async () => {
    const previousOpen = window.open;
    let closed = 0;
    const tab = { closed: false, close: () => { closed += 1; }, location: { href: '' }, opener: 'x' };
    Object.defineProperty(window, 'open', { configurable: true, value: () => tab });
    try {
        stubFetch(hangs, confirmed);
        const { result } = renderHook(() => useContactForm({ source: 'teste' }));
        act(() => {
            result.current.setField('firstName', 'Maria Silva');
            result.current.setField('whatsapp', '11988314487');
        });
        const submit = () => act(async () => {
            void result.current.submit('whatsapp');
            await flush();
        });

        await submit();
        await advance(SUBMIT_TIMEOUT_MS);
        assert.equal(closed, 1);
        assert.equal(result.current.submitted, false);

        await submit();
        assert.equal(result.current.submitted, true);
        assert.match(tab.location.href, /wa\.me|whatsapp/);
        assert.equal(conversions(), 1);
    } finally {
        Object.defineProperty(window, 'open', { configurable: true, value: previousOpen });
    }
});
