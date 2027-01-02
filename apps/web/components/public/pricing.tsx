'use client';
import { rich, useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, Crown, Gem, Rocket, Sparkles, Star } from 'lucide-react';
import { formatMoney, type BillingPlan } from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { API_URL } from '@/lib/config';
import { SectionHead } from './landing-sections';
import { Reveal } from './motion-bits';

/** Plans published by the SampConnect team (console → Plans), unauthenticated. */
export function usePublicPlans() {
  const [plans, setPlans] = React.useState<BillingPlan[] | null>(null);
  React.useEffect(() => {
    let live = true;
    fetch(`${API_URL}/v1/billing/plans`)
      .then((r) => (r.ok ? (r.json() as Promise<BillingPlan[]>) : []))
      .catch(() => [] as BillingPlan[])
      .then((p) => live && setPlans(p));
    return () => {
      live = false;
    };
  }, []);
  return plans;
}

function price(plan: BillingPlan, yearly: boolean) {
  if (plan.monthlyPerSeat === 0) return { amount: 'Free', unit: '' };
  if (yearly && plan.yearlyPerSeat !== null)
    return { amount: formatMoney(plan.yearlyPerSeat, plan.currency), unit: 'per member / year' };
  return { amount: formatMoney(plan.monthlyPerSeat, plan.currency), unit: 'per member / month' };
}

const ICONS = [Rocket, Star, Crown, Gem];
const TONES = [
  ['#0EA5E9', '#6366F1'],
  ['#12825C', '#34D399'],
  ['#F5B83D', '#EA580C'],
  ['#8B5CF6', '#EC4899'],
];

/**
 * Pricing cards from the published plans: animated Monthly/Yearly switch, glossy plan icons,
 * a glowing border on the middle plan (visual emphasis only, no "most popular" claim).
 */
export function PricingSection({ standalone }: { standalone?: boolean }) {
  const t = useT();
  const plans = usePublicPlans();
  const [yearly, setYearly] = React.useState(false);
  const hasYearly = plans?.some((p) => p.yearlyPerSeat !== null && p.monthlyPerSeat > 0);
  const featured = plans && plans.length >= 3 ? Math.floor(plans.length / 2) : -1;
  return (
    <section
      id="pricing"
      className="relative mx-auto max-w-[1600px] scroll-mt-24 px-5 py-24 sm:px-[clamp(20px,4vw,56px)]"
    >
      {standalone ? null : (
        <SectionHead
          kicker={t('Pricing')}
          title={rich(t('Pay per member. {guests}'), {
            guests: <span className="sc-l-gradient-text">{t('Guests are free.')}</span>,
          })}
          center
        />
      )}
      {hasYearly ? (
        <div className="mt-10 flex justify-center">
          <div
            role="group"
            aria-label={t('Billing period')}
            className="relative flex rounded-full border border-border bg-surface/80 p-1 shadow-sm backdrop-blur"
          >
            {(['Monthly', 'Yearly'] as const).map((l) => {
              const on = (l === 'Yearly') === yearly;
              return (
                <button
                  key={l}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setYearly(l === 'Yearly')}
                  className={cn(
                    'relative z-10 rounded-full px-5 py-2 text-label transition-colors',
                    on ? 'text-accent-fg' : 'text-text-muted hover:text-text',
                  )}
                >
                  {on ? (
                    <motion.span
                      layoutId="sc-billing-pill"
                      className="absolute inset-0 -z-10 rounded-full bg-accent shadow-md"
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    />
                  ) : null}
                  {t(l)}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {plans === null ? (
        <div
          className="mt-12 grid gap-5 md:grid-cols-3"
          aria-busy="true"
          aria-label={t('Loading plans…')}
        >
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-[420px] animate-pulse rounded-3xl border border-border bg-surface/60"
            />
          ))}
        </div>
      ) : plans.length === 0 ? (
        <Reveal className="mx-auto mt-12 max-w-xl">
          <div className="sc-l-border rounded-3xl p-[2px]">
            <div className="rounded-[22px] bg-surface p-8 text-center">
              <span
                className="sc-l-tile3d sc-l-float mx-auto flex size-16 items-center justify-center rounded-2xl"
                style={{ '--tile-a': '#F5B83D', '--tile-b': '#12825C' } as React.CSSProperties}
              >
                <Sparkles className="size-8" aria-hidden />
              </span>
              <p className="mt-5 font-display text-h2 text-text">{t('Pricing on request')}</p>
              <p className="mt-2 text-body text-text-muted">
                {t(
                  'Plans haven’t been published yet. Create a workspace to try it, or ask us for a quote.',
                )}
              </p>
              <Button asChild size="lg" className="sc-cta-glow mt-6">
                <Link href="/register">
                  {t('Create workspace')} <ArrowRight className="rtl:rotate-180" />
                </Link>
              </Button>
            </div>
          </div>
        </Reveal>
      ) : (
        <div
          className={cn(
            'mt-12 grid items-stretch gap-5 md:grid-cols-2',
            plans.length >= 3 && 'lg:grid-cols-3',
            plans.length >= 4 && 'xl:grid-cols-4',
          )}
        >
          {plans.map((plan, i) => {
            const p = price(plan, yearly);
            const Icon = ICONS[i % ICONS.length]!;
            const [a, b] = TONES[i % TONES.length]!;
            const hot = i === featured;
            return (
              <Reveal key={plan.planId} delay={i * 0.1} className="h-full">
                <motion.div
                  whileHover={{ y: -8 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                  className={cn('h-full rounded-3xl p-[2px]', hot ? 'sc-l-border' : 'bg-border')}
                  data-testid={`plan-${plan.planId}`}
                >
                  <div className="relative flex h-full flex-col overflow-hidden rounded-[22px] bg-surface p-7">
                    <div
                      aria-hidden
                      className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full opacity-25 blur-3xl"
                      style={{ background: a }}
                    />
                    <span
                      className="sc-l-tile3d flex size-12 items-center justify-center rounded-2xl"
                      style={{ '--tile-a': a, '--tile-b': b } as React.CSSProperties}
                    >
                      <Icon className="size-6" aria-hidden />
                    </span>
                    <p className="mt-5 font-display text-h2 text-text">{plan.name}</p>
                    {plan.description ? (
                      <p className="mt-1 text-label font-normal text-text-muted">
                        {plan.description}
                      </p>
                    ) : null}
                    <div className="mt-6 flex min-h-[52px] items-end gap-2">
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={p.amount + p.unit}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -12 }}
                          transition={{ duration: 0.25 }}
                          className="font-display text-[42px] font-extrabold leading-none tracking-tight text-text"
                        >
                          {p.amount === 'Free' ? t('Free') : p.amount}
                        </motion.span>
                      </AnimatePresence>
                      {p.unit ? (
                        <span className="pb-1 text-meta text-text-muted">{t(p.unit)}</span>
                      ) : null}
                    </div>
                    {yearly && plan.yearlyPerSeat === null && plan.monthlyPerSeat > 0 ? (
                      <p className="mt-1 text-meta text-text-muted">{t('Monthly billing only')}</p>
                    ) : null}
                    <p className="mt-3 flex flex-wrap gap-1.5 text-meta">
                      <span className="rounded-full bg-accent-soft px-2.5 py-1 font-medium text-text">
                        {plan.limits.seats === null
                          ? t('Unlimited members')
                          : t('Up to {count} members', { count: plan.limits.seats })}
                      </span>
                      {plan.trialDays > 0 ? (
                        <span className="rounded-full bg-warning/15 px-2.5 py-1 font-medium text-text">
                          {t('{count}-day free trial', { count: plan.trialDays })}
                        </span>
                      ) : null}
                    </p>
                    <ul className="mt-6 flex-1 space-y-2.5">
                      {plan.features.map((f) => (
                        <li key={f} className="flex gap-2.5 text-label font-normal text-text">
                          <span
                            className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full"
                            style={{ background: `${a}22`, color: a }}
                          >
                            <Check className="size-3.5" aria-hidden />
                          </span>
                          {f}
                        </li>
                      ))}
                    </ul>
                    <Button
                      asChild
                      size="lg"
                      className={cn('mt-7', hot && 'sc-cta-glow')}
                      variant={hot ? 'primary' : 'secondary'}
                    >
                      <Link href="/register">
                        {t('Start with {plan}', { plan: plan.name })}{' '}
                        <ArrowRight className="rtl:rotate-180" />
                      </Link>
                    </Button>
                  </div>
                </motion.div>
              </Reveal>
            );
          })}
        </div>
      )}
    </section>
  );
}
