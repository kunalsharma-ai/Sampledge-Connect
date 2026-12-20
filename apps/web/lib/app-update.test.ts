import { describe, expect, it } from 'vitest';
import { isNewBuild } from './app-update';

describe('isNewBuild', () => {
  it('only a different real build counts', () => {
    expect(isNewBuild('a1', 'b2')).toBe(true);
    expect(isNewBuild('a1', 'a1')).toBe(false);
    expect(isNewBuild(null, 'b2')).toBe(false);
    expect(isNewBuild('a1', null)).toBe(false);
    expect(isNewBuild('a1', 'development')).toBe(false);
  });
});
