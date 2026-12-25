import { z } from 'zod';

import type { GoogleReviewsData } from '../../types/reviews';

const httpsUrlOrEmpty = z
  .string()
  .refine((value) => value === '' || value.startsWith('https://'), 'photoUrl must be https or empty');

const googleReviewSchema = z.object({
  id: z.string().min(1),
  authorName: z.string(),
  rating: z.number().min(1).max(5),
  text: z.string(),
  date: z.string(),
  photoUrl: httpsUrlOrEmpty,
  destination: z.string().optional(),
});

/** Contrato do objeto `reviews/google-reviews.json` no R2 e da cópia local em `data/`. */
export const googleReviewsDataSchema: z.ZodType<GoogleReviewsData> = z.object({
  placeId: z.string(),
  averageRating: z.number().min(0).max(5),
  totalReviews: z.number().int().min(0),
  lastFetched: z.string(),
  reviews: z.array(googleReviewSchema),
});
