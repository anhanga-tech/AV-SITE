/**
 * Issues or revokes an NPS invitation link by hand (issues #1137 and #1814):
 *
 *   pnpm tsx scripts/generate-nps-invite.ts --email cliente@example.com --firstname "Ana"
 *   pnpm tsx scripts/generate-nps-invite.ts --revoke "https://www.anhanga.tur.br/nps?token=…"
 *
 * The e-mail only finds the contact in Odoo; it goes neither in the link nor in
 * the stored invite. Needs the production NPS_INVITE_SECRET, UPSTASH_REDIS_REST_*
 * and (to issue) ODOO_* in `.env`/`.env.local`. See docs/ops/nps-invite.md.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { issueNpsInvite, revokeNpsInvite } from '../lib/nps-invite-store';
import { getOdooConfig, openOdooSession } from '../services/odoo';

for (const file of ['.env.local', '.env']) {
  const path = resolve(process.cwd(), file);
  if (existsSync(path) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(path);
  }
}

const SITE_URL = process.env.ALLOWED_ORIGIN || 'https://www.anhanga.tur.br';

function parseArgs(argv: string[]): { email?: string; firstname?: string; days?: string; revoke?: string } {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = argv[i + 1];
      if (value && !value.startsWith('--')) {
        out[key] = value;
        i += 1;
      }
    }
  }
  return out;
}

/** Accepts the full link or just the token. */
function tokenFrom(value: string): string {
  return URL.canParse(value) ? new URL(value).searchParams.get('token') ?? '' : value.trim();
}

async function main(): Promise<void> {
  const { email, firstname, days, revoke } = parseArgs(process.argv.slice(2));
  const secret = process.env.NPS_INVITE_SECRET;

  if (!secret) {
    console.error('NPS_INVITE_SECRET is not set. Configure it in .env or .env.local before running this script.');
    process.exit(1);
  }
  // Without Redis the store falls back to this process's memory: the link would be dead on arrival.
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    console.error('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required: the invite is stored there.');
    process.exit(1);
  }
  if (revoke) {
    const revoked = await revokeNpsInvite(tokenFrom(revoke), secret);
    if (!revoked) {
      console.error('Not revoked: this is not a current-format link signed with this NPS_INVITE_SECRET.');
      process.exit(1);
    }
    console.log('Invite revoked.');
    return;
  }
  if (!email || !firstname) {
    console.error('Usage: pnpm tsx scripts/generate-nps-invite.ts --email <email> --firstname <name> [--days <n>] | --revoke <link>');
    process.exit(1);
  }

  let expiresInMs: number | undefined;
  if (days !== undefined) {
    const parsedDays = Number(days);
    if (!Number.isFinite(parsedDays) || parsedDays <= 0) {
      console.error(`--days must be a positive number, got "${days}".`);
      process.exit(1);
    }
    expiresInMs = parsedDays * 24 * 60 * 60 * 1000;
  }
  const odoo = getOdooConfig();
  if (!odoo) {
    console.error('ODOO_URL, ODOO_DB, ODOO_LOGIN and ODOO_API_KEY are required to find the contact.');
    process.exit(1);
  }
  const partnerId = await (await openOdooSession(odoo)).findPartnerIdByEmail(email.trim().toLowerCase());
  if (!partnerId) {
    console.error('No Odoo contact has this e-mail. Create it (or fix the address) and run again.');
    process.exit(1);
  }
  const { token } = await issueNpsInvite({ partnerId, firstname, expiresInMs }, secret);
  const url = new URL('/nps', SITE_URL);
  // Only the token: the edge swaps it for cookies before the page loads (issue #1666),
  // and the greeting name comes from the stored invite — never add PII to the URL.
  url.searchParams.set('token', token);

  console.log(`Token: ${token}`);
  console.log(`Link:  ${url.toString()}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
