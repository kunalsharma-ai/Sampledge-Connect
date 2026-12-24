import { personal } from './region.js';

/**
 * Dates, times, numbers and money written the way the chosen language writes them, using the
 * device's region where it matches (English in India → 12,34,567 and 10/12/2026).
 */
export interface Formatters {
  /** 10 Dec 2026 (style 'medium'), 10/12/2026 ('short'), Thursday 10 December 2026 ('full'). */
  date(d: Date | number | string, style?: 'short' | 'medium' | 'long' | 'full'): string;
  /** 3:41 pm, 15:41, 下午3:41 … */
  time(d: Date | number | string): string;
  dateTime(d: Date | number | string): string;
  /** Thu, Mon … */
  weekday(d: Date | number | string, style?: 'short' | 'long'): string;
  /** Thursday, 10 December (headers such as the home greeting). */
  dayMonth(d: Date | number | string): string;
  /** "5 minutes ago", "in 2 days", "yesterday". */
  relative(d: Date | number | string, now?: Date | number): string;
  number(n: number, opts?: Intl.NumberFormatOptions): string;
  /** 1.2K, 3.4M (or 1.2 हज़ार, 3.4万 …). */
  compact(n: number): string;
  percent(fraction: number): string;
  currency(amount: number, currency: string): string;
  /** "Asha, Ravi and Meera". */
  list(items: string[], type?: 'conjunction' | 'disjunction'): string;
  /** 1:05:09 or 4:07, for durations in seconds. */
  duration(seconds: number): string;
}

const toDate = (d: Date | number | string) => (d instanceof Date ? d : new Date(d));

function safe<T>(make: (l: string) => T, locale: string): T {
  try {
    return make(locale);
  } catch {
    return make('en');
  }
}

export function createFormatters(locale: string): Formatters {
  const cache = new Map<string, unknown>();
  const memo = <T>(key: string, make: (l: string) => T): T => {
    let v = cache.get(key) as T | undefined;
    if (!v) {
      v = safe(make, locale);
      cache.set(key, v);
    }
    return v;
  };
  const dtf = (key: string, o: Intl.DateTimeFormatOptions) =>
    memo(`d:${key}`, (l) => new Intl.DateTimeFormat(l, personal(o)));
  const nf = (key: string, o?: Intl.NumberFormatOptions) =>
    memo(`n:${key}`, (l) => new Intl.NumberFormat(l, personal(o)));

  return {
    date: (d, style = 'medium') => dtf(`date-${style}`, { dateStyle: style }).format(toDate(d)),
    time: (d) => dtf('time', { timeStyle: 'short' }).format(toDate(d)),
    dateTime: (d) => dtf('dt', { dateStyle: 'medium', timeStyle: 'short' }).format(toDate(d)),
    weekday: (d, style = 'short') => dtf(`wd-${style}`, { weekday: style }).format(toDate(d)),
    dayMonth: (d) =>
      dtf('daymonth', { weekday: 'long', day: 'numeric', month: 'long' }).format(toDate(d)),
    relative: (d, now = Date.now()) => {
      const rtf = memo('rel', (l) => new Intl.RelativeTimeFormat(l, { numeric: 'auto' }));
      const diff = (toDate(d).getTime() - (now instanceof Date ? now.getTime() : now)) / 1000;
      const abs = Math.abs(diff);
      if (abs < 45) return rtf.format(0, 'second');
      if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
      if (abs < 86_400) return rtf.format(Math.round(diff / 3600), 'hour');
      if (abs < 7 * 86_400) return rtf.format(Math.round(diff / 86_400), 'day');
      if (abs < 30 * 86_400) return rtf.format(Math.round(diff / (7 * 86_400)), 'week');
      if (abs < 365 * 86_400) return rtf.format(Math.round(diff / (30 * 86_400)), 'month');
      return rtf.format(Math.round(diff / (365 * 86_400)), 'year');
    },
    number: (n, opts) => (opts ? nf(JSON.stringify(opts), opts) : nf('plain')).format(n),
    compact: (n) => nf('compact', { notation: 'compact', maximumFractionDigits: 1 }).format(n),
    percent: (f) => nf('pct', { style: 'percent', maximumFractionDigits: 1 }).format(f),
    currency: (amount, currency) =>
      nf(`cur-${currency}`, { style: 'currency', currency }).format(amount),
    list: (items, type = 'conjunction') =>
      memo(`list-${type}`, (l) => new Intl.ListFormat(l, { type })).format(items),
    duration: (seconds) => {
      const s = Math.max(0, Math.round(seconds));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = s % 60;
      const two = nf('2d', { minimumIntegerDigits: 2, useGrouping: false });
      const one = nf('1d', { useGrouping: false });
      return h
        ? `${one.format(h)}:${two.format(m)}:${two.format(sec)}`
        : `${one.format(m)}:${two.format(sec)}`;
    },
  };
}

/**
 * The Intl locale for a language: the device's own tag when it is the same language (so
 * English in India formats like India), else the language code.
 */
export function intlLocaleFor(language: string, deviceLocales: readonly string[] = []): string {
  const base = language.split('-')[0]!.toLowerCase();
  for (const raw of deviceLocales) {
    const tag = raw.replace('_', '-');
    if (tag.toLowerCase() === language.toLowerCase()) return tag;
    if (!language.includes('-') && tag.split('-')[0]!.toLowerCase() === base) {
      try {
        return Intl.getCanonicalLocales(tag)[0] ?? language;
      } catch {
        return language;
      }
    }
  }
  return language;
}
