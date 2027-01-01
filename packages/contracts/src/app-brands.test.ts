import { describe, expect, it } from 'vitest';
import {
  SAMP_APP_BRANDS,
  SAMP_APP_KEYS,
  SEEDED_APPLICATIONS,
  INTEGRATION_CATALOG,
  sampAppAssets,
  sampAppKey,
  usesOfficialLogo,
} from './index.js';

describe('Sampledge app brands', () => {
  it('recognises every spelling used around the app', () => {
    expect(sampAppKey('SampForce')).toBe('sampforce');
    expect(sampAppKey('sampforce.calendar')).toBe('sampforce');
    expect(sampAppKey('Samptrek')).toBe('samptrek');
    expect(sampAppKey('SampTrek-E')).toBe('samptrek');
    expect(sampAppKey('SampBidX')).toBe('sampbidx');
    expect(sampAppKey('sampledge.sampcode')).toBe('sampcode');
    expect(sampAppKey('/apps/sampcrew.svg')).toBe('sampcrew');
    expect(sampAppKey('Talk2Tax')).toBe('talk2tax');
    expect(sampAppKey('Samp360 DIY')).toBe('samp360diy');
    expect(sampAppKey('samp360')).toBe('samp360diy');
    expect(sampAppKey('/apps/samp360diy/icon.svg')).toBe('samp360diy');
    expect(sampAppKey('MADP')).toBe('madp');
    expect(sampAppKey('/apps/madp/icon.svg')).toBe('madp');
    expect(sampAppKey('SampBuzz')).toBe('sampbuzz');
    expect(sampAppKey('Nomad Planner')).toBeNull();
    expect(sampAppKey('SampConnect')).toBeNull();
    expect(sampAppKey('Slack')).toBeNull();
    expect(sampAppKey(null)).toBeNull();
  });

  it('has a brand for every key and every seeded app but SampConnect', () => {
    for (const k of SAMP_APP_KEYS) expect(SAMP_APP_BRANDS[k].key).toBe(k);
    const seeded = SEEDED_APPLICATIONS.filter((a) => a.seedKey !== 'sampconnect');
    for (const a of seeded) expect(sampAppKey(a.seedKey)).toBe(a.seedKey);
  });

  it('points at the official files and keeps uploaded logos', () => {
    expect(sampAppAssets('sampforce').logo.dark).toBe('/apps/sampforce/logo-dark.svg');
    expect(INTEGRATION_CATALOG.find((e) => e.name === 'SampForce')?.brand.logo).toBe(
      sampAppAssets('sampforce').logo.dark,
    );
    expect(usesOfficialLogo('/apps/sampforce.svg')).toBe(true);
    expect(usesOfficialLogo(null)).toBe(true);
    expect(usesOfficialLogo('data:image/png;base64,AAAA')).toBe(false);
    expect(usesOfficialLogo('https://cdn.example.com/x.png')).toBe(false);
  });
});
