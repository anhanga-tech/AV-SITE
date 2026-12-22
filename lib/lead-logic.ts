import type { LeadTracking, LeadUtms } from '../types/leadCapture';
import { isRecord } from './type-guards';

const MIN_PHONE_DIGITS = 10;
const MAX_PHONE_DIGITS = 15;
// Hard cap on the raw phone string before any regex runs. A valid number is at
// most MAX_PHONE_DIGITS digits plus formatting (+, spaces, parens, dashes), so
// 64 is generous; anything beyond is malformed/abusive. Guarding here protects
// every caller (lead/contact/quiz/waitlist) at the shared chokepoint, so an
// unbounded body can't force regex work through the manually-validated handlers.
const MAX_PHONE_RAW_LENGTH = 64;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const KNOWN_TRACKING_KEYS = new Set([
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
    'cid',
    'sid',
    'gclid',
    'fbclid',
    'msclkid',
    'ttclid',
    'wbraid',
    'gbraid',
    'fbc',
    'fbp',
]);

/**
 * Sanitize strings to prevent XSS and remove leading/trailing whitespace.
 * Includes a maximum length check to prevent DoS via excessive regex execution.
 */
export function maskEmail(email: string): string {
    const [localPart, domainPart] = email.split('@');
    if (!domainPart) return 'hidden';
    const firstChar = localPart?.trim().charAt(0) || '*';
    return `${firstChar}***@${domainPart}`;
}

export function maskPhone(phone: string): string {
    const trimmed = phone.trim();
    if (trimmed.length <= 6) return '***';
    return `${trimmed.slice(0, 3)}***${trimmed.slice(-3)}`;
}

export function maskName(name: string): string {
    const trimmed = name.trim();
    if (trimmed.length === 0) return '***';
    return `${trimmed.charAt(0)}***`;
}

export function cleanString(value: unknown): string {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    const truncated = trimmed.length > 10000 ? trimmed.substring(0, 10000) : trimmed;
    return truncated.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function isValidEmail(value: string): boolean {
    return EMAIL_REGEX.test(value.trim());
}

/**
 * Splits a single "full name" field into first/last name, preserving an
 * explicit last name when one is provided. Several forms collapsed the
 * nome+sobrenome pair into one field to cut friction, so a full name typed
 * there ("João Silva") would otherwise drop everything past the first token
 * before reaching the CRM. Falls back to the remaining tokens as the last name.
 */
export function splitFullName(
    fullName: string,
    explicitLastName = '',
): { firstName: string; lastName: string } {
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    const firstName = parts[0] ?? '';
    const lastName = explicitLastName.trim() || parts.slice(1).join(' ');
    return { firstName, lastName };
}

/**
 * Normalizes a string or returns null if empty.
 * Includes a maximum length check to prevent DoS via excessive regex execution.
 */
export function normalizeNullable(value: unknown, maxLength = 255): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const truncated = trimmed.length > 10000 ? trimmed.substring(0, 10000) : trimmed;
    const sanitized = truncated.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (sanitized.length <= maxLength) return sanitized;
    let cut = sanitized.substring(0, maxLength);
    const lastAmp = cut.lastIndexOf('&');
    if (lastAmp !== -1 && !cut.includes(';', lastAmp)) {
        cut = cut.substring(0, lastAmp);
    }
    return cut;
}

export function normalizeWhatsappNumber(value: unknown, defaultCountryCode = '+55'): string | null {
    if (typeof value !== 'string') return null;
    // Reject implausibly long input before running any regex passes over it.
    if (value.length > MAX_PHONE_RAW_LENGTH) return null;

    const trimmed = value.trim();
    if (!trimmed) return null;

    const countryDigits = defaultCountryCode.replace(/\D/g, '');
    if (!countryDigits) return null;

    const sanitized = trimmed.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const digits = sanitized.replace(/\D/g, '');
    if (!digits) return null;

    const explicitCountry = sanitized.startsWith('+');
    // O DDD 55 também é o DDI brasileiro. Sem "+", 10 ou 11 dígitos já
    // representam o número nacional completo, inclusive quando começa por 55.
    if (!explicitCountry && countryDigits === '55' && (digits.length === 10 || digits.length === 11)) {
        return `+55${digits}`;
    }

    const normalizedDigits = explicitCountry
        ? digits
        : digits.startsWith(countryDigits)
            ? digits
            : `${countryDigits}${digits}`;

    if (normalizedDigits.startsWith('55') && normalizedDigits.length !== 12 && normalizedDigits.length !== 13) {
        return null;
    }

    if (normalizedDigits.length < MIN_PHONE_DIGITS || normalizedDigits.length > MAX_PHONE_DIGITS) {
        return null;
    }

    return `+${normalizedDigits}`;
}

/**
 * Normalizes UTM parameters.
 */
export function normalizeUtms(value: unknown): LeadUtms {
    const source = isRecord(value) ? value : {};

    return {
        utm_source: normalizeNullable(source.utm_source),
        utm_medium: normalizeNullable(source.utm_medium),
        utm_campaign: normalizeNullable(source.utm_campaign),
        utm_term: normalizeNullable(source.utm_term),
        utm_content: normalizeNullable(source.utm_content),
    };
}

function toRecord(value: unknown): Record<string, unknown> {
    return isRecord(value) ? value : {};
}

function sanitizeTrackingKey(key: string): string {
    return key.trim().replace(/</g, '&lt;').replace(/>/g, '&gt;').substring(0, 64);
}

const MAX_TRACKING_EXTRAS = 15;

function normalizeTrackingExtras(source: Record<string, unknown>): Record<string, string> | undefined {
    const extrasInput = toRecord(source.extras);
    const extras: Record<string, string> = {};

    // Returns false once the cap is reached so callers can stop iterating over
    // an attacker-supplied object with an unbounded number of keys.
    const appendExtra = (key: string, raw: unknown): boolean => {
        if (Object.keys(extras).length >= MAX_TRACKING_EXTRAS) return false;

        const normalized = normalizeNullable(raw);
        if (normalized) {
            extras[sanitizeTrackingKey(key)] = normalized;
        }

        return true;
    };

    for (const [key, raw] of Object.entries(extrasInput)) {
        if (!appendExtra(key, raw)) break;
    }

    for (const [key, raw] of Object.entries(source)) {
        if (key === 'extras' || KNOWN_TRACKING_KEYS.has(key)) continue;
        if (!appendExtra(key, raw)) break;
    }

    return Object.keys(extras).length > 0 ? extras : undefined;
}

/**
 * Normalizes tracking parameters.
 */
export function normalizeTracking(value: unknown, utms: LeadUtms): LeadTracking {
    const source = toRecord(value);

    return {
        utm_source: normalizeNullable(source.utm_source) ?? utms.utm_source,
        utm_medium: normalizeNullable(source.utm_medium) ?? utms.utm_medium,
        utm_campaign: normalizeNullable(source.utm_campaign) ?? utms.utm_campaign,
        utm_term: normalizeNullable(source.utm_term) ?? utms.utm_term,
        utm_content: normalizeNullable(source.utm_content) ?? utms.utm_content,
        cid: normalizeNullable(source.cid),
        sid: normalizeNullable(source.sid),
        gclid: normalizeNullable(source.gclid),
        fbclid: normalizeNullable(source.fbclid),
        msclkid: normalizeNullable(source.msclkid),
        ttclid: normalizeNullable(source.ttclid),
        wbraid: normalizeNullable(source.wbraid),
        gbraid: normalizeNullable(source.gbraid),
        fbc: normalizeNullable(source.fbc),
        fbp: normalizeNullable(source.fbp),
        extras: normalizeTrackingExtras(source),
    };
}
