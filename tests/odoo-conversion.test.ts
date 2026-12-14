import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/odoo-conversion-hook.ts';
import legacy from '../api/purchase-dispatch.ts';

const date = new Date().toISOString().slice(0, 19).replace('T', ' ');
const opportunity = {
  type: 'opportunity', active: true, stage_id: [4, 'Qualified'], won_status: 'pending',
  x_conversion_owner: 'odoo', x_cal_booking_uid: false, x_confirmed_sale_brl: 1500.25,
  x_ads_receipt: 'ads_example', x_ga_client_id: '123.456', x_fbclid: 'campaign',
  date_last_stage_update: date,
};

test('native Odoo hook re-reads the opportunity, excludes Cal and deduplicates each provider and stage', async t => {
  const env = process.env;
  process.env = { ...env, ODOO_CONVERSION_HOOK_ENABLED: 'true', ODOO_QUALIFIED_STAGE_ID: '4',
    ODOO_CONVERSION_HOOK_SECRET: 'secret', ODOO_WEBHOOK_SECRET: 'legacy', PURCHASE_DISPATCH_ENABLED: 'true',
    ODOO_URL: 'https://crm.example.org', ODOO_DB: 'db', ODOO_LOGIN: 'test', ODOO_API_KEY: 'key',
    UPSTASH_REDIS_REST_URL: 'https://redis.example.org', UPSTASH_REDIS_REST_TOKEN: 'test',
    GA4_MEASUREMENT_ID: 'test', GA4_API_SECRET: 'test', META_PIXEL_ID: 'test', META_ACCESS_TOKEN: 'test' };
  t.after(() => { process.env = env; });
  let lead: Record<string, unknown> = opportunity;
  const grant = { id: 'ads_example', subjectKey: 'anon:00000000-0000-4000-8000-000000000001',
    purpose: 'ads_measurement', action: 'grant', occurredAt: '2026-01-01T00:00:00Z' };
  const history = [JSON.stringify(grant)];
  const store = new Map<string, string>();
  const ga: string[] = [];
  const meta: string[] = [];
  const reads: string[] = [];
  function redis([op, key, value, ...args]: string[]) {
    switch (op.toLowerCase()) {
      case 'incr': case 'expire': return 1;
      case 'ttl': return 60;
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
    const body = String(init.body);
    const cmd = JSON.parse(body);
    if (String(url).includes('redis.example.org')) {
      return Response.json(Array.isArray(cmd[0])
        ? cmd.map((c: string[]) => ({ result: redis(c) })) : { result: redis(cmd) });
    }
    if (String(url).includes('crm.example.org')) {
      if (cmd.params.method === 'authenticate') return Response.json({ result: 1 });
      reads.push(body);
      return Response.json({ result: [lead] });
    }
    if (String(url).includes('facebook')) {
      meta.push(body);
      return Response.json({}, { status: meta.length === 1 ? 500 : 200 });
    }
    ga.push(body);
    return Response.json({});
  });
  async function notify(id = 7, secret = 'secret') {
    return handler(new Request('https://example.org/api/odoo-conversion-hook?secret=' + secret, {
      method: 'POST', body: JSON.stringify({ _model: 'crm.lead', _id: id, value: 9999, won_status: 'won',
        x_conversion_owner: 'odoo', x_cal_booking_uid: false }),
    }));
  }
  assert.equal((await notify(7, 'wrong')).status, 401);
  assert.equal((await notify(-1)).status, 400);
  assert.equal(reads.length, 0);
  const old = await legacy(new Request('https://example.org/api/purchase-dispatch', {
    method: 'POST', headers: { 'X-Webhook-Secret': 'legacy' }, body: JSON.stringify({ dealId: '7' }),
  }));
  assert.equal(old.status, 503);
  for (const override of [
    { x_conversion_owner: 'cal' }, { x_conversion_owner: false }, { x_cal_booking_uid: 'cal123' },
    { x_cal_booking_uid: undefined }, { x_ads_receipt: false }, { x_confirmed_sale_brl: 0 },
    { active: false }, { date_last_stage_update: '2020-01-01 12:00:00' }, { won_status: 'lost' },
    { won_status: 'pending', stage_id: [5, 'Other'] },
  ]) {
    lead = { ...opportunity, won_status: 'won', ...override };
    assert.equal((await notify()).status, 202);
  }
  assert.equal(ga.length + meta.length, 0);
  lead = opportunity;
  await notify();
  await notify();
  assert.equal(ga.length, 1);
  assert.equal(meta.length, 2);
  assert.equal(JSON.parse(ga[0]).events[0].name, 'lead_qualificado');
  assert.equal(JSON.parse(ga[0]).events[0].params.value, 0);
  assert.equal(JSON.parse(meta[1]).data[0].event_name, 'QualifiedLead');
  assert.equal(JSON.parse(meta[1]).data[0].event_id, 'qualified_7');
  lead = { ...opportunity, won_status: 'won' };
  await Promise.all([notify(), notify()]);
  assert.equal(ga.length, 2);
  assert.equal(meta.length, 3);
  assert.equal(JSON.parse(ga[1]).timestamp_micros, Date.parse(date.replace(' ', 'T') + 'Z') * 1000);
  assert.equal(JSON.parse(ga[1]).events[0].params.transaction_id, 'purchase_7');
  assert.equal(JSON.parse(meta[2]).data[0].custom_data.value, 1500.25);
  assert.equal(JSON.parse(meta[2]).data[0].event_name, 'Purchase');
  assert.equal(JSON.parse(meta[2]).data[0].event_id, 'purchase_7');
  lead = { ...lead, x_confirmed_sale_brl: 2000.25 };
  store.delete('odoo:meta:purchase_7');
  await notify();
  assert.equal(JSON.parse(meta[3]).data[0].custom_data.value, 1500.25);
  assert.equal(ga.length, 2);
  history.push(JSON.stringify({ ...grant, id: 'ads_revoked', action: 'revoke', occurredAt: '2026-02-01T00:00:00Z' }));
  await notify(8);
  assert.equal(ga.length + meta.length, 6);
  assert.doesNotMatch(reads.join(), /email_from|phone|description|expected_revenue/);
  assert.doesNotMatch([...ga, ...meta].join(), /ads_example|anon:|"value":9999/);
  process.env.PURCHASE_DISPATCH_ENABLED = 'false';
  assert.notEqual((await notify()).status, 202);
});
