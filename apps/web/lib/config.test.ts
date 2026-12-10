import { describe, expect, it } from 'vitest';
import { toApiUrl } from './config';

describe('toApiUrl', () => {
  it('prefixes API paths with /api', () => {
    expect(toApiUrl('/v1/files/a/b?sig=1')).toBe('/api/v1/files/a/b?sig=1');
  });

  it('loads absolute API URLs from this page’s own address', () => {
    expect(toApiUrl('http://10.0.0.5/api/v1/files/a/b?exp=1&sig=x')).toBe(
      '/api/v1/files/a/b?exp=1&sig=x',
    );
    expect(toApiUrl('https://connect.example.com/api/v1/files/a')).toBe('/api/v1/files/a');
  });

  it('leaves other absolute URLs alone', () => {
    expect(toApiUrl('https://cdn.example.com/x.png')).toBe('https://cdn.example.com/x.png');
    expect(toApiUrl('https://cloud.example.com/apiary/x')).toBe(
      'https://cloud.example.com/apiary/x',
    );
  });
});
