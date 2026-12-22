import './helpers/dom-setup.ts';

import React from 'react';
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act, cleanup, render } from '@testing-library/react';

import CookieConsentBanner from '../components/CookieConsentBanner.tsx';
import { _resetBannerVisibilityStateForTests, acceptConsent, declineConsent } from '../lib/cookie-banner-visibility.ts';
import { getConsent, hasRegisteredAdsConsent, markConsentRegistered } from '../lib/consent.ts';

interface SentConsent {
  action: 'grant' | 'revoke';
  eventId: string;
  subjectKey: string;
  occurredAt: string;
  noticeVersion: string;
}

const originalFetch = globalThis.fetch;
let sent: SentConsent[] = [];
let respond: (body: SentConsent) => Response | Promise<Response>;

const unavailable = () => Response.json({ ok: false }, { status: 503 });
const recorded = (body: SentConsent) => Response.json(
  { ok: true, effective: body.action, subjectKey: body.subjectKey },
  { status: 201 },
);
const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});
const visitPage = async () => {
  cleanup();
  _resetBannerVisibilityStateForTests();
  const view = render(React.createElement(CookieConsentBanner));
  await settle();
  return view;
};
const choose = async (choice: () => void) => {
  act(choice);
  await settle();
};

beforeEach(() => {
  sent = [];
  respond = recorded;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as SentConsent;
    sent.push(body);
    return respond(body);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  cleanup();
  _resetBannerVisibilityStateForTests();
  localStorage.clear();
});

test('a refusal the server did not record is resent unchanged on the next visit, until it is recorded', async () => {
  const { container } = await visitPage();
  markConsentRegistered({ eventId: 'ads_prior_grant', subjectKey: 'anon:12121212-1212-4121-8121-121212121212' });
  respond = unavailable;
  await choose(declineConsent);

  assert.equal(getConsent(), 'essential');
  assert.equal(hasRegisteredAdsConsent(), false);
  assert.equal(container.querySelector('#cookie-consent-banner'), null, 'a recusa vale na hora, sem reabrir o aviso');

  respond = recorded;
  await visitPage();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].action, 'revoke');
  assert.deepEqual(sent[1], sent[0], 'mesmo id e mesmo instante: o servidor trata como replay');

  await visitPage();
  assert.equal(sent.length, 2);
});

test('a refusal made offline is resent when the connection returns', async () => {
  await visitPage();
  respond = () => { throw new TypeError('offline'); };
  await choose(declineConsent);

  respond = recorded;
  await choose(() => { window.dispatchEvent(new Event('online')); });
  await choose(() => { window.dispatchEvent(new Event('online')); });

  assert.deepEqual(sent.map((body) => body.action), ['revoke', 'revoke']);
});

test('a refusal still in flight is not sent twice', async () => {
  await visitPage();
  let finish: (response: Response) => void = () => {};
  respond = () => new Promise((resolve) => { finish = resolve; });
  await choose(declineConsent);
  await choose(() => { window.dispatchEvent(new Event('online')); });

  assert.equal(sent.length, 1);
  finish(recorded(sent[0]));
  await settle();
});

test('a confirmed acceptance discards the older pending refusal', async () => {
  await visitPage();
  respond = unavailable;
  await choose(declineConsent);
  respond = recorded;
  await choose(acceptConsent);
  await visitPage();

  assert.equal(hasRegisteredAdsConsent(), true);
  assert.deepEqual(sent.map((body) => body.action), ['revoke', 'grant']);
});

test('an acceptance that fails keeps the older refusal pending', async () => {
  await visitPage();
  respond = unavailable;
  await choose(declineConsent);
  await choose(acceptConsent);
  respond = recorded;
  await visitPage();

  assert.deepEqual(sent.map((body) => body.action), ['revoke', 'grant', 'revoke']);
  assert.equal(sent[2].eventId, sent[0].eventId);
});

test('a corrupted pending refusal is ignored', async () => {
  for (const raw of ['{', 'null', '{"eventId":"ads_x"}']) {
    localStorage.setItem('anhanga_consent_pending_revoke', raw);
    await visitPage();
  }
  assert.equal(sent.length, 0);
});
