'use client';
import './calendy.css';
import * as React from 'react';
import { isConnect } from '@/lib/connect';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  BellPlus,
  CalendarDays,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Globe2,
  Megaphone,
  Plus,
  Search,
  Settings2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CALENDY_LAYERS,
  SPECIAL_DAY_KIND_LABELS,
  addDaysYmd,
  addMonthsYmd,
  calendyByDay,
  calendyConflicts,
  calendyDate,
  calendyInstant,
  calendyItems,
  journeyForCalendar,
  calendyMonthDays,
  calendyWeekDays,
  daysBetweenYmd,
  featureUsable,
  uuidv7,
  type CalendarFeed,
  type CalendyEvent,
  type CalendyItem,
  type CalendyLayer,
  type CalendyRepeat,
  type ClockStyle,
  type Conversation,
  type UpcomingBirthdays,
  type WorldEvent,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, StateView, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { calendarFormat, clockText, dayText, todayYmd, useCalendy, useNow } from '@/lib/calendy';
import { useCelebrations } from '@/lib/celebrations';
import { useEngine, useEngineChange, type DirectoryEntry } from '@/lib/engine';
import { useWorldActions, useWorldFeed } from '@/lib/world';
import { FeatureHelp } from '../feature-help';
import { useMyEntitlements } from '../plans/usage';
import { SectionAmbientArt } from '../section/section-ambient';
import { SectionIcon } from '../section/section-identity';
import { useFeatureShown } from '@/lib/features';
import { useJourney } from '@/lib/journey';
import { selectClass } from '../workspace/work-ui';
import { CalendySettings } from './calendy-settings';
import { ClockDashboard } from './clock';
import { Discover, NO_FILTERS, type DiscoverFilters } from './discover';
import { EventEditor, ItemDialog, copyOf, exportEvents, type EditorStart } from './event-dialogs';
import { GanttView, ListView, ScheduleView, YearView, ganttDays } from './more-views';
import { PublishDialog, type PublishStart } from './publish';
import { ShareEventDialog } from './share';
import { KindMark, MonthView, TimelineView, UpcomingView, placeOf } from './views';
import { WorldClock } from './world-clock';
import { WorldEventDialog } from './world-dialog';

const VIEWS = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'list', label: 'List' },
] as const;
type View = (typeof VIEWS)[number]['id'];
type Tab = 'calendar' | 'world' | 'clock';
const VIEW_KEY = 'sampledge.calendy.view';
const CLOCK_KEY = 'sampledge.calendy.clock';
/** How far the agenda and the side panel look. */
const AHEAD = 60;
const FILTERS = [
  { id: 'all', label: 'Everything' },
  { id: 'asked', label: 'Waiting for my answer' },
  { id: 'going', label: 'I’m going' },
  { id: 'reminders', label: 'With a reminder' },
  { id: 'clashes', label: 'Clashes' },
] as const;
type Filter = (typeof FILTERS)[number]['id'];
/** "Mine" is everything that is about you, whichever list it comes from. */
const MINE: CalendyLayer[] = ['personal', 'meetings', 'birthdays', 'journey', 'special'];
const FOCUS = [
  { id: 'all', label: 'All' },
  { id: 'personal', label: 'My Calendar' },
  { id: 'global', label: 'Global' },
  { id: 'organization', label: 'Organization' },
  { id: 'team', label: 'Team' },
  { id: 'shared', label: 'Shared' },
] as const;
/** SampConnect in a panel has no organization, team or shared calendars. */
const FOCUS_HERE = () =>
  FOCUS.filter((f) => !isConnect() || !['organization', 'team', 'shared'].includes(f.id));
type Focus = (typeof FOCUS)[number]['id'];

const remembered = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: not remembered */
  }
};

/** Weekdays of a repeat, moved along with the event. */
const shiftRepeat = (r: CalendyRepeat | null, days: number): CalendyRepeat | null =>
  r?.weekdays?.length
    ? { ...r, weekdays: r.weekdays.map((d) => (((d + days) % 7) + 7) % 7).sort((a, b) => a - b) }
    : r;

/** Your meetings from Calendar & Meetings, as a layer (work accounts only). */
function useMeetingsLayer(on: boolean, from: string, to: string) {
  const { getAccessToken } = useAuth();
  const { state } = useEngine();
  const [feed, setFeed] = React.useState<CalendarFeed['events']>([]);
  const load = React.useCallback(async () => {
    const q = (d: string) =>
      encodeURIComponent(calendyInstant(d, null, calendarFormat.zone).toISOString());
    try {
      const f = await apiRequest<CalendarFeed>(
        'GET',
        `/v1/schedule/feed?from=${q(from)}&to=${q(addDaysYmd(to, 1))}`,
        { token: await getAccessToken() },
      );
      setFeed(f.events.filter((m) => m.status !== 'cancelled'));
    } catch {
      /* no calendar access or offline: the layer keeps what it had */
    }
  }, [from, to, getAccessToken]);
  React.useEffect(() => {
    if (on && state.online) void load();
  }, [on, state.online, load]);
  useEngineChange(['meetings', 'reconnected'], () => {
    if (on) void load();
  });
  return on ? feed : [];
}

/** A drop that needs a word first: which days, or that other people are told. */
interface Moving {
  item: CalendyItem;
  date: string;
  time: string | null;
}

export function CalendyScreen({
  directory,
  conversations,
  network,
  focus,
  onFocusHandled,
  onOpenMeeting,
  onOpenBirthday,
  onOpenJourney,
  onScheduleMeeting,
}: {
  directory: Map<string, DirectoryEntry>;
  conversations: Conversation[];
  network: boolean;
  /** A reminder, invitation or shared link was opened: show that day, and the event. */
  focus: { eventId: string | null; date: string | null } | null;
  onFocusHandled: () => void;
  onOpenMeeting: (id: string, startsAt: string) => void;
  onOpenBirthday: (userId: string) => void;
  /** A goal of My Journey (docs/my-journey.md). */
  onOpenJourney?: (goalId: string) => void;
  onScheduleMeeting?: () => void;
}) {
  const calendy = useCalendy();
  const { prefs, events, refused, clearRefused, me } = calendy;
  const zone = calendarFormat.zone;
  const { toast } = useToast();
  const mine = useMyEntitlements({ skipUsage: true });
  const can = (key: string) => featureUsable(mine, key);
  const specialDays = can('calendar.special_days');
  const worldOn = can('calendar.world');
  const canPublish = worldOn && can('calendar.publish');
  const canAdd = can('calendar.personal');
  const minute = useNow();
  const today = todayYmd(minute);
  const [tab, setTab] = React.useState<Tab>('calendar');
  const [view, setViewState] = React.useState<View>('month');
  const [date, setDate] = React.useState(today);
  const [dir, setDir] = React.useState(0);
  const [clockClosed, setClockClosed] = React.useState(false);
  const [focused, setFocused] = React.useState<Focus>('all');
  const [filter, setFilter] = React.useState<Filter>('all');
  const [query, setQuery] = React.useState('');
  const [searching, setSearching] = React.useState(false);
  const [open, setOpen] = React.useState<CalendyItem | null>(null);
  const [worldOpen, setWorldOpen] = React.useState<{ id: string; known?: WorldEvent } | null>(null);
  const [editor, setEditor] = React.useState<EditorStart | null>(null);
  const [publish, setPublish] = React.useState<PublishStart | null>(null);
  const [share, setShare] = React.useState<WorldEvent | null>(null);
  const [moving, setMoving] = React.useState<Moving | null>(null);
  const [discover, setDiscover] = React.useState<DiscoverFilters>(NO_FILTERS);
  const [settings, setSettings] = React.useState(false);
  const reduce = useReducedMotion();
  const refuse = React.useCallback((title: string) => toast({ title, tone: 'danger' }), [toast]);
  const world = useWorldActions(refuse);
  React.useEffect(() => {
    // "Upcoming" is what the agenda was called before there were eight views.
    const v = remembered(VIEW_KEY)?.replace('upcoming', 'agenda');
    if (VIEWS.some((x) => x.id === v)) setViewState(v as View);
    setClockClosed(remembered(CLOCK_KEY) === 'closed');
  }, []);
  const setView = (v: View) => {
    setViewState(v);
    remember(VIEW_KEY, v);
  };
  React.useEffect(() => {
    if (!refused) return;
    refuse(refused);
    clearRefused();
  }, [refused, refuse, clearRefused]);

  // One window covers the view, today's card and the upcoming list.
  const shown = React.useMemo(() => {
    const run = (from: string, n: number) =>
      Array.from({ length: n }, (_, i) => addDaysYmd(from, i));
    const y = `${date.slice(0, 4)}-01-01`;
    return view === 'month'
      ? calendyMonthDays(date, prefs.weekStart)
      : view === 'week' || view === 'schedule'
        ? calendyWeekDays(date, prefs.weekStart)
        : view === 'year'
          ? run(y, daysBetweenYmd(y, addMonthsYmd(y, 12)))
          : view === 'timeline'
            ? ganttDays(date, prefs.weekStart)
            : view === 'agenda'
              ? run(date, AHEAD)
              : view === 'list'
                ? run(addDaysYmd(today, -90), 270)
                : [date];
  }, [view, date, today, prefs.weekStart]);
  const first = shown[0]!;
  const last = shown[shown.length - 1]!;
  const ahead = addDaysYmd(today, AHEAD);
  const from = first < today ? first : today;
  const to = last > ahead ? last : ahead;
  // Years away: the two windows apart, not everything between them.
  const far = daysBetweenYmd(from, to) > 390;
  const meetings = useMeetingsLayer(
    prefs.layers.meetings && !network,
    far ? first : from,
    far ? last : to,
  );
  const shared = useWorldFeed(worldOn, far ? first : from, far ? last : to);
  const journeyOn = useFeatureShown('journey.goals') && prefs.layers.journey && !!onOpenJourney;
  const { s: journey } = useJourney(journeyOn);
  const bdays = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', ['birthdays']);
  const base = React.useMemo(() => {
    const b = bdays.data;
    return {
      events,
      prefs,
      me,
      zone,
      specialDays,
      meetings,
      world: shared,
      birthdays: b ? [...b.today, ...b.tomorrow, ...b.soon, ...b.later] : [],
      journey:
        journeyOn && journey
          ? journeyForCalendar(
              journey,
              far && first < today ? first : from,
              far && last > ahead ? last : to,
            )
          : [],
    };
  }, [
    events,
    prefs,
    me,
    zone,
    specialDays,
    meetings,
    shared,
    bdays.data,
    journeyOn,
    journey,
    far,
    first,
    last,
    from,
    to,
    today,
    ahead,
  ]);
  const everything = React.useMemo(
    () =>
      far
        ? [
            ...calendyItems({ ...base, from: first, to: last }),
            ...calendyItems({ ...base, from: today, to: ahead }),
          ]
        : calendyItems({ ...base, from, to }),
    [base, far, first, last, today, ahead, from, to],
  );
  const clashing = React.useMemo(() => {
    const out = new Set<string>();
    for (const i of everything) {
      if (i.allDay || i.end <= minute || i.date < first || i.date > last) continue;
      const with_ = calendyConflicts(everything, i.start, i.end).filter((x) => x.key !== i.key);
      // Only things that would themselves count as busy can clash.
      if (with_.length && calendyConflicts([i], i.start, i.end).length) out.add(i.key);
    }
    return out;
  }, [everything, minute, first, last]);
  const items = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return everything.filter((i) => {
      if (
        focused === 'personal' ? !MINE.includes(i.layer) : focused !== 'all' && i.layer !== focused
      )
        return false;
      if (filter === 'asked' && !i.asked) return false;
      if (
        filter === 'going' &&
        i.world?.mine.answer !== 'going' &&
        i.event?.guests.find((g) => g.userId === me)?.response !== 'accepted'
      )
        return false;
      if (filter === 'reminders' && !(i.event?.reminders ?? i.world?.mine.reminders)?.length)
        return false;
      if (filter === 'clashes' && !clashing.has(i.key)) return false;
      return (
        !q ||
        [i.title, placeOf(i), i.event?.description, i.world?.description, i.world?.organizer.name]
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    });
  }, [everything, query, focused, filter, clashing, me]);
  const byDay = React.useMemo(() => calendyByDay(items), [items]);
  const allByDay = React.useMemo(() => calendyByDay(everything), [everything]);
  const specials = (allByDay.get(today) ?? []).filter(
    (i, n, l) => i.special && l.findIndex((x) => x.key === i.key) === n,
  );
  const next =
    everything.find(
      (i) =>
        !i.allDay &&
        i.end > minute &&
        !i.declined &&
        !i.done &&
        !i.cancelled &&
        // Public events you never answered aren't "next" for you.
        (i.kind !== 'world' ||
          i.layer !== 'global' ||
          !!i.world!.mine.answer ||
          i.world!.mine.saved),
    ) ?? null;
  const near = React.useCallback(
    (d: string) =>
      calendyItems({
        ...base,
        from: d,
        to: addDaysYmd(d, 1),
        specialDays: false,
        birthdays: [],
        prefs: { ...prefs, layers: { ...prefs.layers, personal: true, meetings: true } },
      }),
    [base, prefs],
  );

  const show = (i: CalendyItem) =>
    i.world ? setWorldOpen({ id: i.world.eventId, known: i.world }) : setOpen(i);
  // From a notification or a shared link: its day, then the event once it is here.
  React.useEffect(() => {
    if (!focus) return;
    if (focus.date && focus.date !== date) {
      setTab('calendar');
      setDate(focus.date);
      return;
    }
    if (calendy.loading) return;
    if (focus.eventId) {
      const own = everything.filter((i) => i.event?.eventId === focus.eventId);
      const hit = own.find((i) => i.occurrence === focus.date) ?? own[0];
      if (hit) setOpen(hit);
      else if (!events.some((e) => e.eventId === focus.eventId) && worldOn)
        // Not one of mine: a shared event, which says so itself when it is gone.
        setWorldOpen({ id: focus.eventId });
      else if (calendy.online) toast({ title: 'That event was cancelled or removed' });
    } else if (focus.date) {
      const hit = everything.find((i) => i.special?.major && i.date === focus.date);
      if (hit) setOpen(hit);
    }
    onFocusHandled();
  }, [focus, date, everything, events, calendy, worldOn, onFocusHandled, toast]);

  const step = (n: number) => {
    setDir(n);
    setDate(
      view === 'month'
        ? addMonthsYmd(date, n)
        : view === 'year'
          ? addMonthsYmd(date, n * 12)
          : view === 'week' || view === 'schedule'
            ? addDaysYmd(date, n * 7)
            : view === 'timeline'
              ? addDaysYmd(date, n * 14)
              : view === 'agenda'
                ? addDaysYmd(date, n * 30)
                : addDaysYmd(date, n),
    );
  };
  const short = { day: 'numeric', month: 'short' } as const;
  const title =
    view === 'month'
      ? dayText(date, { month: 'long', year: 'numeric' })
      : view === 'year'
        ? date.slice(0, 4)
        : view === 'day'
          ? dayText(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
          : view === 'agenda'
            ? date === today
              ? 'Coming up'
              : `From ${dayText(date, { ...short, year: 'numeric' })}`
            : `${dayText(first, short)} – ${dayText(last, { ...short, year: 'numeric' })}`;
  const add = (d: string, time?: string) => {
    if (canAdd) setEditor({ date: d, time });
  };

  /** Where a move puts it, on the event's own clock. */
  const target = (m: Moving) => {
    const e = (m.item.event ?? m.item.world)!;
    if (e.allDay) {
      const by = daysBetweenYmd(m.item.date, m.date);
      return { by, one: addDaysYmd(m.item.occurrence ?? e.date, by), time: null };
    }
    const at = calendyInstant(m.date, m.time ?? m.item.time, zone);
    const one = calendyDate(at, e.timeZone);
    const time = at.toLocaleTimeString('en-GB', {
      timeZone: e.timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    return { by: daysBetweenYmd(m.item.occurrence ?? e.date, one), one, time };
  };
  const moved = (m: Moving, undo?: () => void) => {
    const start = calendyInstant(m.date, m.time ?? m.item.time, zone);
    const length = m.item.end.getTime() - m.item.start.getTime();
    const clash = m.item.allDay
      ? []
      : calendyConflicts(near(m.date), start, new Date(start.getTime() + length)).filter(
          (i) => (i.event ?? i.world)?.eventId !== (m.item.event ?? m.item.world)!.eventId,
        );
    const at = m.time ?? m.item.time;
    toast({
      title: `Moved to ${dayText(m.date, { weekday: 'long', ...short })}${at ? `, ${clockText(at)}` : ''}`,
      description: clash.length ? `At the same time as ${clash[0]!.title}` : undefined,
      tone: clash.length ? undefined : 'success',
      action: undo ? { label: 'Undo', onClick: undo } : undefined,
    });
  };
  const moveAll = (m: Moving) => {
    const t = target(m);
    const e = (m.item.event ?? m.item.world)!;
    const patch = {
      date: addDaysYmd(e.date, t.by),
      ...(t.time ? { time: t.time } : {}),
      ...(e.repeat ? { repeat: shiftRepeat(e.repeat, t.by) } : {}),
    };
    const back = { date: e.date, time: e.time, ...(e.repeat ? { repeat: e.repeat } : {}) };
    if (m.item.event) {
      void calendy.actions.update(e.eventId, patch);
      moved(m, () => void calendy.actions.update(e.eventId, back));
    } else
      world.update(e.eventId, patch).then(
        () => moved(m),
        (x: Error) => refuse(x.message),
      );
    setMoving(null);
  };
  const moveOne = (m: Moving) => {
    const e = m.item.event!;
    const t = target(m);
    void calendy.actions.skip(e, m.item.occurrence!);
    void calendy.actions.create({
      ...copyOf(e),
      date: t.one,
      time: t.time,
      repeat: null,
      eventId: uuidv7(),
    });
    moved(m);
    setMoving(null);
  };
  const onMove = (item: CalendyItem, d: string, time?: string) => {
    const m = { item, date: d, time: item.allDay ? null : (time ?? null) };
    if (d === item.date && (m.time ?? item.time) === item.time) return;
    if (item.world || item.event!.repeat || item.event!.guests.length) setMoving(m);
    else moveAll(m);
  };

  const props = {
    date,
    today,
    prefs,
    byDay,
    me,
    onOpen: show,
    onAdd: add,
    onDay: (d: string) => {
      setDate(d);
      setView('day');
    },
    onMove,
  };
  const startDay = view === 'day' || view === 'agenda' || date >= today ? date : today;
  const layers = FOCUS_HERE().filter(
    (f) => f.id === 'all' || (prefs.layers[f.id] && (f.id === 'personal' || worldOn)),
  );
  const pageKey = view === 'month' ? date.slice(0, 7) : view === 'list' ? '' : first;

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="calendy-screen">
      <header className="sc-screen-header relative isolate flex min-h-[60px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 overflow-hidden border-b border-border bg-surface/40 px-4 py-2 backdrop-blur-xl sm:px-6">
        <SectionAmbientArt section="my-calendy" />
        <SectionIcon section="my-calendy" icon={CalendarHeart} size={36} interactive />
        <h1 className="whitespace-nowrap font-display text-h3 text-text">My Calendar</h1>
        <FeatureHelp id="my-calendy" />
        <div
          role="tablist"
          aria-label="My Calendar"
          className="order-last flex w-full gap-1 overflow-x-auto lg:order-none lg:ms-3 lg:w-auto"
        >
          {(
            [
              ['calendar', 'Calendar', CalendarDays],
              ...(worldOn ? [['world', 'What’s Happening Worldwide?', Globe2] as const] : []),
              ['clock', 'World clock', Clock3],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              data-testid={`calendy-tab-${id}`}
              className={cn(
                'relative flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-label transition-colors',
                tab === id ? 'text-accent-fg' : 'font-normal text-text-muted hover:text-text',
              )}
            >
              {tab === id ? (
                <motion.span
                  layoutId="calendy-tab"
                  className="absolute inset-0 -z-10 rounded-full bg-accent shadow-md"
                  transition={
                    reduce ? { duration: 0 } : { type: 'spring', bounce: 0.18, duration: 0.45 }
                  }
                />
              ) : null}
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
        {!calendy.online ? (
          <span className="flex items-center gap-1 text-meta text-text-muted">
            <WifiOff className="size-3.5" /> Offline. Changes are saved here and sent later.
          </span>
        ) : null}
        <div className="ms-auto flex items-center gap-1.5">
          {canAdd && can('calendar.reminders') ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditor({ date: startDay, type: 'reminder' })}
              aria-label="New reminder"
            >
              <BellPlus /> <span className="hidden xl:inline">Reminder</span>
            </Button>
          ) : null}
          {canPublish ? (
            <Button
              variant="secondary"
              size="sm"
              data-testid="calendy-publish"
              aria-label="Publish an event"
              onClick={() => setPublish({ date: startDay })}
            >
              <Megaphone /> <span className="hidden sm:inline">Publish</span>
            </Button>
          ) : null}
          {canAdd ? (
            <Button size="sm" data-testid="calendy-new" onClick={() => add(startDay)}>
              <Plus /> New event
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="My Calendar settings"
            title="Settings"
            data-testid="calendy-open-settings"
            onClick={() => setSettings(true)}
          >
            <Settings2 />
          </Button>
        </div>
      </header>

      {tab === 'world' && worldOn ? (
        <div className="min-h-0 flex-1">
          <Discover
            filters={discover}
            onFilters={setDiscover}
            onOpen={(e) => setWorldOpen({ id: e.eventId, known: e })}
            actions={world}
            countries={prefs.worldCountries.length ? prefs.worldCountries : prefs.countries}
            onPublish={canPublish ? () => setPublish({ date: today }) : undefined}
            onRemember={(h) => {
              if (canAdd)
                setEditor({ date: h.date, type: 'reminder', title: h.name, allDay: true });
            }}
          />
        </div>
      ) : tab === 'clock' ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <WorldClock calendy={calendy} />
        </div>
      ) : calendy.error ? (
        <StateView state="error" title="Couldn’t open My Calendar" description={calendy.error} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <ClockDashboard
            prefs={prefs}
            next={next}
            specials={specials}
            collapsed={clockClosed}
            onCollapse={(on) => {
              setClockClosed(on);
              remember(CLOCK_KEY, on ? 'closed' : 'open');
            }}
            onStyle={(style: ClockStyle) =>
              void calendy.actions.prefs({ clock: { ...prefs.clock, style } })
            }
            onOpen={show}
            onCities={() => setTab('clock')}
          />
          {/* As tall as the screen: scrolling past the clock leaves the calendar whole. */}
          <div className="flex h-full min-h-[560px] shrink-0">
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex shrink-0 flex-col gap-2 border-b border-border px-3 py-2 sm:px-4">
                <div className="flex flex-wrap items-center gap-2">
                  {view !== 'list' ? (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setDir(today > date ? 1 : -1);
                          setDate(today);
                        }}
                      >
                        Today
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Previous"
                        onClick={() => step(-1)}
                      >
                        <ChevronLeft />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Next"
                        onClick={() => step(1)}
                      >
                        <ChevronRight />
                      </Button>
                      <label className="relative cursor-pointer rounded-md px-1 hover:bg-surface-raised">
                        <span className="font-display text-title font-semibold text-text">
                          {title}
                        </span>
                        <input
                          type="date"
                          aria-label="Go to a date"
                          value={date}
                          onChange={(e) => e.target.value && setDate(e.target.value)}
                          onClick={(e) => e.currentTarget.showPicker?.()}
                          className="absolute inset-0 cursor-pointer opacity-0"
                        />
                      </label>
                    </>
                  ) : (
                    <span className="font-display text-title font-semibold text-text">
                      Every event
                    </span>
                  )}
                  <div
                    role="tablist"
                    aria-label="View"
                    className="scroll-fade-x ms-auto flex max-w-full overflow-x-auto rounded-lg border border-border bg-surface-sunken p-0.5"
                  >
                    {VIEWS.map((v) => (
                      <button
                        key={v.id}
                        role="tab"
                        type="button"
                        aria-selected={view === v.id}
                        onClick={() => {
                          setDir(0);
                          setView(v.id);
                        }}
                        data-testid={`calendy-view-${v.id}`}
                        className={cn(
                          'h-7 shrink-0 rounded-md px-2.5 text-meta font-medium',
                          view === v.id
                            ? 'bg-accent text-accent-fg shadow-sm'
                            : 'text-text-muted hover:text-text',
                        )}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    role="group"
                    aria-label="Which calendar"
                    className="scroll-fade-x flex max-w-full gap-1.5 overflow-x-auto"
                  >
                    {layers.length > 2
                      ? layers.map((f) => {
                          const color = CALENDY_LAYERS.find((l) => l.id === f.id)?.color;
                          const on = focused === f.id;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              aria-pressed={on}
                              onClick={() => setFocused(on ? 'all' : f.id)}
                              data-testid={`calendy-focus-${f.id}`}
                              className={cn(
                                'flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta transition-colors',
                                on
                                  ? 'border-accent bg-accent-soft font-semibold text-text'
                                  : 'border-border text-text-muted hover:text-text',
                              )}
                            >
                              {color ? (
                                <span
                                  aria-hidden
                                  className="size-2 rounded-full"
                                  style={{ background: color }}
                                />
                              ) : null}
                              {f.label}
                            </button>
                          );
                        })
                      : null}
                  </div>
                  <div className="ms-auto flex items-center gap-1.5">
                    {clashing.size && filter !== 'clashes' && view !== 'list' ? (
                      <button
                        type="button"
                        onClick={() => setFilter('clashes')}
                        className="flex h-7 items-center gap-1.5 rounded-full bg-warning/10 px-3 text-meta font-medium text-text"
                      >
                        <AlertTriangle className="size-3.5 text-warning" /> {clashing.size} at the
                        same time
                      </button>
                    ) : null}
                    {view !== 'list' ? (
                      <select
                        aria-label="Filter"
                        value={filter}
                        onChange={(e) => setFilter(e.target.value as Filter)}
                        className={cn(selectClass, 'h-8 w-auto text-meta')}
                      >
                        {FILTERS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {searching || query ? (
                      <span className="relative">
                        <Input
                          autoFocus
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== 'Escape') return;
                            setQuery('');
                            setSearching(false);
                          }}
                          aria-label="Search my calendar"
                          placeholder="Search"
                          data-testid="calendy-search"
                          className="h-8 w-44 pr-8"
                        />
                        <button
                          type="button"
                          aria-label="Close search"
                          onClick={() => {
                            setQuery('');
                            setSearching(false);
                          }}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:text-text"
                        >
                          <X className="size-3.5" />
                        </button>
                      </span>
                    ) : (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Search my calendar"
                        onClick={() => setSearching(true)}
                      >
                        <Search />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              <div
                className="cy-back relative min-h-0 flex-1 overflow-hidden"
                data-backdrop={prefs.look.backdrop}
              >
                <AnimatePresence mode="popLayout" initial={false} custom={dir}>
                  <motion.div
                    key={`${view}:${pageKey}`}
                    initial={reduce ? false : { opacity: 0, x: dir * 36, scale: dir ? 1 : 0.985 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={reduce ? undefined : { opacity: 0, x: dir * -36 }}
                    transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
                    className="h-full overflow-y-auto"
                  >
                    {view === 'month' ? (
                      <MonthView {...props} />
                    ) : view === 'year' ? (
                      <YearView
                        {...props}
                        onMonth={(d) => {
                          setDate(d);
                          setView('month');
                        }}
                      />
                    ) : view === 'agenda' ? (
                      <UpcomingView
                        from={date}
                        days={AHEAD}
                        today={today}
                        byDay={byDay}
                        onOpen={show}
                      />
                    ) : view === 'timeline' ? (
                      <GanttView {...props} days={shown} items={items} />
                    ) : view === 'schedule' ? (
                      <ScheduleView {...props} days={shown} />
                    ) : view === 'list' ? (
                      <ListView
                        events={events.filter(() => focused === 'all' || focused === 'personal')}
                        world={[
                          ...new Map(
                            items.flatMap((i) => (i.world ? [[i.world.eventId, i.world]] : [])),
                          ).values(),
                        ]}
                        query={query}
                        me={me}
                        onOpenWorld={(e) => setWorldOpen({ id: e.eventId, known: e })}
                        onOpenEvent={(e, d) => {
                          const hit = calendyItems({
                            ...base,
                            events: [{ ...e, archived: false }],
                            prefs: { ...prefs, layers: { ...prefs.layers, personal: true } },
                            world: [],
                            meetings: [],
                            from: addDaysYmd(d, -1),
                            to: addDaysYmd(d, 1),
                          }).find((i) => i.event);
                          if (hit) setOpen({ ...hit, event: e });
                        }}
                        onArchive={(l: CalendyEvent[], on) => {
                          for (const e of l)
                            void calendy.actions.update(e.eventId, { archived: on });
                          toast({ title: on ? 'Put in the archive' : 'Back on your calendar' });
                        }}
                        onDelete={(l: CalendyEvent[]) => {
                          for (const e of l) void calendy.actions.remove(e);
                        }}
                        onExport={exportEvents}
                      />
                    ) : (
                      <TimelineView {...props} days={shown} />
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
              {view === 'month' && specialDays ? (
                <p className="hidden shrink-0 items-center gap-4 border-t border-border px-4 py-1.5 text-[11px] text-text-muted sm:flex">
                  {(['official', 'cultural', 'observance'] as const).map((k) => (
                    <span key={k} className="flex items-center gap-1.5">
                      <KindMark kind={k} /> {SPECIAL_DAY_KIND_LABELS[k]}
                    </span>
                  ))}
                  <span className="flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className="cy-weekend size-3 rounded-sm border border-border"
                    />
                    Weekend
                  </span>
                </p>
              ) : null}
            </div>
            {view === 'month' || view === 'week' || view === 'day' ? (
              <aside
                className="hidden w-[280px] shrink-0 overflow-y-auto border-l border-border p-4 xl:block"
                aria-label="Coming up"
              >
                <h2 className="mb-2 text-overline uppercase text-text-subtle">Coming up</h2>
                <UpcomingView
                  from={today}
                  days={AHEAD}
                  today={today}
                  byDay={byDay}
                  onOpen={show}
                  compact={9}
                />
              </aside>
            ) : null}
          </div>
        </div>
      )}

      <ItemDialog
        item={open}
        onClose={() => setOpen(null)}
        calendy={calendy}
        onEdit={setEditor}
        onOpenMeeting={onOpenMeeting}
        onOpenBirthday={onOpenBirthday}
        onOpenJourney={onOpenJourney}
        onHideDay={(id) => {
          void calendy.actions.prefs({ hidden: [...prefs.hidden, id] });
          toast({ title: 'Hidden. Bring it back in My Calendar settings.' });
        }}
      />
      <EventEditor
        start={editor}
        onClose={() => setEditor(null)}
        calendy={calendy}
        directory={directory}
        canInvite={can('calendar.invites')}
        canRemind={can('calendar.reminders')}
        near={near}
        onPublish={
          canPublish
            ? (d, t) => {
                setEditor(null);
                setPublish({ date: d, title: t });
              }
            : undefined
        }
        onScheduleMeeting={
          onScheduleMeeting
            ? () => {
                setEditor(null);
                onScheduleMeeting();
              }
            : undefined
        }
      />
      <WorldEventDialog
        id={share || publish ? null : (worldOpen?.id ?? null)}
        known={worldOpen?.known}
        onClose={() => setWorldOpen(null)}
        actions={world}
        directory={directory}
        online={calendy.online}
        canPublish={canPublish}
        onEdit={(event) => setPublish({ date: event.date, event })}
        onDuplicate={(event) => {
          setWorldOpen(null);
          setPublish({ date: event.date, event, copy: true });
        }}
        onShare={setShare}
        onOrganizer={(e) => {
          setWorldOpen(null);
          setDiscover({ ...NO_FILTERS, organizer: e.organizer });
          setTab('world');
        }}
      />
      <PublishDialog
        start={publish}
        onClose={() => setPublish(null)}
        onDone={(e) => {
          setPublish(null);
          setWorldOpen({ id: e.eventId, known: e });
        }}
        actions={world}
        directory={directory}
        online={calendy.online}
        defaultReminders={prefs.defaultReminders}
        near={near}
      />
      <ShareEventDialog
        event={share}
        onClose={() => setShare(null)}
        conversations={conversations}
        me={me}
        directory={directory}
      />
      <Dialog open={!!moving} onOpenChange={(o) => !o && setMoving(null)}>
        {moving ? (
          <DialogContent
            title={`Move “${moving.item.title}”?`}
            className="w-[min(420px,calc(100vw-2rem))]"
            data-testid="calendy-move"
          >
            <p className="text-label font-normal text-text">
              To {dayText(moving.date, { weekday: 'long', day: 'numeric', month: 'long' })}
              {(moving.time ?? moving.item.time)
                ? `, ${clockText((moving.time ?? moving.item.time)!)}`
                : ''}
              .{' '}
              {moving.item.world
                ? `${moving.item.world.repeat ? 'Every day it repeats moves too. ' : ''}Everyone who is coming is told.`
                : moving.item.event!.guests.length
                  ? 'The people you invited see the new time.'
                  : ''}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setMoving(null)}>
                Leave it
              </Button>
              {moving.item.event?.repeat ? (
                <Button variant="secondary" onClick={() => moveOne(moving)}>
                  Only this day
                </Button>
              ) : null}
              <Button onClick={() => moveAll(moving)} data-testid="calendy-move-ok">
                {moving.item.event?.repeat ? 'Every time' : 'Move'}
              </Button>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
      <CalendySettings
        open={settings}
        onClose={() => setSettings(false)}
        calendy={calendy}
        specialDays={specialDays}
        world={worldOn}
      />
    </main>
  );
}
