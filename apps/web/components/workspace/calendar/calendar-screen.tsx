'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Ban,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  CalendarX2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock4,
  Download,
  Hourglass,
  Link2,
  RefreshCw,
  Repeat2,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  UserX,
} from 'lucide-react';
import {
  CALENDAR_DISPLAY_STATUSES,
  CALENDAR_SOURCE_LABELS,
  CALENDAR_SOURCES,
  type CalendarBlock,
  type Conversation,
  type Meeting,
} from '@sampledge/contracts';
import { Badge, Button, StateView, cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import {
  CALENDAR_STATUS_LABELS,
  STATUS_STYLE,
  addDays,
  calendarCategories,
  startOfDay,
  startOfMonth,
  addMonths,
  stepView,
  useCalendarApi,
  useCalendarFeed,
  useCalendarPrefs,
  useCalendarStats,
  viewRange,
  type CalendarView,
} from '@/lib/calendar';
import { FeatureHelp } from '../../feature-help';
import { NewMeetingDialog } from '../meetings';
import { BookingPagesDialog } from '../booking-pages';
import { CalendarViews, rangeTitle } from './views';
import { EventPanel } from './event-panel';
import { AvailabilityDialog, BlockTimeDialog } from './dialogs';

const VIEWS: { id: CalendarView; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'upcoming', label: 'Upcoming' },
];

function ago(iso: string | null) {
  if (!iso) return 'never';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/**
 * Calendar & Meetings: every meeting (made here, booked on a link, or from SampForce), busy
 * blocks and days off, in day/week/month/year/agenda/upcoming views, with live statistics,
 * search, filters and a details panel.
 */
export function CalendarScreen({
  me,
  directory,
  conversations,
  isAdmin,
  onOpenConversation,
  focus,
}: {
  me: string;
  directory: Map<string, DirectoryEntry>;
  conversations: Conversation[];
  isAdmin: boolean;
  onOpenConversation: (conversationId: string) => void;
  focus?: { meetingId: string; startsAt: string } | null;
}) {
  const api = useCalendarApi();
  const [view, setView] = React.useState<CalendarView>('week');
  const [anchor, setAnchor] = React.useState(() => new Date());
  const [q, setQ] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [source, setSource] = React.useState('');
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState<null | {
    startsAt?: Date;
    followUp?: Meeting;
    editing?: Meeting;
  }>(null);
  const [availabilityOpen, setAvailabilityOpen] = React.useState(false);
  const [bookingOpen, setBookingOpen] = React.useState(false);
  const [blockOpen, setBlockOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const { prefs, setPrefs } = useCalendarPrefs();
  const categories = React.useMemo(() => calendarCategories(prefs), [prefs]);

  React.useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  React.useEffect(() => {
    if (!focus) return;
    setAnchor(new Date(focus.startsAt));
    setSelected(focus.meetingId);
  }, [focus]);

  const { from, to } = React.useMemo(() => viewRange(view, anchor), [view, anchor]);
  const { feed, error, online, refresh, upsertLocal } = useCalendarFeed(from, to, {
    q: query || undefined,
    category: category || undefined,
    status: status || undefined,
    source: source || undefined,
  });
  const statsFrom = React.useMemo(() => startOfMonth(anchor), [anchor]);
  const statsTo = React.useMemo(() => addMonths(startOfMonth(anchor), 1), [anchor]);
  const stats = useCalendarStats(statsFrom, statsTo);
  const sel = feed?.events.find((m) => m.meetingId === selected) ?? null;
  const filtered = !!(query || category || status || source);

  const openDay = (d: Date) => {
    setAnchor(d);
    setView('day');
  };
  const onBlock = (b: CalendarBlock) => {
    if (b.source === 'sampforce') return;
    if (window.confirm(`Remove the block “${b.title}”?`))
      void api.deleteBlock(b.blockId).then(
        () => refresh(),
        () => undefined,
      );
  };

  const cards = [
    {
      label: 'Scheduled this month',
      value: stats?.total,
      icon: CalendarRange,
      tone: 'from-indigo-500/20 to-indigo-500/5 text-indigo-500',
    },
    {
      label: 'Today',
      value: stats?.today,
      icon: CalendarDays,
      tone: 'from-sky-500/20 to-sky-500/5 text-sky-500',
    },
    {
      label: 'Upcoming',
      value: stats?.upcoming,
      icon: CalendarClock,
      tone: 'from-violet-500/20 to-violet-500/5 text-violet-500',
    },
    {
      label: 'Completed',
      value: stats?.completed,
      icon: CheckCircle2,
      tone: 'from-blue-500/20 to-blue-500/5 text-blue-500',
    },
    {
      label: 'Pending confirmation',
      value: stats?.pending,
      icon: Hourglass,
      tone: 'from-amber-400/25 to-amber-400/5 text-amber-500',
    },
    {
      label: 'Rescheduled',
      value: stats?.rescheduled,
      icon: Repeat2,
      tone: 'from-orange-500/20 to-orange-500/5 text-orange-500',
    },
    {
      label: 'Cancelled',
      value: stats?.cancelled,
      icon: CalendarX2,
      tone: 'from-rose-500/20 to-rose-500/5 text-rose-500',
    },
    {
      label: 'Missed',
      value: stats?.missed,
      icon: UserX,
      tone: 'from-slate-400/25 to-slate-400/5 text-slate-500',
    },
    {
      label: 'Free slots · next 7 days',
      value: stats?.availableSlots,
      icon: Sparkles,
      tone: 'from-emerald-500/20 to-emerald-500/5 text-emerald-500',
    },
  ];
  const maxDay = Math.max(1, ...(stats?.byDay.map((d) => d.count) ?? [1]));

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" aria-label="Calendar">
      <header className="flex min-h-[60px] shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface/40 px-4 py-2 backdrop-blur-xl sm:px-6">
        <span className="flex size-9 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-md">
          <CalendarCheck2 className="size-5" />
        </span>
        <h1 className="mr-1 font-display text-h3 text-text">Calendar & Meetings</h1>
        <FeatureHelp id="meetings" />
        {stats?.sync.connected ? (
          <span
            data-testid="sync-chip"
            className={cn(
              'hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-meta font-medium ring-1 lg:flex',
              stats.sync.failed
                ? 'text-danger ring-danger/40'
                : stats.sync.pending
                  ? 'text-warning ring-warning/40'
                  : 'text-success ring-success/40',
            )}
            title="SampForce calendar sync"
          >
            <RefreshCw className="size-3.5" />
            SampForce ·{' '}
            {stats.sync.failed
              ? `${stats.sync.failed} failed`
              : stats.sync.pending
                ? 'syncing'
                : 'synced'}{' '}
            · {ago(stats.sync.lastSuccessAt)}
          </span>
        ) : null}
        <div className="flex-1" />
        {!online ? <Badge tone="warning">Offline</Badge> : null}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setBookingOpen(true)}
          disabled={!online}
          aria-label="Share my calendar"
        >
          <Link2 /> <span className="hidden md:inline">Share my calendar</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setBlockOpen(true)}
          disabled={!online}
          aria-label="Block time"
        >
          <Ban /> <span className="hidden lg:inline">Block time</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setAvailabilityOpen(true)}
          aria-label="Availability"
        >
          <Settings2 /> <span className="hidden lg:inline">Availability</span>
        </Button>
        <div className="relative">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExportOpen((o) => !o)}
            aria-label="Export"
          >
            <Download /> <span className="hidden lg:inline">Export</span>
          </Button>
          {exportOpen ? (
            <div className="absolute right-0 top-10 z-30 w-56 rounded-lg border border-border bg-surface p-1 shadow-lg">
              {(['ics', 'csv'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => {
                    setExportOpen(false);
                    void api.download(k, from, to);
                  }}
                  className="block w-full rounded-md px-3 py-2 text-left text-label hover:bg-surface-raised"
                >
                  {k === 'ics' ? 'Calendar file (.ics)' : 'Spreadsheet (.csv)'}
                  <span className="block text-meta font-normal text-text-subtle">
                    What this view shows
                  </span>
                </button>
              ))}
              <button
                onClick={() => {
                  setExportOpen(false);
                  window.print();
                }}
                className="block w-full rounded-md px-3 py-2 text-left text-label hover:bg-surface-raised"
              >
                PDF summary
                <span className="block text-meta font-normal text-text-subtle">
                  Print or save as PDF
                </span>
              </button>
            </div>
          ) : null}
        </div>
        <Button
          size="sm"
          onClick={() => setCreating({})}
          disabled={!online}
          aria-label="New meeting"
        >
          <CalendarPlus /> <span className="hidden sm:inline">New meeting</span>
        </Button>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Statistics */}
          <section
            aria-label="Meeting statistics"
            className="shrink-0 border-b border-border px-4 py-3 sm:px-6"
            data-testid="cal-stats"
          >
            <div
              className="flex gap-2 overflow-x-auto pb-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              tabIndex={0}
              role="group"
              aria-label="Statistics"
            >
              {cards.map((c, i) => {
                const Icon = c.icon;
                return (
                  <motion.div
                    key={c.label}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03 }}
                    className={cn(
                      'min-w-[104px] flex-1 rounded-xl border border-border bg-gradient-to-br px-3 py-2.5 shadow-sm',
                      c.tone,
                    )}
                  >
                    <Icon className="size-4" />
                    <p className="mt-1.5 font-display text-[22px] font-semibold leading-none text-text tabular-nums">
                      {c.value ?? '–'}
                    </p>
                    <p className="mt-1 text-[11px] leading-tight text-text-muted">{c.label}</p>
                  </motion.div>
                );
              })}
              <div className="hidden min-w-[220px] flex-[2] rounded-xl border border-border bg-surface/60 p-3 shadow-sm 2xl:block">
                <p className="text-[11px] text-text-muted">
                  Meetings per day · {anchor.toLocaleDateString(undefined, { month: 'long' })}
                </p>
                <div className="mt-2 flex h-12 items-end gap-[2px]" aria-hidden>
                  {[
                    ...Array(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate()),
                  ].map((_, i) => {
                    const key = `${anchor.getFullYear()}-${String(anchor.getMonth() + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
                    const n = stats?.byDay.find((d) => d.date === key)?.count ?? 0;
                    return (
                      <span
                        key={i}
                        className="flex-1 rounded-t bg-gradient-to-t from-indigo-500 to-violet-400"
                        style={{
                          height: `${Math.max(4, (n / maxDay) * 100)}%`,
                          opacity: n ? 1 : 0.18,
                        }}
                      />
                    );
                  })}
                </div>
                <p className="mt-1 flex gap-3 text-[11px] text-text-subtle">
                  {stats?.bySource.map((s) => (
                    <span key={s.source}>
                      {CALENDAR_SOURCE_LABELS[s.source]} {s.count}
                    </span>
                  ))}
                </p>
              </div>
            </div>
          </section>

          {/* Toolbar */}
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2 sm:px-6">
            <div className="flex items-center gap-1">
              <button
                className="rounded-sm p-1.5 text-text-muted hover:bg-surface-raised hover:text-text"
                aria-label="Previous"
                onClick={() => setAnchor((a) => stepView(view, a, -1))}
              >
                <ChevronLeft className="size-4" />
              </button>
              <Button variant="secondary" size="sm" onClick={() => setAnchor(new Date())}>
                Today
              </Button>
              <button
                className="rounded-sm p-1.5 text-text-muted hover:bg-surface-raised hover:text-text"
                aria-label="Next"
                onClick={() => setAnchor((a) => stepView(view, a, 1))}
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
            <p
              className="min-w-0 truncate font-display text-label text-text"
              data-testid="range-title"
            >
              {rangeTitle(view, anchor)}
            </p>
            <div className="flex-1" />
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search client, company, title…"
                aria-label="Search meetings"
                className="h-8 w-56 rounded-md border border-border bg-surface-sunken pl-8 pr-2 text-meta text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
              />
            </div>
            <Button
              variant={filtered ? 'primary' : 'ghost'}
              size="sm"
              onClick={() => setFiltersOpen((o) => !o)}
              aria-expanded={filtersOpen}
            >
              <SlidersHorizontal /> Filters
            </Button>
            <div
              className="flex rounded-lg border border-border bg-surface-sunken p-0.5"
              role="tablist"
              aria-label="Calendar view"
            >
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  role="tab"
                  aria-selected={view === v.id}
                  onClick={() => setView(v.id)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-meta font-medium transition-colors',
                    view === v.id
                      ? 'bg-surface text-text shadow-sm'
                      : 'text-text-muted hover:text-text',
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {filtersOpen ? (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="shrink-0 overflow-hidden border-b border-border bg-surface-sunken/40"
              >
                <div className="flex flex-wrap items-center gap-2 px-4 py-2 sm:px-6">
                  <span className="text-meta text-text-subtle">Status</span>
                  {CALENDAR_DISPLAY_STATUSES.map((s) => (
                    <button
                      key={s}
                      aria-pressed={status === s}
                      onClick={() => setStatus((x) => (x === s ? '' : s))}
                      className={cn(
                        'flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-meta',
                        status === s
                          ? 'border-accent bg-accent-soft text-text'
                          : 'border-border text-text-muted hover:text-text',
                      )}
                    >
                      <span className={cn('size-2 rounded-full', STATUS_STYLE[s].dot)} />{' '}
                      {CALENDAR_STATUS_LABELS[s]}
                    </button>
                  ))}
                  <span className="ml-2 text-meta text-text-subtle">Type</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    aria-label="Meeting type"
                    className="h-7 rounded-md border border-border bg-surface px-2 text-meta text-text"
                  >
                    <option value="">All types</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <span className="ml-2 text-meta text-text-subtle">Source</span>
                  <select
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    aria-label="Source"
                    className="h-7 rounded-md border border-border bg-surface px-2 text-meta text-text"
                  >
                    <option value="">Everywhere</option>
                    {CALENDAR_SOURCES.map((s) => (
                      <option key={s} value={s}>
                        {CALENDAR_SOURCE_LABELS[s]}
                      </option>
                    ))}
                  </select>
                  {filtered ? (
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => {
                        setQ('');
                        setCategory('');
                        setStatus('');
                        setSource('');
                      }}
                    >
                      Clear
                    </Button>
                  ) : null}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {error && online ? (
            <p className="border-b border-danger/30 bg-danger/10 px-6 py-2 text-meta text-danger">
              {error}
            </p>
          ) : null}
          {feed ? (
            <CalendarViews
              view={view}
              anchor={anchor}
              feed={feed}
              categories={categories}
              selected={selected}
              onSelect={setSelected}
              onCreateAt={(d) => online && setCreating({ startsAt: d })}
              onOpenDay={openDay}
              onBlock={onBlock}
            />
          ) : (
            <StateView state={online ? 'loading' : 'offline'} className="flex-1" />
          )}
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-border px-4 py-1.5 text-[11px] text-text-subtle sm:px-6">
            {CALENDAR_DISPLAY_STATUSES.map((s) => (
              <span key={s} className="flex items-center gap-1">
                <span className={cn('size-2 rounded-full', STATUS_STYLE[s].dot)} />
                {CALENDAR_STATUS_LABELS[s]}
              </span>
            ))}
            <span className="flex items-center gap-1">
              <Clock4 className="size-3" /> Double-click a time to schedule
            </span>
          </div>
        </div>

        <AnimatePresence>
          {sel ? (
            <EventPanel
              key={sel.meetingId}
              meeting={sel}
              me={me}
              directory={directory}
              conversation={conversations.find((c) => c.conversationId === sel.conversationId)}
              categories={categories}
              online={online}
              onClose={() => setSelected(null)}
              onChanged={(m) => {
                upsertLocal(m);
                setSelected(m.meetingId);
              }}
              onEdit={(m) => setCreating({ editing: m })}
              onFollowUp={(m) =>
                setCreating({
                  followUp: m,
                  startsAt: addDays(
                    startOfDay(new Date(Math.max(Date.now(), Date.parse(m.startsAt)))),
                    7,
                  ),
                })
              }
              onOpenConversation={onOpenConversation}
            />
          ) : null}
        </AnimatePresence>
      </div>

      <NewMeetingDialog
        open={!!creating}
        initialStart={creating?.startsAt}
        editing={creating?.editing}
        followUp={creating?.followUp}
        prefs={prefs}
        categories={categories}
        onOpenChange={(o) => !o && setCreating(null)}
        me={me}
        directory={directory}
        onCreated={(m) => {
          upsertLocal(m);
          setAnchor(new Date(m.startsAt));
          setSelected(m.meetingId);
        }}
      />
      <AvailabilityDialog
        open={availabilityOpen}
        onOpenChange={setAvailabilityOpen}
        prefs={prefs}
        onSaved={(p) => {
          setPrefs(p);
          void refresh();
        }}
      />
      <BlockTimeDialog
        open={blockOpen}
        onOpenChange={setBlockOpen}
        isAdmin={isAdmin}
        initial={view === 'day' ? anchor : undefined}
        onDone={() => void refresh()}
      />
      <BookingPagesDialog
        open={bookingOpen}
        onOpenChange={setBookingOpen}
        me={me}
        directory={directory}
      />
    </main>
  );
}
