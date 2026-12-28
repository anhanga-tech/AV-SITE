import test from 'node:test';
import assert from 'node:assert/strict';

import { handleProposalRequest, type ProposalPageDeps } from '../lib/proposal-page.ts';
import { PROPOSAL_REOPEN_NOTIFY_GAP_MS } from '../lib/proposal-opens.ts';
import { createProposalPreviewSignature } from '../lib/proposal-preview.ts';
import { saveProposal } from '../lib/proposal-store.ts';
import { createFakeProposalRedis } from './helpers/fake-proposal-redis.ts';
import { clearOdooEnv, createOdooMock, ODOO_TEST_ENV, setOdooEnv, type OdooMockOptions } from './odoo-mock.ts';

// Issue #2034: when a customer opens a proposal, a task on the Odoo lead asks
// for the follow-up. It replaces the webhook to a sales bot outside Brazil.

const ORIGIN = 'https://www.anhanga.tur.br';
const PREVIEW_SECRET = 'test-proposal-preview-secret';
const LEAD_ID = 987654321;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
// 01:30 UTC on the 23rd is still the 22nd in São Paulo.
const OPENED_AT = Date.UTC(2026, 9, 23, 1, 30);
const LEAD = { id: LEAD_ID, contact_name: 'Marina Souza Teste', x_destino: 'Foz do Iguaçu', user_id: [42, 'Consultor'] };

const originalFetch = global.fetch;

function setup(t: { after: (fn: () => void) => void }, options: OdooMockOptions = {}) {
    const mock = createOdooMock({ leadRecord: LEAD, ...options });
    const urls: string[] = [];
    setOdooEnv();
    process.env.PROPOSAL_PREVIEW_SECRET = PREVIEW_SECRET;
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        urls.push(String(input));
        return mock.fetch(input, init);
    }) as typeof fetch;
    t.after(() => {
        global.fetch = originalFetch;
        clearOdooEnv();
        delete process.env.PROPOSAL_PREVIEW_SECRET;
    });
    const clock = { now: OPENED_AT };
    const fake = createFakeProposalRedis(clock);
    const pending: Promise<unknown>[] = [];
    const deps: ProposalPageDeps = { redis: fake.redis, now: () => clock.now, waitUntil: (promise) => pending.push(promise) };
    const settle = async () => {
        await Promise.all(pending.splice(0));
    };
    const scheduled = () => mock.calls.filter((call) => call.method === 'activity_schedule');
    return { mock, urls, clock, deps, settle, scheduled };
}

function open(id: string, options: { userAgent?: string; query?: string; headers?: Record<string, string>; method?: string } = {}): Request {
    return new Request(`${ORIGIN}/proposta/${id}${options.query ?? ''}`, {
        method: options.method,
        headers: { 'user-agent': options.userAgent ?? IPHONE, 'cf-connecting-ip': '203.0.113.42', ...options.headers },
    });
}

test('the first open schedules a task for the salesperson with a message ready to copy', async (t) => {
    const { deps, settle, scheduled, urls } = setup(t);
    const { id } = await saveProposal({ leadId: LEAD_ID }, deps);

    await handleProposalRequest(open(id), id, deps);
    await settle();

    assert.equal(scheduled().length, 1);
    const [task] = scheduled();
    assert.equal(task.model, 'crm.lead');
    assert.deepEqual(task.args, [[LEAD_ID]]);
    assert.equal(task.kwargs.user_id, 42);
    assert.equal(task.kwargs.date_deadline, '2026-10-22');
    const note = String(task.kwargs.note);
    assert.match(note, /Proposta aberta em 22\/10\/2026 às 22:30 \(horário de São Paulo\), 1ª vez/);
    assert.match(note, /Olá, Marina! Conseguiu ver a proposta da sua viagem \(Foz do Iguaçu\)\?/);
    assert.ok(!note.includes('Souza') && !note.includes(id));
    // The point of #2034: opening a proposal calls Odoo and nobody else.
    assert.deepEqual([...new Set(urls)], [`${ODOO_TEST_ENV.ODOO_URL}/jsonrpc`]);
});

test('a later open updates the pending task instead of adding another', async (t) => {
    const { deps, settle, scheduled, mock } = setup(t, { pendingActivityId: 77 });
    const { id } = await saveProposal({ leadId: LEAD_ID }, deps);

    await handleProposalRequest(open(id), id, deps);
    await settle();

    assert.equal(scheduled().length, 0);
    const [write] = mock.calls.filter((call) => call.model === 'mail.activity' && call.method === 'write');
    assert.deepEqual(write.args[0], [77]);
    const values = write.args[1] as { note: string; user_id: number };
    assert.match(values.note, /1ª vez/);
    // The lead may have changed hands since the task was created.
    assert.equal(values.user_id, 42);
});

test('a reopen schedules only 30 minutes or more after the previous open', async (t) => {
    const { deps, settle, scheduled, clock } = setup(t);
    const { id } = await saveProposal({ leadId: LEAD_ID }, deps);

    await handleProposalRequest(open(id), id, deps);
    clock.now += PROPOSAL_REOPEN_NOTIFY_GAP_MS - 60_000;
    await handleProposalRequest(open(id), id, deps);
    // Measured from the previous open, not the previous task.
    clock.now += PROPOSAL_REOPEN_NOTIFY_GAP_MS - 60_000;
    await handleProposalRequest(open(id), id, deps);
    await settle();
    assert.equal(scheduled().length, 1);

    clock.now += PROPOSAL_REOPEN_NOTIFY_GAP_MS;
    await handleProposalRequest(open(id), id, deps);
    await settle();
    assert.equal(scheduled().length, 2);
    assert.match(String(scheduled()[1].kwargs.note), /4ª vez/);
});

test('previews, prefetches, HEAD and a proposal without a lead never schedule a task', async (t) => {
    const { deps, settle, mock } = setup(t);
    const { id } = await saveProposal({ leadId: LEAD_ID }, deps);
    const signature = await createProposalPreviewSignature(id, PREVIEW_SECRET);

    await handleProposalRequest(open(id, { query: `?previa=${signature}` }), id, deps);
    await handleProposalRequest(open(id, { userAgent: 'WhatsApp/2.24.21.80 A' }), id, deps);
    await handleProposalRequest(open(id, { headers: { 'sec-purpose': 'prefetch' } }), id, deps);
    await handleProposalRequest(open(id, { method: 'HEAD' }), id, deps);
    const { id: orphan } = await saveProposal({}, deps);
    await handleProposalRequest(open(orphan), orphan, deps);
    await settle();

    assert.equal(mock.calls.length, 0);
});

test('an incomplete lead still gets a task, and its values are escaped', async (t) => {
    const { deps, settle, scheduled } = setup(t, {
        leadRecord: { id: LEAD_ID, contact_name: false, x_destino: '<img src=x onerror=alert(1)>', user_id: false },
    });
    const { id } = await saveProposal({ leadId: LEAD_ID }, deps);

    await handleProposalRequest(open(id), id, deps);
    await settle();

    const [task] = scheduled();
    assert.ok(!('user_id' in task.kwargs));
    assert.match(String(task.kwargs.note), /<p>Olá! Conseguiu ver/);
    assert.ok(!String(task.kwargs.note).includes('<img'));
});

test('an Odoo failure is retried once and never reaches the customer or leaks to the logs', async (t) => {
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
        t.mock.method(console, method, (...args: unknown[]) => {
            logged.push(args.map((arg) => JSON.stringify(arg) ?? String(arg)).join(' '));
        });
    }

    await t.test('recovers', async (st) => {
        // The note and the task authenticate side by side: both first calls fail.
        const { deps, settle, scheduled } = setup(st, { failFirst: 2 });
        const { id } = await saveProposal({ leadId: LEAD_ID }, deps);
        await handleProposalRequest(open(id), id, deps);
        await settle();
        assert.equal(scheduled().length, 1);
    });

    await t.test('gives up', async (st) => {
        const { deps, settle } = setup(st, { failStatus: 503, failDetail: 'Olá, Marina!' });
        const { id } = await saveProposal({ leadId: LEAD_ID }, deps);
        const response = await handleProposalRequest(open(id), id, deps);
        assert.equal(response.status, 200);
        await assert.doesNotReject(settle());
        const output = logged.join('\n');
        assert.match(output, /PROPOSAL_FOLLOW_UP/);
        for (const secret of [id, String(LEAD_ID), 'Marina']) {
            assert.ok(!output.includes(secret), `logs must not contain ${secret}`);
        }
    });
});
