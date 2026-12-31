'use client';
import * as React from 'react';
import {
  Heart,
  MessageCircle,
  Minus,
  Play,
  Plus,
  Search,
  Share2,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  PAY_METHOD_LABELS,
  PlaceOrderSchema,
  shopMoney,
  type MyOrder,
  type PayMethod,
  type PublicProduct,
  type PublicShop,
  type Quote,
  type ReceiveWay,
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
import { usePersonRequest } from '@/components/webchat/chat-link-pages';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useReferral } from '@/lib/loyalty';
import { Picture, ShopButton, ShopShell, pageError } from './shop-parts';

interface CartLine {
  productId: string;
  variantId: string | null;
  qty: number;
}
const same = (a: CartLine, b: { productId: string; variantId: string | null }) =>
  a.productId === b.productId && a.variantId === b.variantId;

/** Kept in this browser only: the cart and what somebody liked. */
function useKept<T>(key: string, empty: T): [T, (v: T) => void] {
  const [v, setV] = React.useState(empty);
  React.useEffect(() => {
    try {
      const s = localStorage.getItem(key);
      if (s) setV(JSON.parse(s) as T);
    } catch {
      /* private window: nothing kept */
    }
  }, [key]);
  return [
    v,
    React.useCallback(
      (next: T) => {
        setV(next);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* as above */
        }
      },
      [key],
    ),
  ];
}

const fromPrice = (p: PublicProduct, currency: string) => {
  const all = p.variants.length ? p.variants.map((v) => v.price) : [p.price];
  const min = Math.min(...all);
  return `${Math.max(...all) > min ? 'from ' : ''}${shopMoney(min, currency)}`;
};
const NO_CART: CartLine[] = [];
const NO_LIKES: string[] = [];

/** /shop/<slug>: the shop of a business (docs/shop.md). */
export function ShopPage({ slug }: { slug: string }) {
  const path = `/v1/shop/${encodeURIComponent(slug)}`;
  useReferral(slug);
  const { toast } = useToast();
  const [shop, setShop] = React.useState<PublicShop | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const [group, setGroup] = React.useState('all');
  const [item, setItem] = React.useState<string | null>(null);
  const [cartOpen, setCartOpen] = React.useState(false);
  const [cart, setCart] = useKept(`sc-shop-cart:${slug}`, NO_CART);
  const [likes, setLikes] = useKept(`sc-shop-likes:${slug}`, NO_LIKES);

  const load = React.useCallback(() => {
    apiRequest<PublicShop>('GET', path).then(
      (s) => {
        setShop(s);
        setError(null);
        document.title = s.title || s.name;
      },
      (e) => setError(e instanceof ApiFailure && e.status === 404 ? 'closed' : pageError(e)),
    );
  }, [path]);
  React.useEffect(() => {
    load();
    const p = new URLSearchParams(window.location.search);
    setItem(p.get('item'));
    setGroup(p.get('collection') ?? 'all');
  }, [load]);
  /** The address always says what is open, so it can be shared. */
  const show = (next: { item?: string | null; group?: string }) => {
    const i = next.item !== undefined ? next.item : item;
    const g = next.group ?? group;
    setItem(i);
    setGroup(g);
    const p = new URLSearchParams();
    if (g !== 'all') p.set('collection', g);
    if (i) p.set('item', i);
    window.history.replaceState(null, '', `/shop/${slug}${p.size ? `?${p}` : ''}`);
  };

  if (!shop)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-6">
        {error ? (
          <StateView
            state="error"
            title={error === 'closed' ? 'This shop is closed' : 'The shop could not be opened'}
            description={
              error === 'closed' ? 'The link may be old, or the business closed its shop.' : error
            }
            action={
              <Button size="sm" onClick={load}>
                Try again
              </Button>
            }
          />
        ) : (
          <StateView state="loading" />
        )}
      </div>
    );

  const money = (n: number) => shopMoney(n, shop.currency);
  const groups: [string, string][] = [
    ['all', 'Everything'],
    ...(shop.products.some((p) => p.isNew) && shop.products.some((p) => !p.isNew)
      ? [['new', 'New'] as [string, string]]
      : []),
    ...(shop.products.some((p) => p.wasPrice !== null) ? [['offers', 'Offers'] as [string, string]] : []), // prettier-ignore
    ...shop.collections.map((c) => [c.id, c.name] as [string, string]),
    ...(likes.some((id) => shop.products.some((p) => p.id === id))
      ? [['likes', 'Wishlist'] as [string, string]]
      : []),
  ];
  const active = groups.some(([k]) => k === group) ? group : 'all';
  const words = q.trim().toLowerCase();
  const list = shop.products.filter(
    (p) =>
      (active === 'all' ||
        (active === 'new'
          ? p.isNew
          : active === 'offers'
            ? p.wasPrice !== null
            : active === 'likes'
              ? likes.includes(p.id)
              : p.collectionIds.includes(active))) &&
      `${p.name} ${p.description}`.toLowerCase().includes(words),
  );
  const like = (id: string) =>
    setLikes(likes.includes(id) ? likes.filter((x) => x !== id) : [...likes, id]);
  const add = (productId: string, variantId: string | null, qty: number) => {
    const line = { productId, variantId };
    setCart(
      cart.some((l) => same(l, line))
        ? cart.map((l) => (same(l, line) ? { ...l, qty: Math.min(999, l.qty + qty) } : l))
        : [...cart, { ...line, qty }],
    );
    toast({ title: 'In your cart', tone: 'success' });
  };
  const inCart = cart.reduce((n, l) => n + l.qty, 0);
  const current = shop.products.find((p) => p.id === item);

  return (
    <ShopShell
      name={shop.title || shop.name}
      logo={shop.logo}
      color={shop.color}
      right={
        <>
          <MyOrders />
          {shop.ordering ? (
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative inline-flex h-10 items-center gap-2 rounded-xl bg-white/15 px-4 text-label font-semibold hover:bg-white/25"
            >
              <ShoppingBag className="size-5" />
              <span className="hidden sm:inline">Cart</span>
              {inCart ? (
                <span
                  className="grid h-5 min-w-5 place-items-center rounded-full bg-[var(--shop-on)] px-1 text-[11px] text-[var(--shop)]"
                  aria-label={`${inCart} in the cart`}
                >
                  {inCart}
                </span>
              ) : null}
            </button>
          ) : null}
        </>
      }
    >
      {shop.intro ? (
        <p className="mb-5 max-w-2xl whitespace-pre-line text-body text-text-muted">{shop.intro}</p>
      ) : null}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            type="search"
            aria-label="Search the shop"
            placeholder="Search"
            className="ps-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {groups.length > 1 ? (
          <div
            className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
            role="group"
            aria-label="Collections"
          >
            {groups.map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={active === k}
                onClick={() => show({ group: k })}
                className={cn(
                  'h-9 shrink-0 rounded-full border px-4 text-label',
                  active === k
                    ? 'border-transparent bg-[var(--shop)] text-[var(--shop-on)]'
                    : 'border-border bg-surface text-text-muted hover:text-text',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {list.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
          {list.map((p) => (
            <li
              key={p.id}
              className="group relative overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition-shadow hover:shadow-md"
              data-testid="shop-item"
            >
              <button
                type="button"
                className="block w-full text-start"
                onClick={() => show({ item: p.id })}
              >
                <Picture
                  url={p.pictures[0]}
                  className={cn('aspect-square w-full', !p.available && 'opacity-50')}
                />
                <span className="block p-3">
                  <span className="line-clamp-2 text-label font-semibold text-text">{p.name}</span>
                  <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
                    <span className="text-body font-semibold text-text">
                      {fromPrice(p, shop.currency)}
                    </span>
                    {p.wasPrice !== null ? (
                      <span className="text-meta text-text-subtle line-through">
                        {money(p.wasPrice)}
                      </span>
                    ) : null}
                  </span>
                  {!p.available ? (
                    <span className="text-meta text-danger">Sold out</span>
                  ) : p.left !== null ? (
                    <span className="text-meta text-warning">Only {p.left} left</span>
                  ) : null}
                </span>
              </button>
              <span className="pointer-events-none absolute start-2 top-2 flex flex-col items-start gap-1">
                {p.wasPrice !== null ? (
                  <Badge className="bg-danger text-white">
                    {Math.max(1, Math.round((1 - p.price / p.wasPrice) * 100))}% off
                  </Badge>
                ) : null}
                {p.isNew && groups.some(([k]) => k === 'new') ? (
                  <Badge className="bg-[var(--shop)] text-[var(--shop-on)]">New</Badge>
                ) : null}
              </span>
              <button
                type="button"
                aria-label={
                  likes.includes(p.id) ? `Take ${p.name} off the wishlist` : `Save ${p.name}`
                }
                aria-pressed={likes.includes(p.id)}
                onClick={() => like(p.id)}
                className="absolute end-2 top-2 grid size-9 place-items-center rounded-full bg-surface/90 text-text shadow"
              >
                <Heart
                  className={cn('size-4', likes.includes(p.id) && 'fill-danger text-danger')}
                />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <StateView
          state="empty"
          title={words ? 'Nothing found' : 'Nothing here yet'}
          description={words ? 'Try another word.' : 'Look again soon.'}
        />
      )}
      <About shop={shop} />
      {current ? (
        <Item
          key={current.id}
          p={current}
          shop={shop}
          liked={likes.includes(current.id)}
          onLike={() => like(current.id)}
          onAdd={(v, n) => {
            add(current.id, v, n);
            show({ item: null });
          }}
          onClose={() => show({ item: null })}
        />
      ) : null}
      {cartOpen ? (
        <Cart
          shop={shop}
          path={path}
          cart={cart}
          onCart={setCart}
          onReload={load}
          onClose={() => setCartOpen(false)}
        />
      ) : null}
    </ShopShell>
  );
}

/** Signed in to SampConnect: every order placed with this account, in every shop. */
function MyOrders() {
  const auth = useAuth();
  const asPerson = usePersonRequest();
  const [open, setOpen] = React.useState(false);
  const [list, setList] = React.useState<MyOrder[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  if (auth.status !== 'signed-in') return null;
  const show = () => {
    setOpen(true);
    setError(null);
    asPerson<{ orders: MyOrder[] }>('/v1/network/shop/orders', undefined, 'GET').then(
      (r) => setList(r.orders),
      (e) => setError(pageError(e)),
    );
  };
  return (
    <>
      <button
        type="button"
        onClick={show}
        className="h-10 rounded-xl px-3 text-label font-semibold hover:bg-white/15"
      >
        My orders
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="My orders"
          description="Placed with your SampConnect account, in every shop."
          titleClassName="[&_.sc-sign]:hidden"
        >
          {!list ? (
            <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
          ) : list.length ? (
            <ul className="divide-y divide-border" data-testid="my-orders">
              {list.map((o) => (
                <li key={o.link}>
                  <a href={o.link} className="flex items-center gap-3 py-3 hover:underline">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label font-semibold text-text">
                        {o.shopName}, order {o.number}
                      </span>
                      <span className="block truncate text-meta text-text-muted">{o.summary}</span>
                    </span>
                    <span className="text-end text-label text-text">
                      {shopMoney(o.total, o.currency)}
                      <span className="block text-meta text-text-muted">
                        {ORDER_STATUS_LABELS[o.status]}
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <StateView
              state="empty"
              title="No orders yet"
              description="Orders you place while signed in show here."
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function About({ shop }: { shop: PublicShop }) {
  const facts = [
    shop.address,
    shop.phone ? <a key="p" className="hover:underline" href={`tel:${shop.phone}`}>{shop.phone}</a> : null, // prettier-ignore
    shop.email ? <a key="e" className="hover:underline" href={`mailto:${shop.email}`}>{shop.email}</a> : null, // prettier-ignore
  ].filter(Boolean);
  if (!facts.length && !shop.terms && !shop.chatUrl) return null;
  return (
    <section className="mt-10 grid gap-6 border-t border-border pt-6 text-meta text-text-muted sm:grid-cols-2">
      <div className="space-y-1">
        <h2 className="text-label font-semibold text-text">{shop.name}</h2>
        {facts.map((f, i) => (
          <p key={i}>{f}</p>
        ))}
        {shop.chatUrl ? (
          <a
            href={shop.chatUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 pt-1 font-semibold text-text hover:underline"
          >
            <MessageCircle className="size-4" /> Chat with us
          </a>
        ) : null}
      </div>
      {shop.terms ? (
        <details>
          <summary className="cursor-pointer text-label font-semibold text-text">
            Terms and returns
          </summary>
          <p className="mt-2 whitespace-pre-line">{shop.terms}</p>
        </details>
      ) : null}
    </section>
  );
}

function Item({
  p,
  shop,
  liked,
  onLike,
  onAdd,
  onClose,
}: {
  p: PublicProduct;
  shop: PublicShop;
  liked: boolean;
  onLike: () => void;
  onAdd: (variantId: string | null, qty: number) => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [pic, setPic] = React.useState(0);
  const [variant, setVariant] = React.useState<string | null>(
    p.variants.find((v) => v.available)?.id ?? null,
  );
  const [qty, setQty] = React.useState(1);
  const v = p.variants.find((x) => x.id === variant);
  const left = v ? v.left : p.left;
  const can = p.variants.length ? !!v?.available : p.available;
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) return navigator.share({ title: p.name, url }).catch(() => undefined);
    await navigator.clipboard.writeText(url);
    toast({ title: 'Link copied', tone: 'success' });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={p.name}
        description={p.kind === 'service' ? 'Service' : shop.name}
        titleClassName="[&_.sc-sign]:hidden"
        className="max-h-[92dvh] w-[min(768px,calc(100vw-2rem))]"
      >
        <div className="grid gap-5 sm:grid-cols-2" data-testid="shop-product">
          <div>
            <Picture url={p.pictures[pic]} className="aspect-square w-full rounded-xl" />
            {p.pictures.length > 1 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {p.pictures.map((u, i) => (
                  <button
                    key={u}
                    type="button"
                    aria-label={`Picture ${i + 1}`}
                    aria-pressed={i === pic}
                    onClick={() => setPic(i)}
                    className={cn('rounded-lg', i === pic && 'ring-2 ring-[var(--shop)]')}
                  >
                    <Picture url={u} className="size-14 rounded-lg" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="space-y-4">
            <p className="flex items-baseline gap-2">
              <span className="text-h2 text-text">
                {v ? shopMoney(v.price, shop.currency) : fromPrice(p, shop.currency)}
              </span>
              {p.wasPrice !== null ? (
                <span className="text-body text-text-subtle line-through">
                  {shopMoney(p.wasPrice, shop.currency)}
                </span>
              ) : null}
            </p>
            {p.variants.length ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Choose one">
                {p.variants.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    disabled={!x.available}
                    aria-pressed={x.id === variant}
                    onClick={() => setVariant(x.id)}
                    className={cn(
                      'h-10 rounded-lg border px-4 text-label text-text disabled:text-text-subtle disabled:line-through',
                      x.id === variant
                        ? 'border-[var(--shop)] ring-1 ring-[var(--shop)]'
                        : 'border-border',
                    )}
                  >
                    {x.name}
                  </button>
                ))}
              </div>
            ) : null}
            {!can ? (
              <p className="text-label text-danger">Sold out</p>
            ) : left !== null ? (
              <p className="text-label text-warning">Only {left} left</p>
            ) : null}
            {shop.ordering ? (
              <div className="flex items-center gap-2">
                <Stepper value={qty} max={left ?? 999} onChange={(n) => setQty(Math.max(1, n))} />
                <ShopButton
                  className="flex-1"
                  disabled={!can}
                  onClick={() => onAdd(v?.id ?? null, qty)}
                >
                  <ShoppingBag /> Add to cart
                </ShopButton>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {shop.chatUrl ? (
                <Button asChild size="sm" variant="secondary">
                  <a href={shop.chatUrl} target="_blank" rel="noreferrer">
                    <MessageCircle /> Ask about it
                  </a>
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={onLike} aria-pressed={liked}>
                <Heart className={cn(liked && 'fill-danger text-danger')} />
                {liked ? 'On your wishlist' : 'Wishlist'}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void share()}>
                <Share2 /> Share
              </Button>
              {p.videoUrl ? (
                <Button asChild size="sm" variant="secondary">
                  <a href={p.videoUrl} target="_blank" rel="noreferrer nofollow">
                    <Play /> Watch the video
                  </a>
                </Button>
              ) : null}
            </div>
            {p.description ? (
              <p className="whitespace-pre-line text-body text-text-muted">{p.description}</p>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Stepper({
  value,
  max = 999,
  onChange,
  less,
}: {
  value: number;
  max?: number;
  onChange: (n: number) => void;
  /** At 1 the button takes it out. */
  less?: boolean;
}) {
  return (
    <span className="inline-flex h-11 items-center rounded-xl border border-border">
      <button
        type="button"
        aria-label={less && value === 1 ? 'Take out' : 'One less'}
        className="grid size-10 place-items-center text-text disabled:opacity-40"
        disabled={!less && value <= 1}
        onClick={() => onChange(value - 1)}
      >
        {less && value === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
      </button>
      <span className="w-7 text-center text-label text-text" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        aria-label="One more"
        className="grid size-10 place-items-center text-text disabled:opacity-40"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="size-4" />
      </button>
    </span>
  );
}

const RECEIVE: Record<ReceiveWay, string> = { delivery: 'Delivery', pickup: 'I pick it up' };

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2 sm:grid-cols-2">
      {options.map(([k, text]) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={k === value}
          onClick={() => onChange(k)}
          className={cn(
            'rounded-xl border px-4 py-3 text-start text-label text-text',
            k === value ? 'border-[var(--shop)] ring-1 ring-[var(--shop)]' : 'border-border',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Cart({
  shop,
  path,
  cart,
  onCart,
  onReload,
  onClose,
}: {
  shop: PublicShop;
  path: string;
  cart: CartLine[];
  onCart: (c: CartLine[]) => void;
  onReload: () => void;
  onClose: () => void;
}) {
  const referral = useReferral(shop.slug);
  const auth = useAuth();
  const asPerson = usePersonRequest();
  const [quote, setQuote] = React.useState<Quote | null>(null);
  const [receive, setReceive] = React.useState<ReceiveWay>(shop.receive[0]!);
  const [pay, setPay] = React.useState<PayMethod | undefined>(shop.pay[0]);
  const [code, setCode] = React.useState('');
  const [coupon, setCoupon] = React.useState('');
  const [step, setStep] = React.useState<'cart' | 'details'>('cart');
  const [who, setWho] = React.useState({ name: '', email: '', phone: '', address: '' });
  const [note, setNote] = React.useState('');
  const [signed, setSigned] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  // One key for this cart: pressing twice, or again after a lost connection, is one order.
  const key = React.useRef(crypto.randomUUID());
  const asked = React.useRef(0);
  const user = auth.status === 'signed-in' ? auth.session?.user : null;
  const mine = !!user && signed;
  React.useEffect(() => {
    if (user) setWho((w) => ({ ...w, name: w.name || user.displayName }));
  }, [user]);

  const body = React.useMemo(() => ({ lines: cart, receive, coupon }), [cart, receive, coupon]);
  const refresh = React.useCallback(() => {
    const n = ++asked.current;
    if (!body.lines.length) return setQuote(null);
    apiRequest<Quote>('POST', `${path}/quote`, { body }).then(
      (r) => n === asked.current && setQuote(r),
      (e) => n === asked.current && setError(pageError(e)),
    );
  }, [body, path]);
  React.useEffect(() => {
    key.current = crypto.randomUUID();
    const t = setTimeout(refresh, 150);
    return () => clearTimeout(t);
  }, [refresh]);

  const money = (n: number) => shopMoney(n, shop.currency);
  const setQty = (l: CartLine, qty: number) =>
    onCart(qty < 1 ? cart.filter((x) => !same(x, l)) : cart.map((x) => (same(x, l) ? { ...x, qty } : x))); // prettier-ignore
  const general = quote?.problems.filter((p) => !p.productId) ?? [];
  const fine = !!quote && !quote.problems.length && !quote.couponProblem;

  const order = async () => {
    if (!quote || !pay) return;
    const ok = PlaceOrderSchema.safeParse({
      ...body,
      key: key.current,
      customer: who,
      pay,
      note,
      ref: referral(),
      expectedTotal: quote.total,
    });
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      const { token } = mine
        ? await asPerson<{ token: string }>(
            `/v1/network/shop/${encodeURIComponent(shop.slug)}/orders`,
            ok.data,
          )
        : await apiRequest<{ token: string }>('POST', `${path}/orders`, { body: ok.data });
      onCart([]);
      window.location.assign(`/shop/order/${token}${pay === 'online' ? '?pay=1' : ''}`);
    } catch (e) {
      setError(pageError(e));
      setBusy(false);
      if (e instanceof ApiFailure && e.status === 409) {
        refresh();
        onReload();
      }
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={step === 'cart' ? 'Your cart' : 'Your order'}
        description={shop.name}
        titleClassName="[&_.sc-sign]:hidden"
        className="max-h-[92dvh]"
      >
        {!cart.length ? (
          <StateView
            state="empty"
            title="Your cart is empty"
            description="Add something you like."
          />
        ) : (
          <div className="space-y-4" data-testid="shop-cart">
            {step === 'cart' ? (
              <>
                <ul className="divide-y divide-border">
                  {cart.map((l) => {
                    const p = shop.products.find((x) => x.id === l.productId);
                    const v = p?.variants.find((x) => x.id === l.variantId);
                    const bad = quote?.problems.find((x) => same(l, x));
                    return (
                      <li
                        key={`${l.productId}${l.variantId}`}
                        className="flex items-center gap-3 py-3"
                      >
                        <Picture url={p?.pictures[0]} className="size-14 shrink-0 rounded-lg" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-label font-semibold text-text">
                            {p?.name ?? 'Not sold any more'}
                          </span>
                          <span className="block text-meta text-text-muted">
                            {v ? `${v.name} · ` : ''}
                            {p ? money((v?.price ?? p.price) * l.qty) : ''}
                          </span>
                          {bad ? (
                            <span className="block text-meta text-danger">{bad.text}</span>
                          ) : null}
                        </span>
                        <Stepper less value={l.qty} onChange={(n) => setQty(l, n)} />
                      </li>
                    );
                  })}
                </ul>
                {shop.receive.length > 1 ? (
                  <Choice
                    label="How you get it"
                    options={shop.receive.map((r) => [r, RECEIVE[r]])}
                    value={receive}
                    onChange={setReceive}
                  />
                ) : null}
                <form
                  className="flex items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setCoupon(code.trim().toUpperCase());
                  }}
                >
                  <div className="flex-1">
                    <Field label="Coupon code" htmlFor="shop-coupon">
                      <Input
                        id="shop-coupon"
                        value={code}
                        maxLength={24}
                        onChange={(e) => {
                          setCode(e.target.value);
                          if (!e.target.value) setCoupon('');
                        }}
                      />
                    </Field>
                  </div>
                  <Button type="submit" variant="secondary" disabled={!code.trim()}>
                    Use it
                  </Button>
                </form>
                {quote?.couponProblem ? (
                  <p className="text-meta text-danger">{quote.couponProblem}</p>
                ) : quote?.coupon ? (
                  <p className="text-meta text-success">{quote.coupon} is counted.</p>
                ) : null}
              </>
            ) : (
              <div className="space-y-3">
                {user ? (
                  <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-label text-text">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-[var(--shop)]"
                      checked={signed}
                      onChange={(e) => setSigned(e.target.checked)}
                    />
                    <span>
                      Order with my SampConnect account
                      <span className="block text-meta text-text-muted">
                        {shop.name} sees your name and SampConnect ID and writes to you there about
                        this order.
                      </span>
                    </span>
                  </label>
                ) : null}
                <Field label="Name" htmlFor="o-name">
                  <Input
                    id="o-name"
                    autoComplete="name"
                    value={who.name}
                    maxLength={120}
                    onChange={(e) => setWho({ ...who, name: e.target.value })}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label="Email"
                    htmlFor="o-email"
                    hint={mine ? undefined : 'We write here about your order.'}
                  >
                    <Input
                      id="o-email"
                      type="email"
                      autoComplete="email"
                      value={who.email}
                      onChange={(e) => setWho({ ...who, email: e.target.value })}
                    />
                  </Field>
                  <Field label="Phone" htmlFor="o-phone">
                    <Input
                      id="o-phone"
                      type="tel"
                      autoComplete="tel"
                      value={who.phone}
                      maxLength={32}
                      onChange={(e) => setWho({ ...who, phone: e.target.value })}
                    />
                  </Field>
                </div>
                {receive === 'delivery' ? (
                  <Field label="Delivery address" htmlFor="o-address">
                    <Textarea
                      id="o-address"
                      rows={3}
                      autoComplete="street-address"
                      value={who.address}
                      maxLength={500}
                      onChange={(e) => setWho({ ...who, address: e.target.value })}
                    />
                  </Field>
                ) : shop.address ? (
                  <p className="text-meta text-text-muted">Pick up at: {shop.address}</p>
                ) : null}
                <Field label="Anything else?" htmlFor="o-note" hint="Optional.">
                  <Input
                    id="o-note"
                    value={note}
                    maxLength={1000}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </Field>
                {shop.pay.length ? (
                  <Choice
                    label="How you pay"
                    options={shop.pay.map((m) => [m, PAY_METHOD_LABELS[m]])}
                    value={pay!}
                    onChange={setPay}
                  />
                ) : (
                  <p className="text-label text-warning">
                    This shop can’t take a payment now. Please ask them.
                  </p>
                )}
              </div>
            )}

            {quote ? (
              <dl className="space-y-1 border-t border-border pt-3 text-label text-text-muted">
                <Row k="Goods" v={money(quote.subtotal)} />
                {quote.discount ? <Row k="Discount" v={`−${money(quote.discount)}`} /> : null}
                {receive === 'delivery' ? (
                  <Row k="Delivery" v={quote.delivery ? money(quote.delivery) : 'Free'} />
                ) : null}
                {quote.taxes.map((t) => (
                  <Row
                    key={t.rate}
                    k={`${shop.taxName || 'Tax'} ${t.rate}%${quote.taxIncluded ? ' (included)' : ''}`}
                    v={money(t.amount)}
                  />
                ))}
                <div className="flex justify-between pt-1 text-h3 text-text">
                  <dt>Total</dt>
                  <dd data-testid="shop-total">{money(quote.total)}</dd>
                </div>
              </dl>
            ) : null}
            {general.map((p) => (
              <p key={p.text} className="text-label text-warning">
                {p.text}
              </p>
            ))}
            {error ? (
              <p role="alert" className="text-label text-danger">
                {error}
              </p>
            ) : null}
            {step === 'cart' ? (
              <ShopButton className="w-full" disabled={!fine} onClick={() => setStep('details')}>
                Go on
              </ShopButton>
            ) : (
              <div className="flex gap-2">
                <Button variant="secondary" className="h-11" onClick={() => setStep('cart')}>
                  Back
                </Button>
                <ShopButton
                  className="flex-1"
                  disabled={busy || !fine || !pay}
                  onClick={() => void order()}
                >
                  {busy ? 'One moment…' : pay === 'online' ? 'Order and pay' : 'Place the order'}
                </ShopButton>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between">
    <dt>{k}</dt>
    <dd>{v}</dd>
  </div>
);
