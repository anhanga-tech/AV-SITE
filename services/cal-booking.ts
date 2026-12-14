import { z } from 'zod';

// BOOKING_PAID carries the payment metadata, not the booking's: Cal.com builds
// that payload in handlePaymentSuccess with `metadata: paymentMetadata`. The
// attribution sent by the embed (metadata[cid], metadata[ads_receipt]...) only
// lives on the booking, so the webhook reads it back from the API v2.
const CAL_API = 'https://api.cal.com/v2/bookings/';
const CAL_API_VERSION = '2024-08-13';
const TIMEOUT_MS = 5_000;

const bookingResponse = z.object({
  data: z.object({
    uid: z.string(),
    eventTypeId: z.number().int().nullish(),
    status: z.string(),
    metadata: z.record(z.string(), z.unknown()).nullish(),
  }),
});

export type CalBookingLookup =
  | { kind: 'ok'; metadata: Record<string, unknown> }
  | { kind: 'ignored' }
  | { kind: 'retry'; status: number | 'timeout' | 'network' | 'shape' | 'pending' };

export async function fetchPaidCalBooking(uid: string, eventTypeId: string, apiKey: string): Promise<CalBookingLookup> {
  let response: Response;
  try {
    response = await fetch(CAL_API + encodeURIComponent(uid), {
      headers: { Authorization: `Bearer ${apiKey}`, 'cal-api-version': CAL_API_VERSION },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    return { kind: 'retry', status: error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network' };
  }
  if (!response.ok) return { kind: 'retry', status: response.status };
  const parsed = bookingResponse.safeParse(await response.json().catch(() => null));
  if (!parsed.success || parsed.data.data.uid !== uid) return { kind: 'retry', status: 'shape' };
  const booking = parsed.data.data;
  if (String(booking.eventTypeId) !== eventTypeId) return { kind: 'ignored' };
  const status = booking.status.toLowerCase();
  // The payment flips the booking to accepted before BOOKING_PAID goes out.
  if (status === 'pending' || status === 'unconfirmed') return { kind: 'retry', status: 'pending' };
  if (status !== 'accepted') return { kind: 'ignored' };
  return { kind: 'ok', metadata: booking.metadata ?? {} };
}
