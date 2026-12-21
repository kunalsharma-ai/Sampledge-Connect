import { describe, expect, it } from 'vitest';
import {
  inInboxFilter,
  isUnreadMessage,
  messageReadAction,
  personalReadCursor,
  unreadDivider,
  unreadDividerLabel,
  unreadFromAfterRead,
} from './chat-spaces.js';

const me = 'u-me';
const msg = (seq: number | null, senderId = 'u-ravi', extra: Record<string, unknown> = {}) => ({
  clientMessageId: `c${seq}`,
  senderId,
  serverSequence: seq,
  ...extra,
});

describe('read / unread (docs/read-unread.md)', () => {
  it('a manual mark only ever lowers the personal cursor, never the receipt', () => {
    expect(personalReadCursor(10)).toBe(10);
    expect(personalReadCursor(10, null)).toBe(10);
    expect(personalReadCursor(10, 4)).toBe(3);
    // A mark ahead of what you've read leaves the real unread part as it is.
    expect(personalReadCursor(3, 9)).toBe(3);
  });

  it('counts only other people’s confirmed, undeleted messages past the cursor', () => {
    expect(isUnreadMessage(msg(5), me, 4)).toBe(true);
    expect(isUnreadMessage(msg(5), me, 5)).toBe(false);
    expect(isUnreadMessage(msg(5, me), me, 0)).toBe(false);
    expect(isUnreadMessage(msg(null), me, 0)).toBe(false);
    expect(isUnreadMessage(msg(6, 'u-ravi', { deletedAt: '2026-12-21T00:00:00Z' }), me, 0)).toBe(
      false,
    );
  });

  it('puts the divider above the first unread message from someone else', () => {
    const list = [msg(1), msg(2, me), msg(3), msg(4, me), msg(5)];
    expect(unreadDivider(list, me, 2)).toEqual({ beforeId: 'c3', count: 2 });
    expect(unreadDivider(list, me, 5)).toBeNull();
    expect(unreadDividerLabel(1)).toBe('1 unread message');
    expect(unreadDividerLabel(4)).toBe('4 unread messages');
  });

  it('offers Mark as unread on read messages and Mark as read on unread ones', () => {
    expect(messageReadAction(msg(3), me, 5)).toBe('unread');
    expect(messageReadAction(msg(6), me, 5)).toBe('read');
    expect(messageReadAction(msg(6, me), me, 0)).toBeNull();
    expect(messageReadAction(msg(null), me, 0)).toBeNull();
    expect(messageReadAction(msg(6, 'u-ravi', { messageType: 'system' }), me, 0)).toBeNull();
  });

  it('Mark as read on one message moves the unread part to the next message from others', () => {
    const list = [msg(1), msg(2), msg(3, me), msg(4)];
    expect(unreadFromAfterRead(list, me, 2)).toBe(4);
    expect(unreadFromAfterRead(list, me, 4)).toBeNull();
  });

  it('Read and Personal filters', () => {
    const base = { myRole: 'member', lastMessageAt: null, createdAt: '2026-12-21T00:00:00Z' };
    const dm = { ...base, kind: 'dm' };
    const group = { ...base, kind: 'group' };
    const marked = { ...dm, myMarkedUnreadAt: '2026-12-21T00:00:00Z' };
    expect(inInboxFilter(dm, 'internal', 'read', 0)).toBe(true);
    expect(inInboxFilter(dm, 'internal', 'read', 2)).toBe(false);
    expect(inInboxFilter(marked, 'internal', 'read', 0)).toBe(false);
    expect(inInboxFilter(marked, 'internal', 'unread', 0)).toBe(true);
    expect(inInboxFilter(dm, 'internal', 'personal', 0)).toBe(true);
    expect(inInboxFilter(group, 'internal', 'personal', 0)).toBe(false);
    expect(inInboxFilter({ ...base, kind: 'personal' }, 'internal', 'personal', 0)).toBe(false);
  });
});
