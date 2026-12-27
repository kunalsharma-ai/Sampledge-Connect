import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ usePathname: () => '/' }));
vi.mock('../db/secureStorage', () => ({
  secureStorage: { get: async () => null, set: async () => undefined },
}));

const { sideOfPath } = await import('./menuSide');

describe('Work | Social on the phone (docs/navigation.md)', () => {
  it('maps screens to their side', () => {
    expect(sideOfPath('/vault')).toBe('work');
    expect(sideOfPath('/approvals')).toBe('work');
    expect(sideOfPath('/work-analytics')).toBe('work');
    expect(sideOfPath('/work-insights')).toBe('work');
    expect(sideOfPath('/insights')).toBe('social');
    expect(sideOfPath('/approval/1')).toBe('work');
    expect(sideOfPath('/calendar')).toBe('work');
    expect(sideOfPath('/team-status')).toBe('work');
    expect(sideOfPath('/posts/123')).toBe('social');
    expect(sideOfPath('/celebrations')).toBe('social');
    expect(sideOfPath('/network/communities')).toBe('social');
    expect(sideOfPath('/games')).toBe('social');
    // Business (docs/business.md): Business Inbox and CRM screens.
    expect(sideOfPath('/inbox')).toBe('business');
    expect(sideOfPath('/inbox/abc')).toBe('business');
    expect(sideOfPath('/business')).toBe('business');
    expect(sideOfPath('/business/contact/1')).toBe('business');
  });
  it('leaves shared screens on the open side', () => {
    expect(sideOfPath('/settings/appearance')).toBeNull();
    expect(sideOfPath('/profile')).toBeNull();
    expect(sideOfPath('/activity')).toBeNull();
    // Home, chats and calls are the same on both sides: reading them never flips the menu.
    expect(sideOfPath('/')).toBeNull();
    expect(sideOfPath('/messages')).toBeNull();
    expect(sideOfPath('/conversation/abc')).toBeNull();
    expect(sideOfPath('/calls')).toBeNull();
    expect(sideOfPath('/games/new')).toBeNull();
  });
});
