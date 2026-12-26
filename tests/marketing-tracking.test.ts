import test from 'node:test';
import assert from 'node:assert/strict';
import { setConsent } from '../lib/consent.ts';
import { clearAnalyticsTrackingIdentifiers } from '../lib/marketing-tracking.ts';

const trackingCookies = [
    ['JSON com click ID', JSON.stringify({ utm_source: 'google', fbclid: 'legacy-click-id' }), undefined],
    ['JSON só com UTM', JSON.stringify({ utm_source: 'google' }), undefined],
    ['JSON misto com ref', JSON.stringify({ ref: 'amigo', cid: '123.456', gclid: 'click-id' }), JSON.stringify({ ref: 'amigo', cid: '123.456' })],
    ['JSON malformado', '{"gclid":"click-id"', undefined],
    ['legado k=v com click ID', 'utm_source=google,fbclid=legacy-click-id', undefined],
    ['legado k=v misto com ref', 'ref=amigo,utm_source=google', JSON.stringify({ ref: 'amigo' })],
    ['JSON sem dado de marketing', JSON.stringify({ cid: '123.456' }), JSON.stringify({ cid: '123.456' })],
    ['legado k=v sem dado de marketing', 'cid=123.456', 'cid=123.456'],
] as const;

for (const [format, trackingCookie, expectedCookie] of trackingCookies) test(`revogar marketing apaga UTMs e IDs de anúncios e mantém o ID analítico (cookie ${format})`, () => {
    const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const originalSessionStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
    const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

    const localValues: Record<string, string> = { anhanga_cookie_consent: 'marketing' };
    const sessionValues: Record<string, string> = {
        anhanga_tracking_data: JSON.stringify({ utm_source: 'google', gclid: 'click-id', cid: '123.456' }),
    };
    const cookies: Record<string, string> = {
        tracking_data: encodeURIComponent(trackingCookie),
        _fbp: 'fb.1.123.456',
        _fbc: 'fb.1.123.click-id',
        anhanga_ga_cid: '123.456',
    };
    const events: string[] = [];
    const location = {
        protocol: 'https:',
        hostname: 'www.anhanga.tur.br',
        href: 'https://www.anhanga.tur.br/?utm_source=google&gclid=click-id&destino=rio#/rota?fbclid=hash-click',
    };
    const windowFixture = {
        location,
        history: {
            state: null,
            replaceState(_state: unknown, _title: string, relativeUrl: string) {
                location.href = `https://www.anhanga.tur.br${relativeUrl}`;
            },
        },
        __anhangaPendingAttribution: { utm_source: 'google', gclid: 'click-id' },
        dispatchEvent(event: Event) {
            events.push(event.type);
            return true;
        },
    };

    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: (key: string) => localValues[key] ?? null,
            setItem: (key: string, value: string) => { localValues[key] = value; },
            removeItem: (key: string) => { delete localValues[key]; },
        },
    });
    Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        value: {
            getItem: (key: string) => sessionValues[key] ?? null,
            setItem: (key: string, value: string) => { sessionValues[key] = value; },
            removeItem: (key: string) => { delete sessionValues[key]; },
        },
    });
    Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: {
            get cookie() {
                return Object.entries(cookies).map(([key, value]) => `${key}=${value}`).join('; ');
            },
            set cookie(value: string) {
                const [pair] = value.split(';');
                const separator = pair.indexOf('=');
                const key = pair.slice(0, separator);
                if (/Max-Age=0/i.test(value) || /expires=Thu, 01 Jan 1970/i.test(value)) delete cookies[key];
                else cookies[key] = pair.slice(separator + 1);
            },
        },
    });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: windowFixture });

    try {
        setConsent('essential');

        const storedTracking = JSON.parse(sessionValues.anhanga_tracking_data);
        assert.equal(storedTracking.gclid, undefined);
        assert.equal(storedTracking.utm_source, undefined);
        assert.equal(storedTracking.cid, '123.456');
        assert.equal(cookies.tracking_data, expectedCookie === undefined ? undefined : encodeURIComponent(expectedCookie));
        assert.equal(cookies._fbp, undefined);
        assert.equal(cookies._fbc, undefined);
        assert.equal(cookies.anhanga_ga_cid, '123.456');
        assert.equal(localValues.anhanga_cookie_consent, 'essential');
        assert.equal(windowFixture.__anhangaPendingAttribution, undefined);

        const cleanedUrl = new URL(location.href);
        assert.equal(cleanedUrl.searchParams.get('destino'), 'rio');
        assert.equal(cleanedUrl.searchParams.has('utm_source'), false);
        assert.equal(cleanedUrl.searchParams.has('gclid'), false);
        assert.equal(new URLSearchParams(cleanedUrl.hash.split('?')[1]).has('fbclid'), false);
        assert.ok(events.includes('anhanga:revoke-consent'));
    } finally {
        for (const [key, descriptor] of [
            ['localStorage', originalLocalStorage],
            ['sessionStorage', originalSessionStorage],
            ['document', originalDocument],
            ['window', originalWindow],
        ] as const) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else Reflect.deleteProperty(globalThis, key);
        }
    }
});

test('recusar a medição apaga os identificadores do GA4 e preserva campanha e indicação', () => {
    const keys = ['sessionStorage', 'document', 'window'] as const;
    const originals = keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
    const jar: Record<string, string> = {
        tracking_data: encodeURIComponent(JSON.stringify({ ref: 'amigo', utm_source: 'google', cid: '1.2', sid: '3' })),
        anhanga_ga_cid: '1.2',
        _ga: 'GA1.1.1.2',
        _ga_QDBT5PM4KP: 'GS1.1.3',
        _fbp: 'fb.1.2.3',
    };
    const session: Record<string, string> = { anhanga_tracking_data: JSON.stringify({ gclid: 'click', cid: '1.2', sid: '3' }) };
    const fixtures = {
        sessionStorage: {
            getItem: (key: string) => session[key] ?? null,
            setItem: (key: string, value: string) => { session[key] = value; },
            removeItem: (key: string) => { delete session[key]; },
        },
        document: {
            get cookie() { return Object.entries(jar).map(([key, value]) => `${key}=${value}`).join('; '); },
            set cookie(value: string) {
                const [pair] = value.split(';');
                const separator = pair.indexOf('=');
                if (/Max-Age=0/i.test(value)) delete jar[pair.slice(0, separator)];
                else jar[pair.slice(0, separator)] = pair.slice(separator + 1);
            },
        },
        window: { location: { protocol: 'https:', hostname: 'www.anhanga.tur.br' } },
    };
    for (const key of keys) Object.defineProperty(globalThis, key, { configurable: true, value: fixtures[key] });

    try {
        clearAnalyticsTrackingIdentifiers();
        assert.deepEqual(Object.keys(jar).sort(), ['_fbp', 'tracking_data']);
        assert.deepEqual(JSON.parse(decodeURIComponent(jar.tracking_data)), { ref: 'amigo', utm_source: 'google' });
        assert.deepEqual(JSON.parse(session.anhanga_tracking_data), { gclid: 'click' });
    } finally {
        for (const [key, descriptor] of originals) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else Reflect.deleteProperty(globalThis, key);
        }
    }
});
