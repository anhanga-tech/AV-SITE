/**
 * Gera `data/googleReviews.json` (fora do Git) para dev, build, typecheck e testes.
 * `--offline` só garante que o arquivo exista, sem acessar a rede.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  EMPTY_GOOGLE_REVIEWS,
  fetchPublishedReviews,
  removeBlockedReviews,
  resolveSyncMode,
} from '../lib/google-reviews-source';
import { googleReviewsDataSchema } from '../lib/schemas/google-reviews';
import type { GoogleReviewsData, ReviewsBlocklist } from '../types/reviews';

const rootDir = resolve(import.meta.dirname, '..');
const OUTPUT_PATH = resolve(rootDir, 'data/googleReviews.json');
const FIXTURE_PLACE_ID = 'fixture';
const BLOCKLIST_PATH = resolve(rootDir, 'data/reviewsBlocklist.json');

function save(data: GoogleReviewsData): void {
  // Aplicada também aqui para que uma exclusão valha no próximo build, sem esperar a coleta.
  const { blockedIds } = JSON.parse(readFileSync(BLOCKLIST_PATH, 'utf-8')) as ReviewsBlocklist;
  writeFileSync(OUTPUT_PATH, JSON.stringify(removeBlockedReviews(data, blockedIds), null, 2) + '\n');
}

function ensureFile(): void {
  if (!existsSync(OUTPUT_PATH)) save(EMPTY_GOOGLE_REVIEWS);
}

/** Um `playwright test` anterior pode ter deixado os depoimentos fictícios no arquivo. */
function discardFixture(): void {
  if (!existsSync(OUTPUT_PATH)) return;
  const current = JSON.parse(readFileSync(OUTPUT_PATH, 'utf-8')) as GoogleReviewsData;
  if (current.placeId === FIXTURE_PLACE_ID) save(EMPTY_GOOGLE_REVIEWS);
}

const mode = resolveSyncMode(process.env, process.argv.includes('--offline'));

if (mode === 'fixture') {
  const fixturePath = resolve(rootDir, process.env.GOOGLE_REVIEWS_FIXTURE!);
  save(googleReviewsDataSchema.parse(JSON.parse(readFileSync(fixturePath, 'utf-8'))));
  console.log('✓ Depoimentos do Google: usando fixture de teste');
} else if (mode === 'offline') {
  ensureFile();
} else {
  try {
    const data = await fetchPublishedReviews(process.env);
    save(data);
    console.log(`✓ Depoimentos do Google: ${data.reviews.length} lidos do R2`);
  } catch (error) {
    if (mode === 'required') throw error;
    ensureFile();
    discardFixture();
    console.warn(`⚠ ${error instanceof Error ? error.message : error} — mantendo a cópia local.`);
  }
}
