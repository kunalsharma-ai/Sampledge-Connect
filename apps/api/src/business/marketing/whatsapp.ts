import type { IntegrationProviderDef, IntegrationValues } from '@sampledge/contracts';

/**
 * WhatsApp Business Platform, Cloud API (official, Meta-hosted). Docs:
 * https://developers.facebook.com/docs/whatsapp/cloud-api. Credentials are the workspace's own,
 * stored encrypted in Integrations → WhatsApp Business (Cloud API); never in env or the browser.
 */
export const WHATSAPP_PROVIDER = 'whatsapp_cloud';
const GRAPH = 'https://graph.facebook.com';
const TIMEOUT_MS = 15_000;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const whatsappProviderDef: IntegrationProviderDef = {
  id: WHATSAPP_PROVIDER,
  label: 'WhatsApp Business (Cloud API)',
  description:
    "Business → Broadcasts on WhatsApp through Meta's official Cloud API: approved templates to customers who opted in, delivery and read receipts, STOP replies.",
  category: 'communication',
  // Each business sends from its own WhatsApp number and pays Meta itself.
  scopes: ['tenant'],
  testable: true,
  fields: [
    {
      key: 'phoneNumberId',
      label: 'Phone number ID',
      type: 'string',
      required: true,
      help: 'Meta app dashboard → WhatsApp → API setup. Not the phone number itself.',
    },
    {
      key: 'businessAccountId',
      label: 'WhatsApp Business account ID',
      type: 'string',
      required: true,
      help: 'Needed to send templates to Meta for approval and read their status.',
    },
    {
      key: 'accessToken',
      label: 'Access token',
      type: 'secret',
      required: true,
      help: 'A system user token with whatsapp_business_messaging and whatsapp_business_management. Temporary tokens stop working after 24 hours.',
    },
    {
      key: 'appSecret',
      label: 'App secret',
      type: 'secret',
      required: true,
      help: 'Meta app → Settings → Basic. Used to check that delivery updates really come from Meta.',
    },
    {
      key: 'verifyToken',
      label: 'Webhook verify token',
      type: 'secret',
      required: true,
      help: 'Any long random text. Paste the same text in Meta → WhatsApp → Configuration → Webhook, with the webhook address shown in Business → Broadcasts → Channels.',
    },
    {
      key: 'graphVersion',
      label: 'Graph API version',
      type: 'string',
      default: 'v23.0',
      help: 'Meta retires versions about two years after release.',
    },
  ],
};

export class WhatsAppError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly code: number | null = null,
  ) {
    super(message);
  }
}

/** Meta error codes that mean "this person does not want marketing from you". */
export const WA_OPTED_OUT_CODES = new Set([131050]);

interface Creds {
  phoneNumberId: string;
  businessAccountId: string;
  accessToken: string;
  version: string;
}

export function waCreds(v: IntegrationValues): Creds {
  const s = (k: string) => String(v[k] ?? '').trim();
  const c = {
    phoneNumberId: s('phoneNumberId'),
    businessAccountId: s('businessAccountId'),
    accessToken: s('accessToken'),
    version: s('graphVersion') || 'v23.0',
  };
  if (!c.phoneNumberId || !c.accessToken)
    throw new WhatsAppError('WhatsApp needs the phone number ID and access token', false);
  if (!/^v\d+\.\d+$/.test(c.version))
    throw new WhatsAppError('Graph API version looks like v23.0', false);
  return c;
}

async function graph<T>(
  fetch: FetchLike,
  c: Creds,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${GRAPH}/${c.version}/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${c.accessToken}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new WhatsAppError(`Could not reach Meta: ${(e as Error).message}`, true);
  }
  const body = (await res.json().catch(() => ({}))) as {
    error?: {
      message?: string;
      code?: number;
      error_user_msg?: string;
      error_data?: { details?: string };
    };
  } & T;
  if (!res.ok || body.error) {
    const e = body.error ?? {};
    const msg = e.error_user_msg || e.error_data?.details || e.message || `HTTP ${res.status}`;
    // Throttling (4, 80007, 130429, 131056), Meta-side trouble (1, 2, 131000, 5xx).
    const retryable =
      res.status === 429 ||
      res.status >= 500 ||
      [1, 2, 4, 80007, 130429, 131000, 131056].includes(e.code ?? -1);
    throw new WhatsAppError(`Meta: ${msg}`, retryable, e.code ?? null);
  }
  return body;
}

export async function testWhatsApp(fetch: FetchLike, v: IntegrationValues) {
  const c = waCreds(v);
  const p = await graph<{
    display_phone_number?: string;
    verified_name?: string;
    quality_rating?: string;
  }>(
    fetch,
    c,
    `${encodeURIComponent(c.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`,
  );
  if (c.businessAccountId)
    await graph(fetch, c, `${encodeURIComponent(c.businessAccountId)}/message_templates?limit=1`);
  return {
    ok: true as const,
    message:
      `Connected: ${p.verified_name ?? 'WhatsApp'} ${p.display_phone_number ?? ''}${p.quality_rating ? ` (quality ${p.quality_rating.toLowerCase()})` : ''}`.trim(),
    sender: p.display_phone_number ?? null,
  };
}

export interface WaTemplateParts {
  metaName: string;
  language: string;
  category: 'MARKETING' | 'UTILITY';
  body: string;
  /** Example values for each {{n}}, as Meta asks. */
  examples: string[];
  footer: string;
  buttons: { kind: 'url' | 'quick_reply' | 'phone'; label: string; value: string }[];
}

export async function submitWaTemplate(fetch: FetchLike, v: IntegrationValues, t: WaTemplateParts) {
  const c = waCreds(v);
  if (!c.businessAccountId) throw new WhatsAppError('Add the WhatsApp Business account ID', false);
  const components: unknown[] = [
    {
      type: 'BODY',
      text: t.body,
      ...(t.examples.length ? { example: { body_text: [t.examples] } } : {}),
    },
  ];
  if (t.footer) components.push({ type: 'FOOTER', text: t.footer });
  if (t.buttons.length)
    components.push({
      type: 'BUTTONS',
      buttons: t.buttons.map((b) =>
        b.kind === 'url'
          ? { type: 'URL', text: b.label, url: b.value }
          : b.kind === 'phone'
            ? { type: 'PHONE_NUMBER', text: b.label, phone_number: b.value }
            : { type: 'QUICK_REPLY', text: b.label },
      ),
    });
  const r = await graph<{ id: string; status?: string }>(
    fetch,
    c,
    `${encodeURIComponent(c.businessAccountId)}/message_templates`,
    {
      method: 'POST',
      body: { name: t.metaName, language: t.language, category: t.category, components },
    },
  );
  return { metaId: r.id, status: (r.status ?? 'PENDING').toUpperCase() };
}

export async function waTemplateStatuses(fetch: FetchLike, v: IntegrationValues, names: string[]) {
  const c = waCreds(v);
  const out = new Map<string, { status: string; reason: string | null }>();
  for (const name of names) {
    const r = await graph<{ data: { name: string; status: string; rejected_reason?: string }[] }>(
      fetch,
      c,
      `${encodeURIComponent(c.businessAccountId)}/message_templates?name=${encodeURIComponent(name)}&fields=name,status,rejected_reason`,
    );
    const hit = r.data.find((d) => d.name === name);
    if (hit)
      out.set(name, {
        status: hit.status.toUpperCase(),
        reason: hit.rejected_reason && hit.rejected_reason !== 'NONE' ? hit.rejected_reason : null,
      });
  }
  return out;
}

export async function sendWaTemplate(
  fetch: FetchLike,
  v: IntegrationValues,
  to: string,
  t: { metaName: string; language: string; params: string[] },
): Promise<string> {
  const c = waCreds(v);
  const r = await graph<{ messages?: { id: string }[] }>(
    fetch,
    c,
    `${encodeURIComponent(c.phoneNumberId)}/messages`,
    {
      method: 'POST',
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: to.replace(/^\+/, ''),
        type: 'template',
        template: {
          name: t.metaName,
          language: { code: t.language },
          ...(t.params.length
            ? {
                components: [
                  { type: 'body', parameters: t.params.map((text) => ({ type: 'text', text })) },
                ],
              }
            : {}),
        },
      },
    },
  );
  const id = r.messages?.[0]?.id;
  if (!id) throw new WhatsAppError('Meta accepted the message but returned no id', false);
  return id;
}

/** Meta's statuses → ours. */
export const WA_TEMPLATE_STATUS: Record<
  string,
  'pending' | 'approved' | 'rejected' | 'paused' | 'disabled'
> = {
  PENDING: 'pending',
  IN_APPEAL: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  PAUSED: 'paused',
  DISABLED: 'disabled',
  PENDING_DELETION: 'disabled',
  DELETED: 'disabled',
};
