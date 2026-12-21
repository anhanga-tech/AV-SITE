import test from 'node:test';
import assert from 'node:assert/strict';
import { setConsent } from '../lib/consent.ts';

test('revogar marketing apaga IDs de anúncios e mantém o cookie analítico documentado', () => {
    const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const originalSessionStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
    const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

    const localValues: Record<string, string> = { anhanga_cookie_consent: 'marketing' };
    const sessionValues: Record<string, string> = {
        anhanga_tracking_data: JSON.stringify({ utm_source: 'google', gclid: 'click-id', cid: '123.456' }),
    };
    const cookies: Record<string, string> = {
        tracking_data: encodeURIComponent(JSON.stringify({ utm_source: 'google', fbclid: 'legacy-click-id' })),
        _fbp: 'fb.1.123.456',
        _fbc: 'fb.1.123.click-id',
        anhanga_ga_cid: '123.456',
    };
    const events: string[] = [];
    const location = {
        protocol: 'https:',
        hostname: 'www.anhanga.tur.br',
        href: 'https://www.anhanga.tur.br/?utm_source=google&gclid=click-id#/rota?fbclid=hash-click',
    };
    const windowFixture = {
        location,
        history: {
            state: null,
            replaceState(_state: unknown, _title: string, relativeUrl: string) {
                location.href = `https://www.anhanga.tur.br${relativeUrl}`;
            },
        },
        __anhangaPendingMarketingParams: { gclid: 'click-id' },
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
        assert.equal(storedTracking.utm_source, 'google');
        assert.equal(storedTracking.cid, '123.456');
        assert.equal(cookies.tracking_data, undefined);
        assert.equal(cookies._fbp, undefined);
        assert.equal(cookies._fbc, undefined);
        assert.equal(cookies.anhanga_ga_cid, '123.456');
        assert.equal(localValues.anhanga_cookie_consent, 'essential');
        assert.equal(windowFixture.__anhangaPendingMarketingParams, undefined);

        const cleanedUrl = new URL(location.href);
        assert.equal(cleanedUrl.searchParams.get('utm_source'), 'google');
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
