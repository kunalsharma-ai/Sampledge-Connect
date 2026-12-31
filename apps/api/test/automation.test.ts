import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  CrmContactDetail,
  MarketingAudience,
  MarketingSettingsView,
  MarketingTemplate,
  Notification,
  Session,
  Workflow,
  WorkflowLogEntry,
  WorkflowRun,
  WorkflowTestResult,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { AutomationBus } from '../src/business/marketing/automation.bus.js';
import { AutomationEngine } from '../src/business/marketing/automation.engine.js';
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
 * Business → Automation (docs/automation.md): triggers from the CRM and Broadcasts, entry
 * filters, re-entry, messages through the broadcast rules (consent, own mail server, tracked
 * links), waits, If/else on replies, tags, lists, owners, follow-ups, team notifications, exit
 * on reply, the hourly "goes quiet" check, test runs that change nothing, and the step log.
 */
let h: Harness;
let owner: Session;
let mia: Session;
let sam: Session;
let outsider: Session;
let tenantId: string;
const as = (s: Session, body?: unknown) => ({ token: s.accessToken, body });
const A = '/v1/business/automation';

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
const fakeMeta = async (url: string) =>
  new Response(
    JSON.stringify(
      url.includes('fields=display_phone_number')
        ? { display_phone_number: '+91 98000 00000' }
        : { data: [] },
    ),
    {
      status: 200,
      headers: { 'content-type': 'application/json' },
    },
  );

/** Lets every event so far reach the workflows, then runs due steps and the send queue. */
const settle = async () => {
  await h.app.get(AutomationBus).idle();
  await h.app.get(AutomationEngine).runDue();
  await h.app.get(MarketingSender).runDue();
  await h.app.get(AutomationBus).idle();
};
const db = () => h.app.get(TenantDb).for(tenantId);
/** Moves every waiting step to now, as if the wait ran out. */
const skipWaits = () =>
  db().marketing_enrollments.updateMany(
    { status: 'waiting' },
    { $set: { nextAt: new Date(Date.now() - 1000) } },
  );

beforeAll(async () => {
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  h.app.get(MarketingService).fetch = fakeMeta as never;
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Marketing');
  sam = await inviteAndLogin(h, owner, ws.slug, 'Sam Sales');
  outsider = await inviteAndLogin(h, owner, ws.slug, 'Otto Other');
  await enableBusiness(h, tenantId, [mia.user.userId, sam.user.userId]);
  const port = (smtp.server.address() as AddressInfo).port;
  for (const [id, values] of [
    [
      'smtp',
      { host: '127.0.0.1', port, security: 'none', from: 'Northwind <news@northwind.test>' },
    ],
    [
      'whatsapp_cloud',
      {
        phoneNumberId: '1111',
        businessAccountId: '2222',
        accessToken: 'tok',
        appSecret: 'app-secret',
        verifyToken: 'v',
        graphVersion: 'v23.0',
      },
    ],
  ] as const)
    expect(
      (await api(h, 'PUT', `/v1/admin/integrations/${id}`, as(owner, { enabled: true, values })))
        .status,
    ).toBe(200);
}, 90_000);

afterAll(async () => {
  await h?.close();
  smtp.close();
});

const contact = async (s: Session, body: Record<string, unknown>) =>
  (await api<CrmContactDetail>(h, 'POST', '/v1/business/crm/contacts', as(s, body))).body;

describe('Automation', () => {
  let welcome: MarketingTemplate;
  let welcomeFlow: Workflow;

  it('is only for people given Automation, and offers the builder its pickers', async () => {
    expect((await api(h, 'GET', `${A}/workflows`, as(outsider))).status).toBe(403);
    welcome = (
      await api<MarketingTemplate>(
        h,
        'POST',
        '/v1/business/broadcasts/templates',
        as(mia, {
          name: 'Welcome',
          channel: 'email',
          subject: 'Welcome, {{first_name}}',
          body: 'Hi {{first_name}}, see https://shop.example.com/new',
        }),
      )
    ).body;
    const o = await api<{
      templates: { id: string; ready: boolean }[];
      team: { userId: string }[];
    }>(h, 'GET', `${A}/options`, as(mia));
    expect(o.status).toBe(200);
    expect(o.body.templates).toEqual([expect.objectContaining({ id: welcome.id, ready: true })]);
    expect(o.body.team.map((p) => p.userId).sort()).toEqual(
      [owner.user.userId, mia.user.userId, sam.user.userId].sort(),
    );
  });

  it('refuses broken workflows: loose steps, loops, replies in entry filters, messages to opted-out people', async () => {
    const base = { name: 'x', trigger: { type: 'contact_added' } };
    const loose = await api(
      h,
      'POST',
      `${A}/workflows`,
      as(mia, {
        ...base,
        start: 'a',
        steps: [
          { id: 'a', next: null, type: 'wait', amount: 1, unit: 'days' },
          { id: 'b', next: null, type: 'wait', amount: 1, unit: 'days' },
        ],
      }),
    );
    expect(loose.status).toBe(400);
    const loop = await api(
      h,
      'POST',
      `${A}/workflows`,
      as(mia, {
        ...base,
        start: 'a',
        steps: [
          { id: 'a', next: 'b', type: 'wait', amount: 1, unit: 'days' },
          { id: 'b', next: 'a', type: 'wait', amount: 1, unit: 'days' },
        ],
      }),
    );
    expect(loop.status).toBe(400);
    const filt = await api(
      h,
      'POST',
      `${A}/workflows`,
      as(mia, { ...base, filters: [{ kind: 'replied' }] }),
    );
    expect(filt.status).toBe(400);
    const unsub = await api(
      h,
      'POST',
      `${A}/workflows`,
      as(mia, {
        name: 'y',
        trigger: { type: 'unsubscribed' },
        start: 'a',
        steps: [
          {
            id: 'a',
            next: null,
            type: 'send',
            content: [{ channel: 'email', templateId: welcome.id }],
          },
        ],
      }),
    );
    expect(unsub.status).toBe(400);
  });

  it('builds a welcome flow; a non-manager can’t turn it on while approvals are required', async () => {
    const c = await api<Workflow>(
      h,
      'POST',
      `${A}/workflows`,
      as(mia, {
        name: 'Welcome new leads',
        trigger: { type: 'contact_added' },
        filters: [{ kind: 'consent', value: 'email' }],
        start: 's1',
        steps: [
          {
            id: 's1',
            next: 's2',
            type: 'send',
            content: [{ channel: 'email', templateId: welcome.id }],
          },
          { id: 's2', next: 's3', type: 'wait', amount: 2, unit: 'days' },
          {
            id: 's3',
            next: null,
            type: 'if',
            conditions: [{ kind: 'replied' }],
            yes: 's4',
            no: 's5',
          },
          { id: 's4', next: null, type: 'update_contact', lifecycle: 'qualified' },
          {
            id: 's5',
            next: null,
            type: 'follow_up',
            text: 'No reply: call them',
            dueInDays: 1,
            assignee: 'owner',
          },
        ],
        utmCampaign: 'welcome',
      }),
    );
    expect(c.status).toBe(201);
    welcomeFlow = c.body;
    expect(welcomeFlow).toMatchObject({
      status: 'draft',
      problems: [],
      can: { edit: true, activate: false },
    });
    expect(
      (await api(h, 'POST', `${A}/workflows/${welcomeFlow.id}/activate`, as(mia))).status,
    ).toBe(403);
    const on = await api<Workflow>(
      h,
      'POST',
      `${A}/workflows/${welcomeFlow.id}/activate`,
      as(owner),
    );
    expect(on.body.status).toBe('active');
    expect(
      (await api(h, 'PATCH', `${A}/workflows/${welcomeFlow.id}`, as(owner, { ...c.body }))).status,
    ).toBe(409);
  });

  let priya: CrmContactDetail;
  it('a new opted-in lead gets the welcome email through the workspace’s own mail server', async () => {
    priya = await contact(mia, {
      name: 'Priya Shah',
      emails: ['priya@example.com'],
      consent: { email: 'opted_in' },
      ownerId: sam.user.userId,
    });
    await contact(mia, { name: 'Cold Lead', emails: ['cold@example.com'] }); // no consent: filtered out
    await settle();
    expect(inbox).toHaveLength(1);
    expect(inbox[0]!.to).toEqual(['priya@example.com']);
    expect(inbox[0]!.raw).toContain('Welcome, Priya');
    expect(inbox[0]!.raw).toContain('List-Unsubscribe');
    const runs = await api<{ items: WorkflowRun[] }>(
      h,
      'GET',
      `${A}/workflows/${welcomeFlow.id}/runs`,
      as(mia),
    );
    expect(runs.body.items).toEqual([
      expect.objectContaining({
        contact: { id: priya.id, name: 'Priya Shah', inCrm: true },
        status: 'waiting',
        stepId: 's3',
      }),
    ]);
    const send = await db().marketing_sends.findOne({ workflowId: welcomeFlow.id });
    expect(send).toMatchObject({ broadcastId: null, status: 'sent', stepId: 's1' });
    expect(send!.links[0]).toContain('utm_medium=automation');
  });

  it('after the wait, no reply means a follow-up for the contact’s owner', async () => {
    await skipWaits();
    await settle();
    const fu = await db().crm_activities.findOne({ contactId: priya.id, kind: 'follow_up' });
    expect(fu).toMatchObject({
      text: 'No reply: call them',
      assigneeId: sam.user.userId,
      done: false,
    });
    const w = (await api<Workflow>(h, 'GET', `${A}/workflows/${welcomeFlow.id}`, as(mia))).body;
    expect(w.counts).toMatchObject({ entered: 1, completed: 1, inside: 0 });
    expect(w.stepStats.s1).toMatchObject({ sent: 1 });
    expect(w.stepStats.s3).toMatchObject({ done: 1 });
    const log = await api<WorkflowLogEntry[]>(
      h,
      'GET',
      `${A}/workflows/${welcomeFlow.id}/log`,
      as(mia),
    );
    expect(log.body.map((l) => l.outcome).reverse()).toEqual([
      'entered',
      'done',
      'waiting',
      'no',
      'done',
      'finished',
    ]);
  });

  it('enters once per contact by default', async () => {
    const r = await api<{ entered: number; notEntered: Record<string, number> }>(
      h,
      'POST',
      `${A}/workflows/${welcomeFlow.id}/enrol`,
      as(owner, { contactIds: [priya.id] }),
    );
    expect(r.body).toEqual({
      entered: 0,
      notEntered: { 'Already went through it (only once per contact)': 1 },
    });
  });

  it('a test run walks the steps for one contact and sends or changes nothing', async () => {
    const before = inbox.length;
    const r = await api<WorkflowTestResult>(
      h,
      'POST',
      `${A}/workflows/${welcomeFlow.id}/test`,
      as(mia, { contactId: priya.id, assumeReplied: true }),
    );
    expect(r.body.entered).toBe(false);
    expect(r.body.lines.map((l) => [l.stepId, l.outcome])).toEqual([
      ['s1', 'done'],
      ['s2', 'waiting'],
      ['s3', 'yes'],
      ['s4', 'done'],
      [null, 'finished'],
    ]);
    expect(r.body.lines[0]!.detail).toBe('Would send Email “Welcome” to pr•••@example.com');
    expect(inbox.length).toBe(before);
    expect((await db().crm_contacts.findOne({ _id: priya.id }))!.lifecycle).toBe('lead');
  });

  let hotFlow: Workflow;
  it('chains: a tag qualifies the lead and tells the owner; qualifying assigns an owner in turns', async () => {
    hotFlow = (
      await api<Workflow>(
        h,
        'POST',
        `${A}/workflows`,
        as(owner, {
          name: 'Hot leads',
          trigger: { type: 'tag_added', tag: 'hot' },
          start: 'a',
          steps: [
            {
              id: 'a',
              next: 'b',
              type: 'update_contact',
              lifecycle: 'qualified',
              addTags: ['engaged'],
            },
            { id: 'b', next: null, type: 'notify', to: ['owner'], text: 'Is hot: call today' },
          ],
        }),
      )
    ).body;
    const rr = (
      await api<Workflow>(
        h,
        'POST',
        `${A}/workflows`,
        as(owner, {
          name: 'Assign qualified',
          trigger: { type: 'lifecycle_changed', lifecycle: 'qualified' },
          start: 'a',
          steps: [
            {
              id: 'a',
              next: null,
              type: 'assign_owner',
              userIds: [sam.user.userId, mia.user.userId],
            },
          ],
        }),
      )
    ).body;
    for (const w of [hotFlow, rr])
      expect((await api(h, 'POST', `${A}/workflows/${w.id}/activate`, as(owner))).status).toBe(200);
    const ravi = await contact(owner, { name: 'Ravi Kumar', emails: ['ravi@example.com'] });
    const ana = await contact(owner, { name: 'Ana Sen', emails: ['ana@example.com'] });
    for (const c of [ravi, ana])
      await api(h, 'PATCH', `/v1/business/crm/contacts/${c.id}`, as(owner, { tags: ['hot'] }));
    await settle();
    await settle();
    const docs = await db()
      .crm_contacts.find({ _id: { $in: [ravi.id, ana.id] } })
      .toArray();
    expect(docs.map((d) => d.lifecycle)).toEqual(['qualified', 'qualified']);
    expect(docs.every((d) => d.tags.includes('engaged'))).toBe(true);
    // Round robin: one each.
    expect(docs.map((d) => d.ownerId).sort()).toEqual([mia.user.userId, sam.user.userId].sort());
    // Notify ran before an owner existed: skipped, said so in the log.
    const log = await api<WorkflowLogEntry[]>(
      h,
      'GET',
      `${A}/workflows/${hotFlow.id}/log?outcome=problems`,
      as(owner),
    );
    expect(log.body.map((l) => l.detail)).toEqual([
      'Nobody to notify (no owner)',
      'Nobody to notify (no owner)',
    ]);
  });

  it('notifies the owner in the app, opening the CRM contact', async () => {
    await api(h, 'PATCH', `/v1/business/crm/contacts/${priya.id}`, as(owner, { tags: ['hot'] }));
    await settle();
    const n = await api<{ items: Notification[] } | Notification[]>(
      h,
      'GET',
      '/v1/notifications',
      as(sam),
    );
    const items = Array.isArray(n.body) ? n.body : n.body.items;
    const alert = items.find((x) => x.kind === 'business_alert');
    expect(alert).toMatchObject({
      crmContactId: priya.id,
      preview: 'Priya Shah: Is hot: call today',
    });
  });

  it('a WhatsApp reply takes the contact out of workflows that stop on reply', async () => {
    const wa = await contact(owner, {
      name: 'Wally',
      phones: ['+919812345678'],
      emails: ['wally@example.com'],
      consent: { email: 'opted_in' },
    });
    await settle();
    const en = await db().marketing_enrollments.findOne({
      workflowId: welcomeFlow.id,
      contactId: wa.id,
    });
    expect(en!.status).toBe('waiting');
    const s = (
      await api<MarketingSettingsView>(h, 'GET', '/v1/business/broadcasts/settings', as(owner))
    ).body;
    const path = new URL(s.whatsappWebhookUrl).pathname.replace(/^\/api/, '');
    const body = JSON.stringify({
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                messages: [
                  { from: '919812345678', type: 'text', text: { body: 'Yes, tell me more' } },
                ],
              },
            },
          ],
        },
      ],
    });
    const sig = `sha256=${createHmac('sha256', 'app-secret').update(body).digest('hex')}`;
    expect(
      (
        await fetch(`${h.url}${path}`, {
          method: 'POST',
          body,
          headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig },
        })
      ).status,
    ).toBe(200);
    await settle();
    expect(await db().marketing_enrollments.findOne({ _id: en!._id })).toMatchObject({
      status: 'exited',
      note: 'Replied, so left the workflow',
    });
  });

  it('pausing holds people where they are; turning it back on carries on', async () => {
    const zed = await contact(owner, {
      name: 'Zed',
      emails: ['zed@example.com'],
      consent: { email: 'opted_in' },
    });
    await settle();
    await api(h, 'POST', `${A}/workflows/${welcomeFlow.id}/pause`, as(owner));
    await skipWaits();
    await settle();
    expect(
      (await db().marketing_enrollments.findOne({ workflowId: welcomeFlow.id, contactId: zed.id }))!
        .status,
    ).toBe('paused');
    await api(h, 'POST', `${A}/workflows/${welcomeFlow.id}/activate`, as(owner));
    await settle();
    expect(
      (await db().marketing_enrollments.findOne({ workflowId: welcomeFlow.id, contactId: zed.id }))!
        .status,
    ).toBe('completed');
  });

  it('brings in quiet contacts once, adds them to a list, and can be started by hand from a list', async () => {
    const list = (
      await api<MarketingAudience>(
        h,
        'POST',
        '/v1/business/broadcasts/audiences',
        as(owner, { name: 'Win back' }),
      )
    ).body;
    const quiet = (
      await api<Workflow>(
        h,
        'POST',
        `${A}/workflows`,
        as(owner, {
          name: 'Quiet 30 days',
          trigger: { type: 'inactive', days: 30 },
          start: 'a',
          steps: [{ id: 'a', next: null, type: 'audience', action: 'add', audienceId: list.id }],
        }),
      )
    ).body;
    await api(h, 'POST', `${A}/workflows/${quiet.id}/activate`, as(owner));
    await db().crm_contacts.updateOne(
      { _id: priya.id },
      { $set: { lastActivityAt: new Date(Date.now() - 40 * 86_400_000) } },
    );
    const engine = h.app.get(AutomationEngine);
    expect(await engine.scanInactive()).toBe(1);
    await settle();
    expect(
      await db().marketing_audience_members.countDocuments({
        audienceId: list.id,
        contactId: priya.id,
      }),
    ).toBe(1);
    await db().marketing_workflows.updateOne({ _id: quiet.id }, { $set: { scannedAt: null } });
    expect(await engine.scanInactive()).toBe(0);

    const manual = (
      await api<Workflow>(
        h,
        'POST',
        `${A}/workflows`,
        as(owner, {
          name: 'Hand-picked',
          trigger: { type: 'manual' },
          start: 'a',
          steps: [{ id: 'a', next: null, type: 'wait', amount: 1, unit: 'days' }],
        }),
      )
    ).body;
    await api(h, 'POST', `${A}/workflows/${manual.id}/activate`, as(owner));
    const r = await api<{ entered: number }>(
      h,
      'POST',
      `${A}/workflows/${manual.id}/enrol`,
      as(owner, { audienceId: list.id }),
    );
    expect(r.body.entered).toBe(1);
    await settle();
    const runs = (
      await api<{ items: WorkflowRun[] }>(
        h,
        'GET',
        `${A}/workflows/${manual.id}/runs?status=inside`,
        as(owner),
      )
    ).body.items;
    expect(runs).toHaveLength(1);
    expect(
      (await api(h, 'POST', `${A}/workflows/${manual.id}/runs/${runs[0]!.id}/stop`, as(owner)))
        .body,
    ).toEqual({ stopped: true });
  });

  it('can’t be deleted while on; deleting ends what is left', async () => {
    expect((await api(h, 'DELETE', `${A}/workflows/${hotFlow.id}`, as(owner))).status).toBe(409);
    await api(h, 'POST', `${A}/workflows/${hotFlow.id}/pause`, as(owner));
    expect((await api(h, 'DELETE', `${A}/workflows/${hotFlow.id}`, as(owner))).status).toBe(200);
    expect(await db().marketing_workflows.countDocuments({ _id: hotFlow.id })).toBe(0);
  });
});
