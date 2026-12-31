import type { LuEntryInput } from '@sampledge/contracts';

/**
 * Courses we prepared ourselves (docs/language-universe.md → Prepared courses). They are loaded
 * from MADP as drafts: nobody sees them before a person who knows the language approved them.
 */
export const PREPARED: Record<string, () => Promise<LuEntryInput[]>> = {};
