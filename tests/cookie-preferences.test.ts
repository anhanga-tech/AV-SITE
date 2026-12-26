import './helpers/dom-setup.ts';

import test, { afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

import { hasAnalyticsOptOut, persistAnalyticsOptOut, writeAnalyticsOptOut } from '../lib/analytics-opt-out.ts';
import { getConsent, markConsentRegistered } from '../lib/consent.ts';
import {
  _resetBannerVisibilityStateForTests,
  closePreferences,
  declineConsent,
  drainPreHydrationChoice,
  getBannerVisibility,
  openPreferences,
  savePreferences,
} from '../lib/cookie-banner-visibility.ts';
import { installOptedOutNavigation, trackTraks } from '../utils/traks.ts';
import { getTrackingDataObject } from '../utils/whatsapp.ts';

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

test('"Recusar" do aviso desliga anúncios e medição, também no clique anterior à hidratação', () => {
  const viaBridge = () => {
    window.__anhangaConsentHandoff = () => 'essential';
    drainPreHydrationChoice();
    delete window.__anhangaConsentHandoff;
  };
  [declineConsent, viaBridge].forEach((decline, index) => {
    writeAnalyticsOptOut(false);
    localStorage.clear();
    _resetBannerVisibilityStateForTests();
    decline();
    assert.equal(getConsent(), 'essential');
    assert.equal(hasAnalyticsOptOut(), true);
    assert.equal(reload.mock.callCount(), index + 1);
  });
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

test('religar a medição cancela a renovação da recusa ainda em curso', async () => {
  writeAnalyticsOptOut(true);
  let signal: AbortSignal | null | undefined;
  let keepalive: boolean | undefined;
  globalThis.fetch = (_url, init) => {
    signal = init?.signal;
    keepalive = init?.keepalive;
    return new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))));
  };
  const renewal = persistAnalyticsOptOut();
  assert.equal(signal?.aborted, false);
  assert.ok(!keepalive, 'keepalive sobreviveria ao reload e regravaria a recusa');

  markConsentRegistered(receipt);
  savePreferences({ ads: true, analytics: true });
  assert.equal(signal?.aborted, true);
  assert.equal(hasAnalyticsOptOut(), false);
  await renewal;
});

test('recusa feita em outra aba tira os identificadores do cache e do sessionStorage desta', () => {
  assert.ok(getTrackingDataObject()?.cid);
  // A outra aba grava a recusa e limpa os cookies; o sessionStorage e o cache são desta.
  // Data no passado, e não Max-Age=0: o happy-dom ainda mostra o cookie no mesmo milissegundo.
  document.cookie = 'anhanga_ga_cid=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/';
  document.cookie = 'tracking_data=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/';
  writeAnalyticsOptOut(true);

  assert.equal(getTrackingDataObject()?.cid, undefined);
  assert.doesNotMatch(sessionStorage.getItem('anhanga_tracking_data') ?? '', /cid/);
  assert.doesNotMatch(document.cookie, /anhanga_ga_cid/);
});

test('recusa feita em outra aba cala o Traks já carregado e abre documento novo no próximo link', () => {
  const sent: string[] = [];
  window.traks = ((name: string) => { sent.push(name); }) as typeof window.traks;
  // type inerte: o happy-dom não tenta buscar o script.
  document.body.innerHTML = '<script type="text/plain" src="https://analytics-collect.anhanga.tur.br/t.js"></script>'
    + '<div id="app"><a id="rota" href="/rota-de-teste/">Rota</a><a id="ancora" href="#topo">Topo</a></div>';
  installOptedOutNavigation();
  let routerClicks = 0;
  document.getElementById('app')?.addEventListener('click', (event) => {
    routerClicks += 1;
    event.preventDefault();
  });
  const click = (id: string) => document.getElementById(id)?.dispatchEvent(
    new window.MouseEvent('click', { bubbles: true, cancelable: true }),
  );

  trackTraks('antes');
  click('rota');
  assert.deepEqual(sent, ['antes']);
  assert.equal(routerClicks, 1);

  writeAnalyticsOptOut(true);
  trackTraks('depois');
  assert.deepEqual(sent, ['antes']);
  click('rota');
  assert.equal(routerClicks, 1, 'o roteador da SPA não pode tratar o clique');
  click('ancora');
  assert.equal(routerClicks, 2, 'âncora na mesma página segue normal');

  document.body.innerHTML = '';
  delete window.traks;
});
