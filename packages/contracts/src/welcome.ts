/** Personal welcome after signing in: time-of-day greeting and a short line (web and mobile). */
/** Time-of-day greeting in the person's own time zone (profile setting, else this device). */
export type PartOfDay = 'morning' | 'afternoon' | 'evening' | 'night';
export function partOfDay(
  timeZone?: string | null,
  at = new Date(),
): 'morning' | 'afternoon' | 'evening' | 'night' {
  let h = at.getHours();
  if (timeZone) {
    try {
      h = Number(
        new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(
          at,
        ),
      );
    } catch {
      /* unknown zone: device time */
    }
  }
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

/** English greeting per part of day; also the translation keys (see packages/i18n). */
export const GREETING_TEMPLATES: Record<PartOfDay, string> = {
  morning: 'Good morning, {name}!',
  afternoon: 'Good afternoon, {name}!',
  evening: 'Good evening, {name}!',
  night: 'Welcome back, {name}!',
};

export function greetingFor(name: string, timeZone?: string | null, at = new Date()) {
  const first = name.trim().split(/\s+/)[0] || name;
  const p = partOfDay(timeZone, at);
  const hello = p === 'night' ? 'Welcome back' : `Good ${p}`;
  // `template` is the translatable form: t(g.template, { name: g.first }).
  return { first, part: p, text: `${hello}, ${first}!`, template: GREETING_TEMPLATES[p] };
}

export const WELCOME_LINES: Record<ReturnType<typeof partOfDay>, string[]> = {
  morning: [
    'A fresh start. Here’s what’s waiting for you.',
    'Let’s make today a great one.',
    'Coffee’s on. Your conversations are ready.',
  ],
  afternoon: [
    'Hope the day’s going well. Here’s what’s new.',
    'Keep the momentum going.',
    'Everything you need, right where you left it.',
  ],
  evening: [
    'Wrapping up? Here’s what you missed.',
    'Great work today. Catch up in a minute.',
    'Here’s the latest from your people.',
  ],
  night: [
    'Burning the midnight oil? We’ve got you.',
    'Quiet hours are a good time to catch up.',
    'Everything’s synced and ready.',
  ],
};

/** A short welcome line; stable for the day so it doesn't flicker between renders. */
export function welcomeLine(part: ReturnType<typeof partOfDay>, seed = new Date().getDate()) {
  const l = WELCOME_LINES[part];
  return l[seed % l.length]!;
}

/** Said to someone who comes back after some days away; null otherwise. */
export function returningLine(daysAway: number | null): string | null {
  if (daysAway === null || daysAway < 3) return null;
  return daysAway < 14
    ? 'Good to see you again. A few things happened while you were away.'
    : 'It has been a while. We’re glad you’re back.';
}
