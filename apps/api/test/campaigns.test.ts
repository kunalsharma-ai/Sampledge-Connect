import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  Broadcast,
  Campaign,
  CampaignCalendar,
  CampaignControlResult,
  CampaignOptions,
  CrmContactDetail,
  MarketingTemplate,
  Session,
  TrackedLink,
  Workflow,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { AutomationBus } from '../src/business/marketing/automation.bus.js';
import { AutomationEngine } from '../src/business/marketing/automation.engine.js';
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
 * Business → Campaigns (docs/campaigns.md): campaigns group broadcasts and workflows, take
 * their utm_campaign tag, add up their real results (sends, clicks, tracked link visits and QR
 * scans), show on the calendar, pause and resume everything in them, copy as templates, and
 * leave their tracked links working when deleted.
 */
let h: Harness;
let owner: Session;
let mia: Session;
let sam: Session;
let outsider: Session;
let tenantId: string;
const as = (s: Session, body?: unknown) => ({ token: s.accessToken, body });
const C = '/v1/business/campaigns';
const inbox: string[] = [];
const smtp = new SMTPServer({
  authOptional: true,
  disabledCommands: ['STARTTLS'],
  logger: false,
  onData(stream, _s, cb) {
    let raw = '';
    stream.on('data', (c: Buffer) => (raw += c.toString('utf8')));
    stream.on('end', () => {
      inbox.push(raw);
      cb();
    });
  },
});
const settle = async () => {
  await h.app.get(AutomationBus).idle();
  await h.app.get(AutomationEngine).runDue();
  await h.app.get(MarketingSender).runDue();
  await h.app.get(AutomationBus).idle();
};
const db = () => h.app.get(TenantDb).for(tenantId);
const follow = (url: string, ua = 'Mozilla/5.0 (Windows NT 10.0) Chrome/130') =>
  fetch(url.replace(/^https:\/\/sc\.example\.test\/api/, h.url), {
    redirect: 'manual',
    headers: { 'user-agent': ua },
  });

beforeAll(async () => {
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Marketing');
  sam = await inviteAndLogin(h, owner, ws.slug, 'Sam Sales');
  outsider = await inviteAndLogin(h, owner, ws.slug, 'Otto Other');
  await enableBusiness(h, tenantId, [mia.user.userId, sam.user.userId]);
  const port = (smtp.server.address() as AddressInfo).port;
  expect(
    (
      await api(
        h,
        'PUT',
        '/v1/admin/integrations/smtp',
        as(owner, {
          enabled: true,
          values: {
            host: '127.0.0.1',
            port,
            security: 'none',
            from: 'Northwind <news@northwind.test>',
          },
        }),
      )
    ).status,
  ).toBe(200);
}, 90_000);

afterAll(async () => {
  await h?.close();
  smtp.close();
});

describe('Campaigns', () => {
  let diwali: Campaign;
  let tpl: MarketingTemplate;
  let flow: Workflow;
  let draft: Broadcast;
  let link: TrackedLink;

  it('is only for people given Campaigns; checks dates and goals; makes the utm tag from the name', async () => {
    expect((await api(h, 'GET', C, as(outsider))).status).toBe(403);
    const bad = await api(
      h,
      'POST',
      C,
      as(mia, { name: 'x', startDate: '2026-12-20', endDate: '2026-12-10' }),
    );
    expect(bad.status).toBe(400);
    const noTarget = await api(h, 'POST', C, as(mia, { name: 'x', goal: { metric: 'clicks' } }));
    expect(noTarget.status).toBe(400);
    const r = await api<Campaign>(
      h,
      'POST',
      C,
      as(mia, {
        name: 'Diwali Sale 2026!',
        kind: 'seasonal',
        startDate: '2026-12-01',
        endDate: '2027-01-10',
        goal: { metric: 'clicks', target: 2 },
        budget: { amount: 50000, currency: 'INR' },
        color: 'orange',
      }),
    );
    expect(r.status).toBe(201);
    diwali = r.body;
    expect(diwali).toMatchObject({
      utmCampaign: 'diwali_sale_2026',
      owner: { userId: mia.user.userId },
      items: [],
      can: { edit: true },
    });
    // Sam isn't its creator, owner or a manager.
    expect((await api(h, 'PATCH', `${C}/${diwali.id}`, as(sam, { name: 'Mine' }))).status).toBe(
      403,
    );
    // The owner must hold Campaigns.
    expect(
      (await api(h, 'PATCH', `${C}/${diwali.id}`, as(mia, { ownerId: outsider.user.userId })))
        .status,
    ).toBe(400);
  });

  it('adds a draft broadcast and a workflow; both take the campaign’s utm tag', async () => {
    tpl = (
      await api<MarketingTemplate>(
        h,
        'POST',
        '/v1/business/broadcasts/templates',
        as(mia, {
          name: 'Diwali offer',
          channel: 'email',
          subject: 'Diwali offer for {{first_name}}',
          body: 'Hi {{first_name}}, 20% off: https://shop.example.com/diwali',
        }),
      )
    ).body;
    draft = (
      await api<Broadcast>(
        h,
        'POST',
        '/v1/business/broadcasts',
        as(mia, { name: 'Diwali blast', content: [{ channel: 'email', templateId: tpl.id }] }),
      )
    ).body;
    flow = (
      await api<Workflow>(
        h,
        'POST',
        '/v1/business/automation/workflows',
        as(mia, {
          name: 'Diwali welcome',
          trigger: { type: 'contact_added' },
          start: 's1',
          steps: [
            {
              id: 's1',
              next: null,
              type: 'send',
              content: [{ channel: 'email', templateId: tpl.id }],
            },
          ],
        }),
      )
    ).body;
    const o = await api<CampaignOptions>(h, 'GET', `${C}/options`, as(mia));
    expect(o.body).toMatchObject({ canBroadcasts: true, canWorkflows: true });
    expect(o.body.broadcasts.map((b) => b.id)).toContain(draft.id);
    for (const item of [
      { kind: 'broadcast', id: draft.id },
      { kind: 'workflow', id: flow.id },
    ])
      expect((await api(h, 'POST', `${C}/${diwali.id}/items`, as(mia, item))).status).toBe(200);
    const c = (await api<Campaign>(h, 'GET', `${C}/${diwali.id}`, as(mia))).body;
    expect(c.items.map((i) => i.kind).sort()).toEqual(['broadcast', 'workflow']);
    expect(c.channels).toEqual(['email']);
    expect((await db().broadcasts.findOne({ _id: draft.id }))!.utmCampaign).toBe(
      'diwali_sale_2026',
    );
    expect((await db().marketing_workflows.findOne({ _id: flow.id }))!.utmCampaign).toBe(
      'diwali_sale_2026',
    );
  });

  it('adds up real results: a workflow email and its tracked click count towards the goal', async () => {
    expect(
      (await api(h, 'POST', `/v1/business/automation/workflows/${flow.id}/activate`, as(owner)))
        .status,
    ).toBe(200);
    await api<CrmContactDetail>(
      h,
      'POST',
      '/v1/business/crm/contacts',
      as(mia, {
        name: 'Priya Shah',
        emails: ['priya@example.com'],
        consent: { email: 'opted_in' },
      }),
    );
    await settle();
    expect(inbox).toHaveLength(1);
    const row = (await db().marketing_sends.findOne({ workflowId: flow.id }))!;
    expect(row.links[0]).toContain('utm_campaign=diwali_sale_2026');
    const sender = h.app.get(MarketingSender);
    expect(
      await sender.click(sender.token({ kind: 'c', tenantId, sendId: row._id, i: 0 })),
    ).toContain('utm_campaign=diwali_sale_2026');
    const c = (await api<Campaign>(h, 'GET', `${C}/${diwali.id}`, as(mia))).body;
    expect(c.results).toMatchObject({ sent: 1, clicked: 1, replied: 0 });
    expect(c.results.byChannel.email).toMatchObject({ sent: 1, clicked: 1 });
  });

  it('tracked links: UTM tags, visits and QR scans counted apart, preview bots not counted', async () => {
    const bad = await api(
      h,
      'POST',
      `${C}/links`,
      as(mia, { name: 'x', url: 'javascript:alert(1)' }),
    );
    expect(bad.status).toBe(400);
    const r = await api<TrackedLink>(
      h,
      'POST',
      `${C}/links`,
      as(mia, {
        name: 'Instagram bio',
        url: 'https://shop.example.com/diwali?ref=ig',
        campaignId: diwali.id,
        utm: { source: 'instagram', medium: 'social', campaign: 'diwali_sale_2026' },
      }),
    );
    expect(r.status).toBe(201);
    link = r.body;
    expect(link.shortUrl).toBe(`https://sc.example.test/api/v1/m/l/${link.code}`);
    expect(link.qrUrl).toBe(`${link.shortUrl}?via=qr`);
    const go = await follow(link.shortUrl);
    expect(go.status).toBe(302);
    const to = new URL(go.headers.get('location')!);
    expect(to.searchParams.get('ref')).toBe('ig');
    expect(to.searchParams.get('utm_source')).toBe('instagram');
    expect(to.searchParams.get('utm_campaign')).toBe('diwali_sale_2026');
    await follow(link.qrUrl);
    await follow(link.qrUrl);
    expect((await follow(link.shortUrl, 'WhatsApp/2.23.20.0')).status).toBe(302);
    expect((await follow(link.shortUrl.replace(link.code, 'nope1234'))).status).toBe(404);
    const list = (await api<TrackedLink[]>(h, 'GET', `${C}/links?campaignId=${diwali.id}`, as(mia)))
      .body;
    expect(list[0]).toMatchObject({ visits: 1, scans: 2 });
    expect(list[0]!.days.at(-1)).toMatchObject({ visits: 1, scans: 2 });
    const c = (await api<Campaign>(h, 'GET', `${C}/${diwali.id}`, as(mia))).body;
    expect(c.results).toMatchObject({ visits: 1, scans: 2 });
    expect(c.links).toBe(1);
    // Only its creator or a manager edits it.
    expect((await api(h, 'PATCH', `${C}/links/${link.id}`, as(sam, { name: 'x' }))).status).toBe(
      403,
    );
  });

  it('shows on the calendar with the broadcasts sent in the range', async () => {
    const cal = await api<CampaignCalendar>(
      h,
      'GET',
      `${C}/calendar?from=2026-12-01&to=2026-12-31`,
      as(mia),
    );
    expect(cal.status).toBe(200);
    expect(cal.body.campaigns.map((c) => c.id)).toContain(diwali.id);
    expect(
      (await api(h, 'GET', `${C}/calendar?from=2026-01-01&to=2026-12-31`, as(mia))).status,
    ).toBe(400);
  });

  it('pauses and resumes everything in it, through each item’s own rules', async () => {
    const p = await api<CampaignControlResult>(h, 'POST', `${C}/${diwali.id}/pause`, as(owner));
    expect(p.status).toBe(200);
    expect(p.body.done).toBe(1);
    expect((await db().marketing_workflows.findOne({ _id: flow.id }))!.status).toBe('paused');
    const r = await api<CampaignControlResult>(h, 'POST', `${C}/${diwali.id}/resume`, as(owner));
    expect(r.body).toMatchObject({ done: 1, failed: [] });
    expect((await db().marketing_workflows.findOne({ _id: flow.id }))!.status).toBe('active');
  });

  it('saves as a template with draft copies of its items, and starts a campaign from it', async () => {
    const sentBefore = await db().marketing_sends.countDocuments({});
    const t = await api<Campaign>(
      h,
      'POST',
      `${C}/${diwali.id}/duplicate`,
      as(mia, { template: true, name: 'Festival sale' }),
    );
    expect(t.status).toBe(201);
    expect(t.body).toMatchObject({
      isTemplate: true,
      startDate: null,
      utmCampaign: 'festival_sale',
    });
    expect(t.body.items.map((i) => [i.kind, i.status]).sort()).toEqual([
      ['broadcast', 'draft'],
      ['workflow', 'draft'],
    ]);
    const templates = (await api<Campaign[]>(h, 'GET', `${C}?view=templates`, as(mia))).body;
    expect(templates.map((c) => c.id)).toEqual([t.body.id]);
    expect((await api<Campaign[]>(h, 'GET', C, as(mia))).body.map((c) => c.id)).not.toContain(
      t.body.id,
    );
    const used = await api<Campaign>(
      h,
      'POST',
      `${C}/${t.body.id}/duplicate`,
      as(mia, { name: 'Holi sale' }),
    );
    expect(used.body).toMatchObject({ isTemplate: false, name: 'Holi sale' });
    expect(used.body.items).toHaveLength(2);
    expect(await db().marketing_sends.countDocuments({})).toBe(sentBefore);
  });

  it('deleting a campaign keeps its broadcasts, workflows and links (the link still works)', async () => {
    expect(
      (await api(h, 'POST', `/v1/business/automation/workflows/${flow.id}/pause`, as(owner)))
        .status,
    ).toBe(200);
    expect((await api(h, 'DELETE', `${C}/${diwali.id}`, as(mia))).status).toBe(200);
    expect((await db().broadcasts.findOne({ _id: draft.id }))!.campaignId).toBeNull();
    expect((await db().marketing_links.findOne({ _id: link.id }))!.campaignId).toBeNull();
    expect((await follow(link.shortUrl)).status).toBe(302);
    const audit = await h.app
      .get(TenantDb)
      .for(tenantId)
      .audit_logs.countDocuments({ action: 'campaigns.deleted' });
    expect(audit).toBe(1);
  });
});
