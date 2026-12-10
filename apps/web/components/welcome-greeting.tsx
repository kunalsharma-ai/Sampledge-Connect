'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Moon, Sparkles, Sun, Sunrise, Sunset } from 'lucide-react';
import { Avatar } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { greetingFor, welcomeLine } from '@sampledge/contracts';
import { takeGreeting, type GreetingKind } from '@/lib/remember-me';
import { AnimatedLogo, Confetti } from './brand';
import { avatarUrl } from './workspace/helpers';
import { rich, useT } from '@sampledge/i18n/react';

const ICON = { morning: Sunrise, afternoon: Sun, evening: Sunset, night: Moon } as const;
const SKY = {
  morning: 'from-[#F59E0B] via-[#F97316] to-[#EC4899]',
  afternoon: 'from-[#3B82F6] via-[#06B6D4] to-[#14B8A6]',
  evening: 'from-[#7C3AED] via-[#EC4899] to-[#F97316]',
  night: 'from-[#1E3A8A] via-[#4C1D95] to-[#7C3AED]',
} as const;

/**
 * "Good evening, Kunal!" right after signing in or signing up. It floats over the app while
 * the app finishes loading behind it (it never holds the app back), fades out on its own after
 * a moment, and goes away on any click or key.
 */
export function WelcomeGreeting() {
  const t = useT();
  const auth = useAuth();
  const [kind, setKind] = React.useState<GreetingKind | null>(null);
  React.useEffect(() => setKind(takeGreeting()), []);
  React.useEffect(() => {
    if (!kind) return;
    const t = setTimeout(() => setKind(null), 2600);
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
            initial={{ y: 24, scale: 0.94, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: -12, scale: 0.98, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-border bg-surface p-7 text-center shadow-2xl"
          >
            <div
              className={`absolute inset-x-0 top-0 h-28 bg-gradient-to-r ${SKY[g.part]} opacity-90`}
              aria-hidden
            />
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
              <AnimatedLogo mode="celebrate" className="size-12" />
            </div>
            <Confetti />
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
                : t(welcomeLine(g.part))}
            </motion.p>
            <div
              className="mx-auto mt-5 h-1 w-24 overflow-hidden rounded-full bg-border"
              aria-hidden
            >
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-[#0F6B4F] via-[#12825C] to-[#F5B83D]"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                style={{ originX: 0 }}
                transition={{ duration: 2.4, ease: 'linear' }}
              />
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
