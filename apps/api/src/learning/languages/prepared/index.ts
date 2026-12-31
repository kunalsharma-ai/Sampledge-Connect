import type { LuEntryInput } from '@sampledge/contracts';

/**
 * Courses we prepared ourselves (docs/language-universe.md → Prepared courses). They are loaded
 * from MADP as drafts to be checked; until then members see them only as Beta (Before the check).
 */
const a1 = (lang: 'en' | 'hi' | 'fr' | 'es') => async () =>
  (await import('./a1/build.js')).a1(lang);
export const PREPARED: Record<string, () => Promise<LuEntryInput[]>> = {
  en: a1('en'),
  hi: a1('hi'),
  fr: a1('fr'),
  es: a1('es'),
};
