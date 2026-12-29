/**
 * Verifies the token Cloudflare Access adds to each request it lets through
 * (`Cf-Access-Jwt-Assertion`). Access only guards the hostnames it is set up
 * for, so the check also closes `*.pages.dev`, where the same function answers
 * without Access in front.
 *
 * https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
 */
import { z } from 'zod';

const CERTS_TIMEOUT_MS = 4_000;
// Tolerates a small clock difference with Cloudflare on `nbf`.
const CLOCK_SKEW_SECONDS = 60;
const RS256 = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

const headerSchema = z.object({ alg: z.literal('RS256'), kid: z.string().min(1) });
const claimsSchema = z.object({
    iss: z.string(),
    aud: z.union([z.string(), z.array(z.string())]),
    exp: z.number(),
    nbf: z.number().optional(),
});
const certsSchema = z.object({
    keys: z.array(z.object({ kid: z.string(), kty: z.literal('RSA'), n: z.string(), e: z.string() })),
});

export interface AccessConfig {
    /** `https://<team>.cloudflareaccess.com`, without a trailing slash. */
    teamDomain: string;
    /** The Access application's AUD tag. */
    audience: string;
}

export type AccessCheck = 'allowed' | 'denied' | 'unavailable';

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJson(part: string): unknown {
    return JSON.parse(new TextDecoder().decode(decodeBase64Url(part)));
}

export async function checkAccessToken(request: Request, config: AccessConfig, now = Date.now()): Promise<AccessCheck> {
    const parts = request.headers.get('cf-access-jwt-assertion')?.split('.') ?? [];
    if (parts.length !== 3) return 'denied';

    let kid: string;
    let signature: Uint8Array<ArrayBuffer>;
    try {
        kid = headerSchema.parse(decodeJson(parts[0])).kid;
        const claims = claimsSchema.parse(decodeJson(parts[1]));
        signature = decodeBase64Url(parts[2]);
        const seconds = now / 1000;
        // Cheap checks first: a token for another app never costs a fetch.
        if (claims.iss !== config.teamDomain) return 'denied';
        if (![claims.aud].flat().includes(config.audience)) return 'denied';
        if (claims.exp <= seconds || (claims.nbf ?? 0) > seconds + CLOCK_SKEW_SECONDS) return 'denied';
    } catch {
        return 'denied';
    }

    try {
        const response = await fetch(`${config.teamDomain}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(CERTS_TIMEOUT_MS) });
        if (!response.ok) return 'unavailable';
        const jwk = certsSchema.parse(await response.json()).keys.find((key) => key.kid === kid);
        if (!jwk) return 'denied';
        const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, RS256, false, ['verify']);
        const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
        return (await crypto.subtle.verify(RS256, key, signature, signed)) ? 'allowed' : 'denied';
    } catch {
        return 'unavailable';
    }
}
