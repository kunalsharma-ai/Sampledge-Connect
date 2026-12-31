import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IntegrationProviderDef, IntegrationValues, PayGateway } from '@sampledge/contracts';
import { StripeClient, verifyStripeSignature } from '../../billing/stripe.js';
import { AppError } from '../../common/errors.js';

/**
 * Payments of a shop's customers (docs/shop.md), through the business's own Razorpay or Stripe
 * account. The customer pays on the service's page, so card details never reach SampConnect. What
 * was paid is always asked from the service itself; a webhook only says "look now".
 */
const webhookField = (events: string) => ({
  key: 'webhookSecret',
  label: 'Webhook secret',
  type: 'secret' as const,
  help: `Optional: payments show at once instead of within minutes. Add a webhook for ${events}; its address is in Business → Catalogue & Shop → Settings.`,
});
export const SHOP_PROVIDERS: Record<PayGateway, IntegrationProviderDef> = {
  razorpay: {
    id: 'shop.razorpay',
    label: 'Shop payments (Razorpay)',
    description:
      'Your customers pay orders of your shop online, into your own Razorpay account (UPI, cards, net banking).',
    category: 'billing',
    scopes: ['tenant'],
    testable: true,
    fields: [
      {
        key: 'keyId',
        label: 'Key ID',
        type: 'string',
        required: true,
        placeholder: 'rzp_live_… or rzp_test_…',
        help: 'Use a test key (rzp_test_) first: nobody is charged.',
      },
      { key: 'keySecret', label: 'Key secret', type: 'secret', required: true },
      webhookField('payment_link.paid'),
    ],
  },
  stripe: {
    id: 'shop.stripe',
    label: 'Shop payments (Stripe)',
    description: 'Your customers pay orders of your shop online, into your own Stripe account.',
    category: 'billing',
    scopes: ['tenant'],
    testable: true,
    fields: [
      {
        key: 'secretKey',
        label: 'Secret key',
        type: 'secret',
        required: true,
        placeholder: 'sk_live_… or sk_test_…',
        help: 'Use a test key (sk_test_) first: nobody is charged.',
      },
      webhookField('checkout.session.completed and checkout.session.async_payment_succeeded'),
    ],
  },
};

export interface PayRequest {
  orderId: string;
  /** Different for every page made for the order. */
  attempt: string;
  title: string;
  amount: number;
  currency: string;
  customer: { name: string; email: string; phone: string };
  returnUrl: string;
  expiresAt: Date;
}
export interface PaidNow {
  /** The service's own id of the payment, or null while nothing was paid. */
  reference: string | null;
  amount: number;
  currency: string;
  how: string;
  /** The page can't be paid any more. */
  over: boolean;
}

export interface GatewayClient {
  /** Answers with something to show the owner, or throws. */
  test(): Promise<string>;
  create(r: PayRequest): Promise<{ id: string; url: string }>;
  look(id: string): Promise<PaidNow>;
  close(id: string): Promise<void>;
}

class Razorpay implements GatewayClient {
  constructor(
    private readonly keyId: string,
    private readonly secret: string,
    private readonly base: string,
  ) {}

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.base}/v1${path}`, {
      method,
      headers: {
        authorization: `Basic ${Buffer.from(`${this.keyId}:${this.secret}`).toString('base64')}`,
        'content-type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    }).catch((e: Error) => {
      throw new AppError('UNAVAILABLE', `Couldn’t reach Razorpay: ${e.message}`);
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
    if (!res.ok)
      throw new AppError(
        res.status === 401 ? 'VALIDATION_FAILED' : 'UNAVAILABLE',
        `Razorpay: ${json.error?.description ?? `HTTP ${res.status}`}`,
      );
    return json;
  }

  async test() {
    await this.call('GET', '/payment_links?count=1');
    return `Connected to Razorpay (${this.keyId.startsWith('rzp_live_') ? 'live mode: real payments' : 'test mode: nobody is charged'})`;
  }
  async create(r: PayRequest) {
    const l = await this.call<{ id: string; short_url: string }>('POST', '/payment_links', {
      amount: r.amount,
      currency: r.currency,
      accept_partial: false,
      reference_id: `${r.orderId}-${r.attempt}`.slice(-40),
      description: r.title,
      expire_by: Math.floor(r.expiresAt.getTime() / 1000),
      customer: {
        name: r.customer.name,
        ...(r.customer.email ? { email: r.customer.email } : {}),
        ...(r.customer.phone ? { contact: r.customer.phone.replace(/[^\d+]/g, '') } : {}),
      },
      // SampConnect tells the customer itself; Razorpay writes to nobody.
      notify: { sms: false, email: false },
      reminder_enable: false,
      callback_url: r.returnUrl,
      callback_method: 'get',
    });
    return { id: l.id, url: l.short_url };
  }
  async look(id: string): Promise<PaidNow> {
    const l = await this.call<{
      status: string;
      amount_paid: number;
      currency: string;
      payments?: { payment_id: string; status?: string; method?: string }[] | null;
    }>('GET', `/payment_links/${encodeURIComponent(id)}`);
    const p = l.payments?.find((x) => x.status === undefined || x.status === 'captured');
    const paid = l.status === 'paid' && l.amount_paid > 0;
    return {
      reference: paid ? (p?.payment_id ?? id) : null,
      amount: l.amount_paid,
      currency: l.currency,
      how: `Razorpay${p?.method ? ` (${p.method})` : ''}`,
      over: ['paid', 'cancelled', 'expired'].includes(l.status),
    };
  }
  async close(id: string) {
    await this.call('POST', `/payment_links/${encodeURIComponent(id)}/cancel`, {});
  }
}

class Stripe implements GatewayClient {
  private readonly api: StripeClient;
  constructor(
    private readonly key: string,
    base: string,
  ) {
    this.api = new StripeClient({ secretKey: key, webhookSecret: '', apiBase: base });
  }
  async test() {
    await this.api.call('GET', '/v1/checkout/sessions', { limit: 1 });
    return `Connected to Stripe (${/^(sk|rk)_live_/.test(this.key) ? 'live mode: real payments' : 'test mode: nobody is charged'})`;
  }
  async create(r: PayRequest) {
    const s = await this.api.call<{ id: string; url: string }>(
      'POST',
      '/v1/checkout/sessions',
      {
        mode: 'payment',
        client_reference_id: r.orderId,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: r.currency.toLowerCase(),
              unit_amount: r.amount,
              product_data: { name: r.title },
            },
          },
        ],
        ...(r.customer.email ? { customer_email: r.customer.email } : {}),
        success_url: r.returnUrl,
        cancel_url: r.returnUrl,
        expires_at: Math.floor(r.expiresAt.getTime() / 1000),
      },
      `shop-${r.orderId}-${r.attempt}`,
    );
    return { id: s.id, url: s.url };
  }
  async look(id: string): Promise<PaidNow> {
    const s = await this.api.call<{
      status: string;
      payment_status: string;
      amount_total: number;
      currency: string;
      payment_intent: string | null;
    }>('GET', `/v1/checkout/sessions/${encodeURIComponent(id)}`);
    const paid = s.payment_status === 'paid';
    return {
      reference: paid ? (s.payment_intent ?? id) : null,
      amount: s.amount_total,
      currency: s.currency.toUpperCase(),
      how: 'Stripe',
      // "complete" but not paid: the bank still decides, so it is asked again.
      over: s.status === 'expired' || paid,
    };
  }
  async close(id: string) {
    await this.api.call('POST', `/v1/checkout/sessions/${encodeURIComponent(id)}/expire`, {});
  }
}

/** Where the services answer; tests put their own server here. */
export const GATEWAY_BASE: Record<PayGateway, string> = {
  razorpay: 'https://api.razorpay.com',
  stripe: 'https://api.stripe.com',
};

export function gatewayClient(g: PayGateway, v: IntegrationValues): GatewayClient | null {
  if (g === 'razorpay')
    return v.keyId && v.keySecret
      ? new Razorpay(String(v.keyId).trim(), String(v.keySecret).trim(), GATEWAY_BASE.razorpay)
      : null;
  return v.secretKey ? new Stripe(String(v.secretKey).trim(), GATEWAY_BASE.stripe) : null;
}

/** Did the service send this? The exact bytes are checked. */
export function gatewaySigned(
  g: PayGateway,
  secret: string,
  raw: Buffer,
  headers: Record<string, unknown>,
): boolean {
  if (g === 'stripe') {
    const h = headers['stripe-signature'];
    return verifyStripeSignature(raw, typeof h === 'string' ? h : undefined, secret);
  }
  const got = Buffer.from(String(headers['x-razorpay-signature'] ?? ''), 'hex');
  const want = createHmac('sha256', secret).update(raw).digest();
  return got.length === want.length && timingSafeEqual(got, want);
}

/** The payment page a webhook is about. */
export function gatewayPageId(g: PayGateway, raw: Buffer): string | null {
  try {
    const b = JSON.parse(raw.toString('utf8')) as {
      payload?: { payment_link?: { entity?: { id?: unknown } } };
      data?: { object?: { id?: unknown } };
    };
    const id = g === 'razorpay' ? b.payload?.payment_link?.entity?.id : b.data?.object?.id;
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}
