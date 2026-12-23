'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Moon, Sparkles, Sun, Sunrise, Sunset } from 'lucide-react';
import { Avatar } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import {
  calendyDate,
  defaultCalendyPrefs,
  greetingFor,
  returningLine,
  specialDaysBetween,
  welcomeLine,
  type CalendyPrefs,
} from '@sampledge/contracts';
import { DEVICE_ZONE } from '@/lib/calendy';
import { desktopApp } from '@/lib/desktop';
import { daysAway, greetingDue, type GreetingKind } from '@/lib/remember-me';
import { useActiveSeason, useSeasonPrefs, useSeasonStore } from '@/lib/seasons';
import { AnimatedLogo, Confetti } from './brand';
import { SeasonScene } from './seasons/season-layer';
import { prefersReducedMotion } from './section/section-identity';
import { avatarUrl } from './workspace/helpers';
import { rich, useT } from '@sampledge/i18n/react';

const ICON = { morning: Sunrise, afternoon: Sun, evening: Sunset, night: Moon } as const;
const SKY = {
  morning: 'from-[#F59E0B] via-[#F97316] to-[#EC4899]',
  afternoon: 'from-[#3B82F6] via-[#06B6D4] to-[#14B8A6]',
  evening: 'from-[#7C3AED] via-[#EC4899] to-[#F97316]',
  night: 'from-[#1E3A8A] via-[#4C1D95] to-[#7C3AED]',
} as const;

/** Settings → Appearance: play the greeting now, as it will look. */
export function previewGreeting() {
  window.dispatchEvent(new Event('sampledge:greet'));
}

/** The festival or special day to greet with: on the day itself, or while its theme runs. */
function useOccasion(): { hello: string | null; note: string | null; emoji: string } | null {
  const active = useActiveSeason();
  const store = useSeasonStore();
  return React.useMemo(() => {
    if (active && active.daysAway !== null && !active.manual) {
      const { season, daysAway } = active;
      if (daysAway === 0) return { hello: season.greeting, note: season.line, emoji: season.emoji };
      if (daysAway > 0)
        return {
          hello: null,
          note: `${season.name} is ${daysAway === 1 ? 'tomorrow' : `in ${daysAway} days`}`,
          emoji: season.emoji,
        };
      return null;
    }
    const today = calendyDate(new Date(), DEVICE_ZONE);
    const day = specialDaysBetween(today, today, {
      ...defaultCalendyPrefs(DEVICE_ZONE),
      countries: store.rules.countries as CalendyPrefs['countries'],
    }).find((d) => d.major);
    return day ? { hello: null, note: `Today is ${day.name}`, emoji: day.emoji } : null;
  }, [active, store]);
}

/**
 * "Good evening, Kunal!" when SampConnect opens (docs/occasion-themes.md → Greeting): after
 * signing in or up, and each time the app or its window is opened again, never when moving
 * around in it. It floats over the app while the app finishes loading behind it (it never
 * holds the app back), leaves on its own after a moment, and at once on any click or key.
 */
export function WelcomeGreeting() {
  const t = useT();
  const auth = useAuth();
  const { greeting: prefs, season } = useSeasonPrefs();
  const { greeting: allowed } = useSeasonStore();
  const active = useActiveSeason();
  const occasion = useOccasion();
  const [kind, setKind] = React.useState<GreetingKind | null>(null);
  const [back, setBack] = React.useState<string | null>(null);
  const live = React.useRef({ show: prefs.show, allowed });
  live.current = { show: prefs.show, allowed };
  React.useEffect(() => {
    let gone = false;
    const greet = async (reopened: boolean) => {
      const k = await greetingDue(live.current.allowed ? live.current.show : 'off', { reopened });
      const away = daysAway();
      if (!k || gone) return;
      setBack(returningLine(away));
      setKind(k);
    };
    // After the saved settings are read (the theme provider does that in its own effect).
    const start = setTimeout(() => {
      if (!desktopApp() || document.visibilityState === 'visible') void greet(false);
    }, 0);
    const off = desktopApp()?.onShown?.(() => void greet(true));
    const show = () => setKind('open');
    window.addEventListener('sampledge:greet', show);
    return () => {
      gone = true;
      clearTimeout(start);
      off?.();
      window.removeEventListener('sampledge:greet', show);
    };
  }, []);
  React.useEffect(() => {
    if (!kind) return;
    const t = setTimeout(() => setKind(null), 3000);
    const off = () => setKind(null);
    window.addEventListener('keydown', off);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', off);
    };
  }, [kind]);

  const user = auth.session?.user;
  const g = user ? greetingFor(user.displayName, user.timeZone) : null;
  const Icon = g ? ICON[g.part] : Sparkles;
  const calm = prefs.motion === 'calm' || prefersReducedMotion();
  const festive = active && !active.manual && occasion ? active.season : null;
  return (
    <AnimatePresence>
      {kind && g && user ? (
        <motion.div
          key="greet"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.35 } }}
          onClick={() => setKind(null)}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-bg/40 p-6 backdrop-blur-sm"
          role="status"
          aria-live="polite"
          data-testid="welcome-greeting"
        >
          <motion.div
            initial={calm ? { opacity: 0 } : { y: 24, scale: 0.94, opacity: 0 }}
            animate={calm ? { opacity: 1 } : { y: 0, scale: 1, opacity: 1 }}
            exit={calm ? { opacity: 0 } : { y: -12, scale: 0.98, opacity: 0 }}
            transition={calm ? { duration: 0.3 } : { type: 'spring', stiffness: 260, damping: 24 }}
            className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-border bg-surface p-7 text-center shadow-2xl"
          >
            <div
              className={`absolute inset-x-0 top-0 h-28 bg-gradient-to-r ${SKY[g.part]} opacity-90`}
              style={
                festive
                  ? {
                      backgroundImage: `linear-gradient(100deg, ${festive.colors[0]}, ${festive.colors[1]} 60%, ${festive.colors[2]})`,
                    }
                  : undefined
              }
              aria-hidden
            />
            {festive ? (
              <SeasonScene season={festive} motion={calm ? 'off' : season.motion} contained />
            ) : null}
            <div
              className="absolute inset-x-0 top-0 h-28 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.45),transparent_55%)]"
              aria-hidden
            />
            <motion.span
              initial={{ rotate: -40, scale: 0 }}
              animate={{ rotate: 0, scale: 1 }}
              transition={{ delay: 0.15, type: 'spring' }}
              className="absolute end-6 top-5 text-white/90"
              aria-hidden
            >
              <Icon className="size-8" />
            </motion.span>
            <div className="absolute start-5 top-4" aria-hidden>
              <AnimatedLogo mode={calm ? 'intro' : 'celebrate'} className="size-12" />
            </div>
            {calm ? null : <Confetti />}
            <div className="relative mt-14 flex justify-center">
              <span
                className="rounded-full p-1 ring-4 ring-surface"
                style={{ background: 'conic-gradient(#12825C,#8FE0B6,#F5B83D,#0EA5A0,#12825C)' }}
              >
                <Avatar
                  name={user.displayName}
                  src={avatarUrl(user.avatarUrl) ?? undefined}
                  size="lg"
                />
              </span>
            </div>
            <motion.h2
              initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ delay: 0.25, duration: 0.5 }}
              className="mt-4 font-display text-h1 text-text"
            >
              {kind === 'signup'
                ? rich(t('Welcome to {product}, {name}!'), {
                    product: <span className="sc-gradient-text">SampConnect</span>,
                    name: g.first,
                  })
                : occasion?.hello
                  ? `${t(occasion.hello)}, ${g.first}!`
                  : t(g.template, { name: g.first })}
            </motion.h2>
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.35 }}
              className="mt-2 text-body text-text-muted"
            >
              {kind === 'signup'
                ? t('Your account is ready. Let’s get you connected.')
                : (back ?? t(occasion?.hello ? (occasion.note ?? '') : welcomeLine(g.part)))}
            </motion.p>
            {kind !== 'signup' && occasion?.note && !occasion.hello ? (
              <motion.p
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
                className="mx-auto mt-3 w-fit rounded-full border border-border bg-surface-raised px-3 py-1 text-label text-text"
              >
                <span aria-hidden>{occasion.emoji}</span> {occasion.note}
              </motion.p>
            ) : null}
            <div
              className="mx-auto mt-5 h-1 w-24 overflow-hidden rounded-full bg-border"
              aria-hidden
            >
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-[#0F6B4F] via-[#12825C] to-[#F5B83D]"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                style={{ originX: 0 }}
                transition={{ duration: 2.8, ease: 'linear' }}
              />
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
