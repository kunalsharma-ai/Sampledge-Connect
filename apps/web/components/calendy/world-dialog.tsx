'use client';
import * as React from 'react';
import {
  BadgeCheck,
  Ban,
  Bell,
  Bookmark,
  CalendarPlus,
  Check,
  Copy,
  Download,
  EyeOff,
  Flag,
  Forward,
  HelpCircle,
  Link2,
  MapPin,
  MessageCircle,
  Pencil,
  Repeat,
  Send,
  Star,
  Trash2,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import {
  WORLD_REACTIONS,
  calendyDate,
  canonicalTimeZone,
  calendyReminderLabel,
  describeCalendyRepeat,
  eventCountdown,
  nextWorldOccurrence,
  timeZoneName,
  uuidv7,
  worldCategory,
  type WorldAnswer,
  type WorldComment,
  type WorldEvent,
  type WorldParticipant,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Input,
  PersonLink,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { calendarFormat, clockText, dayText, useNow } from '@/lib/calendy';
import {
  eventLink,
  useWorldEvent,
  useWorldList,
  useWorldRequest,
  type WorldActions,
} from '@/lib/world';
import { avatarUrl } from '../workspace/helpers';
import { PeoplePicker } from '../workspace/work-ui';
import { TimeLeft } from './clock';
import { FileLinks, ReminderPicker, exportEvents } from './event-dialogs';
import { AudienceMark, Cover, Flags, whenText } from './world-card';
import { openLink } from '@/lib/security-gate';

const ANSWERS: [WorldAnswer, string, typeof Check][] = [
  ['going', 'Going', Check],
  ['interested', 'Interested', Star],
  ['declined', 'Can’t go', X],
];

/** A shared event, opened: everything about it and everything you can do with it. */
export function WorldEventDialog({
  id,
  known,
  onClose,
  actions,
  directory,
  online,
  canPublish,
  onEdit,
  onDuplicate,
  onShare,
  onOrganizer,
  shareLabel = 'Share in chat',
}: {
  id: string | null;
  known?: WorldEvent;
  onClose: () => void;
  actions: WorldActions;
  directory: Map<string, DirectoryEntry>;
  online: boolean;
  canPublish: boolean;
  onEdit: (e: WorldEvent) => void;
  onDuplicate: (e: WorldEvent) => void;
  onShare: (e: WorldEvent) => void;
  /** Everything this organizer has published. */
  onOrganizer: (e: WorldEvent) => void;
  shareLabel?: string;
}) {
  const { event: e, error, reload } = useWorldEvent(id, known);
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      {id ? (
        <DialogContent
          title="Event"
          className="w-[min(720px,calc(100vw-1.5rem))]"
          data-testid="world-event"
        >
          {e ? (
            <Body
              key={e.eventId}
              {...{ e, onClose, actions, directory, online, canPublish }}
              {...{ onEdit, onDuplicate, onShare, onOrganizer, reload, shareLabel }}
            />
          ) : error ? (
            <StateView
              state="empty"
              title="This event isn’t available"
              description="It was deleted, or it isn’t shared with you."
            />
          ) : (
            <StateView state="loading" title="Opening the event" />
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function Body({
  e,
  onClose,
  actions,
  directory,
  online,
  canPublish,
  onEdit,
  onDuplicate,
  onShare,
  onOrganizer,
  reload,
  shareLabel,
}: {
  e: WorldEvent;
  onClose: () => void;
  actions: WorldActions;
  directory: Map<string, DirectoryEntry>;
  online: boolean;
  canPublish: boolean;
  onEdit: (e: WorldEvent) => void;
  onDuplicate: (e: WorldEvent) => void;
  onShare: (e: WorldEvent) => void;
  onOrganizer: (e: WorldEvent) => void;
  reload: () => Promise<void>;
  shareLabel: string;
}) {
  const { toast } = useToast();
  const now = useNow(1000);
  const [panel, setPanel] = React.useState<
    'invite' | 'report' | 'cancel' | 'delete' | 'remind' | 'people' | null
  >(null);
  const [text, setText] = React.useState('');
  const [picked, setPicked] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const cat = worldCategory(e.category);
  const next = nextWorldOccurrence(e, now);
  const state = eventCountdown(e, now, calendarFormat.zone).state;
  const live = e.status === 'live';
  const open = (p: typeof panel) => {
    setText('');
    setPicked([]);
    setPanel(panel === p ? null : p);
  };
  /** Things that reach other people: they need a connection, and say how it went. */
  const run = async (fn: () => Promise<unknown>, done: string | null, close = false) => {
    if (!online) return toast({ title: 'You’re offline. Try again when you’re back online.' });
    setBusy(true);
    try {
      await fn();
      if (done) toast({ title: done, tone: 'success' });
      setPanel(null);
      if (close) onClose();
      else void reload();
    } catch (x) {
      toast({ title: (x as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const full =
    e.registration.capacity !== null &&
    e.counts.going >= e.registration.capacity &&
    e.mine.answer !== 'going';
  const closed =
    !!e.registration.closesOn && calendyDate(now, e.timeZone) > e.registration.closesOn;
  const known = directory.has(e.organizer.userId);
  const share = e.options.sharing || e.canEdit;
  const invite =
    live &&
    (e.canEdit || (share && (e.audience.kind === 'public' || e.audience.kind === 'organization')));
  return (
    <div className="flex flex-col gap-4">
      <Cover
        cover={e.cover}
        coverUrl={e.coverUrl}
        className="-mx-1 min-h-[210px] rounded-2xl shadow-lg"
      >
        <div className="flex min-h-[210px] flex-col justify-end gap-2 p-4 sm:p-5">
          <div className="absolute left-4 top-4 flex max-w-[calc(100%-2rem)] flex-wrap gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full bg-black/45 px-2.5 py-1">
              {cat.emoji} {cat.label}
            </span>
            <span className="rounded-full bg-black/45 px-2.5 py-1">
              <AudienceMark e={e} />
            </span>
            {e.featured ? (
              <span className="flex items-center gap-1 rounded-full bg-amber-300 px-2.5 py-1 text-amber-950">
                <BadgeCheck className="size-3" /> Featured
              </span>
            ) : null}
          </div>
          <p className="font-display text-h3 font-extrabold leading-tight drop-shadow">{e.title}</p>
          <div className="flex flex-wrap items-end gap-3">
            <p className="text-label font-semibold">
              {whenText(e, true)}
              <span className="block text-meta font-medium text-white/90">
                {e.allDay
                  ? 'All day, wherever you are'
                  : `Your time · ${timeZoneName(calendarFormat.zone)}`}
              </span>
            </p>
            {live && next && state === 'before' ? (
              <TimeLeft to={next.start} now={now} className="ms-auto" />
            ) : live && state === 'live' ? (
              <span className="ev-live ms-auto rounded-full bg-black/50 px-3 py-1.5 text-label font-bold">
                On now
              </span>
            ) : null}
          </div>
        </div>
      </Cover>

      {e.status !== 'live' ? (
        <p
          role="status"
          className={cn(
            'rounded-xl px-3 py-2.5 text-label font-normal text-text',
            e.status === 'review' ? 'bg-warning/10' : 'bg-danger/10',
          )}
        >
          {e.status === 'review'
            ? 'Waiting for SampConnect to approve it. Only you see it until then.'
            : e.status === 'cancelled'
              ? 'The organizer cancelled this event.'
              : e.status === 'refused'
                ? 'SampConnect didn’t approve this event for everyone.'
                : 'SampConnect took this event down.'}
          {e.note ? ` ${e.note}` : ''}
        </p>
      ) : null}

      {live && state !== 'over' ? (
        <div>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Your answer">
            {ANSWERS.map(([a, label, Icon]) => (
              <Button
                key={a}
                variant={e.mine.answer === a ? 'primary' : 'secondary'}
                aria-pressed={e.mine.answer === a}
                disabled={a === 'going' && e.mine.answer !== 'going' && (full || closed)}
                data-testid={`world-${a}`}
                onClick={() => void actions.mine(e, { answer: e.mine.answer === a ? null : a })}
              >
                <Icon />
                {a === 'going' && e.registration.required
                  ? e.mine.answer === 'going'
                    ? 'Registered'
                    : 'Register'
                  : label}
              </Button>
            ))}
          </div>
          {e.registration.required || e.registration.capacity || full || closed ? (
            <p className="mt-1.5 text-meta text-text-muted">
              {closed
                ? 'Registration is closed.'
                : full
                  ? 'Every place is taken.'
                  : [
                      e.registration.capacity
                        ? `${Math.max(0, e.registration.capacity - e.counts.going)} of ${e.registration.capacity} places left`
                        : null,
                      e.registration.closesOn
                        ? `register by ${dayText(e.registration.closesOn, { day: 'numeric', month: 'long' })}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(', ')}
            </p>
          ) : null}
          {e.mine.invitedBy && !e.mine.answer ? (
            <p className="mt-1.5 text-meta text-text-muted">{e.mine.invitedBy} invited you.</p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        {e.link && live ? (
          <Button size="sm" onClick={() => openLink(e.link!)}>
            <Video /> Join
          </Button>
        ) : null}
        <Button
          size="sm"
          variant={e.mine.saved ? 'primary' : 'secondary'}
          aria-pressed={e.mine.saved}
          data-testid="world-save"
          onClick={() => void actions.mine(e, { saved: !e.mine.saved })}
        >
          <Bookmark /> {e.mine.saved ? 'Saved' : 'Save'}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          aria-expanded={panel === 'remind'}
          onClick={() => open('remind')}
        >
          <Bell /> Remind me
        </Button>
        {share && (live || e.canEdit) ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onShare(e)}
            data-testid="world-share"
          >
            <Forward /> {shareLabel}
          </Button>
        ) : null}
        {invite ? (
          <Button
            size="sm"
            variant="secondary"
            aria-expanded={panel === 'invite'}
            onClick={() => open('invite')}
          >
            <UserPlus /> Invite
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            void navigator.clipboard
              .writeText(eventLink(e.eventId))
              .then(() => toast({ title: 'Link copied', tone: 'success' }))
          }
        >
          <Link2 /> Copy link
        </Button>
        <Button size="sm" variant="ghost" onClick={() => exportEvents([e])}>
          <Download /> Export
        </Button>
      </div>

      {panel === 'remind' ? (
        <div className="rounded-xl border border-border p-3">
          <ReminderPicker
            label="Remind me about this event"
            value={e.mine.reminders}
            allDay={e.allDay}
            onChange={(reminders) => void actions.mine(e, { reminders })}
          />
        </div>
      ) : null}
      {panel === 'invite' ? (
        <div className="rounded-xl border border-border p-3">
          <PeoplePicker
            candidates={[...directory.values()]
              .filter((u) => u.role !== 'guest' && u.userId !== e.organizer.userId)
              .map((u) => u.userId)}
            picked={picked}
            onChange={(p) => setPicked(p.slice(0, 50))}
            directory={directory}
            label="Invite people"
          />
          <div className="mt-2 flex justify-end">
            <Button
              size="sm"
              disabled={!picked.length || busy}
              onClick={() =>
                void run(
                  () => actions.invite(e.eventId, picked),
                  picked.length === 1 ? 'Invitation sent' : `${picked.length} invitations sent`,
                )
              }
            >
              <Send /> Send invitations
            </Button>
          </div>
        </div>
      ) : null}

      {e.description ? (
        <p className="whitespace-pre-wrap break-words text-body text-text">{e.description}</p>
      ) : null}
      <dl className="grid gap-2.5 text-label font-normal text-text sm:grid-cols-2">
        {e.location || e.city ? (
          <Fact icon={MapPin}>{[e.location, e.city].filter(Boolean).join(', ')}</Fact>
        ) : null}
        {e.audience.kind === 'public' ? (
          <Fact icon={null}>
            <Flags codes={e.countries} max={8} />{' '}
            {e.countries.length ? '' : 'For everyone, worldwide'}
          </Fact>
        ) : null}
        {e.repeat ? <Fact icon={Repeat}>{describeCalendyRepeat(e.repeat, e.date)}</Fact> : null}
        {!e.allDay && canonicalTimeZone(e.timeZone) !== canonicalTimeZone(calendarFormat.zone) ? (
          <Fact icon={HelpCircle}>
            {clockText(e.time!)} in {timeZoneName(e.timeZone)}
          </Fact>
        ) : null}
        {e.mine.reminders.length &&
        (e.mine.answer === 'going' || e.mine.answer === 'interested' || e.mine.saved) ? (
          <Fact icon={Bell}>
            {e.mine.reminders.map((m) => calendyReminderLabel(m, e.allDay)).join(', ')}
          </Fact>
        ) : null}
      </dl>
      <FileLinks files={e.files} />

      <div className="flex items-center gap-3 rounded-xl bg-surface-raised p-3">
        <Avatar
          name={e.organizer.name}
          src={avatarUrl(e.organizer.avatarUrl)}
          size="md"
          userId={known ? e.organizer.userId : undefined}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-label text-text">
            {known ? (
              <PersonLink userId={e.organizer.userId} name={e.organizer.name} />
            ) : (
              e.organizer.name
            )}
          </p>
          <button
            type="button"
            onClick={() => onOrganizer(e)}
            className="truncate text-meta text-text-muted hover:text-text hover:underline"
          >
            {e.organizer.organization ? `${e.organizer.organization} · ` : ''}See their events
          </button>
        </div>
        {!e.own ? (
          <Button
            size="sm"
            variant={e.following ? 'secondary' : 'primary'}
            disabled={busy}
            data-testid="world-follow"
            onClick={() =>
              void run(
                () => actions.follow(e.organizer.userId, !e.following),
                e.following
                  ? 'You no longer follow them'
                  : 'Following. You’ll hear about their new events.',
              )
            }
          >
            {e.following ? 'Following' : 'Follow'}
          </Button>
        ) : null}
      </div>

      {e.mine.canRate || e.counts.rating ? (
        <Rating e={e} onRate={(rating) => void actions.mine(e, { rating })} />
      ) : null}

      {e.options.reactions ? (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="React">
          {WORLD_REACTIONS.map((r) => {
            const n = e.counts.reactions[r] ?? 0;
            const on = e.mine.reaction === r;
            return (
              <button
                key={r}
                type="button"
                aria-pressed={on}
                aria-label={`React ${r}${n ? `, ${n}` : ''}`}
                onClick={() => void actions.mine(e, { reaction: on ? null : r })}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-label transition hover:-translate-y-0.5 hover:shadow-sm',
                  on ? 'border-accent bg-accent-soft' : 'border-border bg-surface',
                )}
              >
                <span className="text-base leading-none">{r}</span>
                {n ? <span className="text-meta tabular-nums text-text">{n}</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {e.options.participants || e.canEdit ? (
        <div>
          <button
            type="button"
            aria-expanded={panel === 'people'}
            onClick={() => open('people')}
            className="text-label text-text hover:underline"
            data-testid="world-people"
          >
            {e.counts.going} going · {e.counts.interested} interested
          </button>
          {panel === 'people' ? <People e={e} directory={directory} /> : null}
        </div>
      ) : null}

      {e.options.comments ? <Comments e={e} online={online} /> : null}

      <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
        {!e.canEdit ? (
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void actions.mine(e, { hidden: !e.mine.hidden });
                toast({
                  title: e.mine.hidden
                    ? 'Back on your calendar'
                    : 'Taken off your calendar. It is still in What’s Happening Worldwide.',
                });
              }}
            >
              {e.mine.hidden ? <CalendarPlus /> : <EyeOff />}
              {e.mine.hidden ? 'Show on my calendar' : 'Hide from my calendar'}
            </Button>
            {e.audience.kind === 'public' ? (
              <Button size="sm" variant="ghost" onClick={() => open('report')}>
                <Flag /> Report
              </Button>
            ) : null}
          </>
        ) : null}
        {canPublish ? (
          <Button size="sm" variant="ghost" onClick={() => onDuplicate(e)}>
            <Copy /> Duplicate
          </Button>
        ) : null}
        {e.canEdit ? (
          <span className="ms-auto flex flex-wrap gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => open('delete')}>
              <Trash2 /> Delete
            </Button>
            {live || e.status === 'review' ? (
              <>
                <Button size="sm" variant="ghost" onClick={() => open('cancel')}>
                  <Ban /> Cancel event
                </Button>
                <Button size="sm" onClick={() => onEdit(e)} data-testid="world-edit">
                  <Pencil /> Edit
                </Button>
              </>
            ) : null}
          </span>
        ) : null}
      </div>
      {panel === 'cancel' || panel === 'report' || panel === 'delete' ? (
        <form
          className="rounded-xl border border-border p-3"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (panel === 'cancel')
              void run(
                () => actions.cancel(e.eventId, text),
                'Cancelled. Everyone coming was told.',
              );
            else if (panel === 'report')
              void run(
                () => actions.report(e.eventId, text),
                'Thank you. SampConnect will look at it.',
              );
            else void run(() => actions.remove(e.eventId), 'Deleted', true);
          }}
        >
          <p className="mb-2 text-label text-text">
            {panel === 'cancel'
              ? 'Cancel this event? It stays visible as cancelled, and everyone coming is told.'
              : panel === 'report'
                ? 'What is wrong with this event?'
                : 'Delete it for everybody? Answers and comments go with it.'}
          </p>
          {panel === 'delete' ? null : (
            <Textarea
              rows={2}
              value={text}
              maxLength={panel === 'cancel' ? 300 : 500}
              aria-label={panel === 'cancel' ? 'Reason (optional)' : 'What is wrong'}
              placeholder={panel === 'cancel' ? 'Reason (optional)' : ''}
              onChange={(x) => setText(x.target.value)}
              autoFocus
            />
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" type="button" variant="ghost" onClick={() => setPanel(null)}>
              Keep it
            </Button>
            <Button
              size="sm"
              type="submit"
              variant={panel === 'report' ? 'primary' : 'danger'}
              disabled={busy || (panel === 'report' && text.trim().length < 3)}
            >
              {panel === 'cancel' ? 'Cancel event' : panel === 'report' ? 'Send report' : 'Delete'}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/** How it was: the average, and my own stars once it has started and I said I would go. */
function Rating({ e, onRate }: { e: WorldEvent; onRate: (n: number | null) => void }) {
  const r = e.counts.rating;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-surface-raised p-3">
      {e.mine.canRate ? (
        <div role="group" aria-label="How was it?" className="flex items-center gap-1">
          <span className="mr-1 text-label text-text">How was it?</span>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={e.mine.rating === n}
              aria-label={`${n} of 5`}
              onClick={() => onRate(e.mine.rating === n ? null : n)}
              className="rounded p-1 transition hover:scale-110 focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Star
                className={cn(
                  'size-5',
                  n <= (e.mine.rating ?? 0) ? 'fill-amber-400 text-amber-400' : 'text-text-subtle',
                )}
              />
            </button>
          ))}
        </div>
      ) : null}
      {r ? (
        <span className="text-meta text-text-muted">
          {r.average.toFixed(1)} of 5 from {r.people} {r.people === 1 ? 'person' : 'people'}
        </span>
      ) : null}
    </div>
  );
}

function Fact({ icon: Icon, children }: { icon: typeof MapPin | null; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      {Icon ? <Icon className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden /> : null}
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function People({ e, directory }: { e: WorldEvent; directory: Map<string, DirectoryEntry> }) {
  const [answer, setAnswer] = React.useState<WorldAnswer>('going');
  const l = useWorldList<WorldParticipant>(`/events/${e.eventId}/people?answer=${answer}`);
  return (
    <div className="mt-2 rounded-xl border border-border p-3">
      <div className="mb-2 flex gap-1.5">
        {(
          [
            ['going', 'Going'],
            ['interested', 'Interested'],
            ...(e.canEdit ? [['declined', 'Can’t go'] as const] : []),
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={answer === id}
            onClick={() => setAnswer(id)}
            className={cn(
              'rounded-full px-3 py-1 text-meta',
              answer === id ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text-muted',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {l.items?.length ? (
        <ul className="grid max-h-56 gap-1.5 overflow-y-auto sm:grid-cols-2">
          {l.items.map((p) => (
            <li key={p.userId} className="flex items-center gap-2 text-label font-normal text-text">
              <Avatar
                name={p.name}
                src={avatarUrl(p.avatarUrl)}
                size="xs"
                userId={directory.has(p.userId) ? p.userId : undefined}
              />
              <span className="min-w-0 truncate">
                {directory.has(p.userId) ? <PersonLink userId={p.userId} name={p.name} /> : p.name}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-text-muted">{l.busy ? 'Loading…' : 'Nobody yet.'}</p>
      )}
      {l.next ? (
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => void l.more()}>
          Show more
        </Button>
      ) : null}
    </div>
  );
}

function Comments({ e, online }: { e: WorldEvent; online: boolean }) {
  const l = useWorldList<WorldComment>(`/events/${e.eventId}/comments`);
  const request = useWorldRequest();
  const { toast } = useToast();
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  // One id per comment, kept on a retry so it is never posted twice.
  const id = React.useRef(uuidv7());
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await l.reload();
      return true;
    } catch (x) {
      toast({ title: (x as Error).message, tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    const said = text.trim();
    if (!said || busy) return;
    const ok = await act(() =>
      request('POST', `/events/${e.eventId}/comments`, { commentId: id.current, text: said }),
    );
    if (ok) {
      id.current = uuidv7();
      setText('');
    }
  };
  const count = Math.max(e.counts.comments, l.items?.length ?? 0);
  return (
    <section aria-label="Comments">
      <h3 className="mb-2 flex items-center gap-1.5 text-label text-text">
        <MessageCircle className="size-4" /> Comments{count ? ` (${count})` : ''}
      </h3>
      <form
        className="flex gap-2"
        onSubmit={(x) => {
          x.preventDefault();
          void send();
        }}
      >
        <Input
          value={text}
          maxLength={1000}
          disabled={!online}
          onChange={(x) => setText(x.target.value)}
          aria-label="Write a comment"
          placeholder={online ? 'Say something kind' : 'Comments need a connection'}
          data-testid="world-comment"
        />
        <Button type="submit" disabled={!text.trim() || busy || !online} aria-label="Send comment">
          <Send />
        </Button>
      </form>
      <ul className="mt-3 flex flex-col gap-3">
        {(l.items ?? []).map((c) => (
          <li key={c.commentId} className="group flex items-start gap-2.5">
            <Avatar
              name={c.author.name}
              who={c.author.userId}
              src={avatarUrl(c.author.avatarUrl)}
              size="sm"
            />
            <div className="min-w-0 flex-1 rounded-2xl rounded-ss-sm bg-surface-raised px-3 py-2">
              <p className="flex items-baseline gap-2 text-meta text-text-muted">
                <span className="truncate font-semibold text-text">
                  {c.mine ? 'You' : c.author.name}
                </span>
                <span className="shrink-0">
                  {new Date(c.createdAt).toLocaleString(undefined, {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
              </p>
              <p className="whitespace-pre-wrap break-words text-body text-text">{c.text}</p>
            </div>
            {c.canDelete ? (
              <button
                type="button"
                aria-label="Delete this comment"
                onClick={() =>
                  void act(() => request('DELETE', `/events/${e.eventId}/comments/${c.commentId}`))
                }
                className="mt-1 rounded-full p-1.5 text-text-subtle hover:bg-surface-raised hover:text-danger"
              >
                <Trash2 className="size-3.5" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {l.next ? (
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => void l.more()}>
          Earlier comments
        </Button>
      ) : null}
    </section>
  );
}
