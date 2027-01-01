'use client';
import * as React from 'react';
import { printPage } from '@/lib/copy-protection';
import { Check, CreditCard, MessageCircle, Printer, Undo2 } from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  PAY_METHOD_LABELS,
  PAYMENT_STATE_LABELS,
  RETURN_STATE_LABELS,
  shopMoney,
  type OrderStatus,
  type PublicOrder,
} from '@sampledge/contracts';
import { Badge, Button, Field, StateView, Textarea, cn } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { ShopButton, ShopShell, pageError } from './shop-parts';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** /shop/order/<token>: one order, for its customer; prints as the invoice (docs/shop.md). */
export function OrderPage({ token }: { token: string }) {
  const path = `/v1/shop-orders/${encodeURIComponent(token)}`;
  const [o, setO] = React.useState<PublicOrder | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [checking, setChecking] = React.useState(false);
  const [reason, setReason] = React.useState<string | null>(null);
  const [sure, setSure] = React.useState(false);
  const act = React.useCallback(
    async (what: string, body?: unknown) => {
      setBusy(true);
      setError(null);
      try {
        setO(await apiRequest<PublicOrder>('POST', `${path}/${what}`, { body: body ?? {} }));
        return true;
      } catch (e) {
        setError(pageError(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [path],
  );
  const pay = React.useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const { url } = await apiRequest<{ url: string }>('POST', `${path}/pay`, { body: {} });
      window.location.assign(url);
    } catch (e) {
      setError(pageError(e));
      setBusy(false);
    }
  }, [path]);

  const load = React.useCallback(
    () =>
      apiRequest<PublicOrder>('GET', path).then(
        (r) => (setO(r), setError(null), r),
        (e) => {
          setError(e instanceof ApiFailure && e.status === 404 ? 'gone' : pageError(e));
          return null;
        },
      ),
    [path],
  );
  const started = React.useRef(false);
  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    const q = new URLSearchParams(window.location.search);
    // Going back or loading again must not start another payment.
    window.history.replaceState(null, '', window.location.pathname);
    void (async () => {
      const r = await load();
      if (!r) return;
      if (q.has('pay') && r.canPayOnline) return pay();
      if (!q.has('paid') || !r.canPayOnline) return;
      // Back from the payment page: the shop's payment service knows in a moment.
      setChecking(true);
      for (let i = 0; i < 5; i++) {
        const now = await apiRequest<PublicOrder>('POST', `${path}/check`, { body: {} }).catch(
          () => null,
        );
        if (now) setO(now);
        if (now && !now.due) break;
        await new Promise((ok) => setTimeout(ok, 2500 * (i + 1)));
      }
      setChecking(false);
    })();
  }, [load, pay, path]);
  // The page follows the order while somebody looks at it.
  React.useEffect(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && !busy && void load(), 30_000); // prettier-ignore
    return () => clearInterval(t);
  }, [load, busy]);

  if (!o)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-6">
        <StateView
          state={error ? 'error' : 'loading'}
          title={error === 'gone' ? 'This order was not found' : undefined}
          description={
            error === 'gone' ? 'Check that you have the whole link.' : (error ?? undefined)
          }
        />
      </div>
    );
  const m = (n: number) => shopMoney(n, o.currency);
  const steps: OrderStatus[] = [
    'new',
    'confirmed',
    'preparing',
    o.receive === 'delivery' ? 'on_the_way' : 'ready',
    'completed',
  ];
  const at = steps.indexOf(o.status);
  const tax = o.shop.taxName || 'Tax';
  return (
    <ShopShell
      name={o.shop.title || o.shop.name}
      logo={o.shop.logo}
      color={o.shop.color}
      href={o.shop.open ? `/shop/${o.shop.slug}` : undefined}
    >
      <div className="mx-auto max-w-3xl space-y-5" data-testid="order-page">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-h1 text-text print:hidden">Order {o.number}</h1>
          <h1 className="hidden text-h1 print:block">
            {o.invoiceNumber ? `Invoice ${o.invoiceNumber}` : `Order ${o.number}`}
          </h1>
          <Badge tone={o.payment === 'paid' ? 'success' : 'neutral'}>
            {PAYMENT_STATE_LABELS[o.payment]}
          </Badge>
          <span className="flex-1" />
          <Button
            size="sm"
            variant="secondary"
            className="print:hidden"
            onClick={() => printPage()}
          >
            <Printer /> {o.invoiceNumber ? 'Print the invoice' : 'Print'}
          </Button>
        </div>
        <p className="text-meta text-text-muted">
          Ordered {when(o.createdAt)}
          {o.invoiceNumber ? ` · Invoice ${o.invoiceNumber}, ${when(o.invoicedAt!)}` : ''}
        </p>

        {o.status === 'cancelled' ? (
          <p className="rounded-xl bg-danger/10 p-4 text-label text-text print:hidden">
            This order was cancelled.
            {o.paid > o.refunded
              ? ` You paid ${m(o.paid - o.refunded)}; ask the shop about getting it back.`
              : ''}
          </p>
        ) : (
          <ol className="flex print:hidden" aria-label="How far it is">
            {steps.map((s, i) => (
              <li
                key={s}
                aria-current={i === at ? 'step' : undefined}
                className="relative flex flex-1 flex-col items-center text-center"
              >
                {i ? (
                  <span
                    className={cn(
                      'absolute end-1/2 top-3.5 h-0.5 w-full',
                      i <= at ? 'bg-[var(--shop)]' : 'bg-border',
                    )}
                  />
                ) : null}
                <span
                  className={cn(
                    'relative z-10 grid size-7 place-items-center rounded-full border-2',
                    i <= at
                      ? 'border-[var(--shop)] bg-[var(--shop)] text-[var(--shop-on)]'
                      : 'border-border bg-bg',
                  )}
                >
                  {i <= at ? <Check className="size-4" /> : null}
                </span>
                <span
                  className={cn(
                    'mt-1.5 px-0.5 text-[11px] leading-tight sm:text-meta',
                    i === at ? 'font-semibold text-text' : 'text-text-muted',
                  )}
                >
                  {s === 'new' ? 'Placed' : ORDER_STATUS_LABELS[s]}
                </span>
              </li>
            ))}
          </ol>
        )}
        {o.tracking && o.status !== 'cancelled' ? (
          <p className="text-label text-text">
            Tracking:{' '}
            {/^https:\/\/\S+$/.test(o.tracking) ? (
              <a className="underline" href={o.tracking} target="_blank" rel="noreferrer nofollow">
                {o.tracking}
              </a>
            ) : (
              o.tracking
            )}
          </p>
        ) : null}

        {o.due > 0 ? (
          <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 print:hidden">
            <p className="text-label text-text">
              <span className="text-h3">{m(o.due)}</span> to pay · {PAY_METHOD_LABELS[o.pay]}
            </p>
            {o.shop.transferText ? (
              <p className="whitespace-pre-line rounded-lg bg-surface-sunken p-3 text-label text-text">
                {o.shop.transferText}
                <span className="mt-1 block text-meta text-text-muted">
                  Write “Order {o.number}” with it. The shop marks it paid when it arrives.
                </span>
              </p>
            ) : null}
            {checking ? (
              <p className="text-label text-text-muted" role="status">
                Asking whether your payment arrived…
              </p>
            ) : o.canPayOnline ? (
              <div className="flex flex-wrap gap-2">
                <ShopButton disabled={busy} onClick={() => void pay()}>
                  <CreditCard /> Pay now
                </ShopButton>
                <Button
                  variant="secondary"
                  className="h-11"
                  disabled={busy}
                  onClick={() => void act('check')}
                >
                  I paid already
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="rounded-2xl border border-border bg-surface p-4 print:border-0 print:p-0">
          <ul className="divide-y divide-border">
            {o.lines.map((l) => (
              <li
                key={`${l.productId}${l.variantId}`}
                className="flex gap-3 py-2.5 text-label text-text"
              >
                <span className="w-8 shrink-0 text-text-muted">{l.qty} ×</span>
                <span className="min-w-0 flex-1">
                  {l.name}
                  {l.variant ? `, ${l.variant}` : ''}
                </span>
                <span>{m(l.unit * l.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-2 space-y-1 border-t border-border pt-3 text-label text-text-muted">
            <Row k="Goods" v={m(o.subtotal)} />
            {o.discount ? (
              <Row k={`Discount${o.coupon ? ` (${o.coupon})` : ''}`} v={`−${m(o.discount)}`} />
            ) : null}
            {o.delivery ? <Row k="Delivery" v={m(o.delivery)} /> : null}
            {o.taxes.map((t) => (
              <Row
                key={t.rate}
                k={`${tax} ${t.rate}%${o.taxIncluded ? ' (included)' : ''}`}
                v={m(t.amount)}
              />
            ))}
            <div className="flex justify-between pt-1 text-h3 text-text">
              <dt>Total</dt>
              <dd>{m(o.total)}</dd>
            </div>
            {o.paid ? <Row k="Paid" v={m(o.paid)} /> : null}
            {o.refunded ? <Row k="Given back" v={m(o.refunded)} /> : null}
          </dl>
        </section>

        <div className="grid gap-4 text-meta text-text-muted sm:grid-cols-2 print:grid-cols-2">
          <section>
            <h2 className="text-label font-semibold text-text">
              {o.receive === 'delivery' ? 'Goes to' : 'For'}
            </h2>
            <p>{o.customer.name}</p>
            {o.customer.phone ? <p>{o.customer.phone}</p> : null}
            {o.customer.email ? <p>{o.customer.email}</p> : null}
            {o.customer.address ? (
              <p className="whitespace-pre-line">{o.customer.address}</p>
            ) : null}
          </section>
          <section>
            <h2 className="text-label font-semibold text-text">{o.shop.name}</h2>
            {o.shop.address ? <p className="whitespace-pre-line">{o.shop.address}</p> : null}
            {o.shop.phone ? <p>{o.shop.phone}</p> : null}
            {o.shop.email ? <p>{o.shop.email}</p> : null}
            {o.shop.taxNumber ? (
              <p>
                {tax} number: {o.shop.taxNumber}
              </p>
            ) : null}
            {o.shop.chatUrl ? (
              <a
                href={o.shop.chatUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 font-semibold text-text hover:underline print:hidden"
              >
                <MessageCircle className="size-4" /> Ask about this order
              </a>
            ) : null}
          </section>
        </div>

        {o.return ? (
          <p className="rounded-xl bg-surface-raised p-4 text-label text-text print:hidden">
            {RETURN_STATE_LABELS[o.return.state]}: {o.return.reason}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-label text-danger print:hidden">
            {error}
          </p>
        ) : null}

        <section className="print:hidden">
          <h2 className="mb-2 text-label font-semibold text-text">What happened</h2>
          <ol className="space-y-2">
            {[...o.history].reverse().map((h, i) => (
              <li key={i} className="flex gap-3 text-meta">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-[var(--shop)]" />
                <span className="whitespace-pre-line text-text">
                  {h.text}
                  <span className="block text-text-subtle">{when(h.at)}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <div className="flex flex-wrap gap-2 print:hidden">
          {o.canCancel ? (
            <Button
              variant="ghost"
              className="text-danger"
              disabled={busy}
              onClick={() => (sure ? void act('cancel').then(() => setSure(false)) : setSure(true))}
            >
              {sure ? 'Yes, cancel this order' : 'Cancel the order'}
            </Button>
          ) : null}
          {o.canReturn && reason === null ? (
            <Button variant="secondary" onClick={() => setReason('')}>
              <Undo2 /> Ask to return it
            </Button>
          ) : null}
        </div>
        {reason !== null && o.canReturn ? (
          <div className="space-y-3 rounded-2xl border border-border bg-surface p-4 print:hidden">
            <Field label="What is wrong?" htmlFor="ret-why" hint="The shop answers you.">
              <Textarea
                id="ret-why"
                rows={3}
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setReason(null)}>
                Not now
              </Button>
              <ShopButton
                disabled={busy || reason.trim().length < 3}
                onClick={() => void act('return', { reason }).then((ok) => ok && setReason(null))}
              >
                Ask for a return
              </ShopButton>
            </div>
          </div>
        ) : null}
      </div>
    </ShopShell>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between">
    <dt>{k}</dt>
    <dd>{v}</dd>
  </div>
);
