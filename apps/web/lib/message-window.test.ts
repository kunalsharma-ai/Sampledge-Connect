import { describe, expect, it } from 'vitest';
import { WINDOW_FIRST, WINDOW_STEP, hiddenCount, showOlder } from './message-window';

describe('the part of a chat that is drawn', () => {
  it('shows every message of a short chat', () => {
    expect(hiddenCount(0, null)).toBe(0);
    expect(hiddenCount(WINDOW_FIRST, null)).toBe(0);
  });
  it('starts a long chat at its newest messages and follows new ones', () => {
    expect(hiddenCount(4000, null)).toBe(4000 - WINDOW_FIRST);
    expect(hiddenCount(4001, null)).toBe(4001 - WINDOW_FIRST);
  });
  it('keeps the top still while you read older messages and new ones arrive', () => {
    expect(hiddenCount(4000, 3000)).toBe(3000);
    expect(hiddenCount(4005, 3000)).toBe(3000);
  });
  it('adds a page at a time until the first message', () => {
    expect(showOlder(100)).toBe(100 - WINDOW_STEP);
    expect(showOlder(10)).toBe(0);
  });
  it('reaches back to the unread line or a message being opened', () => {
    expect(hiddenCount(4000, null, [100])).toBe(92);
    expect(hiddenCount(4000, null, [3, -1])).toBe(0);
    expect(hiddenCount(4000, null, [-1])).toBe(4000 - WINDOW_FIRST);
  });
  it('never hides everything after messages are deleted', () => {
    expect(hiddenCount(20, 3000)).toBe(19);
  });
});
