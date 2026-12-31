import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  Broadcast,
  BroadcastEstimate,
  BroadcastRecipient,
  ContactImportResult,
  MarketingAudience,
  MarketingOverview,
  MarketingSettingsView,
  MarketingTemplate,
  Session,
} from '@sampledge/contracts';
import { MarketingService } from '../src/business/marketing/marketing.service.js';
import { MarketingSender } from '../src/business/marketing/marketing.sender.js';
import {
  api,
  enableBusiness,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Business → Broadcasts (docs/broadcasts.md): consent-only audiences, CSV import, templates
 * (WhatsApp through a fake Meta Graph API), approval, the sending queue over real SMTP and a
 * real HTTPS-style SMS gateway, tracked links, unsubscribe, WhatsApp receipts and STOP replies.
 */
let h: Harness;
let owner: Session;
let mia: Session;
let outsider: Session;
let tenantId: string;
const as = (s: Session, body?: unknown) => ({ token: s.accessToken, body });

const inbox: { to: string[]; raw: string }[] = [];
const smtp = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  logger: false,
  onData(stream, session, cb) {
    let raw = '';
    stream.on('data', (c: Buffer) => (raw += c.toString('utf8')));
    stream.on('end', () => {
      inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
      cb();
    });
  },
});
const texts: { to: string; text: string }[] = [];
const gateway: Server = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    texts.push(JSON.parse(raw) as { to: string; text: string });
    res.writeHead(200).end('{}');
  });
});

/** Fake Meta Graph API: records calls, answers like Meta. */
const meta: { url: string; body: unknown }[] = [];
let metaTemplates: Record<string, string> = {};
const fakeMeta = async (url: string, init?: RequestInit) => {
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  meta.push({ url, body });
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  if (url.includes('/message_templates') && init?.method === 'POST') {
    metaTemplates[(body as { name: string }).name] = 'PENDING';
    return json({ id: '9001', status: 'PENDING', category: 'MARKETING' });
  }
  if (url.includes('/message_templates?name=')) {
    const name = decodeURIComponent(/name=([^&]+)/.exec(url)![1]!);
    return json({ data: metaTemplates[name] ? [{ name, status: metaTemplates[name] }] : [] });
  }
  if (url.includes('/messages')) {
    const to = (body as { to: string }).to;
    if (to.endsWith('99'))
      return json({ error: { code: 131050, message: 'User stopped marketing' } }, 400);
    return json({ messaging_product: 'whatsapp', messages: [{ id: `wamid.${to}` }] });
  }
  if (url.includes('fields=display_phone_number'))
    return json({
      display_phone_number: '+91 98000 00000',
      verified_name: 'Northwind',
      quality_rating: 'GREEN',
    });
  return json({ data: [] });
};

const runQueue = () => h.app.get(MarketingSender).runDue();

beforeAll(async () => {
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  await new Promise<void>((r) => gateway.listen(0, '127.0.0.1', r));
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  h.app.get(MarketingService).fetch = fakeMeta as never;
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Marketing');
  outsider = await inviteAndLogin(h, owner, ws.slug, 'Otto Other');
  await enableBusiness(h, tenantId, [mia.user.userId]);
  const smtpPort = (smtp.server.address() as AddressInfo).port;
  const gwPort = (gateway.address() as AddressInfo).port;
  for (const [id, values] of [
    [
      'smtp',
      {
        host: '127.0.0.1',
        port: smtpPort,
        security: 'none',
        from: 'Northwind <news@northwind.test>',
      },
    ],
    [
      'sms',
      {
        provider: 'webhook',
        secret: 'gw-token',
        from: 'NWIND',
        webhookUrl: `http://127.0.0.1:${gwPort}/send`,
      },
    ],
    [
      'whatsapp_cloud',
      {
        phoneNumberId: '1111',
        businessAccountId: '2222',
        accessToken: 'tok',
        appSecret: 'app-secret',
        verifyToken: 'verify-me',
        graphVersion: 'v23.0',
      },
    ],
  ] as const) {
    const r = await api(
      h,
      'PUT',
      `/v1/admin/integrations/${id}`,
      as(owner, { enabled: true, values }),
    );
    expect(r.status, id).toBe(200);
  }
}, 90_000);

afterAll(async () => {
  await h?.close();
  smtp.close();
  gateway.close();
});

const B = '/v1/business/broadcasts';

describe('Broadcasts', () => {
  let list: MarketingAudience;
  let emailTpl: MarketingTemplate;
  let smsTpl: MarketingTemplate;
  let waTpl: MarketingTemplate;

  it('is only for people given the Broadcasts module', async () => {
    expect((await api(h, 'GET', `${B}/overview`, as(outsider))).status).toBe(403);
    const o = await api<MarketingOverview>(h, 'GET', `${B}/overview`, as(mia));
    expect(o.status).toBe(200);
    expect(o.body.channels.map((c) => [c.channel, c.connected])).toEqual([
      ['sampconnect', false],
      ['whatsapp', true],
      ['email', true],
      ['sms', true],
    ]);
  });

  it('imports a CSV: validates rows, removes duplicates, records consent only with its source', async () => {
    const l = await api<MarketingAudience>(
      h,
      'POST',
      `${B}/audiences`,
      as(mia, { name: 'Trade fair 2026' }),
    );
    expect(l.status).toBe(201);
    list = l.body;
    const csv = [
      'Name,Email,Phone,City,Tags,Shoe size',
      'Priya Shah,priya@example.com,+91 98765 43210,Pune,vip,6',
      'Ravi Kumar,ravi@example.com,+919876500099,Mumbai,,9',
      'Ravi again,ravi@example.com,,,,',
      'Bad Email,not-an-email,,,,',
      'No Contact,,,,,',
      '"Sen, Ana",ana@example.com,,Delhi,"vip|new",',
    ].join('\n');
    const noSource = await api(
      h,
      'POST',
      `${B}/audiences/import`,
      as(mia, { csv, optIn: ['email'] }),
    );
    expect(noSource.status).toBe(400);
    const r = await api<ContactImportResult>(
      h,
      'POST',
      `${B}/audiences/import`,
      as(mia, {
        csv,
        audienceId: list.id,
        optIn: ['email', 'whatsapp', 'sms'],
        consentSource: 'Signed form at stall 12',
      }),
    );
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ rows: 6, created: 3, duplicates: 1 });
    expect(r.body.errors.map((e) => e.row)).toEqual([5, 6]);
    const a = await api<{
      audience: MarketingAudience;
      members: { name: string; tags: string[] }[];
    }>(h, 'GET', `${B}/audiences/${list.id}`, as(mia));
    expect(a.body.audience.size).toBe(3);
    expect(a.body.audience.reachable).toEqual({
      sampconnect: 0,
      whatsapp: 2,
      email: 3,
      sms: 2,
    });
    expect(a.body.members.find((m) => m.name === 'Sen, Ana')!.tags).toEqual(['vip', 'new']);
  });

  it('segments by CRM fields and never counts people who did not opt in', async () => {
    await api(
      h,
      'POST',
      '/v1/business/crm/contacts',
      as(owner, { name: 'Cold Lead', emails: ['cold@example.com'], tags: ['vip'] }),
    );
    const s = await api<MarketingAudience>(
      h,
      'POST',
      `${B}/audiences`,
      as(mia, { name: 'VIPs', kind: 'segment', rules: { tagsAny: ['vip'] } }),
    );
    expect(s.body.size).toBe(3);
    expect(s.body.reachable.email).toBe(2);
  });

  it('checks templates: variables, channel rules, and Meta review for WhatsApp', async () => {
    const bad = await api(
      h,
      'POST',
      `${B}/templates`,
      as(mia, { name: 'x', channel: 'email', body: 'Hi {{nickname}}' }),
    );
    expect(bad.status).toBe(400);
    emailTpl = (
      await api<MarketingTemplate>(
        h,
        'POST',
        `${B}/templates`,
        as(mia, {
          name: 'Diwali offer',
          channel: 'email',
          subject: 'A gift for you, {{first_name}}',
          body: 'Hi {{first_name}},\nOur Diwali sale is on: https://shop.example.com/diwali',
          buttons: [{ kind: 'url', label: 'Shop now', value: 'https://shop.example.com' }],
        }),
      )
    ).body;
    expect(emailTpl.usable).toBe(true);
    smsTpl = (
      await api<MarketingTemplate>(
        h,
        'POST',
        `${B}/templates`,
        as(mia, {
          name: 'Diwali SMS',
          channel: 'sms',
          body: 'Hi {{first_name}}, Diwali sale: https://shop.example.com/d',
        }),
      )
    ).body;
    const wa = await api<MarketingTemplate>(
      h,
      'POST',
      `${B}/templates`,
      as(mia, {
        name: 'Diwali WhatsApp',
        channel: 'whatsapp',
        body: 'Hi {{first_name}}, {{business_name}} wishes you a happy Diwali!',
        footer: 'Reply STOP to opt out',
        buttons: [{ kind: 'quick_reply', label: 'Show offers' }],
      }),
    );
    waTpl = wa.body;
    expect(waTpl.usable).toBe(false);
    expect(waTpl.whatsapp?.status).toBe('not_submitted');
    const sub = await api<MarketingTemplate>(
      h,
      'POST',
      `${B}/templates/${waTpl.id}/submit`,
      as(mia),
    );
    expect(sub.status).toBe(200);
    expect(sub.body.whatsapp?.status).toBe('pending');
    const sent = meta.find((m) => m.url.endsWith('/2222/message_templates'))!.body as {
      components: { type: string; text?: string; example?: unknown }[];
    };
    expect(sent.components[0]).toMatchObject({
      type: 'BODY',
      text: 'Hi {{1}}, {{2}} wishes you a happy Diwali!',
      example: { body_text: [['Priya', 'Northwind']] },
    });
    metaTemplates[waTpl.whatsapp!.metaName] = 'APPROVED';
    const synced = await api<MarketingTemplate[]>(h, 'POST', `${B}/templates/sync`, as(mia));
    waTpl = synced.body.find((t) => t.id === waTpl.id)!;
    expect(waTpl).toMatchObject({ usable: true, whatsapp: { status: 'approved' } });
  });

  it('test-sends only to your own team, marked as a test', async () => {
    const stranger = await api(
      h,
      'POST',
      `${B}/templates/${emailTpl.id}/test`,
      as(mia, { channel: 'email', to: ['stranger@example.com'] }),
    );
    expect(stranger.status).toBe(400);
    const ok = await api<{ results: { ok: boolean }[] }>(
      h,
      'POST',
      `${B}/templates/${emailTpl.id}/test`,
      as(mia, { channel: 'email', to: [owner.user.email] }),
    );
    expect(ok.body.results).toEqual([expect.objectContaining({ ok: true })]);
    expect(inbox.at(-1)!.raw).toContain('[Test] A gift for you, Priya');
  });

  let bc: Broadcast;
  it('estimates who gets it, falls back channel by channel, and needs approval', async () => {
    const c = await api<Broadcast>(
      h,
      'POST',
      B,
      as(mia, {
        name: 'Diwali 2026',
        audienceIds: [list.id],
        content: [
          { channel: 'whatsapp', templateId: waTpl.id },
          { channel: 'email', templateId: emailTpl.id },
        ],
        utmCampaign: 'diwali26',
      }),
    );
    expect(c.status).toBe(201);
    bc = c.body;
    const est = await api<BroadcastEstimate>(h, 'GET', `${B}/${bc.id}/estimate`, as(mia));
    expect(est.body).toMatchObject({
      audience: 3,
      perChannel: { whatsapp: 2, email: 1 },
      blockers: [],
    });
    const sub = await api<Broadcast>(h, 'POST', `${B}/${bc.id}/submit`, as(mia));
    expect(sub.body.status).toBe('pending_approval');
    expect((await api(h, 'POST', `${B}/${bc.id}/review`, as(mia, { approve: true }))).status).toBe(
      403,
    );
    const back = await api<Broadcast>(
      h,
      'POST',
      `${B}/${bc.id}/review`,
      as(owner, { approve: false, note: 'Add the offer end date' }),
    );
    expect(back.body).toMatchObject({ status: 'draft', rejectedNote: 'Add the offer end date' });
    await api(h, 'POST', `${B}/${bc.id}/submit`, as(mia));
    const ok = await api<Broadcast>(
      h,
      'POST',
      `${B}/${bc.id}/review`,
      as(owner, { approve: true }),
    );
    expect(ok.body.status).toBe('scheduled');
  });

  it('sends: WhatsApp template with variables, email with tracked links and one-click unsubscribe', async () => {
    await runQueue();
    const b = (await api<Broadcast>(h, 'GET', `${B}/${bc.id}`, as(mia))).body;
    // Ravi's number ends in 99: Meta says he stopped marketing, so he is suppressed, not failed.
    expect(b.stats).toMatchObject({ recipients: 3, sent: 2, skipped: 1, failed: 0, queued: 0 });
    expect(b.status).toBe('completed');
    const wa = meta.find((m) => m.url.endsWith('/1111/messages'))!.body as {
      to: string;
      template: { components: { parameters: { text: string }[] }[] };
    };
    expect(wa.to).toBe('919876543210');
    expect(wa.template.components[0]!.parameters.map((p) => p.text)).toEqual([
      'Priya',
      'Northwind',
    ]);
    const mail = inbox.find((m) => m.to.includes('ana@example.com'))!;
    expect(mail.raw).toMatch(/List-Unsubscribe-Post: List-Unsubscribe=One-Click/);
    const click =
      /https:\/\/sc\.example\.test\/api\/v1\/m\/c\/([A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+)/.exec(
        mail.raw.replace(/=\r?\n/g, ''),
      )![1]!;
    const go = await fetch(`${h.url}/v1/m/c/${click}`, { redirect: 'manual' });
    expect(go.status).toBe(302);
    expect(go.headers.get('location')).toContain('utm_campaign=diwali26');
    const forged = await fetch(`${h.url}/v1/m/c/${click.slice(0, -2)}xx`, { redirect: 'manual' });
    expect(forged.status).toBe(404);
    const unsub =
      /https:\/\/sc\.example\.test\/api\/v1\/m\/u\/([A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+)/.exec(
        mail.raw.replace(/=\r?\n/g, ''),
      )![1]!;
    expect(await (await fetch(`${h.url}/v1/m/u/${unsub}`)).text()).toContain('Unsubscribe?');
    expect(
      (
        await fetch(`${h.url}/v1/m/u/${unsub}`, {
          method: 'POST',
          body: 'List-Unsubscribe=One-Click',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
        })
      ).status,
    ).toBe(200);
    const r = await api<{ items: BroadcastRecipient[] }>(
      h,
      'GET',
      `${B}/${bc.id}/recipients`,
      as(mia),
    );
    const ana = r.body.items.find((x) => x.contactName === 'Sen, Ana')!;
    expect(ana.clickedAt).not.toBeNull();
    expect(ana.to).toBe('an•••@example.com');
    const after = (await api<Broadcast>(h, 'GET', `${B}/${bc.id}`, as(mia))).body;
    expect(after.stats).toMatchObject({
      clicked: 1,
      unsubscribed: 1,
      skippedBy: { suppressed: 1 },
    });
  });

  it('takes WhatsApp receipts and STOP replies from Meta, signed', async () => {
    const s = (await api<MarketingSettingsView>(h, 'GET', `${B}/settings`, as(mia))).body;
    const path = new URL(s.whatsappWebhookUrl).pathname.replace(/^\/api/, '');
    const verify = await fetch(
      `${h.url}${path}?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42`,
    );
    expect(await verify.text()).toBe('42');
    const body = JSON.stringify({
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                statuses: [
                  {
                    id: 'wamid.919876543210',
                    status: 'read',
                    timestamp: String(Math.floor(Date.now() / 1000)),
                  },
                ],
                messages: [{ from: '919876543210', type: 'text', text: { body: 'STOP' } }],
              },
            },
          ],
        },
      ],
    });
    const unsigned = await fetch(`${h.url}${path}`, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=00' },
    });
    expect(unsigned.status).toBe(401);
    const sig = `sha256=${createHmac('sha256', 'app-secret').update(body).digest('hex')}`;
    const ok = await fetch(`${h.url}${path}`, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig },
    });
    expect(ok.status).toBe(200);
    const b = (await api<Broadcast>(h, 'GET', `${B}/${bc.id}`, as(mia))).body;
    expect(b.stats).toMatchObject({ read: 1, delivered: 1, replied: 1, unsubscribed: 2 });
    const sup = await api<{ address: string; reason: string }[]>(
      h,
      'GET',
      `${B}/suppressions`,
      as(mia),
    );
    expect(sup.body.map((x) => x.reason).sort()).toEqual([
      'stop_reply',
      'unsubscribed',
      'unsubscribed',
    ]);
  });

  it('never messages someone twice too often, and SMS carries an opt-out link', async () => {
    await api(
      h,
      'PUT',
      `${B}/settings`,
      as(owner, { requireApproval: true, capPerContact: 1, capDays: 7 }),
    );
    const c = await api<Broadcast>(
      h,
      'POST',
      B,
      as(owner, {
        name: 'SMS follow-up',
        audienceIds: [list.id],
        content: [{ channel: 'sms', templateId: smsTpl.id }],
      }),
    );
    const est = await api<BroadcastEstimate>(h, 'GET', `${B}/${c.body.id}/estimate`, as(owner));
    // Priya got the WhatsApp (cap 1/week), Ravi is suppressed on WhatsApp only, Ana has no phone.
    expect(est.body).toMatchObject({
      perChannel: { sms: 1 },
      skipped: { frequency_cap: 1, no_address: 1 },
    });
    // The owner is a manager: no approval needed.
    expect(
      (await api<Broadcast>(h, 'POST', `${B}/${c.body.id}/submit`, as(owner))).body.status,
    ).toBe('scheduled');
    await runQueue();
    expect(texts).toHaveLength(1);
    expect(texts[0]!.to).toBe('+919876500099');
    expect(texts[0]!.text).toMatch(
      /Hi Ravi, Diwali sale: https:\/\/sc\.example\.test\/api\/v1\/m\/c\/\S+\nOpt out: https:\/\/sc\.example\.test\/api\/v1\/m\/u\//,
    );
  });

  it('pauses, resumes and cancels; only drafts can be edited or deleted', async () => {
    const c = await api<Broadcast>(
      h,
      'POST',
      B,
      as(mia, {
        name: 'Later',
        audienceIds: [list.id],
        content: [{ channel: 'email', templateId: emailTpl.id }],
        schedule: { kind: 'at', at: new Date(Date.now() + 86_400_000).toISOString() },
      }),
    );
    await api(h, 'POST', `${B}/${c.body.id}/submit`, as(mia));
    await api(h, 'POST', `${B}/${c.body.id}/review`, as(owner, { approve: true }));
    expect((await api(h, 'PATCH', `${B}/${c.body.id}`, as(mia, { name: 'x' }))).status).toBe(409);
    expect((await api<Broadcast>(h, 'POST', `${B}/${c.body.id}/pause`, as(mia))).body.status).toBe(
      'paused',
    );
    expect((await api<Broadcast>(h, 'POST', `${B}/${c.body.id}/resume`, as(mia))).body.status).toBe(
      'scheduled',
    );
    expect((await api<Broadcast>(h, 'POST', `${B}/${c.body.id}/cancel`, as(mia))).body.status).toBe(
      'cancelled',
    );
    expect((await api(h, 'DELETE', `${B}/${c.body.id}`, as(mia))).status).toBe(409);
    const copy = await api<Broadcast>(h, 'POST', `${B}/${c.body.id}/duplicate`, as(mia));
    expect(copy.body).toMatchObject({ status: 'draft', name: 'Later (copy)' });
    expect((await api(h, 'DELETE', `${B}/${copy.body.id}`, as(mia))).status).toBe(200);
  });

  it('only managers change settings or take an address off the opt-out list', async () => {
    expect((await api(h, 'PUT', `${B}/settings`, as(mia, { requireApproval: false }))).status).toBe(
      403,
    );
    const sup = await api<{ id: string }[]>(h, 'GET', `${B}/suppressions`, as(mia));
    expect((await api(h, 'DELETE', `${B}/suppressions/${sup.body[0]!.id}`, as(mia))).status).toBe(
      403,
    );
    expect((await api(h, 'DELETE', `${B}/suppressions/${sup.body[0]!.id}`, as(owner))).status).toBe(
      200,
    );
  });
});
