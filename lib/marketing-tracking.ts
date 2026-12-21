const MARKETING_TRACKING_KEYS = new Set([
  'gclid',
  'fbclid',
  'ttclid',
  'wbraid',
  'gbraid',
  'msclkid',
  'fbc',
  'fbp',
]);

declare global {
  interface Window {
    __anhangaPendingMarketingParams?: Record<string, string>;
  }
}

export function isMarketingTrackingKey(key: string): boolean {
  return MARKETING_TRACKING_KEYS.has(key) || key.startsWith('hsa_');
}

/** Values are held in memory until the visitor opts in; callers must check consent first. */
export function readPendingMarketingTracking(): Record<string, string> {
  if (typeof window === 'undefined') return {};

  const pending = window.__anhangaPendingMarketingParams;
  if (!pending || typeof pending !== 'object') return {};

  return Object.fromEntries(
    Object.entries(pending).filter(([key, value]) =>
      isMarketingTrackingKey(key) && typeof value === 'string' && value.length > 0
    ),
  );
}

export function clearPendingMarketingTracking(): void {
  if (typeof window !== 'undefined') {
    delete window.__anhangaPendingMarketingParams;
    delete window.__anhangaPendingAttribution;
  }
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

function stripStoredMarketingFields(): void {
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
      if (!isMarketingTrackingKey(key)) continue;
      delete tracking[key];
      changed = true;
    }

    if (!changed) return;
    if (Object.keys(tracking).length) sessionStorage.setItem('anhanga_tracking_data', JSON.stringify(tracking));
    else sessionStorage.removeItem('anhanga_tracking_data');
  } catch {
    // Drop malformed legacy content when possible; it may contain unparseable ad IDs.
    try {
      sessionStorage.removeItem('anhanga_tracking_data');
    } catch {
      // Storage may be disabled by the browser.
    }
  }
}

function trackingCookieContainsMarketingFields(): boolean {
  if (typeof document === 'undefined') return false;
  let cookieString: string;
  try {
    cookieString = document.cookie;
  } catch {
    return true;
  }
  const entries = cookieString.split(';').map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith('tracking_data='));
  return entries.some((entry) => {
    let value = entry.slice('tracking_data='.length);
    try {
      value = decodeURIComponent(value);
    } catch {
      return true;
    }

    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return Object.keys(parsed).some(isMarketingTrackingKey);
      }
    } catch {
      // Older cookies use comma-separated key=value pairs.
      if (value.trim().startsWith('{') || value.trim().startsWith('[')) return true;
    }

    const legacyKeys = value.split(',').map((segment) => {
      const separator = segment.indexOf('=');
      return separator > 0 ? segment.slice(0, separator).trim() : '';
    });
    return legacyKeys.some(isMarketingTrackingKey);
  });
}

/** Removes stored ad identifiers while retaining UTMs and the separate analytics client ID. */
export function clearStoredMarketingTrackingIdentifiers(): void {
  stripStoredMarketingFields();

  // This cookie mixes campaign and ad identifiers and does not expose its original expiry.
  // Delete the mixed cookie only when it actually contains an ad identifier.
  if (trackingCookieContainsMarketingFields()) removeCookie('tracking_data');
  removeCookie('_fbp');
  removeCookie('_fbc');
  stripMarketingParamsFromUrl();
}

export function clearMarketingTrackingIdentifiers(): void {
  clearStoredMarketingTrackingIdentifiers();
  clearPendingMarketingTracking();
}
