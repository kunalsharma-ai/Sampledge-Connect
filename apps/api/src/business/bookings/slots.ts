import type { BookingSlots, OpenHours } from '@sampledge/contracts';
import { localDate } from '../../calendar/availability.js';
import { hhmmToMinutes, zonedToUtc } from '../../meetings/time.js';

/** Working out what is free (docs/bookings.md). No database here. */

export interface Taken {
  serviceId: string;
  staffId: string | null;
  startsAt: Date;
  /** The end and the time kept free after it. */
  freeAt: Date;
  people: number;
}
export interface Busy {
  userId: string;
  startsAt: Date;
  endsAt: Date;
}
export interface SlotInput {
  service: { id: string; minutes: number; bufferMinutes: number; seats: number };
  /** null: nobody in particular. */
  staff: string[] | null;
  taken: Taken[];
  busy: Busy[];
}

const MIN = 60_000;

/**
 * Places left at one start, for each person who could do it. A person does one thing at a time:
 * only people coming to the same class at the same time share it. Without a person, everybody who
 * is there at the same time counts against the places of the service.
 */
export function leftAt(i: SlotInput, start: number): { staffId: string | null; left: number }[] {
  const end = start + i.service.minutes * MIN;
  const freeAt = end + i.service.bufferMinutes * MIN;
  const during = i.taken.filter((b) => b.startsAt.getTime() < freeAt && b.freeAt.getTime() > start);
  const sum = (list: Taken[]) => list.reduce((n, b) => n + b.people, 0);
  if (!i.staff)
    return [
      {
        staffId: null,
        left: Math.max(
          0,
          i.service.seats - sum(during.filter((b) => b.serviceId === i.service.id)),
        ),
      },
    ];
  return i.staff.map((staffId) => {
    const own = during.filter((b) => b.staffId === staffId);
    const other =
      own.some((b) => b.serviceId !== i.service.id || b.startsAt.getTime() !== start) ||
      i.busy.some(
        (b) => b.userId === staffId && b.startsAt.getTime() < end && b.endsAt.getTime() > start,
      );
    return { staffId, left: other ? 0 : Math.max(0, i.service.seats - sum(own)) };
  });
}

/** `date` moved by some days, both as YYYY-MM-DD. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const dayStart = (date: string, tz: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return zonedToUtc(y, m, d, 0, tz);
};

/** Every start the opening times allow on one day, free or not. */
export function startsOn(
  date: string,
  o: {
    timeZone: string;
    hours: OpenHours;
    daysOff: { date: string }[];
    minutes: number;
    stepMinutes: number;
  },
): number[] {
  if (o.daysOff.some((x) => x.date === date)) return [];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const weekday = new Date(`${localDate(y, m, d)}T00:00:00Z`).getUTCDay();
  const out = new Set<number>();
  for (const h of o.hours.filter((x) => x.day === weekday)) {
    const close = hhmmToMinutes(h.end);
    for (let s = hhmmToMinutes(h.start); s + o.minutes <= close; s += o.stepMinutes)
      out.add(zonedToUtc(y, m, d, s, o.timeZone));
  }
  return [...out].sort((a, b) => a - b);
}

export function freeDays(
  i: SlotInput,
  dates: string[],
  o: Omit<Parameters<typeof startsOn>[1], 'minutes'> & {
    people: number;
    earliest: number;
    latest: number;
  },
): BookingSlots {
  return {
    timeZone: o.timeZone,
    days: dates.map((date) => ({
      date,
      slots: startsOn(date, { ...o, minutes: i.service.minutes }).flatMap((at) => {
        if (at < o.earliest || at > o.latest) return [];
        const left = Math.max(0, ...leftAt(i, at).map((x) => x.left));
        return left >= o.people ? [{ at: new Date(at).toISOString(), left }] : [];
      }),
    })),
  };
}
