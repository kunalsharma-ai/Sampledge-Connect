'use client';
import * as React from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  CALENDAR_FEED_LABELS,
  CALENDAR_FEED_PROVIDERS,
  CALENDAR_REMINDER_CHOICES,
  DEFAULT_CALENDAR_CATEGORIES,
  MAX_MEETING_REMINDERS,
  type CalendarFeedProvider,
  type CalendarPrefs,
  type ConnectedCalendar,
  type WorkingHours,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Field, Input, cn } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useCalendarApi } from '@/lib/calendar';
import { useMeetingsApi } from '@/lib/meetings';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : 'Something went wrong. Try again.';
const selectCls =
  'h-10 w-full rounded-md border border-border bg-surface-sunken px-2 text-body text-text';

export const reminderLabel = (m: number) =>
  m === 0 ? 'At start' : m >= 60 ? `${m / 60} h before` : `${m} min before`;

type DayRow = { day: number; on: boolean; start: string; end: string };

/**
 * Everything that decides free times: weekly hours (per day), breaks, days off, date changes,
 * limits and buffers, default reminders and own meeting categories.
 */
export function AvailabilityDialog({
  open,
  onOpenChange,
  prefs: initial,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  prefs: CalendarPrefs;
  onSaved: (p: CalendarPrefs) => void;
}) {
  const api = useCalendarApi();
  const meetingsApi = useMeetingsApi();
  const [tab, setTab] = React.useState<
    'hours' | 'breaks' | 'days' | 'rules' | 'calendars' | 'categories'
  >('hours');
  const [rows, setRows] = React.useState<DayRow[]>([]);
  const [tz, setTz] = React.useState(LOCAL_TZ);
  const [p, setP] = React.useState<CalendarPrefs>(initial);
  const [holiday, setHoliday] = React.useState({ date: '', label: '' });
  const [override, setOverride] = React.useState({
    date: '',
    start: '10:00',
    end: '14:00',
    off: false,
  });
  const [cat, setCat] = React.useState({ label: '', color: '#0EA5E9' });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setP(initial);
    setError(null);
    void meetingsApi.getWorkingHours().then((w: WorkingHours) => {
      setTz(w.timeZone === 'UTC' ? LOCAL_TZ : w.timeZone);
      setRows(
        [1, 2, 3, 4, 5, 6, 0].map((day) => {
          const d = w.days.find((x) => x.day === day);
          return { day, on: !!d, start: d?.start ?? '10:00', end: d?.end ?? '18:00' };
        }),
      );
    });
  }, [open, initial, meetingsApi]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await meetingsApi.setWorkingHours({
        timeZone: tz,
        days: rows.filter((r) => r.on).map(({ day, start, end }) => ({ day, start, end })),
      });
      onSaved(await api.setPrefs(p));
      onOpenChange(false);
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  }

  const tabs = [
    ['hours', 'Working hours'],
    ['breaks', 'Breaks'],
    ['days', 'Days off & changes'],
    ['rules', 'Limits & reminders'],
    ['calendars', 'Other calendars'],
    ['categories', 'Categories'],
  ] as const;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Availability"
        description="Booking links and “find a time” only offer times that fit all of this, and never a time that is already taken in SampConnect, SampForce or a block."
        className="w-[min(720px,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <div
          className="mb-4 flex flex-wrap gap-1 rounded-lg border border-border bg-surface-sunken p-1"
          role="tablist"
        >
          {tabs.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'flex-1 rounded-md px-3 py-1.5 text-label',
                tab === id
                  ? 'bg-surface text-text shadow-sm'
                  : 'font-normal text-text-muted hover:text-text',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'hours' ? (
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={r.day} className="flex items-center gap-3">
                <label className="flex w-24 items-center gap-2 text-label text-text">
                  <input
                    type="checkbox"
                    checked={r.on}
                    aria-checked={r.on}
                    onChange={(e) =>
                      setRows((x) =>
                        x.map((y, j) => (j === i ? { ...y, on: e.target.checked } : y)),
                      )
                    }
                  />
                  {DAY_NAMES[r.day]}
                </label>
                {r.on ? (
                  <>
                    <Input
                      type="time"
                      aria-label={`${DAY_NAMES[r.day]} from`}
                      value={r.start}
                      onChange={(e) =>
                        setRows((x) =>
                          x.map((y, j) => (j === i ? { ...y, start: e.target.value } : y)),
                        )
                      }
                      className="w-32"
                    />
                    <span className="text-text-subtle">–</span>
                    <Input
                      type="time"
                      aria-label={`${DAY_NAMES[r.day]} to`}
                      value={r.end}
                      onChange={(e) =>
                        setRows((x) =>
                          x.map((y, j) => (j === i ? { ...y, end: e.target.value } : y)),
                        )
                      }
                      className="w-32"
                    />
                  </>
                ) : (
                  <span className="text-meta text-text-subtle">Unavailable</span>
                )}
              </div>
            ))}
            <Field label="Time zone" htmlFor="av-tz">
              <Input id="av-tz" value={tz} onChange={(e) => setTz(e.target.value)} />
            </Field>
          </div>
        ) : null}

        {tab === 'breaks' ? (
          <div className="space-y-2">
            {p.breaks.map((b, i) => (
              <div key={i} className="flex items-center gap-2">
                <select
                  className={cn(selectCls, 'w-36')}
                  value={b.day ?? -1}
                  onChange={(e) =>
                    setP({
                      ...p,
                      breaks: p.breaks.map((x, j) =>
                        j === i
                          ? {
                              ...x,
                              day: Number(e.target.value) < 0 ? null : Number(e.target.value),
                            }
                          : x,
                      ),
                    })
                  }
                >
                  <option value={-1}>Every day</option>
                  {DAY_NAMES.map((n, d) => (
                    <option key={n} value={d}>
                      {n}
                    </option>
                  ))}
                </select>
                <Input
                  type="time"
                  value={b.start}
                  onChange={(e) =>
                    setP({
                      ...p,
                      breaks: p.breaks.map((x, j) =>
                        j === i ? { ...x, start: e.target.value } : x,
                      ),
                    })
                  }
                  className="w-28"
                />
                <Input
                  type="time"
                  value={b.end}
                  onChange={(e) =>
                    setP({
                      ...p,
                      breaks: p.breaks.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)),
                    })
                  }
                  className="w-28"
                />
                <Input
                  value={b.label}
                  onChange={(e) =>
                    setP({
                      ...p,
                      breaks: p.breaks.map((x, j) =>
                        j === i ? { ...x, label: e.target.value } : x,
                      ),
                    })
                  }
                  className="flex-1"
                />
                <button
                  aria-label="Remove break"
                  onClick={() => setP({ ...p, breaks: p.breaks.filter((_, j) => j !== i) })}
                  className="p-1 text-text-subtle hover:text-danger"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setP({
                  ...p,
                  breaks: [
                    ...p.breaks,
                    { day: null, start: '13:00', end: '14:00', label: 'Lunch' },
                  ],
                })
              }
            >
              <Plus /> Add a break
            </Button>
          </div>
        ) : null}

        {tab === 'days' ? (
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-label text-text">Days off (holidays, leave)</p>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {p.holidays.map((h) => (
                  <span
                    key={h.date}
                    className="flex items-center gap-1 rounded-full bg-rose-500/12 px-2.5 py-1 text-meta text-rose-600 dark:text-rose-300"
                  >
                    {h.date} · {h.label}
                    <button
                      aria-label={`Remove ${h.date}`}
                      onClick={() =>
                        setP({ ...p, holidays: p.holidays.filter((x) => x.date !== h.date) })
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  type="date"
                  aria-label="Day off"
                  value={holiday.date}
                  onChange={(e) => setHoliday({ ...holiday, date: e.target.value })}
                  className="w-44"
                />
                <Input
                  placeholder="Label (Diwali, Leave…)"
                  value={holiday.label}
                  onChange={(e) => setHoliday({ ...holiday, label: e.target.value })}
                />
                <Button
                  variant="secondary"
                  disabled={!holiday.date}
                  onClick={() => {
                    setP({
                      ...p,
                      holidays: [
                        ...p.holidays.filter((x) => x.date !== holiday.date),
                        { date: holiday.date, label: holiday.label || 'Day off' },
                      ].sort((a, b) => a.date.localeCompare(b.date)),
                    });
                    setHoliday({ date: '', label: '' });
                  }}
                >
                  <Plus /> Add
                </Button>
              </div>
            </div>
            <div>
              <p className="mb-2 text-label text-text">Different hours on a date</p>
              <ul className="mb-2 space-y-1">
                {p.overrides.map((o) => (
                  <li
                    key={o.date}
                    className="flex items-center justify-between rounded-md bg-surface-sunken px-3 py-1.5 text-meta"
                  >
                    <span>
                      {o.date} ·{' '}
                      {o.ranges.length
                        ? o.ranges.map((r) => `${r.start}–${r.end}`).join(', ')
                        : 'Unavailable'}
                    </span>
                    <button
                      aria-label={`Remove ${o.date}`}
                      onClick={() =>
                        setP({ ...p, overrides: p.overrides.filter((x) => x.date !== o.date) })
                      }
                      className="text-text-subtle hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  aria-label="Date"
                  value={override.date}
                  onChange={(e) => setOverride({ ...override, date: e.target.value })}
                  className="w-44"
                />
                <label className="flex items-center gap-1.5 text-meta">
                  <input
                    type="checkbox"
                    checked={override.off}
                    onChange={(e) => setOverride({ ...override, off: e.target.checked })}
                  />{' '}
                  Unavailable
                </label>
                {!override.off ? (
                  <>
                    <Input
                      type="time"
                      value={override.start}
                      onChange={(e) => setOverride({ ...override, start: e.target.value })}
                      className="w-28"
                    />
                    <Input
                      type="time"
                      value={override.end}
                      onChange={(e) => setOverride({ ...override, end: e.target.value })}
                      className="w-28"
                    />
                  </>
                ) : null}
                <Button
                  variant="secondary"
                  disabled={!override.date}
                  onClick={() => {
                    setP({
                      ...p,
                      overrides: [
                        ...p.overrides.filter((x) => x.date !== override.date),
                        {
                          date: override.date,
                          ranges: override.off
                            ? []
                            : [{ start: override.start, end: override.end }],
                        },
                      ].sort((a, b) => a.date.localeCompare(b.date)),
                    });
                    setOverride({ ...override, date: '' });
                  }}
                >
                  <Plus /> Add
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'rules' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Most meetings a day" htmlFor="av-max" hint="0 = no limit">
              <Input
                id="av-max"
                type="number"
                min={0}
                max={50}
                value={p.maxPerDay}
                onChange={(e) => setP({ ...p, maxPerDay: Number(e.target.value) || 0 })}
              />
            </Field>
            <Field
              label="Most meetings a week"
              htmlFor="av-week"
              hint="Monday to Sunday, 0 = no limit"
            >
              <Input
                id="av-week"
                type="number"
                min={0}
                max={200}
                value={p.maxPerWeek}
                onChange={(e) => setP({ ...p, maxPerWeek: Number(e.target.value) || 0 })}
              />
            </Field>
            <Field label="Buffer between meetings (min)" htmlFor="av-buf">
              <select
                id="av-buf"
                className={selectCls}
                value={p.bufferMinutes}
                onChange={(e) => setP({ ...p, bufferMinutes: Number(e.target.value) })}
              >
                {[0, 5, 10, 15, 30, 45, 60].map((n) => (
                  <option key={n} value={n}>
                    {n ? `${n} min` : 'None'}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Default length" htmlFor="av-len">
              <select
                id="av-len"
                className={selectCls}
                value={p.defaultDurationMinutes}
                onChange={(e) => setP({ ...p, defaultDurationMinutes: Number(e.target.value) })}
              >
                {[15, 30, 45, 60, 90].map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <p className="mb-2 text-label text-text">
                Default reminders (up to {MAX_MEETING_REMINDERS})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {CALENDAR_REMINDER_CHOICES.map((m) => {
                  const on = p.reminders.includes(m);
                  return (
                    <button
                      key={m}
                      aria-pressed={on}
                      disabled={!on && p.reminders.length >= MAX_MEETING_REMINDERS}
                      onClick={() =>
                        setP({
                          ...p,
                          reminders: on
                            ? p.reminders.filter((x) => x !== m)
                            : [...p.reminders, m].sort((a, b) => b - a),
                        })
                      }
                      className={cn(
                        'rounded-full border px-3 py-1 text-meta',
                        on
                          ? 'border-accent bg-accent text-accent-fg'
                          : 'border-border text-text-muted hover:border-accent disabled:opacity-40',
                      )}
                    >
                      {reminderLabel(m)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'rules' ? (
          <div className="mt-4">
            <p className="mb-1 text-label text-text">Reminder emails to clients and guests</p>
            <p className="mb-2 text-meta text-text-subtle">
              Sent before every meeting with outside guests (booking links included).
            </p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Guest reminders">
              {[1440, 60, 15].map((m) => {
                const on = p.guestReminders.includes(m);
                return (
                  <button
                    key={m}
                    aria-pressed={on}
                    onClick={() =>
                      setP({
                        ...p,
                        guestReminders: on
                          ? p.guestReminders.filter((x) => x !== m)
                          : [...p.guestReminders, m].sort((a, b) => b - a),
                      })
                    }
                    className={cn(
                      'rounded-full border px-3 py-1 text-meta',
                      on
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-border text-text-muted hover:border-accent',
                    )}
                  >
                    {m === 1440
                      ? '24 hours before'
                      : m === 60
                        ? '1 hour before'
                        : '15 minutes before'}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {tab === 'calendars' ? <ConnectedCalendars /> : null}

        {tab === 'categories' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_CALENDAR_CATEGORIES.map((c) => (
                <span
                  key={c.id}
                  className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-meta text-text-muted"
                >
                  <span className="size-2.5 rounded-full" style={{ background: c.color }} />{' '}
                  {c.label}
                </span>
              ))}
              {p.categories.map((c) => (
                <span
                  key={c.id}
                  className="flex items-center gap-1.5 rounded-full border border-accent px-2.5 py-1 text-meta text-text"
                >
                  <span className="size-2.5 rounded-full" style={{ background: c.color }} />{' '}
                  {c.label}
                  <button
                    aria-label={`Remove ${c.label}`}
                    onClick={() =>
                      setP({ ...p, categories: p.categories.filter((x) => x.id !== c.id) })
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="New category, e.g. Contract signing"
                value={cat.label}
                onChange={(e) => setCat({ ...cat, label: e.target.value })}
              />
              <input
                type="color"
                aria-label="Colour"
                value={cat.color}
                onChange={(e) => setCat({ ...cat, color: e.target.value })}
                className="h-10 w-12 rounded-md border border-border bg-surface"
              />
              <Button
                variant="secondary"
                disabled={!cat.label.trim()}
                onClick={() => {
                  const id =
                    cat.label
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '_')
                      .replace(/^_|_$/g, '')
                      .slice(0, 40) || 'custom';
                  setP({
                    ...p,
                    categories: [
                      ...p.categories.filter((x) => x.id !== id),
                      { id, label: cat.label.trim(), color: cat.color.toUpperCase() },
                    ],
                  });
                  setCat({ label: '', color: '#0EA5E9' });
                }}
              >
                <Plus /> Add
              </Button>
            </div>
          </div>
        ) : null}

        {error ? <p className="mt-3 text-meta text-danger">{error}</p> : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={!rows.length}>
            Save availability
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Blocks time (busy, no meeting). Admins can block it for the whole company. */
export function BlockTimeDialog({
  open,
  onOpenChange,
  isAdmin,
  initial,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  isAdmin: boolean;
  initial?: Date;
  onDone: () => void;
}) {
  const api = useCalendarApi();
  const pad = (n: number) => String(n).padStart(2, '0');
  const toDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const [date, setDate] = React.useState('');
  const [endDate, setEndDate] = React.useState('');
  const [start, setStart] = React.useState('13:00');
  const [end, setEnd] = React.useState('14:00');
  const [allDay, setAllDay] = React.useState(false);
  const [title, setTitle] = React.useState('Busy');
  const [company, setCompany] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) return;
    const d = initial ?? new Date();
    setDate(toDate(d));
    setEndDate(toDate(d));
    setError(null);
    setCompany(false);
    setTitle('Busy');
  }, [open, initial]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const s = allDay ? new Date(`${date}T00:00`) : new Date(`${date}T${start}`);
      const e = allDay
        ? new Date(new Date(`${endDate || date}T00:00`).getTime() + 86_400_000)
        : new Date(`${date}T${end}`);
      await api.createBlock({
        startsAt: s.toISOString(),
        endsAt: e.toISOString(),
        allDay,
        title,
        company,
      });
      onDone();
      onOpenChange(false);
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Block time"
        description="Nobody can book this time with you, here, on your booking links or in SampForce."
      >
        <div className="space-y-4">
          <Field label="What" htmlFor="bl-title">
            <Input
              id="bl-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
            />
          </Field>
          <label className="flex items-center gap-2 text-label">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />{' '}
            All day
          </label>
          <div className="grid grid-cols-3 gap-3">
            <Field label={allDay ? 'From' : 'Date'} htmlFor="bl-date">
              <Input
                id="bl-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            {allDay ? (
              <Field label="To" htmlFor="bl-end-date">
                <Input
                  id="bl-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </Field>
            ) : (
              <>
                <Field label="From" htmlFor="bl-start">
                  <Input
                    id="bl-start"
                    type="time"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </Field>
                <Field label="To" htmlFor="bl-end">
                  <Input
                    id="bl-end"
                    type="time"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </Field>
              </>
            )}
          </div>
          {isAdmin ? (
            <label className="flex items-center gap-2 text-label">
              <input
                type="checkbox"
                checked={company}
                onChange={(e) => setCompany(e.target.checked)}
              />{' '}
              Block for the whole company
            </label>
          ) : null}
          {error ? <p className="text-meta text-danger">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={() => void save()} loading={saving} disabled={!date}>
              Block time
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const FEED_HELP: Record<CalendarFeedProvider, string> = {
  google:
    'Google Calendar → Settings → your calendar → “Integrate calendar” → copy “Secret address in iCal format”.',
  outlook:
    'Outlook on the web → Settings → Calendar → Shared calendars → “Publish a calendar” → copy the ICS link.',
  apple: 'iCloud Calendar → share the calendar as a Public Calendar → copy the webcal:// link.',
  other: 'Any calendar that gives an iCal (.ics) address.',
};

/**
 * Google, Outlook or Apple calendars read through their private iCal address: their busy
 * times close slots on booking links and in SampForce. Read-only, refreshed every 15 minutes.
 */
export function ConnectedCalendars() {
  const api = useCalendarApi();
  const [list, setList] = React.useState<ConnectedCalendar[] | null>(null);
  const [provider, setProvider] = React.useState<CalendarFeedProvider>('google');
  const [url, setUrl] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(
    () => api.calendars().then(setList, (e) => setError(errText(e))),
    [api],
  );
  React.useEffect(() => void load(), [load]);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3" data-testid="connected-calendars">
      <p className="text-meta text-text-subtle">
        Busy times from your other calendars block those times on your booking links and in
        SampForce. Only “busy” is used, never titles or details.
      </p>
      {list?.length ? (
        <ul className="space-y-2">
          {list.map((c) => (
            <li
              key={c.feedId}
              className="flex items-center gap-3 rounded-lg border border-border px-3 py-2"
            >
              <span
                className={cn(
                  'size-2.5 rounded-full',
                  c.status === 'ok'
                    ? 'bg-success'
                    : c.status === 'error'
                      ? 'bg-danger'
                      : 'bg-warning',
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="text-label text-text">{c.name}</p>
                <p className="truncate text-meta text-text-subtle">
                  {c.status === 'error'
                    ? `Sync failed: ${c.error}`
                    : `${c.busyCount} busy times · ${c.lastSyncAt ? `synced ${new Date(c.lastSyncAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'syncing'} · ${c.addressHint}`}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Sync ${c.name} now`}
                disabled={busy}
                onClick={() => void act(() => api.refreshCalendar(c.feedId))}
              >
                <RefreshCw />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Disconnect ${c.name}`}
                disabled={busy}
                onClick={() => void act(() => api.removeCalendar(c.feedId))}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      ) : list ? (
        <p className="text-meta text-text-subtle">No other calendars connected yet.</p>
      ) : null}
      <div className="rounded-lg border border-border p-3">
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
          <Field label="Calendar" htmlFor="cc-provider">
            <select
              id="cc-provider"
              className={selectCls}
              value={provider}
              onChange={(e) => setProvider(e.target.value as CalendarFeedProvider)}
            >
              {CALENDAR_FEED_PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {CALENDAR_FEED_LABELS[p]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Private iCal address" htmlFor="cc-url">
            <Input
              id="cc-url"
              value={url}
              placeholder="https://… or webcal://…"
              onChange={(e) => setUrl(e.target.value)}
            />
          </Field>
        </div>
        <p className="mt-2 text-meta text-text-subtle">{FEED_HELP[provider]}</p>
        <div className="mt-2 flex justify-end">
          <Button
            size="sm"
            loading={busy}
            disabled={!/^(https|webcal):\/\/\S+$/i.test(url.trim())}
            onClick={() =>
              void act(async () => {
                await api.connectCalendar({ provider, url: url.trim() });
                setUrl('');
              })
            }
          >
            <Plus /> Connect
          </Button>
        </div>
      </div>
      {error ? <p className="text-meta text-danger">{error}</p> : null}
    </div>
  );
}
