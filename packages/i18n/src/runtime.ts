import { DEFAULT_LANGUAGE, isRtl, type LanguageCode } from '@sampledge/contracts';
import { createFormatters, intlLocaleFor, type Formatters } from './format.js';
import { createTranslator, type Catalog, type TFunction, type Vars } from './translate.js';
import { loadCatalog } from './catalogs/index.js';

export interface ActiveLanguage {
  language: LanguageCode;
  /** The Intl locale (may carry the device's region, e.g. en-IN). */
  locale: string;
  dir: 'ltr' | 'rtl';
  t: TFunction;
  fmt: Formatters;
}

function make(language: LanguageCode, catalog: Catalog | null, locale: string): ActiveLanguage {
  return {
    language,
    locale,
    dir: isRtl(language) ? 'rtl' : 'ltr',
    t: createTranslator(catalog, locale),
    fmt: createFormatters(locale),
  };
}

let active: ActiveLanguage = make(DEFAULT_LANGUAGE, null, 'en');
const listeners = new Set<(a: ActiveLanguage) => void>();

/** The language in use right now (for code outside React: helpers, notifications, toasts). */
export function getActive(): ActiveLanguage {
  return active;
}

/** Follows language changes; returns the unsubscribe. */
export function onLanguageChange(l: (a: ActiveLanguage) => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

let seq = 0;
/**
 * Loads `language` (its catalog is fetched once, then cached) and makes it active everywhere.
 * A newer call wins over a slower older one.
 */
export async function activate(
  language: LanguageCode,
  deviceLocales: readonly string[] = [],
): Promise<ActiveLanguage> {
  const mine = ++seq;
  const catalog = await loadCatalog(language).catch(() => null);
  if (mine !== seq) return active;
  active = make(language, catalog, intlLocaleFor(language, deviceLocales));
  listeners.forEach((l) => l(active));
  return active;
}

/**
 * Translates English `source` into the active language (English when there is no
 * translation yet). Prefer `useT()` in components so they re-render on a change.
 */
export function t(source: string, vars?: Vars): string {
  return active.t(source, vars);
}

/** Marks a string for translation without translating it (labels in constant tables). */
export function msg<S extends string>(source: S): S {
  return source;
}
