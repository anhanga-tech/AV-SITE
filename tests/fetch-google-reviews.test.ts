import test, { afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  filterReviews,
  applyBlocklist,
  mergeAnnotations,
  sanitizeReviewText,
  eraseBlockedReviews,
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

  const review = (id: string) => ({ id, authorName: 'Pessoa Fictícia', rating: 5, text: 'Ótimo.', date: '2026-01-01', photoUrl: '' });

  function mockBucket(published: unknown) {
    const calls: string[] = [];
    let stored: unknown = published;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${url.replace(`${objectsUrl}/`, '')}`);
      if (init?.method === 'PUT') stored = JSON.parse(String(init.body));
      if (init?.method === 'GET') return stored ? Response.json(stored) : new Response('', { status: 404 });
      return new Response('', { status: init?.method === 'DELETE' ? 404 : 200 });
    }) as unknown as typeof fetch;
    return { calls, stored: () => stored as { reviews: { id: string }[] } };
  }

  test('eraseBlockedReviews removes the blocked review and photo and keeps the others', async () => {
    const bucket = mockBucket({ ...output, reviews: [review('abc'), review('def')] });
    await eraseBlockedReviews(loadConfig(env), ['abc']);
    assert.deepEqual(bucket.stored().reviews.map((r) => r.id), ['def']);
    assert.deepEqual(bucket.calls, [
      'GET reviews/google-reviews.json',
      'PUT reviews/google-reviews.json',
      'DELETE reviews/abc.jpg',
    ]);
  });

  test('eraseBlockedReviews works before the first collection and does nothing without blocked ids', async () => {
    const bucket = mockBucket(null);
    await eraseBlockedReviews(loadConfig(env), []);
    assert.deepEqual(bucket.calls, []);
    await eraseBlockedReviews(loadConfig(env), ['abc']);
    assert.deepEqual(bucket.calls, ['GET reviews/google-reviews.json', 'DELETE reviews/abc.jpg']);
  });

  test('eraseBlockedReviews never deletes outside the reviews photos', async () => {
    const bucket = mockBucket(null);
    await assert.rejects(eraseBlockedReviews(loadConfig(env), ['../images/logo']), /Invalid review ID/);
    assert.ok(bucket.calls.every((call) => !call.startsWith('DELETE')));
  });
});
