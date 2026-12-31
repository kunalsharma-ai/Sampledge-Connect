'use client';
import * as React from 'react';
import Link from 'next/link';
import { Check, Copy, Gift, Mail, Share2, Sparkles } from 'lucide-react';
import {
  FindCardSchema,
  dayName,
  rewardText,
  shopMoney,
  type PointsCard,
  type PublicLoyalty,
} from '@sampledge/contracts';
import { Badge, Button, Field, Input, StateView, cn } from '@sampledge/ui';
import { RewardRow } from './reward-row';
import { ShopButton, ShopShell, pageError } from '@/components/shop/shop-parts';
import { usePersonRequest } from '@/components/webchat/chat-link-pages';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const card = 'rounded-2xl border border-border bg-surface p-5';

function Gone({ error, what }: { error: string | null; what: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg p-6">
      <StateView
        state={error ? 'error' : 'loading'}
        title={error === 'gone' ? `This ${what} was not found` : undefined}
        description={
          error === 'gone'
            ? 'Check that you have the whole link, or ask the business.'
            : (error ?? undefined)
        }
      />
    </div>
  );
}
const problem = (e: unknown) =>
  e instanceof ApiFailure && e.status === 404 ? 'gone' : pageError(e);

/** What there is to collect and to get, on both pages. */
function Rules({ p, now }: { p: PublicLoyalty; now?: string | null }) {
  const n = (x: number) => x.toLocaleString();
  const ways = [
    p.spendPerPoint ? `1 for every ${shopMoney(p.spendPerPoint, p.currency)} you spend` : null,
    p.perBooking ? `${n(p.perBooking)} for every visit you booked` : null,
    p.welcome ? `${n(p.welcome)} for joining` : null,
    p.referral ? `${n(p.referral)} when a friend you brought buys for the first time` : null,
    p.friend ? `${n(p.friend)} for the friend` : null,
  ].filter((x): x is string => !!x);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {ways.length ? (
        <section className={card}>
          <h2 className="text-h3 text-text">How you collect {p.pointsName}</h2>
          <ul className="mt-3 space-y-2">
            {ways.map((w) => (
              <li key={w} className="flex gap-2 text-label text-text">
                <Check className="mt-0.5 size-4 shrink-0 text-success" /> {w}
              </li>
            ))}
          </ul>
          {p.endAfterMonths ? (
            <p className="mt-3 text-meta text-text-subtle">
              They end after {p.endAfterMonths} months without a purchase.
            </p>
          ) : null}
        </section>
      ) : null}
      {p.levels.length ? (
        <section className={card}>
          <h2 className="text-h3 text-text">Levels</h2>
          <ul className="mt-3 space-y-3">
            {p.levels.map((l) => (
              <li key={l.id}>
                <p className="flex items-center gap-2 text-label font-semibold text-text">
                  {l.name}
                  {now === l.name ? <Badge tone="success">You are here</Badge> : null}
                </p>
                <p className="text-meta text-text-muted">
                  From {n(l.from)} {p.pointsName}
                  {l.times > 1 ? `, collects ${l.times} times as much` : ''}
                  {l.perks ? `. ${l.perks}` : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** /points/<slug>: what the programme is, and how to get a card (docs/loyalty.md). */
export function PointsPage({ slug }: { slug: string }) {
  const path = `/v1/points/${encodeURIComponent(slug)}`;
  const auth = useAuth();
  const asPerson = usePersonRequest();
  const [p, setP] = React.useState<PublicLoyalty | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [who, setWho] = React.useState({ name: '', email: '' });
  const [sent, setSent] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [bad, setBad] = React.useState<string | null>(null);
  React.useEffect(() => {
    apiRequest<PublicLoyalty>('GET', path).then(
      (x) => {
        setP(x);
        document.title = `${x.business.name}: ${x.pointsName}`;
      },
      (e) => setError(problem(e)),
    );
  }, [path]);
  if (!p) return <Gone error={error} what="page" />;
  const signedIn = auth.status === 'signed-in';
  const go = async (fn: () => Promise<void>) => {
    setBusy(true);
    setBad(null);
    try {
      await fn();
    } catch (e) {
      setBad(pageError(e));
    }
    setBusy(false);
  };
  return (
    <ShopShell kind="Loyalty" name={p.business.name} logo={p.business.logo} color={p.color}>
      <div className="mx-auto max-w-3xl space-y-5" data-testid="points-page">
        <section className="overflow-hidden rounded-3xl bg-[var(--shop)] p-6 text-[var(--shop-on)] sm:p-8">
          <Sparkles className="size-8" />
          <h1 className="mt-3 text-h1">Collect {p.pointsName} and choose a reward</h1>
          <p className="mt-1 text-body">A thank you from {p.business.name}.</p>
        </section>
        <section className={card}>
          <h2 className="text-h3 text-text">Get your card</h2>
          {sent ? (
            <p
              role="status"
              className="mt-2 flex gap-2 text-label text-text"
              data-testid="card-sent"
            >
              <Mail className="mt-0.5 size-4 shrink-0 text-success" />
              We are sending the link to your card to this address. It can take a few minutes; look
              in the spam folder too.
            </p>
          ) : (
            <>
              {signedIn ? (
                <div className="mt-3 space-y-2">
                  <ShopButton
                    disabled={busy}
                    onClick={() =>
                      void go(async () => {
                        const { link } = await asPerson<{ link: string | null }>(
                          `/v1/network/points/${encodeURIComponent(slug)}`,
                          {},
                        );
                        if (link) window.location.assign(new URL(link).pathname);
                        else setSent(true);
                      })
                    }
                  >
                    Open my card with SampConnect
                  </ShopButton>
                  <p className="text-meta text-text-subtle">
                    {p.business.name} gets your name and email address.
                  </p>
                </div>
              ) : null}
              <form
                className="mt-3 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  const ok = FindCardSchema.safeParse(who);
                  if (!ok.success) return setBad(ok.error.issues[0]!.message);
                  void go(async () => {
                    await apiRequest('POST', `${path}/find`, { body: ok.data });
                    setSent(true);
                  });
                }}
              >
                {signedIn ? <p className="text-label text-text-muted">Or by email:</p> : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Name" htmlFor="c-name">
                    <Input
                      id="c-name"
                      autoComplete="name"
                      value={who.name}
                      onChange={(e) => setWho({ ...who, name: e.target.value })}
                    />
                  </Field>
                  <Field label="Email" htmlFor="c-email">
                    <Input
                      id="c-email"
                      type="email"
                      autoComplete="email"
                      value={who.email}
                      onChange={(e) => setWho({ ...who, email: e.target.value })}
                    />
                  </Field>
                </div>
                <p className="text-meta text-text-subtle">
                  New here? You join with this. Already a member? You get your link again.
                </p>
                <ShopButton type="submit" disabled={busy}>
                  Send me my card
                </ShopButton>
              </form>
            </>
          )}
          {bad ? (
            <p role="alert" className="mt-3 text-label text-danger">
              {bad}
            </p>
          ) : null}
        </section>
        {p.rewards.length ? (
          <section className={card}>
            <h2 className="text-h3 text-text">Rewards</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {p.rewards.map((r) => (
                <li key={r.id} className="flex gap-3 rounded-xl border border-border p-3">
                  <Gift className="mt-0.5 size-5 shrink-0 text-text-subtle" />
                  <div>
                    <p className="text-label font-semibold text-text">{r.name}</p>
                    <p className="text-meta text-text-muted">
                      {rewardText(r, (n) => shopMoney(n, p.currency))}
                      {r.description ? `. ${r.description}` : ''}
                    </p>
                    <p className="text-meta text-text-subtle">
                      {r.points.toLocaleString()} {p.pointsName}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <Rules p={p} />
      </div>
    </ShopShell>
  );
}

/** /points/card/<token>: one member's card. The link is the key to it. */
export function CardPage({ token }: { token: string }) {
  const path = `/v1/points/card/${encodeURIComponent(token)}`;
  const [c, setC] = React.useState<PointsCard | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState('');
  const load = React.useCallback(
    () =>
      void apiRequest<PointsCard>('GET', path).then(
        (x) => (setC(x), setError(null)),
        (e) => setError(problem(e)),
      ),
    [path],
  );
  React.useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => clearInterval(t);
  }, [load]);
  if (!c) return <Gone error={error} what="card" />;
  const n = (x: number) => x.toLocaleString();
  const copy = (text: string) =>
    void navigator.clipboard.writeText(text).then(() => setCopied(text));
  const next = c.next && c.earned / (c.earned + c.next.missing);
  const open = c.claims.filter(
    (x) =>
      x.state === 'ready' ||
      (x.state === 'given' && x.code && !x.codeUsed && (!x.endsAt || new Date(x.endsAt) > new Date())), // prettier-ignore
  );
  return (
    <ShopShell
      kind="Loyalty"
      name={c.business.name}
      logo={c.business.logo}
      color={c.color}
      href={`/points/${c.slug}`}
    >
      <div className="mx-auto max-w-3xl space-y-5" data-testid="points-card">
        <section className="rounded-3xl bg-[var(--shop)] p-6 text-[var(--shop-on)] shadow-lg sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <p className="text-label">Hello {c.name}</p>
            {c.level ? (
              <span className="rounded-full border border-current px-3 py-1 text-meta font-semibold">
                {c.level}
              </span>
            ) : null}
          </div>
          <h1 className="mt-3 font-display text-display leading-none">
            {n(c.points)} <span className="text-h3">{c.pointsName}</span>
          </h1>
          {c.next ? (
            <div className="mt-4">
              <div className="h-2 overflow-hidden rounded-full bg-black/20" aria-hidden>
                <div
                  className="h-full rounded-full bg-[var(--shop-on)]"
                  style={{ width: `${Math.max(3, Math.round((next ?? 0) * 100))}%` }}
                />
              </div>
              <p className="mt-1.5 text-meta">
                {n(c.next.missing)} more for {c.next.name}
              </p>
            </div>
          ) : null}
          <div className="mt-5 flex items-end justify-between gap-3">
            <div>
              <p className="text-meta">Your code at the counter</p>
              <p className="font-mono text-h2 tracking-widest">{c.code}</p>
            </div>
            {c.endsAt && c.points ? (
              <p className="text-end text-meta">
                Used by {dayName(c.endsAt, { dateStyle: 'medium' })}
                <br />
                unless you buy again
              </p>
            ) : null}
          </div>
        </section>
        {open.length ? (
          <section className={card}>
            <h2 className="text-h3 text-text">Yours to use</h2>
            <ul className="mt-3 space-y-2">
              {open.map((x) => (
                <li
                  key={x.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-label font-semibold text-text">{x.name}</p>
                    <p className="text-meta text-text-subtle">
                      {x.code
                        ? `Enter this code with your order${x.endsAt ? `, until ${new Date(x.endsAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : ''}`
                        : 'Show this at the counter to get it'}
                    </p>
                  </div>
                  {x.code ? (
                    <Button size="sm" variant="secondary" onClick={() => copy(x.code!)}>
                      <span className="font-mono">{x.code}</span>
                      {copied === x.code ? <Check /> : <Copy />}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            {c.shopUrl && open.some((x) => x.code) ? (
              <Button asChild variant="secondary" className="mt-3">
                <Link href={new URL(c.shopUrl).pathname}>Go to the shop</Link>
              </Button>
            ) : null}
          </section>
        ) : null}
        {c.rewards.length ? (
          <section className={card}>
            <h2 className="text-h3 text-text">Choose a reward</h2>
            <ul className="mt-3 space-y-2">
              {c.rewards.map((r) => (
                <RewardRow
                  key={r.id}
                  title={r.name}
                  text={`${rewardText(r, (x) => shopMoney(x, c.currency))}${r.description ? `. ${r.description}` : ''}`}
                  points={r.points}
                  pointsName={c.pointsName}
                  disabled={r.points > c.points}
                  onTake={async (key) =>
                    setC(
                      await apiRequest<PointsCard>('POST', `${path}/rewards`, {
                        body: { rewardId: r.id, key },
                      }),
                    )
                  }
                />
              ))}
            </ul>
          </section>
        ) : null}
        {c.inviteUrl ? (
          <section className={card}>
            <h2 className="text-h3 text-text">Bring a friend</h2>
            <p className="mt-1 text-label text-text-muted">
              {[
                c.referral ? `You get ${n(c.referral)} ${c.pointsName}` : '',
                c.friend ? `your friend gets ${n(c.friend)}` : '',
              ]
                .filter(Boolean)
                .join(', ')
                .replace(/^y/, 'Y')}{' '}
              after their first purchase through your link.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => copy(c.inviteUrl!)}>
                {copied === c.inviteUrl ? <Check /> : <Copy />}
                {copied === c.inviteUrl ? 'Copied' : 'Copy my link'}
              </Button>
              {typeof navigator !== 'undefined' && 'share' in navigator ? (
                <Button
                  variant="secondary"
                  onClick={() =>
                    void navigator
                      .share({ title: c.business.name, url: c.inviteUrl! })
                      .catch(() => undefined)
                  }
                >
                  <Share2 /> Share
                </Button>
              ) : null}
            </div>
          </section>
        ) : null}
        <Rules p={c} now={c.level} />
        <section className={card}>
          <h2 className="text-h3 text-text">What you collected</h2>
          {c.entries.length ? (
            <ul className="mt-2 divide-y divide-border">
              {c.entries.map((e) => (
                <li key={e.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-label text-text">{e.text}</span>
                    <span className="block text-meta text-text-subtle">
                      {new Date(e.at).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'text-label font-semibold tabular-nums',
                      e.points > 0 ? 'text-success' : 'text-text-muted',
                    )}
                  >
                    {e.points > 0 ? '+' : ''}
                    {n(e.points)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-label text-text-muted">Nothing yet.</p>
          )}
        </section>
        <p className="text-center text-meta text-text-subtle">
          Anybody with this link can use the card. Please keep it to yourself.
        </p>
      </div>
    </ShopShell>
  );
}
