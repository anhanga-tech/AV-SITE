import './helpers/dom-setup.ts';

import test, { afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

import { hasAnalyticsOptOut, writeAnalyticsOptOut } from '../lib/analytics-opt-out.ts';
import { getConsent, markConsentRegistered } from '../lib/consent.ts';
import {
  _resetBannerVisibilityStateForTests,
  closePreferences,
  getBannerVisibility,
  openPreferences,
  savePreferences,
} from '../lib/cookie-banner-visibility.ts';

const receipt = { eventId: 'ads_evt_preferences', subjectKey: 'anon:13131313-1313-4131-8131-131313131313' };
const originalFetch = globalThis.fetch;
let reload: ReturnType<typeof mock.method>;
let requests: string[];

function respond(status: number): void {
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { action: string; subjectKey: string };
    requests.push(body.action);
    return Response.json({ ok: true, effective: body.action, subjectKey: body.subjectKey }, { status });
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  requests = [];
  respond(201);
  reload = mock.method(window.location, 'reload', () => {});
});

afterEach(() => {
  mock.restoreAll();
  globalThis.fetch = originalFetch;
  writeAnalyticsOptOut(false);
  localStorage.clear();
  _resetBannerVisibilityStateForTests();
});

test('salvar sem mudança fecha o painel sem registrar nem recarregar', () => {
  markConsentRegistered(receipt);
  savePreferences({ ads: true, analytics: true });
  assert.equal(getBannerVisibility(), false);
  assert.deepEqual(requests, []);
  assert.equal(reload.mock.callCount(), 0);
});

test('mudar só a medição recarrega uma vez e não mexe nos anúncios', () => {
  markConsentRegistered(receipt);
  savePreferences({ ads: true, analytics: false });
  assert.equal(hasAnalyticsOptOut(), true);
  assert.equal(getConsent(), 'marketing');
  assert.deepEqual(requests, []);
  assert.equal(reload.mock.callCount(), 1);
});

test('recusar tudo depois de um aceite deixa o reload para a ponte do Zaraz', () => {
  markConsentRegistered(receipt);
  let revoked = 0;
  const onRevoke = () => { revoked += 1; };
  window.addEventListener('anhanga:revoke-consent', onRevoke);
  savePreferences({ ads: false, analytics: false });
  window.removeEventListener('anhanga:revoke-consent', onRevoke);

  assert.equal(revoked, 1);
  assert.equal(hasAnalyticsOptOut(), true);
  assert.equal(reload.mock.callCount(), 0, 'recarregar aqui atropelaria o aviso ao Zaraz');
});

test('recusar tudo na primeira visita guarda a recusa antes de recarregar', () => {
  let pendingAtReload: string | null = null;
  reload.mock.mockImplementation(() => { pendingAtReload = localStorage.getItem('anhanga_consent_pending_revoke'); });
  savePreferences({ ads: false, analytics: false });
  assert.equal(reload.mock.callCount(), 1);
  assert.ok(pendingAtReload);
});

test('aceitar anúncios e desligar a medição só recarrega depois do recibo', async () => {
  savePreferences({ ads: true, analytics: false });
  assert.equal(reload.mock.callCount(), 0);
  await settle();
  assert.equal(reload.mock.callCount(), 1);
  assert.equal(getConsent(), 'marketing');
});

test('aceite que o servidor não gravou reabre o aviso e recarrega ao fechar', async () => {
  respond(503);
  savePreferences({ ads: true, analytics: false });
  await settle();
  assert.equal(getBannerVisibility(), true);
  assert.equal(reload.mock.callCount(), 0);
  closePreferences();
  assert.equal(reload.mock.callCount(), 1);
});

test('fechar sem escolha prévia volta ao aviso', () => {
  openPreferences();
  closePreferences();
  assert.equal(getBannerVisibility(), true);
  assert.equal(getConsent(), null);
});
