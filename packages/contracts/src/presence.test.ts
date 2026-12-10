import { describe, expect, it } from 'vitest';
import { formatLastSeen, presenceLine } from './presence.js';

const now = new Date(2026, 11, 10, 15, 0);
const at = (d: number, h: number, m: number, y = 2026, mo = 11) =>
  new Date(y, mo, d, h, m).toISOString();

describe('last seen', () => {
  it('reads like WhatsApp', () => {
    expect(formatLastSeen(at(10, 14, 52), now)).toBe('8 min ago');
    expect(formatLastSeen(at(10, 10, 45), now)).toMatch(/^today at 10:45/);
    expect(formatLastSeen(at(9, 20, 30), now)).toMatch(/^yesterday at 8:30/);
    expect(formatLastSeen(at(8, 18, 15), now)).toMatch(
      /^on 8 December at 6:15|^on December 8 at 6:15/,
    );
    expect(formatLastSeen(at(15, 14, 20, 2025, 10), now)).toMatch(/2025 at 2:20/);
  });
  it('never contradicts itself', () => {
    const base = { userId: 'u', inCall: false, lastSeenAt: null, activeAt: null };
    expect(presenceLine({ ...base, status: 'available' }, now)).toBe('Available now');
    expect(presenceLine({ ...base, status: 'busy', inCall: true }, now)).toBe('In a call');
    expect(presenceLine({ ...base, status: 'away', activeAt: at(10, 14, 48) }, now)).toBe(
      'Away · active 12 min ago',
    );
    expect(presenceLine({ ...base, status: 'offline', lastSeenAt: at(10, 10, 45) }, now)).toMatch(
      /^Offline · Last seen today at 10:45/,
    );
    expect(presenceLine({ ...base, status: null }, now)).toBeNull();
  });
});
