import { z } from 'zod';
import { formatMoney } from './billing.js';

/**
 * Business → Catalogue and Orders (docs/shop.md): the products and services of a business, its
 * shop page that anybody with the link can open, and the orders that come from it. Amounts are
 * whole numbers in the smallest unit of the currency (paise, cents); the server works out every
 * price again, a browser only shows them.
 */

export const SHOP_SLUG = /^(?!order$)[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export const SHOP_CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'AED',
  'SGD',
  'AUD',
  'CAD',
  'BRL',
  'IDR',
  'MYR',
  'NGN',
  'ZAR',
  'SAR',
  'NPR',
  'LKR',
  'BDT',
  'PHP',
  'THB',
  'JPY',
] as const;
/** Digits after the point: 2 for rupees, 0 for yen. */
export const currencyDigits = (currency: string): number =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
export const shopMoney = (minor: number, currency: string) =>
  formatMoney(minor, currency.toLowerCase(), currency === 'INR' ? 'en-IN' : undefined);
/** "499.50" as 49950, or null when it is not an amount. */
export function toMinor(text: string, currency: string): number | null {
  const t = text.replace(/[,\s]/g, '');
  if (!/^\d{1,9}(\.\d+)?$/.test(t)) return null;
  const [whole, part = ''] = t.split('.') as [string, string?];
  const d = currencyDigits(currency);
  if (part.replace(/0+$/, '').length > d) return null;
  return Number(whole) * 10 ** d + Number(part.slice(0, d).padEnd(d, '0') || 0);
}
export const fromMinor = (minor: number, currency: string) => {
  const d = currencyDigits(currency);
  return (minor / 10 ** d).toFixed(minor % 10 ** d ? d : 0);
};

const amount = z.number().int().min(0).max(1_000_000_000);
const rate = z.number().min(0).max(100).multipleOf(0.01);
const id = z.string().min(1).max(64);
const words = (max: number) => z.string().trim().max(max).default('');

// ─── the shop ─────────────────────────────────────────────────────────────

export const PAY_METHODS = ['online', 'transfer', 'on_delivery'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = {
  online: 'Pay online',
  transfer: 'Bank transfer or UPI',
  on_delivery: 'Pay when you get it',
};
export const RECEIVE_WAYS = ['delivery', 'pickup'] as const;
export type ReceiveWay = (typeof RECEIVE_WAYS)[number];

export const ShopSettingsSchema = z.object({
  /** The page answers at /shop/<slug>. */
  slug: z.string().trim().toLowerCase().regex(SHOP_SLUG, 'Use 3 to 40 letters, numbers and dashes'),
  open: z.boolean().default(false),
  title: words(80),
  intro: words(400),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#0F6B4F'),
  currency: z.enum(SHOP_CURRENCIES).default('INR'),
  /** false: a catalogue to look at and ask about, nothing can be ordered. */
  ordering: z.boolean().default(true),
  receive: z.array(z.enum(RECEIVE_WAYS)).min(1, 'Pick delivery or pick up').max(2).default(['delivery']), // prettier-ignore
  deliveryFee: amount.default(0),
  /** Free delivery from this amount of goods. */
  freeDeliveryFrom: amount.nullable().default(null),
  minimumOrder: amount.default(0),
  pay: z.array(z.enum(PAY_METHODS)).min(1, 'Pick at least one way to pay').max(3).default(['on_delivery']), // prettier-ignore
  /** Shown after ordering with "Bank transfer or UPI". */
  transferText: words(600),
  taxName: words(20),
  taxRate: rate.default(0),
  /** Prices already hold the tax. */
  taxIncluded: z.boolean().default(true),
  /** GSTIN, VAT number: printed on invoices. */
  taxNumber: words(40),
  /** Days after it was completed that a return can be asked for. 0 = no returns. */
  returnDays: z.number().int().min(0).max(365).default(7),
  terms: words(4000),
  /** Orders to pay online that nobody paid are cancelled after these hours (stock goes back). 0 = never. */
  cancelUnpaidAfter: z.number().int().min(0).max(720).default(48),
});
export type ShopSettings = z.output<typeof ShopSettingsSchema>;
export type ShopSettingsInput = z.input<typeof ShopSettingsSchema>;

export const ShopCollectionsSchema = z.object({
  collections: z
    .array(z.object({ id: id.optional(), name: z.string().trim().min(1).max(60) }))
    .max(60),
});
export interface ShopCollection {
  id: string;
  name: string;
}

export const PRODUCT_KINDS = ['product', 'service'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];
export const PRODUCT_STATES = ['draft', 'live', 'hidden'] as const;
export type ProductState = (typeof PRODUCT_STATES)[number];
export const PRODUCT_STATE_LABELS: Record<ProductState, string> = {
  draft: 'Draft',
  live: 'In the shop',
  hidden: 'Hidden',
};
export const PRODUCT_PICTURES = 8;
export const PRODUCT_PICTURE_BYTES = 8 * 1024 * 1024;
export const PRODUCT_PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const ProductVariantSchema = z.object({
  id: id.optional(),
  /** "Large, blue". */
  name: z.string().trim().min(1, 'Name each choice').max(60),
  sku: words(60),
  /** null = the price of the product. */
  price: amount.nullable().default(null),
  /** null = not counted. */
  stock: z.number().int().min(0).max(10_000_000).nullable().default(null),
});

export const ProductSchema = z.object({
  kind: z.enum(PRODUCT_KINDS).default('product'),
  name: z.string().trim().min(1, 'Enter a name').max(120),
  description: words(4000),
  sku: words(60),
  price: amount,
  /** The price before a discount, shown struck through. */
  wasPrice: amount.nullable().default(null),
  /** null = the shop's own rate. */
  taxRate: rate.nullable().default(null),
  stock: z.number().int().min(0).max(10_000_000).nullable().default(null),
  variants: z.array(ProductVariantSchema).max(50).default([]),
  /** Uploaded pictures (POST /pictures), the first one is on the card. */
  pictures: z.array(id).max(PRODUCT_PICTURES).default([]),
  /** A video on YouTube, Vimeo or the business's site: opened as a link. */
  videoUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === '' || /^https:\/\/\S+\.\S+/.test(v), 'Start the video link with https://')
    .default(''),
  collectionIds: z.array(id).max(20).default([]),
  featured: z.boolean().default(false),
  state: z.enum(PRODUCT_STATES).default('draft'),
});
/**
 * `seen`: the stock the form showed ('' = the product, else the choice). A number nobody changed is
 * left alone, so what was sold while the form was open still counts.
 */
export const ProductSaveSchema = ProductSchema.extend({
  seen: z.record(z.string().max(64), z.number().int().nullable()).default({}),
});
export type ProductInput = z.input<typeof ProductSaveSchema>;
/** One change without sending the whole product (stock and state from the list and the phone). */
export const ProductPatchSchema = z
  .object({
    state: z.enum(PRODUCT_STATES),
    featured: z.boolean(),
    price: amount,
    /** Sets the number; `variantId` for one choice. */
    stock: z.object({
      variantId: id.nullable().default(null),
      count: z.number().int().min(0).max(10_000_000).nullable(),
    }),
  })
  .partial();

export interface ProductPicture {
  id: string;
  url: string;
}
export interface ProductVariant {
  id: string;
  name: string;
  sku: string;
  price: number | null;
  stock: number | null;
}
export interface Product extends Omit<z.output<typeof ProductSchema>, 'pictures' | 'variants'> {
  id: string;
  variants: ProductVariant[];
  pictures: ProductPicture[];
  url: string;
  sold: number;
  createdAt: string;
  updatedAt: string;
}

export const COUPON_CODE = /^[A-Z0-9][A-Z0-9-]{2,23}$/;
export const CouponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(COUPON_CODE, 'Use 3 to 24 letters, numbers and dashes'),
    kind: z.enum(['percent', 'amount']),
    value: z.number().min(0.01).max(1_000_000_000),
    /** Goods for at least this much. */
    minimum: amount.default(0),
    maxUses: z.number().int().min(1).max(10_000_000).nullable().default(null),
    endsAt: z.iso.datetime().nullable().default(null),
    active: z.boolean().default(true),
  })
  .superRefine((c, ctx) => {
    if (c.kind === 'percent' && c.value > 100)
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'At most 100%' });
    if (c.kind === 'amount' && !Number.isInteger(c.value))
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'Enter an amount' });
  });
export interface Coupon extends z.output<typeof CouponSchema> {
  id: string;
  used: number;
}

export interface ShopHome {
  id: string;
  settings: ShopSettings;
  /** false until the settings were saved once. */
  ready: boolean;
  url: string;
  collections: ShopCollection[];
  products: Product[];
  coupons: Coupon[];
  maxProducts: number | null;
  /** SampConnect lets this workspace take payments online. */
  onlineAllowed: boolean;
  /** Payment services the owner connected (Settings → Integrations). */
  gateways: PayGateway[];
  canManage: boolean;
}

// ─── what a customer sees ─────────────────────────────────────────────────

export interface PublicVariant {
  id: string;
  name: string;
  price: number;
  available: boolean;
  /** Only told when few are left. */
  left: number | null;
}
export interface PublicProduct {
  id: string;
  kind: ProductKind;
  name: string;
  description: string;
  price: number;
  wasPrice: number | null;
  variants: PublicVariant[];
  available: boolean;
  left: number | null;
  pictures: string[];
  videoUrl: string;
  collectionIds: string[];
  featured: boolean;
  isNew: boolean;
}
export interface PublicShop {
  slug: string;
  name: string;
  title: string;
  intro: string;
  color: string;
  logo: string | null;
  currency: string;
  ordering: boolean;
  receive: ReceiveWay[];
  pay: PayMethod[];
  deliveryFee: number;
  freeDeliveryFrom: number | null;
  minimumOrder: number;
  returnDays: number;
  taxName: string;
  terms: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  /** Where "Ask about it" goes: the business's own chat, when it has one. */
  chatUrl: string | null;
  collections: ShopCollection[];
  products: PublicProduct[];
}

/** Stock below this is told as "Only 3 left". */
export const LOW_STOCK = 5;
export const NEW_PRODUCT_DAYS = 14;

// ─── orders ───────────────────────────────────────────────────────────────

export const CartLineSchema = z.object({
  productId: id,
  variantId: id.nullable().default(null),
  qty: z.number().int().min(1).max(999),
});
const cart = {
  lines: z.array(CartLineSchema).min(1, 'The cart is empty').max(50),
  receive: z.enum(RECEIVE_WAYS).default('delivery'),
  coupon: z.string().trim().toUpperCase().max(24).default(''),
};
export const QuoteSchema = z.object(cart);

const customer = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120),
  email: z
    .union([z.literal(''), z.email('Enter a valid email').max(254)])
    .default('')
    .transform((v) => v.toLowerCase()),
  phone: z
    .string()
    .trim()
    .max(32)
    .refine((v) => v === '' || /^[+\d][\d\s().-]{4,}$/.test(v), 'Enter a valid phone number')
    .default(''),
  address: words(500),
});
export const PlaceOrderSchema = z
  .object({
    ...cart,
    /** Made by the browser: pressing twice makes one order. */
    key: z.uuid(),
    customer,
    pay: z.enum(PAY_METHODS),
    note: words(1000),
    /** The member who sent them (docs/loyalty.md). */
    ref: z.string().trim().max(12).default(''),
    /** What the page showed; a price that changed meanwhile is told, never charged unseen. */
    expectedTotal: amount,
  })
  .superRefine((o, ctx) => {
    if (!o.customer.email && !o.customer.phone)
      ctx.addIssue({
        code: 'custom',
        path: ['customer', 'email'],
        message: 'Enter an email or a phone number',
      });
    if (o.receive === 'delivery' && o.customer.address.length < 5)
      ctx.addIssue({
        code: 'custom',
        path: ['customer', 'address'],
        message: 'Enter the delivery address',
      });
  });
export type PlaceOrderInput = z.input<typeof PlaceOrderSchema>;

/** The team writes an order down: from a chat, a call or the counter. */
export const TeamOrderSchema = z.object({
  ...cart,
  key: z.uuid(),
  customer,
  contactId: id.nullable().default(null),
  pay: z.enum(PAY_METHODS),
  note: words(1000),
  /** Taken off by hand. */
  discount: amount.default(0),
});

export const ORDER_STATUSES = [
  'new',
  'confirmed',
  'preparing',
  'on_the_way',
  'ready',
  'completed',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'New',
  confirmed: 'Confirmed',
  preparing: 'Being prepared',
  on_the_way: 'On the way',
  ready: 'Ready to pick up',
  completed: 'Completed',
  cancelled: 'Cancelled',
};
/** Still something to do for the team. */
export const OPEN_ORDER_STATUSES: readonly OrderStatus[] = [
  'new',
  'confirmed',
  'preparing',
  'on_the_way',
  'ready',
];
/** Where an order can go from here. Finished and cancelled orders stay what they are. */
export function nextOrderStatuses(from: OrderStatus, receive: ReceiveWay): OrderStatus[] {
  if (from === 'completed' || from === 'cancelled') return [];
  return ORDER_STATUSES.filter(
    (s) => s !== from && s !== 'new' && s !== (receive === 'delivery' ? 'ready' : 'on_the_way'),
  );
}

export const PAYMENT_STATES = ['unpaid', 'part_paid', 'paid', 'part_refunded', 'refunded'] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];
export const PAYMENT_STATE_LABELS: Record<PaymentState, string> = {
  unpaid: 'Not paid',
  part_paid: 'Partly paid',
  paid: 'Paid',
  part_refunded: 'Partly refunded',
  refunded: 'Refunded',
};
export function paymentState(total: number, paid: number, refunded: number): PaymentState {
  if (refunded > 0) return refunded >= paid ? 'refunded' : 'part_refunded';
  if (paid >= total) return 'paid';
  return paid > 0 ? 'part_paid' : 'unpaid';
}

export const RETURN_STATES = ['asked', 'accepted', 'refused', 'received'] as const;
export type ReturnState = (typeof RETURN_STATES)[number];
export const RETURN_STATE_LABELS: Record<ReturnState, string> = {
  asked: 'Return asked',
  accepted: 'Return accepted',
  refused: 'Return refused',
  received: 'Return received',
};

export const PAY_GATEWAYS = ['razorpay', 'stripe'] as const;
export type PayGateway = (typeof PAY_GATEWAYS)[number];
export const PAY_GATEWAY_LABELS: Record<PayGateway, string> = {
  razorpay: 'Razorpay',
  stripe: 'Stripe',
};

export const OrderUpdateSchema = z
  .object({
    status: z.enum(ORDER_STATUSES),
    /** Sent to the customer with the new status. */
    message: z.string().trim().max(600),
    tracking: z.string().trim().max(300),
    /** Only the team sees it. */
    teamNote: z.string().trim().max(2000),
  })
  .partial();
/** A payment or refund somebody saw with their own eyes: money itself is never moved here. */
export const OrderPaymentSchema = z.object({
  key: z.uuid(),
  kind: z.enum(['payment', 'refund']),
  amount: z.number().int().min(1).max(1_000_000_000),
  how: z.string().trim().min(1, 'Say how, for example UPI or cash').max(60),
  reference: words(120),
});
export const OrderReturnSchema = z.object({
  state: z.enum(['accepted', 'refused', 'received']),
  message: words(600),
  /** received: put the things back in stock. */
  restock: z.boolean().default(false),
});
export const AskReturnSchema = z.object({
  reason: z.string().trim().min(3, 'Say what is wrong').max(1000),
});

export interface TaxLine {
  rate: number;
  amount: number;
}
export interface OrderTotals {
  subtotal: number;
  discount: number;
  delivery: number;
  taxes: TaxLine[];
  tax: number;
  taxIncluded: boolean;
  total: number;
}

/**
 * What an order costs. The discount is spread over the lines by their price, so each tax rate
 * gets its share; delivery is taxed at the shop's own rate. Tax inside the prices is only shown,
 * tax on top is added.
 */
export function orderTotals(
  lines: { unit: number; qty: number; taxRate: number }[],
  o: { discount: number; delivery: number; taxRate: number; taxIncluded: boolean },
): OrderTotals {
  const subtotal = lines.reduce((n, l) => n + l.unit * l.qty, 0);
  const discount = Math.min(Math.max(0, Math.round(o.discount)), subtotal);
  const byRate = new Map<number, number>();
  const add = (r: number, n: number) => byRate.set(r, (byRate.get(r) ?? 0) + n);
  let left = discount;
  lines.forEach((l, i) => {
    const full = l.unit * l.qty;
    const off =
      i === lines.length - 1
        ? left
        : Math.min(left, Math.round((discount * full) / (subtotal || 1)));
    left -= off;
    add(l.taxRate, full - off);
  });
  add(o.taxRate, o.delivery);
  const taxes = [...byRate]
    .filter(([r, base]) => r > 0 && base > 0)
    .map(([r, base]) => ({
      rate: r,
      amount: Math.round(o.taxIncluded ? (base * r) / (100 + r) : (base * r) / 100),
    }))
    .sort((a, b) => a.rate - b.rate);
  const tax = taxes.reduce((n, t) => n + t.amount, 0);
  return {
    subtotal,
    discount,
    delivery: o.delivery,
    taxes,
    tax,
    taxIncluded: o.taxIncluded,
    total: subtotal - discount + o.delivery + (o.taxIncluded ? 0 : tax),
  };
}

/** What a coupon takes off, or why it does not count. */
export function couponDiscount(
  c: Pick<Coupon, 'kind' | 'value' | 'minimum' | 'maxUses' | 'endsAt' | 'active' | 'used'> | null,
  subtotal: number,
  currency: string,
  now = Date.now(),
): { discount: number; problem: string | null } {
  const no = (problem: string) => ({ discount: 0, problem });
  if (!c || !c.active) return no('This code is not known');
  if (c.endsAt && Date.parse(c.endsAt) <= now) return no('This code has ended');
  if (c.maxUses !== null && c.used >= c.maxUses) return no('This code was used up');
  if (subtotal < c.minimum)
    return no(`This code needs an order of ${shopMoney(c.minimum, currency)}`);
  const off = c.kind === 'percent' ? Math.round((subtotal * c.value) / 100) : c.value;
  return { discount: Math.min(off, subtotal), problem: null };
}

export interface OrderLine {
  productId: string;
  variantId: string | null;
  name: string;
  variant: string | null;
  sku: string;
  kind: ProductKind;
  unit: number;
  qty: number;
  taxRate: number;
}
export interface Quote extends OrderTotals {
  currency: string;
  lines: OrderLine[];
  /** Lines that can't be ordered as asked ("Only 2 left"). */
  problems: { productId: string; variantId: string | null; text: string }[];
  coupon: string | null;
  couponProblem: string | null;
}

export interface OrderPayment {
  id: string;
  kind: 'payment' | 'refund';
  amount: number;
  how: string;
  reference: string;
  at: string;
  /** null: told by the payment service. */
  byName: string | null;
}
export interface OrderEvent {
  at: string;
  text: string;
  /** null: the customer or SampConnect. */
  byName: string | null;
}

/** What both the customer and the team see. */
export interface OrderBase extends OrderTotals {
  id: string;
  number: number;
  currency: string;
  status: OrderStatus;
  payment: PaymentState;
  paid: number;
  refunded: number;
  due: number;
  pay: PayMethod;
  receive: ReceiveWay;
  lines: OrderLine[];
  coupon: string | null;
  customer: { name: string; email: string; phone: string; address: string };
  note: string;
  tracking: string;
  return: { state: ReturnState; reason: string; at: string } | null;
  invoiceNumber: number | null;
  invoicedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface PublicOrder extends OrderBase {
  shop: {
    slug: string;
    name: string;
    title: string;
    color: string;
    logo: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    taxName: string;
    taxNumber: string;
    transferText: string;
    chatUrl: string | null;
    open: boolean;
  };
  /** Status changes with what the business wrote. */
  history: OrderEvent[];
  canCancel: boolean;
  canReturn: boolean;
  canPayOnline: boolean;
}
export interface Order extends OrderBase {
  source: 'shop' | 'team';
  /** The customer's own page: anybody with this link sees the order. */
  link: string;
  /** Ordered while signed in to SampConnect. */
  signedIn: boolean;
  contactId: string | null;
  contactName: string | null;
  /** The contact was found by a typed email or phone only. */
  contactGuess: boolean;
  teamNote: string;
  payments: OrderPayment[];
  history: OrderEvent[];
  next: OrderStatus[];
}
export interface OrderRow extends Pick<
  OrderBase,
  | 'id'
  | 'number'
  | 'currency'
  | 'status'
  | 'payment'
  | 'total'
  | 'receive'
  | 'return'
  | 'createdAt'
  | 'updatedAt'
> {
  customerName: string;
  items: number;
  summary: string;
}
export const ORDER_FILTERS = [
  'open',
  'new',
  'unpaid',
  'returns',
  'completed',
  'cancelled',
  'all',
] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];
export const ORDER_FILTER_LABELS: Record<OrderFilter, string> = {
  open: 'To do',
  new: 'New',
  unpaid: 'Not paid',
  returns: 'Returns',
  completed: 'Completed',
  cancelled: 'Cancelled',
  all: 'All',
};
export interface OrderList {
  orders: OrderRow[];
  next: string | null;
  counts: Record<OrderFilter, number>;
}
export interface OrderNumbers {
  currency: string;
  days: number;
  orders: number;
  /** Money recorded as received, refunds taken off. */
  received: number;
  average: number;
  cancelled: number;
  toCollect: number;
  top: { name: string; qty: number; value: number }[];
}
/** Orders of a signed-in person, in every shop. */
export interface MyOrder extends Pick<
  OrderBase,
  'number' | 'currency' | 'status' | 'payment' | 'total' | 'createdAt'
> {
  shopName: string;
  summary: string;
  link: string;
}

export type ProductPatchInput = z.input<typeof ProductPatchSchema>;
export type CouponInput = z.input<typeof CouponSchema>;
export type TeamOrderInput = z.input<typeof TeamOrderSchema>;
export type OrderUpdateInput = z.input<typeof OrderUpdateSchema>;
export type OrderPaymentInput = z.input<typeof OrderPaymentSchema>;
export type OrderReturnInput = z.input<typeof OrderReturnSchema>;
