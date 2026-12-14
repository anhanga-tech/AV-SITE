import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const LEGACY_BLOG_HOST_REDIRECT_RE = /^\/blog(?:[/\s*].*)?\s+https:\/\/blog\.anhanga\.tur\.br\b/m;

function collectTomlVarsSection(source: string, sectionName: string): Map<string, string> {
  const vars = new Map<string, string>();
  let inSection = false;

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const sectionMatch = line.match(/^\[(.+)]$/);
    if (sectionMatch) {
      inSection = sectionMatch[1] === sectionName;
      continue;
    }

    if (!inSection) continue;

    const assignmentMatch = line.match(/^([A-Z0-9_]+)\s*=\s*(.+)$/);
    if (assignmentMatch) {
      vars.set(assignmentMatch[1], assignmentMatch[2].replace(/^["']|["']$/g, ''));
    }
  }

  return vars;
}

/**
 * Raw (unparsed) lines per path block, preserving `! HeaderName` removal
 * directives that `collectHeadersBlocks` below drops (its `key: value` regex
 * has no match for a line with no colon, so it silently ignores them —
 * fine for every other test here, but wrong for asserting a removal).
 */
function collectHeadersBlockLines(source: string): Map<string, string[]> {
  const blocks = new Map<string, string[]>();
  let currentPath: string | undefined;

  for (const rawLine of source.split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    if (rawLine.trim().startsWith('#')) continue;

    if (!rawLine.startsWith(' ') && !rawLine.startsWith('\t')) {
      currentPath = rawLine.trim();
      if (!blocks.has(currentPath)) blocks.set(currentPath, []);
      continue;
    }

    if (!currentPath) continue;
    blocks.get(currentPath)?.push(rawLine.trim());
  }

  return blocks;
}

function collectHeadersBlocks(source: string): Map<string, Map<string, string>> {
  const blocks = new Map<string, Map<string, string>>();
  let currentPath: string | undefined;

  for (const rawLine of source.split(/\r?\n/)) {
    if (!rawLine.trim()) continue;

    const line = rawLine.trim();
    if (line.startsWith('#')) continue;

    if (!rawLine.startsWith(' ') && !rawLine.startsWith('\t')) {
      currentPath = line;
      if (!blocks.has(currentPath)) {
        blocks.set(currentPath, new Map());
      }
      continue;
    }

    if (!currentPath) continue;

    const headerMatch = line.match(/^([^:]+):\s*(.+)$/);
    if (headerMatch) {
      blocks.get(currentPath)?.set(headerMatch[1], headerMatch[2]);
    }
  }

  return blocks;
}

function normalizeRedirectLine(line: string): string {
  return line.trim().replace(/^["']|["']$/g, '');
}

function collectRedirectRules(source: string): string[] {
  return source
    .split(/\r?\n/)
    .flatMap((line) => {
      const normalized = normalizeRedirectLine(line);
      return normalized && !normalized.startsWith('#') ? [normalized] : [];
    });
}

function hasLegacyBlogHostRedirect(source: string): boolean {
  return collectRedirectRules(source).some((line) => LEGACY_BLOG_HOST_REDIRECT_RE.test(line));
}

function hasExactRedirectAfterFirstSplat(source: string): boolean {
  const lines = collectRedirectRules(source);
  const firstSplatIndex = lines.findIndex((line) => normalizeRedirectLine(line).includes('*'));

  if (firstSplatIndex === -1) return false;

  return lines.slice(firstSplatIndex + 1).some((line) => {
    const normalized = normalizeRedirectLine(line);
    return normalized.length > 0 && !normalized.includes('*');
  });
}

test('Cloudflare Pages build should use the repo Node runtime target', async () => {
  const nodeVersion = await readFile(new URL('../.node-version', import.meta.url), 'utf8');

  assert.equal(nodeVersion.trim(), '24');
});

test('wrangler production mirrors preview except for live Odoo conversions and the Meta test code', async () => {
  const source = await readFile(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const topLevelVars = collectTomlVarsSection(source, 'vars');
  const productionVars = collectTomlVarsSection(source, 'env.production.vars');

  assert.ok(topLevelVars.size > 0);
  assert.equal(topLevelVars.get('ODOO_QUALIFIED_STAGE_ID'), '2');
  assert.ok(topLevelVars.get('META_TEST_EVENT_CODE')?.startsWith('TEST'));
  const expectedProduction = new Map(topLevelVars);
  expectedProduction.delete('META_TEST_EVENT_CODE');
  for (const key of ['ODOO_CONVERSION_FIELDS_ENABLED', 'ODOO_CONVERSION_HOOK_ENABLED']) {
    assert.equal(topLevelVars.get(key), 'false');
    expectedProduction.set(key, 'true');
  }
  assert.deepEqual(productionVars, expectedProduction);
});

test('Cloudflare media vars should use the managed media zone for assets and transforms', async () => {
  const source = await readFile(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const vars = collectTomlVarsSection(source, 'vars');

  assert.equal(vars.get('VITE_MEDIA_BASE_URL'), 'https://media.anhanga.tur.br');
  assert.equal(vars.get('VITE_MEDIA_TRANSFORM_ZONE_URL'), 'https://media.anhanga.tur.br');
  assert.equal(vars.get('VITE_MEDIA_ENABLE_TRANSFORMS'), 'true');
});

test('Cloudflare redirects should use supported status codes', async () => {
  const redirects = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');

  assert.doesNotMatch(redirects, /(?:^|\s)(?:301|302|303|307|308)!(?:\s|$)/);
});

test('Cloudflare redirects should expose the /indica short link with NPS referral UTMs', async () => {
  const redirects = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');
  const rules = collectRedirectRules(redirects)
    .map((line) => line.split(/\s+/))
    .filter(([from]) => from === '/indica' || from === '/indica/');

  assert.equal(rules.length, 2, 'expected exactly two /indica redirect rules (with and without trailing slash)');

  for (const [, target, status] of rules) {
    assert.equal(status, '302', '/indica must use a temporary 302 redirect');

    const url = new URL(target, 'https://www.anhanga.tur.br');
    assert.equal(url.pathname, '/links/', '/indica must redirect to the links route');
    assert.equal(url.searchParams.get('utm_source'), 'indicacao');
    assert.equal(url.searchParams.get('utm_medium'), 'whatsapp');
    assert.equal(url.searchParams.get('utm_campaign'), 'nps_promotor');
  }
});

test('Cloudflare page redirects should target the canonical trailing-slash form', async () => {
  const redirects = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');

  // O site normaliza trailing slash com um 308, então um destino sem barra
  // encadeia 301 → 308 → 200 e dilui link equity. Só o pathname importa: a query
  // não isenta da normalização (/x?a=1 → 308 → /x/?a=1), mas a raiz sim.
  // Handlers de função (/api/*), splats e arquivos com extensão (/openapi.json, /llms.txt)
  // não passam por ela: o Pages só acrescenta a barra em rotas de página.
  const pathnameOf = (target: string): string => target.split('?')[0].split('#')[0];
  const isFilePath = (target: string): boolean => /\.[a-z0-9]+$/i.test(pathnameOf(target));

  const pageRedirects = collectRedirectRules(redirects)
    .map((line) => line.split(/\s+/))
    .filter(([from, target]) => {
      if (!from?.startsWith('/') || !target?.startsWith('/')) return false;
      if (target.startsWith('/api/') || target.includes('*') || isFilePath(target)) return false;
      return pathnameOf(target) !== '/';
    });

  assert.ok(pageRedirects.length > 0, 'expected at least one internal page redirect to guard');

  for (const [from, target] of pageRedirects) {
    assert.ok(
      pathnameOf(target).endsWith('/'),
      `${from} redirects to ${target} without a trailing slash on its pathname, which chains 301 → 308 → 200`,
    );
  }
});

test('Cloudflare redirects should avoid redundant SPA fallback rewrites', async () => {
  const redirects = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');

  assert.doesNotMatch(redirects, /^\/\*\s+\/index\.html\s+200$/m);
});

test('Cloudflare redirects should keep blog routes on the main site', async () => {
  const redirects = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');

  assert.equal(hasLegacyBlogHostRedirect(redirects), false);
});

test('Cloudflare blog redirect guard should catch nested legacy blog routes', () => {
  const redirects = '/blog/post-1  https://blog.anhanga.tur.br/post-1  301';

  assert.equal(hasLegacyBlogHostRedirect(redirects), true);
});

test('Cloudflare Pages headers should cache hashed Vite assets immutably', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const blocks = collectHeadersBlocks(headers);
  const assetHeaders = blocks.get('/assets/*');
  const globalHeaders = blocks.get('/*');

  assert.ok(assetHeaders);
  assert.ok(globalHeaders);
  assert.equal(assetHeaders.get('Cache-Control'), 'public, max-age=31536000, immutable');
  assert.notEqual(globalHeaders.get('Cache-Control'), assetHeaders.get('Cache-Control'));
});

test('Cloudflare Pages headers cache the proposal page fonts, whose path carries a version', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const fontHeaders = collectHeadersBlocks(headers).get('/fonts/*');

  // Immutable is only safe because a changed font goes to a new /fonts/vN/ (lib/proposal-styles.ts).
  assert.equal(fontHeaders?.get('Cache-Control'), 'public, max-age=31536000, immutable');
  const styles = await readFile(new URL('../lib/proposal-styles.ts', import.meta.url), 'utf8');
  assert.match(styles, /`\/fonts\/v\d+\/poppins-\$\{weight\}-latin\.woff2`/);
});

test('Cloudflare Pages headers should keep NPS routes out of search results', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const blocks = collectHeadersBlocks(headers);

  for (const path of ['/nps', '/nps/', '/nps/*']) {
    assert.equal(blocks.get(path)?.get('X-Robots-Tag'), 'noindex, nofollow');
  }
});

test('Cloudflare Pages headers should include HSTS on the global route', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const blocks = collectHeadersBlocks(headers);
  const globalHeaders = blocks.get('/*');

  assert.ok(globalHeaders, 'global /* block must exist');
  const hsts = globalHeaders.get('Strict-Transport-Security');
  assert.ok(hsts, 'Strict-Transport-Security header must be present in /* block');
  assert.match(hsts, /^max-age=\d+/i, 'Strict-Transport-Security must start with max-age=<number>');
});

// Scanners (IsAgentReady `hsts`, HSTS preload) e a recomendação da MDN pedem pelo menos
// 1 ano. A página de proposta monta seus próprios headers e precisa acompanhar o global.
const HSTS_MIN_MAX_AGE = 31536000;

test('HSTS max-age is at least one year on the global route and on the proposal page', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const globalHsts = collectHeadersBlocks(headers).get('/*')?.get('Strict-Transport-Security') ?? '';
  const proposalSource = await readFile(new URL('../lib/proposal-page.ts', import.meta.url), 'utf8');
  const proposalHsts = proposalSource.match(/'Strict-Transport-Security':\s*'([^']+)'/)?.[1] ?? '';

  for (const [where, value] of [['_headers /*', globalHsts], ['lib/proposal-page.ts', proposalHsts]]) {
    const maxAge = Number(value.match(/max-age=(\d+)/i)?.[1] ?? 0);
    assert.ok(maxAge >= HSTS_MIN_MAX_AGE, `${where} HSTS max-age=${maxAge} is below ${HSTS_MIN_MAX_AGE}`);
  }
});

test('Cloudflare Pages HSTS should not include subdomains until subdomain inventory is complete', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const blocks = collectHeadersBlocks(headers);
  const globalHeaders = blocks.get('/*');

  assert.ok(globalHeaders, 'global /* block must exist');
  const hsts = globalHeaders.get('Strict-Transport-Security') ?? '';
  assert.doesNotMatch(hsts, /includesubdomains/i, 'includeSubDomains must not be set until beto.anhanga.tur.br HTTPS status is confirmed');
});

test('Cloudflare Pages headers should lock down unused browser device/sensor APIs via Permissions-Policy', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const blocks = collectHeadersBlocks(headers);
  const globalHeaders = blocks.get('/*');

  assert.ok(globalHeaders, 'global /* block must exist');
  const policy = globalHeaders.get('Permissions-Policy');
  assert.ok(policy, 'Permissions-Policy header must be present in /* block');

  // The site never calls the WebUSB/Bluetooth/Serial/HID/MIDI/motion-sensor
  // APIs (confirmed via grep for navigator.usb/bluetooth/serial/hid/midi and
  // DeviceMotion/DeviceOrientation). Denying them at the top-level document
  // closes off abuse of those APIs by any future injected/compromised script,
  // independent of the CSP frame-ancestors block (which only stops framing,
  // not what a script running on the page itself can call).
  for (const feature of ['usb', 'bluetooth', 'midi', 'serial', 'hid', 'magnetometer', 'gyroscope', 'accelerometer', 'xr-spatial-tracking']) {
    assert.match(policy, new RegExp(`\\b${feature}=\\(\\)`), `${feature} must be denied via Permissions-Policy`);
  }
});

test('Cloudflare Pages headers should set a defense-in-depth Content-Security-Policy', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const blocks = collectHeadersBlocks(headers);
  const globalHeaders = blocks.get('/*');

  assert.ok(globalHeaders, 'global /* block must exist');
  const csp = globalHeaders.get('Content-Security-Policy');
  assert.ok(csp, 'Content-Security-Policy header must be present in /* block');

  // These restrictive directives close real attack surface (base-tag injection,
  // plugin-based content, clickjacking, cross-origin form exfiltration) without
  // constraining where scripts, styles, images, or XHR/fetch may load from. All
  // forms on the site submit via fetch/XHR, not native form actions, so
  // form-action 'self' is non-breaking.
  assert.match(csp, /\bbase-uri 'self'/, 'base-uri must be locked to self');
  assert.match(csp, /\bobject-src 'none'/, 'object-src must be none');
  assert.match(csp, /\bframe-ancestors 'none'/, 'frame-ancestors must be none');
  assert.match(csp, /\bform-action 'self'/, "form-action must be locked to 'self'");
});

test('Cloudflare Pages headers should isolate cross-origin window references via Cross-Origin-Opener-Policy', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const blocks = collectHeadersBlocks(headers);
  const globalHeaders = blocks.get('/*');

  assert.ok(globalHeaders, 'global /* block must exist');
  // The WhatsApp tab handoff (utils/whatsappHandoff.ts) already severs
  // `opener` itself before any cross-origin navigation, so it never depends
  // on a cross-origin opener reference surviving — `same-origin` is safe for
  // that flow. The Decap CMS OAuth handshake is a different story: its popup
  // *does* navigate cross-origin (to github.com) mid-flow, so it needs an
  // explicit exemption from this global policy — see the next test. This
  // still closes the cross-origin-opener side channel (reverse tabnabbing,
  // Spectre-style XS-Leaks via a shared browsing context group) for every
  // other page.
  assert.equal(globalHeaders.get('Cross-Origin-Opener-Policy'), 'same-origin');
});

test('Cloudflare Pages headers should exempt the Decap CMS OAuth popup flow from Cross-Origin-Opener-Policy', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const blockLines = collectHeadersBlockLines(headers);

  // The OAuth popup Decap CMS opens from `/admin` (a static asset, so
  // public/_headers applies to it) navigates cross-origin to
  // github.com/login/oauth/authorize (api/auth.ts) before GitHub redirects it
  // back to api/auth/callback.ts, which replies to the opener via
  // `window.opener.postMessage(...)`. api/auth.ts and api/auth/callback.ts are
  // Cloudflare Pages *Functions*, and Cloudflare's own docs confirm
  // `_headers` rules are never applied to Function responses — only to
  // static assets — so those two routes stay at the implicit `unsafe-none`
  // default regardless of what this file says, and don't need (or get) an
  // entry here. `/admin` is the one static route in this flow, and the
  // global `same-origin` COOP above would permanently sever its popup's
  // `window.opener` reference the moment the popup leaves this origin — once
  // severed, a browsing context group can never rejoin, even once the popup
  // returns to a same-origin Function response — so the callback would
  // always hit its `!window.opener` fallback branch and the CMS login would
  // hang forever waiting for a reply that never arrives.
  //
  // Cloudflare joins repeated header values with a comma rather than letting
  // a more specific path override a less specific one (confirmed against
  // Cloudflare's own docs), so re-declaring a different
  // Cross-Origin-Opener-Policy value on `/admin` would not work — it would
  // produce an invalid `same-origin, unsafe-none` header instead of
  // overriding it. `! Cross-Origin-Opener-Policy` removes the inherited
  // header outright, restoring the implicit `unsafe-none` default (matching
  // what the callback Function already gets) on exactly the static paths
  // this flow touches.
  const exemptPaths = ['/admin', '/admin/', '/admin/*'];

  for (const path of exemptPaths) {
    const lines = blockLines.get(path);
    assert.ok(lines, `${path} block must exist in public/_headers`);
    assert.ok(
      lines.includes('! Cross-Origin-Opener-Policy'),
      `${path} must remove the inherited Cross-Origin-Opener-Policy header so the Decap CMS OAuth popup handshake keeps working`,
    );
  }
});

test('Cloudflare Pages CSP should stay non-breaking until a source allowlist is audited', async () => {
  const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
  const blocks = collectHeadersBlocks(headers);
  const csp = blocks.get('/*')?.get('Content-Security-Policy') ?? '';

  // Guard: do not introduce default-src/script-src/style-src/connect-src here
  // without first auditing GTM, Gemini, Leaflet/globe.gl and the media zone,
  // otherwise the SPA breaks. Keep this policy to source-agnostic directives.
  assert.doesNotMatch(csp, /\bdefault-src\b/, 'default-src needs a full source audit first');
  assert.doesNotMatch(csp, /\bscript-src\b/, 'script-src needs a full source audit first');
  assert.doesNotMatch(csp, /\bstyle-src\b/, 'style-src needs a full source audit first');
  assert.doesNotMatch(csp, /\bconnect-src\b/, 'connect-src needs a full source audit first');
});

test('Cloudflare splat redirects should come after exact redirects when present', async () => {
  const redirects = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');

  assert.equal(hasExactRedirectAfterFirstSplat(redirects), false);
});

test('Cloudflare splat redirect ordering guard should handle non-blog splats', () => {
  const redirects = [
    '/assets/*  /assets/:splat  301',
    '/admin  /admin/  301',
  ].join('\n');

  assert.equal(hasExactRedirectAfterFirstSplat(redirects), true);
});

// Issue #1604: production served two Cloudflare Web Analytics beacons at once, both
// injected at the edge (Pages project toggle + zone RUM), never from this repo. The fix
// lives in the Cloudflare dashboard and cannot be asserted here without hitting
// production, which `docs/standards/testing.md` forbids. What this guard *can* do is
// keep the repo from becoming a third injection point: any beacon added to the shipped
// HTML shell would stack on top of whatever the edge already injects.
test('the HTML shell should not inject a Cloudflare Web Analytics beacon', async () => {
  const shell = await readFile(new URL('../index.html', import.meta.url), 'utf8');

  assert.doesNotMatch(
    shell,
    /cloudflareinsights\.com/i,
    'the Web Analytics beacon is edge-injected and dashboard-owned — see docs/ops/cloudflare-rules.md',
  );
  assert.doesNotMatch(
    shell,
    /data-cf-beacon/i,
    'do not hand-roll a data-cf-beacon script tag in the HTML shell',
  );
});

// IsAgentReady `ia.trust-pages` não reconhece /sobre e /politica-privacidade pelo link e
// tenta /about, /contact e /privacy direto: os três precisam cair nas páginas em português.
test('English trust-page paths redirect to the Portuguese pages', async () => {
  const redirects = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');
  const rules = collectRedirectRules(redirects).map((line) => line.split(/\s+/));
  const expected: Record<string, string> = { '/about': '/sobre/', '/contact': '/contato/', '/privacy': '/politica-privacidade/' };

  for (const [from, target] of Object.entries(expected)) {
    for (const source of [from, `${from}/`]) {
      const rule = rules.find(([origin]) => origin === source);
      assert.ok(rule, `${source} has no redirect`);
      assert.deepEqual(rule.slice(1, 3), [target, '301'], `${source} redirect`);
    }
  }
});

// Typo de slug ("do-50" em vez de "dos-50"): sem a regra, o link errado cai no 404.
test('typo slug /blog/viagem-solo-depois-do-50 redirects 301 to the real post', async () => {
  const redirects = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');
  await readFile(new URL('../content/blog/viagem-solo-depois-dos-50.mdx', import.meta.url), 'utf8');
  const rules = collectRedirectRules(redirects).map((line) => line.split(/\s+/));
  const from = '/blog/viagem-solo-depois-do-50';
  const target = '/blog/viagem-solo-depois-dos-50/';

  for (const source of [from, `${from}/`]) {
    const rule = rules.find(([origin]) => origin === source);
    assert.ok(rule, `${source} has no redirect`);
    assert.deepEqual(rule.slice(1, 3), [target, '301'], `${source} redirect`);
  }
});
