import type { LanguageCode } from '@sampledge/contracts';
import type { Catalog } from '../translate.js';

/**
 * One loader per language, so each app only downloads the language in use. English is the
 * source text itself and needs no catalog. Keep this list static: Metro (the phone app) only
 * bundles imports it can see.
 */
const LOADERS: Record<Exclude<LanguageCode, 'en'>, () => Promise<{ default: Catalog }>> = {
  hi: () => import('./hi.js'),
  bn: () => import('./bn.js'),
  mr: () => import('./mr.js'),
  te: () => import('./te.js'),
  ta: () => import('./ta.js'),
  gu: () => import('./gu.js'),
  kn: () => import('./kn.js'),
  ml: () => import('./ml.js'),
  pa: () => import('./pa.js'),
  or: () => import('./or.js'),
  as: () => import('./as.js'),
  ur: () => import('./ur.js'),
  ne: () => import('./ne.js'),
  ar: () => import('./ar.js'),
  he: () => import('./he.js'),
  fa: () => import('./fa.js'),
  es: () => import('./es.js'),
  fr: () => import('./fr.js'),
  de: () => import('./de.js'),
  pt: () => import('./pt.js'),
  it: () => import('./it.js'),
  nl: () => import('./nl.js'),
  ru: () => import('./ru.js'),
  uk: () => import('./uk.js'),
  pl: () => import('./pl.js'),
  tr: () => import('./tr.js'),
  'zh-CN': () => import('./zh-CN.js'),
  'zh-TW': () => import('./zh-TW.js'),
  ja: () => import('./ja.js'),
  ko: () => import('./ko.js'),
  id: () => import('./id.js'),
  ms: () => import('./ms.js'),
  th: () => import('./th.js'),
  vi: () => import('./vi.js'),
  fil: () => import('./fil.js'),
  sw: () => import('./sw.js'),
};

export const CATALOG_LANGUAGES = Object.keys(LOADERS) as Exclude<LanguageCode, 'en'>[];

const cache = new Map<LanguageCode, Catalog>();

/** The catalog for `code` (null for English). Loaded once per app session. */
export async function loadCatalog(code: LanguageCode): Promise<Catalog | null> {
  if (code === 'en') return null;
  const hit = cache.get(code);
  if (hit) return hit;
  const mod = await LOADERS[code]();
  cache.set(code, mod.default);
  return mod.default;
}
