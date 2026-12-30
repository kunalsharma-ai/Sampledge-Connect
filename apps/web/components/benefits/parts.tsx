'use client';
import * as React from 'react';
import './benefits.css';
import { ExternalLink } from 'lucide-react';
import {
  BENEFIT_OFFER_LABELS,
  BENEFIT_ORDER_LABELS,
  BENEFIT_TAG_LABELS,
  benefitArtSvg,
  offerBig,
  offerSmall,
  worthText,
  type BenefitArt,
  type BenefitBrand,
  type BenefitOrder,
  type BenefitReward,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { benefitPicture } from '@/lib/benefits';

/** Shared pieces of Rewards & Benefits (docs/rewards-benefits.md → Look). */
export const num = (n: number) => n.toLocaleString();
export const pts = (n: number) => `${num(n)} ${n === 1 ? 'point' : 'points'}`;
export const price = (n: number) => (n ? pts(n) : 'Free');
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const moment = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
/** "Ends in 5 days" while it matters, else the day. */
export function ends(iso: string, before = 'Until'): { text: string; soon: boolean } {
  const days = Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000);
  if (days <= 0) return { text: 'Ended', soon: false };
  if (days > 7) return { text: `${before} ${day(iso)}`, soon: false };
  return { text: days === 1 ? 'Ends today' : `Ends in ${days} days`, soon: true };
}

/** A name for the colours inside one drawing: two drawings on a page never share them. */
export const useArtId = () => `rb${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
/** One of our own drawings (contracts, benefit-art.ts): constant text, never somebody's input. */
export const Art = React.memo(function Art({
  art,
  className,
  style,
}: {
  art: BenefitArt;
  className?: string;
  style?: React.CSSProperties;
}) {
  const id = useArtId();
  return (
    <span
      aria-hidden
      className={cn('rb-art block', className)}
      style={style}
      dangerouslySetInnerHTML={{ __html: benefitArtSvg(art, id) }}
    />
  );
});

/** The colours of an offer, darker where white words stand: readable on any colour MADP chooses. */
export const paint = ([a, b]: [string, string], words: 'left' | 'all' = 'left') => ({
  background: `${
    words === 'left'
      ? 'linear-gradient(100deg, rgb(0 0 0 / 0.5), rgb(0 0 0 / 0.32) 45%, transparent 85%)'
      : 'linear-gradient(rgb(0 0 0 / 0.32), rgb(0 0 0 / 0.32))'
  }, linear-gradient(130deg, ${a}, ${b})`,
});

/** The logo only where the brand allowed it; else its name says it. */
export function BrandMark({ brand, size = 26 }: { brand: BenefitBrand; size?: number }) {
  const logo = benefitPicture(brand.logoId);
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center overflow-hidden bg-white font-black text-[#1c1233] ring-1 ring-black/10"
      style={{ width: size, height: size, borderRadius: size * 0.3, fontSize: size * 0.55 }}
    >
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className="size-full object-contain p-0.5" />
      ) : (
        [...brand.name][0]?.toUpperCase()
      )}
    </span>
  );
}

type Look = Pick<
  BenefitReward,
  'brand' | 'pictureId' | 'worth' | 'offer' | 'percent' | 'art' | 'colors'
>;
/** "₹500", "20%", else the kind of offer: something big to read on every card. */
export const bigOf = (r: Pick<Look, 'offer' | 'percent' | 'worth'>) =>
  offerBig(r, r.worth) || BENEFIT_OFFER_LABELS[r.offer];
const longBig = (v: string) => v.length > 8;

/** The card itself. `small` leaves only the picture and the amount. */
export function GiftFace({
  r,
  small,
  className,
}: {
  r: Look;
  small?: boolean;
  className?: string;
}) {
  const picture = benefitPicture(r.pictureId);
  const big = bigOf(r);
  return (
    <span
      aria-hidden
      className={cn(
        'rb-card rb-gloss relative block w-full overflow-hidden rounded-[18px] text-white',
        className,
      )}
      style={paint(r.colors)}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <>
          <Art
            art={r.art}
            className={cn(
              'absolute',
              small ? '-bottom-[8%] -end-[4%] w-[52%]' : '-bottom-[13%] -end-[6%] w-[58%]',
            )}
          />
          {!small && r.brand ? (
            <span className="absolute start-3.5 top-3 z-[2] flex max-w-[80%] items-center gap-2 text-label font-bold">
              <BrandMark brand={r.brand} />
              <span className="truncate">{r.brand.name}</span>
            </span>
          ) : null}
          <span
            className={cn(
              'absolute z-[2] font-display font-black leading-none',
              small ? 'bottom-2 start-2 max-w-[62%]' : 'bottom-3 start-3.5 max-w-[62%]',
              small
                ? longBig(big)
                  ? 'text-[13px]'
                  : 'text-[19px]'
                : longBig(big)
                  ? 'text-[1.35rem]'
                  : 'text-[2.1rem]',
            )}
          >
            {!small && offerBig(r, r.worth) ? (
              <span className="mb-1 block font-sans text-meta font-semibold">
                {BENEFIT_OFFER_LABELS[r.offer]}
              </span>
            ) : null}
            {big}
          </span>
        </>
      )}
    </span>
  );
}

/** What stands on every card: why it is special, and why not now. */
function Tags({ r }: { r: BenefitReward }) {
  const end = r.until ? ends(r.until) : null;
  return (
    <span className="flex flex-wrap gap-1 empty:hidden">
      {r.opensAt ? <Tag tone="blue">Opens {day(r.opensAt)}</Tag> : null}
      {r.out ? <Tag tone="grey">Out of stock</Tag> : null}
      {r.fresh && !r.opensAt && !r.out ? <Tag tone="green">New</Tag> : null}
      {r.featured ? <Tag tone="gold">★ Featured</Tag> : null}
      {r.tag !== 'none' ? <Tag tone="blue">{BENEFIT_TAG_LABELS[r.tag]}</Tag> : null}
      {r.left !== null && !r.out ? <Tag tone="red">Only {num(r.left)} left</Tag> : null}
      {end?.soon && !r.out ? <Tag tone="red">{end.text}</Tag> : null}
      {r.affiliate ? <Tag tone="grey">Affiliate</Tag> : null}
    </span>
  );
}
interface CardProps {
  r: BenefitReward;
  usable: number;
  onOpen: () => void;
  delay?: number;
  /** In a row that is moved sideways on a phone. */
  row?: boolean;
}
const FRAME =
  'group size-full text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';
/** Not a button of its own: the whole card is one. */
const Press = ({ r, usable, word }: { r: BenefitReward; usable: number; word: string }) => {
  const mine = r.blocked?.why === 'limit' && r.mine > 0;
  const now = !r.blocked && usable >= r.points;
  return (
    <span
      className={cn(
        'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-label font-bold',
        now ? 'rb-pink' : 'bg-surface-raised text-text ring-1 ring-inset ring-border',
      )}
    >
      {now ? word : mine ? 'You have it' : 'See details'}
      {now && r.delivery === 'link' ? <ExternalLink aria-hidden className="size-3.5" /> : null}
    </span>
  );
};
const Missing = ({ r, usable }: { r: BenefitReward; usable: number }) =>
  r.points > usable && !r.out && !r.opensAt ? (
    <span className="grid gap-1">
      <Bar done={usable} goal={r.points} label={`Points for ${r.title}`} />
      <span className="text-meta text-text-muted">Remaining: {pts(r.points - usable)}</span>
    </span>
  ) : null;
const Name = ({ r, small }: { r: BenefitReward; small?: string }) => (
  <span className="block min-w-0">
    <b className="line-clamp-2 text-body font-bold leading-snug text-text">{r.title}</b>
    {small ? <span className="line-clamp-2 text-meta text-text-muted">{small}</span> : null}
  </span>
);

function GiftCard({ r, usable, onOpen, delay = 0, row }: CardProps) {
  return (
    <li
      className={cn('sc-rise', row && 'w-[250px] shrink-0 snap-start sm:w-auto')}
      style={{ animationDelay: `${delay}ms` }}
    >
      <button
        type="button"
        data-testid="benefit-card"
        onClick={onOpen}
        className={cn(FRAME, 'flex flex-col gap-2.5 rounded-[18px]')}
      >
        <GiftFace
          r={r}
          className={cn(
            'transition-transform duration-300 group-hover:-translate-y-1',
            r.out && 'grayscale',
          )}
        />
        <span className="flex flex-1 flex-col gap-1.5 px-0.5">
          <Tags r={r} />
          <Name r={r} small={r.brand?.name} />
          <Missing r={r} usable={usable} />
          <span className="mt-auto flex items-center justify-between gap-2 pt-1">
            <b className="text-body font-black tabular-nums text-text">{price(r.points)}</b>
            <Press r={r} usable={usable} word="Redeem now" />
          </span>
        </span>
      </button>
    </li>
  );
}

function TicketCard({ r, usable, onOpen, delay = 0 }: CardProps) {
  const picture = benefitPicture(r.pictureId);
  const big = bigOf(r);
  const small = [offerSmall(r), r.until ? ends(r.until).text : ''].filter(Boolean).join('. ');
  return (
    <li className="rb-ticket-wrap sc-rise" style={{ animationDelay: `${delay}ms` }}>
      <button
        type="button"
        data-testid="benefit-card"
        onClick={onOpen}
        className={cn(FRAME, 'rb-ticket grid grid-cols-[112px_1fr] rounded-[20px] bg-surface')}
      >
        <span
          aria-hidden
          className={cn(
            'relative grid content-center justify-items-center gap-1 overflow-hidden rounded-s-[20px] border-e-2 border-dashed border-white/80 px-1.5 py-3.5 text-center text-white',
            r.out && 'grayscale',
          )}
          style={paint(r.colors, 'all')}
        >
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <>
              <Art art={r.art} className="w-14" />
              <b
                className={cn(
                  'font-display font-black leading-none',
                  longBig(big) ? 'text-label' : 'text-[1.45rem]',
                )}
              >
                {big}
              </b>
              {r.offer === 'percent' || r.offer === 'fixed' ? (
                <span className="text-meta font-bold leading-none">OFF</span>
              ) : r.offer === 'cashback' ? (
                <span className="text-meta font-bold leading-none">CASHBACK</span>
              ) : null}
            </>
          )}
        </span>
        <span className="flex min-w-0 flex-col gap-1.5 p-3.5">
          <Tags r={r} />
          <Name r={r} small={[r.brand?.name, small].filter(Boolean).join('. ')} />
          <Missing r={r} usable={usable} />
          <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
            <b className="text-label font-black tabular-nums text-text">{price(r.points)}</b>
            <Press r={r} usable={usable} word="Redeem" />
          </span>
        </span>
      </button>
    </li>
  );
}

function DealCard({ r, usable, onOpen, delay = 0 }: CardProps) {
  const picture = benefitPicture(r.pictureId);
  const amount = offerBig(r, r.worth);
  return (
    <li className="sc-rise" style={{ animationDelay: `${delay}ms` }}>
      <button
        type="button"
        data-testid="benefit-card"
        onClick={onOpen}
        className={cn(
          FRAME,
          'flex flex-col overflow-hidden rounded-[22px] border border-border bg-surface shadow-md transition hover:-translate-y-1 hover:shadow-xl',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'rb-gloss relative block h-36 w-full shrink-0 overflow-hidden text-white',
            r.out && 'grayscale',
          )}
          style={paint(r.colors)}
        >
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={picture} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <>
              <Art art={r.art} className="absolute -bottom-3 end-1 w-[150px]" />
              <b className="absolute start-4 top-5 z-[2] line-clamp-3 w-[54%] font-display text-[1.5rem] font-black leading-[1.05]">
                {amount || r.title}
              </b>
            </>
          )}
        </span>
        <span className="flex flex-1 flex-col gap-1.5 p-4">
          <Tags r={r} />
          <Name r={r} small={r.brand?.name} />
          {r.delivery === 'link' ? (
            <span className="text-meta text-text-muted">Opens the partner’s own site</span>
          ) : null}
          <Missing r={r} usable={usable} />
          <span className="mt-auto flex items-center justify-between gap-2 pt-1">
            <b className="text-label font-black tabular-nums text-text">{price(r.points)}</b>
            <Press r={r} usable={usable} word={r.delivery === 'link' ? 'View offer' : 'Get it'} />
          </span>
        </span>
      </button>
    </li>
  );
}

export type Kind = 'gift' | 'voucher' | 'deal';
export const kindOf = (r: Pick<BenefitReward, 'offer'>): Kind =>
  r.offer === 'gift_card' ? 'gift' : r.offer === 'deal' ? 'deal' : 'voucher';
/** Rewards of one kind, in the look of that kind. */
export function RewardList({
  kind,
  items,
  usable,
  onReward,
  row,
}: {
  kind: Kind;
  items: BenefitReward[];
  usable: number;
  onReward: (r: BenefitReward) => void;
  row?: boolean;
}) {
  const Card = { gift: GiftCard, voucher: TicketCard, deal: DealCard }[kind];
  return (
    <ul
      className={cn(
        'gap-4',
        kind === 'gift' && row
          ? 'rb-row -mx-3 flex snap-x scroll-px-3 overflow-x-auto px-3 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3'
          : 'grid sm:grid-cols-2',
        kind !== 'voucher' && 'lg:grid-cols-3',
      )}
    >
      {items.map((r, i) => (
        <Card
          key={r.rewardId}
          r={r}
          usable={usable}
          row={row}
          delay={Math.min(i, 8) * 50}
          onOpen={() => onReward(r)}
        />
      ))}
    </ul>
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
/** The name and amount of something that is yours, for a list. */
export const orderLine = (o: BenefitOrder) =>
  [o.brand?.name, worthText(o.worth)].filter(Boolean).join(' · ');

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
