'use client';
import * as React from 'react';
import {
  Award,
  BarChart3,
  CalendarCheck,
  CalendarDays,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  Flame,
  Gift,
  Handshake,
  HeartPulse,
  Images,
  LayoutDashboard,
  ListChecks,
  Menu,
  NotebookPen,
  Settings,
  Sprout,
  Target,
  Rocket,
  Timer,
  Trophy,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  JOURNEY_SECTIONS,
  featureShown,
  type JourneyPrefs,
  type JourneySection,
} from '@sampledge/contracts';
import { Button, Skeleton, StateView, cn, useToast } from '@sampledge/ui';
import { useFeatures } from '@/lib/features';
import { useJourney, type Journey, type JourneyApi } from '@/lib/journey';
import { FeatureHelp } from '../feature-help';
import { Confetti } from '../games/celebrate';
import { SectionAmbientArt } from '../section/section-ambient';
import { SectionIcon } from '../section/section-identity';
import { AnalyticsPage, ReportsPage } from './analytics';
import { FocusPage } from './focus';
import { GoalsPage } from './goals';
import { AchievementsPage, BalancePage, FuturePage, GardenPage, WrappedPage } from './growth';
import { HabitsPage, StreaksPage } from './habits';
import { JournalPage } from './journal';
import { Overview } from './overview';
import { CalendarPage, PlannerPage } from './planner';
import { SettingsPage } from './settings';
import { ChallengesPage, CirclePage, ShareDialog, type ToShare } from './social';
import { JButton, JDialog, LookContext, Tile, lookProps } from './ui';
import { VisionPage } from './vision';
import './journey.css';

const ICONS: Record<JourneySection, LucideIcon> = {
  overview: LayoutDashboard,
  habits: ListChecks,
  goals: Target,
  planner: CalendarCheck,
  calendar: CalendarDays,
  streaks: Flame,
  focus: Timer,
  garden: Sprout,
  analytics: BarChart3,
  balance: HeartPulse,
  future: Rocket,
  vision: Images,
  journal: NotebookPen,
  challenges: Trophy,
  achievements: Award,
  circle: Handshake,
  wrapped: Gift,
  reports: FileText,
  settings: Settings,
};
/** What a notification or link opens: a section, and one thing in it. */
export interface JourneyFocus {
  section: JourneySection;
  id?: string;
}
const NAV = 'jy:nav';
const PLACE = 'jy:section';
const read = (store: 'localStorage' | 'sessionStorage', key: string) => {
  try {
    return window[store].getItem(key);
  } catch {
    return null;
  }
};
const keep = (store: 'localStorage' | 'sessionStorage', key: string, v: string) => {
  try {
    window[store].setItem(key, v);
  } catch {
    // Private mode: only for this visit.
  }
};

export function JourneyScreen({
  focus,
  onFocusHandled,
}: {
  focus?: JourneyFocus | null;
  onFocusHandled?: () => void;
}) {
  const api = useJourney();
  const features = useFeatures();
  const { toast } = useToast();
  const [section, setSection] = React.useState<JourneySection>(() => {
    const had = read('sessionStorage', PLACE);
    return JOURNEY_SECTIONS.find((x) => x.id === had)?.id ?? 'overview';
  });
  const [start, setStart] = React.useState<{ make?: boolean; id?: string } | null>(null);
  const [preview, setPreview] = React.useState<JourneyPrefs['look'] | null>(null);
  const [small, setSmall] = React.useState(() => read('localStorage', NAV) === 'small');
  const [menu, setMenu] = React.useState(false);
  const [share, setShare] = React.useState<ToShare | null>(null);
  const body = React.useRef<HTMLDivElement>(null);
  const allowed = React.useCallback(
    (id: JourneySection) =>
      featureShown(features, JOURNEY_SECTIONS.find((x) => x.id === id)!.feature),
    [features],
  );
  const go = React.useCallback((to: JourneySection, what?: { make?: boolean; id?: string }) => {
    setSection(to);
    setStart(what ?? null);
    setPreview(null);
    setMenu(false);
    keep('sessionStorage', PLACE, to);
    body.current?.scrollTo({ top: 0 });
  }, []);
  const started = React.useCallback(() => setStart(null), []);
  React.useEffect(() => {
    if (!focus) return;
    go(focus.section, focus.id ? { id: focus.id } : undefined);
    onFocusHandled?.();
  }, [focus, go, onFocusHandled]);
  React.useEffect(() => {
    if (!api.refused) return;
    toast({ title: api.refused, tone: 'danger' });
    api.clearRefused();
  }, [api, toast]);

  const look = preview ?? api.s?.prefs.look ?? null;
  const shown = JOURNEY_SECTIONS.filter(
    (x) => allowed(x.id) && !api.s?.prefs.hiddenSections.includes(x.id),
  );
  const now: JourneySection = allowed(section) ? section : 'overview';
  const canShare = allowed('circle');
  const doShare = canShare
    ? (kind: ToShare['kind'], ref: string, title: string) => setShare({ kind, ref, title })
    : undefined;
  const item = (id: JourneySection, name: string, compact = false) => {
    const Icon = ICONS[id];
    return (
      <button
        key={id}
        type="button"
        onClick={() => go(id)}
        aria-current={now === id ? 'page' : undefined}
        title={compact ? name : undefined}
        aria-label={name}
        data-testid={`journey-nav-${id}`}
        className={cn(
          'jy-nav flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start text-label font-normal text-text-muted hover:bg-surface-raised',
          compact && 'justify-center px-0',
        )}
      >
        <Icon className="size-5 shrink-0" aria-hidden />
        {compact ? null : <span className="truncate">{name}</span>}
      </button>
    );
  };
  const page = (j: Journey) => {
    switch (now) {
      case 'overview':
        return <Overview j={j} go={go} allowed={allowed} />;
      case 'habits':
        return (
          <HabitsPage
            j={j}
            start={start}
            onStarted={started}
            onShare={doShare && ((h) => doShare('habit', h.habitId, h.name))}
          />
        );
      case 'goals':
        return (
          <GoalsPage
            j={j}
            start={start}
            onStarted={started}
            onShare={doShare && ((g) => doShare('goal', g.goalId, g.title))}
          />
        );
      case 'planner':
        return <PlannerPage j={j} go={go} />;
      case 'calendar':
        return <CalendarPage j={j} go={go} />;
      case 'streaks':
        return <StreaksPage j={j} onOpenHabit={(id) => go('habits', { id })} />;
      case 'focus':
        return <FocusPage j={j} />;
      case 'garden':
        return <GardenPage j={j} go={go} />;
      case 'analytics':
        return <AnalyticsPage j={j} />;
      case 'balance':
        return <BalancePage j={j} go={go} />;
      case 'future':
        return <FuturePage j={j} go={go} />;
      case 'vision':
        return (
          <VisionPage j={j} onShare={doShare && ((b) => doShare('board', b.boardId, b.title))} />
        );
      case 'journal':
        return <JournalPage j={j} />;
      case 'challenges':
        return <ChallengesPage j={j} canInvite={canShare} />;
      case 'achievements':
        return <AchievementsPage j={j} share={doShare} />;
      case 'circle':
        return <CirclePage j={j} focus={start?.id ?? null} onFocused={started} />;
      case 'wrapped':
        return <WrappedPage j={j} share={doShare} />;
      case 'reports':
        return <ReportsPage j={j} />;
      case 'settings':
        return <SettingsPage j={j} preview={preview} setPreview={setPreview} allowed={allowed} />;
    }
  };
  const p = look ? lookProps(look) : null;
  const ready = api.s && api.view ? (api as Journey) : null;
  return (
    <LookContext.Provider value={look}>
      <main
        className="jy flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
        data-testid="journey-screen"
        {...p}
      >
        <div className="jy-sky" aria-hidden>
          <span
            className="jy-orb"
            style={
              {
                '--jy-orb': 'var(--jy-sky-a)',
                width: 190,
                height: 190,
                right: '6%',
                top: 90,
              } as React.CSSProperties
            }
          />
          <span
            className="jy-orb"
            style={
              {
                '--jy-orb': 'var(--jy-sky-b)',
                width: 130,
                height: 130,
                left: '22%',
                bottom: 60,
                animationDelay: '-7s',
              } as React.CSSProperties
            }
          />
        </div>
        <header className="sc-screen-header relative isolate flex min-h-[60px] shrink-0 items-center gap-x-3 overflow-hidden border-b border-border bg-surface/40 px-4 py-2 backdrop-blur-xl sm:px-6">
          <SectionAmbientArt section="journey" />
          <SectionIcon section="journey" icon={Sprout} size={36} interactive />
          <h1 className="whitespace-nowrap font-display text-h3 text-text">My Journey</h1>
          <FeatureHelp id="journey" />
          <span className="ms-auto flex items-center gap-2">
            {ready ? (
              <span
                className="flex items-center gap-1 text-label tabular-nums text-text"
                title="Current streak"
              >
                <Flame className="size-4 text-[#ea580c]" aria-hidden /> {ready.s.streak.current}
                <span className="sr-only">day streak</span>
              </span>
            ) : null}
            <Button
              size="icon"
              variant="ghost"
              className="md:hidden"
              aria-label="All sections of My Journey"
              onClick={() => setMenu(true)}
            >
              <Menu />
            </Button>
          </span>
        </header>
        {!ready ? (
          api.error ? (
            <div className="grid flex-1 place-items-center p-6">
              <StateView
                state="error"
                title="My Journey didn’t open"
                description={api.error}
                action={
                  <Button variant="secondary" onClick={() => void api.reload()}>
                    Try again
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="grid gap-4 p-4 sm:p-6" role="status" aria-label="Loading My Journey">
              <Skeleton className="h-44 rounded-2xl" />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-36 rounded-2xl" />
                ))}
              </div>
            </div>
          )
        ) : (
          <div className="flex min-h-0 flex-1">
            <nav
              aria-label="My Journey"
              className={cn(
                'hidden shrink-0 flex-col border-e border-border bg-surface/30 md:flex',
                small ? 'w-[64px]' : 'w-56',
              )}
            >
              <div className="flex-1 overflow-y-auto p-2">
                {shown.map((x) => item(x.id, x.name, small))}
              </div>
              <button
                type="button"
                aria-expanded={!small}
                aria-label={small ? 'Show section names' : 'Hide section names'}
                onClick={() => {
                  setSmall(!small);
                  keep('localStorage', NAV, small ? 'wide' : 'small');
                }}
                className="flex items-center justify-center border-t border-border py-2 text-text-muted hover:text-text"
              >
                {small ? <ChevronsRight className="size-5" /> : <ChevronsLeft className="size-5" />}
              </button>
            </nav>
            <div className="flex min-w-0 flex-1 flex-col">
              <nav
                aria-label="My Journey, quick"
                className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 py-2 md:hidden"
              >
                {shown.slice(0, 7).map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    onClick={() => go(x.id)}
                    aria-current={now === x.id ? 'page' : undefined}
                    className="jy-nav shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-label font-normal text-text-muted"
                  >
                    {x.name}
                  </button>
                ))}
              </nav>
              <div
                ref={body}
                className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-6"
                data-testid={`journey-${now}`}
              >
                <div key={now} className="jy-in mx-auto max-w-6xl">
                  {!ready.online ? (
                    <p className="mb-3 rounded-lg bg-surface-sunken px-3 py-2 text-meta text-text-muted">
                      You are offline. What you record is kept and sent when you are back.
                    </p>
                  ) : null}
                  {page(ready)}
                </div>
              </div>
            </div>
          </div>
        )}
        {ready ? <Moments api={ready} /> : null}
        {menu ? (
          <JDialog title="My Journey" onClose={() => setMenu(false)}>
            <nav aria-label="All sections" className="grid grid-cols-2 gap-1">
              {shown.map((x) => item(x.id, x.name))}
            </nav>
          </JDialog>
        ) : null}
        {share && ready ? (
          <ShareDialog j={ready} what={share} onClose={() => setShare(null)} />
        ) : null}
      </main>
    </LookContext.Provider>
  );
}
/** A new badge, level or finished goal: said once, on whichever device is open first. */
function Moments({ api }: { api: JourneyApi & Pick<Journey, 's'> }) {
  const list = api.s.moments;
  const ids = list.map((m) => m.id).join(' ');
  const close = React.useRef(() => {});
  close.current = () => void api.actions.seen(ids.split(' '));
  React.useEffect(() => {
    if (!ids) return;
    const t = setTimeout(() => close.current(), 9000);
    return () => clearTimeout(t);
  }, [ids]);
  if (!ids) return null;
  return (
    <>
      <Confetti key={ids} />
      <div
        role="status"
        data-testid="moments"
        className="jy-card jy-in !fixed bottom-20 left-1/2 z-40 w-[min(26rem,calc(100vw-1.5rem))] -translate-x-1/2 !bg-surface p-4 shadow-lg md:bottom-6"
      >
        <ul className="flex flex-col gap-3 pe-6">
          {list.slice(0, 3).map((m) => (
            <li key={m.id} className="flex items-center gap-3">
              <Tile icon={m.icon} color="#d4a017" size={48} className="jy-pop" />
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold text-text">{m.title}</span>
                <span className="block text-meta text-text-muted">{m.text}</span>
              </span>
            </li>
          ))}
        </ul>
        {list.length > 3 ? (
          <p className="mt-2 text-meta text-text-muted">
            and {list.length - 3} more in Achievements
          </p>
        ) : null}
        <JButton
          size="icon-sm"
          variant="ghost"
          aria-label="Close"
          className="absolute end-2 top-2 !bg-none !text-text-muted"
          onClick={() => close.current()}
        >
          <X />
        </JButton>
      </div>
    </>
  );
}
