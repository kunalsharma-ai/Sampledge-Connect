import { DEFAULT_WORKING_HOURS, safeTimeZone, type MyWorkingHours } from '@sampledge/contracts';
import type { UserDoc, UserSettingsDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';

type Zoned = Pick<UserDoc, 'timeZone' | 'detectedTimeZone'>;

const DEFAULT_DAYS = JSON.stringify(DEFAULT_WORKING_HOURS.days);

/**
 * Whether the person saved their hours. Settings rows made by other calendar options carry the
 * default hours (Mon–Fri, UTC) that nobody picked, and rows from before `hoursChosen` existed
 * can't tell the two apart, so an untouched UTC default counts as not chosen.
 */
const isChosen = (s: UserSettingsDoc | null | undefined): s is UserSettingsDoc =>
  !!s?.workingHours &&
  (!!s.hoursChosen ||
    s.workingHours.timeZone !== 'UTC' ||
    JSON.stringify(s.workingHours.days.map(({ day, start, end }) => ({ day, start, end }))) !==
      DEFAULT_DAYS);

/**
 * A person's working hours. Until they save their own, the default hours are in *their* time
 * zone (profile, else the one their device reported), never silently in UTC.
 */
export function workingHoursOf(
  settings: UserSettingsDoc | null | undefined,
  user: Zoned | null | undefined,
): MyWorkingHours {
  if (isChosen(settings)) return { ...settings.workingHours, chosen: true };
  return {
    timeZone: safeTimeZone(user?.timeZone || user?.detectedTimeZone),
    days: DEFAULT_WORKING_HOURS.days,
    chosen: false,
  };
}

/** Settings and working hours for several people at once. */
export async function loadWorkingHours(
  t: ScopedDb,
  userIds: string[],
): Promise<Map<string, { hours: MyWorkingHours; settings: UserSettingsDoc | null }>> {
  const [settings, users] = await Promise.all([
    t.user_settings.find({ userId: { $in: userIds } }).toArray(),
    t.users
      .find({ _id: { $in: userIds } }, { projection: { timeZone: 1, detectedTimeZone: 1 } })
      .toArray(),
  ]);
  const s = new Map(settings.map((x) => [x.userId, x]));
  const u = new Map(users.map((x) => [x._id, x]));
  return new Map(
    userIds.map((id) => [
      id,
      { hours: workingHoursOf(s.get(id), u.get(id)), settings: s.get(id) ?? null },
    ]),
  );
}
