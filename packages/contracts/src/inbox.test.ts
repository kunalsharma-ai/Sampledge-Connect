import { describe, expect, it } from 'vitest';
import { compareInbox, inInboxFilter, type InboxRowLike } from './chat-spaces.js';

const row = (over: Partial<InboxRowLike> & { id: string }): InboxRowLike & { id: string } => ({
  kind: 'dm',
  myRole: 'member',
  lastMessageAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  ...over,
});

describe('unified inbox order (docs/unified-app.md)', () => {
  it('puts pinned chats first, then every chat and group by its latest message', () => {
    const rows = [
      row({ id: 'old-dm', lastMessageAt: '2026-12-10T09:00:00.000Z' }),
      row({ id: 'busy-group', kind: 'group', lastMessageAt: '2026-12-16T10:00:00.000Z' }),
      row({ id: 'channel', kind: 'channel_public', lastMessageAt: '2026-12-15T10:00:00.000Z' }),
      row({
        id: 'pinned-old',
        lastMessageAt: '2026-11-01T09:00:00.000Z',
        myPinnedAt: '2026-12-01T09:00:00.000Z',
      }),
      row({
        id: 'pinned-new',
        lastMessageAt: '2026-11-02T09:00:00.000Z',
        myPinnedAt: '2026-12-02T09:00:00.000Z',
      }),
      row({ id: 'never', createdAt: '2026-12-12T00:00:00.000Z' }),
    ];
    expect(rows.sort(compareInbox).map((r) => r.id)).toEqual([
      'pinned-new',
      'pinned-old',
      'busy-group',
      'channel',
      'never',
      'old-dm',
    ]);
  });

  it('filters by origin, pins, mutes and archive', () => {
    const dm = row({ id: 'a' });
    const muted = row({ id: 'b', myNotifyLevel: 'none' });
    const archived = row({ id: 'c', myArchivedAt: '2026-12-01T00:00:00.000Z' });
    const pinned = row({ id: 'd', myPinnedAt: '2026-12-01T00:00:00.000Z' });
    const group = row({ id: 'e', kind: 'group' });
    expect(inInboxFilter(dm, 'external', 'external', 0)).toBe(true);
    expect(inInboxFilter(dm, 'internal', 'external', 0)).toBe(false);
    expect(inInboxFilter(dm, 'internal', 'internal', 0)).toBe(true);
    expect(inInboxFilter(muted, 'internal', 'muted', 0)).toBe(true);
    expect(inInboxFilter(dm, 'internal', 'muted', 0)).toBe(false);
    expect(inInboxFilter(pinned, 'internal', 'pinned', 0)).toBe(true);
    expect(inInboxFilter(group, 'external', 'groups', 0)).toBe(true);
    expect(inInboxFilter(dm, 'internal', 'unread', 2)).toBe(true);
    expect(inInboxFilter(archived, 'internal', 'all', 0)).toBe(false);
    expect(inInboxFilter(archived, 'internal', 'archived', 0)).toBe(true);
  });
});
