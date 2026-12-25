import test, { afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  filterReviews,
  applyBlocklist,
  mergeAnnotations,
  sanitizeReviewText,
  deleteBlockedPhotos,
  loadConfig,
  publishReviews,
} from '../scripts/fetch-google-reviews.ts';

describe('fetch-google-reviews logic', () => {
  const rawReviews = [
    { id: '1', authorName: 'A', rating: 5, text: 'Great', date: '2026-01-01', photoUrl: '' },
    { id: '2', authorName: 'B', rating: 3, text: 'OK', date: '2026-01-02', photoUrl: '' },
    { id: '3', authorName: 'C', rating: 4, text: 'Good', date: '2026-01-03', photoUrl: '' },
    { id: '4', authorName: 'D', rating: 2, text: 'Bad', date: '2026-01-04', photoUrl: '' },
  ];

  test('filterReviews keeps only rating >= 4', () => {
    const result = filterReviews(rawReviews);
    assert.equal(result.length, 2);
    assert.ok(result.every((r) => r.rating >= 4));
  });

  test('applyBlocklist removes blocked IDs', () => {
    const filtered = filterReviews(rawReviews);
    const result = applyBlocklist(filtered, ['1']);
    assert.equal(result.length, 1);
    assert.equal(result[0].id, '3');
  });

  test('applyBlocklist with empty blocklist returns all', () => {
    const filtered = filterReviews(rawReviews);
    const result = applyBlocklist(filtered, []);
    assert.equal(result.length, 2);
  });

  test('mergeAnnotations adds destination from annotations', () => {
    const reviews = [{ id: '1', authorName: 'A', rating: 5, text: 'Great', date: '2026-01-01', photoUrl: '' }];
    const annotations = { '1': { destination: 'Paris' } };
    const result = mergeAnnotations(reviews, annotations);
    assert.equal(result[0].destination, 'Paris');
  });

  test('mergeAnnotations preserves reviews without annotations', () => {
    const reviews = [{ id: '2', authorName: 'B', rating: 5, text: 'Nice', date: '2026-01-01', photoUrl: '' }];
    const annotations = { '1': { destination: 'Paris' } };
    const result = mergeAnnotations(reviews, annotations);
    assert.equal(result[0].destination, undefined);
  });

  test('sanitizeReviewText encodes angle brackets and trims', () => {
    const result = sanitizeReviewText('  Hello <script>alert(1)</script>  ');
    assert.ok(!result.includes('<script>'));
    assert.ok(result.includes('&lt;script&gt;'));
    assert.ok(!result.startsWith(' '));
  });

  test('sanitizeReviewText handles empty input', () => {
    assert.equal(sanitizeReviewText(''), '');
  });
});

describe('R2 publishing', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const env = {
    OUTSCRAPER_API_KEY: 'k',
    GOOGLE_PLACE_ID: 'p',
    R2_BUCKET_NAME: 'bucket',
    R2_CDN_BASE_URL: 'https://cdn.example.com',
    CLOUDFLARE_ACCOUNT_ID: 'acc',
    CLOUDFLARE_API_TOKEN: 't',
  };
  const objectsUrl = 'https://api.cloudflare.com/client/v4/accounts/acc/r2/buckets/bucket/objects';

  function mockFetch(status: number) {
    const calls: { method?: string; url: string; body?: unknown }[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ method: init?.method, url, body: init?.body });
      return new Response('', { status });
    }) as unknown as typeof fetch;
    return calls;
  }

  const output = { placeId: 'p', averageRating: 5, totalReviews: 0, lastFetched: '', reviews: [] };

  test('loadConfig requires the R2 settings, the only place reviews are stored', () => {
    assert.throws(() => loadConfig({ ...env, R2_BUCKET_NAME: '' }), /Missing R2_BUCKET_NAME/);
  });

  test('publishReviews writes the JSON object to R2', async () => {
    const calls = mockFetch(200);
    await publishReviews(loadConfig(env), output);
    assert.equal(calls[0].method, 'PUT');
    assert.equal(calls[0].url, `${objectsUrl}/reviews/google-reviews.json`);
    assert.deepEqual(JSON.parse(String(calls[0].body)), output);
  });

  test('publishReviews fails when R2 refuses the upload', async () => {
    mockFetch(403);
    await assert.rejects(publishReviews(loadConfig(env), output), /R2 upload failed \(403\)/);
  });

  test('deleteBlockedPhotos deletes only blocked photos and accepts one already gone', async () => {
    const calls = mockFetch(404);
    await deleteBlockedPhotos(loadConfig(env), ['abc']);
    assert.deepEqual(calls.map((c) => [c.method, c.url]), [['DELETE', `${objectsUrl}/reviews/abc.jpg`]]);
  });

  test('deleteBlockedPhotos rejects an unsafe id before calling R2', async () => {
    const calls = mockFetch(200);
    await assert.rejects(deleteBlockedPhotos(loadConfig(env), ['../images/logo']), /Invalid review ID/);
    assert.equal(calls.length, 0);
  });
});
