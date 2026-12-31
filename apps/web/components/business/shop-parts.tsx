'use client';
import * as React from 'react';
import { Package, ShoppingBag } from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATE_LABELS,
  fromMinor,
  shopMoney,
  toMinor,
  type OrderRow,
  type OrderStatus,
  type PaymentState,
  type Product,
  type ShopHome,
} from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, Input, StateView, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useBusinessChange } from '@/lib/business';
import { shopError, useShopApi } from '@/lib/shop';

/** Small parts the Catalogue, Orders, CRM and Business Inbox share (docs/shop.md). */

const STATUS_TONE: Record<OrderStatus, 'accent' | 'neutral' | 'success' | 'warning' | 'danger'> = {
  new: 'accent',
  confirmed: 'neutral',
  preparing: 'warning',
  on_the_way: 'warning',
  ready: 'warning',
  completed: 'success',
  cancelled: 'danger',
};
export const StatusBadge = ({ status }: { status: OrderStatus }) => (
  <Badge tone={STATUS_TONE[status]}>{ORDER_STATUS_LABELS[status]}</Badge>
);
export const PaymentBadge = ({ state }: { state: PaymentState }) => (
  <Badge tone={state === 'paid' ? 'success' : state === 'unpaid' ? 'neutral' : 'warning'}>
    {PAYMENT_STATE_LABELS[state]}
  </Badge>
);

export function ProductPicture({ url, className }: { url?: string; className?: string }) {
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-sunken text-text-subtle',
        className,
      )}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={toApiUrl(url)} alt="" className="size-full object-cover" loading="lazy" />
      ) : (
        <Package className="size-1/3 min-w-4" />
      )}
    </span>
  );
}

/** An amount in the shop's currency; `null` while it can't be read. Empty gives `empty`. */
export function MoneyInput({
  id,
  value,
  currency,
  empty = null,
  onChange,
  ...rest
}: {
  id: string;
  value: number | null;
  currency: string;
  empty?: number | null;
  onChange: (v: number | null, ok: boolean) => void;
} & Omit<React.ComponentProps<typeof Input>, 'id' | 'value' | 'onChange'>) {
  const [text, setText] = React.useState(() => (value === null ? '' : fromMinor(value, currency)));
  const [bad, setBad] = React.useState(false);
  return (
    <Input
      {...rest}
      id={id}
      inputMode="decimal"
      value={text}
      aria-invalid={bad || undefined}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        const n = t.trim() === '' ? empty : toMinor(t, currency);
        const ok = t.trim() === '' || n !== null;
        setBad(!ok);
        onChange(n, ok);
      }}
    />
  );
}

/** "3 left", "Sold out", or nothing when it is not counted. */
export function stockText(p: Pick<Product, 'stock' | 'variants'>): { text: string; low: boolean } {
  if (p.variants.length) {
    const counted = p.variants.filter((v) => v.stock !== null);
    if (!counted.length) return { text: 'Not counted', low: false };
    const out = counted.filter((v) => !v.stock).length;
    const n = counted.reduce((s, v) => s + (v.stock ?? 0), 0);
    return { text: out ? `${n} in stock, ${out} sold out` : `${n} in stock`, low: out > 0 };
  }
  if (p.stock === null) return { text: 'Not counted', low: false };
  return p.stock ? { text: `${p.stock} in stock`, low: p.stock <= 5 } : { text: 'Sold out', low: true }; // prettier-ignore
}
export const priceText = (p: Pick<Product, 'price' | 'variants'>, currency: string) => {
  const all = p.variants.length ? p.variants.map((v) => v.price ?? p.price) : [p.price];
  const min = Math.min(...all);
  return `${Math.max(...all) > min ? 'from ' : ''}${shopMoney(min, currency)}`;
};

/** The catalogue, kept up to date with every device. */
export function useCatalogue() {
  const api = useShopApi();
  const [home, setHome] = React.useState<ShopHome | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.home().then(
      (h) => (setHome(h), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['shop', 'orders', 'webchat'], load);
  return { api, home, setHome, error, load };
}

/** Choose something from the catalogue: into a reply, or onto an order. */
export function ProductPicker({
  title,
  description,
  liveOnly,
  onPick,
  onClose,
}: {
  title: string;
  description: string;
  liveOnly?: boolean;
  onPick: (p: Product, home: ShopHome) => void;
  onClose: () => void;
}) {
  const { home, error } = useCatalogue();
  const [q, setQ] = React.useState('');
  const list = home?.products.filter(
    (p) =>
      (!liveOnly || p.state === 'live') &&
      `${p.name} ${p.sku}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} description={description}>
        <Input
          aria-label="Search products"
          placeholder="Search by name or SKU"
          value={q}
          autoFocus
          onChange={(e) => setQ(e.target.value)}
        />
        {!list ? (
          <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
        ) : (
          <ul className="mt-3 max-h-80 space-y-1 overflow-auto" data-testid="product-picker">
            {list.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onPick(p, home!)}
                  className="flex w-full items-center gap-3 rounded-lg p-2 text-start hover:bg-surface-raised"
                >
                  <ProductPicture url={p.pictures[0]?.url} className="size-11" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label text-text">{p.name}</span>
                    <span className="block text-meta text-text-subtle">{stockText(p).text}</span>
                  </span>
                  <span className="text-label text-text">
                    {priceText(p, home!.settings.currency)}
                  </span>
                </button>
              </li>
            ))}
            {!list.length ? (
              <li className="py-6 text-center text-meta text-text-subtle">
                {q
                  ? 'Nothing with this name.'
                  : liveOnly
                    ? 'Nothing is in the shop yet.'
                    : 'The catalogue is empty.'}
              </li>
            ) : null}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** CRM contact → Orders. */
export function ContactOrders({
  contactId,
  onOpen,
}: {
  contactId: string;
  onOpen?: (orderId: string) => void;
}) {
  const api = useShopApi();
  const [list, setList] = React.useState<OrderRow[] | null>(null);
  const load = React.useCallback(() => {
    api.orders({ filter: 'all', contactId }).then(
      (r) => setList(r.orders),
      () => setList(null),
    );
  }, [api, contactId]);
  React.useEffect(load, [load]);
  useBusinessChange(['orders'], load);
  if (!list) return null;
  return (
    <section>
      <h3 className="mb-1.5 text-meta font-semibold uppercase tracking-wider text-text-subtle">
        Orders
      </h3>
      {list.length ? (
        <ul className="flex flex-col gap-1.5">
          {list.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                disabled={!onOpen}
                onClick={() => onOpen?.(o.id)}
                className="flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-start enabled:hover:bg-surface-raised"
              >
                <ShoppingBag className="size-4 shrink-0 text-text-subtle" />
                <span className="min-w-0 flex-1 truncate text-label text-text">
                  {o.number} · {o.summary}
                </span>
                <StatusBadge status={o.status} />
                <span className="text-label font-semibold text-text">
                  {shopMoney(o.total, o.currency)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-text-subtle">No orders yet.</p>
      )}
    </section>
  );
}

/** Asks once more before something that can't be undone. */
export function SureButton({
  children,
  sure,
  onSure,
  ...rest
}: { sure: string; onSure: () => void } & Omit<React.ComponentProps<typeof Button>, 'onClick'>) {
  const [asked, setAsked] = React.useState(false);
  React.useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => setAsked(false), 4000);
    return () => clearTimeout(t);
  }, [asked]);
  return (
    <Button
      size="sm"
      variant="ghost"
      className="text-danger"
      {...rest}
      type="button"
      onClick={() => (asked ? (setAsked(false), onSure()) : setAsked(true))}
    >
      {asked ? sure : children}
    </Button>
  );
}
