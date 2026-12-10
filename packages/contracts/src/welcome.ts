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

export function greetingFor(name: string, timeZone?: string | null, at = new Date()) {
  const first = name.trim().split(/\s+/)[0] || name;
  const p = partOfDay(timeZone, at);
  const hello = p === 'night' ? 'Welcome back' : `Good ${p}`;
  return { first, part: p, text: `${hello}, ${first}!` };
}

const LINES: Record<ReturnType<typeof partOfDay>, string[]> = {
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
  const l = LINES[part];
  return l[seed % l.length]!;
}
