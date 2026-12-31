import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
    isStaleChunkMessage,
    sentryBeforeBreadcrumb,
    sentryBeforeSend,
    sentryBeforeSendLog,
} from '../lib/sentry-client';
import {
    resetErrorTrackerForTests,
    sanitizeForErrorTracking,
    scrubEventUrls,
    scrubQueryParams,
    scrubSensitiveUrl,
    scrubSpanUrls,
    SENTRY_DATA_COLLECTION,
    setErrorTrackerForTests,
} from '../lib/error-tracking';
import {
    BrowserClient,
    createTransport,
    setCurrentClient,
    startSpan,
} from '@sentry/react';
import { isKnownCrawlerUserAgent, STALE_CHUNK_EXHAUSTED_TAG_KEY, STALE_CHUNK_EXHAUSTED_TAG_VALUE } from '../lib/stale-chunk-recovery';
import type { ErrorEvent as SentryErrorEvent } from '@sentry/react';

type SentryLog = Parameters<typeof sentryBeforeSendLog>[0];

async function readProjectFile(path: string): Promise<string> {
    return await readFile(new URL(`../${path}`, import.meta.url), 'utf8');
}

test('package declares Sentry SDKs for React and Cloudflare Pages', async () => {
    const pkg = JSON.parse(await readProjectFile('package.json')) as {
        dependencies?: Record<string, string>;
    };

    assert.match(pkg.dependencies?.['@sentry/react'] ?? '', /^\^/);
    assert.match(pkg.dependencies?.['@sentry/cloudflare'] ?? '', /^\^/);
});

test('env example documents server and browser Sentry DSNs separately', async () => {
    const envExample = await readProjectFile('.env.example');

    assert.match(envExample, /^SENTRY_DSN=/m);
    assert.match(envExample, /^VITE_SENTRY_DSN=/m);
});

test('client initializes Sentry before React mounts and filters browser extension noise', async () => {
    const [entrySource, sentrySource] = await Promise.all([
        readProjectFile('index.tsx'),
        readProjectFile('lib/sentry-client.ts'),
    ]);

    assert.match(entrySource, /initClientErrorTracking\(\);[\s\S]*ReactDOM\.(?:hydrateRoot|createRoot)/);
    assert.match(sentrySource, /@sentry\/react/);
    assert.match(sentrySource, /setErrorTracker\(Sentry\.captureException\)/);
    assert.match(sentrySource, /import\.meta\.env\.VITE_SENTRY_DSN/);
    assert.match(sentrySource, /beforeSend/);
    assert.match(sentrySource, /extension:\/\//);
});

test('client drops stale-chunk noise unconditionally, relying on stale-chunk-recovery to report genuine incidents itself', async () => {
    const [entrySource, sentrySource, recoverySource] = await Promise.all([
        readProjectFile('index.tsx'),
        readProjectFile('lib/sentry-client.ts'),
        readProjectFile('lib/stale-chunk-recovery.ts'),
    ]);

    assert.match(entrySource, /vite:preloadError/);
    assert.match(entrySource, /handleStaleChunkPreloadError/);
    assert.match(recoverySource, /Unable to preload CSS for/);
    assert.match(sentrySource, /isStaleChunkMessage\(exceptions\)\) return null/);
    assert.match(sentrySource, /STALE_CHUNK_EXHAUSTED_TAG_KEY/);
    assert.match(sentrySource, /beforeSendLog: sentryBeforeSendLog/);
});

test('isStaleChunkMessage recognizes Chromium and Firefox stale-chunk wording, not unrelated errors', () => {
    const chromiumCases = [
        'Failed to fetch dynamically imported module: https://anhanga.tur.br/assets/Blog-a1b2c3.js',
        'Unable to preload CSS for /assets/App-d4e5f6.css',
        'Importing a module script failed',
    ];
    const firefoxCase = 'error loading dynamically imported module: https://anhanga.tur.br/assets/Blog-a1b2c3.js';
    const unrelatedCases = [
        'TypeError: Cannot read properties of undefined (reading \'map\')',
        'Network request failed',
    ];

    for (const value of [...chromiumCases, firefoxCase]) {
        assert.equal(isStaleChunkMessage([{ value }]), true, `expected match for: ${value}`);
    }

    for (const value of unrelatedCases) {
        assert.equal(isStaleChunkMessage([{ value }]), false, `expected no match for: ${value}`);
    }

    assert.equal(isStaleChunkMessage(undefined), false);
    assert.equal(isStaleChunkMessage([{}]), false);
});

test('sentryBeforeSend drops an ordinary (untagged) stale-chunk exception', () => {
    const event = {
        type: undefined,
        exception: { values: [{ value: STALE_ASSET_MESSAGE }] },
    } as SentryErrorEvent;

    assert.equal(sentryBeforeSend(event), null);
});

function exceptionEvent(type: string, value: string, frames?: Array<{ filename?: string; function?: string }>) {
    return {
        type: undefined,
        exception: { values: [{ type, value, ...(frames && { stacktrace: { frames } }) }] },
    } as unknown as Parameters<typeof sentryBeforeSend>[0];
}

test('sentryBeforeSend drops the blocked-localStorage error of the injected Zaraz loader only', () => {
    const message = "Failed to read the 'localStorage' property from 'Window': Access is denied for this document.";
    const page = 'https://www.anhanga.tur.br/blog/disney-ou-beto-carrero/';
    const bundle = 'https://www.anhanga.tur.br/assets/index-abc123.js';

    assert.equal(sentryBeforeSend(exceptionEvent('SecurityError', message, [{ filename: page }])), null);

    const kept = [
        exceptionEvent('SecurityError', message, [{ filename: bundle }]),
        exceptionEvent('SecurityError', message, [{ filename: page }, { filename: bundle }]),
        exceptionEvent('SecurityError', message),
        exceptionEvent('SecurityError', message, [{}]),
        exceptionEvent('SecurityError', 'Blocked a frame from accessing a cross-origin frame.', [{ filename: page }]),
        exceptionEvent('TypeError', message, [{ filename: page }]),
    ];
    for (const event of kept) assert.equal(sentryBeforeSend(event), event);
});

test('sentryBeforeSend drops AutoConsent errors by stack, not by message', () => {
    const autoConsent = exceptionEvent('Error', 'Not Implemented', [
        { function: 'async AutoConsent._start' },
        { function: 'eval' },
        { function: 'AutoConsentHeuristicCMP.optIn' },
    ]);
    assert.equal(sentryBeforeSend(autoConsent), null);

    const own = exceptionEvent('Error', 'Not Implemented', [
        { filename: 'https://www.anhanga.tur.br/assets/index-abc123.js', function: 'submitLead' },
    ]);
    assert.equal(sentryBeforeSend(own), own);
});

test('isKnownCrawlerUserAgent matches indexers and not real browsers or phone brands', () => {
    const crawlers = [
        'meta-webindexer/1.1',
        'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
        'Mozilla/5.0 (compatible; Googlebot/2.1; +https://www.google.com/bot.html)',
        'Mozilla/5.0 (compatible; bingbot/2.0; +https://www.bing.com/bingbot.htm)',
        'Mozilla/5.0 (compatible; Applebot/0.1; +http://www.apple.com/go/applebot)',
    ];
    const people = [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:158.0) Gecko/20100101 Firefox/158.0',
        'Mozilla/5.0 (Linux; Android 10; CUBOT KINGKONG) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
        '',
    ];

    for (const userAgent of crawlers) {
        assert.equal(isKnownCrawlerUserAgent(userAgent), true, userAgent);
    }
    for (const userAgent of people) {
        assert.equal(isKnownCrawlerUserAgent(userAgent), false, userAgent);
    }
    assert.equal(isKnownCrawlerUserAgent(undefined), false);
});

function exhaustedStaleChunkEvent(overrides: {
    headers?: Record<string, string>;
    tags?: Record<string, string>;
    browserName?: string;
} = {}): SentryErrorEvent {
    return {
        type: undefined,
        tags: {
            [STALE_CHUNK_EXHAUSTED_TAG_KEY]: STALE_CHUNK_EXHAUSTED_TAG_VALUE,
            ...overrides.tags,
        },
        request: overrides.headers ? { headers: overrides.headers } : undefined,
        contexts: overrides.browserName ? { browser: { name: overrides.browserName } } : undefined,
        exception: {
            values: [{ value: `Stale-chunk reload did not recover the app: ${STALE_ASSET_MESSAGE}` }],
        },
    } as SentryErrorEvent;
}

test('sentryBeforeSend lets a tagged exhausted-budget report through even though its message still matches the stale-chunk pattern', () => {
    // Mirrors exactly what reportUnrecoveredStaleChunk (lib/stale-chunk-recovery.ts)
    // produces: an Error whose message embeds the original stale-chunk wording
    // (for readability) plus the bypass tag. A prior version of this fix built
    // this report without the tag, and isStaleChunkMessage silently dropped it
    // right back out — this test exercises the real beforeSend pipeline
    // end-to-end rather than a stubbed error tracker, which can't catch that
    // class of self-filtering bug.
    const event = {
        type: undefined,
        tags: { [STALE_CHUNK_EXHAUSTED_TAG_KEY]: STALE_CHUNK_EXHAUSTED_TAG_VALUE },
        exception: {
            values: [{ value: `Stale-chunk reload did not recover the app: ${STALE_ASSET_MESSAGE}` }],
        },
    } as SentryErrorEvent;

    assert.equal(sentryBeforeSend(event), event);
});

test('sentryBeforeSend drops exhausted stale-chunk reports from known crawlers and keeps real browsers', () => {
    const crawlerCases = [
        exhaustedStaleChunkEvent({ headers: { 'User-Agent': 'meta-webindexer/1.1' } }),
        exhaustedStaleChunkEvent({ headers: { 'user-agent': 'facebookexternalhit/1.1' } }),
        exhaustedStaleChunkEvent({
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +https://www.google.com/bot.html)' },
        }),
        exhaustedStaleChunkEvent({
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; bingbot/2.0; +https://www.bing.com/bingbot.htm)' },
        }),
        exhaustedStaleChunkEvent({ tags: { browser: 'meta-webindexer 1.1', 'browser.name': 'meta-webindexer' } }),
        exhaustedStaleChunkEvent({ browserName: 'Googlebot' }),
    ];

    for (const event of crawlerCases) {
        assert.equal(sentryBeforeSend(event), null);
    }

    const browser = exhaustedStaleChunkEvent({
        headers: {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:158.0) Gecko/20100101 Firefox/158.0',
        },
        tags: { browser: 'Firefox 158.0', 'browser.name': 'Firefox' },
        browserName: 'Firefox',
    });
    assert.equal(sentryBeforeSend(browser), browser);

    const phoneBrand = exhaustedStaleChunkEvent({
        headers: {
            'User-Agent': 'Mozilla/5.0 (Linux; Android 10; CUBOT KINGKONG) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
        },
    });
    assert.equal(sentryBeforeSend(phoneBrand), phoneBrand);
});

test('sentryBeforeSendLog drops stale-chunk console noise from the separate Logs pipeline', () => {
    // React logs every error a boundary catches (ChunkErrorBoundary included)
    // to console.error by default, and consoleLoggingIntegration forwards
    // that through Sentry Logs — a separate pipeline from beforeSend's
    // exception events, so it needs its own filter.
    const staleLog = { message: STALE_ASSET_MESSAGE } as SentryLog;
    const unrelatedLog = { message: 'user clicked checkout' } as SentryLog;

    assert.equal(sentryBeforeSendLog(staleLog), null);
    assert.equal(sentryBeforeSendLog(unrelatedLog), unrelatedLog);
});

const STALE_ASSET_MESSAGE = 'Failed to fetch dynamically imported module: https://anhanga.tur.br/assets/Blog-a1b2c3.js';
const OTHER_DEPLOY_ASSET_MESSAGE = 'Failed to fetch dynamically imported module: https://anhanga.tur.br/assets/Blog-z9y8x7.js';
const BARE_MESSAGE_NO_URL = 'Importing a module script failed';

function stubWindow(initialBuildSrc = 'https://anhanga.tur.br/assets/index-BUILD1.js'): {
    reloadCalls: number;
    buildSrc: string;
} {
    const store = new Map<string, string>();
    const state = { reloadCalls: 0, buildSrc: initialBuildSrc };

    (globalThis as { window?: unknown }).window = {
        document: {
            querySelector: () => ({ src: state.buildSrc }),
        },
        sessionStorage: {
            getItem: (key: string) => store.get(key) ?? null,
            setItem: (key: string, value: string) => {
                store.set(key, value);
            },
        },
        location: {
            reload: () => {
                state.reloadCalls += 1;
            },
        },
    };

    return state;
}

function restoreWindow(): void {
    delete (globalThis as { window?: unknown }).window;
}

test('optional globe failures reach the local fallback without reloading the form', async () => {
    const { handleStaleChunkPreloadError, resetStaleChunkRecoveryForTests } = await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const state = stubWindow();
    try {
        handleStaleChunkPreloadError({
            payload: new Error('Failed to fetch dynamically imported module: https://example.org/assets/globe.gl-DAEvJgVk.js'),
        });
        assert.equal(state.reloadCalls, 0);
    } finally {
        restoreWindow();
    }
});

test('handleStaleChunkPreloadError reloads once for a failing asset, then reports (without reloading again) if it recurs', async () => {
    const { handleStaleChunkPreloadError, resetStaleChunkRecoveryForTests } = await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const state = stubWindow();
    const reported: Array<{ error: unknown; context: unknown }> = [];
    setErrorTrackerForTests((error, context) => { reported.push({ error, context }); });

    try {
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(state.reloadCalls, 1);
        assert.equal(reported.length, 0, 'must not report while still within the reload budget');

        // The first reload's navigation completes — a fresh page load, whose
        // module state resets even though the sessionStorage budget persists.
        resetStaleChunkRecoveryForTests();

        // Same build, same failing asset, failing again on the new page:
        // treated as a real incident. We report it ourselves rather than
        // relying on the underlying JS exception reaching Sentry on its own
        // (it may not — see lib/stale-chunk-recovery.ts).
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(state.reloadCalls, 1, 'must not reload again once the budget is spent');
        assert.equal(reported.length, 1, 'must report once the budget is spent');
        assert.match((reported[0].error as Error).message, /Blog-a1b2c3\.js/);

        // The report must carry the bypass tag — this is what lets it survive
        // sentryBeforeSend's message-pattern filter in production (see the
        // 'sentryBeforeSend lets a tagged exhausted-budget report through'
        // test below); a report without it would silently self-filter.
        const context = reported[0].context as { tags?: Record<string, string> };
        assert.equal(context.tags?.[STALE_CHUNK_EXHAUSTED_TAG_KEY], STALE_CHUNK_EXHAUSTED_TAG_VALUE);
    } finally {
        restoreWindow();
        resetErrorTrackerForTests();
    }
});

test('a real browser still reports once the stale-chunk reload budget is spent', async () => {
    const { handleStaleChunkPreloadError, resetStaleChunkRecoveryForTests } = await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const state = stubWindow();
    const reported: unknown[] = [];
    setErrorTrackerForTests((error) => { reported.push(error); });
    const previousNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:158.0) Gecko/20100101 Firefox/158.0' },
    });

    try {
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        resetStaleChunkRecoveryForTests();
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(state.reloadCalls, 1);
        assert.equal(reported.length, 1);
    } finally {
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: previousNavigator,
        });
        restoreWindow();
        resetErrorTrackerForTests();
    }
});

test('a known crawler exhausts the stale-chunk reload budget without reporting to Sentry', async () => {
    const { handleStaleChunkPreloadError, resetStaleChunkRecoveryForTests } = await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const state = stubWindow();
    const reported: unknown[] = [];
    setErrorTrackerForTests((error) => { reported.push(error); });
    const previousNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { userAgent: 'meta-webindexer/1.1' },
    });

    try {
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(state.reloadCalls, 1, 'crawlers still get the one reload that fetches the new build');
        assert.equal(reported.length, 0);

        resetStaleChunkRecoveryForTests();
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(state.reloadCalls, 1, 'must not reload again once the budget is spent');
        assert.equal(reported.length, 0, 'must not report crawler exhaustion to Sentry');
    } finally {
        Object.defineProperty(globalThis, 'navigator', {
            configurable: true,
            value: previousNavigator,
        });
        restoreWindow();
        resetErrorTrackerForTests();
    }
});

test('a different deploy\'s failing asset gets its own reload budget in the same tab session', async () => {
    const { handleStaleChunkPreloadError, resetStaleChunkRecoveryForTests } = await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const state = stubWindow();
    const reported: unknown[] = [];
    setErrorTrackerForTests((error) => { reported.push(error); });

    try {
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(state.reloadCalls, 1);

        // A long-lived tab spans a second deploy: a different content-hashed
        // asset now fails. It must still get its own reload rather than being
        // treated as exhausted by the earlier, unrelated failure. The first
        // reload's navigation would have actually completed by now (a fresh
        // page load), so simulate that module-state reset explicitly.
        resetStaleChunkRecoveryForTests();
        handleStaleChunkPreloadError({ payload: new Error(OTHER_DEPLOY_ASSET_MESSAGE) });

        assert.equal(state.reloadCalls, 2, 'a new deploy\'s distinct failure must still get a reload');
        assert.equal(reported.length, 0);
    } finally {
        restoreWindow();
        resetErrorTrackerForTests();
    }
});

test('a different build gets its own reload budget even for a message with no embedded URL', async () => {
    const { handleStaleChunkPreloadError, resetStaleChunkRecoveryForTests } = await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const state = stubWindow('https://anhanga.tur.br/assets/index-BUILD1.js');
    const reported: unknown[] = [];
    setErrorTrackerForTests((error) => { reported.push(error); });

    try {
        handleStaleChunkPreloadError({ payload: new Error(BARE_MESSAGE_NO_URL) });
        assert.equal(state.reloadCalls, 1);

        // The reload lands on a NEW deploy (different content-hashed entry
        // script), which then also hits the exact same URL-less message.
        // Keying purely by message text would collide here; the build
        // fingerprint must disambiguate it. Simulate the fresh page load's
        // module-state reset that a real reload's navigation would produce.
        resetStaleChunkRecoveryForTests();
        state.buildSrc = 'https://anhanga.tur.br/assets/index-BUILD2.js';
        handleStaleChunkPreloadError({ payload: new Error(BARE_MESSAGE_NO_URL) });

        assert.equal(state.reloadCalls, 2, 'a new build must still get its own reload despite the identical message');
        assert.equal(reported.length, 0);
    } finally {
        restoreWindow();
        resetErrorTrackerForTests();
    }
});

test('stale-chunk recovery reports (without reloading) when sessionStorage is unavailable', async () => {
    const { handleStaleChunkPreloadError, resetStaleChunkRecoveryForTests } = await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const reported: unknown[] = [];
    setErrorTrackerForTests((error) => { reported.push(error); });

    (globalThis as { window?: unknown }).window = {
        document: { querySelector: () => ({ src: 'https://anhanga.tur.br/assets/index-BUILD1.js' }) },
        sessionStorage: {
            getItem: () => { throw new Error('SecurityError: storage disabled'); },
        },
        location: { reload: () => { throw new Error('must not be called'); } },
    };

    try {
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(reported.length, 1, 'must report immediately when the budget cannot be tracked at all');
    } finally {
        restoreWindow();
        resetErrorTrackerForTests();
    }
});

test('ChunkErrorBoundary shares its reload budget and message patterns with the preload-error listener', async () => {
    const boundarySource = await readProjectFile('components/ChunkErrorBoundary.tsx');

    assert.match(boundarySource, /from ['"]\.\.\/lib\/stale-chunk-recovery['"]/);
    assert.match(boundarySource, /attemptStaleChunkBoundaryReload/);
    assert.match(boundarySource, /isStaleChunkErrorMessage\(error\?\.message\)/);
    // The boundary must not keep its own independent reload-tracking flag —
    // that's exactly the uncoordinated-double-reload bug this consolidation fixes.
    assert.doesNotMatch(boundarySource, /sessionStorage/);
});

test('the vite:preloadError listener and ChunkErrorBoundary cannot each reload independently for one failure, and no false incident is reported', async () => {
    const { handleStaleChunkPreloadError, attemptStaleChunkBoundaryReload, resetStaleChunkRecoveryForTests } =
        await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const state = stubWindow();
    const reported: unknown[] = [];
    setErrorTrackerForTests((error) => { reported.push(error); });

    try {
        // The vite:preloadError listener reloads first and consumes the budget
        // for this specific failing asset...
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(state.reloadCalls, 1);

        // ...so if the SAME failure also reaches ChunkErrorBoundary afterward
        // (e.g. via the render-time throw that the listener deliberately lets
        // propagate) *before the reload's navigation actually completes* —
        // location.reload() doesn't halt the current script — the boundary
        // must see that asset's budget already spent and must NOT reload
        // again. Crucially, it also must NOT report a false "did not
        // recover" incident: recovery is still genuinely underway, just not
        // finished navigating yet.
        const boundaryReloaded = attemptStaleChunkBoundaryReload(new Error(STALE_ASSET_MESSAGE));

        assert.equal(boundaryReloaded, false);
        assert.equal(state.reloadCalls, 1, 'a single failure must not trigger two reloads');
        assert.equal(reported.length, 0, 'must not report a false incident while the in-flight reload has not finished navigating yet');
    } finally {
        restoreWindow();
        resetErrorTrackerForTests();
    }
});

test('a failure that survives a completed reload (a fresh page load) is still reported as a genuine incident', async () => {
    const { handleStaleChunkPreloadError, attemptStaleChunkBoundaryReload, resetStaleChunkRecoveryForTests } =
        await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const state = stubWindow();
    const reported: unknown[] = [];
    setErrorTrackerForTests((error) => { reported.push(error); });

    try {
        // First page load: the listener reloads once for this failing asset.
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(state.reloadCalls, 1);

        // The reload's navigation completes — a genuinely fresh page load,
        // distinct from the in-flight case above. sessionStorage (and so the
        // budget) persists across it; module state does not.
        resetStaleChunkRecoveryForTests();

        // The same asset fails again on the new page: the deploy is
        // genuinely broken, not just stale. This must be reported, not
        // silently swallowed as though a reload were still pending.
        const boundaryReloaded = attemptStaleChunkBoundaryReload(new Error(STALE_ASSET_MESSAGE));

        assert.equal(boundaryReloaded, false);
        assert.equal(state.reloadCalls, 1, 'must not reload a second time for the same asset');
        assert.equal(reported.length, 1, 'a failure persisting across a completed reload must be reported');
    } finally {
        restoreWindow();
        resetErrorTrackerForTests();
    }
});

test('an already-exhausted failure reaching both the listener and ChunkErrorBoundary is reported once, not twice', async () => {
    const { handleStaleChunkPreloadError, attemptStaleChunkBoundaryReload, resetStaleChunkRecoveryForTests } =
        await import('../lib/stale-chunk-recovery');
    resetStaleChunkRecoveryForTests();
    const state = stubWindow();
    const reported: unknown[] = [];
    setErrorTrackerForTests((error) => { reported.push(error); });

    try {
        // First page load spends the budget for this asset...
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(state.reloadCalls, 1);

        // ...that reload's navigation completes (a fresh page load; the
        // sessionStorage budget persists, module state doesn't), and the
        // SAME asset fails again — a genuine, already-exhausted incident.
        resetStaleChunkRecoveryForTests();
        handleStaleChunkPreloadError({ payload: new Error(STALE_ASSET_MESSAGE) });
        assert.equal(reported.length, 1, 'the listener must report the already-exhausted failure');

        // Without preventDefault(), Vite's re-thrown rejection also reaches
        // ChunkErrorBoundary (via React re-rendering the failed lazy
        // component) for this exact same occurrence, still within the same
        // page load as the listener's report above.
        const boundaryReloaded = attemptStaleChunkBoundaryReload(new Error(STALE_ASSET_MESSAGE));

        assert.equal(boundaryReloaded, false);
        assert.equal(state.reloadCalls, 1, 'must not reload again for an already-exhausted asset');
        assert.equal(reported.length, 1, 'the boundary must not report the same already-handled occurrence a second time');
    } finally {
        restoreWindow();
        resetErrorTrackerForTests();
    }
});

test('Cloudflare Pages middleware initializes Sentry from request environment', async () => {
    const middlewareSource = await readProjectFile('functions/_middleware.ts');

    assert.match(middlewareSource, /@sentry\/cloudflare/);
    assert.match(middlewareSource, /sentryPagesPlugin/);
    assert.match(middlewareSource, /setErrorTracker\(Sentry\.captureException\)/);
    assert.match(middlewareSource, /context\.env\.SENTRY_DSN/);
});

test('shared error tracking module stays runtime-agnostic for browser bundles', async () => {
    const [errorTrackingSource, loggerSource] = await Promise.all([
        readProjectFile('lib/error-tracking.ts'),
        readProjectFile('lib/logger.ts'),
    ]);

    assert.doesNotMatch(errorTrackingSource, /process\.env/);
    assert.match(loggerSource, /from ['"]\.\/error-tracking['"]/);
});

// --- Credential leakage through telemetry URLs (CWE-532) -------------------
// The signed NPS invite link (`/nps?token=…`, lib/nps-invite.ts) is a bearer
// credential: it authorizes writing a score/comment onto a customer's Odoo
// `res.partner`. Sentry attaches the raw URL to errors AND to every sampled
// transaction, so it must never reach the wire unredacted.

test('scrubSensitiveUrl redacts credentials, names and campaign values', () => {
    const scrubbed = scrubSensitiveUrl(
        'https://www.anhanga.tur.br/nps?firstname=Ana&token=abc.def&utm_source=email&gclid=xyz',
    );

    assert.doesNotMatch(scrubbed, /abc\.def/);
    assert.match(scrubbed, /token=\[redacted\]/);
    assert.ok(scrubbed.endsWith('?firstname=[redacted]&token=[redacted]&utm_source=[redacted]&gclid=[redacted]'));
});

test('tracking keys are scrubbed even when repeated, encoded or mixed case', () => {
    for (const key of ['%67clid', 'fbclid', 'msclkid', 'ttclid', 'wbraid', 'GBRAID', 'UTM_custom', 'hsa_cam', 'utm%5Fterm', 'fbc', 'fbp']) {
        assert.equal(scrubSensitiveUrl(`/?${key}=a&${key}=b&page=2`), `/?${key}=[redacted]&${key}=[redacted]&page=2`);
    }
});

test('structured logs hide free text, client IP and campaign fields but preserve diagnostic keys', () => {
    const fields = ['destination', 'bantSummary', 'notes', 'firstName', 'clientIP', 'clientIp', 'utms', 'utmSource', 'campaignName', 'gclid'];
    const nested = Object.fromEntries(fields.map(key => [key, 'private']));
    const safe = sanitizeForErrorTracking({ nested, skip: 1, zip: 2, hasBantSummary: true });
    assert.deepEqual(safe, {
        nested: Object.fromEntries(fields.map(key => [key, '[redacted]'])),
        skip: 1, zip: 2, hasBantSummary: true,
    });
});

test('scrubSensitiveUrl leaves clean URLs untouched and never throws on malformed input', () => {
    const clean = 'https://www.anhanga.tur.br/blog/vistos?page=2#faq';
    assert.equal(scrubSensitiveUrl(clean), clean);
    assert.equal(scrubSensitiveUrl('/nps'), '/nps');
    // A malformed percent-escape must not blow up the beforeSend hook.
    assert.equal(scrubSensitiveUrl('/nps?token=%E0%A4%A'), '/nps?token=[redacted]');
    // The fragment must be preserved verbatim after the scrubbed query.
    assert.equal(scrubSensitiveUrl('/nps?token=abc#thanks'), '/nps?token=[redacted]#thanks');
});

test('scrubEventUrls redacts the request URL on errors and transactions', () => {
    const event = {
        request: { url: 'https://www.anhanga.tur.br/nps?token=secret-invite' },
        contexts: { trace: { data: { 'url.full': 'https://www.anhanga.tur.br/nps?token=secret-invite' } } },
    };

    const scrubbed = scrubEventUrls(event);

    assert.equal(scrubbed.request.url, 'https://www.anhanga.tur.br/nps?token=[redacted]');
    assert.equal(
        scrubbed.contexts.trace.data['url.full'],
        'https://www.anhanga.tur.br/nps?token=[redacted]',
    );
});

test('sentryBeforeSend scrubs the request URL of events it keeps', () => {
    const event = {
        request: { url: 'https://www.anhanga.tur.br/nps?token=secret-invite' },
        exception: { values: [{ value: 'Boom' }] },
    } as unknown as SentryErrorEvent;

    const kept = sentryBeforeSend(event);

    assert.ok(kept, 'a genuine error must still be reported');
    assert.equal(kept.request?.url, 'https://www.anhanga.tur.br/nps?token=[redacted]');
});

test('sentryBeforeBreadcrumb scrubs navigation and fetch breadcrumb URLs', () => {
    const navigation = sentryBeforeBreadcrumb({
        category: 'navigation',
        data: { from: '/nps?token=one', to: '/nps?token=two' },
    });

    assert.equal(navigation.data?.from, '/nps?token=[redacted]');
    assert.equal(navigation.data?.to, '/nps?token=[redacted]');

    const untouched = { category: 'ui.click', data: { url: '/blog' } };
    assert.equal(sentryBeforeBreadcrumb(untouched), untouched, 'clean breadcrumbs must not be re-allocated');
});

test('both Sentry entry points scrub URLs on errors, transactions and breadcrumbs', async () => {
    const [clientSource, middlewareSource] = await Promise.all([
        readProjectFile('lib/sentry-client.ts'),
        readProjectFile('functions/_middleware.ts'),
    ]);

    // Both SDKs sample 10% of traffic into spans, which carry the request URL
    // even with no error — beforeSend alone is not enough. SDK v11 streams spans
    // and never invokes `beforeSendTransaction`, so the span hook is the one
    // that matters (the behavioral test below proves it runs).
    assert.match(clientSource, /beforeSendSpan:\s*scrubSpanUrls/);
    assert.match(clientSource, /beforeBreadcrumb:\s*sentryBeforeBreadcrumb/);
    assert.match(middlewareSource, /beforeSend:\s*scrubEventUrls/);
    assert.match(middlewareSource, /beforeSendSpan:\s*scrubSpanUrls/);
    // A no-op hook must not sit there looking like protection.
    assert.doesNotMatch(clientSource, /beforeSendTransaction\s*:/);
    assert.doesNotMatch(middlewareSource, /beforeSendTransaction\s*:/);
    // v11 removed `enableLogs`; a stale one type-checks on the middleware
    // (callback return) and would hide a real migration gap.
    assert.doesNotMatch(clientSource, /enableLogs\s*:/);
    assert.doesNotMatch(middlewareSource, /enableLogs\s*:/);
    // Without an explicit dataCollection, v11 collects request bodies/cookies.
    assert.match(clientSource, /dataCollection:\s*SENTRY_DATA_COLLECTION/);
    assert.match(middlewareSource, /dataCollection:\s*SENTRY_DATA_COLLECTION/);
    // The middleware needs all three too: the Workers runtime auto-instruments
    // outbound fetch breadcrumbs. Asserting this only on the client is what let
    // the missing hook slip through review the first time.
    assert.match(middlewareSource, /beforeBreadcrumb:\s*scrubBreadcrumbUrls/);

    // The Pages middleware must reach the scrubber without pulling @sentry/react
    // into the Worker bundle.
    assert.doesNotMatch(middlewareSource, /from ['"]\.\.\/lib\/sentry-client['"]/);
});

// --- Gaps found in review of the first cut of this fix ---------------------

test('scrubEventUrls redacts request.query_string, which the Cloudflare SDK fills separately from request.url', () => {
    // @sentry/cloudflare builds event.request via winterCGRequestToRequestData,
    // which sets `query_string` from the same URL but as its own field. Scrubbing
    // only `url` left the token fully intact on the server path.
    const event = scrubEventUrls({
        request: {
            url: 'https://www.anhanga.tur.br/nps?token=secret-invite',
            query_string: 'firstname=Ana&token=secret-invite',
        },
    });

    assert.equal(event.request.url, 'https://www.anhanga.tur.br/nps?token=[redacted]');
    assert.equal(event.request.query_string, 'firstname=[redacted]&token=[redacted]');
});

test('scrubQueryParams handles all three shapes Sentry may use for query_string', () => {
    assert.equal(scrubQueryParams('a=1&token=x'), 'a=1&token=[redacted]');
    assert.deepEqual(scrubQueryParams({ utm_source: 'email', token: 'x' }), {
        utm_source: '[redacted]',
        token: '[redacted]',
    });
    assert.deepEqual(scrubQueryParams([['gclid', 'g'], ['token', 'x']]), [
        ['gclid', '[redacted]'],
        ['token', '[redacted]'],
    ]);
});

test('scrubEventUrls redacts child span attributes, not just the root trace context', () => {
    // A sampled transaction carries instrumented outbound fetches as child spans.
    // The GA4 Measurement Protocol requires api_secret in the query string
    // (lib/conversions/google.ts), so that secret rides in a span URL by design.
    const event = scrubEventUrls({
        spans: [
            { data: { 'url.full': 'https://www.google-analytics.com/mp/collect?measurement_id=G-X&api_secret=live-secret' } },
            { data: { 'http.method': 'POST' } },
        ],
    });

    assert.equal(
        event.spans[0].data['url.full'],
        'https://www.google-analytics.com/mp/collect?measurement_id=G-X&api_secret=[redacted]',
    );
    assert.equal(event.spans[1].data['http.method'], 'POST', 'non-URL span attributes must be left alone');
});

test('scrubSensitiveUrl redacts the OAuth authorization code and state', () => {
    // api/auth/callback.ts receives ?code=&state= on every login. The code is
    // exchangeable for a repo,user-scoped GitHub token until it is spent, and
    // neither name is matched by the payload-key pattern.
    const scrubbed = scrubSensitiveUrl('https://www.anhanga.tur.br/api/auth/callback?code=live-code&state=csrf');

    assert.equal(scrubbed, 'https://www.anhanga.tur.br/api/auth/callback?code=[redacted]&state=[redacted]');
});

test('code and state stay readable in structured log payloads', () => {
    // The URL-only list must NOT leak into sanitizeForErrorTracking: nearly every
    // JSON response in this repo carries a `code` field, and redacting it there
    // would erase the error taxonomy.
    const sanitized = sanitizeForErrorTracking({ code: 'VALIDATION_ERROR', state: 'form', token: 'abc' }) as Record<string, unknown>;

    assert.equal(sanitized.code, 'VALIDATION_ERROR');
    assert.equal(sanitized.state, 'form');
    assert.equal(sanitized.token, '[redacted]');
});

test('scrubSensitiveUrl matches percent-encoded parameter names', () => {
    // URLSearchParams.get('token') decodes %74oken, so the page still reads the
    // credential — matching only the raw spelling would let it through.
    assert.equal(scrubSensitiveUrl('/nps?%74oken=secret'), '/nps?%74oken=[redacted]');
    // A malformed escape must fall back to the raw spelling instead of throwing.
    assert.equal(scrubSensitiveUrl('/nps?%E0%A4%A=1&token=x'), '/nps?%E0%A4%A=1&token=[redacted]');
});

test('scrubEventUrls redacts the Referer header, which carries the full same-origin URL', () => {
    // Referrer-Policy: strict-origin-when-cross-origin (public/_headers) strips
    // the path only CROSS-origin. NpsPage posts to the same-origin
    // /api/submit-nps from /nps?token=…, so that request's Referer carries the
    // live invite credential — and requestdata.js includes headers by default,
    // stripping only cookie/IP headers.
    const event = scrubEventUrls({
        request: {
            url: 'https://www.anhanga.tur.br/api/submit-nps',
            headers: {
                referer: 'https://www.anhanga.tur.br/nps?token=secret-invite',
                'user-agent': 'Mozilla/5.0',
            },
        },
    });

    assert.equal(event.request.headers.referer, 'https://www.anhanga.tur.br/nps?token=[redacted]');
    assert.equal(event.request.headers['user-agent'], 'Mozilla/5.0', 'non-URL headers must be left alone');
});

test('scrubUrlBag redacts headers namespaced as span attributes', () => {
    // httpHeadersToSpanAttributes emits `http.request.header.<name>`.
    const event = scrubEventUrls({
        spans: [{ data: { 'http.request.header.referer': 'https://www.anhanga.tur.br/nps?token=secret' } }],
    });

    assert.equal(
        event.spans[0].data['http.request.header.referer'],
        'https://www.anhanga.tur.br/nps?token=[redacted]',
    );
});

// --- SDK v11 span streaming ------------------------------------------------
// v11 defaults to `traceLifecycle: 'stream'`: spans are sent one by one and
// `beforeSendTransaction` is never invoked. The v10 scrubber stayed wired to
// that dead hook through the @sentry/cloudflare bump, and the source-regex test
// above kept passing. These tests exercise the hook that actually runs.

test('scrubSpanUrls redacts span name, URL attributes, query attributes and the segment name', () => {
    const span = scrubSpanUrls({
        name: 'GET /nps?token=secret-invite',
        attributes: {
            'url.full': 'https://www.anhanga.tur.br/nps?token=secret-invite&utm_source=email',
            'url.query': '?code=oauth-code&state=csrf&gclid=g',
            'http.query': 'token=secret-invite',
            'http.request.header.referer': 'https://www.anhanga.tur.br/nps?token=secret-invite',
            'sentry.segment.name': 'GET /nps?token=secret-invite',
            'http.request.method': 'GET',
        },
    });

    assert.equal(span.name, 'GET /nps?token=[redacted]');
    assert.equal(span.attributes['url.full'], 'https://www.anhanga.tur.br/nps?token=[redacted]&utm_source=[redacted]');
    assert.equal(span.attributes['url.query'], '?code=[redacted]&state=[redacted]&gclid=[redacted]');
    assert.equal(span.attributes['http.query'], 'token=[redacted]');
    assert.equal(span.attributes['http.request.header.referer'], 'https://www.anhanga.tur.br/nps?token=[redacted]');
    assert.equal(span.attributes['sentry.segment.name'], 'GET /nps?token=[redacted]');
    assert.equal(span.attributes['http.request.method'], 'GET', 'non-URL attributes must be left alone');
});

// The proposal id is a path credential (issue #1898): `/proposta/<id>` opens the
// customer's proposal, so it must never reach Sentry in any spelling.
const PROPOSAL_ID = 'Ab12Cd34Ef56Gh78';

test('scrubSensitiveUrl redacts the proposal id in the path, redacting attribution and keeping the fragment', () => {
    assert.equal(
        scrubSensitiveUrl(`https://www.anhanga.tur.br/proposta/${PROPOSAL_ID}?utm_source=whatsapp#total`),
        'https://www.anhanga.tur.br/proposta/[redacted]?utm_source=[redacted]#total',
    );
    assert.equal(scrubSensitiveUrl(`/proposta/${PROPOSAL_ID}/`), '/proposta/[redacted]/');
    assert.equal(scrubSensitiveUrl(`GET /PROPOSTA/${PROPOSAL_ID}`), 'GET /PROPOSTA/[redacted]');
    assert.equal(scrubSensitiveUrl(`/proposta%2F${PROPOSAL_ID}`), '/proposta%2F[redacted]');
    assert.equal(scrubSensitiveUrl(`/%70roposta/${PROPOSAL_ID}`), '/%70roposta/[redacted]');
    assert.equal(scrubSensitiveUrl(`/proposta//${PROPOSAL_ID}`), '/proposta//[redacted]');
    assert.equal(scrubSensitiveUrl(`/proposta/%2F${PROPOSAL_ID}`), '/proposta/%2F[redacted]');
    assert.equal(scrubSensitiveUrl(`%2F%50ROPOST%61%2f${PROPOSAL_ID}`), '%2F%50ROPOST%61%2f[redacted]');
    // A path credential and a query credential in the same URL are both redacted.
    assert.equal(
        scrubSensitiveUrl(`/proposta/${PROPOSAL_ID}?token=abc`),
        '/proposta/[redacted]?token=[redacted]',
    );
    // Scrubbing is idempotent: hooks may run more than once on the same value.
    assert.equal(scrubSensitiveUrl('/proposta/[redacted]'), '/proposta/[redacted]');
});

test('scrubSensitiveUrl leaves look-alike paths untouched', () => {
    for (const clean of ['/proposta', '/proposta/', '/propostas/2026', '/blog/minha-proposta/roteiro']) {
        assert.equal(scrubSensitiveUrl(clean), clean);
    }
});

test('scrubEventUrls redacts the proposal id from an error event, including its transaction name', () => {
    const url = `https://www.anhanga.tur.br/proposta/${PROPOSAL_ID}`;
    const scrubbed = scrubEventUrls({
        transaction: `GET /proposta/${PROPOSAL_ID}`,
        request: { url, headers: { Referer: url } },
        contexts: { trace: { data: { 'url.full': url, 'url.path': `/proposta/${PROPOSAL_ID}`, 'http.target': `/proposta/${PROPOSAL_ID}` } } },
    });

    assert.ok(!JSON.stringify(scrubbed).includes(PROPOSAL_ID), JSON.stringify(scrubbed));
    assert.equal(scrubbed.transaction, 'GET /proposta/[redacted]');
});

test('the real v11 SDK never sends the proposal id from a Cloudflare request span', async () => {
    const envelopes: string[] = [];
    const client = new BrowserClient({
        dsn: 'https://public@o0.ingest.sentry.io/0',
        tracesSampleRate: 1,
        integrations: [],
        stackParser: () => [],
        dataCollection: SENTRY_DATA_COLLECTION,
        beforeSend: scrubEventUrls,
        beforeSendSpan: scrubSpanUrls,
        transport: (options) => createTransport(options, async (request) => {
            envelopes.push(typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body));
            return { statusCode: 200 };
        }),
    });
    setCurrentClient(client);
    client.init();

    // Name and attributes exactly as `@sentry/core`'s
    // getHttpSpanDetailsFromUrlObject builds them for the Pages request span
    // (captured from SDK 11.7.0; `@sentry/core` isn't a direct dependency).
    const url = `https://www.anhanga.tur.br/proposta/${PROPOSAL_ID}?utm_source=whatsapp`;
    startSpan({
        name: `GET /proposta/${PROPOSAL_ID}`,
        attributes: {
            'sentry.origin': 'auto.http.cloudflare',
            'http.request.method': 'GET',
            'url.full': url,
            'url.query': 'utm_source=whatsapp',
            'url.path': `/proposta/${PROPOSAL_ID}`,
            'url.scheme': 'https:',
            'server.address': 'www.anhanga.tur.br',
            'sentry.segment.name.source': 'url',
        },
    }, () => {
        client.captureException(new Error('proposal render failed'));
    });
    await client.flush(2000);

    const wire = envelopes.join('\n');
    assert.match(wire, /"type":"span"/, 'the span must actually have been sent');
    assert.match(wire, /"type":"event"/, 'the error must actually have been sent');
    assert.ok(!wire.includes(PROPOSAL_ID), 'the proposal id leaked to the Sentry transport');
    assert.ok(wire.includes('/proposta/[redacted]'), 'the redacted path should still be readable');
    assert.ok(!wire.includes('utm_source=whatsapp'));
});

test('scrubSpanUrls returns the same object for a clean span (beforeSendSpan cannot drop spans)', () => {
    const clean = { name: 'GET /blog', attributes: { 'url.full': 'https://www.anhanga.tur.br/blog?page=2' } };
    assert.equal(scrubSpanUrls(clean), clean);
});

test('the real v11 SDK runs beforeSendSpan and no credential reaches the transport', async () => {
    const envelopes: string[] = [];
    let hookCalls = 0;
    const client = new BrowserClient({
        dsn: 'https://public@o0.ingest.sentry.io/0',
        tracesSampleRate: 1,
        integrations: [],
        stackParser: () => [],
        dataCollection: SENTRY_DATA_COLLECTION,
        beforeSendSpan: (span) => {
            hookCalls += 1;
            return scrubSpanUrls(span);
        },
        transport: (options) => createTransport(options, async (request) => {
            envelopes.push(typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body));
            return { statusCode: 200 };
        }),
    });
    setCurrentClient(client);
    client.init();

    // `sentry.segment.name.source: 'url'` mirrors what the SDK's HTTP/pageload
    // instrumentation sets; it keeps the span name out of the envelope's DSC
    // `transaction` header, which beforeSendSpan cannot reach.
    startSpan({
        name: 'GET /nps?token=live-invite',
        attributes: {
            'sentry.segment.name.source': 'url',
            'url.full': 'https://www.anhanga.tur.br/nps?token=live-invite&utm_source=email&via=partner&promo_code=VERAO',
            'url.query': '?code=oauth-code&state=csrf',
        },
    }, () => {
        startSpan({
            name: 'POST www.google-analytics.com',
            attributes: { 'url.full': 'https://www.google-analytics.com/mp/collect?api_secret=ga4-secret' },
        }, () => undefined);
    });
    await client.flush(2000);

    const wire = envelopes.join('\n');
    assert.ok(hookCalls >= 2, `beforeSendSpan must run for every span under v11 (ran ${hookCalls}x)`);
    assert.match(wire, /"type":"span"/, 'the spans must actually have been sent');
    for (const secret of ['live-invite', 'oauth-code', 'csrf', 'ga4-secret']) {
        assert.ok(!wire.includes(secret), `"${secret}" leaked to the Sentry transport`);
    }
    assert.ok(!wire.includes('utm_source=email'));
    for (const kept of ['via=partner', 'promo_code=VERAO']) {
        assert.ok(wire.includes(kept), `attribution param "${kept}" was redacted`);
    }
});

test('SENTRY_DATA_COLLECTION pins the v10 defaults instead of the permissive v11 ones', () => {
    // v11 collects cookies, all HTTP bodies and user info when dataCollection is
    // unset; on the Pages middleware that includes lead-form PII.
    assert.equal(SENTRY_DATA_COLLECTION.userInfo, false);
    assert.equal(SENTRY_DATA_COLLECTION.cookies, false);
    assert.deepEqual(SENTRY_DATA_COLLECTION.httpBodies, []);
    assert.equal(SENTRY_DATA_COLLECTION.databaseQueryData, false);
    assert.deepEqual(SENTRY_DATA_COLLECTION.genAI, { inputs: false, outputs: false });
    assert.ok(SENTRY_DATA_COLLECTION.httpHeaders.request.deny.includes('referer'));
    // No custom query denylist: the SDK matches `deny` terms by substring, so
    // `code` would also mask `promo_code` and header fragments would mask
    // `via=`. OAuth code/state are handled exactly by scrubSpanUrls instead.
    assert.equal(SENTRY_DATA_COLLECTION.urlQueryParams, true);
});
