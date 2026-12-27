import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { handleCreateProposal } from '../api/create-proposal.ts';
import { scrubSensitiveUrl } from '../lib/error-tracking.ts';
import { htmlToText, normalizeInfotravelQuotation } from '../lib/infotravel-normalize.ts';
import { handleProposalRequest } from '../lib/proposal-page.ts';
import { loadProposal } from '../lib/proposal-store.ts';
import { fetchInfotravelQuotation, readInfotravelToken } from '../services/infotravel.ts';
import { createFakeProposalRedis } from './helpers/fake-proposal-redis.ts';
import { pageText } from './helpers/page-text.ts';

// Issue #1906: an Infotravel link becomes a proposal page, read from the
// operator's public tRPC API; any failure falls back to the tracked redirect.
// The raw fixtures are hand-built with the fields the adapter reads, plus
// made-up versions of the fields it must drop (agent, agency CNPJ, RCA unit,
// commission, supplier on-call phone, locators, payment terms).

const RAW_BOOKING = JSON.parse(readFileSync(new URL('./fixtures/infotravel-raw-booking.json', import.meta.url), 'utf8'));
const RAW_HOTEL = JSON.parse(readFileSync(new URL('./fixtures/infotravel-raw-hotel.json', import.meta.url), 'utf8'));
const BOOKING = RAW_BOOKING[0].result.data.json;
const HOTEL = RAW_HOTEL[0].result.data.json;
// Built at runtime: no token-looking literal in the repo (GitGuardian).
const TOKEN = Buffer.from(`RCA | 7654321 | ${'0'.repeat(32)}`).toString('base64');
const LINK = `https://premium.infotravel.com.br/orcamento-web/pt/link?token=${TOKEN}&shouldShowPay=true`;
const API_SECRET = 'test-proposal-api-secret';
const PREVIEW_SECRET = 'test-proposal-preview-secret';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
// Case-insensitive: the page tones down the operator's ALL CAPS (#1926), so
// a leaked "AGENCIA FICTICIA" would show as "Agencia Ficticia".
const FORBIDDEN = /Agente Ficticio|agente\.ficticio|AGENCIA FICTICIA|00\.000\.000|UNIDADE FICTICIA|Plantão|990000|9900005|9900007|Santander|Parcelado|rcaturismo|152[.,]85|RklDVElDSU8/i;

type Route = (url: URL) => Response | Promise<Response>;

function trpc(json: unknown): Response {
    return Response.json([{ result: { data: { json } } }]);
}

function operatorApi(overrides: { booking?: Route; hotel?: Route } = {}) {
    const calls: URL[] = [];
    const fetchStub = (async (input: string | URL | Request) => {
        const url = new URL(String(input));
        calls.push(url);
        if (url.pathname.endsWith('/main.getBooking')) return (overrides.booking ?? (() => trpc(BOOKING)))(url);
        if (url.pathname.endsWith('/main.getHotel')) return (overrides.hotel ?? (() => trpc(HOTEL)))(url);
        return new Response(null, { status: 404 });
    }) as typeof fetch;
    return { fetch: fetchStub, calls, input: (url: URL) => JSON.parse(url.searchParams.get('input') ?? '{}')[0].json };
}

function withEnv(t: { after: (fn: () => void) => void }, env: Record<string, string | undefined>) {
    const saved = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
    const apply = (values: Record<string, string | undefined>) => {
        for (const [name, value] of Object.entries(values)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    };
    apply(env);
    t.after(() => apply(saved));
}

let ipCounter = 0;

function create(body: Record<string, unknown>): Request {
    return new Request('https://www.anhanga.tur.br/api/create-proposal', {
        method: 'POST',
        headers: { authorization: `Bearer ${API_SECRET}`, 'cf-connecting-ip': `198.51.100.${(ipCounter += 1)}` },
        body: JSON.stringify(body),
    });
}

function setup(t: { after: (fn: () => void) => void }, pagesEnabled = true) {
    withEnv(t, {
        PROPOSAL_API_SECRET: API_SECRET,
        PROPOSAL_PREVIEW_SECRET: PREVIEW_SECRET,
        PROPOSAL_PAGES_ENABLED: pagesEnabled ? 'true' : undefined,
        UPSTASH_REDIS_REST_URL: undefined,
        UPSTASH_REDIS_REST_TOKEN: undefined,
    });
    const clock = { now: Date.UTC(2027, 0, 20, 15, 30) };
    const fake = createFakeProposalRedis(clock);
    return { clock, ...fake, deps: { redis: fake.redis, now: () => clock.now } };
}

function withFirstFlight(changes: Record<string, unknown>) {
    const pack = BOOKING.bookingPackages[0];
    const group = pack.bookingFlights[0];
    return { ...BOOKING, bookingPackages: [{ ...pack, bookingFlights: [{ ...group, flights: [{ ...group.flights[0], ...changes }, ...group.flights.slice(1)] }] }] };
}

const INFOTRAVEL_BODY = { type: 'infotravel', redirectUrl: LINK, leadId: 987654321, firstName: 'Ana Paula Souza' };

test('the token is read from the raw query, base64 padding and plus signs intact', () => {
    assert.deepEqual(readInfotravelToken('https://premium.infotravel.com.br/orcamento-web/pt/link?token=ab+cd/ef==&shouldShowPay=true'), { token: 'ab+cd/ef==' });
    assert.deepEqual(readInfotravelToken('https://premium.infotravel.com.br/orcamento-web/pt/link?x=1&token=ab%2Bcd%2Fef%3D%3D'), { token: 'ab+cd/ef==' });
    assert.deepEqual(readInfotravelToken('https://premium.infotravel.com.br/orcamento-web/pt/link?tokens=abcdefgh'), { problem: 'missing' });
    assert.deepEqual(readInfotravelToken('https://premium.infotravel.com.br/orcamento-web/pt/link?token=%E0%A4%A'), { problem: 'encoding' });
});

test('the client makes the operator page\'s own two GETs, on the fixed API host', async () => {
    const api = operatorApi();

    const quotation = await fetchInfotravelQuotation(LINK, { fetch: api.fetch });

    assert.deepEqual(quotation, { booking: BOOKING, hotel: HOTEL });
    assert.equal(api.calls.length, 2);
    for (const url of api.calls) {
        assert.equal(url.origin, 'https://premium.infotravel.com.br');
        assert.equal(url.searchParams.get('batch'), '1');
    }
    assert.equal(api.calls[0].pathname, '/orcamento-web/api/trpc/main.getBooking');
    assert.deepEqual(api.input(api.calls[0]), { token: TOKEN, clientUrl: LINK });
    assert.equal(api.calls[1].pathname, '/orcamento-web/api/trpc/main.getHotel');
    assert.deepEqual(api.input(api.calls[1]), { token: TOKEN, hotelKey: BOOKING.bookingPackages[0].bookingHotels[0].hotel.keyDetail, clientUrl: LINK });
});

test('API failures are typed, never echoing the upstream body', async () => {
    const cases: Array<[Route, string]> = [
        [() => new Response('token RCA | 7654321 invalid', { status: 500 }), 'http_error'],
        [() => Response.json([{ error: { json: { message: 'bad token' } } }]), 'unexpected_response'],
        [() => new Response('<html>', { status: 200 }), 'unexpected_response'],
        [() => {
            throw new TypeError('fetch failed');
        }, 'http_error'],
    ];
    for (const [booking, reason] of cases) {
        await assert.rejects(fetchInfotravelQuotation(LINK, { fetch: operatorApi({ booking }).fetch }), (error: Error & { reason?: string }) => {
            assert.equal(error.reason, reason);
            assert.ok(!error.message.includes('7654321') && !error.message.includes('bad token'));
            return true;
        });
    }
    const stalledBody = new Response(new ReadableStream({
        start(controller) {
            controller.error(new DOMException('The operation timed out.', 'TimeoutError'));
        },
    }), { status: 200 });
    await assert.rejects(fetchInfotravelQuotation(LINK, { fetch: operatorApi({ booking: () => stalledBody }).fetch }), { reason: 'timeout' });
    let now = 0;
    await assert.rejects(
        fetchInfotravelQuotation(LINK, { fetch: operatorApi({ booking: () => ((now += 7000), trpc(BOOKING)) }).fetch, now: () => now }),
        { reason: 'timeout' },
    );
});

test('the quotation normalizes with a total equal to the sum of every price, and nothing internal', () => {
    const normalized = normalizeInfotravelQuotation({ booking: BOOKING, hotel: HOTEL });

    assert.deepEqual(normalized.total, { amount: 6633.45, currency: 'BRL' });
    assert.deepEqual(normalized.passageiros, { adultos: 2, idades: [34, 31] });
    assert.equal((normalized.quarto as { tipo: string }).tipo, 'Suíte com Vista ao Mar');
    assert.doesNotMatch(JSON.stringify(normalized), FORBIDDEN);
});

test('a quotation the page can\'t represent faithfully is refused', () => {
    const pack = BOOKING.bookingPackages[0];
    const variant = (packChanges: Record<string, unknown>, bookingChanges: Record<string, unknown> = {}) =>
        ({ ...BOOKING, ...bookingChanges, bookingPackages: [{ ...pack, ...packChanges }] });
    const refused = (booking: unknown, reason: string) =>
        assert.throws(() => normalizeInfotravelQuotation({ booking, hotel: HOTEL }), { reason });

    refused(variant({}, { bookingAmount: { currency: 'BRL', amount: 6633.46 } }), 'total_mismatch');
    refused(variant({ fares: [] }), 'total_mismatch');
    refused(variant({ bookingInsurances: [{ fares: [] }] }), 'unsupported_quotation');
    // A category this code has never heard of is refused too, even at no cost.
    refused(variant({ bookingVipLounges: [{ fares: [] }] }), 'unsupported_quotation');
    refused({ ...BOOKING, bookingCruises: [{ fares: [] }] }, 'unsupported_quotation');
    assert.doesNotThrow(() => normalizeInfotravelQuotation({ booking: variant({ bookingCruises: [], bookingVipLounges: null }), hotel: HOTEL }));
    refused(variant({}, { status: 'CONFIRMED' }), 'unsupported_quotation');
    refused(variant({ bookingHotels: [{ ...pack.bookingHotels[0], rooms: [pack.bookingHotels[0].rooms[0], pack.bookingHotels[0].rooms[0]] }] }), 'unsupported_quotation');
    refused(variant({ fares: [{ type: 'RAV_COMMISSION', price: { currency: 'USD', amount: 152.85, exchange: 5.1 } }] }), 'unsupported_quotation');
    refused({ ...BOOKING, bookingPackages: [pack, pack] }, 'unsupported_quotation');
    assert.throws(() => normalizeInfotravelQuotation({ booking: BOOKING, hotel: null }), { reason: 'unexpected_shape' });

    // Every item still quoted; one party for stay and flights; no empty flight group.
    refused(variant({ bookingTours: [{ ...pack.bookingTours[0], status: 'CANCELLED' }] }), 'unsupported_quotation');
    refused(variant({ bookingFlights: [{ ...pack.bookingFlights[0], names: [pack.bookingFlights[0].names[0]] }] }), 'unsupported_quotation');
    refused(variant({ bookingFlights: [{ ...pack.bookingFlights[0], flights: [] }] }), 'unexpected_shape');
    refused(variant({ bookingTours: [{ ...pack.bookingTours[0], names: [pack.bookingTours[0].names[0]] }] }), 'unsupported_quotation');
    refused(variant({ bookingTransfers: [{ ...pack.bookingTransfers[0], names: [{ age: 8, type: 'CHD' }, ...pack.bookingTransfers[0].names] }] }), 'unsupported_quotation');
    // Same party in another order is fine.
    const reordered = variant({ bookingFlights: [{ ...pack.bookingFlights[0], names: [...pack.bookingFlights[0].names].reverse() }] });
    assert.doesNotThrow(() => normalizeInfotravelQuotation({ booking: reordered, hotel: HOTEL }));
});

test('operator HTML becomes plain text', () => {
    assert.equal(htmlToText('<p><strong>Um</strong> parque</p><p>Ap&oacute;s o show &amp; fim&#33;</p>'), 'Um parque Após o show & fim!');
    assert.equal(htmlToText('&Ccedil;&atilde;o &ecirc; &uacute;nico 2&ordm;'), 'Ção ê único 2º');
    assert.equal(htmlToText('&bogus;'), '&bogus;');
    assert.equal(htmlToText('&lt;script&gt;x&lt;/script&gt;'), '<script>x</script>');
    assert.equal(htmlToText('<br>'), undefined);
    assert.equal(htmlToText('não permitidos<p>A hospedagem<br>serve<li>café<li>frutas'), 'não permitidos A hospedagem serve café frutas');
});

test('an Infotravel link becomes a page proposal with the customer\'s first name and the total', async (t) => {
    const { deps } = setup(t);
    const api = operatorApi();

    const response = await handleCreateProposal(create({ ...INFOTRAVEL_BODY, payment: 'Pix ou cartão em até 10x sem juros' }), { ...deps, infotravel: { fetch: api.fetch } });
    const { data } = await response.json();

    assert.equal(response.status, 201);
    assert.equal(data.mode, 'page');
    assert.equal(data.fallbackReason, undefined);
    const stored = await loadProposal(data.id, deps);
    assert.ok(stored.status === 'active' && stored.proposal.content && !stored.proposal.redirectUrl);

    const page = await handleProposalRequest(new Request(data.url, { headers: { 'user-agent': IPHONE } }), data.id, deps);
    const html = (await page.text()).replace(/\u00a0/g, ' ');
    assert.equal(page.status, 200);
    const text = pageText(html);
    assert.ok(text.includes('Ana, sua viagem para Balneário Camboriú'));
    assert.ok(text.includes('não permitidos. A hospedagem'));
    assert.ok(text.includes('08/03/2027 será cobrado R$ 380,00'));
    assert.doesNotMatch(text, /às 00:00:00|BRL 380|Se você adquire ingressos com nossa empresa/);
    assert.ok(html.includes('R$ 6.633,45'));
    assert.ok(html.includes('<p class="price-pay">Pix ou cartão em até 10x sem juros</p>'));
    assert.ok(!html.includes('Paula') && !html.includes('Souza'));
    assert.doesNotMatch(html, FORBIDDEN);
});

test('a dry run lists the catalog names and creates nothing; titles then rename the items (#2065)', async (t) => {
    const { deps, strings } = setup(t);
    const send = async (extra: Record<string, unknown>) => {
        const response = await handleCreateProposal(create({ ...INFOTRAVEL_BODY, ...extra }), { ...deps, infotravel: { fetch: operatorApi().fetch } });
        return { status: response.status, body: await response.json() };
    };

    const dry = await send({ dryRun: true });
    assert.equal(dry.status, 200);
    assert.equal(dry.body.data.mode, 'page');
    assert.equal(dry.body.data.url, undefined);
    const items: Array<{ kind: string; name: string }> = dry.body.data.items;
    assert.deepEqual(items.map((item) => item.kind), ['transfer', 'extra', 'extra']);
    assert.equal(strings.size, 0);

    // A title for something not in the quotation is refused before any link exists.
    const typo = await send({ titles: [{ item: 'Outro passeio', title: 'Passeio' }] });
    assert.equal(typo.status, 400);
    assert.equal(typo.body.code, 'UNKNOWN_ITEM');
    assert.deepEqual(typo.body.items, items);
    assert.equal(strings.size, 0);

    // Case and spacing don't matter.
    const ticket = items[2].name;
    const created = await send({ titles: [{ item: ` ${ticket.toLowerCase().replace(' ', '  ')}`, title: 'Passaporte Beto Carrero World: 1 dia' }] });
    assert.equal(created.status, 201);
    const stored = await loadProposal(created.body.data.id, deps);
    assert.ok(stored.status === 'active' && stored.proposal.content);
    assert.equal(stored.proposal.content.extras[1].title, 'Passaporte Beto Carrero World: 1 dia');
    assert.equal(stored.proposal.content.extras[1].name, ticket);
    assert.equal(stored.proposal.content.extras[0].title, undefined);
});

test('the page never outlives the operator\'s quotation deadline', async (t) => {
    const { deps, clock } = setup(t);
    const lapsesIn = (ms: number) => trpc({ ...BOOKING, expirationDate: new Date(clock.now + ms).toISOString() });

    const soon = await (await handleCreateProposal(create(INFOTRAVEL_BODY), { ...deps, infotravel: { fetch: operatorApi({ booking: () => lapsesIn(2 * 86_400_000) }).fetch } })).json();
    assert.equal(soon.data.mode, 'page');
    assert.equal(soon.data.expiresAt, new Date(clock.now + 2 * 86_400_000).toISOString());

    // #1925: no redirect fallback either, which would keep the booking token live for 15 days.
    const goneResponse = await handleCreateProposal(create(INFOTRAVEL_BODY), { ...deps, infotravel: { fetch: operatorApi({ booking: () => lapsesIn(-60_000) }).fetch } });
    assert.equal(goneResponse.status, 409);
    assert.equal((await goneResponse.json()).code, 'QUOTATION_EXPIRED');

    // Lapsing while the operator is being read: measured on the post-fetch clock.
    // The quotation is still valid before the call (+4 s) but not after it (the call takes 5 s).
    const slow = operatorApi({ booking: () => ((clock.now += 5_000), lapsesIn(-1_000)) });
    const late = await handleCreateProposal(create(INFOTRAVEL_BODY), { ...deps, infotravel: { fetch: slow.fetch } });
    assert.equal(late.status, 409);
});

test('pages stay off until enabled (#1925): the link falls back to the tracked redirect', async (t) => {
    const { deps } = setup(t, false);
    const api = operatorApi();

    const { data } = await (await handleCreateProposal(create(INFOTRAVEL_BODY), { ...deps, infotravel: { fetch: api.fetch } })).json();

    assert.equal(data.mode, 'redirect');
    assert.equal(data.fallbackReason, 'pages_disabled');
    assert.equal(api.calls.length, 0);
});

test('any extraction failure falls back to the tracked redirect for the same link', async (t) => {
    const { deps } = setup(t);
    const cases: Array<[{ booking?: Route; hotel?: Route }, string]> = [
        [{ booking: () => new Response(null, { status: 403 }) }, 'http_error'],
        [{ hotel: () => Response.json({ unexpected: true }) }, 'unexpected_response'],
        [{ booking: () => trpc({ ...BOOKING, bookingAmount: { currency: 'BRL', amount: 1 } }) }, 'total_mismatch'],
        // Passes the operator checks but not the page schema (arrival before departure).
        [{ booking: () => trpc(withFirstFlight({ arrival: '2027-03-10T17:00:00-03:00' })) }, 'invalid_content'],
        // A time without offset can't be checked against the departure (#1905 made the offset optional for air quotes).
        [{ booking: () => trpc(withFirstFlight({ arrival: '2027-03-10T17:00:00' })) }, 'invalid_content'],
    ];
    for (const [routes, reason] of cases) {
        const { data } = await (await handleCreateProposal(create(INFOTRAVEL_BODY), { ...deps, infotravel: { fetch: operatorApi(routes).fetch } })).json();
        assert.equal(data.mode, 'redirect', reason);
        assert.equal(data.fallbackReason, reason);

        const redirect = await handleProposalRequest(new Request(data.url, { headers: { 'user-agent': IPHONE } }), data.id, deps);
        assert.equal(redirect.status, 302);
        assert.equal(redirect.headers.get('Location'), LINK.replace('shouldShowPay=true', 'shouldShowPay=false'));
    }
});

test('a token in the format RCA adopted by December 2026 is sent to the operator as it came (#2128)', async () => {
    // `1|RCA|<booking>|<16 raw bytes>`, unpadded; made up, like the one above.
    const token = Buffer.concat([Buffer.from('1|RCA|7654321|'), Buffer.alloc(16, 0xc0)]).toString('base64url');
    const link = `https://premium.infotravel.com.br/orcamento-web/pt/link?token=${token}`;
    const api = operatorApi();

    assert.deepEqual(await fetchInfotravelQuotation(link, { fetch: api.fetch }), { booking: BOOKING, hotel: HOTEL });
    assert.deepEqual(api.calls.map((url) => api.input(url).token), [token, token]);
});

test('an unreadable token says where the reading stopped, in the response and the log, without calling the operator', async (t) => {
    const { deps } = setup(t);
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
        t.mock.method(console, method, (...args: unknown[]) => {
            logged.push(args.map((arg) => JSON.stringify(arg) ?? String(arg)).join(' '));
        });
    }
    const base = 'https://premium.infotravel.com.br/orcamento-web/pt/link';
    const cases: Array<[string, string]> = [
        [`${base}?shouldShowPay=true`, 'missing'],
        [`${base}?token=${TOKEN.slice(0, 6)}`, 'length'],
        [`${base}?token=${TOKEN.slice(0, 10)}***`, 'characters'],
        [`${base}?token=${encodeURIComponent(encodeURIComponent(`${TOKEN}+=`))}`, 'characters'],
    ];
    for (const [redirectUrl, problem] of cases) {
        for (const dryRun of [true, false]) {
            logged.length = 0;
            const api = operatorApi();
            const { data } = await (await handleCreateProposal(create({ ...INFOTRAVEL_BODY, redirectUrl, dryRun }), { ...deps, infotravel: { fetch: api.fetch } })).json();
            assert.equal(data.mode, 'redirect', problem);
            assert.equal(data.fallbackReason, 'invalid_token', problem);
            assert.equal(data.linkProblem, problem);
            assert.equal(api.calls.length, 0);
            const output = logged.join('\n');
            assert.ok(output.includes(`"linkProblem":"${problem}"`), `${problem} not logged`);
            assert.ok(!output.includes(TOKEN.slice(0, 10)));
        }
    }
});

test('an operator refusal reports its HTTP status next to the reason', async (t) => {
    const { deps } = setup(t);
    const api = operatorApi({ booking: () => new Response(null, { status: 403 }) });

    const { data } = await (await handleCreateProposal(create(INFOTRAVEL_BODY), { ...deps, infotravel: { fetch: api.fetch } })).json();

    assert.equal(data.fallbackReason, 'http_error');
    assert.equal(data.upstreamStatus, 403);
    assert.ok(!('linkProblem' in data));
});

test('the booking token never reaches the logs, and the tRPC input is redacted in Sentry URLs', async (t) => {
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
        t.mock.method(console, method, (...args: unknown[]) => {
            logged.push(args.map((arg) => JSON.stringify(arg) ?? String(arg)).join(' '));
        });
    }
    const { deps } = setup(t);

    await handleCreateProposal(create(INFOTRAVEL_BODY), { ...deps, infotravel: { fetch: operatorApi().fetch } });
    await handleCreateProposal(create(INFOTRAVEL_BODY), { ...deps, infotravel: { fetch: operatorApi({ booking: () => new Response(null, { status: 500 }) }).fetch } });
    await handleCreateProposal(create(INFOTRAVEL_BODY), { ...deps, infotravel: { fetch: operatorApi({ booking: () => trpc(withFirstFlight({ arrival: '2027-03-10T17:00:00-03:00' })) }).fetch } });
    assert.match(logged.join('\n'), /infotravel_content_failed.*ZodError/);

    const output = logged.join('\n');
    assert.match(output, /CREATE_PROPOSAL/);
    assert.ok(!output.includes(TOKEN) && !output.includes(encodeURIComponent(TOKEN)));

    const apiUrl = `https://premium.infotravel.com.br/orcamento-web/api/trpc/main.getBooking?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { json: { token: TOKEN, clientUrl: LINK } } }))}`;
    const scrubbed = scrubSensitiveUrl(apiUrl);
    assert.ok(!scrubbed.includes(TOKEN) && !scrubbed.includes(encodeURIComponent(TOKEN)), scrubbed);
    assert.match(scrubbed, /input=\[redacted\]/);
});
