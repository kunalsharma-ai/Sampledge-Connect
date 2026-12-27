import { afterEach, describe, expect, it } from 'vitest';
import { otherAppOf, setCompanyApps } from './company-apps';

afterEach(() => setCompanyApps({}, null));

describe('the Samp apps of a company', () => {
  it('names the app of someone who uses another one than me', () => {
    setCompanyApps({ me: ['sampforce'], a: ['sampbidx'], b: ['sampbidx', 'sampforce'] }, 'me');
    expect(otherAppOf('a')).toBe('sampbidx');
    expect(otherAppOf('b')).toBeNull();
    expect(otherAppOf('stranger')).toBeNull();
  });

  it('says nothing while the company uses one app', () => {
    setCompanyApps({}, 'me');
    expect(otherAppOf('a')).toBeNull();
    setCompanyApps(undefined, 'me'); // a server from before this
    expect(otherAppOf('a')).toBeNull();
  });
});
