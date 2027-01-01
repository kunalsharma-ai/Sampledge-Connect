'use client';
import { rich, useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { BadgePercent, ChevronDown, Coins, CreditCard, HandCoins, Plus, Users } from 'lucide-react';
import { cn } from '@sampledge/ui';
import { Closing } from '@/components/site/closing';
import '@/app/site.css';
import { SectionHead } from './landing-sections';
import { Reveal } from './motion-bits';
import { PricingSection } from './pricing';
import { PublicBackdrop } from './public-backdrop';
import { PublicFooter } from './public-footer';
import { PublicHeader } from './public-header';

const FAQ = [
  {
    q: 'Do guests pay?',
    a: 'No. You pay per member of your workspace. Guests you invite to chats and meetings are free.',
  },
  {
    q: 'Is there a free trial?',
    a: 'Plans with a trial show the number of days on the card. You can also create a workspace and try it first.',
  },
  {
    q: 'Where is our data kept?',
    a: 'On servers you control. Each organization’s data is kept in its own isolated space and is never shared with other organizations.',
  },
  {
    q: 'Can we use our own brand?',
    a: 'Yes. Your name, logo and colours across the app, the sign-in page and guest emails.',
  },
  {
    q: 'Which devices does it work on?',
    a: 'In the browser, as an installed desktop app, and in the phone app. Everything you do syncs across all of them.',
  },
  {
    q: 'Which languages are available?',
    a: '37 languages, including right-to-left languages. Each person picks their own.',
  },
];

const COINS = [
  { icon: Coins, a: '#F5B83D', b: '#B45309', cls: 'left-[6%] top-[18%] size-14', d: '0s' },
  { icon: CreditCard, a: '#0EA5E9', b: '#6366F1', cls: 'right-[8%] top-[10%] size-16', d: '-2s' },
  {
    icon: BadgePercent,
    a: '#EC4899',
    b: '#8B5CF6',
    cls: 'right-[14%] bottom-[8%] size-12',
    d: '-4s',
  },
  { icon: Users, a: '#12825C', b: '#34D399', cls: 'left-[12%] bottom-[4%] size-12', d: '-1s' },
  { icon: HandCoins, a: '#F97316', b: '#F43F5E', cls: 'left-[46%] top-[0%] size-10', d: '-3s' },
];

function Faq() {
  const t = useT();
  const reduce = useReducedMotion();
  const [open, setOpen] = React.useState<number | null>(0);
  return (
    <section className="relative mx-auto max-w-3xl px-5 py-16 sm:px-8">
      <SectionHead kicker={t('Questions')} title={t('Good to know')} center />
      <div className="mt-10 space-y-3">
        {FAQ.map((f, i) => {
          const on = open === i;
          return (
            <Reveal key={f.q} delay={i * 0.05}>
              <div
                className={cn(
                  'rounded-2xl border bg-surface/70 backdrop-blur transition-colors',
                  on ? 'border-accent/50' : 'border-border',
                )}
              >
                <h3>
                  <button
                    type="button"
                    aria-expanded={on}
                    onClick={() => setOpen(on ? null : i)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-body font-semibold text-text"
                  >
                    {t(f.q)}
                    <span
                      className={cn(
                        'flex size-7 shrink-0 items-center justify-center rounded-full transition-transform duration-300',
                        on ? 'rotate-45 bg-accent text-accent-fg' : 'bg-accent-soft text-accent',
                      )}
                    >
                      <Plus className="size-4" aria-hidden />
                    </span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {on ? (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: reduce ? 0 : 0.3 }}
                      className="overflow-hidden"
                    >
                      <p className="px-5 pb-5 text-label font-normal text-text-muted">{t(f.a)}</p>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

export function PricingPage() {
  const t = useT();
  const reduce = useReducedMotion();
  return (
    <div className="sc-site relative min-h-dvh overflow-x-clip bg-bg">
      <PublicBackdrop />
      <PublicHeader />
      <main className="relative">
        <section className="relative mx-auto max-w-5xl px-5 pb-4 pt-16 text-center sm:px-8">
          <div className="pointer-events-none absolute inset-0 hidden sm:block" aria-hidden>
            {COINS.map((c, i) => (
              <span key={i} className={cn('absolute', c.cls)}>
                <span
                  className="sc-l-tile3d sc-l-float flex size-full items-center justify-center rounded-2xl"
                  style={
                    { '--tile-a': c.a, '--tile-b': c.b, animationDelay: c.d } as React.CSSProperties
                  }
                >
                  <c.icon className="size-1/2" />
                </span>
              </span>
            ))}
          </div>
          <motion.p
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent-soft px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-text"
          >
            <Coins className="size-3.5 text-accent" aria-hidden /> {t('Pricing')}
          </motion.p>
          <motion.h1
            initial={reduce ? false : { opacity: 0, y: 20, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ delay: 0.08, duration: 0.8 }}
            className="mx-auto mt-6 max-w-3xl font-display text-[40px] font-extrabold leading-[1.05] tracking-tight text-text sm:text-[60px]"
          >
            {rich(t('Pay per member. {guests}'), {
              guests: <span className="sc-l-gradient-text">{t('Guests are free.')}</span>,
            })}
          </motion.h1>
          <motion.p
            initial={reduce ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16 }}
            className="mx-auto mt-5 max-w-xl text-[17px] text-text-muted"
          >
            {t('Pick a plan for your team. Chat, calls and meetings run on servers you control.')}
          </motion.p>
          <ChevronDown className="sc-l-float mx-auto mt-8 size-6 text-accent" aria-hidden />
        </section>
        <PricingSection standalone />
        <Faq />
        <Closing />
      </main>
      <PublicFooter />
    </div>
  );
}
