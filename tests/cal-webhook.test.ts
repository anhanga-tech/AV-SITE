import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import handler from '../api/cal-webhook.ts';

const payload = {
  uid: 'cal_test123', eventTypeId: 42,
  attendees: [{ email: 'private@example.org' }],
  metadata: {
    client_ua: 'Mozilla/5.0 test', source_url: 'https://www.anhanga.tur.br/consultoria-de-viagem/',
    cid: '123.456', sid: '123', ads_receipt: 'ads_example',
    gclid: 'click-id', fbclid: 'meta-click', utm_source: 'google',
    utm_campaign: 'private@example.org', value: 1,
  },
};
const paid = { triggerEvent: 'BOOKING_PAID', createdAt: new Date().toISOString(), payload };
// Cal.com sends the payment metadata in BOOKING_PAID; the booking's own metadata
// (the embed attribution) is only available from the API v2.
const paymentMetadata = { identifier: 'cal.com', bookingId: 1, eventTypeId: 42, bookerEmail: 'private@example.org' };
const bookings = new Map<string, Record<string, unknown>>();
function calApi(url: string) {
  if (!url.startsWith('https://api.cal.com/v2/bookings/')) return undefined;
  const booking = bookings.get(decodeURIComponent(url.split('/').pop()!));
  return booking ? Response.json({ status: 'success', data: booking }) : Response.json({}, { status: 404 });
}
function post(event: any, secret = 'test', booking: Record<string, unknown> = {}) {
  if (event?.payload?.uid) {
    bookings.set(event.payload.uid, { uid: event.payload.uid, eventTypeId: event.payload.eventTypeId,
      status: 'accepted', metadata: event.payload.metadata, ...booking });
    event = { ...event, payload: { ...event.payload, metadata: paymentMetadata } };
  }
  const body = JSON.stringify(event, null, 2);
  const signature = createHmac('sha256', secret).update(body).digest('hex');
  return handler(new Request('https://example.org/api/cal-webhook', {
    method: 'POST', body, headers: { 'X-Cal-Signature-256': signature },
  }));
}

test('Cal accepts only signed, recent payments for the configured consultation', async t => {
  const original = process.env;
  process.env = { ...original, CAL_WEBHOOK_ENABLED: 'false', CAL_WEBHOOK_SECRET: 'test', CAL_API_KEY: 'test',
    CAL_EVENT_TYPE_ID: '42', CAL_PRICE_CENTS: '25000', PURCHASE_DISPATCH_ENABLED: 'true' };
  t.after(() => { process.env = original; });
  t.mock.method(globalThis, 'fetch', (url: string) => calApi(String(url)) ?? Promise.reject(Error('unexpected fetch')));
  assert.equal((await post(paid)).status, 503);
  process.env.CAL_WEBHOOK_ENABLED = 'true';
  assert.equal((await post(paid, 'invalid')).status, 401);
  assert.equal((await post('a'.repeat(131072))).status, 413);
  assert.equal((await post({ ...paid, createdAt: '2020-01-01T00:00:00Z' })).status, 400);
  assert.equal((await post({ ...paid, payload: {} })).status, 400);
  for (const fields of [{ price: 100 }, { currency: 'USD' }]) {
    assert.equal((await post({ ...paid, payload: { ...payload, ...fields } })).status, 422);
  }
  for (const event of [
    { ...paid, triggerEvent: 'BOOKING_CREATED' }, { ...paid, triggerEvent: 'BOOKING_PAYMENT_INITIATED' },
    { ...paid, payload: { ...payload, eventTypeId: 43 } },
    { ...paid, payload: { ...payload, metadata: {} } },
  ]) assert.equal((await post(event)).status, 200);
  process.env.PURCHASE_DISPATCH_ENABLED = 'false';
  assert.equal((await post(paid)).status, 503);
});

test('payment retries only failed providers, respects revocation and filters metadata', async t => {
  const original = process.env;
  process.env = { ...original, CAL_WEBHOOK_ENABLED: 'true', CAL_WEBHOOK_SECRET: 'test', CAL_API_KEY: 'test',
    CAL_EVENT_TYPE_ID: '42', CAL_PRICE_CENTS: '25000', PURCHASE_DISPATCH_ENABLED: 'true',
    UPSTASH_REDIS_REST_URL: 'https://redis.example.org', UPSTASH_REDIS_REST_TOKEN: 'test',
    GA4_MEASUREMENT_ID: 'test', GA4_API_SECRET: 'test', META_PIXEL_ID: 'test', META_ACCESS_TOKEN: 'test' };
  t.after(() => { process.env = original; });
  const grant = { id: 'ads_example', subjectKey: 'anon:00000000-0000-4000-8000-000000000001',
    purpose: 'ads_measurement', action: 'grant', occurredAt: '2026-01-01T00:00:00Z' };
  const history = [JSON.stringify(grant)];
  const store = new Map<string, string>();
  const ga: string[] = [];
  const meta: string[] = [];
  function redis([op, key, value, ...args]: string[]) {
    switch (op.toLowerCase()) {
      case 'get': return history[0];
      case 'lrange': return history;
      case 'set':
        if (args.some(a => String(a).toLowerCase() === 'nx') && store.has(key)) return null;
        store.set(key, value);
        return 'OK';
      case 'mget': return [store.get(key)];
      case 'del': return Number(store.delete(key));
      default: throw Error(op);
    }
  }
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const cal = calApi(String(url));
    if (cal) return cal;
    const body = String(init.body);
    if (String(url).includes('redis.example.org')) {
      const cmd = JSON.parse(body);
      return Response.json(Array.isArray(cmd[0])
        ? cmd.map((c: string[]) => ({ result: redis(c) })) : { result: redis(cmd) });
    }
    if (String(url).includes('facebook')) {
      meta.push(body);
      return Response.json({}, { status: meta.length === 1 ? 500 : 200 });
    }
    ga.push(body);
    return Response.json({});
  });
  const retry = await post(paid);
  assert.equal(retry.status, 503);
  assert.ok(retry.headers.get('X-Request-Id'));
  assert.equal((await retry.json()).requestId, retry.headers.get('X-Request-Id'));
  assert.equal((await post(paid)).status, 200);
  assert.equal((await post(paid)).status, 200);
  assert.equal(ga.length, 1);
  assert.equal(meta.length, 2);
  assert.deepEqual(JSON.parse(ga[0]).events[0], { name: 'purchase', params: {
    currency: 'BRL', value: 250, source: 'google', session_id: '123', gclid: 'click-id', transaction_id: 'cal_cal_test123',
  } });
  assert.equal(JSON.parse(ga[0]).timestamp_micros, Date.parse(paid.createdAt) * 1000);
  assert.equal(JSON.parse(ga[0]).consent, undefined);
  assert.equal(JSON.parse(meta[1]).data[0].event_id, payload.uid);
  assert.equal(JSON.parse(meta[1]).data[0].event_source_url, payload.metadata.source_url);
  assert.equal(JSON.parse(meta[1]).data[0].user_data.client_user_agent, payload.metadata.client_ua);
  const incomplete = { ...payload.metadata, cid: undefined, client_ua: undefined };
  await post({ ...paid, payload: { ...payload, uid: 'no_context', metadata: incomplete } });
  assert.equal(meta.length, 2);
  assert.doesNotMatch([...ga, ...meta].join(), /private|ads_example|anon:/);
  history.push(JSON.stringify({ ...grant, id: 'ads_revoked', action: 'revoke', occurredAt: '2026-02-01T00:00:00Z' }));
  assert.equal((await post({ ...paid, payload: { ...payload, uid: 'another_uid' } })).status, 200);
  assert.equal(meta.length, 2);
  assert.deepEqual(JSON.parse(ga[1]).consent, { ad_user_data: 'DENIED', ad_personalization: 'DENIED' });
  assert.doesNotMatch(ga[1], /google|click-id/);
});

test('Meta accepts a preview source_url only for the configured Pages preview origin', async t => {
  const original = process.env;
  const origin = 'https://homolog-cal.av-site-8ex.pages.dev';
  process.env = { ...original, CAL_WEBHOOK_ENABLED: 'true', CAL_WEBHOOK_SECRET: 'test', CAL_API_KEY: 'test',
    CAL_EVENT_TYPE_ID: '42', CAL_PRICE_CENTS: '25000', PURCHASE_DISPATCH_ENABLED: 'true',
    UPSTASH_REDIS_REST_URL: 'https://redis.example.org', UPSTASH_REDIS_REST_TOKEN: 'test',
    GA4_MEASUREMENT_ID: 'test', GA4_API_SECRET: 'test', META_PIXEL_ID: 'test', META_ACCESS_TOKEN: 'test' };
  delete process.env.CAL_PREVIEW_SOURCE_ORIGIN;
  t.after(() => { process.env = original; });
  const grant = JSON.stringify({ id: 'ads_example', subjectKey: 'anon:00000000-0000-4000-8000-000000000001',
    purpose: 'ads_measurement', action: 'grant', occurredAt: '2026-01-01T00:00:00Z' });
  const meta: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const cal = calApi(String(url));
    if (cal) return cal;
    if (String(url).includes('redis.example.org')) {
      const cmd = JSON.parse(String(init.body));
      const run = ([op]: string[]) => (op.toLowerCase() === 'lrange' ? [grant] : op.toLowerCase() === 'get' ? grant : 'OK');
      return Response.json(Array.isArray(cmd[0]) ? cmd.map((c: string[]) => ({ result: run(c) })) : { result: run(cmd) });
    }
    if (String(url).includes('facebook')) meta.push(String(init.body));
    return Response.json({});
  });
  const send = (uid: string, source_url: string) =>
    post({ ...paid, payload: { ...payload, uid, metadata: { ...payload.metadata, source_url } } });
  const previewUrl = `${origin}/consultoria-de-viagem/`;
  assert.equal((await send('preview_off', previewUrl)).status, 200);
  assert.equal(meta.length, 0);
  process.env.CAL_PREVIEW_SOURCE_ORIGIN = origin;
  for (const [uid, url] of [['other_alias', 'https://outro.av-site-8ex.pages.dev/consultoria-de-viagem/'],
    ['other_path', `${origin}/blog/`], ['suffix_trick', `${origin}.evil.example/consultoria-de-viagem/`]]) {
    assert.equal((await send(uid, url)).status, 200);
  }
  assert.equal(meta.length, 0);
  assert.equal((await send('preview_on', previewUrl)).status, 200);
  assert.equal(meta.length, 1);
  assert.equal(JSON.parse(meta[0]).data[0].event_source_url, previewUrl);
  process.env.CAL_PREVIEW_SOURCE_ORIGIN = 'https://www.example.org';
  assert.equal((await send('foreign_origin', 'https://www.example.org/consultoria-de-viagem/')).status, 200);
  assert.equal(meta.length, 1);
});

test('BOOKING_PAID reads attribution from the booking and retries when Cal.com fails', async t => {
  const original = process.env;
  process.env = { ...original, CAL_WEBHOOK_ENABLED: 'true', CAL_WEBHOOK_SECRET: 'test', CAL_API_KEY: 'cal-key',
    CAL_EVENT_TYPE_ID: '42', CAL_PRICE_CENTS: '25000', PURCHASE_DISPATCH_ENABLED: 'true' };
  t.after(() => { process.env = original; });
  const headers: Headers[] = [];
  let failure: (() => Promise<Response>) | undefined;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    headers.push(new Headers(init?.headers));
    if (failure) return failure();
    return calApi(String(url)) ?? Promise.reject(Error('unexpected fetch'));
  });
  const warn = t.mock.method(console, 'warn', () => {});
  // The signed payload's metadata never reaches the providers: without booking
  // attribution there is nothing to send, and the store is not touched.
  const forged = { ...paid, payload: { ...payload, uid: 'empty_booking', metadata: {} } };
  const empty = await post(forged);
  assert.equal(empty.status, 200);
  assert.equal((await empty.json()).code, 'NO_ATTRIBUTION');
  assert.equal(headers[0].get('authorization'), 'Bearer cal-key');
  assert.equal(headers[0].get('cal-api-version'), '2024-08-13');
  for (const booking of [{ status: 'cancelled' }, { status: 'rejected' }, { eventTypeId: 43 }]) {
    const res = await post({ ...paid, payload: { ...payload, uid: 'other_booking' } }, 'test', booking);
    assert.equal((await res.json()).code, 'IGNORED');
  }
  for (const make of [
    () => Promise.resolve(Response.json({}, { status: 500 })),
    () => Promise.reject(Object.assign(Error('slow'), { name: 'TimeoutError' })),
    () => Promise.resolve(Response.json({ data: { uid: 'someone_else', status: 'accepted' } })),
  ]) {
    failure = make;
    const res = await post(paid);
    assert.equal(res.status, 503);
    assert.equal((await res.json()).code, 'RETRY');
  }
  failure = undefined;
  assert.equal((await post(paid, 'test', { status: 'pending' })).status, 503);
  const logged = JSON.stringify(warn.mock.calls.map(c => c.arguments));
  assert.match(logged, /CAL_BOOKING_LOOKUP/);
  assert.match(logged, /timeout/);
  assert.doesNotMatch(JSON.stringify(warn.mock.calls.map(c => c.arguments)), /private|ads_example|click-id|cid|Mozilla/);
  delete process.env.CAL_API_KEY;
  assert.equal((await (await post(paid)).json()).code, 'DISABLED');
});

test('production never enables the Cal.com homologation overrides', async () => {
  const { readFile } = await import('node:fs/promises');
  const toml = await readFile(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const production = toml.split('[env.production.vars]')[1] ?? '';
  for (const name of ['CAL_PREVIEW_SOURCE_ORIGIN', 'VITE_CAL_LINK']) {
    assert.doesNotMatch(production, new RegExp(`^${name}\\s*=`, 'm'));
  }
});
