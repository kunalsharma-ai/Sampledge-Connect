import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFormatters } from './format.js';
import { installRegion, onRegionChange, setRegion } from './region.js';

const at = new Date(2026, 11, 3, 15, 5, 9);
const noon = new Date(2026, 11, 3, 0, 5);
const plainDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'short' }).format(at);
const plainString = at.toLocaleString();
const plainNumber = (1234567.5).toLocaleString();
installRegion();
installRegion();
/** Made before anyone chose anything, as the module-level ones in the apps are. */
const early = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

afterEach(() => setRegion({}));

describe('times, dates and numbers the way someone chose', () => {
  it('changes nothing until something is chosen', () => {
    expect(new Intl.DateTimeFormat(undefined, { dateStyle: 'short' }).format(at)).toBe(plainDate);
    expect(at.toLocaleString()).toBe(plainString);
    expect((1234567.5).toLocaleString()).toBe(plainNumber);
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBeTruthy();
    expect(new Intl.DateTimeFormat() instanceof Intl.DateTimeFormat).toBe(true);
  });

  it('12 or 24 hours, also in formatters made earlier', () => {
    setRegion({ clock: '24h' });
    expect(early.format(at)).toBe('15:05');
    expect(early.format(noon)).toBe('00:05');
    expect([at].map(early.format)).toEqual(['15:05']);
    expect(at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })).toBe('15:05');
    // Asking for 12 hours in code gives way to the person's own choice.
    expect(at.toLocaleTimeString(undefined, { timeStyle: 'short', hour12: true })).toBe('15:05');
    setRegion({ clock: '12h' });
    expect(early.format(at)).toMatch(/^3:05\sPM$/i);
    expect(early.format(noon)).toMatch(/^12:05\sAM$/i);
  });

  it('orders all-number dates and leaves month names to the language', () => {
    setRegion({ dateOrder: 'dmy' });
    expect(at.toLocaleDateString()).toBe('3/12/2026');
    setRegion({ dateOrder: 'mdy' });
    expect(at.toLocaleDateString()).toBe('12/3/2026');
    setRegion({ dateOrder: 'ymd' });
    expect(at.toLocaleDateString()).toBe('2026-12-03');
    expect(at.toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' })).toBe('12-03');
    expect(at.toLocaleString()).toContain('2026-12-03, ');
    expect(at.toLocaleDateString(undefined, { month: 'long' })).toBe('December');
    expect(at.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })).toMatch(/Dec/);
  });

  it('groups numbers, money and percentages', () => {
    const n = 1234567.5;
    setRegion({ numbers: 'indian' });
    expect(n.toLocaleString()).toBe('12,34,567.5');
    expect(new Intl.NumberFormat(undefined, { style: 'currency', currency: 'INR' }).format(n)).toBe(
      '₹12,34,567.50',
    );
    setRegion({ numbers: 'dot' });
    expect(n.toLocaleString()).toBe('1.234.567,5');
    setRegion({ numbers: 'space' });
    expect(n.toLocaleString()).toMatch(/^1\s234\s567,5$/);
    // Words belong to the language.
    expect(new Intl.NumberFormat(undefined, { notation: 'compact' }).format(1200)).toBe('1.2K');
  });

  it('never touches a format that names its own locale, except the app’s own', () => {
    setRegion({ clock: '24h', dateOrder: 'dmy', numbers: 'dot' });
    expect(at.toLocaleDateString('en-CA')).toBe('2026-12-03');
    expect((1234.5).toLocaleString('en-US')).toBe('1,234.5');
    expect(createFormatters('en-AU').time(at)).toBe('15:05');
    expect(createFormatters('en-AU').number(1234.5)).toBe('1.234,5');
  });

  it('tells screens once per real change', () => {
    const heard = vi.fn();
    const off = onRegionChange(heard);
    setRegion({ clock: '24h' });
    setRegion({ clock: '24h', dateOrder: null });
    expect(heard).toHaveBeenCalledTimes(1);
    off();
  });
});
