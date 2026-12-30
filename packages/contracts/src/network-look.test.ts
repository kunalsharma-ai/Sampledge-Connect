import { describe, expect, it } from 'vitest';
import {
  NETWORK_VIEWS,
  NetworkLookSchema,
  UpdateNetworkProfileSchema,
  networkViewOf,
} from './network.js';

describe('the look of the Network', () => {
  it('starts with Spotlight and keeps every look', () => {
    expect(NetworkLookSchema.parse({})).toEqual({ view: 'spotlight', topics: [] });
    expect(NETWORK_VIEWS).toHaveLength(12);
    for (const view of NETWORK_VIEWS) {
      expect(NetworkLookSchema.parse({ view }).view).toBe(view);
      expect(UpdateNetworkProfileSchema.parse({ look: { view } }).look).toEqual({ view });
    }
  });

  it('still reads what was saved before, and what older apps send', () => {
    expect(NetworkLookSchema.parse({ view: 'grid' }).view).toBe('spotlight');
    expect(NetworkLookSchema.parse({ view: 'list' }).view).toBe('quick');
    expect(UpdateNetworkProfileSchema.parse({ look: { view: 'cards' } }).look?.view).toBe('split');
    expect(UpdateNetworkProfileSchema.safeParse({ look: { view: 'wall' } }).success).toBe(false);
  });

  it('choosing topics does not touch the look', () => {
    expect(UpdateNetworkProfileSchema.parse({ look: { topics: ['Travel'] } }).look).toEqual({
      topics: ['Travel'],
    });
  });

  it('a word nobody knows is the first look', () => {
    expect(networkViewOf('orbit')).toBe('orbit');
    expect(networkViewOf('cards')).toBe('split');
    for (const v of ['wall', null, undefined, 7]) expect(networkViewOf(v)).toBe('spotlight');
  });
});
