/**
 * Internal roles are private (docs/role-privacy.md). Who is a Super Admin, an admin or an owner decides
 * what somebody may do; it is never part of how other people see them. Two things keep it out of
 * what members get: a job title, headline or name can't be such a designation (these functions run in
 * the schemas every save goes through), and the API answers `publicRole` instead of the role to
 * everybody who doesn't manage people.
 */
const DESIGNATION =
  /(?:\b(?:primary|main|full)\s+)?\b(?:super[\s_-]*admin(?:istrator)?|console[\s_-]*admin(?:istrator)?|super[\s_-]*user)s?\b/gi;
/** Alone in a part of a title ("Founder | Admin"), these are an app role and not a profession. */
const ADMIN_PART =
  /^(?:(?:primary|main|full|app|application|workspace|organi[sz]ation|org|tenant|platform|sampconnect)\s+)*admin(?:istrator)?s?$/i;
/** As the whole title, these are a level inside the app. "Sales manager" is a job and stays. */
const WHOLE =
  /^(?:(?:primary|workspace|organi[sz]ation|tenant|platform)\s+owner|manager|executive)$/i;
/** The Samp apps send the workspace somebody opens there as their title ("Manager Workspace · Sales"). */
const WORKSPACE = /\b(?:super[\s_-]*admin|admin|manager|executive|owner)\s+workspace\b/gi;
const SEPARATOR = /(\s*[|,;·•/()[\]–—]+\s*|\s+[-&]\s+)/;
const MAYBE = /admin|super|owner|manager|executive/i;

const tidy = (s: string) =>
  s
    .replace(/\s{2,}/g, ' ')
    .replace(/^(?:\s|[|,;·•/–—&:-])+|(?:\s|[|,;·•/–—&:-])+$/g, '')
    .replace(/^(?:at|of|for|in|and)\s+/i, '')
    .trim();

/** A job title or headline without internal designations; '' when nothing else is left. */
export function withoutInternalRole(text: string): string {
  if (!MAYBE.test(text)) return text;
  if (WHOLE.test(text.trim())) return '';
  const phraseless = text.replace(WORKSPACE, '\u0000').replace(DESIGNATION, '\u0000');
  // [part, separator, part, …]: a part that was only a designation goes with the separator before it.
  const bits = phraseless.split(SEPARATOR);
  let out = '';
  let changed = phraseless !== text;
  for (let i = 0; i < bits.length; i += 2) {
    const part = bits[i]!;
    const bare = tidy(part.replaceAll('\u0000', ' '));
    if ((part.includes('\u0000') && !bare) || ADMIN_PART.test(part.trim())) {
      changed = true;
      continue;
    }
    out += (out ? (bits[i - 1] ?? '') : '') + (part.includes('\u0000') ? bare : part);
  }
  if (!changed) return text;
  // "Kunal (Super Admin)" leaves one half of the brackets behind.
  const balanced = (out.match(/\(/g)?.length ?? 0) === (out.match(/\)/g)?.length ?? 0);
  return tidy(balanced ? out : out.replace(/[()]/g, ' '));
}

/** A person's name without a designation; a name that is only that stays (nobody is nameless). */
export function nameWithoutInternalRole(name: string): string {
  if (!MAYBE.test(name)) return name;
  const out = withoutInternalRole(name);
  return out || name;
}

/** For a title that may be missing: null when only a designation was sent. */
export const titleWithoutInternalRole = <T extends string | null | undefined>(title: T) =>
  title ? withoutInternalRole(title) || null : title;

/** What everybody else may know about somebody's role: that they are a guest, or nothing. */
export const publicRole = (role: string | null | undefined): 'guest' | 'member' =>
  role === 'guest' ? 'guest' : 'member';
