'use client';
import * as React from 'react';
import { ChevronDown, Wallet } from 'lucide-react';
import {
  COIN_PERIODS,
  COIN_STATUS_LABELS,
  REWARD_CATEGORIES,
  REWARD_TXN_LABELS,
  coinPeriodFrom,
  rewardCategoryInfo,
  sc,
  txnSigned,
  walletOfRewards,
  type CoinPeriod,
  type CoinWallet as WalletView,
  type RewardCategory,
  type RewardTxn,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, cn } from '@sampledge/ui';
import { useStreaksApi } from '@/lib/streaks';
import { Bar, moment, num } from '../benefits/parts';
import { Pills } from '../benefits/orders';
import { Counting } from '../rankings/kit';
import { PointsNote } from '../rewards/policy';
import { SampCoin, SampCoin3D } from './coin';

/**
 * The one SampCoin wallet (docs/sampcoin.md → The wallet): Games, Brain Arena, Streaks and Rewards
 * & Benefits all open this. It works the same while Rewards & Benefits is closed.
 */
export function WalletBody({ wallet: w }: { wallet: WalletView }) {
  const boxes: [string, number, string?][] = [
    ['Earned in all', w.earned],
    ['Used', w.redeemed],
    ['Pending', w.pending],
    ['Expired', w.expired],
  ];
  const most = Math.max(1, ...w.sources.map((s) => s.n));
  return (
    <section aria-label="SampCoin wallet" className="grid gap-4" data-testid="coin-wallet">
      <div className="sc-wallet-hero flex flex-wrap items-center gap-x-6 gap-y-2 overflow-hidden rounded-[28px] p-5 text-white shadow-lg sm:p-6">
        <SampCoin3D spinOn={w.usable} className="w-32 shrink-0 sm:w-40" />
        <div className="grid min-w-0 flex-1 gap-2">
          <p className="text-label font-bold text-[#c5e6df]">SampCoins to use</p>
          <p
            className="flex flex-wrap items-baseline gap-x-2 font-display text-[2.6rem] font-black leading-none tabular-nums sm:text-[3.4rem]"
            data-testid="coin-balance"
          >
            <Counting n={w.usable} />
            <span className="text-h3">SC</span>
          </p>
          {w.locked ? (
            <p className="text-meta text-[#c5e6df]">
              And {sc(w.locked)} from before Rewards &amp; Benefits opened, for looks and freezes.
            </p>
          ) : null}
          <PointsNote onColour about="all" className="justify-self-start" />
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {boxes.map(([label, n]) => (
          <div key={label} className="rounded-2xl border border-border bg-surface p-3">
            <dt className="text-meta text-text-muted">{label}</dt>
            <dd className="font-display text-h3 font-black tabular-nums text-text">{num(n)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-meta text-text-muted">{w.expiry}</p>
      {w.sources.length ? (
        <div className="grid gap-2 rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-label font-black text-text">Where your SampCoins come from</h2>
          <ul className="grid gap-2">
            {w.sources.map((s) => (
              <li key={s.id} className="grid gap-1 text-label text-text">
                <span className="flex justify-between gap-3">
                  <span className="font-normal">{s.label}</span>
                  <b className="tabular-nums">{num(s.n)}</b>
                </span>
                <Bar done={s.n} goal={most} label={`${s.label}, beside the best one`} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <WalletHistory />
    </section>
  );
}

const WHICH = [
  { id: 'all', label: 'All' },
  { id: 'earned', label: 'Earned' },
  { id: 'redeemed', label: 'Used' },
  { id: 'pending', label: 'Pending' },
  { id: 'expired', label: 'Expired' },
] as const;
type Which = (typeof WHICH)[number]['id'];

const select =
  'min-h-10 min-w-0 max-w-full rounded-full border border-border bg-surface px-3 text-label text-text hover:border-accent';

/** Every movement, newest first: which way, what for and when. */
function WalletHistory() {
  const api = useStreaksApi();
  const [type, setType] = React.useState<Which>('all');
  const [category, setCategory] = React.useState<RewardCategory | ''>('');
  const [period, setPeriod] = React.useState<CoinPeriod>('all');
  const [list, setList] = React.useState<{ items: RewardTxn[]; next: string | null } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  const q = React.useMemo(
    () => ({
      type,
      category: category || undefined,
      from: coinPeriodFrom(period, new Date().toLocaleDateString('en-CA')),
    }),
    [type, category, period],
  );
  React.useEffect(() => {
    let live = true;
    setError(null);
    setList(null);
    api.transactions(q).then(
      (r) => live && setList(r),
      (e) => live && setError((e as Error).message),
    );
    return () => {
      live = false;
    };
  }, [api, q]);
  const next = async () => {
    if (!list?.next) return;
    setMore(true);
    try {
      const r = await api.transactions({ ...q, before: list.next });
      setList({ items: [...list.items, ...r.items], next: r.next });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMore(false);
    }
  };
  return (
    <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4">
      <h2 className="text-label font-black text-text">History</h2>
      <Pills label="Which SampCoins" value={type} options={[...WHICH]} onChange={setType} />
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="What for"
          value={category}
          onChange={(e) => setCategory(e.target.value as RewardCategory | '')}
          className={select}
        >
          <option value="">Everything</option>
          {REWARD_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <select
          aria-label="When"
          value={period}
          onChange={(e) => setPeriod(e.target.value as CoinPeriod)}
          className={select}
        >
          {COIN_PERIODS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <p role="alert" className="text-label text-danger">
          {error}
        </p>
      ) : !list ? (
        <div className="h-24 animate-pulse rounded-xl bg-surface-raised" />
      ) : !list.items.length ? (
        <p className="text-label font-normal text-text-muted">Nothing here yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {list.items.map((t) => (
            <Row key={t.id} t={t} />
          ))}
        </ul>
      )}
      {list?.next ? (
        <Button variant="secondary" size="sm" loading={more} onClick={() => void next()}>
          Show more
        </Button>
      ) : null}
    </div>
  );
}

function Row({ t }: { t: RewardTxn }) {
  const [open, setOpen] = React.useState(false);
  const over = t.type === 'over_cap';
  const signed = txnSigned(t).replace(/\d+/, num(t.amount));
  const out = signed.startsWith('−');
  const facts: [string, string][] = [
    ['Transaction ID', t.id],
    ['Type', REWARD_TXN_LABELS[t.type]],
    ['For', t.category === 'redeem' ? 'Used' : rewardCategoryInfo(t.category).title],
    ['Status', COIN_STATUS_LABELS[t.status]],
    ...(t.balance ? ([['Balance after', sc(t.balance.after)]] as [string, string][]) : []),
  ];
  return (
    <li data-testid="wallet-row">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 rounded-xl py-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <SampCoin
          finish={t.status !== 'completed' || over ? 'silver' : out ? 'rose' : 'gold'}
          className="text-[1.75rem]"
        />
        <span className="min-w-0 flex-1">
          <b className="block truncate text-label text-text">{t.title}</b>
          <span className="block text-meta text-text-muted">
            {moment(t.at)}
            {t.status !== 'completed' ? ` · ${COIN_STATUS_LABELS[t.status]}` : ''}
            {over ? ' · over the limit of the day, not added' : ''}
          </span>
        </span>
        <b className="whitespace-nowrap text-label tabular-nums text-text">{signed} SC</b>
        <ChevronDown
          aria-hidden
          className={cn('size-4 shrink-0 text-text-muted transition', open && 'rotate-180')}
        />
      </button>
      {open ? (
        <div className="mb-3 grid gap-2 rounded-xl bg-surface-raised p-3 text-meta text-text">
          <p>{t.detail}</p>
          {t.reason ? <p>{t.reason}</p> : null}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {facts.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="text-text-muted">{k}</dt>
                <dd className="min-w-0 break-all">{v}</dd>
              </React.Fragment>
            ))}
          </dl>
        </div>
      ) : null}
    </li>
  );
}

/** The wallet of somebody who can't or doesn't open it inside Rewards & Benefits. */
export function MyWallet() {
  const api = useStreaksApi();
  const [wallet, setWallet] = React.useState<WalletView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    setError(null);
    api.rewards().then(
      (r) => setWallet(walletOfRewards(r)),
      (e) => setError((e as Error).message),
    );
  }, [api]);
  React.useEffect(load, [load]);
  if (wallet) return <WalletBody wallet={wallet} />;
  return error ? (
    <StateView
      state="error"
      title="Your wallet didn’t load"
      description={error}
      action={<Button onClick={load}>Try again</Button>}
    />
  ) : (
    <div role="status" aria-label="Loading" className="grid gap-4">
      <div className="h-44 animate-pulse rounded-3xl bg-surface-raised" />
      <div className="h-32 animate-pulse rounded-3xl bg-surface-raised" />
    </div>
  );
}

/** Opens the wallet from a coloured header. */
export function WalletButton({ className }: { className?: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        data-testid="open-wallet"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex min-h-9 items-center gap-2 rounded-full bg-[#053b3c] py-1 pe-3.5 ps-1.5 text-label font-medium text-white ring-1 ring-white/40 hover:bg-[#0a5a55] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
          className,
        )}
      >
        <SampCoin turn className="text-[1.6rem]" /> My SampCoins
        <Wallet aria-hidden className="size-4 opacity-80" />
      </button>
      {open ? (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent title="SampCoin wallet" className="max-w-2xl">
            <MyWallet />
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
