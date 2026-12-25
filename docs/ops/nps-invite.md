# NPS Invitation Links

`/nps` (post-trip Net Promoter Score survey) requires a signed, expiring,
single-use invitation (issue #1137). The link is `/nps?token=…`, and the token
is opaque (issue #1814): it carries a random id and says nothing about the
customer. Who the invite belongs to is stored server-side, never taken from the
request.

## How it works

- Token: `v2.<id>.<HMAC-SHA256>` (`lib/nps-invite.ts`). The id is 256 random
  bits; the signature uses `NPS_INVITE_SECRET` and is checked before any
  storage lookup, so junk links cost nothing.
- Record (`lib/nps-invite-store.ts`): Upstash key
  `nps:invite:rec:<sha256(id)>` with the Odoo contact id (`res.partner`), the
  first name for the greeting and the expiry (30 days by default). No e-mail.
  The key is a hash, so a dump of Redis can't be turned into working links. The
  record disappears at expiry, when the survey is answered, or when revoked.
- Single use (`lib/nps-invite-replay.ts`): `SET NX` on the same hash, before the
  Odoo write. If the write fails, the mark is released so the customer can retry.
- `api/submit-nps.ts` writes the score and comment **only to the contact in the
  record**. A link can never create a contact. If that contact was deleted or
  merged away in Odoo, the submit answers 502 and nothing is written.
- If Redis can't be read, the page still opens (greeting without the name) and
  the submit answers 503 instead of "invalid link".

### Links sent before #1814 (legacy, v1)

Those tokens are `base64url(JSON) + "." + base64url(HMAC)`, with e-mail and
first name readable in the link. Nothing issues them any more, but they are
still accepted until they expire, with the old rule (match by e-mail, create the
contact if none matches). They can't be revoked one by one: changing
`NPS_INVITE_SECRET` invalidates **every** pending link, old and new.

Rolling back: code from before #1814 doesn't know the `v2` format, so reverting
to it breaks every current link already sent. Fix forward, or reissue those links.

Each legacy submission logs `SUBMIT_NPS legacy_token_used`, without the token.
Remove the v1 path in a separate PR once 30 days have passed since the last
legacy link was issued (the deploy of #1814, unless the script was run with a
longer `--days`).

## The token never stays in the URL (issue #1666)

The token is a bearer credential (and, in legacy links, readable PII). Zaraz's
automatic Pageview fires before any page code runs and sends the page URL —
query string included — to GA4 as `page_location`; the Cloudflare Web
Analytics beacon and Traks also record the page. A client-side
`history.replaceState` would be too late.

So the edge handles the link before any HTML is served:

1. `functions/[[path]].ts` → `lib/nps-invite-redirect.ts` intercepts
   `GET /nps?token=…` (also strips the legacy `firstname`/`email` params).
2. It resolves the invite (signature, record, expiry; not replay), draws a fresh
   random **tab ref** and answers **303 → `/nps/?i=<ref>`**: `token`,
   `firstname` and `email` removed, UTMs kept, `Cache-Control: no-store`,
   `Referrer-Policy: no-referrer`. A redirect has no HTML, so no tag runs on
   it, and the next page's `document.referrer` is the mail client, not the
   tokenized URL. The ref is random per redirect and tied to nothing outside
   that browser, so seeing it in analytics identifies no one.
3. The same response sets a cookie pair named after the ref
   (`lib/nps-invite-cookie.ts`), both `SameSite=Strict`, `Secure` on HTTPS,
   `Max-Age` = 2h capped at the invite's expiry:
   - `nps_invite_<ref>` — the token, `HttpOnly`, `Path=/api/submit-nps`. Page
     JS and tag scripts can't read it; it is only sent to the submit endpoint.
   - `nps_invite_info_<ref>` — JSON with the first name **from the stored
     invite** (the greeting), readable by the page, `Path=/nps`. Its presence
     is how the page tells "has invite" from "invalid link".
4. The page reads the ref from its own URL and sends it as `inviteRef`;
   `/api/submit-nps` reads the token **only** from `nps_invite_<inviteRef>` (a
   `token` in the body is ignored). Because each invite lives under its own
   ref, several invites opened in one browser — even at the same moment —
   never mix: each tab writes to its own customer's record. An earlier
   version used one fixed cookie name, and the last redirect could overwrite
   the invite of a tab that hadn't loaded yet.
5. The pair is cleared only after a submission that really consumed the
   invite. The bot-decoy `201` (honeypot, or a submit under 2.5s) records
   nothing and keeps it, so the customer can retry.

An invalid, expired or token-less link redirects to a plain `/nps/` without
setting or clearing any cookie (other invites open in the browser are left
alone), and the page shows "Link inválido". So does `/nps/` without a valid
`i`. Reopening the e-mail link re-issues a new pair while the invite itself is
valid. Reopening it **after** submitting shows "Link inválido", because the
record is gone (a legacy link still shows the form, and the submit is refused).

`pnpm dev` mirrors the redirect through a Vite plugin (`vite.config.ts`,
`edgeRedirectsDevPlugin`), so local testing and the e2e suite exercise the same flow.

What remains: the edge still receives the tokenized URL on that first request
— that is the hosting itself (Cloudflare, operator 2.1 of the transfer
matrix), and the Sentry request URL is scrubbed by `scrubEventUrls`. Whoever
holds a link can still answer that one survey, but can't tell whose it is from
the link. Opening it does show the first name. That name also sits in the
page-readable `nps_invite_info_<ref>` cookie for up to 2h: moving it behind an
endpoint would not hide it from page scripts, since the greeting renders it.

## Generating a link

**Automatically, per customer (Odoo post-trip e-mail):** the Odoo rule calls
`POST /api/nps-link-hook`, and the site writes the ready link to
`crm.lead.x_nps_link` for template 54. See [nps-link-odoo.md](nps-link-odoo.md).

**By hand** (a one-off, or re-sending outside the automation): run once a trip is completed (manually, or wired into whatever ops workflow
tracks trip completion):

```bash
pnpm tsx scripts/generate-nps-invite.ts --email cliente@example.com --firstname "Ana" [--days 30]
```

The e-mail only finds the contact in Odoo, which must already exist. The script
needs the production `NPS_INVITE_SECRET`, `UPSTASH_REDIS_REST_URL`,
`UPSTASH_REDIS_REST_TOKEN` and `ODOO_*` in a local `.env` (never committed).

Prints the token and a ready-to-send URL, e.g.:

```
https://www.anhanga.tur.br/nps?token=<token>
```

Don't add `firstname` (or anything else identifying) to the link: the greeting
name comes from the stored invite, and the edge strips identity params
from the URL anyway.

## Revoking a link

```bash
pnpm tsx scripts/generate-nps-invite.ts --revoke "https://www.anhanga.tur.br/nps?token=…"
```

Deletes that invite's record; other links keep working. For the automatic flow
the link is in the lead's `x_nps_link`. Legacy links can't be revoked this way.

## Distribution

Send the link via the channel already used for post-trip follow-up (e-mail).
Each link is single-use and expires after 30 days by default — generate a
fresh one if a customer needs to resubmit or the link is reported lost.

## Configuration

`NPS_INVITE_SECRET` is required in production (`openssl rand -hex 32`). Without
it, `/api/submit-nps` returns `500 SERVER_CONFIG_ERROR` rather than accepting
unverifiable submissions.

Upstash (`UPSTASH_REDIS_REST_*`) stores the invites and is required too.
