import { afterEach, describe, expect, it } from 'vitest';
import { forgetTab, hrefPath, lastTab, rememberTab, tabAbove, tabOf } from './tabs';

afterEach(forgetTab);

describe('where Back leads on the phone', () => {
  it('goes from a chat to the chats, never to Home or My Space', () => {
    expect(tabOf('/conversation/abc')).toBe('/messages');
    expect(tabOf('/conversation/[id]')).toBe('/messages');
    expect(tabOf('/(tabs)/messages')).toBe('/messages');
    expect(tabAbove('/messages')).toBe('/connect');
  });

  it('puts every other screen under the tab it is listed in', () => {
    expect(tabOf('/call-records/1')).toBe('/calls');
    expect(tabOf('/posts/1')).toBe('/');
    expect(tabOf('/settings/devices')).toBe('/profile');
    expect(tabOf('/network/status/mine')).toBe('/people');
    expect(tabOf('/task/1')).toBe('/connect');
    expect(tabOf('/(tabs)/people')).toBe('/people');
  });

  it('leaves the app only from Home', () => {
    expect(tabAbove('/')).toBeNull();
    expect(tabAbove('/connect')).toBe('/');
    expect(tabAbove('/activity')).toBe('/');
  });

  it('remembers the last tab, not the screens above it', () => {
    rememberTab('/messages');
    rememberTab('/conversation/abc');
    expect(lastTab()).toBe('/messages');
    expect(hrefPath({ pathname: '/task/[id]', params: { id: '1' } })).toBe('/task/[id]');
  });
});
