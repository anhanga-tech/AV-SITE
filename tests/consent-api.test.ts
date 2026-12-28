import test from 'node:test';
import assert from 'node:assert/strict';
import { ADS_NOTICE_VERSION } from '../lib/consent-notices.ts';
import { registerAdsConsent } from '../lib/consent-registration.ts';
import handler from '../api/consent.ts';
import { effectiveAction } from '../lib/consent-ledger.ts';
import { emailSubjectKey, getConsentStore } from '../lib/consent-store.ts';
import { createOdooMock, setOdooEnv, clearOdooEnv } from './odoo-mock.ts';

const originalFetch = global.fetch;
let ip = 20;

function post(body: Record<string, unknown>): Request {
    ip += 1;
    return new Request('http://localhost/api/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': `10.9.0.${ip}` },
        body: JSON.stringify(body),
    });
}

const anon = 'anon:44444444-4444-4444-8444-444444444444';

test('consent API grants ads measurement and replays the same event id', async () => {
    const body = {
        purpose: 'ads_measurement',
        action: 'grant',
        origin: 'cookie_banner',
        eventId: 'ads_api_grant_01',
        subjectKey: anon,
        occurredAt: '2026-10-13T12:00:00.000Z',
    };
    const first = await handler(post(body));
    const second = await handler(post(body));
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);

    const payload = await second.json() as { effective: string; registered: boolean; subjectKey: string };
    assert.equal(payload.effective, 'grant');
    assert.equal(payload.registered, true);
    assert.equal(payload.subjectKey, anon);

    const events = await getConsentStore().readSubject(anon);
    // Tabs opened before versioned requests displayed the October notice.
    assert.equal(events.find((event) => event.id === body.eventId)?.noticeVersion, '2026-10-13');
    assert.equal(events.filter((event) => event.id === 'ads_api_grant_01').length, 1);
});

test('the banner sends its notice version for grants and revocations', async (t) => {
    t.mock.method(global, 'fetch', async (_url: string, init: RequestInit) =>
        handler(post(JSON.parse(String(init.body)))));
    const subjectKey = 'anon:abcd6666-6666-4666-8666-666666666666';
    for (const action of ['grant', 'revoke'] as const) {
        const receipt = await registerAdsConsent({ action, subjectKey, occurredAt: new Date().toISOString() });
        assert.ok(receipt);
        const events = await getConsentStore().readSubject(subjectKey);
        assert.equal(events.find((event) => event.id === receipt.eventId)?.noticeVersion, ADS_NOTICE_VERSION);
    }
});

test('consent API preserves supported historical versions and rejects unknown ones before recording', async () => {
    const body = {
        purpose: 'ads_measurement', action: 'grant', origin: 'cookie_banner',
        subjectKey: 'anon:abcd7777-7777-4777-8777-777777777777',
    };
    const historical = await handler(post({ ...body, eventId: 'ads_historical_01', noticeVersion: '2026-12-14' }));
    assert.equal(historical.status, 201);
    for (const noticeVersion of ['unknown', 'constructor', '', null]) {
        const invalid = await handler(post({ ...body, eventId: 'ads_invalid_01', noticeVersion }));
        assert.equal(invalid.status, 400);
    }
    const events = await getConsentStore().readSubject(body.subjectKey);
    assert.deepEqual(events.map((event) => event.noticeVersion), ['2026-12-14']);
});

test('consent API rejects an email marketing grant', async () => {
    const response = await handler(post({
        purpose: 'email_marketing',
        action: 'grant',
        origin: 'privacy_page',
        eventId: 'em_api_grant_rejected',
        email: 'grant-rejected@example.com',
    }));
    assert.equal(response.status, 400);
});

test('a stale ads grant does not restore a newer revocation', async () => {
    const subject = 'anon:55555555-5555-4555-8555-555555555555';
    const revoked = await handler(post({
        purpose: 'ads_measurement',
        action: 'revoke',
        origin: 'cookie_banner',
        eventId: 'ads_api_revoke_newer',
        subjectKey: subject,
        occurredAt: '2026-10-13T15:00:00.000Z',
    }));
    const late = await handler(post({
        purpose: 'ads_measurement',
        action: 'grant',
        origin: 'cookie_banner',
        eventId: 'ads_api_grant_older',
        subjectKey: subject,
        occurredAt: '2026-10-13T14:00:00.000Z',
    }));
    assert.equal(revoked.status, 201);
    assert.equal(late.status, 201);
    const payload = await late.json() as { effective: string; registered: boolean };
    assert.equal(payload.effective, 'revoke');
    assert.equal(payload.registered, false);
});

test('email revocation stays recorded when the Odoo write fails and does not say the address exists', async (t) => {
    // A public correlation ID may contain the same digits as the Odoo partner ID.
    t.mock.method(crypto, 'randomUUID', () => '77000000-0000-4000-8000-000000000000');
    const email = 'revoke-odoo-fail@example.com';
    setOdooEnv();
    const mock = createOdooMock({ existingPartnerId: 77 });
    let writeAttempted = false;
    global.fetch = (async (input, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { params?: { args?: unknown[] } };
        if (body.params?.args?.[4] === 'write') {
            writeAttempted = true;
            return new Response(JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                error: { message: 'write failed' },
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return mock.fetch(input, init);
    }) as typeof fetch;

    try {
        const response = await handler(post({
            purpose: 'email_marketing',
            action: 'revoke',
            origin: 'privacy_page',
            eventId: 'emrev_odoo_write_fail',
            email,
            occurredAt: '2026-10-13T16:00:00.000Z',
        }));
        assert.equal(response.status, 201);
        const payload = await response.json() as Record<string, unknown>;
        const subjectKey = await emailSubjectKey(email);
        assert.deepEqual(payload, {
            ok: true,
            requestId: '77000000-0000-4000-8000-000000000000',
            eventId: 'emrev_odoo_write_fail',
        });
        const events = await getConsentStore().readSubject(subjectKey);
        assert.equal(effectiveAction(events, 'email_marketing'), 'revoke');
        assert.equal(writeAttempted, true);
    } finally {
        global.fetch = originalFetch;
        clearOdooEnv();
    }
});

test('a future occurredAt is clamped to server time and loses to a later act', async () => {
    const email = 'future-revoke@example.com';
    const before = Date.now();
    const response = await handler(post({
        purpose: 'email_marketing',
        action: 'revoke',
        origin: 'privacy_page',
        eventId: 'emrev_future_clamp',
        email,
        occurredAt: '9999-01-01T00:00:00.000Z',
    }));
    assert.equal(response.status, 201);

    const subjectKey = await emailSubjectKey(email);
    const revoked = await getConsentStore().readSubject(subjectKey);
    assert.equal(revoked.length, 1);
    const revokeAt = Date.parse(revoked[0]?.occurredAt ?? '');
    assert.ok(revokeAt >= before - 1000);
    assert.ok(revokeAt <= Date.now() + 1000);
    assert.equal(revoked[0]?.occurredAt.startsWith('9999'), false);

    await getConsentStore().append({
        id: 'em_quiz_after_clamped_revoke',
        subjectKey,
        purpose: 'email_marketing',
        action: 'grant',
        noticeVersion: '2026-10-13',
        origin: 'quiz',
        occurredAt: new Date(Date.now() + 5000).toISOString(),
    });
    const events = await getConsentStore().readSubject(subjectKey);
    assert.equal(effectiveAction(events, 'email_marketing'), 'grant');
});

test('a future ads grant does not outrank a later refusal', async () => {
    const subject = 'anon:66666666-6666-4666-8666-666666666666';
    const grant = await handler(post({
        purpose: 'ads_measurement',
        action: 'grant',
        origin: 'cookie_banner',
        eventId: 'ads_future_grant_01',
        subjectKey: subject,
        occurredAt: '9999-06-01T00:00:00.000Z',
    }));
    const revoke = await handler(post({
        purpose: 'ads_measurement',
        action: 'revoke',
        origin: 'cookie_banner',
        eventId: 'ads_later_refuse_01',
        subjectKey: subject,
    }));
    assert.equal(grant.status, 201);
    assert.equal(revoke.status, 201);
    const payload = await revoke.json() as { effective: string; registered: boolean };
    assert.equal(payload.effective, 'revoke');
    assert.equal(payload.registered, false);
});

test('a past occurredAt stays the act time', async () => {
    const subject = 'anon:77777777-7777-4777-8777-777777777777';
    const occurredAt = '2026-10-13T10:00:00.000Z';
    const response = await handler(post({
        purpose: 'ads_measurement',
        action: 'grant',
        origin: 'cookie_banner',
        eventId: 'ads_past_stamp_01',
        subjectKey: subject,
        occurredAt,
    }));
    assert.equal(response.status, 201);
    const events = await getConsentStore().readSubject(subject);
    assert.equal(events[0]?.occurredAt, occurredAt);
});

test('an older email revoke does not clear Odoo while the ledger stays granted', async () => {
    const email = 'older-revoke-no-write@example.com';
    setOdooEnv();
    const mock = createOdooMock({ existingPartnerId: 88 });
    global.fetch = mock.fetch;
    try {
        const subjectKey = await emailSubjectKey(email);
        await getConsentStore().append({
            id: 'em_lead_newer_than_revoke',
            subjectKey,
            purpose: 'email_marketing',
            action: 'grant',
            noticeVersion: '2026-10-13',
            origin: 'lead',
            occurredAt: new Date().toISOString(),
        });
        const response = await handler(post({
            purpose: 'email_marketing',
            action: 'revoke',
            origin: 'privacy_page',
            eventId: 'emrev_older_than_grant',
            email,
            occurredAt: '2020-01-01T00:00:00.000Z',
        }));
        assert.equal(response.status, 201);
        const events = await getConsentStore().readSubject(subjectKey);
        assert.equal(effectiveAction(events, 'email_marketing'), 'grant');
        const wroteConsent = mock.calls.some((call) => call.model === 'res.partner' && call.method === 'write');
        assert.equal(wroteConsent, false);
    } finally {
        global.fetch = originalFetch;
        clearOdooEnv();
    }
});

test('replaying an older email grant does not restore a revocation', async () => {
    const email = 'replay-email@example.com';
    const grant = {
        purpose: 'email_marketing',
        action: 'revoke',
        origin: 'privacy_page',
        eventId: 'emrev_replay_once',
        email,
        occurredAt: '2026-10-13T17:00:00.000Z',
    };
    assert.equal((await handler(post(grant))).status, 201);
    assert.equal((await handler(post(grant))).status, 201);
    const subjectKey = await emailSubjectKey(email);
    const events = await getConsentStore().readSubject(subjectKey);
    assert.equal(events.length, 1);
    assert.equal(effectiveAction(events, 'email_marketing'), 'revoke');
});

test('email revocation answers the same with or without a previous opt-in', async () => {
    const known = 'opted-in@example.com';
    await getConsentStore().append({
        id: 'em_lead_known_opt_in',
        subjectKey: await emailSubjectKey(known),
        purpose: 'email_marketing',
        action: 'grant',
        noticeVersion: '2026-10-13',
        origin: 'lead',
        occurredAt: new Date().toISOString(),
    });

    const answers = [];
    for (const [index, email] of [known, 'never-seen@example.com'].entries()) {
        const response = await handler(post({
            purpose: 'email_marketing',
            action: 'revoke',
            origin: 'privacy_page',
            eventId: `emrev_same_answer_${index}`,
            email,
            occurredAt: '2020-01-01T00:00:00.000Z',
        }));
        const { requestId: _requestId, eventId: _eventId, ...rest } = await response.json() as Record<string, unknown>;
        answers.push({ status: response.status, rest });
    }

    assert.deepEqual(answers[0], { status: 201, rest: { ok: true } });
    assert.deepEqual(answers[1], answers[0]);
});

test('email revocation responds before the Odoo round trips when waitUntil is available', async () => {
    setOdooEnv();
    const mock = createOdooMock({ existingPartnerId: 91 });
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    global.fetch = (async (input, init) => {
        await gate;
        return mock.fetch(input, init);
    }) as typeof fetch;
    const pending: Promise<unknown>[] = [];
    try {
        const response = await handler(post({
            purpose: 'email_marketing',
            action: 'revoke',
            origin: 'privacy_page',
            eventId: 'emrev_wait_until',
            email: 'wait-until@example.com',
        }), (promise) => { pending.push(promise); });
        assert.equal(response.status, 201);
        assert.equal(mock.calls.length, 0);

        release();
        await Promise.all(pending);
        const wroteConsent = mock.calls.some((call) => call.model === 'res.partner' && call.method === 'write');
        assert.equal(wroteConsent, true);
    } finally {
        release();
        global.fetch = originalFetch;
        clearOdooEnv();
    }
});
