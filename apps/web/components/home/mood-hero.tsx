'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, CloudOff, Moon, Palette, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  DASHBOARD_MOODS,
  DEFAULT_HOME_PREFS,
  clockParts,
  dashboardLook,
  dashboardMoodFor,
  homeGreeting,
  profileMoodFor,
  timeZoneLabel,
  type DashboardMood,
  type DashboardMoodId,
  type HomePrefs,
} from '@sampledge/contracts';
import { moodSceneGradient, moodTheme, type MoodTheme } from '@sampledge/design-tokens';
import { Avatar, Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { useAppearance } from '@/lib/appearance';
import { toApiUrl } from '@/lib/config';
import { useMyProfile } from '@/lib/profile';

/**
 * The Home hero: a scene in the colours of your mood, a live clock, a greeting for the time of
 * day, your photo (opens your profile) and your mood. Mood comes from your profile, so picking
 * one here changes it everywhere; the look and clock format sync to all your devices inside
 * Appearance (`home`). See docs/home.md.
 */

/** Re-renders every `ms` (aligned to the clock so seconds tick on time). */
function useNow(ms: number) {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const d = new Date();
      setNow(d);
      t = setTimeout(tick, ms - (d.getTime() % ms) + 5);
    };
    t = setTimeout(tick, ms - (Date.now() % ms) + 5);
    return () => clearTimeout(t);
  }, [ms]);
  return now;
}

/** Your dashboard look: prefs (synced), profile mood, and the theme they give right now. */
export function useHomeLook() {
  const { appearance, choose } = useAppearance();
  const profile = useMyProfile();
  const now = useNow(60_000);
  const prefs: HomePrefs = { ...DEFAULT_HOME_PREFS, ...(appearance.home ?? {}) };
  const profileMood = profile.data?.mood ?? null;
  const mood = dashboardLook(prefs, profileMood, now);
  const theme = moodTheme(mood.id);
  const setPrefs = React.useCallback(
    (patch: Partial<HomePrefs> | null) => choose({ home: patch ? { ...prefs, ...patch } : null }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [choose, JSON.stringify(prefs)],
  );
  return {
    prefs,
    setPrefs,
    mood,
    /** The mood on your profile (what others see), which can differ from a fixed look. */
    profileMood: dashboardMoodFor(profileMood),
    hasProfileMood: !!profileMood,
    theme,
    profile,
  };
}
export type HomeLook = ReturnType<typeof useHomeLook>;

/** CSS variables for the mood around the hero (cards, rings, buttons). */
export function moodVars(t: MoodTheme): React.CSSProperties {
  return {
    ['--mood-accent' as string]: t.accent,
    ['--mood-accent-2' as string]: t.accent2,
    ['--mood-scene' as string]: moodSceneGradient(t.id),
  };
}

export function MoodHero({
  look,
  name,
  avatarSrc,
  context,
  summary,
  offline,
  actions,
  help,
  onOpenProfile,
}: {
  look: HomeLook;
  name: string;
  avatarSrc?: string | null;
  /** Small line above the greeting, e.g. the organization or Connect ID. */
  context: string;
  /** Short "what's new" chips under the greeting. */
  summary: { label: string; onClick?: () => void }[];
  offline: boolean;
  actions?: React.ReactNode;
  help?: React.ReactNode;
  onOpenProfile: () => void;
}) {
  const reduce = useReducedMotion();
  const now = useNow(60_000);
  const g = homeGreeting(name, look.mood, now);
  const t = look.theme;
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [line, setLine] = React.useState(0);
  React.useEffect(() => {
    setLine(0);
    if (reduce) return;
    const id = setInterval(() => setLine((n) => n + 1), 7000);
    return () => clearInterval(id);
  }, [reduce, g.lines.join('|')]);
  const shown = g.lines[line % Math.max(1, g.lines.length)] ?? '';
  const photo = avatarSrc ?? look.profile.data?.avatarUrl ?? null;

  return (
    <section
      className="sc-home-scene relative isolate overflow-hidden rounded-[28px] text-white shadow-xl"
      style={{ backgroundImage: moodSceneGradient(t.id, 120) }}
      data-testid="home-hero"
      data-mood={look.mood.id}
    >
      <Scene theme={t} />
      <div className="relative grid gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
          <button
            onClick={onOpenProfile}
            className="group relative w-fit shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            data-testid="home-avatar"
          >
            <span className="sr-only">Open my profile</span>
            <span
              aria-hidden
              className="sc-home-ring absolute -inset-[5px] rounded-full"
              style={{
                background: `conic-gradient(from 0deg, ${t.accent}, ${t.accent2}, #ffffff, ${t.accent})`,
              }}
            />
            <span
              aria-hidden
              className="relative block rounded-full bg-black/30 p-[3px] transition-transform duration-300 group-hover:scale-105"
            >
              <Avatar
                name={name}
                src={photo ? toApiUrl(photo) : null}
                presence={null}
                className="[&>span:first-child]:size-20 [&>span:first-child]:text-h2 sm:[&>span:first-child]:size-24"
              />
            </span>
            <span
              className="absolute -bottom-1 -right-1 grid size-9 place-items-center rounded-full bg-white text-xl shadow-lg ring-2 ring-white/60"
              aria-hidden
            >
              {look.mood.emoji}
            </span>
          </button>
          <div className="min-w-0">
            <p className="truncate text-meta font-medium uppercase tracking-[0.14em] text-white/75">
              {context}
            </p>
            <div className="mt-1 flex items-center gap-2">
              <h1
                className="font-display text-[clamp(1.6rem,3.6vw,2.6rem)] font-bold leading-tight [text-shadow:0_2px_18px_rgb(0_0_0/0.25)]"
                data-testid="home-greeting"
              >
                {g.title.replace(`${g.first}!`, '')}
                <span className="bg-gradient-to-r from-white via-white to-white/70 bg-clip-text">
                  {g.first}
                </span>
                !{' '}
                <span className="sc-home-wave" aria-hidden>
                  {g.emoji}
                </span>
              </h1>
              {help}
            </div>
            <div className="relative mt-1 h-7 overflow-hidden" aria-live="polite">
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={shown}
                  initial={reduce ? false : { y: 18, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={reduce ? undefined : { y: -18, opacity: 0 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  className="truncate text-body text-white/90"
                  data-testid="home-greeting-line"
                >
                  {shown}
                </motion.p>
              </AnimatePresence>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                onClick={() => setPickerOpen(true)}
                className="sc-home-glass inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-label font-medium transition-transform hover:scale-[1.03]"
                data-testid="home-mood-chip"
              >
                <span aria-hidden className="text-base">
                  {look.mood.emoji}
                </span>
                {look.mood.id === 'default' && !look.hasProfileMood
                  ? 'Set your mood'
                  : look.mood.mode}
                <Palette className="size-3.5 opacity-80" aria-hidden />
              </button>
              {summary.map((s) => (
                <button
                  key={s.label}
                  onClick={s.onClick}
                  className="rounded-full bg-black/20 px-3 py-1.5 text-meta font-medium text-white/90 transition-colors hover:bg-black/30"
                >
                  {s.label}
                </button>
              ))}
              {offline ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/90 px-3 py-1.5 text-meta font-medium text-black">
                  <CloudOff className="size-3.5" aria-hidden /> Offline: saved copy
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <LiveClock look={look} />
      </div>
      {actions ? (
        <div className="relative flex flex-wrap gap-2 border-t border-white/15 bg-black/10 px-5 py-3 sm:px-8">
          {actions}
        </div>
      ) : null}
      <MoodPicker open={pickerOpen} onOpenChange={setPickerOpen} look={look} />
    </section>
  );
}

/** Glows, texture and floating particles of the mood scene. */
function Scene({ theme: t }: { theme: MoodTheme }) {
  // Fixed positions per slot so the layout is stable between renders.
  const slots = t.minimal ? SLOTS.slice(0, 5) : SLOTS;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-0 overflow-hidden">
      <span
        className="sc-home-glow -right-24 -top-28 size-96 opacity-50"
        style={{ background: t.glows[0] }}
      />
      <span
        className="sc-home-glow -bottom-36 left-1/4 size-80 opacity-35"
        style={{ background: t.glows[1], animationDelay: '-7s' }}
      />
      {t.minimal ? null : (
        <span
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgb(255 255 255 / 0.35) 1px, transparent 0)',
            backgroundSize: '26px 26px',
            maskImage: 'radial-gradient(ellipse at 70% 40%, black 10%, transparent 70%)',
          }}
        />
      )}
      {slots.map((s, i) => (
        <span
          key={`${t.id}-${i}`}
          className="sc-home-particle"
          data-motion={t.motion}
          style={
            {
              left: s.x,
              top: s.y,
              fontSize: s.size,
              ['--d']: `${(t.minimal ? 1.6 : 1) * s.d}s`,
              ['--delay']: `${-s.delay}s`,
              ['--o']: s.o,
            } as React.CSSProperties
          }
        >
          {t.particles[i % t.particles.length]}
        </span>
      ))}
    </div>
  );
}

// Particles stay clear of the greeting and buttons: only around the clock on the right.
const SLOTS = [
  { x: '74%', y: '62%', size: 24, d: 11, delay: 0, o: 0.75 },
  { x: '95%', y: '58%', size: 20, d: 13, delay: 4, o: 0.6 },
  { x: '80%', y: '6%', size: 16, d: 10, delay: 7, o: 0.5 },
  { x: '72%', y: '24%', size: 14, d: 9, delay: 2, o: 0.5 },
  { x: '97%', y: '30%', size: 16, d: 12, delay: 9, o: 0.55 },
  { x: '86%', y: '66%', size: 12, d: 8, delay: 5, o: 0.45 },
  { x: '90%', y: '4%', size: 18, d: 14, delay: 3, o: 0.45 },
  { x: '76%', y: '44%', size: 12, d: 10, delay: 6, o: 0.35 },
];

/** Live digital clock: hours, minutes, ticking seconds, AM/PM, date, day and time zone. */
export function LiveClock({ look }: { look: HomeLook }) {
  const now = useNow(1000);
  const reduce = useReducedMotion();
  const c = clockParts(now, look.prefs.clock);
  return (
    <div
      className="sc-home-glass relative w-full rounded-3xl px-5 py-4 lg:w-[300px]"
      data-testid="home-clock"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-meta font-medium uppercase tracking-[0.14em] text-white/75">
          {now.toLocaleDateString(undefined, { weekday: 'long' })}
        </span>
        <div
          role="radiogroup"
          aria-label="Clock format"
          className="flex rounded-full bg-black/25 p-0.5 text-[11px] font-semibold"
        >
          {(['12h', '24h'] as const).map((f) => (
            <button
              key={f}
              role="radio"
              aria-checked={look.prefs.clock === f}
              onClick={() => look.setPrefs({ clock: f })}
              className={cn(
                'rounded-full px-2 py-0.5 transition-colors',
                look.prefs.clock === f ? 'bg-white text-black' : 'text-white/80 hover:text-white',
              )}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      <time
        dateTime={now.toISOString()}
        className="mt-1 flex items-baseline font-display font-bold tabular-nums leading-none"
        aria-label={now.toLocaleTimeString()}
      >
        <span className="text-[clamp(2.6rem,5vw,3.4rem)]">{c.hours}</span>
        <span className="mx-0.5 animate-pulse text-[clamp(2.2rem,4.4vw,3rem)] text-white/80 motion-reduce:animate-none">
          :
        </span>
        <span className="text-[clamp(2.6rem,5vw,3.4rem)]">{c.minutes}</span>
        <span className="relative ml-2 inline-block h-[1.9rem] w-[2.2rem] overflow-hidden text-[1.6rem] text-white/85">
          <AnimatePresence initial={false}>
            <motion.span
              key={c.seconds}
              initial={reduce ? false : { y: '100%', opacity: 0 }}
              animate={{ y: '0%', opacity: 1 }}
              exit={reduce ? undefined : { y: '-100%', opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0"
              data-testid="home-clock-seconds"
            >
              {c.seconds}
            </motion.span>
          </AnimatePresence>
        </span>
        {c.meridiem ? (
          <span className="ml-1 self-start rounded-md bg-white/20 px-1.5 py-0.5 text-meta font-semibold">
            {c.meridiem}
          </span>
        ) : null}
      </time>
      {/* Seconds progress around the minute */}
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/15">
        <div
          className="h-full rounded-full bg-white/80 transition-[width] duration-1000 ease-linear"
          style={{ width: `${((now.getSeconds() + 1) / 60) * 100}%` }}
        />
      </div>
      <p className="mt-2 text-label font-medium text-white/90">
        {now.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
      </p>
      <p className="truncate text-meta text-white/70">{timeZoneLabel(now)}</p>
    </div>
  );
}

/** Pick your mood (saved to your profile) and how the dashboard follows it. */
export function MoodPicker({
  open,
  onOpenChange,
  look,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  look: HomeLook;
}) {
  const { toast } = useToast();
  const [saving, setSaving] = React.useState<DashboardMoodId | null>(null);
  const current = look.profileMood.id;
  const pick = async (m: DashboardMood) => {
    setSaving(m.id);
    try {
      await look.profile.update({ mood: profileMoodFor(m.id) });
      toast({
        title: m.id === 'default' ? 'Mood cleared' : `${m.emoji} ${m.label}`,
        description:
          look.prefs.theme === 'mood'
            ? 'Your dashboard and profile now show this mood.'
            : 'Saved on your profile. Your dashboard keeps the look you chose.',
        tone: 'success',
      });
    } catch (e) {
      toast({
        title: 'Couldn’t save your mood',
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setSaving(null);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Your mood"
        description="Shown on your profile. Your Home dashboard changes colours, greeting and icons to match."
        className="w-[min(700px,calc(100vw-2rem))]"
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="home-mood-grid">
          {DASHBOARD_MOODS.map((m) => {
            const t = moodTheme(m.id);
            const on = current === m.id;
            return (
              <button
                key={m.id}
                onClick={() => void pick(m)}
                disabled={!!saving}
                aria-pressed={on}
                className={cn(
                  'sc-home-tile group relative flex items-center gap-3 overflow-hidden rounded-2xl border p-3 text-left text-white',
                  on
                    ? 'border-white ring-2 ring-offset-2 ring-offset-surface'
                    : 'border-transparent',
                )}
                style={{
                  backgroundImage: moodSceneGradient(m.id),
                  ['--tw-ring-color' as string]: t.accent,
                }}
              >
                <span className="sc-home-glass grid size-11 shrink-0 place-items-center rounded-xl text-2xl transition-transform group-hover:scale-110">
                  {m.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-label font-semibold">{m.label}</span>
                  <span className="block truncate text-meta text-white/80">{m.look}</span>
                </span>
                {on ? (
                  <Check className="absolute right-2 top-2 size-4" aria-label="Current mood" />
                ) : null}
                {saving === m.id ? (
                  <span className="absolute inset-0 animate-pulse bg-white/20" aria-hidden />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="mt-5 rounded-2xl border border-border bg-surface-raised p-4">
          <h3 className="flex items-center gap-2 text-label text-text">
            <SlidersHorizontal className="size-4 text-text-subtle" aria-hidden /> Dashboard look
          </h3>
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Dashboard look">
            <LookChip
              on={look.prefs.theme === 'mood'}
              onClick={() => look.setPrefs({ theme: 'mood' })}
              label="Follow my mood"
              swatch={moodSceneGradient(look.profileMood.id)}
            />
            {DASHBOARD_MOODS.map((m) => (
              <LookChip
                key={m.id}
                on={look.prefs.theme === m.id}
                onClick={() => look.setPrefs({ theme: m.id })}
                label={`${m.emoji} ${m.label}`}
                swatch={moodSceneGradient(m.id)}
              />
            ))}
          </div>
          <label className="mt-4 flex cursor-pointer items-center gap-3 text-label font-normal text-text">
            <input
              type="checkbox"
              className="size-4 accent-[var(--sc-color-accent)]"
              checked={look.prefs.autoNight}
              onChange={(e) => look.setPrefs({ autoNight: e.target.checked })}
            />
            <Moon className="size-4 text-text-subtle" aria-hidden />
            Switch to the night scene from 9 PM to 5 AM
          </label>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-meta text-text-subtle">
              Your look and clock format sync to all your devices. Your mood never changes unless
              you change it.
            </p>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => look.setPrefs(null)}
              data-testid="home-look-reset"
            >
              <RotateCcw /> Reset to default
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function LookChip({
  on,
  onClick,
  label,
  swatch,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  swatch: string;
}) {
  return (
    <button
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-meta transition-colors',
        on
          ? 'border-accent bg-accent-soft text-text'
          : 'border-border text-text-muted hover:border-border-strong hover:text-text',
      )}
    >
      <span className="size-3.5 rounded-full" style={{ backgroundImage: swatch }} aria-hidden />
      {label}
    </button>
  );
}

/** Glass button on the hero's action bar. */
export function HeroButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className="sc-home-glass inline-flex h-9 items-center gap-2 rounded-full px-4 text-label font-medium text-white transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [&_svg]:size-4"
    >
      {children}
    </button>
  );
}
