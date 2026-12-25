'use client';
import * as React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Globe2,
  ImagePlus,
  Lock,
  Send,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import {
  CALENDY_COLORS,
  COUNTRY_CODES,
  CreateWorldEventSchema,
  DEFAULT_WORLD_OPTIONS,
  EVENT_COVERS,
  OPEN_REGISTRATION,
  WORLD_CATEGORIES,
  WORLD_MAX_INVITED,
  addDaysYmd,
  calendyConflicts,
  calendyInstant,
  canonicalTimeZone,
  countryFlag,
  countryName,
  daysBetweenYmd,
  nextFullHour,
  timeZoneName,
  uuidv7,
  worldCategory,
  type CalendyFile,
  type CalendyItem,
  type CalendyRepeat,
  type CreateWorldEvent,
  type EventCoverId,
  type WorldAudience,
  type WorldCategory,
  type WorldEvent,
  type WorldOptions,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Switch,
  Textarea,
  TimeSelect,
  cn,
  useToast,
} from '@sampledge/ui';
import { fileToDataUrl } from '@/lib/celebrations';
import { calendarFormat, timeText } from '@/lib/calendy';
import type { DirectoryEntry } from '@/lib/engine';
import { useWorldOptions, type WorldActions } from '@/lib/world';
import { TimeZoneSelect } from '../time-zone-select';
import { PeoplePicker, selectClass } from '../workspace/work-ui';
import { FilesField, ReminderPicker, RepeatField } from './event-dialogs';
import { Cover, coverStyle, whenText } from './world-card';

export interface PublishStart {
  date: string;
  title?: string;
  /** Change this event… */
  event?: WorldEvent;
  /** …or start a new one from it. */
  copy?: boolean;
}

const STEPS = ['What', 'When and where', 'Who sees it', 'Options'] as const;
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 480, 720];
const durationText = (m: number) =>
  m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`;
const AUDIENCES: { id: WorldAudience; label: string; hint: string; icon: typeof Globe2 }[] = [
  { id: 'public', label: 'Everyone', hint: 'All of SampConnect, worldwide', icon: Globe2 },
  {
    id: 'organization',
    label: 'My organization',
    hint: 'Everyone who works here',
    icon: Building2,
  },
  {
    id: 'departments',
    label: 'Departments',
    hint: 'Everyone in the ones you pick',
    icon: UsersRound,
  },
  { id: 'groups', label: 'Teams', hint: 'Members of the teams you pick', icon: Users },
  { id: 'people', label: 'Chosen people', hint: 'Only the people you invite', icon: Lock },
];

/** Publish an event to others, or change one. */
export function PublishDialog({
  start,
  ...rest
}: {
  start: PublishStart | null;
  onClose: () => void;
  onDone: (e: WorldEvent) => void;
  actions: WorldActions;
  directory: Map<string, DirectoryEntry>;
  online: boolean;
  defaultReminders: number[];
  near: (date: string) => CalendyItem[];
}) {
  const options = useWorldOptions(!!start);
  return (
    <Dialog open={!!start} onOpenChange={(o) => !o && rest.onClose()}>
      {start ? (
        <DialogContent
          title={start.event && !start.copy ? 'Edit event' : 'Publish an event'}
          className="w-[min(960px,calc(100vw-1.5rem))]"
          data-testid="publish"
        >
          {options.data ? (
            <PublishForm
              key={`${start.event?.eventId ?? 'new'}${start.copy ? 'copy' : ''}`}
              start={start}
              options={options.data}
              {...rest}
            />
          ) : options.error || !options.online ? (
            <StateView
              state={options.online ? 'error' : 'offline'}
              title="Publishing needs a connection"
              description={options.error ?? 'Your own events can still be added offline.'}
            />
          ) : (
            <StateView state="loading" />
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function PublishForm({
  start,
  options,
  onClose,
  onDone,
  actions,
  directory,
  online,
  defaultReminders,
  near,
}: {
  start: PublishStart;
  options: WorldOptions;
  onClose: () => void;
  onDone: (e: WorldEvent) => void;
  actions: WorldActions;
  directory: Map<string, DirectoryEntry>;
  online: boolean;
  defaultReminders: number[];
  near: (date: string) => CalendyItem[];
}) {
  const { toast } = useToast();
  const e = start.event;
  const editing = !!e && !start.copy;
  const allowed: Record<WorldAudience, boolean> = {
    public: options.public !== 'off',
    organization: options.organization,
    departments: options.departments.length > 0,
    groups: options.groups.length > 0,
    people: true,
  };
  const [step, setStep] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState(e?.title ?? start.title ?? '');
  const [description, setDescription] = React.useState(e?.description ?? '');
  const [category, setCategory] = React.useState<WorldCategory>(e?.category ?? 'announcement');
  const [cover, setCover] = React.useState<EventCoverId>(e?.cover ?? 'aurora');
  const [coverUrl, setCoverUrl] = React.useState<string | null>(e?.coverUrl ?? null);
  const [color, setColor] = React.useState<string | null>(e?.color ?? null);
  const [allDay, setAllDay] = React.useState(e?.allDay ?? false);
  const [date, setDate] = React.useState(e?.date ?? start.date);
  const [until, setUntil] = React.useState(addDaysYmd(e?.date ?? start.date, (e?.days ?? 1) - 1));
  const [time, setTime] = React.useState(
    e?.time ?? nextFullHour(start.date, new Date(), calendarFormat.zone),
  );
  const [duration, setDuration] = React.useState(e?.durationMinutes ?? 60);
  const [zone, setZone] = React.useState(e?.timeZone ?? canonicalTimeZone(calendarFormat.zone));
  const [repeat, setRepeat] = React.useState<CalendyRepeat | null>(e?.repeat ?? null);
  const [location, setLocation] = React.useState(e?.location ?? '');
  const [city, setCity] = React.useState(e?.city ?? '');
  const [countries, setCountries] = React.useState<string[]>(e?.countries ?? []);
  const [link, setLink] = React.useState(start.copy && e?.meetingId ? '' : (e?.link ?? ''));
  const [videoCall, setVideoCall] = React.useState(false);
  const [kind, setKind] = React.useState<WorldAudience>(
    e?.audience.kind ??
      (['organization', 'groups', 'public', 'people'] as const).find((k) => allowed[k])!,
  );
  const [groupIds, setGroupIds] = React.useState(e?.audience.groupIds ?? []);
  const [departments, setDepartments] = React.useState(e?.audience.departments ?? []);
  const [userIds, setUserIds] = React.useState(e?.audience.userIds ?? []);
  const [announce, setAnnounce] = React.useState(true);
  const [reminders, setReminders] = React.useState(e?.reminders ?? defaultReminders);
  const [files, setFiles] = React.useState<CalendyFile[]>(editing ? e.files : []);
  const [reg, setReg] = React.useState(e?.registration ?? OPEN_REGISTRATION);
  const [opts, setOpts] = React.useState(e?.options ?? DEFAULT_WORLD_OPTIONS);
  // The same id on every retry, so a slow connection never publishes it twice.
  const eventId = React.useRef(editing ? e.eventId : uuidv7()).current;
  const cat = worldCategory(category);

  const fields = {
    title,
    description,
    category,
    color: color ?? cat.color,
    cover,
    coverUrl,
    allDay,
    date,
    time: allDay ? null : time,
    durationMinutes: duration,
    days: allDay ? Math.max(1, daysBetweenYmd(date, until) + 1) : 1,
    timeZone: zone,
    repeat,
    location,
    city,
    countries,
    link: !videoCall && link.trim() ? link.trim() : null,
    reminders,
    fileIds: files.map((f) => f.fileId),
    registration: reg,
    options: opts,
    audience: {
      kind,
      groupIds: kind === 'groups' ? groupIds : [],
      departments: kind === 'departments' ? departments : [],
      userIds: kind === 'people' ? userIds : [],
    },
  };
  const preview = { ...fields, skipped: [], nextDate: date };
  const clashes = allDay
    ? []
    : calendyConflicts(
        near(date),
        calendyInstant(date, time, zone),
        new Date(calendyInstant(date, time, zone).getTime() + duration * 60_000),
      ).filter((i) => i.world?.eventId !== eventId);
  const pickCategory = (c: WorldCategory) => {
    setCategory(c);
    if (e) return;
    const day = c === 'birthday' || c === 'important_day' || c === 'festival';
    setAllDay(day);
    setRepeat(c === 'birthday' ? { frequency: 'yearly', interval: 1 } : null);
    if (!coverUrl)
      setCover(
        (
          {
            festival: 'marigold',
            birthday: 'rose',
            conference: 'midnight',
            launch: 'launchpad',
            social: 'fiesta',
            training: 'lagoon',
            meeting: 'summit',
          } as Partial<Record<WorldCategory, EventCoverId>>
        )[c] ?? 'aurora',
      );
  };
  /** What still has to be filled in, and on which page. */
  const problem = (): [number, string] | null => {
    if (!title.trim()) return [0, 'Give it a title'];
    if (repeat?.endsOn && repeat.endsOn < date)
      return [1, 'It can’t stop repeating before it starts'];
    if (kind === 'groups' && !groupIds.length) return [2, 'Pick at least one team'];
    if (kind === 'departments' && !departments.length) return [2, 'Pick at least one department'];
    if (kind === 'people' && !userIds.length) return [2, 'Pick at least one person'];
    const ok = CreateWorldEventSchema.safeParse({ ...fields, eventId, videoCall, announce });
    if (ok.success) return null;
    const i = ok.error.issues[0]!;
    const at = String(i.path[0] ?? '');
    return [
      ['link', 'time', 'location', 'city', 'date'].includes(at) ? 1 : at === 'audience' ? 2 : 0,
      at === 'link' ? 'The link must start with https://' : i.message,
    ];
  };
  const publish = async () => {
    const bad = problem();
    if (bad) {
      setStep(bad[0]);
      return setError(bad[1]);
    }
    if (!online) return setError('You’re offline. Publish it when you’re back online.');
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await actions.update(eventId, changed(e, fields))
        : await actions.create({ ...fields, eventId, announce, videoCall } as CreateWorldEvent);
      toast({
        title:
          saved.status === 'review'
            ? 'Sent to SampConnect. It goes public once it is approved.'
            : editing
              ? 'Saved. Everyone coming sees the change.'
              : 'Published',
        tone: 'success',
      });
      onDone(saved);
    } catch (x) {
      setError((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const last = step === STEPS.length - 1;
  const canCall = options.videoCall && !allDay && !repeat && !editing;
  return (
    <form
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_290px]"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (last || editing) void publish();
        else if (!step && !title.trim()) setError('Give it a title');
        else {
          setError(null);
          setStep(step + 1);
        }
      }}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <ol className="flex gap-1.5" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className="min-w-0 flex-1">
              <button
                type="button"
                aria-current={i === step ? 'step' : undefined}
                onClick={() => setStep(i)}
                className="group w-full text-left"
                data-testid={`publish-step-${i}`}
              >
                <span
                  className={cn(
                    'block h-1.5 rounded-full transition-colors',
                    i <= step ? 'bg-accent' : 'bg-surface-raised group-hover:bg-border-strong',
                  )}
                />
                <span
                  className={cn(
                    'mt-1 block truncate text-meta',
                    i === step ? 'font-semibold text-text' : 'text-text-muted',
                  )}
                >
                  {s}
                </span>
              </button>
            </li>
          ))}
        </ol>

        {step === 0 ? (
          <>
            <Input
              value={title}
              onChange={(x) => setTitle(x.target.value)}
              placeholder="What is happening?"
              aria-label="Title"
              maxLength={200}
              autoFocus
              className="h-12 text-title"
              data-testid="publish-title"
            />
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Category">
              {WORLD_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={category === c.id}
                  onClick={() => pickCategory(c.id)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta text-text',
                    category === c.id
                      ? 'border-accent bg-accent-soft font-semibold'
                      : 'border-border hover:bg-surface-raised',
                  )}
                >
                  <span aria-hidden>{c.emoji}</span> {c.label}
                </button>
              ))}
            </div>
            <Field label="About it" htmlFor="pub-about">
              <Textarea
                id="pub-about"
                rows={5}
                maxLength={5000}
                value={description}
                onChange={(x) => setDescription(x.target.value)}
                placeholder="What to expect, who it is for, what to bring"
              />
            </Field>
            <div>
              <p className="mb-1.5 text-label text-text">Banner</p>
              <div
                className="flex flex-wrap items-center gap-2"
                role="radiogroup"
                aria-label="Banner"
              >
                {EVENT_COVERS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={!coverUrl && cover === c.id}
                    aria-label={c.label}
                    title={c.label}
                    onClick={() => {
                      setCover(c.id);
                      setCoverUrl(null);
                    }}
                    style={coverStyle(c.id)}
                    className={cn(
                      'ev-cover h-10 w-16 rounded-lg transition-transform hover:scale-105',
                      !coverUrl &&
                        cover === c.id &&
                        'ring-2 ring-text ring-offset-2 ring-offset-surface',
                    )}
                  />
                ))}
                <label className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-border-strong px-3 text-meta text-text hover:border-accent">
                  <ImagePlus className="size-4" /> {coverUrl ? 'Change picture' : 'Your picture'}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(x) => {
                      const f = x.target.files?.[0];
                      x.target.value = '';
                      if (!f) return;
                      setBusy(true);
                      fileToDataUrl(f, 1400)
                        .then((d) => actions.image(d))
                        .then((r) => setCoverUrl(r.url))
                        .catch((y: Error) =>
                          setError(y.message || 'That picture could not be used'),
                        )
                        .finally(() => setBusy(false));
                    }}
                  />
                </label>
              </div>
            </div>
          </>
        ) : step === 1 ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={allDay ? 'From' : 'Date'} htmlFor="pub-date">
                <Input
                  id="pub-date"
                  type="date"
                  required
                  value={date}
                  onChange={(x) => {
                    const d = x.target.value;
                    if (!d) return;
                    setUntil(addDaysYmd(d, Math.max(0, daysBetweenYmd(date, until))));
                    setDate(d);
                  }}
                />
              </Field>
              {allDay ? (
                <Field label="To" htmlFor="pub-until">
                  <Input
                    id="pub-until"
                    type="date"
                    min={date}
                    max={addDaysYmd(date, 59)}
                    value={until}
                    onChange={(x) => x.target.value && setUntil(x.target.value)}
                  />
                </Field>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Starts" htmlFor="pub-time">
                    <TimeSelect
                      id="pub-time"
                      stepMinutes={5}
                      value={time}
                      onChange={(x) => setTime(x.target.value)}
                      className="w-full"
                    />
                  </Field>
                  <Field label="Lasts" htmlFor="pub-dur">
                    <select
                      id="pub-dur"
                      value={duration}
                      onChange={(x) => setDuration(Number(x.target.value))}
                      className={cn(selectClass, 'h-10 w-full')}
                    >
                      {[...new Set([...DURATIONS, duration])]
                        .sort((a, b) => a - b)
                        .map((m) => (
                          <option key={m} value={m}>
                            {durationText(m)}
                          </option>
                        ))}
                    </select>
                  </Field>
                </div>
              )}
              <label className="flex items-center gap-2 text-label font-normal text-text">
                <Switch checked={allDay} onChange={setAllDay} label="All day" size="sm" /> All day
              </label>
            </div>
            {!allDay ? (
              <Field label="In the time of" htmlFor="pub-zone">
                <TimeZoneSelect id="pub-zone" value={zone} onChange={setZone} />
              </Field>
            ) : (
              <p className="text-meta text-text-muted">
                All-day events fall on this date for everyone, in their own country.
              </p>
            )}
            {!allDay && zone !== canonicalTimeZone(calendarFormat.zone) ? (
              <p className="text-meta text-text-muted">
                {timeText(calendyInstant(date, time, zone))} for you in{' '}
                {timeZoneName(calendarFormat.zone)}. Everyone sees their own time.
              </p>
            ) : null}
            {clashes.length ? (
              <p className="rounded-lg bg-warning/10 px-3 py-2 text-meta text-text">
                You already have{' '}
                {clashes
                  .map((i) => i.title)
                  .slice(0, 3)
                  .join(', ')}{' '}
                at that time.
              </p>
            ) : null}
            <RepeatField date={date} value={repeat} onChange={setRepeat} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Place" htmlFor="pub-place">
                <Input
                  id="pub-place"
                  value={location}
                  maxLength={300}
                  onChange={(x) => setLocation(x.target.value)}
                  placeholder="Venue or address"
                />
              </Field>
              <Field label="City" htmlFor="pub-city">
                <Input
                  id="pub-city"
                  value={city}
                  maxLength={100}
                  onChange={(x) => setCity(x.target.value)}
                />
              </Field>
            </div>
            <CountriesField value={countries} onChange={setCountries} />
            {canCall ? (
              <label className="flex items-center gap-2 text-label font-normal text-text">
                <Switch
                  checked={videoCall}
                  onChange={setVideoCall}
                  label="Make a SampConnect video meeting"
                  size="sm"
                />
                Make a SampConnect video meeting for it
              </label>
            ) : null}
            {videoCall && canCall ? null : (
              <Field label="Online link" htmlFor="pub-link">
                <Input
                  id="pub-link"
                  value={link}
                  maxLength={1000}
                  inputMode="url"
                  disabled={editing && !!e.meetingId}
                  onChange={(x) => setLink(x.target.value)}
                  placeholder="https://"
                />
              </Field>
            )}
          </>
        ) : step === 2 ? (
          <>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Who sees it">
              {AUDIENCES.filter((a) => allowed[a.id] || a.id === kind).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === a.id}
                  disabled={!allowed[a.id]}
                  onClick={() => setKind(a.id)}
                  data-testid={`publish-to-${a.id}`}
                  className={cn(
                    'flex items-center gap-3 rounded-xl border p-3 text-left transition disabled:opacity-50',
                    kind === a.id
                      ? 'border-accent bg-accent-soft shadow-sm'
                      : 'border-border hover:border-border-strong',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-lg',
                      kind === a.id ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text',
                    )}
                  >
                    <a.icon className="size-5" />
                  </span>
                  <span>
                    <span className="block text-label text-text">
                      {a.id === 'organization' && options.organizationName
                        ? options.organizationName
                        : a.label}
                    </span>
                    <span className="block text-meta text-text-muted">{a.hint}</span>
                  </span>
                </button>
              ))}
            </div>
            {kind === 'public' ? (
              <p className="rounded-lg bg-surface-raised px-3 py-2 text-meta text-text">
                {options.public === 'review'
                  ? 'SampConnect looks at public events before everyone can see them.'
                  : 'It appears on everyone’s Global calendar as soon as you publish it.'}{' '}
                Don’t put anything private in it.
              </p>
            ) : null}
            {kind === 'groups' ? (
              <Chips
                label="Teams"
                options={options.groups.map((g) => ({
                  id: g.groupId,
                  label: `${g.name} (${g.members})`,
                }))}
                picked={groupIds}
                onChange={setGroupIds}
              />
            ) : null}
            {kind === 'departments' ? (
              <Chips
                label="Departments"
                options={options.departments.map((d) => ({ id: d, label: d }))}
                picked={departments}
                onChange={setDepartments}
              />
            ) : null}
            {kind === 'people' ? (
              <PeoplePicker
                candidates={[...directory.values()]
                  .filter((u) => u.role !== 'guest')
                  .map((u) => u.userId)}
                picked={userIds}
                onChange={(x) => setUserIds(x.slice(0, WORLD_MAX_INVITED))}
                directory={directory}
                label="People"
              />
            ) : null}
            {!editing && kind !== 'people' ? (
              <label className="flex items-center gap-2 text-label font-normal text-text">
                <Switch checked={announce} onChange={setAnnounce} label="Notify" size="sm" />
                {kind === 'public'
                  ? 'Notify the people who follow me'
                  : 'Notify everyone it is for'}
              </label>
            ) : null}
          </>
        ) : (
          <>
            <ReminderPicker
              label="Suggested reminders"
              value={reminders}
              onChange={setReminders}
              allDay={allDay}
            />
            <div className="grid gap-x-6 sm:grid-cols-2">
              {(
                [
                  ['comments', 'Comments'],
                  ['reactions', 'Reactions'],
                  ['participants', 'Show who is going'],
                  ['sharing', 'Others may invite and share'],
                ] as const
              ).map(([k, label]) => (
                <label
                  key={k}
                  className="flex items-center gap-3 border-b border-border py-2.5 text-label font-normal text-text"
                >
                  <span className="flex-1">{label}</span>
                  <Switch
                    size="sm"
                    label={label}
                    checked={opts[k]}
                    onChange={(on) => setOpts({ ...opts, [k]: on })}
                  />
                </label>
              ))}
            </div>
            <div>
              <label className="flex items-center gap-2 text-label font-normal text-text">
                <Switch
                  size="sm"
                  label="People must register"
                  checked={reg.required}
                  onChange={(required) =>
                    setReg(required ? { ...reg, required } : OPEN_REGISTRATION)
                  }
                />
                People must register
              </label>
              {reg.required ? (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Places (empty = no limit)" htmlFor="pub-cap">
                    <Input
                      id="pub-cap"
                      type="number"
                      min={1}
                      max={1_000_000}
                      value={reg.capacity ?? ''}
                      onChange={(x) =>
                        setReg({
                          ...reg,
                          capacity: Math.floor(Number(x.target.value)) || null,
                        })
                      }
                    />
                  </Field>
                  <Field label="Last day to register" htmlFor="pub-close">
                    <Input
                      id="pub-close"
                      type="date"
                      max={date}
                      value={reg.closesOn ?? ''}
                      onChange={(x) => setReg({ ...reg, closesOn: x.target.value || null })}
                    />
                  </Field>
                </div>
              ) : null}
            </div>
            <FilesField value={files} onChange={setFiles} />
            <div>
              <p className="mb-1.5 text-label text-text">Colour on the calendar</p>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Colour">
                {[...new Set([cat.color, ...CALENDY_COLORS])].map((c) => {
                  const on = (color ?? cat.color) === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={`Colour ${c}`}
                      onClick={() => setColor(c)}
                      className={cn(
                        'flex size-7 items-center justify-center rounded-full text-white',
                        on && 'ring-2 ring-text ring-offset-2 ring-offset-surface',
                      )}
                      style={{ background: c }}
                    >
                      {on ? <Check className="size-3.5" /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {error ? (
          <p role="alert" className="text-label font-normal text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex items-center justify-end gap-2 pt-1">
          {step ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => setStep(step - 1)}
              className="me-auto"
            >
              <ArrowLeft /> Back
            </Button>
          ) : (
            <Button type="button" variant="ghost" onClick={onClose} className="me-auto">
              Cancel
            </Button>
          )}
          {editing && !last ? (
            <Button type="button" variant="secondary" onClick={() => setStep(step + 1)}>
              Next <ArrowRight />
            </Button>
          ) : null}
          <Button type="submit" disabled={busy} data-testid="publish-next">
            {editing ? (
              'Save changes'
            ) : last ? (
              <>
                <Send />{' '}
                {kind === 'public' && options.public === 'review' ? 'Send for approval' : 'Publish'}
              </>
            ) : (
              <>
                Next <ArrowRight />
              </>
            )}
          </Button>
        </div>
      </div>

      <aside className="hidden lg:block" aria-label="Preview">
        <p className="mb-2 text-overline uppercase text-text-subtle">Preview</p>
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-md">
          <Cover cover={cover} coverUrl={coverUrl} className="h-40">
            <div className="flex h-full flex-col justify-end p-3">
              <span className="text-2xl" aria-hidden>
                {cat.emoji}
              </span>
              <span className="line-clamp-2 font-display text-title font-bold leading-snug">
                {title || 'Your event'}
              </span>
            </div>
          </Cover>
          <div className="flex flex-col gap-1 p-3 text-meta text-text-muted">
            <span className="text-label text-text">{whenText(preview)}</span>
            {[location, city].filter(Boolean).join(', ') ||
              (videoCall ? 'SampConnect video' : cat.label)}
            <span className="mt-1 line-clamp-4 text-text">{description}</span>
            <span className="mt-1 font-medium text-text">
              {AUDIENCES.find((a) => a.id === kind)!.label}
              {countries.length ? ` · ${countries.map(countryFlag).join(' ')}` : ''}
            </span>
          </div>
        </div>
      </aside>
    </form>
  );
}

/** Only what differs is sent, so an edit never overwrites what wasn't touched. */
function changed<T extends Record<string, unknown>>(e: WorldEvent, next: T): Partial<T> {
  const was: Record<string, unknown> = {
    ...e,
    fileIds: e.files.map((f) => f.fileId),
    audience: {
      kind: e.audience.kind,
      groupIds: e.audience.groupIds ?? [],
      departments: e.audience.departments ?? [],
      userIds: e.audience.kind === 'people' ? (e.audience.userIds ?? []) : [],
    },
  };
  return Object.fromEntries(
    Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k])),
  ) as Partial<T>;
}

function Chips({
  label,
  options,
  picked,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  picked: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((o) => {
        const on = picked.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? picked.filter((x) => x !== o.id) : [...picked, o.id])}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta',
              on
                ? 'border-accent bg-accent-soft font-medium text-text'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {on ? <Check className="size-3" /> : null} {o.label}
          </button>
        );
      })}
    </div>
  );
}

const COUNTRIES = COUNTRY_CODES.map((c) => ({ code: c, name: countryName(c) })).sort((a, b) =>
  a.name.localeCompare(b.name),
);
/** Countries an event is about; none = the whole world. */
export function CountriesField({
  value,
  onChange,
  label = 'Countries (none = worldwide)',
  max = 30,
}: {
  value: string[];
  onChange: (codes: string[]) => void;
  label?: string;
  max?: number;
}) {
  const id = React.useId();
  return (
    <div>
      <Field label={label} htmlFor={id}>
        <select
          id={id}
          value=""
          disabled={value.length >= max}
          onChange={(e) => e.target.value && onChange([...value, e.target.value])}
          className={cn(selectClass, 'h-10 w-full')}
        >
          <option value="">Add a country</option>
          {COUNTRIES.filter((c) => !value.includes(c.code)).map((c) => (
            <option key={c.code} value={c.code}>
              {countryFlag(c.code)} {c.name}
            </option>
          ))}
        </select>
      </Field>
      {value.length ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {value.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChange(value.filter((x) => x !== c))}
              aria-label={`Remove ${countryName(c)}`}
              className="flex items-center gap-1.5 rounded-full bg-surface-raised px-2.5 py-1 text-meta text-text"
            >
              {countryFlag(c)} {countryName(c)} <X className="size-3 text-text-muted" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
