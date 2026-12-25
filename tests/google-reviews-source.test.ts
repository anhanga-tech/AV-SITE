import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  EMPTY_GOOGLE_REVIEWS,
  fetchPublishedReviews,
  removeBlockedReviews,
  resolveSyncMode,
  retainableReviews,
} from '../lib/google-reviews-source.ts';
import type { GoogleReviewsData } from '../types/reviews.ts';

const review = (id: string) => ({
  id,
  authorName: 'Pessoa Fictícia',
  rating: 5,
  text: 'Ótimo.',
  date: '2026-01-01',
  photoUrl: '',
});

const data: GoogleReviewsData = {
  placeId: 'p',
  averageRating: 5,
  totalReviews: 2,
  lastFetched: '2026-01-01T00:00:00.000Z',
  reviews: [review('a'), review('b')],
};

const production = { CF_PAGES: '1', CF_PAGES_BRANCH: 'main' };

describe('resolveSyncMode', () => {
  test('production builds require the reviews', () => {
    assert.equal(resolveSyncMode(production, false), 'required');
  });

  test('published builds ignore the test fixture', () => {
    const env = { GOOGLE_REVIEWS_FIXTURE: 'x.json' };
    assert.equal(resolveSyncMode({ ...production, ...env }, false), 'required');
    assert.equal(resolveSyncMode({ CF_PAGES: '1', CF_PAGES_BRANCH: 'feature', ...env }, false), 'best-effort');
    assert.equal(resolveSyncMode(env, false), 'fixture');
  });

  test('GitHub Actions and --offline never use the network', () => {
    assert.equal(resolveSyncMode({ GITHUB_ACTIONS: 'true' }, false), 'offline');
    assert.equal(resolveSyncMode({}, true), 'offline');
  });

  test('the Git-published mirror never gets the reviews', () => {
    assert.equal(resolveSyncMode({ GOOGLE_REVIEWS_SOURCE: 'none' }, false), 'none');
  });

  test('local builds try the network and tolerate failure', () => {
    assert.equal(resolveSyncMode({}, false), 'best-effort');
  });
});

describe('fetchPublishedReviews', () => {
  const respondWith = (...responses: Response[]) => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(url);
      return responses[Math.min(urls.length, responses.length) - 1].clone();
    }) as unknown as typeof fetch;
    return { fetchImpl, urls };
  };

  test('reads the R2 object through the configured CDN', async () => {
    const { fetchImpl, urls } = respondWith(Response.json(data));
    const result = await fetchPublishedReviews({ R2_CDN_BASE_URL: 'https://cdn.example.com/' }, { fetchImpl });
    assert.deepEqual(result, data);
    assert.match(urls[0], /^https:\/\/cdn\.example\.com\/reviews\/google-reviews\.json\?t=\d+$/);
  });

  test('retries a transient failure', async () => {
    const { fetchImpl, urls } = respondWith(new Response('', { status: 503 }), Response.json(data));
    await fetchPublishedReviews({}, { fetchImpl, retryDelayMs: 0 });
    assert.equal(urls.length, 2);
  });

  test('rejects a missing object and a malformed payload', async () => {
    const missing = respondWith(new Response('', { status: 404 }));
    await assert.rejects(fetchPublishedReviews({}, { ...missing, retryDelayMs: 0 }), /HTTP 404/);

    const unsafe = { ...data, reviews: [{ ...review('a'), photoUrl: 'javascript:alert(1)' }] };
    const malformed = respondWith(Response.json(unsafe));
    await assert.rejects(fetchPublishedReviews({}, { ...malformed, retryDelayMs: 0 }), /photoUrl/);
  });
});

test('removeBlockedReviews drops a blocked author from the build', () => {
  assert.deepEqual(removeBlockedReviews(data, ['a']).reviews.map((r) => r.id), ['b']);
});

test('retainableReviews keeps a real local copy but never the test fixture', () => {
  assert.equal(retainableReviews(data), data);
  assert.equal(retainableReviews({ ...data, placeId: 'fixture' }), EMPTY_GOOGLE_REVIEWS);
  assert.equal(retainableReviews(null), EMPTY_GOOGLE_REVIEWS);
});
