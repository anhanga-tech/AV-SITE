import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanString } from '../lib/lead-logic';
import { GOOGLE_REVIEWS_OBJECT_KEY, removeBlockedReviews } from '../lib/google-reviews-source';
import { googleReviewsDataSchema } from '../lib/schemas/google-reviews';
import type { GoogleReview, GoogleReviewsData, ReviewAnnotations, ReviewsBlocklist } from '../types/reviews';

for (const file of ['.env.local', '.env']) {
  const path = resolve(process.cwd(), file);
  if (existsSync(path) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(path);
  }
}

const MIN_RATING = 4;

interface RawReview {
  id: string;
  authorName: string;
  rating: number;
  text: string;
  date: string;
  photoUrl: string;
  destination?: string;
}

export function filterReviews(reviews: RawReview[]): RawReview[] {
  return reviews.filter((r) => r.rating >= MIN_RATING);
}

export function applyBlocklist(reviews: RawReview[], blockedIds: string[]): RawReview[] {
  if (blockedIds.length === 0) return reviews;
  const blocked = new Set(blockedIds);
  return reviews.filter((r) => !blocked.has(r.id));
}

export function mergeAnnotations(
  reviews: RawReview[],
  annotations: ReviewAnnotations
): RawReview[] {
  return reviews.map((r) => {
    const ann = annotations[r.id];
    if (!ann) return r;
    return { ...r, destination: ann.destination ?? r.destination };
  });
}

export function sanitizeReviewText(text: string): string {
  return cleanString(text);
}

function parseOutscraperReview(raw: Record<string, unknown>): RawReview {
  return {
    id: String(raw['review_id'] ?? raw['google_id'] ?? ''),
    authorName: sanitizeReviewText(String(raw['author_title'] ?? '')),
    rating: Number(raw['review_rating'] ?? 0),
    text: sanitizeReviewText(String(raw['review_text'] ?? '')),
    date: parseOutscraperDate(raw['review_datetime_utc']),
    photoUrl: String(raw['author_image'] ?? ''),
  };
}

function parseOutscraperDate(value: unknown): string {
  if (!value) return new Date().toISOString().split('T')[0];
  const d = new Date(String(value));
  return isNaN(d.getTime()) ? new Date().toISOString().split('T')[0] : d.toISOString().split('T')[0];
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

function assertSafeReviewId(reviewId: string): void {
  if (!SAFE_ID_RE.test(reviewId)) {
    throw new Error('Invalid review ID');
  }
}

function photoKey(reviewId: string): string {
  assertSafeReviewId(reviewId);
  return `reviews/${reviewId}.jpg`;
}

async function requestR2Object(config: EnvConfig, key: string, init: RequestInit): Promise<Response> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${config.cloudflareAccountId}/r2/buckets/${config.r2BucketName}/objects/${key}`;
  return fetch(url, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${config.cloudflareApiToken}` },
  });
}

async function putR2Object(config: EnvConfig, key: string, contentType: string, body: BodyInit): Promise<void> {
  const res = await requestR2Object(config, key, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body,
  });
  if (!res.ok) {
    throw new Error(`R2 upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
}

async function uploadPhotoToR2(config: EnvConfig, reviewId: string, sourceUrl: string): Promise<string> {
  const key = photoKey(reviewId);
  const response = await fetch(sourceUrl);
  if (!response.ok) return '';

  await putR2Object(config, key, 'image/jpeg', Buffer.from(await response.arrayBuffer()));
  return `${config.r2CdnBaseUrl}/${key}`;
}

/** Publica os depoimentos no R2, a única cópia persistente: eles não entram no Git (#1664). */
export async function publishReviews(config: EnvConfig, data: GoogleReviewsData): Promise<void> {
  const body = JSON.stringify(googleReviewsDataSchema.parse(data), null, 2) + '\n';
  await putR2Object(config, GOOGLE_REVIEWS_OBJECT_KEY, 'application/json', body);
}

async function readPublishedReviews(config: EnvConfig): Promise<GoogleReviewsData | null> {
  const res = await requestR2Object(config, GOOGLE_REVIEWS_OBJECT_KEY, { method: 'GET' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 read failed (${res.status})`);
  return googleReviewsDataSchema.parse(await res.json());
}

/**
 * Exclui do R2 os autores bloqueados sem depender da coleta: uma falha ou resposta vazia da
 * Outscraper não pode adiar um pedido de exclusão.
 */
export async function eraseBlockedReviews(config: EnvConfig, blockedIds: string[]): Promise<void> {
  if (blockedIds.length === 0) return;

  const published = await readPublishedReviews(config);
  if (published) {
    const remaining = removeBlockedReviews(published, blockedIds);
    if (remaining.reviews.length < published.reviews.length) await publishReviews(config, remaining);
  }
  await deleteBlockedPhotos(config, blockedIds);
}

/** Apaga do R2 a foto de cada autor que pediu exclusão. Repetir a chamada é inofensivo. */
async function deleteBlockedPhotos(config: EnvConfig, blockedIds: string[]): Promise<void> {
  for (const id of blockedIds) {
    const res = await requestR2Object(config, photoKey(id), { method: 'DELETE' });
    if (!res.ok && res.status !== 404) {
      throw new Error(`R2 delete failed (${res.status}) for review ${id}`);
    }
  }
}

export interface EnvConfig {
  outscraperApiKey: string;
  googlePlaceId: string;
  r2BucketName: string;
  r2CdnBaseUrl: string;
  cloudflareAccountId: string;
  cloudflareApiToken: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): EnvConfig {
  const required = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`Missing ${name}`);
    return value;
  };

  return {
    outscraperApiKey: required('OUTSCRAPER_API_KEY'),
    googlePlaceId: required('GOOGLE_PLACE_ID'),
    r2BucketName: required('R2_BUCKET_NAME'),
    r2CdnBaseUrl: required('R2_CDN_BASE_URL').replace(/\/+$/, ''),
    cloudflareAccountId: required('CLOUDFLARE_ACCOUNT_ID'),
    cloudflareApiToken: required('CLOUDFLARE_API_TOKEN'),
  };
}

const POLL_INTERVAL_MS = 5000;
const MAX_POLL_ATTEMPTS = 60;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function pollForResults(
  resultsUrl: string,
  apiKey: string
): Promise<Record<string, unknown>> {
  for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt++) {
    console.log(`Polling for results (attempt ${attempt}/${MAX_POLL_ATTEMPTS})...`);
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));

    try {
      const res = await fetch(resultsUrl, {
        headers: { 'X-API-KEY': apiKey },
      });

      if (!res.ok) {
        console.warn(`Poll attempt ${attempt} failed: ${res.status} ${res.statusText}`);
        continue;
      }

      const rawJson: unknown = await res.json();
      if (!isRecord(rawJson)) {
        console.warn(`Poll attempt ${attempt} returned invalid JSON`);
        continue;
      }

      if (rawJson['status'] === 'Success' || Array.isArray(rawJson['data'])) {
        return rawJson;
      }

      if (rawJson['status'] !== 'Pending') {
        throw new Error(`Outscraper job failed with status: ${rawJson['status']}`);
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Outscraper job failed')) {
        throw err;
      }
      console.warn(`Transient error during poll attempt ${attempt}:`, err);
    }
  }

  throw new Error(`Outscraper job timed out after ${MAX_POLL_ATTEMPTS * POLL_INTERVAL_MS / 1000}s`);
}

async function fetchFromOutscraper(apiKey: string, placeId: string): Promise<{
  reviews: Record<string, unknown>[];
  averageRating: number;
  totalReviews: number;
}> {
  const url = new URL('https://api.app.outscraper.com/maps/reviews-v3');
  url.searchParams.set('query', placeId);
  url.searchParams.set('reviewsLimit', '100');
  url.searchParams.set('sort', 'newest');
  url.searchParams.set('language', 'pt');

  const response = await fetch(url.toString(), {
    headers: { 'X-API-KEY': apiKey },
  });

  if (!response.ok) {
    throw new Error(`Outscraper API error: ${response.status} ${response.statusText}`);
  }

  const rawJson: unknown = await response.json();
  if (!isRecord(rawJson)) {
    throw new Error('Invalid JSON response from Outscraper');
  }
  let json = rawJson;

  const resultsLocation = json['results_location'];
  if (json['status'] === 'Pending' && typeof resultsLocation === 'string') {
    console.log('Job queued, waiting for results...');
    json = await pollForResults(resultsLocation, apiKey);
  }

  let place: Record<string, unknown> | undefined;

  if (Array.isArray(json['data'])) {
    const first = (json['data'] as unknown[])[0];
    if (isRecord(first)) {
      place = first;
    } else if (Array.isArray(first) && isRecord(first[0])) {
      place = first[0];
    }
  }

  if (!place) {
    throw new Error('No place data in Outscraper response');
  }

  const reviewsRaw = Array.isArray(place['reviews_data']) ? place['reviews_data'] as Record<string, unknown>[] : [];
  const averageRating = Number(place['rating'] ?? 0);
  const totalReviews = Number(place['reviews'] ?? 0);

  return { reviews: reviewsRaw, averageRating, totalReviews };
}

async function main() {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');

  const config = loadConfig();
  const blocklistPath = resolve(import.meta.dirname, '../data/reviewsBlocklist.json');
  const blocklist: ReviewsBlocklist = JSON.parse(readFileSync(blocklistPath, 'utf-8'));
  await eraseBlockedReviews(config, blocklist.blockedIds);

  console.log('Fetching reviews from Outscraper...');

  const { reviews: rawReviews, averageRating, totalReviews } = await fetchFromOutscraper(
    config.outscraperApiKey,
    config.googlePlaceId
  );

  // Sem PR no caminho, uma resposta vazia da Outscraper apagaria o mural sem ninguém ver.
  if (rawReviews.length === 0) {
    throw new Error('Outscraper returned no reviews; keeping the published copy');
  }

  const parsed = rawReviews.map(parseOutscraperReview);
  const filtered = filterReviews(parsed);

  const afterBlocklist = applyBlocklist(filtered, blocklist.blockedIds);

  const annotationsPath = resolve(import.meta.dirname, '../data/reviewAnnotations.json');
  const annotations: ReviewAnnotations = JSON.parse(readFileSync(annotationsPath, 'utf-8'));
  const withAnnotations = mergeAnnotations(afterBlocklist, annotations);

  let photosUploaded = 0;
  const finalReviews: GoogleReview[] = [];

  for (const review of withAnnotations) {
    let photoUrl = '';
    if (review.photoUrl) {
      try {
        photoUrl = await uploadPhotoToR2(config, review.id, review.photoUrl);
        if (photoUrl) photosUploaded++;
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        // Sem o id: o log do Actions é público e o id identifica o autor no Google.
        console.warn(`Failed to upload a review photo: ${detail}`);
      }
    }
    finalReviews.push({
      id: review.id,
      authorName: review.authorName,
      rating: review.rating,
      text: review.text,
      date: review.date,
      photoUrl,
      destination: review.destination,
    });
  }

  const output: GoogleReviewsData = {
    placeId: config.googlePlaceId,
    averageRating,
    totalReviews,
    lastFetched: new Date().toISOString(),
    reviews: finalReviews,
  };

  await publishReviews(config, output);

  console.log(JSON.stringify({
    found: rawReviews.length,
    filtered: filtered.length,
    blocked: filtered.length - afterBlocklist.length,
    photosUploaded,
    output: GOOGLE_REVIEWS_OBJECT_KEY,
  }, null, 2));
}

const isDirectRun = !!process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  main().catch((err) => {
    console.error('Fatal:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
