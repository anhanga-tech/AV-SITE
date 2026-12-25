import { signNpsInvite } from '../lib/nps-invite.ts';

/**
 * Mints a v1 NPS token, the readable format in links e-mailed before issue
 * #1814. The site no longer issues it, only accepts it until those links
 * expire. Delete this with the v1 path in lib/nps-invite.ts.
 */
export async function createLegacyNpsToken(
    params: { email: string; firstname: string; expiresInMs?: number },
    secret: string,
): Promise<string> {
    const payload = {
        email: params.email,
        firstname: params.firstname,
        exp: Date.now() + (params.expiresInMs ?? 30 * 24 * 60 * 60 * 1000),
        jti: crypto.randomUUID(),
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${encoded}.${await signNpsInvite(secret, encoded)}`;
}
