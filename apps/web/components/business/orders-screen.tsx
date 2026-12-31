'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Copy,
  Download,
  ExternalLink,
  Minus,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  ORDER_FILTERS,
  ORDER_FILTER_LABELS,
  ORDER_STATUS_LABELS,
  PAY_METHODS,
  PAY_METHOD_LABELS,
  RETURN_STATE_LABELS,
  TeamOrderSchema,
  shopMoney,
  type CrmContact,
  type Order,
  type OrderFilter,
  type OrderList,
  type OrderNumbers,
  type OrderStatus,
  type PayMethod,
  type ReceiveWay,
  type ShopHome,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { useBusinessApi, useBusinessChange } from '@/lib/business';
import { shopError, useShopApi, type ShopApi } from '@/lib/shop';
import { selectClass } from './chatbot-screen';
import { MoneyInput, PaymentBadge, ProductPicker, StatusBadge } from './shop-parts';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** What the button for a step says. */
const STEP: Record<OrderStatus, string> = {
  new: 'New',
  confirmed: 'Confirm',
  preparing: 'Start preparing',
  on_the_way: 'Send it',
  ready: 'Ready to pick up',
  completed: 'Complete',
  cancelled: 'Cancel the order',
};

/** Business → Orders (docs/shop.md). */
export function OrdersScreen({
  canManage,
  focusId,
  onFocusHandled,
  onOpenCatalogue,
  onOpenCrmContact,
}: {
  canManage: boolean;
  focusId?: string | null;
  onFocusHandled?: () => void;
  onOpenCatalogue?: () => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const api = useShopApi();
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<OrderFilter>('open');
  const [q, setQ] = React.useState('');
  const [text, setText] = React.useState('');
  const [list, setList] = React.useState<OrderList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const asked = React.useRef(0);
  React.useEffect(() => {
    if (!focusId) return;
    setOpen(focusId);
    onFocusHandled?.();
  }, [focusId, onFocusHandled]);
  React.useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const load = React.useCallback(() => {
    const n = ++asked.current;
    api.orders({ filter, q }).then(
      (r) => n === asked.current && (setList(r), setError(null)),
      (e) => n === asked.current && setError(shopError(e)),
    );
  }, [api, filter, q]);
  React.useEffect(load, [load]);
  useBusinessChange(['orders'], load);
  const more = async () => {
    const n = asked.current;
    const r = await api.orders({ filter, q, before: list!.next! }).catch((e) => {
      toast({ title: 'Not loaded', description: shopError(e), tone: 'danger' });
      return null;
    });
    if (r && n === asked.current) setList({ ...r, orders: [...list!.orders, ...r.orders] });
  };

  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Orders"
      data-testid="orders-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,#0f766e,#0284c7)] text-white shadow-sm">
          <PackageCheck className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">Orders</h1>
          <p className="text-meta text-text-subtle">
            From your shop and written down by your team. Customers hear about every step.
          </p>
        </div>
        <div className="flex-1" />
        {canManage ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void api
                .exportOrders()
                .catch((e: Error) =>
                  toast({ title: 'Not exported', description: e.message, tone: 'danger' }),
                )
            }
          >
            <Download /> Export
          </Button>
        ) : null}
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus /> New order
        </Button>
      </header>
      <div className="flex min-h-0 flex-1">
        <section
          aria-label="List of orders"
          className={cn(
            'min-w-0 flex-1 flex-col overflow-auto lg:flex lg:max-w-md lg:border-e lg:border-border',
            open ? 'hidden' : 'flex',
          )}
        >
          <div className="space-y-3 p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
              <Input
                aria-label="Search orders"
                placeholder="Number, name, phone or product"
                className="ps-9"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
              {ORDER_FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    'h-8 rounded-full border px-3 text-label',
                    filter === f
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border text-text-muted',
                  )}
                >
                  {ORDER_FILTER_LABELS[f]}
                  {list?.counts[f] ? ` ${list.counts[f]}` : ''}
                </button>
              ))}
            </div>
          </div>
          {!list ? (
            <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
          ) : !list.orders.length ? (
            <StateView
              state="empty"
              title={list.counts.all ? 'Nothing here' : 'No orders yet'}
              description={
                list.counts.all
                  ? 'No order fits this list.'
                  : 'Open your shop and share its link, or write down an order yourself.'
              }
              action={
                !list.counts.all && onOpenCatalogue ? (
                  <Button size="sm" onClick={onOpenCatalogue}>
                    Open the catalogue
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul className="border-t border-border">
              {list.orders.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    data-testid="order-row"
                    aria-current={open === o.id || undefined}
                    onClick={() => setOpen(o.id)}
                    className={cn(
                      'w-full border-b border-border px-4 py-3 text-start hover:bg-surface-raised',
                      open === o.id && 'bg-accent-soft',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-label font-semibold text-text">
                        {o.number} · {o.customerName}
                      </span>
                      <span className="text-label font-semibold text-text">
                        {shopMoney(o.total, o.currency)}
                      </span>
                    </span>
                    <span className="block truncate text-meta text-text-muted">{o.summary}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={o.status} />
                      <PaymentBadge state={o.payment} />
                      {o.return ? (
                        <Badge tone={o.return.state === 'asked' ? 'warning' : 'neutral'}>
                          {RETURN_STATE_LABELS[o.return.state]}
                        </Badge>
                      ) : null}
                      <span className="ms-auto text-meta text-text-subtle">
                        {when(o.createdAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
              {list.next ? (
                <li className="p-3 text-center">
                  <Button size="sm" variant="secondary" onClick={() => void more()}>
                    Show more
                  </Button>
                </li>
              ) : null}
            </ul>
          )}
        </section>
        <section
          aria-label="Order"
          className={cn('min-w-0 flex-[2] overflow-auto lg:block', open ? 'block' : 'hidden')}
        >
          {open ? (
            <Detail
              key={open}
              id={open}
              api={api}
              canManage={canManage}
              onBack={() => setOpen(null)}
              onOpenCrmContact={onOpenCrmContact}
            />
          ) : (
            <Numbers api={api} />
          )}
        </section>
      </div>
      {adding ? (
        <NewOrder
          api={api}
          onClose={() => setAdding(false)}
          onDone={(o) => {
            setAdding(false);
            setOpen(o.id);
            load();
          }}
        />
      ) : null}
    </main>
  );
}

function Numbers({ api }: { api: ShopApi }) {
  const [days, setDays] = React.useState(30);
  const [n, setN] = React.useState<OrderNumbers | null>(null);
  const load = React.useCallback(() => {
    api.numbers(days).then(setN, () => undefined);
  }, [api, days]);
  React.useEffect(load, [load]);
  useBusinessChange(['orders'], load);
  if (!n) return null;
  const m = (v: number) => shopMoney(v, n.currency);
  const max = Math.max(1, ...n.top.map((t) => t.value));
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-h3 text-text">How it goes</h2>
        <select
          aria-label="Period"
          className={cn(selectClass, 'w-auto')}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[7, 30, 90, 365].map((d) => (
            <option key={d} value={d}>
              Last {d} days
            </option>
          ))}
        </select>
      </div>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {(
          [
            ['Orders', String(n.orders), 'cancelled ones not counted'],
            ['Received', m(n.received), 'refunds taken off'],
            ['Still to collect', m(n.toCollect), 'every open amount'],
            ['Average order', m(n.average), ''],
            ['Cancelled', String(n.cancelled), ''],
          ] as const
        ).map(([label, value, hint]) => (
          <div key={label} className="rounded-xl border border-border bg-surface p-4">
            <dt className="text-meta text-text-subtle">{label}</dt>
            <dd className="mt-1 text-h3 text-text">{value}</dd>
            {hint ? <dd className="text-meta text-text-subtle">{hint}</dd> : null}
          </div>
        ))}
      </dl>
      {n.top.length ? (
        <div className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-3 text-label font-semibold text-text">Sold most</h3>
          <ul className="space-y-2.5">
            {n.top.map((t) => (
              <li key={t.name}>
                <span className="flex justify-between gap-3 text-label text-text">
                  <span className="truncate">{t.name}</span>
                  <span className="shrink-0 text-text-muted">
                    {t.qty} × · {m(t.value)}
                  </span>
                </span>
                <span className="mt-1 block h-1.5 rounded-full bg-surface-sunken">
                  <span
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${(t.value / max) * 100}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-meta text-text-subtle">Choose an order on the left to work on it.</p>
    </div>
  );
}

function Detail({
  id,
  api,
  canManage,
  onBack,
  onOpenCrmContact,
}: {
  id: string;
  api: ShopApi;
  canManage: boolean;
  onBack: () => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [o, setO] = React.useState<Order | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [step, setStep] = React.useState<OrderStatus | null>(null);
  const [money, setMoney] = React.useState<'payment' | 'refund' | null>(null);
  const [answer, setAnswer] = React.useState<'accepted' | 'refused' | 'received' | null>(null);
  const [note, setNote] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.order(id).then(
      (r) => (setO(r), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api, id]);
  React.useEffect(load, [load]);
  useBusinessChange(['orders'], load);
  if (!o) return <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />;
  const m = (n: number) => shopMoney(n, o.currency);
  const [main, ...others] = o.next.filter((s) => s !== 'cancelled');
  const saveNote = async () => {
    try {
      setO(await api.updateOrder(id, { teamNote: note ?? '' }));
      setNote(null);
    } catch (e) {
      toast({ title: 'Not saved', description: shopError(e), tone: 'danger' });
    }
  };
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6" data-testid="order-detail">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          aria-label="Back to the list"
          onClick={onBack}
          className="lg:hidden"
        >
          <ArrowLeft />
        </Button>
        <h2 className="text-h2 text-text">Order {o.number}</h2>
        <StatusBadge status={o.status} />
        <PaymentBadge state={o.payment} />
        <span className="flex-1" />
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            void navigator.clipboard
              .writeText(o.link)
              .then(() =>
                toast({ title: 'Link copied. Send it only to the customer.', tone: 'success' }),
              )
          }
        >
          <Copy /> Customer’s link
        </Button>
        <Button asChild size="sm" variant="secondary">
          <a href={o.link} target="_blank" rel="noreferrer">
            <ExternalLink /> {o.invoiceNumber ? `Invoice ${o.invoiceNumber}` : 'Open'}
          </a>
        </Button>
      </div>
      <p className="text-meta text-text-subtle">
        {when(o.createdAt)} · {o.source === 'shop' ? 'from the shop' : 'written down by your team'}
        {o.signedIn ? ' · signed in to SampConnect' : ''}
      </p>

      {o.return ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3">
          <Undo2 className="size-4 text-warning" />
          <p className="min-w-0 flex-1 text-label text-text">
            {RETURN_STATE_LABELS[o.return.state]}: {o.return.reason}
          </p>
          {o.return.state === 'asked' ? (
            <>
              <Button size="sm" onClick={() => setAnswer('accepted')}>
                Accept
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setAnswer('refused')}>
                Refuse
              </Button>
            </>
          ) : o.return.state === 'accepted' ? (
            <Button size="sm" onClick={() => setAnswer('received')}>
              It came back
            </Button>
          ) : null}
        </div>
      ) : null}

      {o.next.length ? (
        <div className="flex flex-wrap gap-2">
          {main ? <Button onClick={() => setStep(main)}>{STEP[main]}</Button> : null}
          {others.map((s) => (
            <Button key={s} variant="secondary" onClick={() => setStep(s)}>
              {STEP[s]}
            </Button>
          ))}
          <Button variant="ghost" className="text-danger" onClick={() => setStep('cancelled')}>
            {STEP.cancelled}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-2 text-label font-semibold text-text">Customer</h3>
          <p className="text-label text-text">{o.customer.name}</p>
          {o.customer.phone ? (
            <a className="block text-meta text-accent" href={`tel:${o.customer.phone}`}>
              {o.customer.phone}
            </a>
          ) : null}
          {o.customer.email ? (
            <a className="block text-meta text-accent" href={`mailto:${o.customer.email}`}>
              {o.customer.email}
            </a>
          ) : null}
          {o.customer.address ? (
            <p className="mt-2 whitespace-pre-line text-meta text-text-muted">
              {o.customer.address}
            </p>
          ) : null}
          <p className="mt-2 text-meta text-text-muted">
            {o.receive === 'delivery' ? 'Delivery' : 'Pick up'}
            {o.tracking ? ` · Tracking ${o.tracking}` : ''}
          </p>
          {o.note ? (
            <p className="mt-2 rounded-lg bg-surface-sunken p-2 text-meta text-text">“{o.note}”</p>
          ) : null}
          {o.contactId && onOpenCrmContact ? (
            <Button
              size="sm"
              variant="link"
              className="mt-2"
              onClick={() => onOpenCrmContact(o.contactId!)}
            >
              {o.contactName} in the CRM
            </Button>
          ) : null}
          {o.contactGuess ? (
            <p className="text-meta text-text-subtle">
              Matched by the email or phone they typed, so it may be somebody else.
            </p>
          ) : null}
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-2 text-label font-semibold text-text">Payment</h3>
          <p className="text-meta text-text-muted">{PAY_METHOD_LABELS[o.pay]}</p>
          <p className="mt-1 text-h3 text-text">
            {o.due ? `${m(o.due)} to collect` : m(o.paid - o.refunded)}
          </p>
          <ul className="mt-2 space-y-1 text-meta text-text-muted">
            {o.payments.map((p) => (
              <li key={p.id}>
                {p.kind === 'refund' ? '−' : '+'}
                {m(p.amount)} · {p.how}
                {p.reference ? ` · ${p.reference}` : ''} · {when(p.at)}
                {p.byName ? ` · ${p.byName}` : ''}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            {o.due ? (
              <Button size="sm" variant="secondary" onClick={() => setMoney('payment')}>
                Record a payment
              </Button>
            ) : null}
            {canManage && o.paid > o.refunded ? (
              <Button size="sm" variant="ghost" onClick={() => setMoney('refund')}>
                Record a refund
              </Button>
            ) : null}
          </div>
        </section>
      </div>

      <OrderLines o={o} />

      <section className="rounded-xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <h3 className="flex-1 text-label font-semibold text-text">Note for your team</h3>
          {note === null ? (
            <Button size="sm" variant="ghost" onClick={() => setNote(o.teamNote)}>
              {o.teamNote ? 'Change' : 'Add'}
            </Button>
          ) : null}
        </div>
        {note === null ? (
          <p className="whitespace-pre-line text-meta text-text-muted">
            {o.teamNote || 'Nothing yet. The customer never sees it.'}
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            <Textarea
              aria-label="Note for your team"
              rows={3}
              maxLength={2000}
              value={note}
              autoFocus
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setNote(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => void saveNote()}>
                Save
              </Button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h3 className="mb-3 text-label font-semibold text-text">History</h3>
        <ol className="space-y-2.5">
          {[...o.history].reverse().map((h, i) => (
            <li key={i} className="flex gap-3 text-meta">
              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" />
              <span className="min-w-0 flex-1 text-text">
                {h.text}
                <span className="block text-text-subtle">
                  {when(h.at)}
                  {h.byName ? ` · ${h.byName}` : ''}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {step ? (
        <StepDialog
          o={o}
          to={step}
          api={api}
          onClose={() => setStep(null)}
          onDone={(r) => (setO(r), setStep(null))}
        />
      ) : null}
      {money ? (
        <MoneyDialog
          o={o}
          kind={money}
          api={api}
          onClose={() => setMoney(null)}
          onDone={(r) => (setO(r), setMoney(null))}
        />
      ) : null}
      {answer ? (
        <ReturnDialog
          o={o}
          state={answer}
          api={api}
          onClose={() => setAnswer(null)}
          onDone={(r) => (setO(r), setAnswer(null))}
        />
      ) : null}
    </div>
  );
}

function OrderLines({ o }: { o: Order }) {
  const m = (n: number) => shopMoney(n, o.currency);
  const rows: [string, string][] = [
    ['Goods', m(o.subtotal)],
    ...(o.discount
      ? [
          [o.coupon ? `Discount (${o.coupon})` : 'Discount', `−${m(o.discount)}`] as [
            string,
            string,
          ],
        ]
      : []),
    ...(o.delivery ? [['Delivery', m(o.delivery)] as [string, string]] : []),
    ...o.taxes.map(
      (t) =>
        [`Tax ${t.rate}%${o.taxIncluded ? ', included' : ''}`, m(t.amount)] as [string, string],
    ),
  ];
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <h3 className="mb-2 text-label font-semibold text-text">What they ordered</h3>
      <ul className="divide-y divide-border">
        {o.lines.map((l) => (
          <li key={`${l.productId}${l.variantId}`} className="flex gap-3 py-2 text-label text-text">
            <span className="w-8 shrink-0 text-text-muted">{l.qty} ×</span>
            <span className="min-w-0 flex-1">
              {l.name}
              {l.variant ? `, ${l.variant}` : ''}
              {l.sku ? <span className="block text-meta text-text-subtle">{l.sku}</span> : null}
            </span>
            <span>{m(l.unit * l.qty)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-2 space-y-1 border-t border-border pt-2 text-meta text-text-muted">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        <div className="flex justify-between text-label font-semibold text-text">
          <dt>Total</dt>
          <dd>{m(o.total)}</dd>
        </div>
      </dl>
    </section>
  );
}

function Ask({
  title,
  description,
  button,
  danger,
  onClose,
  onGo,
  children,
}: {
  title: string;
  description: string;
  button: string;
  danger?: boolean;
  onClose: () => void;
  onGo: () => Promise<void>;
  children: React.ReactNode;
}) {
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(x) => !x && onClose()}>
      <DialogContent title={title} description={description}>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await onGo();
            } catch (err) {
              setError(shopError(err));
              setBusy(false);
            }
          }}
        >
          {children}
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Not now
            </Button>
            <Button type="submit" disabled={busy} variant={danger ? 'danger' : 'primary'}>
              {button}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const tellsThem = (o: Order) =>
  o.signedIn
    ? 'The customer reads it in their SampConnect chat with you.'
    : o.customer.email
      ? 'The customer is told by email. If that fails, the history says so.'
      : 'They left no email, so tell them yourself.';

type Answer = { o: Order; api: ShopApi; onClose: () => void; onDone: (o: Order) => void };
function StepDialog({ o, to, api, onClose, onDone }: Answer & { to: OrderStatus }) {
  const [message, setMessage] = React.useState('');
  const [tracking, setTracking] = React.useState(o.tracking);
  const cancel = to === 'cancelled';
  return (
    <Ask
      title={`${STEP[to]}: order ${o.number}`}
      description={`${cancel ? 'This can’t be undone. The stock goes back. ' : ''}${tellsThem(o)}`}
      button={STEP[to]}
      danger={cancel}
      onClose={onClose}
      onGo={async () =>
        onDone(
          await api.updateOrder(o.id, {
            status: to,
            message,
            ...(to === 'on_the_way' ? { tracking } : {}),
          }),
        )
      }
    >
      {cancel && o.paid > o.refunded ? (
        <p className="rounded-lg bg-warning/10 p-2 text-meta text-text">
          They paid {shopMoney(o.paid - o.refunded, o.currency)}. Give it back yourself, then record
          the refund.
        </p>
      ) : null}
      {to === 'on_the_way' ? (
        <Field label="Tracking" htmlFor="o-track" hint="Optional: a number or a link.">
          <Input
            id="o-track"
            value={tracking}
            maxLength={300}
            onChange={(e) => setTracking(e.target.value)}
          />
        </Field>
      ) : null}
      <Field label="Message to the customer" htmlFor="o-msg" hint="Optional.">
        <Textarea
          id="o-msg"
          rows={3}
          maxLength={600}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </Field>
    </Ask>
  );
}

function MoneyDialog({ o, kind, api, onClose, onDone }: Answer & { kind: 'payment' | 'refund' }) {
  const refund = kind === 'refund';
  const left = refund ? o.paid - o.refunded : o.due;
  const [key] = React.useState(() => crypto.randomUUID());
  const [amount, setAmount] = React.useState<number | null>(left);
  const [how, setHow] = React.useState('');
  const [reference, setReference] = React.useState('');
  return (
    <Ask
      title={refund ? 'Record a refund' : 'Record a payment'}
      description={
        refund
          ? 'SampConnect moves no money: give it back first, then write it down here.'
          : 'Write down what you received, for example cash or a transfer.'
      }
      button="Record"
      onClose={onClose}
      onGo={async () => {
        if (!amount) throw new Error('amount');
        onDone(await api.addPayment(o.id, { key, kind, amount, how, reference }));
      }}
    >
      <Field label={`Amount (${o.currency})`} htmlFor="m-amount">
        <MoneyInput
          id="m-amount"
          required
          value={amount}
          currency={o.currency}
          onChange={(v) => setAmount(v)}
        />
      </Field>
      <Field label="How" htmlFor="m-how">
        <Input
          id="m-how"
          required
          list="m-hows"
          value={how}
          maxLength={60}
          placeholder="UPI"
          onChange={(e) => setHow(e.target.value)}
        />
        <datalist id="m-hows">
          {['Cash', 'UPI', 'Card', 'Bank transfer', 'Razorpay', 'Stripe'].map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </Field>
      <Field label="Reference" htmlFor="m-ref" hint="Optional, for example the UTR.">
        <Input
          id="m-ref"
          value={reference}
          maxLength={120}
          onChange={(e) => setReference(e.target.value)}
        />
      </Field>
    </Ask>
  );
}

function ReturnDialog({
  o,
  state,
  api,
  onClose,
  onDone,
}: Answer & { state: 'accepted' | 'refused' | 'received' }) {
  const [message, setMessage] = React.useState('');
  const [restock, setRestock] = React.useState(true);
  const title = { accepted: 'Accept the return', refused: 'Refuse the return', received: 'It came back' }[state]; // prettier-ignore
  return (
    <Ask
      title={title}
      description={tellsThem(o)}
      button={title}
      onClose={onClose}
      onGo={async () =>
        onDone(
          await api.answerReturn(o.id, {
            state,
            message,
            restock: state === 'received' && restock,
          }),
        )
      }
    >
      {state === 'received' ? (
        <label className="flex items-center gap-2 text-label text-text">
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-accent)]"
            checked={restock}
            onChange={(e) => setRestock(e.target.checked)}
          />
          Put everything of this order back in stock
        </label>
      ) : null}
      <Field label="Message to the customer" htmlFor="r-msg" hint="Optional.">
        <Textarea
          id="r-msg"
          rows={3}
          maxLength={600}
          placeholder={
            state === 'accepted' ? 'Where to send it, and when they get their money' : ''
          }
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </Field>
    </Ask>
  );
}

// ─── written down by the team ─────────────────────────────────────────────

interface Line {
  productId: string;
  variantId: string | null;
  qty: number;
  name: string;
  unit: number;
  left: number | null;
}
function NewOrder({
  api,
  onClose,
  onDone,
}: {
  api: ShopApi;
  onClose: () => void;
  onDone: (o: Order) => void;
}) {
  const [key] = React.useState(() => crypto.randomUUID());
  const [home, setHome] = React.useState<ShopHome | null>(null);
  const [lines, setLines] = React.useState<Line[]>([]);
  const [picking, setPicking] = React.useState(false);
  const [variants, setVariants] = React.useState<{ id: string; name: string } | null>(null);
  const [c, setC] = React.useState({ name: '', email: '', phone: '', address: '' });
  const [contact, setContact] = React.useState<CrmContact | null>(null);
  const [receive, setReceive] = React.useState<ReceiveWay>('delivery');
  const [pay, setPay] = React.useState<PayMethod>('on_delivery');
  const [discount, setDiscount] = React.useState<number | null>(null);
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const cur = home?.settings.currency ?? 'INR';
  const add = (h: ShopHome, productId: string, variantId: string | null) => {
    const p = h.products.find((x) => x.id === productId)!;
    const v = p.variants.find((x) => x.id === variantId);
    setLines((l) =>
      l.some((x) => x.productId === productId && x.variantId === variantId)
        ? l.map((x) =>
            x.productId === productId && x.variantId === variantId ? { ...x, qty: x.qty + 1 } : x,
          )
        : [
            ...l,
            {
              productId,
              variantId,
              qty: 1,
              name: `${p.name}${v ? `, ${v.name}` : ''}`,
              unit: v?.price ?? p.price,
              left: v ? v.stock : p.stock,
            },
          ],
    );
  };
  const save = async () => {
    const ok = TeamOrderSchema.safeParse({
      key,
      lines: lines.map(({ productId, variantId, qty }) => ({ productId, variantId, qty })),
      receive,
      pay,
      customer: c,
      contactId: contact?.id ?? null,
      discount: discount ?? 0,
      note,
    });
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      onDone(await api.createOrder(ok.data));
    } catch (e) {
      setError(shopError(e));
      setBusy(false);
    }
  };
  const goods = lines.reduce((n, l) => n + l.unit * l.qty, 0);
  const chosen = variants ? home?.products.find((p) => p.id === variants.id) : null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="New order"
        description="For an order from a chat, a call or the counter."
        className="max-h-[92dvh] w-[min(672px,calc(100vw-2rem))]"
      >
        <div className="space-y-4" data-testid="new-order">
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={`${l.productId}${l.variantId}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-label text-text">
                  {l.name}
                  {l.left !== null && l.qty > l.left ? (
                    <span className="block text-meta text-danger">
                      {l.left ? `Only ${l.left} left` : 'Sold out'}
                    </span>
                  ) : null}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`One ${l.name} less`}
                  onClick={() =>
                    setLines(
                      l.qty === 1
                        ? lines.filter((_, k) => k !== i)
                        : lines.map((x, k) => (k === i ? { ...x, qty: x.qty - 1 } : x)),
                    )
                  }
                >
                  {l.qty === 1 ? <Trash2 /> : <Minus />}
                </Button>
                <span className="w-6 text-center text-label text-text">{l.qty}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`One ${l.name} more`}
                  onClick={() =>
                    setLines(lines.map((x, k) => (k === i ? { ...x, qty: x.qty + 1 } : x)))
                  }
                >
                  <Plus />
                </Button>
                <span className="w-24 text-end text-label text-text">
                  {shopMoney(l.unit * l.qty, cur)}
                </span>
              </div>
            ))}
            {chosen ? (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-surface-sunken p-2">
                <span className="text-meta text-text-muted">{chosen.name}:</span>
                {chosen.variants.map((v) => (
                  <Button
                    key={v.id}
                    size="sm"
                    variant="secondary"
                    disabled={v.stock === 0}
                    onClick={() => {
                      add(home!, chosen.id, v.id);
                      setVariants(null);
                    }}
                  >
                    {v.name}
                  </Button>
                ))}
              </div>
            ) : null}
            <Button size="sm" variant="secondary" onClick={() => setPicking(true)}>
              <Plus /> Add from the catalogue
            </Button>
          </div>
          <CustomerPicker
            onPick={(x) => {
              setContact(x);
              setC({ ...c, name: x.name, email: x.emails[0] ?? '', phone: x.phones[0] ?? '' });
            }}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer" htmlFor="n-name">
              <Input
                id="n-name"
                value={c.name}
                maxLength={120}
                onChange={(e) => {
                  setC({ ...c, name: e.target.value });
                  setContact(null);
                }}
              />
            </Field>
            <Field label="Phone" htmlFor="n-phone">
              <Input
                id="n-phone"
                value={c.phone}
                maxLength={32}
                onChange={(e) => setC({ ...c, phone: e.target.value })}
              />
            </Field>
            <Field label="Email" htmlFor="n-email" hint="Then they hear about every step.">
              <Input
                id="n-email"
                value={c.email}
                onChange={(e) => setC({ ...c, email: e.target.value })}
              />
            </Field>
            <Field label={`Taken off (${cur})`} htmlFor="n-off" hint="Optional.">
              <MoneyInput
                key={cur}
                id="n-off"
                value={discount}
                currency={cur}
                onChange={(v) => setDiscount(v)}
              />
            </Field>
            <Field label="They get it by" htmlFor="n-get">
              <select
                id="n-get"
                className={selectClass}
                value={receive}
                onChange={(e) => setReceive(e.target.value as ReceiveWay)}
              >
                <option value="delivery">Delivery</option>
                <option value="pickup">Pick up</option>
              </select>
            </Field>
            <Field label="They pay by" htmlFor="n-pay">
              <select
                id="n-pay"
                className={selectClass}
                value={pay}
                onChange={(e) => setPay(e.target.value as PayMethod)}
              >
                {PAY_METHODS.filter(
                  (x) => x !== 'online' || (home?.onlineAllowed && home.gateways.length),
                ).map((x) => (
                  <option key={x} value={x}>
                    {PAY_METHOD_LABELS[x]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {receive === 'delivery' ? (
            <Field label="Address" htmlFor="n-address">
              <Textarea
                id="n-address"
                rows={2}
                maxLength={500}
                value={c.address}
                onChange={(e) => setC({ ...c, address: e.target.value })}
              />
            </Field>
          ) : null}
          <Field label="Note" htmlFor="n-note" hint="The customer sees it on the order.">
            <Input
              id="n-note"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <span className="flex-1 text-label text-text">
              Goods {shopMoney(goods, cur)}
              <span className="block text-meta text-text-subtle">
                Delivery and tax follow your shop’s settings.
              </span>
            </span>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={busy || !lines.length || !c.name.trim()} onClick={() => void save()}>
              Create the order
            </Button>
          </div>
        </div>
        {picking ? (
          <ProductPicker
            title="Add from the catalogue"
            description="Hidden products and drafts can be ordered here too."
            onClose={() => setPicking(false)}
            onPick={(p, h) => {
              setHome(h);
              setPicking(false);
              if (p.variants.length) setVariants({ id: p.id, name: p.name });
              else add(h, p.id, null);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Somebody from the CRM, for people who have it. */
function CustomerPicker({ onPick }: { onPick: (c: CrmContact) => void }) {
  const api = useBusinessApi();
  const [q, setQ] = React.useState('');
  const [found, setFound] = React.useState<CrmContact[]>([]);
  const [off, setOff] = React.useState(false);
  React.useEffect(() => {
    api.me().then(
      (m) => setOff(!m.modules.includes('crm')),
      () => setOff(true),
    );
  }, [api]);
  React.useEffect(() => {
    if (off || q.trim().length < 2) return setFound([]);
    let on = true;
    const t = setTimeout(
      () =>
        void api.contacts({ q: q.trim(), limit: 6 }).then(
          (r) => on && setFound(r.items.slice(0, 6)),
          () => undefined,
        ),
      250,
    );
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [api, q, off]);
  if (off) return null;
  return (
    <Field label="From the CRM" htmlFor="n-crm" hint="Optional: fills in the customer.">
      <Input
        id="n-crm"
        value={q}
        placeholder="Name, email or phone"
        onChange={(e) => setQ(e.target.value)}
      />
      {found.length ? (
        <ul className="mt-1 rounded-lg border border-border bg-surface">
          {found.map((x) => (
            <li key={x.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-start text-label text-text hover:bg-surface-raised"
                onClick={() => {
                  onPick(x);
                  setQ('');
                }}
              >
                {x.name}
                <span className="ms-2 text-meta text-text-subtle">
                  {x.emails[0] ?? x.phones[0] ?? ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Field>
  );
}
