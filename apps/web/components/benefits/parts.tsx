'use client';
import * as React from 'react';
import { ExternalLink, Flame, Ticket } from 'lucide-react';
import {
  BENEFIT_ORDER_LABELS,
  worthText,
  type BenefitBrand,
  type BenefitOrder,
  type BenefitReward,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { benefitPicture } from '@/lib/benefits';

/** Shared pieces of Rewards & Benefits (docs/rewards-benefits.md). */
export const num = (n: number) => n.toLocaleString();
export const pts = (n: number) => `${num(n)} ${n === 1 ? 'point' : 'points'}`;
export const price = (n: number) => (n ? pts(n) : 'Free');
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** The logo only where the brand allowed it; else its name says it. */
export function BrandMark({ brand, size = 40 }: { brand: BenefitBrand; size?: number }) {
  const logo = benefitPicture(brand.logoId);
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center overflow-hidden rounded-xl bg-white font-black text-white shadow-sm ring-1 ring-black/10"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.45,
        ...(logo ? {} : { background: brand.color }),
      }}
    >
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className="size-full object-contain p-1" />
      ) : (
        <span className="rounded-md bg-black/25 px-1.5">{[...brand.name][0]?.toUpperCase()}</span>
      )}
    </span>
  );
}

/** The voucher itself, drawn: its picture, or the brand's colour with the amount on it. */
export function VoucherArt({
  r,
  colors,
  className,
}: {
  r: Pick<BenefitReward, 'brand' | 'pictureId' | 'worth' | 'delivery'>;
  colors: [string, string];
  className?: string;
}) {
  const picture = benefitPicture(r.pictureId);
  return (
    <span
      aria-hidden
      className={cn('relative flex h-28 items-end overflow-hidden p-3', className)}
      style={{ background: `linear-gradient(125deg, ${colors[0]}, ${colors[1]})` }}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <>
          <span className="absolute -end-8 -top-10 size-32 rounded-full bg-white/15" />
          <span className="absolute -bottom-12 end-16 size-24 rounded-full bg-white/10" />
          {r.delivery === 'link' ? (
            <ExternalLink className="absolute end-4 top-4 size-8 text-white/70" />
          ) : (
            <Ticket className="absolute end-4 top-4 size-8 -rotate-12 text-white/70" />
          )}
        </>
      )}
      <span className="relative flex w-full items-end gap-2">
        {r.brand ? <BrandMark brand={r.brand} /> : null}
        {r.worth && !picture ? (
          <span className="ms-auto rounded-lg bg-black/35 px-2 py-0.5 font-display text-h3 font-black text-white">
            {worthText(r.worth)}
          </span>
        ) : null}
      </span>
    </span>
  );
}

export function RewardCard({
  r,
  usable,
  colors,
  onOpen,
  delay = 0,
}: {
  r: BenefitReward;
  usable: number;
  colors: [string, string];
  onOpen: () => void;
  delay?: number;
}) {
  const missing = Math.max(0, r.points - usable);
  return (
    <li className="sc-rise" style={{ animationDelay: `${delay}ms` }}>
      <button
        type="button"
        data-testid="benefit-card"
        onClick={onOpen}
        className="group flex size-full flex-col overflow-hidden rounded-2xl border border-border bg-surface text-start shadow-sm transition hover:-translate-y-1 hover:border-accent hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <VoucherArt r={r} colors={colors} className={r.out ? 'grayscale' : undefined} />
        <span className="flex flex-1 flex-col gap-1 p-3">
          <span className="flex flex-wrap gap-1.5 empty:hidden">
            {r.featured ? <Tag tone="gold">★ Featured</Tag> : null}
            {r.out ? <Tag tone="grey">Out of stock</Tag> : null}
            {r.left !== null && !r.out ? <Tag tone="red">Only {num(r.left)} left</Tag> : null}
            {r.affiliate ? <Tag tone="grey">Affiliate link</Tag> : null}
          </span>
          <b className="text-label font-bold leading-snug text-text">{r.title}</b>
          {r.brand ? <span className="text-meta text-text-muted">{r.brand.name}</span> : null}
          <span className="mt-auto flex items-center justify-between gap-2 pt-2">
            <span className="text-label font-black tabular-nums text-text">{price(r.points)}</span>
            {r.blocked?.why === 'streak' ? (
              <Flame aria-hidden className="size-4 text-text-muted" />
            ) : null}
          </span>
          {missing && !r.out ? (
            <>
              <Bar done={usable} goal={r.points} label={`Points for ${r.title}`} />
              <span className="text-meta text-text-muted">Remaining: {pts(missing)}</span>
            </>
          ) : null}
        </span>
      </button>
    </li>
  );
}

const TAG = {
  gold: 'bg-[#FEF3C7] text-[#78350F]',
  red: 'bg-[#FEE2E2] text-[#991B1B]',
  green: 'bg-[#DCFCE7] text-[#14532D]',
  blue: 'bg-[#DBEAFE] text-[#1E3A8A]',
  grey: 'bg-surface-raised text-text-muted border border-border',
} as const;
export const Tag = ({ tone, children }: { tone: keyof typeof TAG; children: React.ReactNode }) => (
  <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', TAG[tone])}>
    {children}
  </span>
);
const STATE_TONE = {
  pending: 'blue',
  waiting: 'gold',
  ready: 'green',
  used: 'grey',
  expired: 'grey',
  failed: 'red',
} as const;
export const StateTag = ({ o }: { o: Pick<BenefitOrder, 'state'> }) => (
  <Tag tone={STATE_TONE[o.state]}>{BENEFIT_ORDER_LABELS[o.state]}</Tag>
);

export function Bar({
  done,
  goal,
  label,
  onColour,
}: {
  done: number;
  goal: number;
  label: string;
  onColour?: boolean;
}) {
  const p = Math.min(100, Math.floor((done / Math.max(1, goal)) * 100));
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={p}
      className={cn(
        'block h-2 w-full overflow-hidden rounded-full',
        onColour ? 'bg-white/25' : 'bg-surface-raised ring-1 ring-inset ring-border',
      )}
    >
      <span
        className={cn(
          'block h-full rounded-full transition-[width] duration-700',
          onColour ? 'bg-[#FDE047]' : 'bg-accent',
        )}
        style={{ width: `${p}%` }}
      />
    </span>
  );
}
