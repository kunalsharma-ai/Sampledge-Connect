'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, Crown, Gem, Rocket, Star } from 'lucide-react';
import { formatMoney, type BillingPlan } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { API_URL } from '@/lib/config';
import { SiteLink } from '@/components/site/page-film';
import { Photo } from '@/components/site/phone';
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

/** What every workspace has, whatever the plan. */
const INSIDE = [
  msg('Chat, voice and video calls, and meetings with guests'),
  msg('Your own name, logo and colours'),
  msg('Each company’s data kept apart from every other'),
  msg('Web, desktop and phone, always the same'),
];

const ICONS = [Rocket, Star, Crown, Gem];
const TONES = ['#1f45f0', '#7c3aed', '#0b6a90', '#a8248f'];

/**
 * Pricing cards from the published plans, with a Monthly/Yearly switch. The middle plan stands on
 * a dark ground (emphasis only, no "most popular" claim). No plan yet: how to get a quote.
 */
export function PricingSection() {
  const t = useT();
  const plans = usePublicPlans();
  const [yearly, setYearly] = React.useState(false);
  const hasYearly = plans?.some((p) => p.yearlyPerSeat !== null && p.monthlyPerSeat > 0);
  const featured = plans && plans.length >= 3 ? Math.floor(plans.length / 2) : -1;
  return (
    <section
      id="pricing"
      className="relative mx-auto max-w-[1600px] scroll-mt-24 px-5 py-[clamp(56px,7vw,120px)] sm:px-[clamp(20px,4vw,56px)]"
    >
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
        <div className="pr-ask">
          <Photo name="lounge" />
          <div>
            <h2 className="sc-h2">{t('Tell us about your team')}</h2>
            <p>
              {t(
                'Every company is a little different, so you get a price that fits yours. Start with a workspace and look around, or ask us for a quote.',
              )}
            </p>
            <ul>
              {INSIDE.map((x) => (
                <li key={x}>
                  <Check aria-hidden /> {t(x)}
                </li>
              ))}
            </ul>
            <div>
              <SiteLink
                href="/register"
                film={t('Create your workspace')}
                className="nx-btn nx-btn--main"
              >
                {t('Create workspace')} <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
              </SiteLink>
              <SiteLink href="/contact" film={t('Contact us')} className="nx-btn">
                {t('Ask for a quote')}
              </SiteLink>
            </div>
          </div>
        </div>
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
            const a = TONES[i % TONES.length]!;
            const hot = i === featured;
            return (
              <Reveal key={plan.planId} delay={i * 0.1} className="h-full">
                <motion.div
                  whileHover={{ y: -8 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                  className="h-full"
                  data-hot={hot || undefined}
                  data-testid={`plan-${plan.planId}`}
                >
                  <div className={cn('pr-card', hot && 'is-hot')}>
                    <span
                      className="flex size-14 items-center justify-center rounded-2xl text-white"
                      style={{ background: a }}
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
                          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                            <Check className="size-3.5" aria-hidden />
                          </span>
                          {f}
                        </li>
                      ))}
                    </ul>
                    <SiteLink
                      href="/register"
                      film={t('Create your workspace')}
                      className={cn('nx-btn mt-7', hot && 'nx-btn--main')}
                    >
                      {t('Start with {plan}', { plan: plan.name })}{' '}
                      <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
                    </SiteLink>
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
