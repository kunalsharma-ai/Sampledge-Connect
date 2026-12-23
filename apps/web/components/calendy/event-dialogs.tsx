'use client';
import * as React from 'react';
import {
  Bell,
  CalendarDays,
  Check,
  ExternalLink,
  HelpCircle,
  MapPin,
  Pencil,
  Repeat,
  Trash2,
  UserRound,
  Video,
  X,
} from 'lucide-react';
import {
  CALENDY_COLORS,
  CALENDY_MAX_GUESTS,
  CALENDY_MAX_REMINDERS,
  CALENDY_REMINDER_PRESETS,
  CALENDY_TYPES,
  CreateCalendyEventSchema,
  SPECIAL_DAY_KIND_LABELS,
  addDaysYmd,
  calendyReminderLabel,
  calendyType,
  daysBetweenYmd,
  describeCalendyRepeat,
  uuidv7,
  type CalendyEvent,
  type CalendyItem,
  type CalendyRepeat,
  type CalendyType,
  type CreateCalendyEvent,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Switch,
  Textarea,
  TimeSelect,
  cn,
} from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { DEVICE_ZONE, clockText, dayText, type Calendy } from '@/lib/calendy';
import { avatarUrl } from '../workspace/helpers';
import { PeoplePicker, selectClass } from '../workspace/work-ui';
import { KindMark } from './views';

const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 480];
const durationLabel = (m: number) =>
  m < 60 ? `${m} minutes` : `${m / 60} ${m === 60 ? 'hour' : 'hours'}`;

export interface EditorStart {
  date: string;
  time?: string;
  type?: CalendyType;
  /** Edit this event… */
  event?: CalendyEvent;
  /** …or only this day of it (the day is taken out and saved as its own event). */
  only?: string;
}

/** Create or change an event. Everything on it is saved; nothing here is decoration. */
export function EventEditor({
  start,
  onClose,
  calendy,
  directory,
  canInvite,
  canRemind,
  onScheduleMeeting,
}: {
  start: EditorStart | null;
  onClose: () => void;
  calendy: Calendy;
  directory: Map<string, DirectoryEntry>;
  canInvite: boolean;
  canRemind: boolean;
  onScheduleMeeting?: () => void;
}) {
  return (
    <Dialog open={!!start} onOpenChange={(o) => !o && onClose()}>
      {start ? (
        <DialogContent
          title={start.event ? (start.only ? 'Change this day' : 'Edit event') : 'New event'}
          className="w-[min(620px,calc(100vw-2rem))]"
        >
          <EditorForm
            key={`${start.event?.eventId ?? 'new'}${start.only ?? ''}`}
            start={start}
            onClose={onClose}
            calendy={calendy}
            directory={directory}
            canInvite={canInvite}
            canRemind={canRemind}
            onScheduleMeeting={onScheduleMeeting}
          />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function EditorForm({
  start,
  onClose,
  calendy,
  directory,
  canInvite,
  canRemind,
  onScheduleMeeting,
}: {
  start: EditorStart;
  onClose: () => void;
  calendy: Calendy;
  directory: Map<string, DirectoryEntry>;
  canInvite: boolean;
  canRemind: boolean;
  onScheduleMeeting?: () => void;
}) {
  const e = start.event;
  const first = start.only ?? e?.date ?? start.date;
  const [title, setTitle] = React.useState(e?.title ?? '');
  const [type, setType] = React.useState<CalendyType>(e?.type ?? start.type ?? 'personal');
  const [color, setColor] = React.useState<string | null>(e?.color ?? null);
  const [allDay, setAllDay] = React.useState(e?.allDay ?? false);
  const [date, setDate] = React.useState(first);
  const [until, setUntil] = React.useState(addDaysYmd(first, (e?.days ?? 1) - 1));
  const [time, setTime] = React.useState(e?.time ?? start.time ?? '09:00');
  const [duration, setDuration] = React.useState(e?.durationMinutes ?? 30);
  const [repeat, setRepeat] = React.useState<CalendyRepeat | null>(
    start.only ? null : (e?.repeat ?? null),
  );
  const [reminders, setReminders] = React.useState<number[]>(
    e?.reminders ?? (canRemind ? calendy.prefs.defaultReminders : []),
  );
  const [custom, setCustom] = React.useState<{ n: string; unit: number } | null>(null);
  const [location, setLocation] = React.useState(e?.location ?? '');
  const [link, setLink] = React.useState(e?.link ?? '');
  const [description, setDescription] = React.useState(e?.description ?? '');
  const [guestIds, setGuestIds] = React.useState(e?.guests.map((g) => g.userId) ?? []);
  const [inviting, setInviting] = React.useState(!!e?.guests.length);
  const [error, setError] = React.useState<string | null>(null);

  const people = React.useMemo(
    () =>
      [...directory.values()]
        .filter((u) => u.userId !== calendy.me && u.role !== 'guest')
        .map((u) => u.userId),
    [directory, calendy.me],
  );
  const pickType = (t: CalendyType) => {
    setType(t);
    if (!e) {
      // What these usually are; still yours to change.
      const yearly = t === 'birthday' || t === 'anniversary';
      setAllDay(yearly || t === 'occasion');
      setRepeat(yearly ? { frequency: 'yearly', interval: 1 } : null);
      if (canRemind)
        setReminders(
          yearly ? [1440, 0] : t === 'deadline' ? [1440, 60] : calendy.prefs.defaultReminders,
        );
    }
  };
  const toggleReminder = (m: number) =>
    setReminders((r) =>
      r.includes(m)
        ? r.filter((x) => x !== m)
        : r.length < CALENDY_MAX_REMINDERS
          ? [...r, m].sort((a, b) => a - b)
          : r,
    );

  const save = () => {
    const fields = {
      title,
      type,
      color: color ?? calendyType(type).color,
      description,
      location,
      link: link.trim() ? link.trim() : null,
      allDay,
      date,
      time: allDay ? null : time,
      durationMinutes: duration,
      days: allDay ? Math.max(1, daysBetweenYmd(date, until) + 1) : 1,
      timeZone: e && !start.only ? e.timeZone : DEVICE_ZONE,
      repeat,
      reminders,
      guestIds,
    };
    const eventId = e && !start.only ? e.eventId : uuidv7();
    const ok = CreateCalendyEventSchema.safeParse({ ...fields, eventId });
    if (!ok.success) return setError(ok.error.issues[0]?.message ?? 'Check the details');
    if (repeat?.endsOn && repeat.endsOn < date)
      return setError('It can’t stop repeating before it starts');
    if (e && !start.only) void calendy.actions.update(e.eventId, fields);
    else {
      if (e && start.only) void calendy.actions.skip(e, start.only);
      void calendy.actions.create({ ...fields, eventId } as CreateCalendyEvent);
    }
    onClose();
  };

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
      className="flex flex-col gap-4"
      data-testid="calendy-editor"
    >
      <Input
        value={title}
        onChange={(ev) => setTitle(ev.target.value)}
        placeholder="Add a title"
        aria-label="Title"
        maxLength={200}
        autoFocus
        className="h-12 text-title"
      />
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Type">
        {CALENDY_TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={type === t.id}
            onClick={() => pickType(t.id)}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta text-text transition-colors',
              type === t.id ? 'font-semibold' : 'border-border hover:bg-surface-raised',
            )}
            style={
              type === t.id
                ? {
                    borderColor: t.color,
                    background: `color-mix(in oklab, ${t.color} 20%, transparent)`,
                  }
                : undefined
            }
          >
            <span aria-hidden>{t.emoji}</span> {t.label}
          </button>
        ))}
      </div>
      {type === 'meeting' && onScheduleMeeting && !e ? (
        <p className="flex flex-wrap items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-meta text-text">
          <Video className="size-4 text-accent" />
          <span className="min-w-0 flex-1">Need a SampConnect call with a join link?</span>
          <Button type="button" size="sm" variant="secondary" onClick={onScheduleMeeting}>
            Schedule a video meeting
          </Button>
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={allDay ? 'From' : 'Date'} htmlFor="cy-date">
          <Input
            id="cy-date"
            type="date"
            required
            value={date}
            onChange={(ev) => {
              const d = ev.target.value;
              if (!d) return;
              setUntil(addDaysYmd(d, Math.max(0, daysBetweenYmd(date, until))));
              setDate(d);
            }}
          />
        </Field>
        {allDay ? (
          <Field label="To" htmlFor="cy-until">
            <Input
              id="cy-until"
              type="date"
              min={date}
              max={addDaysYmd(date, 59)}
              value={until}
              onChange={(ev) => ev.target.value && setUntil(ev.target.value)}
            />
          </Field>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" htmlFor="cy-time">
              <TimeSelect
                id="cy-time"
                stepMinutes={5}
                value={time}
                onChange={(ev) => setTime(ev.target.value)}
                className="w-full"
              />
            </Field>
            <Field label="Lasts" htmlFor="cy-dur">
              <select
                id="cy-dur"
                value={duration}
                onChange={(ev) => setDuration(Number(ev.target.value))}
                className={cn(selectClass, 'h-10 w-full')}
              >
                {[...new Set([...DURATIONS, duration])]
                  .sort((a, b) => a - b)
                  .map((m) => (
                    <option key={m} value={m}>
                      {durationLabel(m)}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
        )}
        <label className="flex items-center gap-2 text-label font-normal text-text">
          <Switch checked={allDay} onChange={setAllDay} label="All day" size="sm" /> All day
        </label>
        {e && !start.only && e.timeZone !== DEVICE_ZONE && !allDay ? (
          <p className="text-meta text-text-muted">Times are in {e.timeZone.replace('_', ' ')}.</p>
        ) : null}
      </div>

      {start.only ? null : <RepeatField date={date} value={repeat} onChange={setRepeat} />}

      {canRemind ? (
        <fieldset>
          <legend className="mb-1.5 flex items-center gap-1.5 text-label text-text">
            <Bell className="size-4" /> Remind me
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {[...new Set([...CALENDY_REMINDER_PRESETS, ...reminders])]
              .filter((m) => !allDay || m % 1440 === 0 || reminders.includes(m))
              .sort((a, b) => a - b)
              .map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={reminders.includes(m)}
                  onClick={() => toggleReminder(m)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-meta',
                    reminders.includes(m)
                      ? 'border-accent bg-accent-soft font-medium text-text'
                      : 'border-border text-text-muted hover:text-text',
                  )}
                >
                  {calendyReminderLabel(m, allDay)}
                </button>
              ))}
            <button
              type="button"
              onClick={() => setCustom(custom ? null : { n: '2', unit: 60 })}
              className="rounded-full border border-dashed border-border-strong px-2.5 py-1 text-meta text-text-muted hover:text-text"
            >
              Custom
            </button>
          </div>
          {custom ? (
            <div className="mt-2 flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={99}
                value={custom.n}
                aria-label="How long before"
                onChange={(ev) => setCustom({ ...custom, n: ev.target.value })}
                className="w-20"
              />
              <select
                value={custom.unit}
                aria-label="Unit"
                onChange={(ev) => setCustom({ ...custom, unit: Number(ev.target.value) })}
                className={cn(selectClass, 'h-10 w-auto')}
              >
                <option value={1}>minutes before</option>
                <option value={60}>hours before</option>
                <option value={1440}>days before</option>
                <option value={10080}>weeks before</option>
              </select>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!(Number(custom.n) > 0) || Number(custom.n) * custom.unit > 40_320}
                onClick={() => {
                  const m = Math.round(Number(custom.n) * custom.unit);
                  if (!reminders.includes(m)) toggleReminder(m);
                  setCustom(null);
                }}
              >
                Add
              </Button>
              <span className="text-meta text-text-subtle">Up to 4 weeks</span>
            </div>
          ) : null}
        </fieldset>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Place" htmlFor="cy-loc">
          <Input
            id="cy-loc"
            value={location}
            maxLength={300}
            onChange={(ev) => setLocation(ev.target.value)}
            placeholder="Where is it?"
          />
        </Field>
        <Field label="Meeting link" htmlFor="cy-link">
          <Input
            id="cy-link"
            value={link}
            maxLength={1000}
            inputMode="url"
            onChange={(ev) => setLink(ev.target.value)}
            placeholder="https://"
          />
        </Field>
      </div>
      <Field label="Notes" htmlFor="cy-notes">
        <Textarea
          id="cy-notes"
          rows={3}
          maxLength={5000}
          value={description}
          onChange={(ev) => setDescription(ev.target.value)}
        />
      </Field>

      {canInvite ? (
        <div>
          <label className="flex items-center gap-2 text-label font-normal text-text">
            <Switch
              checked={inviting}
              size="sm"
              label="Invite people"
              onChange={(on) => {
                setInviting(on);
                if (!on) setGuestIds([]);
              }}
            />
            Invite people{guestIds.length ? ` (${guestIds.length})` : ''}
          </label>
          {inviting ? (
            <div className="mt-2">
              <PeoplePicker
                candidates={people}
                picked={guestIds}
                onChange={(ids) => setGuestIds(ids.slice(0, CALENDY_MAX_GUESTS))}
                directory={directory}
                label="Guests"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Colour">
        {[...new Set([calendyType(type).color, ...CALENDY_COLORS])].map((c) => {
          const on = (color ?? calendyType(type).color) === c;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`Colour ${c}`}
              onClick={() => setColor(c)}
              className={cn(
                'flex size-7 items-center justify-center rounded-full text-white transition-transform hover:scale-110',
                on && 'ring-2 ring-text ring-offset-2 ring-offset-surface',
              )}
              style={{ background: c }}
            >
              {on ? <Check className="size-3.5" /> : null}
            </button>
          );
        })}
      </div>

      {error ? (
        <p role="alert" className="text-label font-normal text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" data-testid="calendy-save">
          Save
        </Button>
      </div>
    </form>
  );
}

function RepeatField({
  date,
  value,
  onChange,
}: {
  date: string;
  value: CalendyRepeat | null;
  onChange: (r: CalendyRepeat | null) => void;
}) {
  const r = value;
  const ends = r?.endsOn ? 'on' : r?.endsAfter ? 'after' : 'never';
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const set = (patch: Partial<CalendyRepeat>) => onChange({ ...r!, ...patch });
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Repeat className="size-4 text-text-muted" />
        <select
          aria-label="Repeat"
          value={r?.frequency ?? ''}
          onChange={(e) =>
            onChange(
              e.target.value
                ? { frequency: e.target.value as CalendyRepeat['frequency'], interval: 1 }
                : null,
            )
          }
          className={cn(selectClass, 'h-9 w-auto')}
        >
          <option value="">Does not repeat</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
        {r ? (
          <>
            <span className="text-meta text-text-muted">every</span>
            <Input
              type="number"
              min={1}
              max={99}
              value={r.interval}
              aria-label="Repeat every"
              onChange={(e) =>
                set({ interval: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })
              }
              className="h-9 w-16"
            />
            <select
              aria-label="Ends"
              value={ends}
              onChange={(e) =>
                set({
                  endsOn: e.target.value === 'on' ? addDaysYmd(date, 90) : undefined,
                  endsAfter: e.target.value === 'after' ? 10 : undefined,
                })
              }
              className={cn(selectClass, 'h-9 w-auto')}
            >
              <option value="never">No end</option>
              <option value="on">Until a date</option>
              <option value="after">A number of times</option>
            </select>
            {ends === 'on' ? (
              <Input
                type="date"
                min={date}
                value={r.endsOn}
                aria-label="Repeat until"
                onChange={(e) => e.target.value && set({ endsOn: e.target.value })}
                className="h-9 w-40"
              />
            ) : ends === 'after' ? (
              <Input
                type="number"
                min={2}
                max={999}
                value={r.endsAfter}
                aria-label="How many times"
                onChange={(e) =>
                  set({ endsAfter: Math.max(2, Math.min(999, Number(e.target.value) || 2)) })
                }
                className="h-9 w-20"
              />
            ) : null}
          </>
        ) : null}
      </div>
      {r?.frequency === 'weekly' ? (
        <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="On these days">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const days = r.weekdays ?? [day];
            const on = days.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const next = on ? days.filter((x) => x !== d) : [...days, d];
                  if (next.length) set({ weekdays: next });
                }}
                className={cn(
                  'h-8 w-11 rounded-md text-meta',
                  on ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text-muted',
                )}
              >
                {WEEK[d]}
              </button>
            );
          })}
        </div>
      ) : null}
      {r ? (
        <p className="mt-2 text-meta text-text-muted">{describeCalendyRepeat(r, date)}</p>
      ) : null}
    </div>
  );
}

const RESPONSE = {
  accepted: { label: 'Coming', tone: 'text-success' },
  maybe: { label: 'Maybe', tone: 'text-warning' },
  declined: { label: 'Not coming', tone: 'text-danger' },
  pending: { label: 'No answer yet', tone: 'text-text-subtle' },
} as const;

/** One thing on the calendar, opened. */
export function ItemDialog({
  item,
  onClose,
  calendy,
  onEdit,
  onOpenMeeting,
  onOpenBirthday,
  onHideDay,
}: {
  item: CalendyItem | null;
  onClose: () => void;
  calendy: Calendy;
  onEdit: (s: EditorStart) => void;
  onOpenMeeting?: (id: string, startsAt: string) => void;
  onOpenBirthday?: (userId: string) => void;
  onHideDay: (id: string) => void;
}) {
  const [asking, setAsking] = React.useState<'edit' | 'delete' | null>(null);
  React.useEffect(() => setAsking(null), [item]);
  if (!item) return null;
  const i = item;
  const e = i.event;
  const mine = e?.ownerId === calendy.me;
  const answer = e?.guests.find((g) => g.userId === calendy.me)?.response;
  const long = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } as const;
  const when =
    i.lastDate !== i.date && i.allDay
      ? `${dayText(i.date, long)} to ${dayText(i.lastDate, long)}`
      : `${dayText(i.date, long)}${
          i.time
            ? `, ${clockText(i.time)} to ${i.end.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
            : ''
        }`;
  const act = (kind: 'edit' | 'delete', scope: 'all' | 'one') => {
    if (!e) return;
    if (kind === 'edit')
      onEdit({
        date: e.date,
        event: e,
        only: scope === 'one' && e.repeat ? i.occurrence : undefined,
      });
    else if (scope === 'one' && e.repeat) void calendy.actions.skip(e, i.occurrence!);
    else void calendy.actions.remove(e);
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={i.title}
        className="w-[min(480px,calc(100vw-2rem))]"
        data-testid="calendy-item"
      >
        <div
          className="mb-4 flex items-center gap-4 rounded-2xl p-4"
          style={{ background: `color-mix(in oklab, ${i.color} 16%, transparent)` }}
        >
          <span aria-hidden className="cy-special-emoji text-4xl">
            {i.emoji}
          </span>
          <div className="min-w-0">
            <p className="text-label text-text">{when}</p>
            {i.special ? (
              <p className="mt-1 flex items-center gap-1.5 text-meta text-text">
                <KindMark kind={i.special.kind} />
                {SPECIAL_DAY_KIND_LABELS[i.special.kind]}
                {i.special.officialIn.length ? ` in ${i.special.officialIn.join(', ')}` : ''}
              </p>
            ) : null}
            {e?.repeat ? (
              <p className="mt-1 flex items-center gap-1.5 text-meta text-text-muted">
                <Repeat className="size-3.5" /> {describeCalendyRepeat(e.repeat, e.date)}
              </p>
            ) : null}
          </div>
        </div>

        {i.special ? (
          <>
            <p className="text-body text-text">{i.special.about}</p>
            {i.special.moon ? (
              <p className="mt-2 text-meta text-text-muted">
                The date follows the moon and may move by a day.
              </p>
            ) : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => (onHideDay(i.special!.id), onClose())}>
                Don’t show this day
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  onEdit({ date: i.date, type: 'occasion' });
                  onClose();
                }}
              >
                <CalendarDays /> Plan something
              </Button>
            </div>
          </>
        ) : null}
        {i.meetingId ? (
          <div className="flex justify-end">
            <Button
              onClick={() => (onOpenMeeting?.(i.meetingId!, i.start.toISOString()), onClose())}
            >
              <Video /> Open in Calendar & Meetings
            </Button>
          </div>
        ) : null}
        {i.userId ? (
          <div className="flex justify-end">
            <Button onClick={() => (onOpenBirthday?.(i.userId!), onClose())}>
              Open birthday page
            </Button>
          </div>
        ) : null}

        {e ? (
          <div className="flex flex-col gap-3">
            {!mine ? (
              <p className="flex items-center gap-2 text-label font-normal text-text">
                <UserRound className="size-4 text-text-muted" /> {e.ownerName} invited you
              </p>
            ) : null}
            {e.location ? (
              <p className="flex items-start gap-2 text-label font-normal text-text">
                <MapPin className="mt-0.5 size-4 shrink-0 text-text-muted" /> {e.location}
              </p>
            ) : null}
            {e.link ? (
              <a
                href={e.link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 break-all text-label font-normal text-accent hover:underline"
              >
                <ExternalLink className="size-4 shrink-0" /> {e.link}
              </a>
            ) : null}
            {e.description ? (
              <p className="whitespace-pre-wrap break-words text-body text-text">{e.description}</p>
            ) : null}
            {e.reminders.length ? (
              <p className="flex items-start gap-2 text-meta text-text-muted">
                <Bell className="mt-0.5 size-3.5 shrink-0" />
                {e.reminders.map((m) => calendyReminderLabel(m, e.allDay)).join(', ')}
              </p>
            ) : null}
            {e.guests.length ? (
              <ul className="flex flex-col gap-1.5" aria-label="Guests">
                {e.guests.map((g) => (
                  <li key={g.userId} className="flex items-center gap-2 text-label font-normal">
                    <Avatar name={g.name || 'Guest'} src={avatarUrl(g.avatarUrl)} size="xs" />
                    <span className="min-w-0 flex-1 truncate text-text">
                      {g.userId === calendy.me ? 'You' : g.name || 'Guest'}
                    </span>
                    <span className={cn('text-meta', RESPONSE[g.response].tone)}>
                      {RESPONSE[g.response].label}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {!mine ? (
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Your answer">
                {(
                  [
                    ['accepted', 'Accept', Check],
                    ['maybe', 'Maybe', HelpCircle],
                    ['declined', 'Decline', X],
                  ] as const
                ).map(([r, label, Icon]) => (
                  <Button
                    key={r}
                    variant={answer === r ? 'primary' : 'secondary'}
                    aria-pressed={answer === r}
                    onClick={() => {
                      void calendy.actions.rsvp(e, r);
                      onClose();
                    }}
                  >
                    <Icon /> {label}
                  </Button>
                ))}
              </div>
            ) : asking ? (
              <div className="rounded-xl border border-border p-3" data-testid="calendy-scope">
                <p className="mb-2 text-label text-text">
                  {asking === 'edit' ? 'Change' : 'Delete'}
                  {e.repeat ? ' which days?' : ' this event?'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {e.repeat ? (
                    <Button size="sm" variant="secondary" onClick={() => act(asking, 'one')}>
                      Only this day
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant={asking === 'delete' ? 'danger' : 'primary'}
                    onClick={() => act(asking, 'all')}
                  >
                    {e.repeat ? 'All days' : 'Delete'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setAsking('delete')}>
                  <Trash2 /> Delete
                </Button>
                <Button onClick={() => (e.repeat ? setAsking('edit') : act('edit', 'all'))}>
                  <Pencil /> Edit
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
