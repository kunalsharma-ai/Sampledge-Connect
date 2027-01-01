import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUILT_BUSINESS_MODULES, type BusinessModuleKey } from '@sampledge/contracts';
import type {
  BusinessAccessView,
  BusinessMe,
  BusinessProfile,
  ConsoleBusinessView,
  CrmActivity,
  CrmContactDetail,
  CrmContactList,
  CrmDeal,
  CrmFollowUps,
  CrmStage,
  PipelineView,
  Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  grantPlatformRole,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * SampConnect Business, Phase 1 (docs/business.md): console → owner → selected people gating,
 * business profile, CRM contacts, pipeline, deals, follow-ups, and Business Inbox reached only
 * through Business.
 */
let h: Harness;
let consoleAdmin: Session;
let owner: Session;
let sales: Session;
let support: Session;
let other: Session;
let slug: string;
let tenantId: string;

const as = (s: Session, body?: unknown) => ({ token: s.accessToken, body });
const me = async (s: Session) => (await api<BusinessMe>(h, 'GET', '/v1/business/me', as(s))).body;

beforeAll(async () => {
  h = await startHarness();
  const hq = await registerTenant(h, 'SampConnect HQ');
  consoleAdmin = hq.session;
  await grantPlatformRole(h, consoleAdmin, 'owner');
  const ws = await registerTenant(h, 'Frequent Research');
  owner = ws.session;
  slug = ws.slug;
  tenantId = owner.tenant.tenantId;
  sales = await inviteAndLogin(h, owner, slug, 'Sara Sales');
  support = await inviteAndLogin(h, owner, slug, 'Sam Support');
  other = await inviteAndLogin(h, owner, slug, 'Olive Other');
}, 90_000);

afterAll(async () => {
  await h?.close();
});

describe('Business is off until SampConnect turns it on', () => {
  it('nobody sees it and every Business route refuses', async () => {
    expect(await me(owner)).toMatchObject({ enabled: false, seat: false, modules: [] });
    expect(await me(sales)).toMatchObject({ enabled: false, seat: false });
    const crm = await api<{ error: { details: { reason: string; why: string } } }>(
      h,
      'GET',
      '/v1/business/crm/contacts',
      as(owner),
    );
    expect(crm.status).toBe(403);
    expect(crm.body.error.details).toMatchObject({ reason: 'business', why: 'off' });
    // The customer-conversation engine behind Business Inbox is closed too.
    expect((await api(h, 'GET', '/v1/inbox/conversations', as(owner))).status).toBe(403);
    expect((await api(h, 'GET', '/v1/connectors', as(owner))).status).toBe(403);
    // The owner can't hand out seats either.
    expect(
      (await api(h, 'PUT', `/v1/business/access/${sales.user.userId}`, as(owner, { seat: true })))
        .status,
    ).toBe(403);
  });

  it('only console admins with billing powers can turn it on', async () => {
    const r = await api(h, 'PUT', `/v1/platform/orgs/${tenantId}/business`, {
      ...as(owner),
      body: { enabled: true, modules: ['inbox', 'crm', 'profile'], maxSeats: 3 },
    });
    expect(r.status).toBe(403);
  });

  it('the console turns it on with modules and seats', async () => {
    const r = await api<ConsoleBusinessView>(h, 'PUT', `/v1/platform/orgs/${tenantId}/business`, {
      ...as(consoleAdmin),
      body: { enabled: true, modules: ['crm', 'profile', 'ads'], maxSeats: 2 },
    });
    expect(r.status).toBe(200);
    // The Advertisement Manager isn't built yet: it can't be offered as working.
    expect(r.body).toMatchObject({ enabled: true, modules: ['crm', 'profile'], maxSeats: 2 });
    expect(r.body.seatsUsed).toBe(1);
    const got = await api<ConsoleBusinessView>(
      h,
      'GET',
      `/v1/platform/orgs/${tenantId}/business`,
      as(consoleAdmin),
    );
    expect(got.body).toMatchObject({ enabled: true, modules: ['crm', 'profile'], fromPlan: false });
  });
});

describe('the owner picks the people', () => {
  it('owner always has Business; members wait for a seat', async () => {
    expect(await me(owner)).toMatchObject({
      enabled: true,
      seat: true,
      modules: ['crm', 'profile'],
      canManage: true,
    });
    expect(await me(sales)).toMatchObject({ enabled: true, seat: false, modules: [] });
    const r = await api<{ error: { details: { why: string } } }>(
      h,
      'GET',
      '/v1/business/crm/contacts',
      as(sales),
    );
    expect(r.status).toBe(403);
    expect(r.body.error.details.why).toBe('no_seat');
  });

  it('members can’t manage access', async () => {
    expect((await api(h, 'GET', '/v1/business/access', as(sales))).status).toBe(403);
    expect(
      (await api(h, 'PUT', `/v1/business/access/${sales.user.userId}`, as(sales, { seat: true })))
        .status,
    ).toBe(403);
  });

  it('gives a seat within the allowed modules, live to that person', async () => {
    const sock = await connect(h, sales.accessToken);
    const ev = nextEvent(sock, 'business:changed');
    const bad = await api(h, 'PUT', `/v1/business/access/${sales.user.userId}`, {
      ...as(owner),
      body: { seat: true, modules: ['crm', 'inbox'] },
    });
    expect(bad.status).toBe(400);
    const r = await api<BusinessAccessView>(h, 'PUT', `/v1/business/access/${sales.user.userId}`, {
      ...as(owner),
      body: { seat: true, modules: ['crm'] },
    });
    expect(r.status).toBe(200);
    expect(r.body.seatsUsed).toBe(2);
    expect(r.body.people.find((p) => p.userId === sales.user.userId)).toMatchObject({
      seat: true,
      modules: ['crm'],
    });
    expect(await ev).toMatchObject({ area: 'access' });
    sock.close();
    expect(await me(sales)).toMatchObject({ seat: true, modules: ['crm'] });
    // Not given the profile module.
    const p = await api<{ error: { details: { why: string } } }>(
      h,
      'GET',
      '/v1/business/profile',
      as(sales),
    );
    expect(p.status).toBe(403);
    expect(p.body.error.details.why).toBe('not_given');
  });

  it('refuses a seat past the console limit', async () => {
    const r = await api<{ error: { message: string } }>(
      h,
      'PUT',
      `/v1/business/access/${support.user.userId}`,
      as(owner, { seat: true, modules: ['crm'] }),
    );
    expect(r.status).toBe(409);
    expect(r.body.error.message).toContain('2 people');
  });

  it('the console raises seats and the owner adds another person', async () => {
    await api(h, 'PUT', `/v1/platform/orgs/${tenantId}/business`, {
      ...as(consoleAdmin),
      body: { enabled: true, modules: ['crm', 'profile', 'inbox'], maxSeats: 3 },
    });
    const r = await api<BusinessAccessView>(
      h,
      'PUT',
      `/v1/business/access/${support.user.userId}`,
      as(owner, { seat: true, modules: ['crm', 'inbox'] }),
    );
    expect(r.status).toBe(200);
    expect(r.body.allowed).toEqual(['inbox', 'crm', 'profile']);
    expect(await me(support)).toMatchObject({ modules: ['inbox', 'crm'] });
    // Business Inbox now opens for them, and stays closed for people without Business.
    expect((await api(h, 'GET', '/v1/inbox/conversations', as(support))).status).toBe(200);
    expect((await api(h, 'GET', '/v1/inbox/conversations', as(other))).status).toBe(403);
  });
});

describe('sections turned on later', () => {
  it('says what is missing and who can add it', async () => {
    const all = BUILT_BUSINESS_MODULES;
    const old: BusinessModuleKey[] = ['inbox', 'crm', 'profile'];
    const set = async (modules: BusinessModuleKey[]) =>
      (
        await api<ConsoleBusinessView>(h, 'PUT', `/v1/platform/orgs/${tenantId}/business`, {
          ...as(consoleAdmin),
          body: { enabled: true, modules, maxSeats: 3 },
        })
      ).body;
    expect((await me(owner)).more).toEqual({
      notGiven: [],
      notOn: all.filter((m) => !old.includes(m)),
    });
    // The console turns everything on: the owner has it at once, the others are told to ask.
    expect((await set([...all])).peopleMissing).toBe(2);
    expect((await me(owner)).modules).toEqual(all);
    expect((await me(owner)).more).toEqual({ notGiven: [], notOn: [] });
    const s = await me(support);
    expect(s.modules).toEqual(['inbox', 'crm']);
    expect(s.more).toEqual({
      notGiven: all.filter((m) => !s.modules.includes(m)),
      notOn: [],
    });
    expect((await me(other)).more).toBeUndefined();
    // A role is a choice, so it is not "missing" sections.
    await api(
      h,
      'PUT',
      `/v1/business/access/${support.user.userId}`,
      as(owner, { seat: true, roleId: 'admin' }),
    );
    expect((await me(support)).modules).toEqual(all);
    expect((await set([...all])).peopleMissing).toBe(1);
    // As before for the tests below.
    await api(
      h,
      'PUT',
      `/v1/business/access/${support.user.userId}`,
      as(owner, { seat: true, modules: ['crm', 'inbox'] }),
    );
    await set(old);
  });
});

describe('business profile', () => {
  it('starts from the workspace name and only the owner edits it', async () => {
    const r = await api<BusinessProfile & { canEdit: boolean }>(
      h,
      'GET',
      '/v1/business/profile',
      as(owner),
    );
    expect(r.body).toMatchObject({ name: 'Frequent Research', canEdit: true, updatedAt: null });
    const bad = await api(h, 'PUT', '/v1/business/profile', {
      ...as(owner),
      body: {
        name: 'Frequent Research',
        hours: [{ day: 1, closed: false, open: '18:00', close: '09:00' }],
      },
    });
    expect(bad.status).toBe(400);
    const ok = await api<BusinessProfile>(h, 'PUT', '/v1/business/profile', {
      ...as(owner),
      body: {
        name: 'Frequent Research',
        category: 'Market research',
        email: 'Hello@FrequentResearch.example',
        website: 'https://frequentresearch.example',
        hours: [
          { day: 2, closed: false, open: '09:30', close: '18:00' },
          { day: 1, closed: false, open: '09:30', close: '18:00' },
          { day: 0, closed: true, open: '00:00', close: '00:01' },
        ],
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.email).toBe('hello@frequentresearch.example');
    expect(ok.body.hours.map((x) => x.day)).toEqual([0, 1, 2]);
  });
});

describe('CRM: contacts, pipeline, deals, follow-ups', () => {
  let company: CrmContactDetail;
  let lead: CrmContactDetail;
  let stages: CrmStage[];
  let deal: CrmDeal;

  it('creates a company and a lead with an owner and source', async () => {
    const c = await api<CrmContactDetail>(h, 'POST', '/v1/business/crm/contacts', {
      ...as(sales),
      body: {
        kind: 'company',
        name: 'Acme Panels',
        website: 'https://acme.example',
        source: 'event',
      },
    });
    expect(c.status).toBe(201);
    company = c.body;
    const l = await api<CrmContactDetail>(h, 'POST', '/v1/business/crm/contacts', {
      ...as(sales),
      body: {
        name: 'Nina Rao',
        title: 'Head of Insights',
        companyId: company.id,
        emails: ['Nina@Acme.example'],
        phones: ['+91 98765 43210'],
        source: 'referral',
        ownerId: sales.user.userId,
        tags: ['panel', 'q1'],
        consent: { email: 'opted_in' },
      },
    });
    expect(l.status).toBe(201);
    lead = l.body;
    expect(lead).toMatchObject({
      companyName: 'Acme Panels',
      emails: ['nina@acme.example'],
      lifecycle: 'lead',
      owner: { userId: sales.user.userId },
    });
    expect(lead.score.value).toBeGreaterThan(30);
    expect(lead.activities[0]).toMatchObject({ kind: 'created' });
  });

  it('refuses an owner without CRM', async () => {
    const r = await api(h, 'PATCH', `/v1/business/crm/contacts/${lead.id}`, {
      ...as(sales),
      body: { ownerId: other.user.userId },
    });
    expect(r.status).toBe(400);
  });

  it('lists and filters, with counts', async () => {
    const all = await api<CrmContactList>(h, 'GET', '/v1/business/crm/contacts', as(support));
    expect(all.body.total).toBe(2);
    expect(all.body.counts).toMatchObject({ all: 2, companies: 1, leads: 1 });
    const mine = await api<CrmContactList>(
      h,
      'GET',
      '/v1/business/crm/contacts?filter=mine',
      as(sales),
    );
    expect(mine.body.items.map((x) => x.name)).toEqual(['Nina Rao']);
    const q = await api<CrmContactList>(h, 'GET', '/v1/business/crm/contacts?q=acme', as(sales));
    expect(q.body.items.map((x) => x.name).sort()).toEqual(['Acme Panels', 'Nina Rao']);
  });

  it('seeds the recommended pipeline', async () => {
    const r = await api<PipelineView>(h, 'GET', '/v1/business/crm/pipeline', as(sales));
    stages = r.body.stages;
    expect(stages.map((s) => s.name)).toEqual([
      'New Lead',
      'Contacted',
      'Qualified',
      'Proposal Sent',
      'Negotiation',
      'Won',
      'Lost',
    ]);
    expect(r.body.canEditStages).toBe(false);
  });

  it('creates a deal and moves it through the stages, live', async () => {
    const d = await api<CrmDeal>(h, 'POST', '/v1/business/crm/deals', {
      ...as(sales),
      body: { title: 'Panel study 2027', contactId: lead.id, value: 250000, currency: 'INR' },
    });
    expect(d.status).toBe(201);
    deal = d.body;
    expect(deal).toMatchObject({
      stageId: stages[0]!.id,
      status: 'open',
      companyName: 'Acme Panels',
    });
    const sock = await connect(h, support.accessToken);
    const ev = nextEvent(sock, 'business:changed');
    const moved = await api<CrmDeal>(h, 'PATCH', `/v1/business/crm/deals/${deal.id}`, {
      ...as(support),
      body: { stageId: stages[3]!.id },
    });
    expect(moved.body).toMatchObject({ status: 'open', stageId: stages[3]!.id });
    expect(await ev).toMatchObject({ area: 'deals', id: deal.id });
    sock.close();
    const won = await api<CrmDeal>(h, 'PATCH', `/v1/business/crm/deals/${deal.id}`, {
      ...as(sales),
      body: { stageId: stages[5]!.id },
    });
    expect(won.body).toMatchObject({ status: 'won' });
    expect(won.body.closedAt).not.toBeNull();
    const c = await api<CrmContactDetail>(
      h,
      'GET',
      `/v1/business/crm/contacts/${lead.id}`,
      as(sales),
    );
    expect(c.body.lifecycle).toBe('customer');
    expect(c.body.activities.map((a) => a.kind)).toEqual(
      expect.arrayContaining(['won', 'stage', 'created']),
    );
    const board = await api<PipelineView>(h, 'GET', '/v1/business/crm/pipeline', as(sales));
    expect(board.body.wonThisMonth).toEqual({ INR: 250000 });
  });

  it('follow-ups: due list, done, and the contact’s next date', async () => {
    const due = new Date(Date.now() - 3600_000).toISOString();
    const missing = await api(h, 'POST', '/v1/business/crm/activities', {
      ...as(sales),
      body: { kind: 'follow_up', text: 'Call back', contactId: lead.id },
    });
    expect(missing.status).toBe(400);
    const f = await api<CrmActivity>(h, 'POST', '/v1/business/crm/activities', {
      ...as(sales),
      body: { kind: 'follow_up', text: 'Send the renewal quote', contactId: lead.id, dueAt: due },
    });
    expect(f.status).toBe(201);
    expect(f.body).toMatchObject({ done: false, assignee: { userId: sales.user.userId } });
    const list = await api<CrmFollowUps>(h, 'GET', '/v1/business/crm/follow-ups', as(sales));
    expect(list.body.overdue.map((a) => a.id).concat(list.body.today.map((a) => a.id))).toContain(
      f.body.id,
    );
    const c = await api<CrmContactDetail>(
      h,
      'GET',
      `/v1/business/crm/contacts/${lead.id}`,
      as(sales),
    );
    expect(c.body.nextFollowUpAt).not.toBeNull();
    const done = await api<CrmActivity>(h, 'PUT', `/v1/business/crm/activities/${f.body.id}/done`, {
      ...as(sales),
      body: { done: true },
    });
    expect(done.body.done).toBe(true);
    const after = await api<CrmContactDetail>(
      h,
      'GET',
      `/v1/business/crm/contacts/${lead.id}`,
      as(sales),
    );
    expect(after.body.nextFollowUpAt).toBeNull();
  });

  it('only the owner edits stages; removing a stage with deals needs a target', async () => {
    const body = {
      stages: stages
        .filter((s) => s.name !== 'Negotiation')
        .map((s) => ({ id: s.id, name: s.name, color: s.color, kind: s.kind })),
    };
    expect((await api(h, 'PUT', '/v1/business/crm/pipeline/stages', as(sales, body))).status).toBe(
      403,
    );
    const open = await api<CrmDeal>(h, 'POST', '/v1/business/crm/deals', {
      ...as(sales),
      body: { title: 'Tracker refresh', contactId: company.id, stageId: stages[4]!.id },
    });
    expect(open.body.companyId).toBe(company.id);
    const need = await api<{ error: { details: { reason: string } } }>(
      h,
      'PUT',
      '/v1/business/crm/pipeline/stages',
      as(owner, body),
    );
    expect(need.status).toBe(400);
    expect(need.body.error.details.reason).toBe('move_deals');
    const ok = await api<CrmStage[]>(h, 'PUT', '/v1/business/crm/pipeline/stages', {
      ...as(owner),
      body: { ...body, moveTo: stages[3]!.id },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.map((s) => s.name)).not.toContain('Negotiation');
    const d = await api<CrmDeal>(h, 'GET', `/v1/business/crm/deals/${open.body.id}`, as(sales));
    expect(d.body.stageId).toBe(stages[3]!.id);
    const twoWon = await api(h, 'PUT', '/v1/business/crm/pipeline/stages', {
      ...as(owner),
      body: { stages: [...body.stages, { name: 'Won again', color: '#10b981', kind: 'won' }] },
    });
    expect(twoWon.status).toBe(400);
  });

  it('links a Business Inbox customer once', async () => {
    const { TenantDb } = await import('../src/database/tenant-db.js');
    const client = await h.app.get(TenantDb).for(tenantId).client_profiles.insertOne({
      name: 'Walk-in Customer',
      company: null,
      email: null,
      phone: null,
      title: null,
      tags: [],
      ownerId: null,
      mergedInto: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const none = await api<{ contact: null }>(
      h,
      'GET',
      `/v1/business/crm/inbox-clients/${client._id}`,
      as(support),
    );
    expect(none.body.contact).toBeNull();
    const made = await api<CrmContactDetail>(h, 'POST', '/v1/business/crm/contacts', {
      ...as(support),
      body: { name: 'Walk-in Customer', inboxClientId: client._id },
    });
    expect(made.status).toBe(201);
    expect(made.body.source).toBe('inbox');
    const again = await api(h, 'POST', '/v1/business/crm/contacts', {
      ...as(support),
      body: { name: 'Walk-in Customer', inboxClientId: client._id },
    });
    expect(again.status).toBe(409);
    const found = await api<{ contact: { id: string } }>(
      h,
      'GET',
      `/v1/business/crm/inbox-clients/${client._id}`,
      as(support),
    );
    expect(found.body.contact.id).toBe(made.body.id);
  });

  it('turning Business off closes everything; turning it on restores people', async () => {
    await api(h, 'PUT', `/v1/platform/orgs/${tenantId}/business`, {
      ...as(consoleAdmin),
      body: { enabled: false, modules: [], maxSeats: 3 },
    });
    expect(await me(sales)).toMatchObject({ enabled: false, seat: false });
    expect((await api(h, 'GET', '/v1/business/crm/pipeline', as(sales))).status).toBe(403);
    await api(h, 'PUT', `/v1/platform/orgs/${tenantId}/business`, {
      ...as(consoleAdmin),
      body: { enabled: true, modules: ['crm', 'profile', 'inbox'], maxSeats: 3 },
    });
    expect(await me(sales)).toMatchObject({ seat: true, modules: ['crm'] });
    expect((await api(h, 'GET', '/v1/business/crm/pipeline', as(sales))).status).toBe(200);
  });

  it('only the creator, record owner or workspace owner deletes', async () => {
    expect(
      (await api(h, 'DELETE', `/v1/business/crm/contacts/${company.id}`, as(support))).status,
    ).toBe(403);
    expect(
      (await api(h, 'DELETE', `/v1/business/crm/contacts/${company.id}`, as(owner))).status,
    ).toBe(200);
    const c = await api<CrmContactDetail>(
      h,
      'GET',
      `/v1/business/crm/contacts/${lead.id}`,
      as(sales),
    );
    expect(c.body.companyId).toBeNull();
  });
});
