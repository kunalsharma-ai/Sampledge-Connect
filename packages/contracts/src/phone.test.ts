import { describe, expect, it } from 'vitest';
import {
  PhoneE164Schema,
  checkPhone,
  countryByCode,
  countryFromLocale,
  flagEmoji,
  formatPhoneAsYouType,
  listCountries,
  searchCountries,
  splitPhone,
} from './phone.js';

describe('countries', () => {
  it('lists every region with name, ISO code, calling code and flag', () => {
    const all = listCountries();
    expect(all.length).toBeGreaterThan(240);
    expect(countryByCode('IN')).toEqual({ code: 'IN', name: 'India', dialCode: '+91', flag: '🇮🇳' });
    expect(countryByCode('us')?.dialCode).toBe('+1');
    expect(countryByCode('GB')?.name).toBe('United Kingdom');
    expect(countryByCode('AE')?.dialCode).toBe('+971');
    expect(countryByCode('CA')?.flag).toBe(flagEmoji('CA'));
    for (const c of all) {
      expect(c.code).toMatch(/^[A-Z]{2}$/);
      expect(c.dialCode).toMatch(/^\+\d{1,4}$/);
      expect(c.name.length).toBeGreaterThan(1);
    }
  });

  it('searches by name, code and calling code', () => {
    expect(searchCountries('ind')[0]?.code).toBe('IN');
    expect(searchCountries('IN')[0]?.code).toBe('IN');
    expect(searchCountries('+971')[0]?.code).toBe('AE');
    expect(searchCountries('1')[0]?.code).toBe('US');
    expect(searchCountries('44')[0]?.code).toBe('GB');
    expect(searchCountries('uae')[0]?.code).toBe('AE');
    expect(searchCountries('kingdom').map((c) => c.code)).toContain('GB');
    expect(searchCountries('zzzz')).toEqual([]);
  });

  it('guesses a country from the locale', () => {
    expect(countryFromLocale('en-IN')).toBe('IN');
    expect(countryFromLocale('en_GB')).toBe('GB');
    expect(countryFromLocale('en')).toBe('US');
    expect(countryFromLocale(undefined, 'IN')).toBe('IN');
  });
});

describe('phone numbers', () => {
  it('accepts real numbers and rejects wrong ones', () => {
    const ok = checkPhone('98765 43210', 'IN');
    expect(ok).toMatchObject({ valid: true, e164: '+919876543210', country: 'IN' });
    expect(checkPhone('12345', 'IN').valid).toBe(false);
    expect(checkPhone('', 'IN').empty).toBe(true);
    expect(checkPhone('+44 20 7946 0958', 'IN')).toMatchObject({ valid: true, country: 'GB' });
    expect(checkPhone('050 123 4567', 'AE').e164).toBe('+971501234567');
  });

  it('formats as you type and splits stored numbers', () => {
    expect(formatPhoneAsYouType('9876543210', 'IN')).toBe('098765 43210'.slice(1));
    expect(splitPhone('+919876543210')).toEqual({ country: 'IN', national: '098765 43210' });
    expect(splitPhone(null)).toEqual({ country: null, national: '' });
  });

  it('validates E.164 on the wire', () => {
    expect(PhoneE164Schema.parse(' +919876543210 ')).toBe('+919876543210');
    expect(PhoneE164Schema.safeParse('9876543210').success).toBe(false);
    expect(PhoneE164Schema.safeParse('+91123').success).toBe(false);
  });
});
