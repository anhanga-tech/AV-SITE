/**
 * Token formats of the NPS invitation link (issues #1137 and #1814). Pure
 * crypto: nothing here touches storage. `lib/nps-invite-store.ts` issues and
 * resolves invites; use that from handlers.
 *
 * - `v2.<id>.<hmac>` — the only format issued. `id` is 256 random bits; the
 *   HMAC (`NPS_INVITE_SECRET`) covers `v2.<id>` so junk is rejected before any
 *   storage lookup. The token says nothing about the customer: who it belongs
 *   to, its expiry and its revocation live server-side.
 * - `base64url(JSON) + "." + base64url(HMAC)` — legacy (v1). Signed but
 *   readable: the payload carries the e-mail and first name. Only verified, so
 *   links e-mailed before #1814 work until they expire. Nothing issues it any
 *   more; remove the v1 path once `legacy_token_used` stops showing up in the
 *   logs and 30 days have passed since the deploy (docs/ops/nps-invite.md).
 *
 * The two can't be confused: v1 has two segments, v2 has three, and a v1
 * payload never contains a dot, so no signature is valid for both.
 */
import { timingSafeEqual } from './security';

/** Default invite validity: 30 days, a post-trip survey window. */
export const NPS_INVITE_DEFAULT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface LegacyNpsInvitePayload {
    email: string;
    firstname: string;
    /** Expiry, epoch milliseconds. */
    exp: number;
    /** Unique id for single-use replay tracking. */
    jti: string;
}

export type LegacyNpsInviteValidation =
    | { valid: true; payload: LegacyNpsInvitePayload }
    | { valid: false; reason: 'malformed' | 'signature_mismatch' | 'expired' };

export function getNpsInviteSecret(): string | null {
    const secret = process.env.NPS_INVITE_SECRET?.trim();
    return secret ? secret : null;
}

function base64UrlEncode(bytes: Uint8Array): string {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(value: string): Uint8Array {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

export async function signNpsInvite(secret: string, message: string): Promise<string> {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
    return base64UrlEncode(new Uint8Array(signature));
}

const OPAQUE_VERSION = 'v2';
const OPAQUE_ID_BYTES = 32;
const OPAQUE_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** A fresh opaque token and the id it carries. The id is a credential: never log or store it raw. */
export async function createOpaqueNpsToken(secret: string): Promise<{ token: string; id: string }> {
    const id = base64UrlEncode(crypto.getRandomValues(new Uint8Array(OPAQUE_ID_BYTES)));
    const signed = `${OPAQUE_VERSION}.${id}`;
    return { token: `${signed}.${await signNpsInvite(secret, signed)}`, id };
}

export function isOpaqueNpsToken(token: string): boolean {
    return token.startsWith(`${OPAQUE_VERSION}.`);
}

/** Returns the id of a genuine v2 token, or `null` for anything malformed or forged. */
export async function readOpaqueNpsToken(token: string, secret: string): Promise<string | null> {
    const [version, id, signature, ...rest] = token.split('.');
    if (version !== OPAQUE_VERSION || !id || !signature || rest.length > 0) return null;
    if (!OPAQUE_ID_PATTERN.test(id)) return null;
    const expected = await signNpsInvite(secret, `${version}.${id}`);
    return timingSafeEqual(expected, signature) ? id : null;
}

function isLegacyNpsInvitePayload(value: unknown): value is LegacyNpsInvitePayload {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Record<string, unknown>;
    return (
        typeof candidate.email === 'string' &&
        typeof candidate.firstname === 'string' &&
        // Number.isFinite (not just typeof === 'number') rejects NaN — otherwise
        // a token with a corrupted/invalid exp would compare `Date.now() > NaN`,
        // which is always false, and never expire.
        typeof candidate.exp === 'number' &&
        Number.isFinite(candidate.exp) &&
        typeof candidate.jti === 'string'
    );
}

/** Verifies a legacy (v1) token: signature and expiry, not single use — see `lib/nps-invite-replay.ts`. */
export async function verifyLegacyNpsInviteToken(token: string, secret: string): Promise<LegacyNpsInviteValidation> {
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
        return { valid: false, reason: 'malformed' };
    }
    const [payloadB64, signature] = parts;

    let payload: unknown;
    try {
        payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64)));
    } catch {
        return { valid: false, reason: 'malformed' };
    }
    if (!isLegacyNpsInvitePayload(payload)) {
        return { valid: false, reason: 'malformed' };
    }

    const expectedSignature = await signNpsInvite(secret, payloadB64);
    if (!timingSafeEqual(expectedSignature, signature)) {
        return { valid: false, reason: 'signature_mismatch' };
    }
    if (Date.now() > payload.exp) {
        return { valid: false, reason: 'expired' };
    }

    return { valid: true, payload };
}
