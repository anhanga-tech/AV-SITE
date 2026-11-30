/**
 * Consultable record of submits the bot heuristics dropped (lib/bot-detection).
 *
 * The handler answers a dropped submit with the same 200 envelope as a real
 * one, on purpose: a bot cannot tell the difference. That also hid the drop
 * from people. A test or a real visitor who gets "sent" but whose lead never
 * reaches Odoo now leaves a trace, keyed by the requestId the browser saw.
 *
 * Stored in Redis as `bot-rejected:<requestId>` for 7 days. No personal data:
 * only the form, the reason, the elapsed time and when it happened. Read it in
 * the Upstash console (docs/ops/troubleshooting.md).
 */
import { logger } from './logger';
import type { RedisClientLike } from './redis-client';

export const BOT_REJECTION_KEY_PREFIX = 'bot-rejected:';
export const BOT_REJECTION_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface BotRejectionEntry {
    requestId: string;
    form: string;
    reason: 'honeypot' | 'timing';
    elapsedMs: number | null;
    at: string;
}

export function botRejectionKey(requestId: string): string {
    return `${BOT_REJECTION_KEY_PREFIX}${requestId}`;
}

/** Best effort: never throws, never blocks the response on a Redis failure. */
export async function recordBotRejection(
    redis: RedisClientLike | null,
    entry: BotRejectionEntry,
): Promise<void> {
    if (!redis) return;
    try {
        await redis.set(botRejectionKey(entry.requestId), JSON.stringify(entry), { ex: BOT_REJECTION_TTL_SECONDS });
    } catch (error) {
        logger.warn('BOT_REJECTION_LOG', {
            stage: 'write_failed',
            errorName: error instanceof Error ? error.name : typeof error,
        });
    }
}
