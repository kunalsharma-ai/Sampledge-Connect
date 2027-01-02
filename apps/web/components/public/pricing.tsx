'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Check, Crown, Gem, Rocket, Star, X } from 'lucide-react';
import type { PublicPlans } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { API_URL } from '@/lib/config';
import { SiteLink } from '@/components/site/page-film';
import { Photo } from '@/components/site/phone';
import { Reveal } from './motion-bits';

type Offer = PublicPlans & { trialDays?: Record<string, number> };
type Plan = PublicPlans['plans'][number];

/**
 * The plans as they are now (docs/master-console.md → Plans). Nothing about them is written in the
 * website: 'failed' means that they could not be read, and then no price is shown.
 */
export function usePublicPlans() {
  const [offer, setOffer] = React.useState<Offer | 'failed' | null>(null);
  React.useEffect(() => {
    let live = true;
    fetch(`${API_URL}/v1/public/plans`)
      .then((r): Promise<Offer> => (r.ok ? r.json() : Promise.reject(new Error('no plans'))))
      .catch(() => 'failed' as const)
      .then((o) => live && setOffer(o));
    return () => {
      live = false;
    };
  }, []);
  return offer;
}

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    ...(Number.isInteger(amount) ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  }).format(amount);

/** `only`: the plan has no price for the chosen period, so its other one is shown. */
function price(plan: Plan, yearly: boolean) {
  if (plan.priceText) return { text: plan.priceText };
  const of = (every: 'month' | 'year') => plan.prices.find((p) => p.every === every);
  const wanted = yearly ? 'year' : 'month';
  const p = of(wanted) ?? plan.prices[0];
  if (!p) return { text: msg('Contact us'), ours: true };
  if (p.amount === 0) return { text: msg('Free'), ours: true };
  return {
    text: money(p.amount, p.currency),
    unit: p.every === 'year' ? msg('per member / year') : msg('per member / month'),
    only:
      p.every === wanted
        ? undefined
        : p.every === 'year'
          ? msg('Yearly billing only')
          : msg('Monthly billing only'),
  };
}
const canBuy = (plan: Plan) => !plan.priceText && plan.prices.length > 0;

/** What every workspace has, whatever the plan. */
const INSIDE = [
  msg('Chat, voice and video calls, and meetings with guests'),
  msg('Your own name, logo and colours'),
  msg('Each company’s data kept apart from every other'),
  msg('Web, desktop and phone, always the same'),
];

const ICONS = [Rocket, Star, Crown, Gem];
const TONES = ['#0a6a49', '#b04a08', '#0b6a68', '#8a5a00'];

/**
 * Pricing cards from the published plans, with a Monthly/Yearly switch. A highlighted plan stands on
 * a dark ground (emphasis only, no "most popular" claim). No plan yet: how to get a quote.
 */
export function PricingSection() {
  const t = useT();
  const offer = usePublicPlans();
  const failed = offer === 'failed';
  const plans = offer === null ? null : failed ? [] : offer.plans;
  const trialDays = offer && !failed ? offer.trialDays : undefined;
  const [yearly, setYearly] = React.useState(false);
  const sells = (every: 'month' | 'year') =>
    !!plans?.some((p) => canBuy(p) && p.prices.some((x) => x.every === every && x.amount > 0));
  const hasBoth = sells('month') && sells('year');
  return (
    <section
      id="pricing"
      className="relative mx-auto max-w-[1600px] scroll-mt-24 px-5 py-[clamp(56px,7vw,120px)] sm:px-[clamp(20px,4vw,56px)]"
    >
      {hasBoth ? (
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
            {failed ? (
              <p role="status" data-testid="plans-failed">
                {t('We can’t show the plans right now. Ask us, and we’ll tell you what they cost.')}
              </p>
            ) : null}
            <p hidden={failed}>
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
            const seats = plan.limits[0];
            const days = trialDays?.[plan.key];
            const Icon = ICONS[i % ICONS.length]!;
            const a = TONES[i % TONES.length]!;
            const hot = plan.highlighted;
            return (
              <Reveal key={plan.key} delay={i * 0.1} className="h-full">
                <motion.div
                  whileHover={{ y: -8 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                  className="h-full"
                  data-hot={hot || undefined}
                  data-testid={`plan-${plan.key}`}
                >
                  <div className={cn('pr-card', hot && 'is-hot')}>
                    <span
                      className="flex size-14 items-center justify-center rounded-2xl text-white"
                      style={{ background: a }}
                    >
                      <Icon className="size-6" aria-hidden />
                    </span>
                    <p className="mt-5 font-display text-h2 text-text">{plan.name}</p>
                    {plan.text ? (
                      <p className="mt-1 text-label font-normal text-text-muted">{plan.text}</p>
                    ) : null}
                    <div className="mt-6 flex min-h-[52px] items-end gap-2">
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={p.text + (p.unit ?? '')}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -12 }}
                          transition={{ duration: 0.25 }}
                          className="font-display font-extrabold leading-none tracking-tight text-text text-[clamp(28px,3vw,42px)]"
                        >
                          {p.ours ? t(p.text) : p.text}
                        </motion.span>
                      </AnimatePresence>
                      {p.unit ? (
                        <span className="pb-1 text-meta text-text-muted">{t(p.unit)}</span>
                      ) : null}
                    </div>
                    {p.only && hasBoth ? (
                      <p className="mt-1 text-meta text-text-muted">{t(p.only)}</p>
                    ) : null}
                    <p className="mt-3 flex flex-wrap gap-1.5 text-meta">
                      <span className="rounded-full bg-accent-soft px-2.5 py-1 font-medium text-text">
                        {seats?.value == null
                          ? t('Unlimited members')
                          : t('Up to {count} members', { count: seats.value })}
                      </span>
                      {days ? (
                        <span className="rounded-full bg-warning/15 px-2.5 py-1 font-medium text-text">
                          {t('{count}-day free trial', { count: days })}
                        </span>
                      ) : null}
                    </p>
                    <ul className="mt-6 flex-1 space-y-2.5">
                      {plan.points.map((f) => (
                        <li key={f} className="flex gap-2.5 text-label font-normal text-text">
                          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                            <Check className="size-3.5" aria-hidden />
                          </span>
                          {f}
                        </li>
                      ))}
                    </ul>
                    <SiteLink
                      href={canBuy(plan) ? '/register' : '/contact'}
                      film={canBuy(plan) ? t('Create your workspace') : t('Contact us')}
                      className={cn('nx-btn mt-7', hot && 'nx-btn--main')}
                    >
                      {canBuy(plan)
                        ? t('Start with {plan}', { plan: plan.name })
                        : t('Ask about {plan}', { plan: plan.name })}{' '}
                      <ArrowRight className="size-5 rtl:rotate-180" aria-hidden />
                    </SiteLink>
                  </div>
                </motion.div>
              </Reveal>
            );
          })}
        </div>
      )}
      {plans?.[0]?.features.length ? <Compare plans={plans} /> : null}
    </section>
  );
}

/** Every feature with a tick or a cross for each plan, by group. Closed until somebody asks. */
function Compare({ plans }: { plans: Plan[] }) {
  const t = useT();
  const groups = new Map<string, { name: string; text: string; at: number }[]>();
  plans[0]!.features.forEach((f, at) => {
    const g = f.group ?? '';
    groups.set(g, [...(groups.get(g) ?? []), { name: f.name, text: f.text, at }]);
  });
  return (
    <details
      className="mt-10 rounded-3xl border border-border bg-surface/80"
      data-testid="plans-compare"
    >
      <summary className="cursor-pointer px-6 py-5 text-label font-semibold text-text">
        {t('Compare everything in the plans')}
      </summary>
      <div className="overflow-x-auto px-2 pb-4 sm:px-6">
        <table className="w-full min-w-[520px] border-collapse text-label font-normal text-text">
          <thead>
            <tr>
              <th scope="col" className="p-3 text-start">
                <span className="sr-only">{t('Feature')}</span>
              </th>
              {plans.map((p) => (
                <th key={p.key} scope="col" className="p-3 text-center font-semibold">
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          {[...groups].map(([group, rows]) => (
            <tbody key={group}>
              {group ? (
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={plans.length + 1}
                    className="px-3 pb-2 pt-6 text-start font-semibold"
                  >
                    {t(group)}
                  </th>
                </tr>
              ) : null}
              {rows.map((f) => (
                <tr key={f.at} className="border-t border-border">
                  <th scope="row" className="p-3 text-start font-normal" title={f.text}>
                    {t(f.name)}
                  </th>
                  {plans.map((p) => {
                    const on = !!p.features[f.at]?.included;
                    const Mark = on ? Check : X;
                    return (
                      <td key={p.key} className="p-3 text-center">
                        <Mark
                          className={cn('mx-auto size-5', on ? 'text-accent' : 'text-text-subtle')}
                          aria-label={on ? t('Included') : t('Not included')}
                          role="img"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </details>
  );
}
