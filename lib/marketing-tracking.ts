// UTMs também dependem do consentimento de medição (RIPD v1.10), como em utils/whatsapp.ts.
const MARKETING_TRACKING_KEYS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'fbclid',
  'ttclid',
  'wbraid',
  'gbraid',
  'msclkid',
  'fbc',
  'fbp',
]);

// Client id e sessão do GA4 (utils/whatsapp.ts e public/utm-tracking.js).
const ANALYTICS_TRACKING_KEYS = new Set(['cid', 'sid']);
const ANALYTICS_COOKIES = ['anhanga_ga_cid', '_ga', '_ga_QDBT5PM4KP'];

const TRACKING_COOKIE = 'tracking_data';
const TRACKING_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

type KeyMatcher = (key: string) => boolean;

function isMarketingTrackingKey(key: string): boolean {
  return MARKETING_TRACKING_KEYS.has(key) || key.startsWith('hsa_');
}

function isAnalyticsTrackingKey(key: string): boolean {
  return ANALYTICS_TRACKING_KEYS.has(key);
}

function removeCookie(name: string): void {
  if (typeof document === 'undefined') return;

  const secure = typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
  const domains: Array<string | undefined> = [undefined];
  const hostname = typeof window !== 'undefined' ? window.location?.hostname : '';
  if (hostname) domains.push(hostname);
  if (hostname === 'anhanga.tur.br' || hostname.endsWith('.anhanga.tur.br')) {
    domains.push('anhanga.tur.br', '.anhanga.tur.br');
  }

  for (const domain of new Set(domains)) {
    const domainAttribute = domain ? `; Domain=${domain}` : '';
    try {
      document.cookie = `${name}=; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/${domainAttribute}; SameSite=Lax${secure}`;
    } catch {
      // Continue attempting other domain variants and clean the remaining stores.
    }
  }
}

function stripMarketingParamsFromUrl(): void {
  if (typeof window === 'undefined' || !window.location?.href) return;

  try {
    const url = new URL(window.location.href);
    let changed = false;

    for (const key of [...url.searchParams.keys()]) {
      if (!isMarketingTrackingKey(key)) continue;
      url.searchParams.delete(key);
      changed = true;
    }

    const hashQueryIndex = url.hash.indexOf('?');
    if (hashQueryIndex >= 0) {
      const hashPath = url.hash.slice(0, hashQueryIndex);
      const hashParams = new URLSearchParams(url.hash.slice(hashQueryIndex + 1));
      let hashChanged = false;
      for (const key of [...hashParams.keys()]) {
        if (!isMarketingTrackingKey(key)) continue;
        hashParams.delete(key);
        changed = true;
        hashChanged = true;
      }
      if (hashChanged) {
        const remaining = hashParams.toString();
        url.hash = remaining ? `${hashPath}?${remaining}` : hashPath;
      }
    }

    if (!changed || !window.history?.replaceState) return;
    const query = url.searchParams.toString();
    const relativeUrl = `${url.pathname}${query ? `?${query}` : ''}${url.hash}`;
    window.history.replaceState(window.history.state, '', relativeUrl);
  } catch {
    // URL cleanup must not prevent the rest of the consent transition.
  }
}

function stripStoredFields(shouldStrip: KeyMatcher): void {
  try {
    const stored = sessionStorage.getItem('anhanga_tracking_data');
    if (!stored) return;

    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      sessionStorage.removeItem('anhanga_tracking_data');
      return;
    }

    const tracking = parsed as Record<string, unknown>;
    let changed = false;
    for (const key of Object.keys(tracking)) {
      if (!shouldStrip(key)) continue;
      delete tracking[key];
      changed = true;
    }

    if (!changed) return;
    if (Object.keys(tracking).length) sessionStorage.setItem('anhanga_tracking_data', JSON.stringify(tracking));
    else sessionStorage.removeItem('anhanga_tracking_data');
  } catch {
    // Drop malformed legacy content when possible; it may contain unparseable marketing data.
    try {
      sessionStorage.removeItem('anhanga_tracking_data');
    } catch {
      // Storage may be disabled by the browser.
    }
  }
}

/** Returns null when the value cannot be parsed, so the caller can drop it. */
function parseTrackingCookie(rawValue: string): Record<string, unknown> | null {
  let value: string;
  try {
    value = decodeURIComponent(rawValue).trim();
  } catch {
    return null;
  }

  if (value.startsWith('{') || value.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : null;
    } catch {
      return null;
    }
  }

  // Older cookies use comma-separated key=value pairs.
  const fields: Record<string, unknown> = {};
  for (const segment of value.split(',')) {
    const separator = segment.indexOf('=');
    if (separator > 0) fields[segment.slice(0, separator).trim()] = segment.slice(separator + 1).trim();
  }
  return fields;
}

/** Strips only the matched fields from the shared cookie; `ref` depends on neither choice. */
function stripTrackingCookieFields(shouldStrip: KeyMatcher): void {
  if (typeof document === 'undefined') return;

  try {
    const prefix = `${TRACKING_COOKIE}=`;
    const rawValues = document.cookie.split(';').map((cookie) => cookie.trim())
      .filter((cookie) => cookie.startsWith(prefix))
      .map((cookie) => cookie.slice(prefix.length));
    if (!rawValues.length) return;

    const parsedValues = rawValues.map(parseTrackingCookie);
    const needsCleanup = parsedValues.some((fields) => !fields || Object.keys(fields).some(shouldStrip));
    if (!needsCleanup) return;

    // Browsers list the most specific cookie first; it wins over domain-wide duplicates.
    const remaining = Object.fromEntries(
      parsedValues.reverse().flatMap((fields) => Object.entries(fields ?? {}))
        .filter(([key]) => !shouldStrip(key)),
    );
    removeCookie(TRACKING_COOKIE);
    if (!Object.keys(remaining).length) return;

    // Same lifetime and attributes as setCookie in utils/whatsapp.ts.
    const secure = window.location?.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${prefix}${encodeURIComponent(JSON.stringify(remaining))}; Max-Age=${TRACKING_COOKIE_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
  } catch {
    removeCookie(TRACKING_COOKIE);
  }
}

/** Removes UTMs and ad identifiers while retaining analytics IDs and the referral code. */
export function clearMarketingTrackingIdentifiers(): void {
  stripStoredFields(isMarketingTrackingKey);
  stripTrackingCookieFields(isMarketingTrackingKey);
  removeCookie('_fbp');
  removeCookie('_fbc');
  stripMarketingParamsFromUrl();
  if (typeof window !== 'undefined') delete window.__anhangaPendingAttribution;
}

/** Removes the GA4 client and session ids after the visitor opts out of audience measurement. */
export function clearAnalyticsTrackingIdentifiers(): void {
  stripStoredFields(isAnalyticsTrackingKey);
  stripTrackingCookieFields(isAnalyticsTrackingKey);
  ANALYTICS_COOKIES.forEach(removeCookie);
}
