import { z } from 'zod';
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/min';
import { COUNTRY_NAMES } from './country-names.js';

/**
 * Countries and international phone numbers, from libphonenumber-js (Google's libphonenumber
 * metadata, updated with every release). Shared by the API, web and mobile so a number that a
 * client accepts is one the server accepts too.
 */
export interface Country {
  /** ISO 3166-1 alpha-2, e.g. "IN". */
  code: string;
  name: string;
  /** International calling code with the plus, e.g. "+91". */
  dialCode: string;
  /** Regional-indicator emoji flag, e.g. "🇮🇳" (native apps; the web draws SVG flags). */
  flag: string;
}

/** Emoji flag for an ISO 3166-1 alpha-2 code. */
export function flagEmoji(code: string): string {
  const c = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return '';
  return String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

let cached: Country[] | null = null;
/** Every country and territory with a calling code, sorted by name. */
export function listCountries(): Country[] {
  if (cached) return cached;
  cached = getCountries()
    .map((code) => ({
      code,
      name: COUNTRY_NAMES[code] ?? code,
      dialCode: `+${getCountryCallingCode(code)}`,
      flag: flagEmoji(code),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return cached;
}

export function isCountryCode(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Z]{2}$/.test(code) && isSupportedCountry(code);
}

export function countryByCode(code: string | null | undefined): Country | null {
  if (!code) return null;
  const c = code.toUpperCase();
  return listCountries().find((x) => x.code === c) ?? null;
}

/**
 * Search by name, ISO code or calling code ("ind", "IN", "+91", "91", "uae").
 * Exact code and calling-code matches come first, then names that start with the query.
 */
export function searchCountries(query: string): Country[] {
  const all = listCountries();
  const q = query.trim().toLowerCase();
  if (!q) return all;
  const digits = q.replace(/^\+/, '');
  const score = (c: Country) => {
    const name = c.name.toLowerCase();
    if (c.code.toLowerCase() === q) return 0;
    if (/^\d+$/.test(digits) && c.dialCode === `+${digits}`) return 1;
    if (name.startsWith(q)) return 2;
    if (name.split(/[\s(),-]+/).some((w) => w.startsWith(q))) return 3;
    if (/^\d+$/.test(digits) && c.dialCode.slice(1).startsWith(digits)) return 4;
    if (name.includes(q)) return 5;
    if (acronym(c.name) === q) return 2;
    return -1;
  };
  return all
    .map((c) => [c, score(c)] as const)
    .filter(([, s]) => s >= 0)
    .sort(
      (a, b) =>
        a[1] - b[1] ||
        Number(MAIN_FOR_CODE.has(b[0].code)) - Number(MAIN_FOR_CODE.has(a[0].code)) ||
        a[0].name.localeCompare(b[0].name, 'en'),
    )
    .map(([c]) => c);
}

/** Main country for calling codes that several regions share (+1, +44, +7, ...). */
const MAIN_FOR_CODE = new Set([
  'US',
  'GB',
  'RU',
  'AU',
  'NO',
  'MA',
  'GP',
  'RE',
  'CW',
  'FI',
  'SH',
  'IT',
]);

function acronym(name: string) {
  return name
    .split(/\s+/)
    .filter((w) => /^[A-Z]/.test(w))
    .map((w) => w[0]!.toLowerCase())
    .join('');
}

/** Best first guess for the country picker from a BCP 47 locale such as "en-IN". */
export function countryFromLocale(locale: string | null | undefined, fallback = 'US'): string {
  const m = /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(locale ?? '');
  const c = m?.[1]?.toUpperCase();
  return c && isCountryCode(c) ? c : fallback;
}

export interface PhoneCheck {
  /** Nothing typed yet. */
  empty: boolean;
  /** A real, dialable number for that country (length and number ranges checked). */
  valid: boolean;
  /** Plausible length so far, used to keep quiet while the person is still typing. */
  possible: boolean;
  /** "+919876543210" when valid. */
  e164: string | null;
  /** "+91 98765 43210" when valid. */
  international: string | null;
  /** The country the number belongs to (may differ from the picker if they typed "+44 ..."). */
  country: string | null;
}

/** Check a number typed with the country picker set to `country`. */
export function checkPhone(input: string, country: string): PhoneCheck {
  const raw = input.trim();
  if (!/\d/.test(raw))
    return {
      empty: true,
      valid: false,
      possible: false,
      e164: null,
      international: null,
      country: null,
    };
  const p = parsePhoneNumberFromString(
    raw,
    isCountryCode(country) ? (country as CountryCode) : undefined,
  );
  const valid = !!p?.isValid();
  return {
    empty: false,
    valid,
    possible: !!p?.isPossible(),
    e164: valid ? p!.number : null,
    international: valid ? p!.formatInternational() : null,
    country: p?.country ?? null,
  };
}

/** Format while typing ("9876543210" -> "98765 43210" for India). */
export function formatPhoneAsYouType(input: string, country: string): string {
  if (!isCountryCode(country)) return input;
  return new AsYouType(country as CountryCode).input(input);
}

/** "+919876543210" -> "+91 98765 43210"; returns the input unchanged if it isn't a valid number. */
export function formatPhoneInternational(e164: string | null | undefined): string {
  if (!e164) return '';
  const p = parsePhoneNumberFromString(e164);
  return p?.isValid() ? p.formatInternational() : e164;
}

/** Split a stored E.164 number back into picker country + national number for editing. */
export function splitPhone(e164: string | null | undefined): {
  country: string | null;
  national: string;
} {
  if (!e164) return { country: null, national: '' };
  const p = parsePhoneNumberFromString(e164);
  if (!p) return { country: null, national: e164 };
  return { country: p.country ?? null, national: p.formatNational() };
}

export const CountryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isCountryCode, 'Unknown country');

/** A valid international number in E.164 form ("+919876543210"). */
export const PhoneE164Schema = z
  .string()
  .trim()
  .max(32)
  .refine((v) => checkPhone(v, '').valid && v.startsWith('+'), 'Enter a valid phone number')
  .transform((v) => checkPhone(v, '').e164!);

/**
 * Any way of writing a number ("+91 98765-43210", "098765 43210", "(415) 555-0100") as E.164, or
 * null when it isn't a real number. `country` is used for numbers typed without a country code.
 */
export function toE164(raw: string | null | undefined, country?: string | null): string | null {
  if (!raw || !/\d/.test(raw)) return null;
  const s = raw.trim().replace(/^00(?=[1-9])/, '+');
  const p = parsePhoneNumberFromString(
    s,
    country && isCountryCode(country) ? (country as CountryCode) : undefined,
  );
  // Possible (right length for the country) is enough: number ranges change faster than apps
  // update, and reserved test ranges (07700 900xxx in the UK) are still real-looking numbers.
  return p && (p.isValid() || p.isPossible()) ? p.number : null;
}

/** Digits only ("+91 98765 43210" -> "919876543210"), for matching what someone typed. */
export function phoneDigits(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\D/g, '');
}
