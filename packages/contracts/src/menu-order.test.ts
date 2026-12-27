import { describe, expect, it } from 'vitest';
import { MenuOrderSchema, applyMenuOrder, moveItem, nextMenuOrder } from './menu-order.js';

const order = (items: string[], saved?: string[] | null) => applyMenuOrder(items, (x) => x, saved);

describe('menu order', () => {
  it('is the default until something is saved', () => {
    expect(order(['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(order(['a', 'b', 'c'], [])).toEqual(['a', 'b', 'c']);
  });

  it('puts a section added later next to the one it follows by default', () => {
    expect(order(['a', 'b', 'new', 'c'], ['c', 'b', 'a'])).toEqual(['c', 'b', 'new', 'a']);
    expect(order(['new', 'a', 'b'], ['b', 'a'])).toEqual(['new', 'b', 'a']);
  });

  it('ignores saved sections that are gone and repeats', () => {
    expect(order(['a', 'b'], ['gone', 'b', 'b', 'a'])).toEqual(['b', 'a']);
  });

  it('keeps the place of sections this device does not show', () => {
    expect(nextMenuOrder(['c', 'a'], ['a', 'phone-only', 'c'])).toEqual(['c', 'a', 'phone-only']);
    expect(nextMenuOrder(['b', 'a'], null)).toEqual(['b', 'a']);
  });

  it('moves one item and leaves the list alone at the ends', () => {
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });

  it('accepts only plain section ids', () => {
    expect(MenuOrderSchema.safeParse({ work: ['team-status'] }).success).toBe(true);
    expect(MenuOrderSchema.safeParse({ shortcuts: ['calls'] }).success).toBe(true);
    expect(MenuOrderSchema.safeParse({ work: ['<b>'] }).success).toBe(false);
    expect(MenuOrderSchema.safeParse({ other: ['a'] }).success).toBe(false);
  });
});
