import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import type { AccessCheck } from '../lib/access-jwt.ts';
import { handleProposalFormRequest, type ProposalFormDeps } from '../lib/proposal-form-page.ts';
import { loadProposal } from '../lib/proposal-store.ts';
import { createFakeProposalRedis } from './helpers/fake-proposal-redis.ts';

// Issue #2034: the team creates proposal links in an internal form, behind
// Cloudflare Access, instead of through an assistant abroad.

const ORIGIN = 'https://www.anhanga.tur.br';
const AEREO = readFileSync(new URL('./fixtures/cotacao-aerea.json', import.meta.url), 'utf8');
const trpcFixture = (name: string) => readFileSync(new URL(`./fixtures/infotravel-raw-${name}.json`, import.meta.url), 'utf8');
// Built at runtime so no token-looking literal sits in the repo (GitGuardian).
const TOKEN = Buffer.from(`RCA | 7654321 | ${'0'.repeat(32)}`).toString('base64');
const LINK = `https://premium.infotravel.com.br/orcamento-web/pt/link?token=${TOKEN}`;
const OPERATOR_FORM = { form: 'operadora', action: 'create', leadId: '987654321', redirectUrl: LINK };
const ENV = {
    ACCESS_TEAM_DOMAIN: 'https://team.example',
    PROPOSAL_FORM_ACCESS_AUD: 'form-aud',
    PROPOSAL_PREVIEW_SECRET: 'test-proposal-preview-secret',
    PROPOSAL_PAGES_ENABLED: 'true',
    // The form must work once the bots' secret is gone.
    PROPOSAL_API_SECRET: undefined,
};

let ipCounter = 0;

function setup(t: test.TestContext, options: { access?: AccessCheck; env?: Record<string, string | undefined>; operatorDown?: boolean; booking?: string } = {}) {
    const env: Record<string, string | undefined> = { ...ENV, ...options.env };
    const saved = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
    const apply = (values: Record<string, string | undefined>) => {
        for (const [name, value] of Object.entries(values)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    };
    apply(env);
    t.after(() => apply(saved));

    const fake = createFakeProposalRedis({ now: Date.now() });
    let writes = 0;
    const notes: number[] = [];
    const deps: ProposalFormDeps = {
        redis: { ...fake.redis, set: (...args) => { if (args[0].startsWith('proposta:rec')) writes += 1; return fake.redis.set(...args); } },
        checkAccess: async () => options.access ?? 'allowed',
        odoo: {
            getConfig: () => ({ url: 'https://odoo.example', db: 'db', login: 'login', apiKey: 'key' }),
            openSession: async () => ({ postLeadNote: async (leadId) => { notes.push(leadId); } }),
        },
        infotravel: {
            fetch: (async (input: RequestInfo | URL) => {
                if (options.operatorDown) return new Response(null, { status: 403 });
                return new Response(String(input).includes('main.getBooking') ? options.booking ?? trpcFixture('booking') : trpcFixture('hotel'));
            }) as typeof fetch,
        },
    };
    const send = async (fields?: Record<string, string>, headers: Record<string, string> = {}) => {
        const response = await handleProposalFormRequest(new Request(`${ORIGIN}/interno/propostas`, {
            method: fields ? 'POST' : 'GET',
            headers: { 'cf-connecting-ip': `192.0.2.${(ipCounter += 1)}`, ...(fields ? { origin: ORIGIN } : {}), ...headers },
            body: fields && new URLSearchParams({ submission: crypto.randomUUID(), ...fields }),
        }), deps);
        return { response, page: await response.text() };
    };
    const stored = async (page: string) => {
        const id = /anhanga\.tur\.br\/proposta\/(\w{16})</.exec(page)?.[1];
        assert.ok(id, 'the page shows the customer link');
        const lookup = await loadProposal(id, { redis: fake.redis });
        assert.equal(lookup.status, 'active');
        return lookup.status === 'active' ? lookup.proposal : assert.fail();
    };
    return { send, stored, notes, writes: () => writes };
}

const titlesField = (page: string) => /<textarea name="titles"[^>]*>\n([^<]*)</.exec(page)?.[1] ?? '';

test('without a valid Access session nothing is shown or created', async (t) => {
    for (const [access, status] of [['denied', 403], ['unavailable', 503]] as const) {
        const { send, writes } = setup(t, { access });
        for (const fields of [undefined, OPERATOR_FORM]) {
            const { response, page } = await send(fields);
            assert.equal(response.status, status);
            assert.ok(!page.includes('<form'));
        }
        assert.equal(writes(), 0);
    }
});

test('the page stays closed until Access is configured', async (t) => {
    const { send } = setup(t, { env: { PROPOSAL_FORM_ACCESS_AUD: undefined } });
    const { response, page } = await send();
    assert.equal(response.status, 503);
    assert.ok(!page.includes('<form'));
});

test('the form is never cached or indexed, runs no script and posts only to itself', async (t) => {
    const { send } = setup(t);
    const { response, page } = await send();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.match(response.headers.get('X-Robots-Tag') ?? '', /noindex/);
    const csp = response.headers.get('Content-Security-Policy') ?? '';
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /form-action 'self'/);
    assert.ok(!csp.includes('script-src') && !page.includes('<script'));
    // `no-referrer` would turn the Origin of the POST into `null`.
    assert.equal(response.headers.get('Referrer-Policy'), 'same-origin');
});

test('a submission from another site is refused', async (t) => {
    const { send, writes } = setup(t);
    for (const origin of ['https://evil.example', 'null']) {
        assert.equal((await send(OPERATOR_FORM, { origin })).response.status, 403);
    }
    assert.equal(writes(), 0);
});

test('an operator link becomes a page, noted on the lead', async (t) => {
    const { send, stored, notes } = setup(t);
    const { response, page } = await send({ ...OPERATOR_FORM, firstName: 'Ana Souza', payment: 'Cartão em até 10x' });

    assert.equal(response.status, 201);
    const proposal = await stored(page);
    assert.equal(proposal.leadId, 987654321);
    assert.equal(proposal.content?.firstName, 'Ana');
    assert.deepEqual(notes, [987654321]);
    assert.match(page, /\?previa=/);
    assert.match(page, /página da Anhangá/);
    // Sending the same form twice would create a second link.
    assert.ok(!page.includes(TOKEN));
});

test('when the operator refuses the data, the person is told the client sees the operator page', async (t) => {
    const { send, stored } = setup(t, { operatorDown: true });
    const { response, page } = await send(OPERATOR_FORM);
    assert.equal(response.status, 201);
    assert.ok((await stored(page)).redirectUrl);
    assert.match(page, /página da operadora/);
});

test('"Ver nomes" lists the items without creating anything, and the titles then apply', async (t) => {
    const { send, stored, writes } = setup(t);
    const listed = await send({ ...OPERATOR_FORM, action: 'items' });
    assert.equal(listed.response.status, 200);
    assert.equal(writes(), 0);
    const names = titlesField(listed.page).split('\n');
    assert.ok(names.length > 0 && names.every((line) => line.endsWith('=')));

    // Only the first gets a title; the untouched names are ignored.
    const unescaped = names.map((line) => line.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    const created = await send({ ...OPERATOR_FORM, titles: [`${unescaped[0]} Nome claro`, ...unescaped.slice(1)].join('\n') });
    assert.equal(created.response.status, 201);
    const { content } = await stored(created.page);
    const titles = [...(content?.transfers ?? []), ...(content?.extras ?? [])].flatMap(({ title }) => title ?? []);
    assert.deepEqual([...new Set(titles)], ['Nome claro']);
});

test('a wrong item name keeps the titles whose names differ only in case, accents or spacing', async (t) => {
    const { send } = setup(t);
    const [first] = titlesField((await send({ ...OPERATOR_FORM, action: 'items' })).page).split('\n');
    const typed = first.toLowerCase().replace(' ', '  ');
    const { response, page } = await send({ ...OPERATOR_FORM, titles: `${typed} Nome claro\nOutro passeio = Passeio` });
    assert.equal(response.status, 400);
    assert.ok(titlesField(page).split('\n').includes(`${first} Nome claro`));
});

test('sending the same rendered form again, as a page reload does, creates nothing new', async (t) => {
    const { send, writes, notes } = setup(t);
    const submission = /name="submission" value="([^"]+)"/.exec((await send()).page)?.[1] ?? '';
    // Listing the names first must not use the form up.
    assert.equal((await send({ ...OPERATOR_FORM, submission, action: 'items' })).response.status, 200);
    assert.equal((await send({ ...OPERATOR_FORM, submission })).response.status, 201);
    const { response, page } = await send({ ...OPERATOR_FORM, submission });
    assert.equal(response.status, 409);
    assert.match(page, /nada novo foi criado/);
    assert.ok(!page.includes(submission), 'the page brings a form that can be sent');
    assert.equal(writes(), 1);
    assert.equal(notes.length, 1);

    assert.equal((await send({ ...OPERATOR_FORM, submission: 'x' })).response.status, 400);
    assert.equal(writes(), 1);
});

test('names that differ only in case, accents or spacing share one line', async (t) => {
    const booking = JSON.parse(trpcFixture('booking'));
    const { bookingTours } = booking[0].result.data.json.bookingPackages[0];
    const repeated = structuredClone(bookingTours[0]);
    repeated.tour.name = repeated.tour.name.toLowerCase().replace(' ', '  ');
    // Free, so the quotation total still matches its items.
    repeated.fares[0].price.amount = 0;
    bookingTours.push(repeated);
    const { send } = setup(t, { booking: JSON.stringify(booking) });

    const { page } = await send({ ...OPERATOR_FORM, action: 'items' });
    const lines = titlesField(page).split('\n');
    assert.equal(lines.filter((line) => /beto carrero/i.test(line)).length, 1);
    const titles = lines.map((line, index) => `${line} Nome ${index}`).join('\n');
    assert.equal((await send({ ...OPERATOR_FORM, titles })).response.status, 201);
});

test('an air quotation becomes a page', async (t) => {
    const { send, stored } = setup(t);
    const { response, page } = await send({ form: 'aereo', action: 'create', leadId: '12', option: '1', quotation: AEREO });
    assert.equal(response.status, 201);
    assert.ok((await stored(page)).content?.flights.length);
});

test('a mistake keeps what was typed, escaped, and creates nothing', async (t) => {
    const { send, writes } = setup(t);
    const typed = '"><script>alert(1)</script>';
    const cases: Array<[Record<string, string>, RegExp]> = [
        [{ ...OPERATOR_FORM, redirectUrl: 'https://evil.example/' }, /não é de um orçamento da Infotravel/],
        [{ ...OPERATOR_FORM, leadId: 'abc' }, /Confira o número do lead/],
        [{ ...OPERATOR_FORM, titles: 'sem separador' }, /nome na operadora = nome para o cliente/],
        [{ ...OPERATOR_FORM, titles: 'Outro passeio = Passeio' }, /não está na cotação/],
        [{ form: 'aereo', action: 'create', leadId: '12', quotation: '{"titulo":' }, /JSON da cotação está incompleto/],
        [{ form: 'aereo', action: 'create', leadId: '12', quotation: '{}' }, /não está no formato da skill/],
        [{ form: 'aereo', action: 'create', leadId: '12', option: '9', quotation: AEREO }, /Não existe uma opção/],
    ];
    for (const [fields, message] of cases) {
        const { response, page } = await send({ ...fields, firstName: typed });
        assert.equal(response.status, 400);
        assert.match(page, message);
        assert.ok(page.includes('&quot;&gt;&lt;script&gt;') && !page.includes('<script'));
    }
    assert.equal(writes(), 0);
});

test('the operator link, the lead and the name never reach the logs', async (t) => {
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
        t.mock.method(console, method, (...args: unknown[]) => {
            logged.push(args.map((arg) => JSON.stringify(arg) ?? String(arg)).join(' '));
        });
    }
    const { send } = setup(t);
    await send({ ...OPERATOR_FORM, firstName: 'Mariana' });
    await send({ ...OPERATOR_FORM, firstName: 'Mariana', validityDays: '99' });
    const output = logged.join('\n');
    assert.match(output, /CREATE_PROPOSAL/);
    for (const secret of [TOKEN, '987654321', 'Mariana']) assert.ok(!output.includes(secret));
});
