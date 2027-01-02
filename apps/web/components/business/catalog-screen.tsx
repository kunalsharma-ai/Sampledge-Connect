'use client';
import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  CouponSchema,
  PAY_GATEWAY_LABELS,
  PAY_METHODS,
  PAY_METHOD_LABELS,
  PRODUCT_PICTURES,
  PRODUCT_PICTURE_BYTES,
  PRODUCT_PICTURE_TYPES,
  PRODUCT_STATES,
  PRODUCT_STATE_LABELS,
  ProductSaveSchema,
  RECEIVE_WAYS,
  SHOP_CURRENCIES,
  ShopSettingsSchema,
  fromMinor,
  shopMoney,
  type Coupon,
  type Product,
  type ProductInput,
  type ProductState,
  type ShopHome,
  type ShopSettings,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Switch,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { shopError, type ShopApi } from '@/lib/shop';
import { selectClass } from './chatbot-screen';
import {
  MoneyInput,
  ProductPicture,
  SureButton,
  priceText,
  stockText,
  useCatalogue,
} from './shop-parts';

type Tab = 'products' | 'coupons' | 'settings';
const TABS: Record<Tab, string> = {
  products: 'Products',
  coupons: 'Coupons',
  settings: 'Settings',
};
const COLORS = ['#0F6B4F', '#1D4ED8', '#7C3AED', '#BE123C', '#C2410C', '#0F172A'];
const STATE_TONE: Record<ProductState, 'success' | 'neutral' | 'warning'> = {
  live: 'success',
  draft: 'neutral',
  hidden: 'warning',
};

/** Business → Catalogue & Shop (docs/shop.md). */
export function CatalogScreen({ onOpenIntegrations }: { onOpenIntegrations?: () => void }) {
  const { api, home, setHome, error, load } = useCatalogue();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<Tab>('products');
  const [editing, setEditing] = React.useState<Product | 'new' | null>(null);
  const copy = (text: string, what: string) =>
    void navigator.clipboard
      .writeText(text)
      .then(() => toast({ title: `${what} copied`, tone: 'success' }));
  const full = !!home && home.maxProducts !== null && home.products.length >= home.maxProducts;
  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Catalogue and shop"
      data-testid="catalog-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,var(--sec-from),var(--sec-via))] text-white shadow-sm">
          <ShoppingBag className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">Catalogue & Shop</h1>
          <p className="text-meta text-text-subtle">
            What you sell, on a page customers can order from. Orders arrive in Orders.
          </p>
        </div>
        <div className="flex-1" />
        {home?.settings.open ? (
          <>
            <Button size="sm" variant="secondary" onClick={() => copy(home.url, 'Shop link')}>
              <Copy /> Copy shop link
            </Button>
            <Button asChild size="sm" variant="secondary">
              <a href={home.url} target="_blank" rel="noreferrer">
                <ExternalLink /> Open shop
              </a>
            </Button>
          </>
        ) : null}
        <Button size="sm" onClick={() => setEditing('new')} disabled={!home || full}>
          <Plus /> Add a product
        </Button>
      </header>
      {!home ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <div className="mx-auto w-full max-w-6xl p-4 md:p-6">
            {!home.settings.open ? (
              <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-raised p-4">
                <p className="min-w-0 flex-1 text-label text-text">
                  Your shop is closed: only your team sees the catalogue.
                </p>
                {home.canManage ? (
                  <Button size="sm" onClick={() => setTab('settings')}>
                    Set up and open it
                  </Button>
                ) : (
                  <span className="text-meta text-text-muted">A Business manager can open it.</span>
                )}
              </div>
            ) : null}
            <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Catalogue">
              {(Object.keys(TABS) as Tab[]).map((t) => (
                <Chip key={t} role="tab" on={tab === t} onClick={() => setTab(t)}>
                  {TABS[t]}
                </Chip>
              ))}
            </div>
            {tab === 'products' ? (
              <Products
                home={home}
                full={full}
                api={api}
                onEdit={setEditing}
                onChanged={load}
                onHome={setHome}
                onCopy={copy}
              />
            ) : tab === 'coupons' ? (
              <Coupons home={home} api={api} onChanged={load} />
            ) : (
              <Settings
                home={home}
                onOpenIntegrations={onOpenIntegrations}
                onCopy={copy}
                onSave={async (s) => {
                  setHome(await api.saveSettings(s));
                  toast({ title: 'Saved', tone: 'success' });
                }}
              />
            )}
          </div>
        </div>
      )}
      {home && editing ? (
        <ProductEditor
          product={editing === 'new' ? null : editing}
          home={home}
          api={api}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      ) : null}
    </main>
  );
}

function Chip({
  on,
  className,
  ...rest
}: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...(rest.role === 'tab' ? { 'aria-selected': on } : { 'aria-pressed': on })}
      {...rest}
      className={cn(
        'h-8 rounded-full border px-3 text-label',
        on ? 'border-accent bg-accent-soft text-accent' : 'border-border text-text-muted',
        className,
      )}
    />
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <h2 className="text-label font-semibold text-text">{title}</h2>
      {children}
    </section>
  );
}

// ─── products ─────────────────────────────────────────────────────────────

function Products({
  home,
  full,
  api,
  onEdit,
  onChanged,
  onHome,
  onCopy,
}: {
  home: ShopHome;
  full: boolean;
  api: ShopApi;
  onEdit: (p: Product | 'new') => void;
  onChanged: () => void;
  onHome: (h: ShopHome) => void;
  onCopy: (text: string, what: string) => void;
}) {
  const { toast } = useToast();
  const [q, setQ] = React.useState('');
  const [state, setState] = React.useState<ProductState | 'low' | 'all'>('all');
  const [collection, setCollection] = React.useState('');
  const [managing, setManaging] = React.useState(false);
  const { currency } = home.settings;
  const list = home.products.filter(
    (p) =>
      (state === 'all' || (state === 'low' ? stockText(p).low : p.state === state)) &&
      (!collection || p.collectionIds.includes(collection)) &&
      `${p.name} ${p.sku} ${p.variants.map((v) => v.sku).join(' ')}`
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const patch = (p: Product, b: Parameters<ShopApi['patchProduct']>[1]) =>
    api
      .patchProduct(p.id, b)
      .then(onChanged)
      .catch((e) => toast({ title: 'Not changed', description: shopError(e), tone: 'danger' }));
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            aria-label="Search the catalogue"
            placeholder="Name or SKU"
            className="ps-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          aria-label="Show"
          className={cn(selectClass, 'w-auto')}
          value={state}
          onChange={(e) => setState(e.target.value as typeof state)}
        >
          <option value="all">All ({home.products.length})</option>
          {PRODUCT_STATES.map((s) => (
            <option key={s} value={s}>
              {PRODUCT_STATE_LABELS[s]} ({home.products.filter((p) => p.state === s).length})
            </option>
          ))}
          <option value="low">
            Running out ({home.products.filter((p) => stockText(p).low).length})
          </option>
        </select>
        {home.collections.length ? (
          <select
            aria-label="Collection"
            className={cn(selectClass, 'w-auto')}
            value={collection}
            onChange={(e) => setCollection(e.target.value)}
          >
            <option value="">Every collection</option>
            {home.collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : null}
        <Button size="sm" variant="ghost" onClick={() => setManaging(true)}>
          Collections
        </Button>
        {home.settings.open && collection ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onCopy(`${home.url}?collection=${collection}`, 'Collection link')}
          >
            <Copy /> Copy its link
          </Button>
        ) : null}
      </div>
      {full ? (
        <p className="mb-3 text-meta text-text-muted">
          Your workspace can have {home.maxProducts} products and services. Ask SampConnect for
          more.
        </p>
      ) : null}
      {!home.products.length ? (
        <StateView
          state="empty"
          title="Nothing in the catalogue yet"
          description="Add what you sell: things with a stock, or services. Customers only see what you put in the shop."
          action={
            <Button size="sm" onClick={() => onEdit('new')} disabled={full}>
              <Plus /> Add a product
            </Button>
          }
        />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {list.map((p) => {
            const stock = stockText(p);
            return (
              <li key={p.id} className="flex items-center gap-3 p-3" data-testid="product-row">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-3 text-start"
                  onClick={() => onEdit(p)}
                >
                  <ProductPicture url={p.pictures[0]?.url} className="size-14" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-label font-semibold text-text">{p.name}</span>
                      {p.featured ? (
                        <Star className="size-3.5 shrink-0 fill-warning text-warning" />
                      ) : null}
                    </span>
                    <span className="block truncate text-meta text-text-subtle">
                      {[
                        p.kind === 'service' ? 'Service' : p.sku,
                        p.variants.length ? `${p.variants.length} choices` : '',
                        p.sold ? `${p.sold} sold` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <span
                      className={cn('text-meta', stock.low ? 'text-warning' : 'text-text-muted')}
                    >
                      {stock.text}
                    </span>
                  </span>
                </button>
                <span className="text-end">
                  <span className="block text-label font-semibold text-text">
                    {priceText(p, currency)}
                  </span>
                  {p.wasPrice !== null ? (
                    <span className="block text-meta text-text-subtle line-through">
                      {shopMoney(p.wasPrice, currency)}
                    </span>
                  ) : null}
                </span>
                <span className="hidden w-24 justify-end sm:flex">
                  <Badge tone={STATE_TONE[p.state]}>{PRODUCT_STATE_LABELS[p.state]}</Badge>
                </span>
                <span className="hidden gap-1 md:flex">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={p.state === 'live' ? `Hide ${p.name}` : `Put ${p.name} in the shop`}
                    title={p.state === 'live' ? 'Hide' : 'Put in the shop'}
                    onClick={() => void patch(p, { state: p.state === 'live' ? 'hidden' : 'live' })}
                  >
                    {p.state === 'live' ? <Eye /> : <EyeOff />}
                  </Button>
                  {p.state === 'live' && home.settings.open ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Copy the link of ${p.name}`}
                      title="Copy link"
                      onClick={() => onCopy(p.url, 'Product link')}
                    >
                      <Copy />
                    </Button>
                  ) : null}
                </span>
              </li>
            );
          })}
          {!list.length ? (
            <li className="p-8 text-center text-meta text-text-subtle">Nothing fits.</li>
          ) : null}
        </ul>
      )}
      {managing ? (
        <CollectionsDialog
          home={home}
          api={api}
          onHome={onHome}
          onClose={() => setManaging(false)}
        />
      ) : null}
    </>
  );
}

function CollectionsDialog({
  home,
  api,
  onHome,
  onClose,
}: {
  home: ShopHome;
  api: ShopApi;
  onHome: (h: ShopHome) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = React.useState<{ id?: string; name: string }[]>(home.collections);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const swap = (i: number, j: number) =>
    setRows(rows.map((r, k) => (k === i ? rows[j]! : k === j ? rows[i]! : r)));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Collections"
        description="Groups like Kitchen or Gifts. Customers see them in this order."
      >
        <ul className="space-y-2">
          {rows.map((r, i) => (
            <li key={r.id ?? `new${i}`} className="flex items-center gap-1">
              <Input
                aria-label={`Collection ${i + 1}`}
                value={r.name}
                maxLength={60}
                onChange={(e) =>
                  setRows(rows.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))
                }
              />
              <Button
                size="sm"
                variant="ghost"
                aria-label="Up"
                disabled={!i}
                onClick={() => swap(i, i - 1)}
              >
                <ArrowUp />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label="Down"
                disabled={i === rows.length - 1}
                onClick={() => swap(i, i + 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Remove ${r.name}`}
                onClick={() => setRows(rows.filter((_, k) => k !== i))}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <Button
          size="sm"
          variant="secondary"
          className="mt-3"
          disabled={rows.length >= 60}
          onClick={() => setRows([...rows, { name: '' }])}
        >
          <Plus /> Add a collection
        </Button>
        <p className="mt-2 text-meta text-text-subtle">
          Removing a collection keeps the products in it.
        </p>
        {error ? <Problem text={error} /> : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || rows.some((r) => !r.name.trim())}
            onClick={async () => {
              setBusy(true);
              try {
                onHome(await api.saveCollections(rows.map((r) => ({ id: r.id, name: r.name }))));
                onClose();
              } catch (e) {
                setError(shopError(e));
                setBusy(false);
              }
            }}
          >
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const Problem = ({ text }: { text: string }) => (
  <p role="alert" className="mt-3 text-label text-danger">
    {text}
  </p>
);

type Variant = { id?: string; name: string; sku: string; price: number | null; stock: number | null }; // prettier-ignore
type Draft = Omit<ProductInput, 'pictures' | 'variants' | 'price' | 'seen'> & {
  price: number | null;
  variants: (Variant & { key: string })[];
  pictures: { id: string; url: string }[];
};
const blank = (): Draft => ({
  kind: 'product',
  name: '',
  description: '',
  sku: '',
  price: null,
  wasPrice: null,
  taxRate: null,
  stock: null,
  variants: [],
  pictures: [],
  videoUrl: '',
  collectionIds: [],
  featured: false,
  state: 'draft',
});
const draftOf = (p: Product): Draft => ({
  ...p,
  variants: p.variants.map((v) => ({ ...v, key: v.id })),
});
const count = (t: string) =>
  t.trim() === '' ? null : Math.max(0, Math.min(10_000_000, Math.floor(Number(t) || 0)));

function ProductEditor({
  product,
  home,
  api,
  onClose,
  onSaved,
}: {
  product: Product | null;
  home: ShopHome;
  api: ShopApi;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { currency, taxRate, taxName } = home.settings;
  const [d, setD] = React.useState<Draft>(() => (product ? draftOf(product) : blank()));
  const [badMoney, setBadMoney] = React.useState<Record<string, boolean>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [sending, setSending] = React.useState(0);
  const first = React.useRef(JSON.stringify(d));
  const stop = React.useRef(new AbortController());
  React.useEffect(() => {
    stop.current = new AbortController();
    return () => stop.current.abort();
  }, []);
  const set = (x: Partial<Draft>) => setD((cur) => ({ ...cur, ...x }));
  const money = (key: string, ok: boolean) => setBadMoney((m) => ({ ...m, [key]: !ok }));
  const setVariant = (i: number, x: Partial<Variant>) =>
    set({ variants: d.variants.map((v, k) => (k === i ? { ...v, ...x } : v)) });
  const dirty = JSON.stringify(d) !== first.current;
  const close = () => {
    if (!dirty || window.confirm('Close without saving?')) onClose();
  };

  const addPictures = async (files: File[]) => {
    setError(null);
    for (const f of files.slice(0, PRODUCT_PICTURES - d.pictures.length)) {
      if (!(PRODUCT_PICTURE_TYPES as readonly string[]).includes(f.type)) {
        setError('Use JPEG, PNG or WebP pictures.');
        continue;
      }
      if (f.size > PRODUCT_PICTURE_BYTES) {
        setError(`${f.name} is larger than 8 MB.`);
        continue;
      }
      setSending((n) => n + 1);
      try {
        const id = await api.addPicture(f, stop.current.signal);
        const url = URL.createObjectURL(f);
        setD((cur) => ({ ...cur, pictures: [...cur.pictures, { id, url }] }));
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError(shopError(e));
      } finally {
        setSending((n) => n - 1);
      }
    }
  };

  const save = async (state: ProductState) => {
    if (Object.values(badMoney).some(Boolean) || d.price === null)
      return setError('Enter the price as a number, for example 499 or 499.50.');
    const body = {
      ...d,
      state,
      price: d.price,
      pictures: d.pictures.map((p) => p.id),
      variants: d.variants.map(({ key: _, ...v }) => v),
      seen: product
        ? { '': product.stock, ...Object.fromEntries(product.variants.map((v) => [v.id, v.stock])) }
        : {},
    };
    const ok = ProductSaveSchema.safeParse(body);
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      await api.saveProduct(product?.id ?? null, ok.data);
      onSaved();
    } catch (e) {
      setError(shopError(e));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent
        title={product ? 'Edit' : 'Add to the catalogue'}
        description={`Prices are in ${currency}.`}
        className="max-h-[92dvh] w-[min(768px,calc(100vw-2rem))]"
      >
        <div className="space-y-4" data-testid="product-editor">
          <div className="flex gap-1.5" role="group" aria-label="What is it">
            <Chip on={d.kind === 'product'} onClick={() => set({ kind: 'product' })}>
              Product
            </Chip>
            <Chip on={d.kind === 'service'} onClick={() => set({ kind: 'service', stock: null })}>
              Service
            </Chip>
          </div>

          <div>
            <p className="mb-1.5 text-label text-text">Pictures</p>
            <ul className="flex flex-wrap gap-2">
              {d.pictures.map((p, i) => (
                <li key={p.id} className="relative">
                  <ProductPicture
                    url={p.url}
                    className={cn('size-20', !i && 'ring-2 ring-accent')}
                  />
                  <button
                    type="button"
                    aria-label={`Remove picture ${i + 1}`}
                    className="absolute -end-1.5 -top-1.5 grid size-6 place-items-center rounded-full border border-border bg-surface text-text shadow"
                    onClick={() => set({ pictures: d.pictures.filter((x) => x.id !== p.id) })}
                  >
                    <X className="size-3.5" />
                  </button>
                  {i ? (
                    <button
                      type="button"
                      className="absolute inset-x-1 bottom-1 rounded bg-black/65 py-0.5 text-[11px] text-white"
                      onClick={() =>
                        set({ pictures: [p, ...d.pictures.filter((x) => x.id !== p.id)] })
                      }
                    >
                      Make first
                    </button>
                  ) : null}
                </li>
              ))}
              {d.pictures.length < PRODUCT_PICTURES ? (
                <li>
                  <label className="grid size-20 cursor-pointer place-items-center rounded-lg border border-dashed border-border text-text-subtle focus-within:border-accent hover:border-accent hover:text-accent">
                    {sending ? (
                      <span className="text-meta">Sending…</span>
                    ) : (
                      <ImagePlus className="size-5" />
                    )}
                    <input
                      type="file"
                      className="sr-only"
                      accept={PRODUCT_PICTURE_TYPES.join(',')}
                      multiple
                      aria-label="Add pictures"
                      onChange={(e) => {
                        const files = [...(e.target.files ?? [])];
                        e.target.value = '';
                        void addPictures(files);
                      }}
                    />
                  </label>
                </li>
              ) : null}
            </ul>
            <p className="mt-1.5 text-meta text-text-subtle">
              Up to {PRODUCT_PICTURES}, each up to 8 MB. The first one is on the card.
            </p>
            {d.pictures.some((p) => !p.url) ? (
              <p className="mt-1 text-meta text-warning">
                A picture without a preview is held by the safety check. Customers don’t see it
                until an admin lets it through; you can also use another one.
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="p-name">
              <Input
                id="p-name"
                value={d.name}
                maxLength={120}
                onChange={(e) => set({ name: e.target.value })}
              />
            </Field>
            <Field label="SKU" htmlFor="p-sku" hint="Only your team sees it.">
              <Input
                id="p-sku"
                value={d.sku}
                maxLength={60}
                onChange={(e) => set({ sku: e.target.value })}
              />
            </Field>
            <Field label="Price" htmlFor="p-price">
              <MoneyInput
                id="p-price"
                value={d.price}
                currency={currency}
                onChange={(v, ok) => (set({ price: v }), money('price', ok))}
              />
            </Field>
            <Field
              label="Price before the discount"
              htmlFor="p-was"
              hint="Optional. Shown struck through."
            >
              <MoneyInput
                id="p-was"
                value={d.wasPrice ?? null}
                currency={currency}
                onChange={(v, ok) => (set({ wasPrice: v }), money('was', ok))}
              />
            </Field>
            {d.kind === 'product' && !d.variants.length ? (
              <Field label="In stock" htmlFor="p-stock" hint="Empty: not counted, never sold out.">
                <Input
                  id="p-stock"
                  type="number"
                  min={0}
                  value={d.stock ?? ''}
                  onChange={(e) => set({ stock: count(e.target.value) })}
                />
              </Field>
            ) : null}
            <Field
              label={`${taxName || 'Tax'} %`}
              htmlFor="p-tax"
              hint={`Empty: ${taxRate}%, as in the settings.`}
            >
              <Input
                id="p-tax"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={d.taxRate ?? ''}
                onChange={(e) =>
                  set({ taxRate: e.target.value === '' ? null : Number(e.target.value) })
                }
              />
            </Field>
          </div>

          <Field label="Description" htmlFor="p-desc">
            <Textarea
              id="p-desc"
              rows={4}
              maxLength={4000}
              value={d.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>

          <div className="space-y-2 rounded-xl border border-border p-3">
            <div className="flex items-center gap-2">
              <p className="flex-1 text-label text-text">Choices, like sizes or colours</p>
              <Button
                size="sm"
                variant="secondary"
                disabled={d.variants.length >= 50}
                onClick={() =>
                  set({
                    variants: [
                      ...d.variants,
                      { key: crypto.randomUUID(), name: '', sku: '', price: null, stock: null },
                    ],
                  })
                }
              >
                <Plus /> Add a choice
              </Button>
            </div>
            {d.variants.map((v, i) => (
              <div
                key={v.key}
                className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[2fr_1.2fr_1fr_1fr_auto]"
              >
                <Input
                  aria-label={`Choice ${i + 1}`}
                  placeholder="Large, blue"
                  value={v.name}
                  maxLength={60}
                  onChange={(e) => setVariant(i, { name: e.target.value })}
                />
                <Input
                  aria-label={`SKU of choice ${i + 1}`}
                  placeholder="SKU"
                  value={v.sku}
                  maxLength={60}
                  onChange={(e) => setVariant(i, { sku: e.target.value })}
                />
                <MoneyInput
                  id={`v-price-${v.key}`}
                  aria-label={`Price of choice ${i + 1}`}
                  placeholder={d.price !== null ? fromMinor(d.price, currency) : 'Price'}
                  value={v.price}
                  currency={currency}
                  onChange={(n, ok) => (setVariant(i, { price: n }), money(v.key, ok))}
                />
                <Input
                  aria-label={`Stock of choice ${i + 1}`}
                  placeholder="Stock"
                  type="number"
                  min={0}
                  value={v.stock ?? ''}
                  onChange={(e) => setVariant(i, { stock: count(e.target.value) })}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove choice ${i + 1}`}
                  onClick={() => {
                    set({ variants: d.variants.filter((_, k) => k !== i) });
                    money(v.key, true);
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <p className="text-meta text-text-subtle">
              A price left empty is the price above; a stock left empty is not counted.
            </p>
          </div>

          <Field label="Video link" htmlFor="p-video" hint="Optional, for example from YouTube.">
            <Input
              id="p-video"
              value={d.videoUrl}
              placeholder="https://"
              maxLength={500}
              onChange={(e) => set({ videoUrl: e.target.value })}
            />
          </Field>

          {home.collections.length ? (
            <div>
              <p className="mb-1.5 text-label text-text">Collections</p>
              <div className="flex flex-wrap gap-1.5">
                {home.collections.map((c) => {
                  const on = !!d.collectionIds?.includes(c.id);
                  return (
                    <Chip
                      key={c.id}
                      on={on}
                      onClick={() =>
                        set({
                          collectionIds: on
                            ? d.collectionIds!.filter((x) => x !== c.id)
                            : [...(d.collectionIds ?? []), c.id],
                        })
                      }
                    >
                      {c.name}
                    </Chip>
                  );
                })}
              </div>
            </div>
          ) : null}

          <label className="flex items-center gap-2 text-label text-text">
            <Switch
              checked={!!d.featured}
              onChange={(v) => set({ featured: v })}
              label="Featured"
            />
            Featured: shown first in the shop
          </label>
          {error ? <Problem text={error} /> : null}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            {product ? (
              <SureButton
                sure="Delete it for good?"
                onSure={() =>
                  void api.deleteProduct(product.id).then(onSaved, (e) => setError(shopError(e)))
                }
              >
                <Trash2 /> Delete
              </SureButton>
            ) : null}
            <span className="flex-1" />
            <Button
              variant="secondary"
              disabled={busy || sending > 0}
              onClick={() => void save(product?.state === 'live' ? 'hidden' : (d.state ?? 'draft'))}
            >
              {product?.state === 'live'
                ? 'Save and hide'
                : d.state === 'hidden'
                  ? 'Save, keep hidden'
                  : 'Save as draft'}
            </Button>
            <Button disabled={busy || sending > 0} onClick={() => void save('live')}>
              {product?.state === 'live' ? 'Save' : 'Put in the shop'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── coupons ──────────────────────────────────────────────────────────────

function Coupons({
  home,
  api,
  onChanged,
}: {
  home: ShopHome;
  api: ShopApi;
  onChanged: () => void;
}) {
  const [editing, setEditing] = React.useState<Coupon | 'new' | null>(null);
  const { currency } = home.settings;
  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <p className="flex-1 text-meta text-text-muted">
          Codes customers type in the cart. A cancelled order gives its use back.
        </p>
        {home.canManage ? (
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus /> Add a coupon
          </Button>
        ) : null}
      </div>
      {!home.coupons.length ? (
        <StateView
          state="empty"
          title="No coupons"
          description={
            home.canManage
              ? 'Make a code with a percentage or an amount off.'
              : 'A Business manager can add them.'
          }
        />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {home.coupons.map((c) => {
            const over = !!c.endsAt && Date.parse(c.endsAt) < Date.now();
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 p-3">
                <code className="rounded bg-surface-sunken px-2 py-1 font-mono text-label text-text">
                  {c.code}
                </code>
                <span className="min-w-0 flex-1 text-label text-text">
                  {c.kind === 'percent' ? `${c.value}% off` : `${shopMoney(c.value, currency)} off`}
                  <span className="block text-meta text-text-subtle">
                    {[
                      c.minimum ? `from ${shopMoney(c.minimum, currency)}` : '',
                      `used ${c.used}${c.maxUses !== null ? ` of ${c.maxUses}` : ''} times`,
                      c.endsAt ? `until ${new Date(c.endsAt).toLocaleString()}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <Badge tone={c.active && !over ? 'success' : 'neutral'}>
                  {over ? 'Ended' : c.active ? 'On' : 'Off'}
                </Badge>
                {home.canManage ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Edit ${c.code}`}
                    onClick={() => setEditing(c)}
                  >
                    <Pencil />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {editing ? (
        <CouponDialog
          coupon={editing === 'new' ? null : editing}
          currency={currency}
          api={api}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            onChanged();
          }}
        />
      ) : null}
    </>
  );
}

const localTime = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
function CouponDialog({
  coupon,
  currency,
  api,
  onClose,
  onDone,
}: {
  coupon: Coupon | null;
  currency: string;
  api: ShopApi;
  onClose: () => void;
  onDone: () => void;
}) {
  const [d, setD] = React.useState(() => ({
    code: coupon?.code ?? '',
    kind: coupon?.kind ?? ('percent' as const),
    value: coupon?.value ?? (10 as number | null),
    minimum: coupon?.minimum ?? 0,
    maxUses: coupon?.maxUses ?? (null as number | null),
    endsAt: coupon?.endsAt ? localTime(coupon.endsAt) : '',
    active: coupon?.active ?? true,
  }));
  const [ok, setOk] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const set = (x: Partial<typeof d>) => setD({ ...d, ...x });
  const save = async () => {
    const r = CouponSchema.safeParse({
      ...d,
      value: d.value ?? 0,
      endsAt: d.endsAt ? new Date(d.endsAt).toISOString() : null,
    });
    if (!r.success || !ok) return setError(r.error?.issues[0]!.message ?? 'Check the amounts.');
    try {
      await api.saveCoupon(coupon?.id ?? null, r.data);
      onDone();
    } catch (e) {
      setError(shopError(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={coupon ? `Coupon ${coupon.code}` : 'Add a coupon'}
        description="Taken off the goods, not the delivery."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Code" htmlFor="c-code">
            <Input
              id="c-code"
              value={d.code}
              maxLength={24}
              placeholder="DIWALI10"
              onChange={(e) => set({ code: e.target.value.toUpperCase() })}
            />
          </Field>
          <Field label="Kind" htmlFor="c-kind">
            <select
              id="c-kind"
              className={selectClass}
              value={d.kind}
              onChange={(e) => set({ kind: e.target.value as 'percent' | 'amount', value: null })}
            >
              <option value="percent">Percent off</option>
              <option value="amount">Amount off</option>
            </select>
          </Field>
          <Field label={d.kind === 'percent' ? 'Percent' : `Amount (${currency})`} htmlFor="c-val">
            {d.kind === 'percent' ? (
              <Input
                id="c-val"
                type="number"
                min={1}
                max={100}
                value={d.value ?? ''}
                onChange={(e) =>
                  set({ value: e.target.value === '' ? null : Number(e.target.value) })
                }
              />
            ) : (
              <MoneyInput
                id="c-val"
                value={d.value}
                currency={currency}
                onChange={(v, good) => (set({ value: v }), setOk(good))}
              />
            )}
          </Field>
          <Field label="Order from" htmlFor="c-min" hint="Goods for at least this much.">
            <MoneyInput
              id="c-min"
              value={d.minimum || null}
              currency={currency}
              empty={0}
              onChange={(v, good) => (set({ minimum: v ?? 0 }), setOk(good))}
            />
          </Field>
          <Field label="How many times" htmlFor="c-max" hint="Empty: as often as they like.">
            <Input
              id="c-max"
              type="number"
              min={1}
              value={d.maxUses ?? ''}
              onChange={(e) =>
                set({
                  maxUses: e.target.value === '' ? null : Math.max(1, Math.floor(+e.target.value)),
                })
              }
            />
          </Field>
          <Field label="Until" htmlFor="c-end" hint="Empty: no end.">
            <Input
              id="c-end"
              type="datetime-local"
              value={d.endsAt}
              onChange={(e) => set({ endsAt: e.target.value })}
            />
          </Field>
        </div>
        <label className="mt-3 flex items-center gap-2 text-label text-text">
          <Switch checked={d.active} onChange={(v) => set({ active: v })} label="Coupon is on" />
          Customers can use it
        </label>
        {error ? <Problem text={error} /> : null}
        <div className="mt-4 flex items-center justify-end gap-2">
          {coupon ? (
            <SureButton
              sure="Delete this coupon?"
              onSure={() =>
                void api.deleteCoupon(coupon.id).then(onDone, (e) => setError(shopError(e)))
              }
            >
              Delete
            </SureButton>
          ) : null}
          <span className="flex-1" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()}>Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── settings ─────────────────────────────────────────────────────────────

const RECEIVE_LABELS = { delivery: 'Delivery', pickup: 'Pick up' } as const;

function Settings({
  home,
  onSave,
  onCopy,
  onOpenIntegrations,
}: {
  home: ShopHome;
  onSave: (s: ShopSettings) => Promise<void>;
  onCopy: (text: string, what: string) => void;
  onOpenIntegrations?: () => void;
}) {
  const [d, setD] = React.useState(home.settings);
  const [bad, setBad] = React.useState<Record<string, boolean>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const base = React.useRef(JSON.stringify(d));
  // Changed on another device: follow it, unless this form has changes of its own.
  React.useEffect(() => {
    setD((mine) => (JSON.stringify(mine) === base.current ? home.settings : mine));
    base.current = JSON.stringify(home.settings);
  }, [home.settings]);
  const dirty = JSON.stringify(d) !== JSON.stringify(home.settings);
  const set = (x: Partial<ShopSettings>) => setD((cur) => ({ ...cur, ...x }));
  const flip = <T extends string>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  const canOnline = home.onlineAllowed && home.gateways.length > 0;
  const money = (key: 'deliveryFee' | 'minimumOrder' | 'freeDeliveryFrom', empty: 0 | null) => (
    <MoneyInput
      key={d.currency}
      id={`s-${key}`}
      value={d[key] || null}
      currency={d.currency}
      empty={empty}
      onChange={(v, ok) => {
        set({ [key]: v ?? empty });
        setBad((b) => ({ ...b, [key]: !ok }));
      }}
    />
  );
  const save = async (x: Partial<ShopSettings> = {}) => {
    const ok = ShopSettingsSchema.safeParse({ ...d, ...x });
    if (!ok.success || Object.values(bad).some(Boolean))
      return setError(ok.error?.issues[0]!.message ?? 'Check the amounts.');
    setBusy(true);
    setError(null);
    try {
      await onSave(ok.data);
      setD(ok.data);
    } catch (e) {
      setError(shopError(e));
    } finally {
      setBusy(false);
    }
  };
  const origin = home.url.split('/shop/')[0];
  return (
    <fieldset disabled={!home.canManage} className="grid items-start gap-4 lg:grid-cols-2">
      {!home.canManage ? (
        <p className="text-meta text-text-muted lg:col-span-2">
          Only a Business manager can change the shop.
        </p>
      ) : null}
      <Card title="The page">
        <label className="flex items-center gap-2 text-label text-text">
          <Switch checked={d.open} onChange={(v) => set({ open: v })} label="Shop is open" />
          {d.open ? 'Open: anybody with the link can see it' : 'Closed: only your team sees it'}
        </label>
        <Field label="Address" htmlFor="s-slug" hint={`${origin}/shop/${d.slug}`}>
          <Input
            id="s-slug"
            value={d.slug}
            maxLength={40}
            onChange={(e) => set({ slug: e.target.value.toLowerCase() })}
          />
        </Field>
        <Field label="Title" htmlFor="s-title" hint="Empty: your business name.">
          <Input
            id="s-title"
            value={d.title}
            maxLength={80}
            onChange={(e) => set({ title: e.target.value })}
          />
        </Field>
        <Field label="Welcome text" htmlFor="s-intro">
          <Textarea
            id="s-intro"
            rows={2}
            maxLength={400}
            value={d.intro}
            onChange={(e) => set({ intro: e.target.value })}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Colour">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${c}`}
              aria-pressed={d.color.toLowerCase() === c.toLowerCase()}
              onClick={() => set({ color: c })}
              className={cn(
                'size-8 rounded-full ring-offset-2 ring-offset-surface',
                d.color.toLowerCase() === c.toLowerCase() && 'ring-2 ring-accent',
              )}
              style={{ background: c }}
            />
          ))}
          <input
            type="color"
            aria-label="Another colour"
            value={d.color}
            onChange={(e) => set({ color: e.target.value })}
            className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent"
          />
        </div>
        <p className="text-meta text-text-subtle">
          Logo, address, phone and email come from your Business profile and branding.
        </p>
      </Card>

      <Card title="Ordering">
        <label className="flex items-center gap-2 text-label text-text">
          <Switch
            checked={d.ordering}
            onChange={(v) => set({ ordering: v })}
            label="Customers can order"
          />
          {d.ordering ? 'Customers can order' : 'Only to look at and ask about'}
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="How they get it">
          {RECEIVE_WAYS.map((r) => (
            <Chip
              key={r}
              on={d.receive.includes(r)}
              onClick={() => set({ receive: flip(d.receive, r) })}
            >
              {RECEIVE_LABELS[r]}
            </Chip>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Delivery costs" htmlFor="s-deliveryFee" hint="Empty: free.">
            {money('deliveryFee', 0)}
          </Field>
          <Field label="Free delivery from" htmlFor="s-freeDeliveryFrom" hint="Empty: never.">
            {money('freeDeliveryFrom', null)}
          </Field>
          <Field label="Smallest order" htmlFor="s-minimumOrder" hint="Empty: any amount.">
            {money('minimumOrder', 0)}
          </Field>
          <Field label="Days to ask for a return" htmlFor="s-ret" hint="0: no returns.">
            <Input
              id="s-ret"
              type="number"
              min={0}
              max={365}
              value={d.returnDays}
              onChange={(e) => set({ returnDays: Math.floor(+e.target.value || 0) })}
            />
          </Field>
        </div>
        <Field label="Terms and return rules" htmlFor="s-terms">
          <Textarea
            id="s-terms"
            rows={3}
            maxLength={4000}
            value={d.terms}
            onChange={(e) => set({ terms: e.target.value })}
          />
        </Field>
      </Card>

      <Card title="Being paid">
        {PAY_METHODS.map((m) => {
          const off = m === 'online' && !canOnline;
          return (
            <label key={m} className="flex items-start gap-2 text-label text-text">
              <Switch
                checked={d.pay.includes(m)}
                disabled={off && !d.pay.includes(m)}
                onChange={() => set({ pay: flip(d.pay, m) })}
                label={PAY_METHOD_LABELS[m]}
              />
              <span>
                {PAY_METHOD_LABELS[m]}
                {m === 'online' ? (
                  <span className="block text-meta text-text-muted">
                    {!home.onlineAllowed
                      ? 'SampConnect switched this off for your workspace.'
                      : home.gateways.length
                        ? `Into your own ${PAY_GATEWAY_LABELS[home.gateways[0]!]} account.`
                        : 'Connect your own Razorpay or Stripe account first.'}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
        {home.onlineAllowed && !home.gateways.length && onOpenIntegrations ? (
          <Button size="sm" variant="secondary" type="button" onClick={onOpenIntegrations}>
            Open Integrations
          </Button>
        ) : null}
        {home.gateways.map((g) => {
          const hook = `${origin}/api/v1/shop-payments/${g}/${home.id}`;
          return (
            <div key={g} className="rounded-lg bg-surface-sunken p-3 text-meta text-text-muted">
              Optional: add this webhook address in {PAY_GATEWAY_LABELS[g]}, and payments show at
              once. Without it SampConnect asks every few minutes.
              <span className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all font-mono text-text">{hook}</code>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() => onCopy(hook, 'Webhook address')}
                >
                  <Copy /> Copy
                </Button>
              </span>
            </div>
          );
        })}
        {d.pay.includes('transfer') ? (
          <Field
            label="Where to transfer the money"
            htmlFor="s-transfer"
            hint="Customers see it after ordering."
          >
            <Textarea
              id="s-transfer"
              rows={2}
              maxLength={600}
              placeholder="UPI: shop@bank, or bank account and IFSC"
              value={d.transferText}
              onChange={(e) => set({ transferText: e.target.value })}
            />
          </Field>
        ) : null}
        {d.pay.includes('online') ? (
          <Field
            label="Cancel unpaid online orders after (hours)"
            htmlFor="s-cancel"
            hint="Their stock goes back. 0: never."
          >
            <Input
              id="s-cancel"
              type="number"
              min={0}
              max={720}
              value={d.cancelUnpaidAfter}
              onChange={(e) => set({ cancelUnpaidAfter: Math.floor(+e.target.value || 0) })}
            />
          </Field>
        ) : null}
      </Card>

      <Card title="Currency and tax">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Currency" htmlFor="s-cur">
            <select
              id="s-cur"
              className={selectClass}
              value={d.currency}
              onChange={(e) => set({ currency: e.target.value as ShopSettings['currency'] })}
            >
              {SHOP_CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Name of the tax" htmlFor="s-taxname">
            <Input
              id="s-taxname"
              value={d.taxName}
              maxLength={20}
              placeholder="GST"
              onChange={(e) => set({ taxName: e.target.value })}
            />
          </Field>
          <Field label="Rate %" htmlFor="s-rate" hint="A product can have its own.">
            <Input
              id="s-rate"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={d.taxRate}
              onChange={(e) => set({ taxRate: Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="Tax number" htmlFor="s-taxno" hint="Printed on invoices.">
            <Input
              id="s-taxno"
              value={d.taxNumber}
              maxLength={40}
              placeholder="GSTIN"
              onChange={(e) => set({ taxNumber: e.target.value })}
            />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-label text-text">
          <Switch
            checked={d.taxIncluded}
            onChange={(v) => set({ taxIncluded: v })}
            label="Prices include the tax"
          />
          {d.taxIncluded ? 'Prices include the tax' : 'The tax is added to the prices'}
        </label>
      </Card>

      {home.canManage ? (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-bg/90 py-3 backdrop-blur lg:col-span-2">
          {error ? (
            <p role="alert" className="flex-1 text-label text-danger">
              {error}
            </p>
          ) : null}
          {!home.settings.open && !d.open ? (
            <Button type="button" disabled={busy} onClick={() => void save({ open: true })}>
              Save and open the shop
            </Button>
          ) : null}
          <Button
            type="button"
            variant={!home.settings.open && !d.open ? 'secondary' : 'primary'}
            disabled={!dirty || busy}
            onClick={() => void save()}
          >
            Save
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}
