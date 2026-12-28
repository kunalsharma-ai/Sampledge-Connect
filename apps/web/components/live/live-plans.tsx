'use client';
import * as React from 'react';
import {
  Bell,
  CalendarClock,
  CalendarPlus,
  ImagePlus,
  Pencil,
  Radio,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import {
  LIVE_AUDIENCES,
  LIVE_CATEGORIES,
  LIVE_DESCRIPTION_MAX,
  LIVE_EVENT_AHEAD_DAYS,
  LIVE_EVENT_REMINDERS,
  LIVE_TITLE_MAX,
  liveCategoryLabel,
  uuidv7,
  zonedParts,
  zonedTime,
  type LiveAudience,
  type LiveCategory,
  type LiveEvent,
  type LiveEventMe,
  type LiveEventPage,
  type LiveSetup,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Switch,
  Textarea,
  useToast,
} from '@sampledge/ui';
import { liveError, useLiveApi, useLiveData, useLiveLater, useLiveQueued } from '@/lib/live';
import { PersonLine, Tabs } from '../network/ui';
import {
  CoverBox,
  EventCard,
  GRID,
  LiveSearch,
  LoadingCards,
  liveWhen,
  type LiveNav,
} from './live-cards';
import { InvitePicker, LANGUAGES, SELECT, smallCover } from './go-live';
import { ShareLiveDialog } from './live-share';
import { AudienceTag, LiveBadge, LiveState } from './live-ui';

export const ownZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export function ZoneSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (z: string) => void;
}) {
  const zones = React.useMemo(
    () => [...new Set([value, 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort(),
    [value],
  );
  return (
    <select id={id} className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
      {zones.map((z) => (
        <option key={z} value={z}>
          {z.replace(/_/g, ' ')}
        </option>
      ))}
    </select>
  );
}

const two = (n: number) => String(n).padStart(2, '0');
/** What a date and time field shows for an instant, seen in `tz`. */
const wall = (at: Date, tz: string) => {
  const p = zonedParts(at, tz);
  return {
    date: `${p.year}-${two(p.month)}-${two(p.day)}`,
    time: `${two(p.hour)}:${two(p.minute)}`,
  };
};
function instant(date: string, time: string, tz: string): Date | null {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  if (!y || !m || !d || h === undefined || min === undefined || Number.isNaN(min)) return null;
  return new Date(zonedTime(y, m, d, h, tz).getTime() + min * 60_000);
}
const reminderLabel = (m: number) =>
  m === 0
    ? 'When it starts'
    : m === 1440
      ? 'One day before'
      : m === 60
        ? 'One hour before'
        : `${m} minutes before`;

export function UpcomingTab({ nav, mayPlan }: { nav: LiveNav; mayPlan: boolean }) {
  const [tab, setTab] = React.useState<'all' | 'going' | 'mine'>('all');
  const [q, setQ] = React.useState('');
  const { data, error, reload } = useLiveData<LiveEventPage>(
    `/events${tab === 'all' ? '' : `?tab=${tab}`}`,
    60_000,
  );
  const items = (data?.items ?? []).filter((e) =>
    `${e.title} ${e.host.displayName} ${e.room?.name ?? ''} ${liveCategoryLabel(e.category)}`
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'all', label: 'Everything' },
            { id: 'going', label: 'Registered' },
            { id: 'mine', label: 'Planned by me' },
          ]}
        />
        <LiveSearch value={q} onChange={setQ} label="Search planned broadcasts" />
        {mayPlan ? (
          <Button className="ms-auto" onClick={() => nav.plan()} data-testid="live-plan">
            <CalendarPlus /> Plan a broadcast
          </Button>
        ) : null}
      </div>
      {items.length ? (
        <div className={GRID}>
          {items.map((e) => (
            <EventCard key={e.eventId} event={e} onOpen={() => nav.event(e.eventId)} />
          ))}
        </div>
      ) : error && !data ? (
        <LiveState
          kind="error"
          title="Couldn’t load planned broadcasts"
          description={error}
          action={{ label: 'Try again', onClick: () => void reload() }}
        />
      ) : data ? (
        <LiveState
          kind="empty"
          title={
            q
              ? 'Nothing matches'
              : tab === 'mine'
                ? 'You haven’t planned a broadcast'
                : tab === 'going'
                  ? 'You haven’t registered for one'
                  : 'Nothing is planned yet'
          }
          description="People see the date in their own time zone and can ask for a reminder."
          action={
            mayPlan && !q ? { label: 'Plan a broadcast', onClick: () => nav.plan() } : undefined
          }
        />
      ) : (
        <LoadingCards />
      )}
    </div>
  );
}

// ─── planning ───────────────────────────────────────────────────────────────

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];

export function PlanDialog({
  event,
  setup,
  onClose,
  onSaved,
}: {
  event?: LiveEvent;
  setup: LiveSetup;
  onClose: () => void;
  /** Null: kept here until there is a connection. */
  onSaved: (e: LiveEvent | null) => void;
}) {
  const api = useLiveApi();
  const later = useLiveLater();
  const { toast } = useToast();
  const id = React.useId();
  const [zone, setZone] = React.useState(event?.timeZone ?? ownZone);
  const [at, setAt] = React.useState(() =>
    wall(
      event
        ? new Date(event.startsAt)
        : new Date(Math.ceil((Date.now() + 86_400_000) / 1_800_000) * 1_800_000),
      zone,
    ),
  );
  const [v, setV] = React.useState({
    title: event?.title ?? '',
    description: event?.description ?? '',
    category: event?.category ?? ('social' as LiveCategory),
    language: event?.language ?? setup.last?.language ?? 'en',
    audience: (event?.audience ??
      (setup.audiences.includes('followers') ? 'followers' : setup.audiences[0])) as LiveAudience,
    groupId: event?.groupId ?? setup.groups[0]?.groupId ?? null,
    invitedUserIds: event?.invitedUserIds ?? [],
    minutes: event?.minutes ?? 60,
    registration: event?.registration ?? false,
    guestIds: event?.guests.map((g) => g.userId) ?? [],
  });
  const [calendar, setCalendar] = React.useState(true);
  const [cover, setCover] = React.useState<{ blob: Blob; url: string } | null>(null);
  React.useEffect(() => () => void (cover && URL.revokeObjectURL(cover.url)), [cover]);
  const [busy, setBusy] = React.useState(false);
  const [tried, setTried] = React.useState(false);
  const clientEventId = React.useRef(uuidv7());
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const starts = instant(at.date, at.time, zone);
  const problems = {
    title: v.title.trim() ? null : 'Give it a title',
    time: !starts
      ? 'Choose a date and time'
      : starts.getTime() < Date.now()
        ? 'Choose a time in the future'
        : starts.getTime() > Date.now() + LIVE_EVENT_AHEAD_DAYS * 86_400_000
          ? `At most ${LIVE_EVENT_AHEAD_DAYS} days ahead`
          : null,
    who:
      v.audience === 'group' && !v.groupId
        ? 'Choose a group'
        : v.audience === 'private' && !v.invitedUserIds.length
          ? 'Invite at least one person'
          : null,
  };
  const save = async () => {
    setTried(true);
    if (Object.values(problems).some(Boolean)) return;
    setBusy(true);
    try {
      const body = {
        ...v,
        groupId: v.audience === 'group' ? v.groupId : null,
        invitedUserIds: v.audience === 'private' ? v.invitedUserIds : [],
        startsAt: starts!.toISOString(),
        timeZone: zone,
      };
      let saved = event
        ? await later<LiveEvent>(
            'PATCH',
            `/events/${event.eventId}`,
            `Change the plan “${v.title}”`,
            body,
          )
        : await later<LiveEvent>('POST', '/events', `Plan “${v.title}”`, {
            ...body,
            calendar,
            clientEventId: clientEventId.current,
          });
      if (!saved) {
        toast({
          title: 'Kept on this device',
          description: cover
            ? 'The plan is sent when you are connected again. Add the cover picture after that.'
            : 'It is sent when you are connected again.',
        });
        return onSaved(null);
      }
      if (cover) saved = await api.upload<LiveEvent>(`/events/${saved.eventId}/cover`, cover.blob);
      toast({
        title: event ? 'Saved' : 'Planned',
        description: event ? 'People who registered hear about a new time.' : undefined,
        tone: 'success',
      });
      onSaved(saved);
    } catch (e) {
      toast({ title: liveError(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const lengths = [...new Set([...LENGTHS, v.minutes])]
    .filter((m) => m <= setup.maxMinutes || m === v.minutes)
    .sort((a, b) => a - b);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={event ? 'Change the plan' : 'Plan a broadcast'}
        description="It appears under Upcoming for the people it is for."
        className="w-[min(680px,calc(100vw-2rem))]"
        data-testid="live-plan-dialog"
      >
        <form
          className="max-h-[70vh] space-y-4 overflow-y-auto px-1"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field
            label="Title"
            htmlFor={`${id}-t`}
            error={tried ? (problems.title ?? undefined) : undefined}
          >
            <Input
              id={`${id}-t`}
              value={v.title}
              maxLength={LIVE_TITLE_MAX}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          <Field label="Description (optional)" htmlFor={`${id}-d`}>
            <Textarea
              id={`${id}-d`}
              rows={2}
              value={v.description}
              maxLength={LIVE_DESCRIPTION_MAX}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Date"
              htmlFor={`${id}-date`}
              error={tried ? (problems.time ?? undefined) : undefined}
            >
              <Input
                id={`${id}-date`}
                type="date"
                value={at.date}
                onChange={(e) => setAt((x) => ({ ...x, date: e.target.value }))}
              />
            </Field>
            <Field label="Time" htmlFor={`${id}-time`}>
              <Input
                id={`${id}-time`}
                type="time"
                value={at.time}
                onChange={(e) => setAt((x) => ({ ...x, time: e.target.value }))}
              />
            </Field>
            <Field label="Time zone" htmlFor={`${id}-zone`} hint="Others see it in their own">
              <ZoneSelect id={`${id}-zone`} value={zone} onChange={setZone} />
            </Field>
            <Field label="Length" htmlFor={`${id}-len`}>
              <select
                id={`${id}-len`}
                className={SELECT}
                value={v.minutes}
                onChange={(e) => set({ minutes: Number(e.target.value) })}
              >
                {lengths.map((m) => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Category" htmlFor={`${id}-cat`}>
              <select
                id={`${id}-cat`}
                className={SELECT}
                value={v.category}
                onChange={(e) => set({ category: e.target.value as LiveCategory })}
              >
                {LIVE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Language" htmlFor={`${id}-lang`}>
              <select
                id={`${id}-lang`}
                className={SELECT}
                value={v.language}
                onChange={(e) => set({ language: e.target.value })}
              >
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {new Intl.DisplayNames('en', { type: 'language' }).of(l)}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Who can watch"
              htmlFor={`${id}-who`}
              error={tried ? (problems.who ?? undefined) : undefined}
            >
              <select
                id={`${id}-who`}
                className={SELECT}
                value={v.audience}
                onChange={(e) => set({ audience: e.target.value as LiveAudience })}
              >
                {LIVE_AUDIENCES.filter(
                  (a) =>
                    setup.audiences.includes(a.id) && (a.id !== 'group' || setup.groups.length),
                ).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </Field>
            {v.audience === 'group' ? (
              <Field label="Group" htmlFor={`${id}-group`}>
                <select
                  id={`${id}-group`}
                  className={SELECT}
                  value={v.groupId ?? ''}
                  onChange={(e) => set({ groupId: e.target.value })}
                >
                  {setup.groups.map((g) => (
                    <option key={g.groupId} value={g.groupId}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
          </div>
          {v.audience === 'private' ? (
            <InvitePicker
              value={v.invitedUserIds}
              onChange={(invitedUserIds) => set({ invitedUserIds })}
            />
          ) : null}
          <div className="flex items-center gap-3">
            <span className="flex-1 text-label text-text">
              Registration needed
              <span className="block text-meta font-normal text-text-muted">
                Only people who registered can watch
              </span>
            </span>
            <Switch
              label="Registration needed"
              checked={v.registration}
              onChange={(registration) => set({ registration })}
            />
          </div>
          {event ? null : (
            <div className="flex items-center gap-3">
              <span className="flex-1 text-label text-text">Put it in my calendar</span>
              <Switch label="Put it in my calendar" checked={calendar} onChange={setCalendar} />
            </div>
          )}
          {setup.maxGuests ? (
            <details className="rounded-xl border border-border p-3" open={!!v.guestIds.length}>
              <summary className="cursor-pointer text-label text-text">
                Guests on screen (up to {setup.maxGuests})
              </summary>
              <div className="mt-3">
                <InvitePicker
                  value={v.guestIds}
                  max={setup.maxGuests}
                  onChange={(guestIds) => set({ guestIds })}
                />
              </div>
            </details>
          ) : null}
          <label className="flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border-strong px-4 py-3 text-label text-text-muted focus-within:outline-2 focus-within:outline-accent hover:text-text">
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover.url} alt="Your cover" className="h-16 rounded-md" />
            ) : (
              <ImagePlus className="size-4" aria-hidden />
            )}
            {cover || event?.hasCover ? 'Choose another cover' : 'Choose a cover (optional)'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f)
                  void smallCover(f)
                    .then((blob) => setCover({ blob, url: URL.createObjectURL(blob) }))
                    .catch((err: Error) => toast({ title: err.message, tone: 'danger' }));
              }}
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} data-testid="live-plan-save">
              {event ? 'Save' : 'Plan it'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── one plan ───────────────────────────────────────────────────────────────

export function EventDialog({
  id,
  nav,
  onClose,
}: {
  id: string;
  nav: LiveNav;
  onClose: () => void;
}) {
  const api = useLiveApi();
  const later = useLiveLater();
  const { toast } = useToast();
  const { data, error, reload } = useLiveData<LiveEvent>(`/events/${id}`, 30_000);
  const [mine, setMine] = React.useState<LiveEvent | null>(null);
  React.useEffect(() => setMine(null), [data]);
  const [sharing, setSharing] = React.useState(false);
  const [sure, setSure] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const queued = useLiveQueued().findLast((a) => a.path.endsWith(`/events/${id}/me`));
  const e =
    mine ??
    (data && queued ? { ...data, me: { ...data.me, ...(queued.body as LiveEvent['me']) } } : data);
  const run = async (what: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await what();
    } catch (err) {
      toast({ title: liveError(err), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  if (sharing && e)
    return (
      <ShareLiveDialog
        id={e.eventId}
        title={e.title}
        limited={e.audience !== 'public'}
        onClose={() => setSharing(false)}
      />
    );
  if (!e)
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent title="Planned broadcast">
          {error ? (
            <LiveState
              kind="error"
              title="This can’t be opened"
              description={error}
              action={{ label: 'Try again', onClick: () => void reload() }}
            />
          ) : (
            <p role="status" className="p-6 text-center text-label text-text-muted">
              Opening
            </p>
          )}
        </DialogContent>
      </Dialog>
    );
  const answer = (p: Partial<LiveEventMe>) =>
    run(async () => {
      const me = { ...e.me, ...p };
      const label = me.going ? `Register for “${e.title}”` : `Your answer to “${e.title}”`;
      const saved = await later<LiveEvent>('POST', `/events/${e.eventId}/me`, label, me);
      // Without one, your answer shows here at once (`queued`) and is sent later.
      if (saved) setMine(saved);
    });
  const open = e.state === 'scheduled' || e.state === 'live';
  const elsewhere = e.timeZone !== ownZone();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={e.title}
        className="w-[min(560px,calc(100vw-2rem))]"
        data-testid="live-event"
      >
        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-1">
          <CoverBox
            of={{ path: `/events/${e.eventId}`, hasCover: e.hasCover }}
            category={e.category}
            icon={CalendarClock}
            className="rounded-xl"
          >
            {e.state === 'live' ? <LiveBadge className="absolute start-3 top-3" /> : null}
          </CoverBox>
          <div className="space-y-1">
            <p className="text-h3 text-text">{liveWhen(e.startsAt)}</p>
            <p className="text-meta text-text-muted">
              Your time, {e.minutes} minutes.
              {elsewhere
                ? ` For the host: ${new Date(e.startsAt).toLocaleString(undefined, { timeZone: e.timeZone, weekday: 'short', hour: 'numeric', minute: '2-digit' })} (${e.timeZone.replace(/_/g, ' ')}).`
                : ''}
            </p>
            <p className="flex flex-wrap gap-x-3 text-text-muted">
              <span className="text-meta">{liveCategoryLabel(e.category)}</span>
              <AudienceTag audience={e.audience} />
              <span className="text-meta">{e.goingCount} registered</span>
            </p>
          </div>
          {e.state === 'cancelled' || e.state === 'missed' || e.state === 'done' ? (
            <p
              className="rounded-lg bg-surface-raised px-3 py-2 text-label text-text"
              role="status"
            >
              {e.state === 'cancelled'
                ? 'The host cancelled this broadcast.'
                : e.state === 'missed'
                  ? 'The host didn’t go live.'
                  : 'This broadcast is over.'}
            </p>
          ) : null}
          {e.description ? (
            <p className="whitespace-pre-wrap text-label font-normal text-text">{e.description}</p>
          ) : null}
          <PersonLine person={e.host} />
          {e.room ? (
            <Button variant="outline" size="sm" onClick={() => nav.room(e.room!.roomId)}>
              <Users /> {e.room.name}
            </Button>
          ) : null}
          {e.guests.length ? (
            <div className="space-y-2">
              <p className="text-label text-text">On screen with the host</p>
              {e.guests.map((g) => (
                <PersonLine key={g.userId} person={g} size="sm" />
              ))}
              {e.isGuest ? (
                <p className="text-meta text-text-muted">
                  You are asked to come on screen. You get the invitation when it starts, and you
                  decide then.
                </p>
              ) : null}
            </div>
          ) : null}
          {open && (e.isHost || e.me.going) ? (
            <div className="space-y-3 rounded-xl border border-border p-3">
              <Field label="Remind me" htmlFor="live-remind">
                <select
                  id="live-remind"
                  className={SELECT}
                  disabled={busy || e.state !== 'scheduled'}
                  value={e.me.remindMinutes ?? 'none'}
                  onChange={(x) =>
                    void answer({
                      remindMinutes: (x.target.value === 'none'
                        ? null
                        : Number(x.target.value)) as LiveEventMe['remindMinutes'],
                    })
                  }
                >
                  <option value="none">No reminder</option>
                  {LIVE_EVENT_REMINDERS.map((m) => (
                    <option key={m} value={m}>
                      {reminderLabel(m)}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="flex items-center gap-3">
                <span className="flex-1 text-label text-text">In my calendar</span>
                <Switch
                  label="In my calendar"
                  checked={e.me.calendar}
                  disabled={busy}
                  onChange={(calendar) => void answer({ calendar })}
                />
              </div>
            </div>
          ) : null}
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {open ? (
            <Button variant="ghost" onClick={() => setSharing(true)}>
              <Share2 /> Share
            </Button>
          ) : null}
          {e.isHost && e.state !== 'live' ? (
            sure ? (
              <>
                <Button variant="ghost" onClick={() => setSure(false)}>
                  Keep it
                </Button>
                <Button
                  variant="danger"
                  loading={busy}
                  onClick={() =>
                    void run(async () => {
                      await api.req('DELETE', `/events/${e.eventId}`);
                      onClose();
                    })
                  }
                  data-testid="live-event-cancel-sure"
                >
                  {open ? 'Cancel it for everyone' : 'Delete'}
                </Button>
              </>
            ) : (
              <Button variant="ghost" className="text-danger" onClick={() => setSure(true)}>
                <Trash2 /> {open ? 'Cancel broadcast' : 'Delete'}
              </Button>
            )
          ) : null}
          {e.isHost && e.state === 'scheduled' && !sure ? (
            <>
              <Button variant="secondary" onClick={() => nav.plan(e)}>
                <Pencil /> Change
              </Button>
              <Button onClick={() => nav.go({ event: e })} data-testid="live-event-start">
                <Radio /> Start now
              </Button>
            </>
          ) : null}
          {e.state === 'live' && e.liveId && !e.isHost ? (
            <Button onClick={() => nav.watch(e.liveId!)}>
              <Radio /> Watch
            </Button>
          ) : null}
          {!e.isHost && open ? (
            e.me.going ? (
              <Button
                variant="secondary"
                loading={busy}
                onClick={() => void answer({ going: false, remindMinutes: null, calendar: false })}
              >
                Unregister
              </Button>
            ) : (
              <Button
                loading={busy}
                onClick={() => void answer({ going: true, remindMinutes: 10 })}
                data-testid="live-event-register"
              >
                <Bell /> Register and remind me
              </Button>
            )
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
