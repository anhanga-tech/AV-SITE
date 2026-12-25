import { googleReviewsDataSchema } from './schemas/google-reviews';
import type { GoogleReviewsData } from '../types/reviews';

/**
 * Os depoimentos contêm nome e texto de terceiros, e o repositório é público: por isso eles
 * vivem no R2 e nunca no Git (#1664). `data/googleReviews.json` é só a cópia do build.
 */
export const GOOGLE_REVIEWS_OBJECT_KEY = 'reviews/google-reviews.json';

const DEFAULT_CDN_BASE_URL = 'https://media.anhanga.tur.br';
const FETCH_ATTEMPTS = 3;
const FETCH_TIMEOUT_MS = 10_000;

/** Sem depoimentos o site mostra os manuais (`getDisplayReviews`) e omite nota e contagem. */
export const EMPTY_GOOGLE_REVIEWS: GoogleReviewsData = {
  placeId: '',
  averageRating: 0,
  totalReviews: 0,
  lastFetched: '',
  reviews: [],
};

export type ReviewsSyncMode = 'none' | 'fixture' | 'offline' | 'required' | 'best-effort';

type Env = Record<string, string | undefined>;

export function resolveSyncMode(env: Env, offlineFlag: boolean): ReviewsSyncMode {
  // O mirror (`pnpm deploy`) commita o build na branch gh-pages: sem depoimentos do Google.
  if (env.GOOGLE_REVIEWS_SOURCE === 'none') return 'none';
  const isPagesBuild = env.CF_PAGES === '1';
  // Um fixture tem depoimentos fictícios: nunca pode chegar a um build publicado.
  if (env.GOOGLE_REVIEWS_FIXTURE && !isPagesBuild) return 'fixture';
  if (offlineFlag) return 'offline';
  // Produção falha em vez de publicar sem os depoimentos: o deploy anterior continua no ar.
  if (isPagesBuild && env.CF_PAGES_BRANCH === 'main') return 'required';
  // Testes do CI não dependem de rede nem do conteúdo atual do R2.
  if (env.GITHUB_ACTIONS === 'true') return 'offline';
  return 'best-effort';
}

export function removeBlockedReviews(data: GoogleReviewsData, blockedIds: string[]): GoogleReviewsData {
  const blocked = new Set(blockedIds);
  return { ...data, reviews: data.reviews.filter((review) => !blocked.has(review.id)) };
}

const FIXTURE_PLACE_ID = 'fixture';

/** O que manter quando o R2 falha: nunca os depoimentos fictícios deixados pelo Playwright. */
export function retainableReviews(current: GoogleReviewsData | null): GoogleReviewsData {
  return current && current.placeId !== FIXTURE_PLACE_ID ? current : EMPTY_GOOGLE_REVIEWS;
}

export async function fetchPublishedReviews(
  env: Env,
  { fetchImpl = fetch, retryDelayMs = 2_000 }: { fetchImpl?: typeof fetch; retryDelayMs?: number } = {},
): Promise<GoogleReviewsData> {
  const base = (env.R2_CDN_BASE_URL || DEFAULT_CDN_BASE_URL).replace(/\/+$/, '');
  let lastError: unknown;

  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt++) {
    try {
      // A query evita uma cópia antiga no cache do CDN, que traria de volta um depoimento removido.
      const response = await fetchImpl(`${base}/${GOOGLE_REVIEWS_OBJECT_KEY}?t=${Date.now()}`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return googleReviewsDataSchema.parse(await response.json());
    } catch (error) {
      lastError = error;
      if (attempt < FETCH_ATTEMPTS) await new Promise((done) => setTimeout(done, retryDelayMs));
    }
  }

  const detail = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Não foi possível ler ${GOOGLE_REVIEWS_OBJECT_KEY} do R2: ${detail.slice(0, 300)}`);
}
