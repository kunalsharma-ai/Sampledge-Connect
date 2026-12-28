/**
 * A tiny ICU-style message formatter. Catalogs are keyed by the English text itself, so any
 * screen can wrap a string with t('…') and it falls back to English until it is translated.
 *
 *   t('Hello {name}', { name })                       → "नमस्ते Asha"
 *   t('{count, plural, one {# file} other {# files}}', { count })
 *   t('{n, plural, =0 {No unread} one {# unread} other {# unread}}', { n })
 *
 * Numbers in {name} and # are written the language's way (Hindi digits stay Latin; Arabic
 * uses its own grouping) through Intl.
 */
export type Vars = Record<string, string | number | null | undefined>;
export type Catalog = Readonly<Record<string, string>>;

/** Finds the `}` that closes the `{` at `open`, or -1. */
function closing(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

const pluralRules = new Map<string, Intl.PluralRules>();
function pluralCategory(locale: string, n: number): string {
  let r = pluralRules.get(locale);
  if (!r) {
    try {
      r = new Intl.PluralRules(locale);
    } catch {
      r = new Intl.PluralRules('en');
    }
    pluralRules.set(locale, r);
  }
  return r.select(n);
}

const numberFormats = new Map<string, Intl.NumberFormat>();
export function formatNumberIn(locale: string, n: number): string {
  let f = numberFormats.get(locale);
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale);
    } catch {
      f = new Intl.NumberFormat('en');
    }
    numberFormats.set(locale, f);
  }
  return f.format(n);
}

/** Parses `one {…} other {…}` into a map of selector → message. */
function options(body: string): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i]!)) i++;
    const start = i;
    while (i < body.length && body[i] !== '{' && !/\s/.test(body[i]!)) i++;
    const key = body.slice(start, i);
    while (i < body.length && /\s/.test(body[i]!)) i++;
    if (body[i] !== '{') break;
    const end = closing(body, i);
    if (end < 0) break;
    out.set(key, body.slice(i + 1, end));
    i = end + 1;
  }
  return out;
}

export function format(message: string, vars: Vars | undefined, locale: string): string {
  if (!vars || message.indexOf('{') < 0) return message;
  let out = '';
  let i = 0;
  while (i < message.length) {
    const open = message.indexOf('{', i);
    if (open < 0) {
      out += message.slice(i);
      break;
    }
    out += message.slice(i, open);
    const end = closing(message, open);
    if (end < 0) {
      out += message.slice(open);
      break;
    }
    const inner = message.slice(open + 1, end);
    const comma = inner.indexOf(',');
    if (comma < 0) {
      const v = vars[inner.trim()];
      out += v == null ? '' : typeof v === 'number' ? formatNumberIn(locale, v) : v;
    } else {
      const name = inner.slice(0, comma).trim();
      const rest = inner.slice(comma + 1);
      const comma2 = rest.indexOf(',');
      const kind = rest.slice(0, comma2).trim();
      const opts = options(rest.slice(comma2 + 1));
      const raw = vars[name];
      if (kind === 'plural') {
        const n = typeof raw === 'number' ? raw : Number(raw ?? 0);
        const chosen =
          opts.get(`=${n}`) ?? opts.get(pluralCategory(locale, n)) ?? opts.get('other') ?? '';
        out += format(chosen.replace(/#/g, formatNumberIn(locale, n)), vars, locale);
      } else {
        // select: {gender, select, female {…} other {…}}
        const chosen = opts.get(String(raw)) ?? opts.get('other') ?? '';
        out += format(chosen, vars, locale);
      }
    }
    i = end + 1;
  }
  return out;
}

export type TFunction = (source: string, vars?: Vars) => string;

const PRODUCT = 'SampConnect';
let product = PRODUCT;
/** What the app calls itself in every translated sentence (SAM Connect inside MADP's panels). */
export function setProductName(name: string) {
  product = name;
}

export function createTranslator(catalog: Catalog | null, locale: string): TFunction {
  return (source, vars) => {
    const text = format(catalog?.[source] || source, vars, locale);
    return product === PRODUCT ? text : text.replaceAll(PRODUCT, product);
  };
}

/** The {placeholders} a message uses, for catalog checks. */
export function placeholders(message: string): string[] {
  const names = new Set<string>();
  const walk = (m: string) => {
    let i = 0;
    while (i < m.length) {
      const open = m.indexOf('{', i);
      if (open < 0) return;
      const end = closing(m, open);
      if (end < 0) return;
      const inner = m.slice(open + 1, end);
      const comma = inner.indexOf(',');
      if (comma < 0) names.add(inner.trim());
      else {
        names.add(inner.slice(0, comma).trim());
        const rest = inner.slice(comma + 1);
        for (const v of options(rest.slice(rest.indexOf(',') + 1)).values()) walk(v);
      }
      i = end + 1;
    }
  };
  walk(message);
  return [...names].sort();
}
