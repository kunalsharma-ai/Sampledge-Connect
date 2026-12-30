'use client';
import * as React from 'react';
import { Check, Copy, ExternalLink, Eye, LifeBuoy } from 'lucide-react';
import {
  offerSmall,
  worthText,
  type BenefitOrder,
  type BenefitReward,
  type BenefitSecret,
  type BenefitTaken,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import { benefitReason, useOnce, type BenefitsApi, type OrdersView } from '@/lib/benefits';
import { Confetti } from '../games/celebrate';
import {
  BrandMark,
  GiftFace,
  StateTag,
  Tag,
  day,
  ends,
  moment,
  num,
  orderLine,
  price,
  pts,
} from './parts';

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
  usable,
  redeem,
  api,
  before,
  onClose,
  onTaken,
  onChanged,
}: {
  reward: BenefitReward;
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
  const no = !redeem ? 'SampCoins can’t be used yet. Come back soon.' : (r.blocked?.text ?? null);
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
              <GiftFace r={r} className="rb-tilt mx-auto mb-2 max-w-[340px]" />
              {r.brand ? (
                <p className="flex items-center gap-2 text-label font-bold text-text">
                  <BrandMark brand={r.brand} /> {r.brand.name}
                </p>
              ) : null}
              {offerSmall(r) ? (
                <p className="text-label font-bold text-text">{offerSmall(r)}</p>
              ) : null}
              {r.description ? (
                <p className="whitespace-pre-line text-body text-text">{r.description}</p>
              ) : null}
            </>
          ) : (
            <div className="flex items-center gap-4">
              <GiftFace r={r} small className="w-32 shrink-0" />
              <p className="text-body text-text">
                {r.points
                  ? `We take ${pts(r.points)} for “${r.title}”. This can’t be undone.`
                  : `“${r.title}” goes to My Rewards. It costs nothing.`}
              </p>
            </div>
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
            {r.opensAt ? <Fact label="Opens">{day(r.opensAt)}</Fact> : null}
            {r.until ? <Fact label="Offer ends">{ends(r.until, 'On').text}</Fact> : null}
            {r.useFrom || r.useTo ? (
              <Fact label="Can be used">
                {[r.useFrom ? `from ${day(r.useFrom)}` : '', r.useTo ? `until ${day(r.useTo)}` : '']
                  .filter(Boolean)
                  .join(' ')}
              </Fact>
            ) : null}
            {r.perPerson ? (
              <Fact label="For one person">
                {num(r.mine)} of {num(r.perPerson)} taken
              </Fact>
            ) : null}
          </dl>
          {r.delivery === 'link' ? (
            <p className="flex items-start gap-2 rounded-xl bg-surface-raised p-3 text-meta text-text">
              <ExternalLink aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                <b>You leave SampConnect.</b> The offer opens on{' '}
                {r.brand ? `the site of ${r.brand.name}` : 'the partner’s own site'}, in a new tab.
                What you buy there is between you and them.
              </span>
            </p>
          ) : null}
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
                className="flex-1 rb-pink"
                disabled={!!no}
                data-testid="benefit-next"
                onClick={() => void before().then((ok) => ok && setStep('sure'))}
              >
                {r.points ? `Get it for ${pts(r.points)}` : 'Get it'}
              </Button>
            ) : (
              <Button
                className="flex-1 rb-pink"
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
  /** What I did is shown at once; the server keeps the first time of each. */
  const mark = (what: 'viewedAt' | 'copiedAt') =>
    setO((x) => ({
      ...x,
      events: { ...x.events, [what]: x.events[what] ?? new Date().toISOString() },
    }));
  const show = async () => {
    // Opened before the answer comes, or the browser takes it for an advert.
    const tab = isLink ? window.open('about:blank', '_blank') : null;
    setBusy(true);
    try {
      const s = await api.open(o.orderId);
      setSecret(s);
      mark('viewedAt');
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
      () => {
        toast({ title: 'Copied', tone: 'success' });
        mark('copiedAt');
        void api.copied(o.orderId).catch(() => undefined);
      },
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
        {fresh && o.state === 'ready' ? <Confetti /> : null}
        <div className="grid gap-4">
          <GiftFace
            r={o}
            className={cn(
              'mx-auto mb-2 max-w-[340px]',
              o.state === 'expired' || o.state === 'failed' ? 'grayscale' : 'rb-tilt',
            )}
          />
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <b className="block text-body text-text">{o.title}</b>
              <span className="block text-meta text-text-muted">{orderLine(o)}</span>
              {offerSmall(o) ? (
                <span className="block text-meta text-text-muted">{offerSmall(o)}</span>
              ) : null}
            </div>
            <StateTag o={o} />
          </div>
          {o.useFrom && Date.parse(o.useFrom) > Date.now() ? (
            <p className="rounded-xl bg-surface-raised p-3 text-label font-normal text-text">
              It can be used from {day(o.useFrom)}.
            </p>
          ) : null}
          {o.note ? (
            <p className="rounded-xl bg-surface-raised p-3 text-label font-normal text-text">
              {o.note}
            </p>
          ) : null}
          {o.state === 'waiting' ? (
            <p className="text-label font-normal text-text">
              Our team looks at it. You get a notification as soon as it is ready. If it can’t be
              delivered, your SampCoins come back.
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
              <Button
                className="rb-pink"
                loading={busy}
                onClick={() => void show()}
                data-testid="benefit-show"
              >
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
          {mine ? <Steps o={o} /> : null}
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
          <Help o={o} api={api} onSent={setO} />
          <div className="flex gap-2">
            {/* What the shop confirmed is no longer ours to change. */}
            {(o.state === 'ready' || o.state === 'used') && !o.events.confirmedAt ? (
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

/** Handed over, looked at, used at the shop: three things, each with its own time. */
function Steps({ o }: { o: BenefitOrder }) {
  const e = o.events;
  const used = e.confirmedAt ?? e.usedAt;
  const steps = [
    { name: 'Issued', at: e.issuedAt, text: e.issuedAt ? moment(e.issuedAt) : 'on its way' },
    {
      name: o.delivery === 'link' ? 'Opened' : 'Viewed',
      at: e.viewedAt,
      text: e.viewedAt ? moment(e.viewedAt) : 'not yet',
    },
    {
      name: 'Used',
      at: used,
      text: e.confirmedAt
        ? `confirmed, ${moment(e.confirmedAt)}`
        : e.usedAt
          ? `you said so, ${moment(e.usedAt)}`
          : 'not yet',
    },
  ];
  const last = steps.findLastIndex((s) => s.at);
  return (
    <ol className="relative grid grid-cols-3 text-center" data-testid="benefit-steps">
      <span
        aria-hidden
        className="absolute start-[16.6%] end-[16.6%] top-[15px] h-1 rounded-full bg-border"
      >
        <span
          className="block h-full rounded-full bg-[#0c9a5b] transition-[width] duration-700"
          style={{ width: `${Math.max(0, last) * 50}%` }}
        />
      </span>
      {steps.map((s, i) => (
        <li key={s.name} className="relative px-1">
          <span
            aria-hidden
            className={cn(
              'mx-auto mb-1.5 grid size-[34px] place-items-center rounded-full text-label font-black',
              s.at
                ? 'bg-[#08713f] text-white'
                : 'border-2 border-border bg-surface text-text-muted',
            )}
          >
            {s.at ? <Check className="size-4" /> : i + 1}
          </span>
          <b className="block text-label text-text">{s.name}</b>
          <span className="block text-meta text-text-muted">{s.text}</span>
        </li>
      ))}
    </ol>
  );
}

/** A question about this one reward, and what the team answered. */
function Help({
  o,
  api,
  onSent,
}: {
  o: BenefitOrder;
  api: BenefitsApi;
  onSent: (o: BenefitOrder) => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const id = React.useId();
  const send = async () => {
    setBusy(true);
    try {
      onSent(await api.help(o.orderId, text.trim()));
      setOpen(false);
      setText('');
      toast({ title: 'Sent to our team', tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2" data-testid="benefit-help">
      {o.help ? (
        <div className="grid gap-2 rounded-xl border border-border p-3 text-label">
          <p className="font-normal text-text">
            <b className="block text-meta text-text-muted">You asked, {moment(o.help.at)}</b>
            {o.help.text}
          </p>
          <p className="font-normal text-text">
            <b className="block text-meta text-text-muted">
              {o.help.answeredAt ? `Our team, ${moment(o.help.answeredAt)}` : 'Our team'}
            </b>
            {o.help.answer ?? 'We are looking at it.'}
          </p>
        </div>
      ) : null}
      {open ? (
        <div className="grid gap-2 rounded-xl border border-border p-3">
          <label htmlFor={id} className="text-label font-bold text-text">
            What is wrong with it?
          </label>
          <textarea
            id={id}
            rows={3}
            maxLength={600}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-lg border border-border bg-surface p-2.5 text-body text-text"
          />
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={busy}
              disabled={text.trim().length < 5}
              onClick={() => void send()}
            >
              Send to our team
            </Button>
          </div>
        </div>
      ) : !o.help || o.help.answer ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-9 items-center gap-1.5 justify-self-start text-label font-bold text-text underline underline-offset-4"
        >
          <LifeBuoy aria-hidden className="size-4" /> Get help with this
        </button>
      ) : null}
    </div>
  );
}

const VIEWS: Partial<Record<OrdersView, string>> = {
  ready: 'Available',
  gift_cards: 'My Gift Cards',
  vouchers: 'My Vouchers',
  waiting: 'Being checked',
  used: 'Redeemed',
  expired: 'Expired',
  all: 'History',
};
const EMPTY: Partial<Record<OrdersView, [string, string]>> = {
  ready: ['No rewards yet', 'What you get for your SampCoins, and what you win, is kept here.'],
  gift_cards: ['No gift cards yet', 'Gift cards you redeem or win are kept here.'],
  vouchers: ['No vouchers yet', 'Vouchers you redeem or win are kept here.'],
};
export function MyRewards({
  api,
  version,
  view,
  onView,
  waiting,
  onOpen,
  onShop,
}: {
  api: BenefitsApi;
  /** Raised when something of mine changed. */
  version: number;
  view: OrdersView;
  onView: (v: OrdersView) => void;
  /** How many are being checked: the tab is there only for them. */
  waiting: number;
  onOpen: (o: BenefitOrder) => void;
  onShop: () => void;
}) {
  const [list, setList] = React.useState<{ items: BenefitOrder[]; next: string | null } | null>(
    null,
  );
  const [error, setError] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    setError(null);
    setList(null);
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
        options={(Object.keys(VIEWS) as OrdersView[])
          .filter((id) => id !== 'waiting' || waiting > 0 || view === id)
          .map((id) => ({ id, label: VIEWS[id]! }))}
        onChange={onView}
      />
      {error ? (
        <StateView state="error" title="My Rewards didn’t load" description={error} />
      ) : !list ? (
        <div className="h-40 animate-pulse rounded-2xl bg-surface-raised" />
      ) : !list.items.length ? (
        <StateView
          state="empty"
          title={EMPTY[view]?.[0] ?? 'Nothing here'}
          description={EMPTY[view]?.[1]}
          action={EMPTY[view] ? <Button onClick={onShop}>See the rewards</Button> : undefined}
        />
      ) : (
        <OrderList items={list.items} onOpen={onOpen} />
      )}
      {list?.next ? (
        <Button variant="secondary" loading={more} onClick={() => void next()}>
          Show more
        </Button>
      ) : null}
    </section>
  );
}

/** Rewards that are mine, small. */
export function OrderList({
  items,
  onOpen,
}: {
  items: BenefitOrder[];
  onOpen: (o: BenefitOrder) => void;
}) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {items.map((o) => {
        const end = o.until && o.state === 'ready' ? ends(o.until) : null;
        const off = o.state === 'expired' || o.state === 'failed';
        return (
          <li key={o.orderId}>
            <button
              type="button"
              data-testid="my-reward"
              onClick={() => onOpen(o)}
              className="flex size-full items-center gap-3.5 rounded-[20px] border border-border bg-surface p-3 text-start shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <GiftFace
                r={o}
                small
                className={cn('w-[118px] shrink-0 rounded-xl', off && 'grayscale')}
              />
              <span className="grid min-w-0 flex-1 gap-1">
                <b className="line-clamp-2 text-label leading-snug text-text">{o.title}</b>
                <span className="text-meta text-text-muted">
                  {end && !end.soon ? end.text : day(o.at)}
                </span>
                <span className="flex flex-wrap gap-1.5">
                  <StateTag o={o} />
                  {end?.soon ? <Tag tone="red">{end.text}</Tag> : null}
                  {o.source === 'scratch' || o.source === 'wheel' ? (
                    <Tag tone="gold">Won</Tag>
                  ) : null}
                  {o.help && !o.help.answer ? <Tag tone="blue">Question sent</Tag> : null}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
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
    <div
      role="group"
      aria-label={label}
      className="rb-row -mx-3 flex gap-2 overflow-x-auto px-3 py-1 sm:mx-0 sm:flex-wrap sm:px-0"
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'min-h-10 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-label font-semibold transition',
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
