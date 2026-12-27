import type { DateOrder, NumberStyle, RegionChoice } from '@sampledge/contracts';

/**
 * Someone's own choices for times, dates and numbers (Settings → Appearance), applied to every
 * screen from one place. The apps format through `Intl` and `toLocale…String` with no locale,
 * meaning "the way this person reads it"; `installRegion` makes that include their choices.
 *
 * - Nothing changes until something is chosen: each call then gives what the platform gives.
 * - A call that names a locale itself (machine formats, files, 'en-CA' dates) is never touched,
 *   apart from the app's own formatters, which name the active language and say so (`personal`).
 */
let region: RegionChoice = {};
let version = 0;
const listeners = new Set<() => void>();
const PERSONAL = Symbol('personal');

export const getRegion = (): RegionChoice => region;

/** Applies new choices at once; formatters made earlier follow. */
export function setRegion(next: RegionChoice): void {
  const r: RegionChoice = {
    ...(next.clock ? { clock: next.clock } : {}),
    ...(next.dateOrder ? { dateOrder: next.dateOrder } : {}),
    ...(next.numbers ? { numbers: next.numbers } : {}),
  };
  if (r.clock === region.clock && r.dateOrder === region.dateOrder && r.numbers === region.numbers)
    return;
  region = r;
  version++;
  listeners.forEach((l) => l());
}

/** Hears changes, so screens can show them; returns the unsubscribe. */
export function onRegionChange(l: () => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** Options for text a person reads in a named locale (the active language): follows their choices. */
export const personal = <T extends Intl.DateTimeFormatOptions | Intl.NumberFormatOptions>(
  options?: T,
): T => ({ ...options, [PERSONAL]: true }) as unknown as T;

const NUMBER_LOCALE: Record<NumberStyle, string> = {
  comma: 'en-US',
  indian: 'en-IN',
  dot: 'de-DE',
  space: 'fr-FR',
};
const ORDER: Record<DateOrder, readonly ['day' | 'month' | 'year', string][]> = {
  dmy: [
    ['day', '/'],
    ['month', '/'],
    ['year', '/'],
  ],
  mdy: [
    ['month', '/'],
    ['day', '/'],
    ['year', '/'],
  ],
  ymd: [
    ['year', '-'],
    ['month', '-'],
    ['day', '-'],
  ],
};

type Locales = Intl.LocalesArgument;
const isPersonal = (l: Locales, o?: object) =>
  l === undefined || (Array.isArray(l) && l.length === 0) || (!!o && PERSONAL in o);

/**
 * An all-number date (31/12/2026) in the chosen order. Dates with a month name keep the order
 * their language uses.
 */
function reorder(parts: Intl.DateTimeFormatPart[], order: DateOrder): Intl.DateTimeFormatPart[] {
  const at = (t: string) => parts.findIndex((p) => p.type === t);
  const [d, m, y] = [at('day'), at('month'), at('year')];
  if (d < 0 || m < 0 || !/^\p{Nd}+$/u.test(parts[m]!.value)) return parts;
  const found = [d, m, y].filter((i) => i >= 0);
  const first = Math.min(...found);
  const last = Math.max(...found);
  // Something else sits between them (an era, a weekday): leave it alone.
  if (parts.slice(first, last + 1).some((p) => !/^(day|month|year|literal)$/.test(p.type)))
    return parts;
  const own: Intl.DateTimeFormatPart[] = [];
  for (const [type, sep] of ORDER[order]) {
    const p = parts[at(type)];
    if (!p) continue;
    if (own.length) own.push({ type: 'literal', value: sep });
    // 2026-03-04 is always written with two digits.
    own.push(order === 'ymd' && type !== 'year' ? { ...p, value: p.value.padStart(2, '0') } : p);
  }
  return [...parts.slice(0, first), ...own, ...parts.slice(last + 1)];
}

const join = (parts: { value: string }[]) => parts.map((p) => p.value).join('');

/** Wraps the platform's date and number formatting. Safe to call more than once. */
export function installRegion(): void {
  const g = Intl as typeof Intl & { __region?: true };
  if (g.__region) return;
  g.__region = true;
  const DTF = Intl.DateTimeFormat;
  const NF = Intl.NumberFormat;

  const withClock = (o?: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions | undefined => {
    if (!region.clock) return o;
    const rest = { ...o };
    delete rest.hour12;
    return { ...rest, hourCycle: region.clock === '24h' ? 'h23' : 'h12' };
  };

  class RegionDateTimeFormat extends DTF {
    private readonly args: [Locales, Intl.DateTimeFormatOptions | undefined];
    private readonly personal: boolean;
    private made: { version: number; dtf: Intl.DateTimeFormat } | null = null;
    constructor(locales?: Locales, options?: Intl.DateTimeFormatOptions) {
      super(locales as string, options);
      this.args = [locales, options];
      this.personal = isPersonal(locales, options);
      // `format` is passed around on its own (list.map(fmt.format)), so it must stay bound.
      const plain = super.format;
      Object.defineProperty(this, 'format', {
        value: (d?: Date | number) =>
          this.changed ? join(this.formatToParts(d)) : plain(d as Date),
      });
    }
    private get changed() {
      return this.personal && !!(region.clock || region.dateOrder);
    }
    private current(): Intl.DateTimeFormat {
      if (this.made?.version !== version)
        this.made = { version, dtf: new DTF(this.args[0] as string, withClock(this.args[1])) };
      return this.made!.dtf;
    }
    override formatToParts(d?: Date | number): Intl.DateTimeFormatPart[] {
      if (!this.changed) return super.formatToParts(d);
      const parts = this.current().formatToParts(d);
      return region.dateOrder ? reorder(parts, region.dateOrder) : parts;
    }
    override formatRange(a: Date | number, b: Date | number): string {
      return this.changed ? this.current().formatRange(a, b) : super.formatRange(a, b);
    }
    override resolvedOptions(): Intl.ResolvedDateTimeFormatOptions {
      return this.changed ? this.current().resolvedOptions() : super.resolvedOptions();
    }
  }

  /** Words around the digits ("1.2 lakh", "5 km") belong to the language, so those stay. */
  const plainNumber = (o?: Intl.NumberFormatOptions) =>
    (o?.notation ?? 'standard') === 'standard' && (!o?.style || o.style !== 'unit');

  class RegionNumberFormat extends NF {
    private readonly args: [Locales, Intl.NumberFormatOptions | undefined];
    private readonly personal: boolean;
    private made: { version: number; nf: Intl.NumberFormat } | null = null;
    constructor(locales?: Locales, options?: Intl.NumberFormatOptions) {
      super(locales as string, options);
      this.args = [locales, options];
      this.personal = isPersonal(locales, options) && plainNumber(options);
      const plain = super.format;
      Object.defineProperty(this, 'format', {
        value: (n: number | bigint) =>
          this.personal && region.numbers ? this.current().format(n) : plain(n),
      });
    }
    private current(): Intl.NumberFormat {
      if (this.made?.version !== version)
        this.made = { version, nf: new NF(NUMBER_LOCALE[region.numbers!], this.args[1]) };
      return this.made!.nf;
    }
  }

  // Both also work without `new`, as the platform's do.
  const callable = <T extends object>(C: T) =>
    new Proxy(C, {
      apply: (target, _this, args) =>
        Reflect.construct(target as unknown as new () => object, args),
    });
  Intl.DateTimeFormat = callable(RegionDateTimeFormat) as unknown as typeof Intl.DateTimeFormat;
  Intl.NumberFormat = callable(RegionNumberFormat) as unknown as typeof Intl.NumberFormat;

  // `toLocale…String` never goes through Intl's constructors, so it asks them here.
  const cache = new Map<string, { format(v: never): string }>();
  const made = <T extends { format(v: never): string }>(key: string, make: () => T): T => {
    if (cache.size > 300) cache.clear();
    let f = cache.get(key) as T | undefined;
    if (!f) cache.set(key, (f = make()));
    return f;
  };
  const DATE = { year: 'numeric', month: 'numeric', day: 'numeric' } as const;
  const TIME = { hour: 'numeric', minute: 'numeric', second: 'numeric' } as const;
  const has = (o: object | undefined, keys: string[]) =>
    !!o && keys.some((k) => (o as Record<string, unknown>)[k] !== undefined);
  const D = ['weekday', 'year', 'month', 'day', 'dateStyle'];
  const T = ['dayPeriod', 'hour', 'minute', 'second', 'fractionalSecondDigits', 'timeStyle'];
  const styled = (o?: Intl.DateTimeFormatOptions) => has(o, ['dateStyle', 'timeStyle']);
  // What each method adds when the options leave it open (ECMA-402 ToDateTimeOptions).
  const filled = {
    toLocaleString: (o?: Intl.DateTimeFormatOptions) =>
      has(o, [...D, ...T]) ? o : { ...o, ...DATE, ...TIME },
    toLocaleDateString: (o?: Intl.DateTimeFormatOptions) =>
      has(o, D) || styled(o) ? o : { ...o, ...DATE },
    toLocaleTimeString: (o?: Intl.DateTimeFormatOptions) =>
      has(o, T) || styled(o) ? o : { ...o, ...TIME },
  };
  for (const name of Object.keys(filled) as (keyof typeof filled)[]) {
    const plain = Date.prototype[name] as (l?: Locales, o?: Intl.DateTimeFormatOptions) => string;
    Date.prototype[name] = function (
      this: Date,
      locales?: Locales,
      options?: Intl.DateTimeFormatOptions,
    ) {
      if (!isPersonal(locales) || isNaN(this.getTime())) return plain.call(this, locales, options);
      // Nothing chosen: the platform's own words, from one formatter kept per kind. Asking the
      // platform afresh builds a new one for every time shown, which made long chats slow. The
      // offset is in the key, so travelling to another time zone starts a new one.
      if (!(region.clock || region.dateOrder))
        return made(
          `p|${name}|${new Date().getTimezoneOffset()}|${JSON.stringify(options)}`,
          () => new DTF(undefined, filled[name](options)),
        ).format(this as never);
      const f = made(`${name}|${String(locales)}|${JSON.stringify(options)}`, () => {
        return new RegionDateTimeFormat(locales, filled[name](options));
      });
      return f.format(this as never);
    } as never;
  }
  const plainNumberString = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function (
    this: number,
    locales?: Locales,
    options?: Intl.NumberFormatOptions,
  ) {
    if (!region.numbers || !isPersonal(locales) || !plainNumber(options))
      return plainNumberString.call(this, locales as string, options);
    return made(
      `n|${JSON.stringify(options)}`,
      () => new RegionNumberFormat(undefined, options),
    ).format(Number(this) as never);
  };
}
