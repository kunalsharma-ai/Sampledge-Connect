'use client';
import * as React from 'react';
import { CalendarDays, CalendarPlus, Check, Star } from 'lucide-react';
import {
  WORLD_CATEGORIES,
  addDaysYmd,
  featureUsable,
  type WorldAnswer,
  type WorldCategory,
  type WorldEvent,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { todayYmd } from '@/lib/calendy';
import { useEngine } from '@/lib/engine';
import { useMyEntitlements } from '../plans/usage';
import { useWorldActions, useWorldEvent, useWorldList, type WorldActions } from '@/lib/world';
import { PublishDialog, type PublishStart } from '../calendy/publish';
import { EventCard, whenText } from '../calendy/world-card';
import { WorldEventDialog } from '../calendy/world-dialog';
import type { HubFrame } from './hub-feed';
import { CARD, HubEmpty, count } from './hub-ui';

/**
 * Events in Teams & Channels are the calendar's shared events (docs/global-calendar.md): the same
 * answers, reminders, files and guest lists. Nothing about them is kept here.
 */
interface HubEvents {
  open: (e: WorldEvent) => void;
  /** Start a new one; `then` gets it once it is saved. */
  create: ((then?: (e: WorldEvent) => void) => void) | null;
  answer: WorldActions['mine'];
}
const Context = React.createContext<HubEvents | null>(null);
export const useHubEvents = () => React.useContext(Context);

/** Holds the event's own dialogs, so posts, the side panel and the section open the same ones. */
export function HubEventsProvider({
  frame,
  children,
}: {
  frame: Pick<HubFrame, 'compose' | 'go'>;
  children: React.ReactNode;
}) {
  const { directory, state } = useEngine();
  const { toast } = useToast();
  const mine = useMyEntitlements({ skipUsage: true });
  const canPublish =
    featureUsable(mine, 'calendar.world') && featureUsable(mine, 'calendar.publish');
  const actions = useWorldActions((message) => toast({ title: message, tone: 'danger' }));
  const [open, setOpen] = React.useState<WorldEvent | null>(null);
  const [publish, setPublish] = React.useState<PublishStart | null>(null);
  const then = React.useRef<((e: WorldEvent) => void) | undefined>(undefined);
  const value = React.useMemo<HubEvents>(
    () => ({
      open: setOpen,
      create: canPublish
        ? (next) => {
            then.current = next;
            setPublish({ date: addDaysYmd(todayYmd(new Date()), 1) });
          }
        : null,
      answer: actions.mine,
    }),
    [canPublish, actions],
  );
  return (
    <Context.Provider value={value}>
      {children}
      <WorldEventDialog
        id={publish ? null : (open?.eventId ?? null)}
        known={open ?? undefined}
        onClose={() => setOpen(null)}
        actions={actions}
        directory={directory}
        online={state.online}
        canPublish={canPublish}
        shareLabel="Post in a channel"
        onEdit={(event) => setPublish({ date: event.date, event })}
        onDuplicate={(event) => {
          then.current = undefined;
          setPublish({ date: event.date, event, copy: true });
        }}
        onShare={(event) => {
          setOpen(null);
          frame.compose({ kind: 'event', event });
        }}
        onOrganizer={() => {
          setOpen(null);
          frame.go({ view: 'events' });
        }}
      />
      <PublishDialog
        start={publish}
        onClose={() => setPublish(null)}
        onDone={(e) => {
          setPublish(null);
          if (then.current) then.current(e);
          else setOpen(e);
          then.current = undefined;
        }}
        actions={actions}
        directory={directory}
        online={state.online}
        defaultReminders={[60]}
        near={() => []}
      />
    </Context.Provider>
  );
}

const WHEN = [
  ['upcoming', 'Coming up'],
  ['going', 'I’m going'],
  ['past', 'Past'],
] as const;

/** Events & Activities: everything shared inside the company, soonest first. */
export function EventsSection({ title }: { title: string }) {
  const events = useHubEvents()!;
  const [when, setWhen] = React.useState<(typeof WHEN)[number][0]>('upcoming');
  const [category, setCategory] = React.useState<WorldCategory | ''>('');
  const query = new URLSearchParams({
    list: when === 'going' ? 'going' : 'work',
    when: when === 'past' ? 'past' : 'upcoming',
    ...(category ? { category } : {}),
  });
  const list = useWorldList<WorldEvent>(`/discover?${query.toString()}`);
  return (
    <section className="space-y-4" data-testid="hub-events">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-h2 text-text">{title}</h2>
          <p className="text-label font-normal text-text-muted">
            Meetings, training, launches and things to do together. They are in your calendar too.
          </p>
        </div>
        {events.create ? (
          <Button onClick={() => events.create!()}>
            <CalendarPlus /> Create event
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Events" className="flex gap-1.5">
          {WHEN.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={when === id}
              onClick={() => setWhen(id)}
              className={cn(
                'h-9 rounded-full border px-3.5 text-label',
                when === id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text-muted hover:text-text',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          aria-label="Kind of event"
          value={category}
          onChange={(e) => setCategory(e.target.value as WorldCategory | '')}
          className="h-9 rounded-full border border-border bg-surface px-3 text-label text-text sm:ml-auto"
        >
          <option value="">Every kind</option>
          {WORLD_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.emoji} {c.label}
            </option>
          ))}
        </select>
      </div>
      {!list.items ? (
        <StateView
          state={!list.online ? 'offline' : list.error ? 'error' : 'loading'}
          title={!list.online ? 'Events need a connection' : undefined}
          description={list.error}
          action={
            list.error ? <Button onClick={() => void list.reload()}>Try again</Button> : undefined
          }
        />
      ) : !list.items.length ? (
        <HubEmpty
          icon={CalendarDays}
          title={
            when === 'past'
              ? 'Nothing has taken place yet'
              : when === 'going'
                ? 'You haven’t said yes to anything yet'
                : 'No events coming up'
          }
          text={
            when === 'going'
              ? 'Events you say “Going” to show here.'
              : 'Events your colleagues share with you show here.'
          }
          action={
            events.create && when === 'upcoming' ? (
              <Button variant="outline" onClick={() => events.create!()}>
                <CalendarPlus /> Create the first one
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.items.map((e) => (
            <EventCard
              key={`${e.eventId}${e.nextDate}`}
              e={e}
              onOpen={events.open}
              onSave={(x) => void events.answer(x, { saved: !x.mine.saved })}
            />
          ))}
        </div>
      )}
      {list.next ? (
        <Button
          variant="ghost"
          className="w-full"
          loading={list.busy}
          onClick={() => void list.more()}
        >
          Show more
        </Button>
      ) : null}
    </section>
  );
}

/**
 * My answer as just tapped. It waits in the device's queue and is then read back, so for a few
 * seconds the tap wins; after that what the event says does, also when it was refused.
 */
function useAnswer(saved: WorldAnswer | null) {
  const [tapped, setTapped] = React.useState<{ answer: WorldAnswer | null } | null>(null);
  React.useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => setTapped(null), 8000);
    return () => clearTimeout(t);
  }, [tapped]);
  return [
    tapped ? tapped.answer : saved,
    (answer: WorldAnswer | null) => setTapped({ answer }),
  ] as const;
}

/** The event inside a post: its card, and an answer without opening it. */
export function PostEvent({ event: known }: { event: WorldEvent }) {
  const events = useHubEvents();
  const start = useWorldEvent(known.eventId, known).event ?? known;
  const [mine, setMine] = useAnswer(start.mine.answer);
  const going = mine === 'going';
  const others = start.counts.going - Number(start.mine.answer === 'going');
  const full =
    !going && start.registration.capacity !== null && others >= start.registration.capacity;
  const open = start.status === 'live' && !!start.nextDate;
  const answer = (a: 'going' | 'interested') => {
    const next = mine === a ? null : a;
    setMine(next);
    void events!.answer(start, { answer: next });
  };
  return (
    <div className="space-y-2" data-testid="hub-event">
      <EventCard e={start} wide onOpen={(e) => events?.open(e)} />
      <div className="flex flex-wrap items-center gap-2">
        {open && events ? (
          <>
            <Button
              size="sm"
              variant={going ? 'primary' : 'secondary'}
              aria-pressed={going}
              disabled={full}
              onClick={() => answer('going')}
            >
              <Check /> {going ? 'Going' : full ? 'Every place is taken' : 'I’m going'}
            </Button>
            <Button
              size="sm"
              variant={mine === 'interested' ? 'primary' : 'secondary'}
              aria-pressed={mine === 'interested'}
              onClick={() => answer('interested')}
            >
              <Star /> Interested
            </Button>
          </>
        ) : null}
        <span className="text-meta text-text-subtle">
          {start.status === 'cancelled'
            ? 'This event was cancelled.'
            : `${count(others + Number(going), 'person is', 'people are')} going`}
        </span>
      </div>
    </div>
  );
}

/** One event in a short list. */
export function EventLine({ event: e }: { event: WorldEvent }) {
  const events = useHubEvents();
  return (
    <button
      type="button"
      onClick={() => events?.open(e)}
      className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1.5 text-left hover:bg-surface-raised"
    >
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-lg"
      >
        {WORLD_CATEGORIES.find((c) => c.id === e.category)?.emoji ?? '📌'}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-label text-text">{e.title}</span>
        <span className="block truncate text-meta text-text-subtle">{whenText(e)}</span>
      </span>
    </button>
  );
}

/** The next events, for the side panel. */
export function NextEvents({ items, onAll }: { items: WorldEvent[]; onAll: () => void }) {
  if (!items.length) return null;
  return (
    <section className={cn(CARD, 'p-3')}>
      <div className="mb-1 flex items-center justify-between px-1">
        <h3 className="flex items-center gap-1.5 text-label font-semibold text-text">
          <CalendarDays className="size-4 text-accent" aria-hidden /> Coming up
        </h3>
        <button type="button" onClick={onAll} className="text-meta text-accent hover:underline">
          See all
        </button>
      </div>
      <ul>
        {items.map((e) => (
          <li key={e.eventId}>
            <EventLine event={e} />
          </li>
        ))}
      </ul>
    </section>
  );
}
