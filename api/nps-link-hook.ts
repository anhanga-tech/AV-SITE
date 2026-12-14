/**
 * POST /api/nps-link-hook — inbound Odoo webhook that issues a customer's NPS
 * link (lib/nps-link.ts). Never called by the browser.
 *
 * Odoo's "Send Webhook Notification" action can't set headers or sign the
 * body: it POSTs `{"_model", "_id", "_action", ...}` as JSON to a fixed URL
 * with a 1-second timeout and ignores the answer. So:
 * - auth is a shared secret in the URL query, `?secret=<NPS_LINK_WEBHOOK_SECRET>`,
 *   compared in constant time. It lives only in the Odoo server action and in
 *   Cloudflare. `secret` is a redacted key in Sentry and in our logs
 *   (lib/error-tracking.ts, lib/logger.ts);
 * - the body is not trusted beyond `_id`: the lead is re-read from Odoo, and
 *   the link is written back to the lead, never returned. A leaked secret
 *   can at most make the site issue a link, once, to an eligible customer's
 *   own record;
 * - the answer (202) comes before the Odoo round trips, which run in
 *   `waitUntil`, so Odoo's 1-second timeout never cuts the work short.
 *
 * Throttled before the secret check, like create-offer-link. Never log the
 * secret, the lead id or the body.
 */
import { handleLeadHook } from '../lib/odoo-lead-hook';
import { issueNpsLinkForLead, npsLinkOriginFor, type NpsLinkDeps } from '../lib/nps-link';

export interface NpsLinkHookDeps extends NpsLinkDeps {
    /** `null` means the endpoint is not configured. */
    webhookSecret?: string | null;
    /** The Pages context's `waitUntil`; without one the work is awaited inline. */
    waitUntil?: (promise: Promise<unknown>) => void;
    issue?: typeof issueNpsLinkForLead;
}

export function getNpsLinkWebhookSecret(): string | null {
    const secret = process.env.NPS_LINK_WEBHOOK_SECRET?.trim();
    return secret ? secret : null;
}

export async function handleNpsLinkHook(request: Request, deps: NpsLinkHookDeps = {}): Promise<Response> {
    return handleLeadHook(request, {
        scope: 'NPS_LINK_HOOK',
        prefix: 'ratelimit:nps-link-hook',
        secret: deps.webhookSecret === undefined ? getNpsLinkWebhookSecret() : deps.webhookSecret,
        waitUntil: deps.waitUntil,
        run: id => (deps.issue ?? issueNpsLinkForLead)(id, { origin: npsLinkOriginFor(request.url), ...deps }),
    });
}

export default function handler(request: Request): Promise<Response> {
    return handleNpsLinkHook(request);
}
