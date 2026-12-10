import { describe, expect, it } from 'vitest';
import { countryOf } from './countries.js';

describe('countryOf', () => {
  it('reads the country from the end of a location', () => {
    expect(countryOf('Pune, Maharashtra, India')).toEqual({
      code: 'IN',
      name: 'India',
      city: 'Pune',
    });
    expect(countryOf('London, UK')).toMatchObject({ code: 'GB', city: 'London' });
    expect(countryOf('Germany')).toMatchObject({ code: 'DE', city: null });
    expect(countryOf('new york')).toMatchObject({ code: 'US', city: 'New York' });
    expect(countryOf('Dubai - UAE')).toMatchObject({ code: 'AE' });
  });
  it('returns null when it cannot tell', () => {
    expect(countryOf('Somewhere nice')).toBeNull();
    expect(countryOf('')).toBeNull();
  });
});
