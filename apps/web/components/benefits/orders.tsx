'use client';
import * as React from 'react';
import { Check, ChevronRight, Copy, ExternalLink, Eye } from 'lucide-react';
import {
  worthText,
  type BenefitOrder,
  type BenefitReward,
  type BenefitSecret,
  type BenefitTaken,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import { benefitReason, useOnce, type BenefitsApi, type OrdersView } from '@/lib/benefits';
import { BrandMark, StateTag, Tag, VoucherArt, day, num, price, pts } from './parts';

/** Taking a reward, and My Rewards (docs/rewards-benefits.md → My Rewards). */

export function Terms({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <details className="rounded-xl border border-border p-3">
      <summary className="cursor-pointer text-label font-bold text-text">{title}</summary>
      <p className="mt-2 whitespace-pre-line text-meta text-text-muted">{text}</p>
    </details>
  );
}
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-2 text-label last:border-0">
      <dt className="font-normal text-text-muted">{label}</dt>
      <dd className="text-end font-bold text-text">{children}</dd>
    </div>
  );
}

/** Look at a reward, see what it costs and what stays, and confirm. */
export function TakeDialog({
  reward: r,
  colors,
  usable,
  redeem,
  api,
  before,
  onClose,
  onTaken,
  onChanged,
}: {
  reward: BenefitReward;
  colors: [string, string];
  usable: number;
  redeem: boolean;
  api: BenefitsApi;
  /** The terms, asked once; false: they said no. */
  before: () => Promise<boolean>;
  onClose: () => void;
  onTaken: (t: BenefitTaken) => void;
  /** What we know is old: a price, the stock. */
  onChanged: () => void;
}) {
  const once = useOnce();
  const [step, setStep] = React.useState<'look' | 'sure'>('look');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const no = !redeem ? 'Points can’t be used yet. Come back soon.' : (r.blocked?.text ?? null);
  const take = async () => {
    setBusy(true);
    setError(null);
    try {
      const t = await api.take(r.rewardId, once.id(), r.points);
      once.settle();
      onTaken(t);
    } catch (e) {
      once.settle(e);
      setError((e as Error).message);
      if (benefitReason(e)) {
        setStep('look');
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title={step === 'sure' ? 'Are you sure?' : r.title}
        className="max-w-lg"
        data-testid="benefit-take"
      >
        <div className="grid gap-4">
          {step === 'look' ? (
            <>
              <VoucherArt r={r} colors={colors} className="h-36 rounded-2xl" />
              {r.brand ? <p className="text-label font-bold text-text">by {r.brand.name}</p> : null}
              {r.description ? (
                <p className="whitespace-pre-line text-body text-text">{r.description}</p>
              ) : null}
            </>
          ) : (
            <p className="text-body text-text">
              {r.points
                ? `We take ${pts(r.points)} for “${r.title}”. This can’t be undone.`
                : `“${r.title}” goes to My Rewards. It costs nothing.`}
            </p>
          )}
          <dl>
            <Fact label="Price">{price(r.points)}</Fact>
            {r.points ? (
              <>
                <Fact label="You have">{pts(usable)}</Fact>
                {usable >= r.points ? (
                  <Fact label="You keep">{pts(usable - r.points)}</Fact>
                ) : (
                  <Fact label="Remaining">{pts(r.points - usable)}</Fact>
                )}
              </>
            ) : null}
            {r.worth ? <Fact label="Worth">{worthText(r.worth)}</Fact> : null}
            {r.validDays ? <Fact label="Use it within">{r.validDays} days</Fact> : null}
            {r.until ? <Fact label="Offer ends">{day(r.until)}</Fact> : null}
            {r.perPerson ? (
              <Fact label="For one person">
                {num(r.mine)} of {num(r.perPerson)} taken
              </Fact>
            ) : null}
          </dl>
          {r.affiliate ? (
            <p className="rounded-xl bg-surface-raised p-3 text-meta text-text">
              <b>Affiliate link.</b> We may earn something when you buy there. The price for you is
              the same.
            </p>
          ) : null}
          {r.delivery === 'manual' ? (
            <p className="text-meta text-text-muted">
              Our team delivers this one. You are told as soon as it is ready.
            </p>
          ) : null}
          <Terms title="How to use it" text={r.how} />
          <Terms title="Terms" text={r.terms} />
          {error || (no && step === 'look') ? (
            <p role={error ? 'alert' : undefined} className="text-label text-text">
              {error ?? no}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              disabled={busy}
              onClick={() => (step === 'sure' ? setStep('look') : onClose())}
            >
              {step === 'sure' ? 'Back' : 'Close'}
            </Button>
            {step === 'look' ? (
              <Button
                className="flex-1"
                disabled={!!no}
                data-testid="benefit-next"
                onClick={() => void before().then((ok) => ok && setStep('sure'))}
              >
                {r.points ? `Get it for ${pts(r.points)}` : 'Get it'}
              </Button>
            ) : (
              <Button
                className="flex-1"
                loading={busy}
                data-testid="benefit-confirm"
                onClick={() => void take()}
              >
                Yes, get it
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** One reward that is yours: its code or link, how to use it, until when. */
export function OrderDialog({
  order: first,
  fresh,
  api,
  onClose,
  onChanged,
}: {
  order: BenefitOrder;
  /** Just taken. */
  fresh?: boolean;
  api: BenefitsApi;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [o, setO] = React.useState(first);
  const [secret, setSecret] = React.useState<BenefitSecret | null>(null);
  const [busy, setBusy] = React.useState(false);
  const isLink = o.delivery === 'link';
  const mine = o.state === 'ready' || o.state === 'used' || o.state === 'expired';
  const show = async () => {
    // Opened before the answer comes, or the browser takes it for an advert.
    const tab = isLink ? window.open('about:blank', '_blank') : null;
    setBusy(true);
    try {
      const s = await api.open(o.orderId);
      setSecret(s);
      if (tab && s.url) {
        tab.opener = null;
        tab.location.replace(s.url);
      } else tab?.close();
    } catch (e) {
      tab?.close();
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const copy = (text: string) =>
    void navigator.clipboard.writeText(text).then(
      () => toast({ title: 'Copied', tone: 'success' }),
      () => toast({ title: 'Mark the code and copy it yourself', tone: 'info' }),
    );
  const used = async () => {
    setBusy(true);
    try {
      setO(await api.used(o.orderId, o.state !== 'used'));
      onChanged();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(x) => !x && onClose()}>
      <DialogContent
        title={fresh && o.state === 'ready' ? 'It is yours! 🎉' : o.title}
        className="max-w-lg"
        data-testid="benefit-order"
      >
        <div className="grid gap-4">
          <div className="flex items-center gap-3">
            {o.brand ? <BrandMark brand={o.brand} size={48} /> : null}
            <div className="min-w-0 flex-1">
              <b className="block text-body text-text">{o.title}</b>
              <span className="text-meta text-text-muted">
                {[o.brand?.name, worthText(o.worth)].filter(Boolean).join(' · ')}
              </span>
            </div>
            <StateTag o={o} />
          </div>
          {o.note ? (
            <p className="rounded-xl bg-surface-raised p-3 text-label font-normal text-text">
              {o.note}
            </p>
          ) : null}
          {o.state === 'waiting' ? (
            <p className="text-label font-normal text-text">
              Our team looks at it. You get a notification as soon as it is ready. If it can’t be
              delivered, your points come back.
            </p>
          ) : null}
          {o.state === 'pending' ? (
            <p className="text-label font-normal text-text">On its way. This takes a moment.</p>
          ) : null}
          {o.state === 'failed' && o.points ? (
            <p className="text-label font-normal text-text">
              {pts(o.points)} are back in your wallet.
            </p>
          ) : null}
          {mine ? (
            secret && (secret.code || secret.url) ? (
              <div className="grid gap-2 rounded-2xl border-2 border-dashed border-accent bg-accent-soft p-4 text-center">
                {secret.code ? (
                  <>
                    <span className="text-meta font-bold text-text">Your code</span>
                    <code
                      data-testid="benefit-code"
                      className="select-all break-all font-mono text-h3 font-black text-text"
                    >
                      {secret.code}
                    </code>
                    {secret.pin ? (
                      <span className="text-label text-text">
                        PIN: <code className="select-all font-mono font-black">{secret.pin}</code>
                      </span>
                    ) : null}
                    <Button variant="secondary" size="sm" onClick={() => copy(secret.code!)}>
                      <Copy /> Copy the code
                    </Button>
                  </>
                ) : null}
                {secret.url ? (
                  <Button asChild variant={secret.code ? 'link' : 'primary'}>
                    <a href={secret.url} target="_blank" rel="noopener noreferrer nofollow">
                      <ExternalLink /> Open the page
                    </a>
                  </Button>
                ) : null}
              </div>
            ) : (
              <Button loading={busy} onClick={() => void show()} data-testid="benefit-show">
                {isLink ? (
                  <>
                    <ExternalLink /> Open the offer
                  </>
                ) : (
                  <>
                    <Eye /> Show my code
                  </>
                )}
              </Button>
            )
          ) : null}
          <dl>
            <Fact label="Taken on">{day(o.at)}</Fact>
            {o.until ? (
              <Fact label={o.state === 'expired' ? 'Ran out on' : 'Use it until'}>
                {day(o.until)}
              </Fact>
            ) : null}
            <Fact label="Paid with">
              {o.source === 'scratch'
                ? 'Scratch card'
                : o.source === 'wheel'
                  ? 'Wheel'
                  : price(o.points)}
            </Fact>
            <Fact label="Reference">
              <span className="select-all font-mono">{o.ref}</span>
            </Fact>
          </dl>
          <Terms title="How to use it" text={o.how} />
          <Terms title="Terms" text={o.terms} />
          <div className="flex gap-2">
            {o.state === 'ready' || o.state === 'used' ? (
              <Button
                variant="secondary"
                className="flex-1"
                disabled={busy}
                onClick={() => void used()}
              >
                <Check /> {o.state === 'used' ? 'Not used yet' : 'I used it'}
              </Button>
            ) : null}
            <Button className="flex-1" variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const VIEWS: Record<OrdersView, string> = {
  all: 'All',
  ready: 'Ready',
  waiting: 'Being checked',
  used: 'Used',
  expired: 'Expired',
  failed: 'Not delivered',
};
export function MyRewards({
  api,
  version,
  onOpen,
  onShop,
}: {
  api: BenefitsApi;
  /** Raised when something of mine changed. */
  version: number;
  onOpen: (o: BenefitOrder) => void;
  onShop: () => void;
}) {
  const [view, setView] = React.useState<OrdersView>('all');
  const [list, setList] = React.useState<{ items: BenefitOrder[]; next: string | null } | null>(
    null,
  );
  const [error, setError] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    setError(null);
    api.mine(view).then(
      (r) => live && setList(r),
      (e) => live && setError((e as Error).message),
    );
    return () => {
      live = false;
    };
  }, [api, view, version]);
  const next = async () => {
    if (!list?.next) return;
    setMore(true);
    try {
      const r = await api.mine(view, list.next);
      setList({ items: [...list.items, ...r.items], next: r.next });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMore(false);
    }
  };
  return (
    <section aria-label="My Rewards" className="grid gap-3" data-testid="my-rewards">
      <Pills
        label="Which rewards"
        value={view}
        options={(Object.keys(VIEWS) as OrdersView[]).map((id) => ({ id, label: VIEWS[id] }))}
        onChange={(v) => {
          setList(null);
          setView(v);
        }}
      />
      {error ? (
        <StateView state="error" title="My Rewards didn’t load" description={error} />
      ) : !list ? (
        <div className="h-40 animate-pulse rounded-2xl bg-surface-raised" />
      ) : !list.items.length ? (
        <StateView
          state="empty"
          title={view === 'all' ? 'No rewards yet' : 'Nothing here'}
          description={
            view === 'all'
              ? 'What you get for your points, and what you win, is kept here.'
              : undefined
          }
          action={view === 'all' ? <Button onClick={onShop}>See the rewards</Button> : undefined}
        />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {list.items.map((o) => (
            <li key={o.orderId}>
              <button
                type="button"
                data-testid="my-reward"
                onClick={() => onOpen(o)}
                className="flex w-full items-center gap-3 rounded-2xl border border-border bg-surface p-3 text-start transition hover:-translate-y-px hover:border-accent hover:shadow-md"
              >
                {o.brand ? (
                  <BrandMark brand={o.brand} />
                ) : (
                  <span aria-hidden className="text-3xl">
                    🎁
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-label text-text">{o.title}</b>
                  <span className="block truncate text-meta text-text-muted">
                    {day(o.at)}
                    {o.until && o.state === 'ready' ? ` · use until ${day(o.until)}` : ''}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    <StateTag o={o} />
                    {o.source === 'scratch' || o.source === 'wheel' ? (
                      <Tag tone="gold">Won</Tag>
                    ) : null}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 text-text-muted rtl:-scale-x-100"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      {list?.next ? (
        <Button variant="secondary" loading={more} onClick={() => void next()}>
          Show more
        </Button>
      ) : null}
    </section>
  );
}

export function Pills<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'min-h-9 rounded-full border px-3.5 text-label font-semibold transition',
            value === o.id
              ? 'border-accent bg-accent text-accent-fg'
              : 'border-border bg-surface text-text hover:border-accent',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
