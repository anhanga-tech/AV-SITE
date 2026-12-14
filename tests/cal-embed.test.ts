import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEmbedMetadata, buildAttributionMetadataConfig, pushConsultoriaBookingCreatedDataLayerEvent } from '../lib/cal-embed.ts';

type MockSessionStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
};

function createSessionStorage(): MockSessionStorage {
  const store = new Map<string, string>();

  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => { store.set(key, value); },
    removeItem: (key) => { store.delete(key); },
    clear: () => { store.clear(); },
  };
}

function withMockBrowserEnv(search: string, run: () => void): void {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const previousSessionStorage = globalThis.sessionStorage;
  const previousLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const consentStore: Record<string, string> = {
    anhanga_cookie_consent: 'marketing',
    anhanga_cookie_consent_meta: JSON.stringify({
      registered: true,
      eventId: 'evt-test',
      subjectKey: 'anon:00000000-0000-4000-8000-000000000001',
      choice: 'marketing',
    }),
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => consentStore[key] ?? null,
      setItem: (key: string, value: string) => { consentStore[key] = value; },
      removeItem: (key: string) => { delete consentStore[key]; },
    },
  });

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      location: {
        search,
        hash: '',
        href: `https://www.anhanga.tur.br/consultoria-de-viagem/${search}`,
      },
      navigator: { userAgent: 'Mozilla/5.0 test' },
      dataLayer: [] as Array<Record<string, unknown>>,
    },
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { cookie: '' },
  });
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: createSessionStorage(),
  });

  try {
    run();
  } finally {
    if (previousLocalStorage) Object.defineProperty(globalThis, 'localStorage', previousLocalStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'window', { configurable: true, value: previousWindow });
    Object.defineProperty(globalThis, 'document', { configurable: true, value: previousDocument });
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: previousSessionStorage });
  }
}

function withMockWindow(href: string, run: (pushed: unknown[]) => void): void {
  const pushed: unknown[] = [];
  const previousWindow = globalThis.window;
  Object.defineProperty(globalThis, 'window', {
    value: {
      location: { href },
      dataLayer: { push: (event: unknown) => pushed.push(event) },
    },
    configurable: true,
  });

  try {
    run(pushed);
  } finally {
    Object.defineProperty(globalThis, 'window', {
      value: previousWindow,
      configurable: true,
    });
  }
}

test('pushConsultoriaBookingCreatedDataLayerEvent pushes a funnel event and a unified form_submission with the booking uid as event_id', () => {
  withMockWindow('https://www.anhanga.tur.br/consultoria-de-viagem/', (pushed) => {
    pushConsultoriaBookingCreatedDataLayerEvent('cal_booking_abc123');

    assert.equal(pushed.length, 2);
    assert.deepEqual(pushed[0], {
      event: 'consultoria_booking_created',
      event_id: 'cal_booking_abc123',
      page_location: 'https://www.anhanga.tur.br/consultoria-de-viagem/',
    });
    assert.deepEqual(pushed[1], {
      event: 'form_submission',
      form_type: 'consultoria_booking',
      form_id: 'cal_booking_abc123',
      page_location: 'https://www.anhanga.tur.br/consultoria-de-viagem/',
    });
  });
});

// Ordem importa: utils/whatsapp.ts guarda um cache em memória a nível de
// módulo (cachedTrackingObject) que sobrevive entre testes deste arquivo (o
// runner do node:test isola por arquivo, não por teste). Este caso "vazio"
// roda ANTES do caso populado abaixo para não herdar o cache que ele preenche.
//
// getGA4ClientId() sempre retorna um cid (próprio, gerado na hora, quando não
// há cookie _ga legado — ver utils/whatsapp.ts), então "sem tracking data" já
// não produz mais {} puro: sobra sempre metadata[cid]. O valor é não-determinístico
// (timestamp + random), então é extraído e validado por formato à parte do deepEqual.
test('buildAttributionMetadataConfig only includes the own GA4 client id when there is no other tracking data to propagate', () => {
  withMockBrowserEnv('', () => {
    const { 'metadata[cid]': cid, ...rest } = buildAttributionMetadataConfig();

    assert.match(cid ?? '', /^\d+\.\d+$/, 'metadata[cid] deve seguir o formato número.timestamp');
    assert.deepEqual(rest, {});
  });
});

test('buildAttributionMetadataConfig maps captured UTMs/click IDs into Cal.com metadata[key] config entries', () => {
  withMockBrowserEnv('?utm_source=google&utm_medium=cpc&utm_campaign=consultoria&gclid=test-gclid', () => {
    const { 'metadata[cid]': cid, ...rest } = buildAttributionMetadataConfig();

    assert.match(cid ?? '', /^\d+\.\d+$/, 'metadata[cid] deve seguir o formato número.timestamp');
    assert.deepEqual(rest, {
      'metadata[utm_source]': 'google',
      'metadata[utm_medium]': 'cpc',
      'metadata[utm_campaign]': 'consultoria',
      'metadata[gclid]': 'test-gclid',
    });
  });
});

test('pushConsultoriaBookingCreatedDataLayerEvent is a no-op without window.dataLayer', () => {
  const previousWindow = globalThis.window;
  Object.defineProperty(globalThis, 'window', {
    value: { location: { href: 'https://www.anhanga.tur.br/' } },
    configurable: true,
  });

  try {
    assert.doesNotThrow(() => pushConsultoriaBookingCreatedDataLayerEvent('cal_booking_abc123'));
  } finally {
    Object.defineProperty(globalThis, 'window', {
      value: previousWindow,
      configurable: true,
    });
  }
});

test('Cal attribution sends only the receipt id when enabled and strips page query from funnel events', () => {
  withMockBrowserEnv('?gclid=test', () => {
    assert.equal(buildAttributionMetadataConfig(false)['metadata[ads_receipt]'], undefined);
    const metadata = buildAttributionMetadataConfig(true);
    assert.equal(metadata['metadata[ads_receipt]'], 'evt-test');
    assert.equal(metadata['metadata[client_ua]'], undefined);
    assert.equal(buildEmbedMetadata(true)['metadata[client_ua]'], 'Mozilla/5.0 test');
    assert.equal(buildEmbedMetadata(true)['metadata[source_url]'], 'https://www.anhanga.tur.br/consultoria-de-viagem/');
    assert.doesNotMatch(JSON.stringify(metadata), /anon:/);
    localStorage.removeItem('anhanga_cookie_consent');
    assert.equal(buildAttributionMetadataConfig(true)['metadata[ads_receipt]'], undefined);
  });
  withMockWindow('https://www.anhanga.tur.br/consultoria/?email=a@example.org#abc', pushed => {
    pushConsultoriaBookingCreatedDataLayerEvent('booking-id');
    assert.doesNotMatch(JSON.stringify(pushed), /email|abc|purchase|value/i);
  });
});

test('resolveCalLink accepts only events of the Anhangá account and falls back to the paid consultation', async () => {
  const { resolveCalLink } = await import('../lib/cal-embed.ts');
  assert.equal(resolveCalLink(undefined), 'anhanga-viagens/consultoria');
  assert.equal(resolveCalLink('anhanga-viagens/consultoria-teste'), 'anhanga-viagens/consultoria-teste');
  for (const bad of ['outra-conta/consultoria', 'anhanga-viagens/../x', 'https://cal.com/anhanga-viagens/x', '']) {
    assert.equal(resolveCalLink(bad), 'anhanga-viagens/consultoria');
  }
});
