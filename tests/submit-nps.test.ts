import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { classifySubmitNpsError } from '../api/submit-nps.ts';
import { createOdooMock as createBaseOdooMock, setOdooEnv, clearOdooEnv, type OdooMockOptions } from './odoo-mock.ts';
import { issueNpsInvite, resolveNpsInvite, revokeNpsInvite } from '../lib/nps-invite-store.ts';
import { createLegacyNpsToken } from './nps-legacy-token.ts';

const originalFetch = global.fetch;
const NPS_INVITE_SECRET = 'test-nps-invite-secret';

const PARTNER_ID = 506;

/** An invite always names an existing contact, so by default Odoo has it. */
function createOdooMock(options: OdooMockOptions = {}) {
    return createBaseOdooMock({ existingPartnerId: PARTNER_ID, ...options });
}

function setNpsInviteEnv() {
    process.env.NPS_INVITE_SECRET = NPS_INVITE_SECRET;
}

function clearNpsInviteEnv() {
    delete process.env.NPS_INVITE_SECRET;
}

function restore() {
    global.fetch = originalFetch;
    clearOdooEnv();
    clearNpsInviteEnv();
}

// Um IP aleatório em 200 valores colidia: são 33 requisições neste arquivo e o
// rate limit é de 3 por IP, então de vez em quando quatro sorteios caíam no
// mesmo endereço e um teste sem relação com rate limit recebia 429 no lugar de
// 201 (~0,5% das execuções). O contador dá um IP distinto a cada chamada, como
// pede `docs/standards/testing.md` ("gere IPs novos quando rate limiting importa").
// Os testes de rate limit montam o Request próprio, com IP fixo — não usam isto.
let requestCounter = 0;

function nextClientIp(): string {
    requestCounter += 1;
    return `127.${(requestCounter >> 16) & 0xff}.${(requestCounter >> 8) & 0xff}.${requestCounter & 0xff}`;
}

// O token do convite viaja no cookie HttpOnly `nps_invite_<ref>`, não no corpo (issue #1666).
// Os testes descrevem a submissão como `{ token, score, ... }` por legibilidade; este
// helper faz o que o redirect e o navegador fariam: sorteia um `ref` de aba (a menos que o
// teste informe `inviteRef`), põe o token no cookie com esse nome e o `ref` no corpo.
// `cookies` acrescenta outros pares, para simular vários convites no mesmo navegador.
function newRef(): string {
    return crypto.randomUUID().replace(/-/g, '');
}

function buildRequest(
    body: Record<string, unknown> | string,
    init?: { headers?: Record<string, string>; method?: string; url?: string; cookies?: Record<string, string> },
): Request {
    const method = init?.method ?? 'POST';
    let payload: Record<string, unknown> | string = body;
    const jar: Record<string, string> = { ...init?.cookies };
    if (typeof body !== 'string' && 'token' in body) {
        const { token, ...rest } = body;
        const ref = typeof rest.inviteRef === 'string' ? rest.inviteRef : newRef();
        payload = { ...rest, inviteRef: ref };
        jar[`nps_invite_${ref}`] = String(token);
    }
    const cookieHeaders: Record<string, string> = Object.keys(jar).length
        ? { Cookie: Object.entries(jar).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; ') }
        : {};

    return new Request(init?.url ?? 'http://localhost/api/submit-nps', {
        method,
        headers: {
            'Content-Type': 'application/json',
            'x-real-ip': nextClientIp(),
            ...cookieHeaders,
            ...init?.headers,
        },
        body: method === 'OPTIONS' || method === 'GET' ? undefined : typeof payload === 'string' ? payload : JSON.stringify(payload),
    });
}

async function buildToken(overrides?: { partnerId?: number; expiresInMs?: number }, secret = NPS_INVITE_SECRET): Promise<string> {
    const { token } = await issueNpsInvite({ partnerId: PARTNER_ID, firstname: 'Maria', ...overrides }, secret);
    return token;
}

/** A link e-mailed before issue #1814: accepted until it expires, matched by e-mail. */
async function buildLegacyToken(overrides?: { email?: string; firstname?: string; expiresInMs?: number }): Promise<string> {
    return createLegacyNpsToken(
        {
            email: overrides?.email ?? 'maria@example.com',
            firstname: overrides?.firstname ?? 'Maria',
            expiresInMs: overrides?.expiresInMs,
        },
        NPS_INVITE_SECRET,
    );
}

/** Contact ids the handler searched for or wrote to. */
function partnerIdsTouched(mock: ReturnType<typeof createOdooMock>): unknown[] {
    const ids = mock.calls.filter((call) => call.model === 'res.partner').map((call) => (
        call.method === 'search_read'
            ? (call.args[0] as unknown[][])[0][2]
            : (call.args[0] as unknown[])[0]
    ));
    return [...new Set(ids)];
}

async function validBody(overrides?: Record<string, unknown>) {
    return {
        token: await buildToken(),
        score: 9,
        reason: 'Atendimento excelente e viagem perfeita.',
        highlight: 'A visita às Cataratas do Iguaçu.',
        ...overrides,
    };
}

// ─── Config errors ──────────────────────────────────────────────────────────

test('submit-nps returns 500 SERVER_CONFIG_ERROR when Odoo config is missing', async (t) => {
    t.after(restore);
    clearOdooEnv();
    setNpsInviteEnv();

    let fetchCalled = false;
    global.fetch = (async () => { fetchCalled = true; throw new Error('should not run'); }) as typeof fetch;

    const response = await handler(buildRequest(await validBody()));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(fetchCalled, false);
    assert.equal(response.status, 500);
    assert.equal(body.ok, false);
    assert.equal(body.code, 'SERVER_CONFIG_ERROR');
});

// ─── Method gate ─────────────────────────────────────────────────────────────

test('submit-nps returns 405 METHOD_NOT_ALLOWED for GET requests', async (t) => {
    t.after(restore);
    setOdooEnv();

    const response = await handler(buildRequest({}, { method: 'GET' }));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 405);
    assert.equal(body.ok, false);
    assert.equal(body.code, 'METHOD_NOT_ALLOWED');
});

test('submit-nps returns 204 for OPTIONS preflight', async (t) => {
    t.after(restore);
    setOdooEnv();

    const response = await handler(buildRequest({}, { method: 'OPTIONS' }));

    assert.equal(response.status, 204);
});

// ─── JSON parse error ────────────────────────────────────────────────────────

test('submit-nps returns 400 VALIDATION_ERROR for malformed JSON body', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest('{ not valid json', { headers: { 'x-real-ip': '127.0.0.1' } }));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.ok, false);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

// ─── Score/reason/highlight validation ──────────────────────────────────────

test('submit-nps returns 400 for missing token', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const body = await validBody();
    const { token: _t, ...withoutToken } = body;
    const response = await handler(buildRequest(withoutToken));
    const json = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(json.code, 'VALIDATION_ERROR');
});

test('submit-nps ignores a token sent in the body — the credential is only read from the cookie', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock();
    global.fetch = mock.fetch;

    const response = await handler(new Request('http://localhost/api/submit-nps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': nextClientIp() },
        // Everything a valid submission carries — except the cookie.
        body: JSON.stringify({ ...(await validBody()), inviteRef: newRef() }),
    }));
    const json = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(json.code, 'VALIDATION_ERROR');
    assert.equal(mock.partnerFields(), undefined, 'no Odoo write without the invite cookie');
});

test('submit-nps clears both invite cookies once the invite is spent', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const ref = newRef();
    const response = await handler(buildRequest(await validBody({ inviteRef: ref }), { url: 'https://www.anhanga.tur.br/api/submit-nps' }));
    assert.equal(response.status, 201);

    const cookies = response.headers.getSetCookie();
    const tokenCookie = cookies.find((c) => c.startsWith(`nps_invite_${ref}=`));
    const infoCookie = cookies.find((c) => c.startsWith(`nps_invite_info_${ref}=`));
    assert.equal(cookies.length, 2, "only this tab's pair is cleared");
    assert.match(tokenCookie ?? '', /Max-Age=0/);
    assert.match(tokenCookie ?? '', /Path=\/api\/submit-nps/);
    assert.match(tokenCookie ?? '', /Secure/);
    assert.match(infoCookie ?? '', /Max-Age=0/);
    assert.match(infoCookie ?? '', /Path=\/nps/);
});

test('submit-nps sends each tab to its own invite when several are open in the same browser', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();

    // Both invites were opened in the same browser, so both cookie pairs are in the jar.
    const anaRef = newRef();
    const biaRef = newRef();
    const jar = {
        [`nps_invite_${anaRef}`]: await buildToken({ partnerId: 11 }),
        [`nps_invite_${biaRef}`]: await buildToken({ partnerId: 22 }),
    };

    const anaMock = createOdooMock({ existingPartnerId: 11 });
    global.fetch = anaMock.fetch;
    const fromAnaTab = await handler(buildRequest({ inviteRef: anaRef, score: 3, reason: '', highlight: '' }, { cookies: jar }));
    assert.equal(fromAnaTab.status, 201);
    assert.deepEqual(partnerIdsTouched(anaMock), [11]);

    const biaMock = createOdooMock({ existingPartnerId: 22 });
    global.fetch = biaMock.fetch;
    const fromBiaTab = await handler(buildRequest({ inviteRef: biaRef, score: 10, reason: '', highlight: '' }, { cookies: jar }));
    assert.equal(fromBiaTab.status, 201);
    assert.deepEqual(partnerIdsTouched(biaMock), [22]);
});

test('submit-nps rejects a malformed or unknown tab ref', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock();
    global.fetch = mock.fetch;
    const jar = { [`nps_invite_${newRef()}`]: await buildToken() };

    for (const inviteRef of ['not-a-ref', newRef()]) {
        const response = await handler(buildRequest({ inviteRef, score: 9, reason: '', highlight: '' }, { cookies: jar }));
        assert.equal(response.status, 400, inviteRef);
    }
    assert.equal(mock.partnerFields(), undefined);
});

test('submit-nps keeps the invite cookies on the bot-decoy 201, which records nothing', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock();
    global.fetch = mock.fetch;

    // Submitted under the 2.5s timing threshold: answered with a decoy 201 before validation.
    const response = await handler(buildRequest(await validBody({ elapsedMs: 500 })));

    assert.equal(response.status, 201);
    assert.equal(mock.partnerFields(), undefined, 'the decoy path writes nothing');
    assert.deepEqual(response.headers.getSetCookie(), [], 'the customer must still be able to retry');
});

test('submit-nps keeps the invite cookies when the submission fails, so the customer can retry', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ score: 11 })));
    assert.equal(response.status, 400);
    assert.deepEqual(response.headers.getSetCookie(), []);
});

test('submit-nps returns 400 for score below 0', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ score: -1 })));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

test('submit-nps returns 400 for score above 10', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ score: 11 })));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

test('submit-nps returns 400 for non-integer score', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ score: 7.5 })));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

test('submit-nps returns 400 for non-numeric score', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ score: '9' })));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

test('submit-nps accepts empty reason', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ reason: '' })));
    assert.equal(response.status, 201);
});

test('submit-nps writes a clean comment when reason is empty', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock();
    global.fetch = mock.fetch;

    const response = await handler(buildRequest(await validBody({ reason: '', highlight: '' })));
    assert.equal(response.status, 201);

    const partner = mock.partnerFields()!;
    assert.match(String(partner.comment), /NPS 9\/10/);
    assert.doesNotMatch(String(partner.comment), /—\s*$/);
});

test('submit-nps returns 400 for reason over 2000 characters', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ reason: 'x'.repeat(2001) })));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

test('submit-nps returns 400 for highlight over 2000 characters', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ highlight: 'x'.repeat(2001) })));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

// ─── Signed invitation (issue #1137) ─────────────────────────────────────────

test('submit-nps returns 500 when NPS_INVITE_SECRET is not configured', async (t) => {
    t.after(restore);
    setOdooEnv();
    clearNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    // Token is built with some secret, but the server has none configured.
    const token = await buildToken({}, 'any-secret');
    const response = await handler(buildRequest({ token, score: 9, reason: '', highlight: '' }));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 500);
    assert.equal(body.code, 'SERVER_CONFIG_ERROR');
});

test('submit-nps rejects a token signed with the wrong secret (tampered/forged)', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const token = await buildToken({}, 'wrong-secret');
    const response = await handler(buildRequest({ token, score: 9, reason: '', highlight: '' }));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

test('submit-nps rejects a malformed token', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest({ token: 'not-a-real-token', score: 9, reason: '', highlight: '' }));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

test('submit-nps rejects an expired token', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const token = await buildToken({ expiresInMs: -1000 });
    const response = await handler(buildRequest({ token, score: 9, reason: '', highlight: '' }));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

test('submit-nps rejects a replayed token (already used)', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const body = await validBody();
    const first = await handler(buildRequest(body));
    assert.equal(first.status, 201, 'first submission with a fresh token should succeed');

    const second = await handler(buildRequest(body));
    const secondBody = await second.json() as Record<string, unknown>;
    assert.equal(second.status, 400, 'the same token must not be usable twice');
    assert.equal(secondBody.code, 'VALIDATION_ERROR');
});

test('submit-nps with a legacy link derives firstname/email from the token, not from the request body', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock({ existingPartnerId: null });
    global.fetch = mock.fetch;

    const token = await buildLegacyToken({ email: 'real-customer@example.com', firstname: 'Cliente Real' });
    // Even if a client tried to smuggle a different identity in the body, the
    // schema no longer accepts firstname/email fields at all — there is
    // nothing to smuggle them through.
    const response = await handler(buildRequest({ token, score: 9, reason: '', highlight: '', email: 'attacker@evil.com' }));
    assert.equal(response.status, 201);

    const partner = mock.partnerFields()!;
    assert.equal(partner.email, 'real-customer@example.com');
    assert.equal(partner.name, 'Cliente Real');
});

test('submit-nps rejects a legacy token whose firstname exceeds 100 chars after escaping', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    // 40 "<" chars → 160 chars after cleanString escapes each to "&lt;".
    const token = await buildLegacyToken({ firstname: '<'.repeat(40) });
    const response = await handler(buildRequest({ token, score: 9, reason: '', highlight: '' }));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 400);
    assert.equal(body.code, 'VALIDATION_ERROR');
});

// ─── Opaque invite (issue #1814) ─────────────────────────────────────────────

test('submit-nps writes only the score and comment, only to the invited contact', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock();
    global.fetch = mock.fetch;

    const response = await handler(buildRequest(await validBody()));

    assert.equal(response.status, 201);
    assert.deepEqual(partnerIdsTouched(mock), [PARTNER_ID]);
    assert.deepEqual(Object.keys(mock.partnerFields() ?? {}).sort(), ['comment', 'x_nps_score']);
});

test('submit-nps never creates a contact when the invited one is gone from Odoo', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock({ existingPartnerId: null });
    global.fetch = mock.fetch;

    const response = await handler(buildRequest(await validBody()));

    assert.equal(response.status, 502);
    assert.equal(mock.calls.some((call) => call.method === 'create' || call.method === 'write'), false);
});

test('submit-nps rejects a revoked invite without touching Odoo', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock();
    global.fetch = mock.fetch;
    const token = await buildToken();
    assert.equal(await revokeNpsInvite(token, NPS_INVITE_SECRET), true);

    const response = await handler(buildRequest(await validBody({ token })));

    assert.equal(response.status, 400);
    assert.deepEqual(mock.calls, []);
});

test('submit-nps discards the stored invite once it is answered, and keeps it when Odoo fails', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const token = await buildToken();

    global.fetch = createOdooMock({ failStatus: 503 }).fetch;
    assert.equal((await handler(buildRequest(await validBody({ token })))).status, 502);
    assert.equal((await resolveNpsInvite(token, NPS_INVITE_SECRET)).status, 'valid');

    global.fetch = createOdooMock().fetch;
    assert.equal((await handler(buildRequest(await validBody({ token })))).status, 201);
    assert.deepEqual(await resolveNpsInvite(token, NPS_INVITE_SECRET), { status: 'invalid', reason: 'not_found' });
});

test('submit-nps lets only one of two simultaneous submissions through', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;
    const body = await validBody();

    const statuses = (await Promise.all([handler(buildRequest(body)), handler(buildRequest(body))])).map((r) => r.status);

    assert.deepEqual(statuses.sort(), [201, 400]);
});

test('submit-nps answers 503, not "invalid link", when the invite store fails', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const token = await buildToken();
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test';
    process.env.RATE_LIMIT_KEY_SECRET ??= 'test-rate-limit-secret';
    t.after(() => {
        delete process.env.UPSTASH_REDIS_REST_URL;
        delete process.env.UPSTASH_REDIS_REST_TOKEN;
    });
    const odoo = createOdooMock();
    // The rate limiter's pipeline works; reading the invite doesn't.
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!url.startsWith('https://redis.test')) return odoo.fetch(input, init);
        if (String(init?.body).toLowerCase().includes('mget')) return Response.json({ error: 'ERR down' }, { status: 500 });
        return Response.json([{ result: 1 }, { result: 1 }, { result: 600 }]);
    }) as typeof fetch;

    const response = await handler(buildRequest({ token, score: 9, reason: '', highlight: '' }));

    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'SERVICE_UNAVAILABLE');
    assert.deepEqual(odoo.calls, []);
});

test('submit-nps logs that a legacy link was used, without the token or who sent it', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;
    const warn = t.mock.method(console, 'warn', () => {});
    const token = await buildLegacyToken();

    assert.equal((await handler(buildRequest(await validBody({ token })))).status, 201);

    const logged = JSON.stringify(warn.mock.calls.map((call) => call.arguments));
    assert.match(logged, /legacy_token_used/);
    assert.ok(!logged.includes(token) && !logged.includes('maria@example.com'));
});

// ─── Success path — new partner ──────────────────────────────────────────────

test('submit-nps with a legacy link creates a res.partner when no match exists', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock({ existingPartnerId: null, newPartnerId: 909 }).fetch;

    const response = await handler(buildRequest(await validBody({ token: await buildLegacyToken() })));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 201);
    assert.equal(body.ok, true);
    assert.equal(body.message, 'Avaliação registrada com sucesso.');
    assert.ok(typeof body.requestId === 'string' && body.requestId.length > 0);
});

test('submit-nps accepts score 0 (boundary)', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ score: 0 })));
    assert.equal(response.status, 201);
});

test('submit-nps accepts score 10 (boundary)', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ score: 10 })));
    assert.equal(response.status, 201);
});

test('submit-nps accepts empty highlight (optional field)', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const response = await handler(buildRequest(await validBody({ highlight: '' })));
    assert.equal(response.status, 201);
});

// ─── res.partner field mapping ───────────────────────────────────────────────

test('submit-nps writes x_nps_score and a comment with reason/highlight on the partner', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock();
    global.fetch = mock.fetch;

    const response = await handler(buildRequest(await validBody()));
    assert.equal(response.status, 201);

    assert.equal(mock.createdLead(), false, 'NPS is post-sale — no opportunity is created');
    const partner = mock.partnerFields()!;
    assert.equal(partner.x_nps_score, 9);
    assert.match(String(partner.comment), /NPS 9\/10 — Atendimento excelente e viagem perfeita\./);
    assert.match(String(partner.comment), /Momento marcante: A visita às Cataratas do Iguaçu\./);
});

test('submit-nps escapes angle brackets from free text before writing the partner comment', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock({ existingPartnerId: null });
    global.fetch = mock.fetch;

    const token = await buildLegacyToken({ firstname: 'Ana <b>' });
    const response = await handler(buildRequest({
        token,
        score: 9,
        reason: '<script>alert(1)</script>',
        highlight: '<img src=x onerror=alert(2)>',
    }));
    assert.equal(response.status, 201);

    const partner = mock.partnerFields()!;
    const comment = String(partner.comment);
    assert.equal(comment.includes('<'), false, 'comment must not contain raw angle brackets');
    assert.equal(comment.includes('>'), false, 'comment must not contain raw angle brackets');
    assert.match(comment, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(comment, /&lt;img src=x onerror=alert\(2\)&gt;/);
    assert.equal(String(partner.name).includes('<'), false, 'partner name must be escaped too');
});

test('submit-nps with a legacy link does NOT overwrite the full name of an existing partner', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock({ existingPartnerId: 506 });
    global.fetch = mock.fetch;

    const token = await buildLegacyToken({ firstname: 'Ana' });
    const response = await handler(buildRequest({ token, score: 9, reason: '', highlight: '' }));
    assert.equal(response.status, 201);

    const writeCall = mock.calls.find((c) => c.model === 'res.partner' && c.method === 'write');
    assert.ok(writeCall, 'expected a res.partner write for the existing match');
    const updateFields = writeCall!.args[1] as Record<string, unknown>;
    assert.equal('name' in updateFields, false, 'name must be omitted so it is not clobbered to the bare firstname');
    assert.equal(updateFields.x_nps_score, 9);
});

test('submit-nps with a legacy link sets name on create when no existing partner matches', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const mock = createOdooMock({ existingPartnerId: null });
    global.fetch = mock.fetch;

    const token = await buildLegacyToken({ firstname: 'Ana' });
    const response = await handler(buildRequest({ token, score: 9, reason: '', highlight: '' }));
    assert.equal(response.status, 201);

    const createCall = mock.calls.find((c) => c.model === 'res.partner' && c.method === 'create');
    assert.ok(createCall, 'expected a res.partner create when no match exists');
    const fields = createCall!.args[0] as Record<string, unknown>;
    assert.equal(fields.name, 'Ana');
});

// ─── Upstream failure ─────────────────────────────────────────────────────────

test('submit-nps returns 502 ODOO_ERROR when upstream returns non-2xx', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock({ failStatus: 503 }).fetch;

    const response = await handler(buildRequest(await validBody()));
    const body = await response.json() as Record<string, unknown>;

    assert.equal(response.status, 502);
    assert.equal(body.ok, false);
    assert.equal(body.code, 'ODOO_ERROR');
});

test('submit-nps releases the invitation on an Odoo failure — the same link can be retried', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    const token = await buildToken();
    const ip = '10.55.55.1';
    const body = { token, score: 9, reason: 'Ótima viagem.', highlight: 'Cataratas.' };

    // First attempt: Odoo is down. The invite must not be permanently burned.
    global.fetch = createOdooMock({ failStatus: 503 }).fetch;
    const firstResponse = await handler(buildRequest(body, { headers: { 'x-real-ip': ip } }));
    assert.equal(firstResponse.status, 502);

    // Second attempt, same token: Odoo is back up. If the invite had been
    // permanently consumed on the first (failed) attempt, this would be
    // rejected as a replay instead of succeeding.
    global.fetch = createOdooMock({}).fetch;
    const secondResponse = await handler(buildRequest(body, { headers: { 'x-real-ip': ip } }));
    const secondBody = await secondResponse.json() as Record<string, unknown>;

    assert.equal(secondResponse.status, 201, `expected the retry to succeed, got: ${JSON.stringify(secondBody)}`);
    assert.equal(secondBody.ok, true);
});

test('classifySubmitNpsError preserves unexpected internal failures', () => {
    const classified = classifySubmitNpsError(new Error('unexpected database failure'));
    assert.equal(classified.code, 'INTERNAL_ERROR');
    assert.equal(classified.status, 500);
    assert.equal(classified.error, 'Erro interno. Tente novamente.');
});

// ─── Rate limiting ────────────────────────────────────────────────────────────

test('submit-nps enforces rate limit after 3 requests from the same IP', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const uniqueIp = `10.${Math.floor(Math.random() * 254) + 1}.${Math.floor(Math.random() * 254) + 1}.1`;

    async function buildRateLimitRequest() {
        return buildRequest(await validBody(), { headers: { 'x-real-ip': uniqueIp } });
    }

    const r1 = await handler(await buildRateLimitRequest());
    const r2 = await handler(await buildRateLimitRequest());
    const r3 = await handler(await buildRateLimitRequest());
    const r4 = await handler(await buildRateLimitRequest());

    assert.equal(r1.status, 201, 'first request should succeed');
    assert.equal(r2.status, 201, 'second request should succeed');
    assert.equal(r3.status, 201, 'third request should succeed');
    assert.equal(r4.status, 429, 'fourth request should be rate limited');

    const body4 = await r4.json() as Record<string, unknown>;
    assert.equal(body4.ok, false);
    assert.equal(body4.code, 'RATE_LIMIT_EXCEEDED');
    assert.ok(r4.headers.get('Retry-After'), 'Retry-After header should be set');
    assert.ok(r4.headers.get('X-RateLimit-Remaining'), 'X-RateLimit-Remaining header should be set');
    assert.equal(r4.headers.get('RateLimit-Limit'), '3', 'RateLimit-Limit must reflect the configured max');
    assert.equal(r4.headers.get('RateLimit-Remaining'), '0', 'RateLimit-Remaining must be 0 once exhausted');
    assert.ok(r4.headers.get('RateLimit-Reset'), 'RateLimit-Reset header should be set');
});

test('submit-nps enforces rate-limit even for invalid payloads (DoS protection)', async (t) => {
    t.after(restore);
    setOdooEnv();
    setNpsInviteEnv();
    global.fetch = createOdooMock().fetch;

    const uniqueIp = `10.${Math.floor(Math.random() * 254) + 1}.${Math.floor(Math.random() * 254) + 1}.4`;

    async function buildFixedRequest(body: Record<string, unknown>, valid: boolean) {
        return buildRequest(valid ? await validBody() : body, { headers: { 'x-real-ip': uniqueIp } });
    }

    // 3 invalid requests should consume the bucket (limit is 3)
    for (let i = 0; i < 3; i++) {
        const r = await handler(await buildFixedRequest({ score: 'not-a-number' }, false));
        assert.equal(r.status, 400);
    }

    // 4th request should be rate limited, even if it would be valid
    const limitResponse = await handler(await buildFixedRequest({}, true));
    assert.equal(limitResponse.status, 429, 'should be rate limited after 3 invalid attempts');
});
