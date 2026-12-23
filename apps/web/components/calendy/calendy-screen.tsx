'use client';
import './calendy.css';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BellPlus,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings2,
  WifiOff,
} from 'lucide-react';
import {
  SPECIAL_DAY_KIND_LABELS,
  addDaysYmd,
  addMonthsYmd,
  calendyByDay,
  calendyInstant,
  calendyItems,
  calendyMonthDays,
  calendyWeekDays,
  featureUsable,
  partOfDay,
  type CalendarFeed,
  type CalendyItem,
  type UpcomingBirthdays,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DEVICE_ZONE, dayText, useCalendy, useNow } from '@/lib/calendy';
import { useCelebrations } from '@/lib/celebrations';
import { useEngine, useEngineChange, type DirectoryEntry } from '@/lib/engine';
import { FeatureHelp } from '../feature-help';
import { useMyEntitlements } from '../plans/usage';
import { SectionAmbientArt } from '../section/section-ambient';
import { SectionIcon } from '../section/section-identity';
import { CalendySettings } from './calendy-settings';
import { EventEditor, ItemDialog, type EditorStart } from './event-dialogs';
import { KindMark, MonthView, TimelineView, UpcomingView, todayYmd } from './views';

type View = 'month' | 'week' | 'day' | 'upcoming';
const VIEWS: { id: View; label: string }[] = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
  { id: 'upcoming', label: 'Upcoming' },
];
const VIEW_KEY = 'sampledge.calendy.view';
/** How far the upcoming list and the side panel look. */
const AHEAD = 60;

/** Date and time, alive: the sky follows the hour, the seconds tick. */
function Hero({ specials, onOpen }: { specials: CalendyItem[]; onOpen: (i: CalendyItem) => void }) {
  const now = useNow(1000);
  const [h, m] = now
    .toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    .split(/(?<=\d:\d\d)/) as [string, string?];
  return (
    <section
      className="cy-hero shrink-0 rounded-2xl p-5 shadow-md"
      data-part={partOfDay(null, now)}
      aria-label="Today"
    >
      <span className="cy-orb" aria-hidden />
      {[12, 38, 61, 78, 24, 52].map((x, i) => (
        <span
          key={x}
          aria-hidden
          className="cy-star"
          style={{ left: `${x}%`, top: `${12 + ((i * 29) % 70)}%`, animationDelay: `${i * 0.6}s` }}
        />
      ))}
      <p className="relative font-display text-[2.6rem] font-extrabold leading-none tabular-nums">
        {h}
        <span className="ms-1 text-title font-semibold">{m?.trim()}</span>
      </p>
      <p className="relative mt-2 text-title font-semibold">
        {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      </p>
      {/* The minute filling up: the clock is alive without numbers jumping about. */}
      <span
        aria-hidden
        className="relative mt-3 block h-1 overflow-hidden rounded-full bg-white/25"
      >
        <span
          className="block h-full rounded-full bg-white/90 transition-transform duration-1000 ease-linear"
          style={{
            transform: `scaleX(${now.getSeconds() / 59})`,
            transformOrigin: 'left',
          }}
        />
      </span>
      {specials.length ? (
        <div className="relative mt-3 flex flex-col gap-1.5">
          {specials.slice(0, 3).map((i) => (
            <button
              key={i.key}
              type="button"
              onClick={() => onOpen(i)}
              className="flex items-center gap-2 rounded-lg bg-black/25 px-2.5 py-1.5 text-left text-label text-white hover:bg-black/35"
            >
              <span aria-hidden className="cy-special-emoji">
                {i.emoji}
              </span>
              <span className="min-w-0 truncate">{i.title}</span>
              <span className="ms-auto shrink-0 text-[10px] opacity-90">
                {SPECIAL_DAY_KIND_LABELS[i.special!.kind].split(' ')[0]}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** Your meetings from Calendar & Meetings, as a layer (work accounts only). */
function useMeetingsLayer(on: boolean, from: string, to: string) {
  const { getAccessToken } = useAuth();
  const { state } = useEngine();
  const [feed, setFeed] = React.useState<CalendarFeed['events']>([]);
  const load = React.useCallback(async () => {
    const q = (d: string) => encodeURIComponent(calendyInstant(d, null, DEVICE_ZONE).toISOString());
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

export function CalendyScreen({
  directory,
  network,
  focus,
  onFocusHandled,
  onOpenMeeting,
  onOpenBirthday,
  onScheduleMeeting,
}: {
  directory: Map<string, DirectoryEntry>;
  network: boolean;
  /** A reminder or invitation was opened: show that day, and the event. */
  focus: { eventId: string | null; date: string | null } | null;
  onFocusHandled: () => void;
  onOpenMeeting: (id: string, startsAt: string) => void;
  onOpenBirthday: (userId: string) => void;
  onScheduleMeeting?: () => void;
}) {
  const calendy = useCalendy();
  const { prefs, events, refused } = calendy;
  const { toast } = useToast();
  const mine = useMyEntitlements({ skipUsage: true });
  const can = (key: string) => featureUsable(mine, key);
  const specialDays = can('calendar.special_days');
  const minute = useNow();
  const today = todayYmd(minute);
  const [view, setViewState] = React.useState<View>('month');
  const [date, setDate] = React.useState(today);
  const [dir, setDir] = React.useState(0);
  const [open, setOpen] = React.useState<CalendyItem | null>(null);
  const [editor, setEditor] = React.useState<EditorStart | null>(null);
  const [settings, setSettings] = React.useState(false);
  const reduce = useReducedMotion();
  React.useEffect(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY) as View | null;
      if (v && VIEWS.some((x) => x.id === v)) setViewState(v);
    } catch {
      /* storage blocked: Month */
    }
  }, []);
  const setView = (v: View) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* not remembered */
    }
  };
  React.useEffect(() => {
    if (!refused) return;
    toast({ title: refused, tone: 'danger' });
    calendy.clearRefused();
  }, [refused, toast, calendy]);

  // One window covers the view, today's card and the upcoming list.
  const shown =
    view === 'month'
      ? calendyMonthDays(date, prefs.weekStart)
      : view === 'week'
        ? calendyWeekDays(date, prefs.weekStart)
        : [date];
  const from = shown[0]! < today ? shown[0]! : today;
  const ahead = addDaysYmd(today, AHEAD);
  const to = shown[shown.length - 1]! > ahead ? shown[shown.length - 1]! : ahead;
  const far = Math.abs(Date.parse(date) - Date.parse(today)) > 400 * 86_400_000;
  const meetings = useMeetingsLayer(
    prefs.layers.meetings && !network,
    far ? shown[0]! : from,
    far ? shown[shown.length - 1]! : to,
  );
  const bdays = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', ['birthdays']);
  const items = React.useMemo(() => {
    const b = bdays.data;
    const base = {
      events,
      prefs,
      me: calendy.me,
      zone: DEVICE_ZONE,
      specialDays,
      meetings,
      birthdays: b ? [...b.today, ...b.tomorrow, ...b.soon, ...b.later] : [],
    };
    // Years away: the two windows apart, not everything between them.
    if (!far) return calendyItems({ ...base, from, to });
    return [
      ...calendyItems({ ...base, from: shown[0]!, to: shown[shown.length - 1]! }),
      ...calendyItems({ ...base, from: today, to: ahead }),
    ];
    // `shown` is worked out from date and view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, prefs, calendy.me, specialDays, meetings, bdays.data, from, to, far, date, view]);
  const byDay = React.useMemo(() => calendyByDay(items), [items]);
  const specials = (byDay.get(today) ?? []).filter((i) => i.special);

  // From a notification: its day, then the event once it is here.
  React.useEffect(() => {
    if (!focus) return;
    if (focus.date && focus.date !== date) {
      setDate(focus.date);
      return;
    }
    if (calendy.loading) return;
    if (focus.eventId) {
      const hit =
        items.find((i) => i.event?.eventId === focus.eventId && i.occurrence === focus.date) ??
        items.find((i) => i.event?.eventId === focus.eventId);
      if (hit) setOpen(hit);
      else if (!calendy.online || events.length) void calendy.reload();
      if (!hit && !events.some((e) => e.eventId === focus.eventId) && calendy.online)
        toast({ title: 'That event was cancelled or removed' });
    } else if (focus.date) {
      const hit = items.find((i) => i.special && i.special.major && i.date === focus.date);
      if (hit) setOpen(hit);
    }
    onFocusHandled();
  }, [focus, date, items, events, calendy, onFocusHandled, toast]);

  const move = (n: number) => {
    setDir(n);
    setDate(
      view === 'month' ? addMonthsYmd(date, n) : addDaysYmd(date, view === 'week' ? n * 7 : n),
    );
  };
  const title =
    view === 'month'
      ? dayText(date, { month: 'long', year: 'numeric' })
      : view === 'week'
        ? `${dayText(shown[0]!, { day: 'numeric', month: 'short' })} – ${dayText(shown[6]!, { day: 'numeric', month: 'short', year: 'numeric' })}`
        : view === 'day'
          ? dayText(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
          : 'Coming up';
  const canAdd = can('calendar.personal');
  const add = (d: string, time?: string) => {
    if (canAdd) setEditor({ date: d, time });
  };
  const props = {
    date,
    today,
    prefs,
    byDay,
    onOpen: setOpen,
    onAdd: add,
    onDay: (d: string) => {
      setDate(d);
      setView('day');
    },
  };

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="calendy-screen">
      <header className="sc-screen-header relative isolate flex min-h-[60px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 overflow-hidden border-b border-border bg-surface/40 px-4 py-2 backdrop-blur-xl sm:px-6">
        <SectionAmbientArt section="my-calendy" />
        <SectionIcon section="my-calendy" icon={CalendarHeart} size={36} interactive />
        <h1 className="whitespace-nowrap font-display text-h3 text-text">My Calendar</h1>
        <FeatureHelp id="my-calendy" />
        {!calendy.online ? (
          <span className="flex items-center gap-1 text-meta text-text-muted">
            <WifiOff className="size-3.5" /> Offline. Changes are saved here and sent later.
          </span>
        ) : null}
        <div className="ms-auto flex items-center gap-1.5">
          {canAdd && can('calendar.reminders') ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setEditor({ date: view === 'upcoming' ? today : date, type: 'reminder' })
              }
              aria-label="New reminder"
            >
              <BellPlus /> <span className="hidden sm:inline">Reminder</span>
            </Button>
          ) : null}
          {canAdd ? (
            <Button
              size="sm"
              data-testid="calendy-new"
              onClick={() => add(view === 'upcoming' ? today : date)}
            >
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

      {calendy.error ? (
        <StateView state="error" title="Couldn’t open My Calendar" description={calendy.error} />
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2 sm:px-4">
              {view !== 'upcoming' ? (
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
                    onClick={() => move(-1)}
                  >
                    <ChevronLeft />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Next" onClick={() => move(1)}>
                    <ChevronRight />
                  </Button>
                </>
              ) : null}
              {view !== 'upcoming' ? (
                <label className="relative cursor-pointer rounded-md px-1 hover:bg-surface-raised">
                  <span className="font-display text-title font-semibold text-text">{title}</span>
                  <input
                    type="date"
                    aria-label="Go to a date"
                    value={date}
                    onChange={(e) => e.target.value && setDate(e.target.value)}
                    onClick={(e) => e.currentTarget.showPicker?.()}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>
              ) : (
                <span className="font-display text-title font-semibold text-text">{title}</span>
              )}
              <div
                role="tablist"
                aria-label="View"
                className="ms-auto flex rounded-lg border border-border bg-surface-sunken p-0.5"
              >
                {VIEWS.map((v) => (
                  <button
                    key={v.id}
                    role="tab"
                    aria-selected={view === v.id}
                    onClick={() => setView(v.id)}
                    data-testid={`calendy-view-${v.id}`}
                    className={cn(
                      'h-7 rounded-md px-2.5 text-meta font-medium',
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
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false} custom={dir}>
                <motion.div
                  key={`${view}:${view === 'month' ? date.slice(0, 7) : view === 'upcoming' ? '' : shown[0]}`}
                  initial={reduce ? false : { opacity: 0, x: dir * 36, scale: dir ? 1 : 0.985 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={reduce ? undefined : { opacity: 0, x: dir * -36 }}
                  transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
                  className="h-full overflow-y-auto"
                >
                  {view === 'month' ? (
                    <MonthView {...props} />
                  ) : view === 'upcoming' ? (
                    <UpcomingView
                      from={today}
                      days={AHEAD}
                      today={today}
                      byDay={byDay}
                      onOpen={setOpen}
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
                  <span aria-hidden className="cy-weekend size-3 rounded-sm border border-border" />
                  Weekend
                </span>
              </p>
            ) : null}
          </div>
          <aside
            className="hidden w-[300px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-border p-4 xl:flex"
            aria-label="Today and coming up"
          >
            <Hero specials={specials} onOpen={setOpen} />
            <div>
              <h2 className="mb-2 text-overline uppercase text-text-subtle">Coming up</h2>
              <UpcomingView
                from={today}
                days={AHEAD}
                today={today}
                byDay={byDay}
                onOpen={setOpen}
                compact={7}
              />
            </div>
          </aside>
        </div>
      )}

      <ItemDialog
        item={open}
        onClose={() => setOpen(null)}
        calendy={calendy}
        onEdit={setEditor}
        onOpenMeeting={onOpenMeeting}
        onOpenBirthday={onOpenBirthday}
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
        onScheduleMeeting={
          onScheduleMeeting
            ? () => {
                setEditor(null);
                onScheduleMeeting();
              }
            : undefined
        }
      />
      <CalendySettings
        open={settings}
        onClose={() => setSettings(false)}
        calendy={calendy}
        specialDays={specialDays}
      />
    </main>
  );
}
