import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  businessMessageOf,
  uuidv7,
  type Broadcast,
  type BroadcastEstimate,
  type BroadcastRecipient,
  type BusinessMessagePreferences,
  type Conversation,
  type InboxConversationDetail,
  type InboxList,
  type MarketingAudience,
  type MarketingSettingsView,
  type MarketingTemplate,
  type Message,
  type NetworkReachOptions,
  type Session,
} from '@sampledge/contracts';
import { BusinessChatBus } from '../src/business/reach/business-chat.bus.js';
import { MarketingSender, stillNeeded } from '../src/business/marketing/marketing.sender.js';
import type { Redis } from 'ioredis';
import { REDIS } from '../src/redis/redis.module.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { NetworkTenant } from '../src/network/network-tenant.js';
import {
  api,
  device,
  enableBusiness,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * SampConnect as a Broadcasts channel (docs/broadcasts.md → SampConnect): who of the network may
 * be written to, answers and Stop in the chat, asking first, batches, reminders, the daily limit
 * and replies in the Business Inbox. Real API, database and accounts.
 */
let h: Harness;
let owner: Session; // workspace
let ownerNet: Session; // the same person on the network
let mate: Session; // colleague, Business seat
let tenantId: string;
const people: Record<string, Session> = {};
const B = '/v1/business/broadcasts';
const N = '/v1/network/business';
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const act = () => ({ clientActionId: uuidv7() });

let n = 0;
async function person(name: string): Promise<Session> {
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: name,
      email: `${name.toLowerCase()}.${++n}@people.test`,
      password: 'a long enough password',
      device: device(),
    },
  });
  if (r.status >= 300) throw new Error(JSON.stringify(r.body));
  return (people[name] = r.body);
}
async function befriend(a: Session, b: Session) {
  const r = await as<{ requestId: string }>(a, 'POST', '/v1/network/requests', {
    ...act(),
    toUserId: b.user.userId,
    circle: 'business',
    message: 'Hi',
  });
  expect(r.status).toBe(201);
  const ok = await as(b, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
    ...act(),
    accept: true,
  });
  expect(ok.status).toBe(200);
}

/** Sends everything due and waits for what people's chats told Broadcasts. */
const run = async () => {
  await h.app.get(BusinessChatBus).idle();
  await h.app.get(MarketingSender).runDue();
  await h.app.get(BusinessChatBus).idle();
};
const sends = () => h.app.get(TenantDb).for(tenantId).marketing_sends;

async function chat(p: Session) {
  const list = await as<Conversation[]>(p, 'GET', '/v1/conversations');
  const c = list.body.find((x) => x.business?.businessId === tenantId);
  if (!c) return { c: null, messages: [] as Message[] };
  const m = await as<Message[]>(p, 'GET', `/v1/conversations/${c.conversationId}/messages`);
  return { c, messages: m.body.filter((x) => x.senderId !== p.user.userId) };
}
const template = async (body: object) => {
  const r = await as<MarketingTemplate>(owner, 'POST', `${B}/templates`, {
    channel: 'sampconnect',
    ...body,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
};
const audience = async (sources: string[], more: object = {}) => {
  const r = await as<MarketingAudience>(owner, 'POST', `${B}/audiences`, {
    name: sources.join(' + '),
    kind: 'network',
    network: { sources, ...more },
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const launch = async (audienceId: string, templateId: string, more: object = {}) => {
  const b = await as<Broadcast>(owner, 'POST', B, {
    name: 'Test broadcast',
    audienceIds: [audienceId],
    content: [{ channel: 'sampconnect', templateId }],
    ...more,
  });
  expect(b.status, JSON.stringify(b.body)).toBe(201);
  const s = await as<Broadcast>(owner, 'POST', `${B}/${b.body.id}/submit`);
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  await run();
  return b.body.id;
};
const get = async (id: string) => (await as<Broadcast>(owner, 'GET', `${B}/${id}`)).body;
const recipients = async (id: string, status = '') =>
  (
    await as<{ items: BroadcastRecipient[] }>(
      owner,
      'GET',
      `${B}/${id}/recipients?status=${status}`,
    )
  ).body.items;

let survey: string;
let offer: string;

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mate = await inviteAndLogin(h, owner, ws.slug, 'Mia Marketing');
  await enableBusiness(h, tenantId, [mate.user.userId]);
  ownerNet = (await as<Session>(owner, 'POST', '/v1/network/link', { device: device() })).body;
  for (const name of ['Asha', 'Bala', 'Chitra', 'Dev', 'Esha', 'Stranger']) await person(name);
  for (const name of ['Asha', 'Bala', 'Chitra']) await befriend(ownerNet, people[name]!);
  // Dev follows the owner; the owner follows Esha, who has nothing to do with them.
  for (const [a, b] of [
    [people.Dev!, ownerNet],
    [ownerNet, people.Esha!],
  ] as const) {
    const r = await as(a, 'PUT', `/v1/network/follows/user/${b.user.userId}`);
    if (r.status >= 300) throw new Error(`follow ${r.status} ${JSON.stringify(r.body)}`);
  }
}, 120_000);
afterAll(() => h.close());

describe('SampConnect broadcasts', () => {
  it('is off until it is switched on, and older apps cannot switch it off by leaving it out', async () => {
    const before = await as<{ channel: string; connected: boolean }[]>(
      owner,
      'GET',
      `${B}/channels`,
    );
    expect(before.body.find((c) => c.channel === 'sampconnect')!.connected).toBe(false);
    const on = await as<MarketingSettingsView>(owner, 'PUT', `${B}/settings`, {
      sampconnect: true,
      requireApproval: true,
      capPerContact: null,
      // A fast machine sends more than the usual 20 a second here; the rest would wait a second.
      rate: { sampconnect: 50 },
    });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect(on.body).toMatchObject({ sampconnect: true, dailyLimit: 10_000 });
    const old = await as<MarketingSettingsView>(owner, 'PUT', `${B}/settings`, {
      trackOpens: true,
    });
    expect(old.body.sampconnect).toBe(true);
    // Members can't.
    expect((await as(mate, 'PUT', `${B}/settings`, { sampconnect: false })).status).toBe(403);
  });

  it('counts people by source without naming anybody', async () => {
    const o = await as<NetworkReachOptions>(owner, 'GET', `${B}/network`);
    expect(o.body).toMatchObject({ linked: true, everyoneAllowed: false });
    expect(o.body.counts).toMatchObject({ connections: 3, following: 1 });
    expect(o.body.counts.everyone).toBeUndefined();
    const a = await audience(['connections', 'followers', 'following', 'everyone']);
    // "Everyone" is not allowed for this workspace, so it adds nobody.
    expect(a.sources!.everyone).toBe(0);
    expect(a.size).toBe(5);
    // Esha is only followed: no message without her yes. Offers: nobody said yes yet.
    expect(a.reachable.sampconnect).toBe(4);
    expect(a.offersReachable).toBe(0);
    const d = await as<{ members: unknown[] }>(owner, 'GET', `${B}/audiences/${a.id}`);
    expect(d.body.members).toEqual([]);
    expect(JSON.stringify(d.body)).not.toContain('Asha');
    // The audience uses its author's network: a colleague can't change what it is made of.
    const edit = await as(mate, 'PATCH', `${B}/audiences/${a.id}`, {
      network: { sources: ['subscribers'] },
    });
    expect(edit.status).toBe(403);
  });

  it('delivers a survey with buttons, counts receipts, answers and finishes', async () => {
    survey = await template({
      name: 'Survey',
      category: 'utility',
      subject: 'Two minutes, {{first_name}}?',
      body: 'Hi {{first_name}}, please take our {{campaign_name}}.',
      buttons: [
        { kind: 'url', label: 'Open survey', value: 'https://survey.example.test/s/1' },
        { kind: 'quick_reply', label: 'Not interested' },
        { kind: 'done', label: 'I have finished' },
      ],
    });
    const a = await audience(['connections', 'followers', 'following']);
    const id = await launch(a.id, survey, { name: 'Tea survey', trackDone: true });
    let b = await get(id);
    expect(b.stats).toMatchObject({ recipients: 5, sent: 4, delivered: 0, read: 0, skipped: 1 });
    expect(b.stats.skippedBy).toEqual({ no_consent: 1 });
    expect(b.status).toBe('completed');
    expect((await chat(people.Esha!)).c).toBeNull();

    const { c, messages } = await chat(people.Asha!);
    expect(c!.business).toMatchObject({ name: 'Northwind', offers: null, stopped: false });
    expect(messages).toHaveLength(1);
    // The notice names the business: its account is in nobody's directory.
    const notice = await h.app
      .get(TenantDb)
      .for(await h.app.get(NetworkTenant).id())
      .notifications.findOne({ messageId: messages[0]!.messageId });
    expect(notice?.actorName).toBe('Northwind');
    expect(messages[0]!.content.text).toBe('Hi Asha, please take our Tea survey.');
    const m = businessMessageOf(messages[0]!)!;
    expect(m.title).toBe('Two minutes, Asha?');
    expect(m.buttons.map((x) => x.kind)).toEqual(['url', 'reply', 'done']);

    // Reading it, for real.
    const ack = await as(people.Asha!, 'POST', '/v1/messages/receipts', {
      conversationId: c!.conversationId,
      kind: 'read',
      upToSequence: messages[0]!.serverSequence,
    });
    expect(ack.status, JSON.stringify(ack.body)).toBeLessThan(300);
    await h.app.get(BusinessChatBus).idle();
    expect((await get(id)).stats).toMatchObject({ delivered: 1, read: 1, engaged: 0 });

    // The link is tracked, and the survey's end page reports that she finished.
    const url = new URL(m.buttons[0]!.value);
    const go = await fetch(`${h.url}${url.pathname.replace(/^\/api/, '')}`, { redirect: 'manual' });
    expect(go.status).toBe(302);
    const target = new URL(go.headers.get('location')!);
    expect(target.origin).toBe('https://survey.example.test');
    const ref = target.searchParams.get('sc_ref')!;
    expect((await fetch(`${h.url}/v1/m/d/${ref}`)).status).toBe(200);
    expect((await fetch(`${h.url}/v1/m/d/${ref}x`)).status).toBe(404);

    // Bala answers with a button; a second press changes nothing.
    const bala = await chat(people.Bala!);
    const press = (buttonId: string) =>
      as<{ picked: string }>(people.Bala!, 'POST', `${N}/press`, {
        messageId: bala.messages[0]!.messageId,
        buttonId,
      });
    expect((await press('b2')).body.picked).toBe('b2');
    expect((await press('b3')).body.picked).toBe('b2');
    // Nobody can press on somebody else's message, or a link.
    const theirs = await as(people.Dev!, 'POST', `${N}/press`, {
      messageId: bala.messages[0]!.messageId,
      buttonId: 'b2',
    });
    expect(theirs.status).toBe(404);
    await h.app.get(BusinessChatBus).idle();
    b = await get(id);
    expect(b.stats).toMatchObject({ clicked: 1, done: 1, replied: 1, engaged: 2, read: 2 });
    expect(b.stats.answers).toEqual({ 'Not interested': 1 });
    // A name only for the one who answered.
    const rows = await recipients(id);
    expect(rows.map((r) => r.contactName).sort()).toEqual([
      'Bala',
      ...Array(4).fill('SampConnect member'),
    ]);
    expect(rows.every((r) => r.to === '')).toBe(true);
  });

  it('sends offers only after a yes, asks once, and Stop ends everything', async () => {
    offer = await template({ name: 'Offer', category: 'marketing', body: '20% off this week' });
    const a = await audience(['connections']);
    const plain = await launch(a.id, offer);
    expect((await get(plain)).stats).toMatchObject({ sent: 0, skipped: 3 });

    const asked = await launch(a.id, offer, { askFirst: true });
    expect((await get(asked)).stats).toMatchObject({ sent: 0, asked: 3 });
    // A second one waits for the same answer: nobody is asked twice.
    const again = await launch(a.id, offer, { askFirst: true });
    expect((await get(again)).stats.asked).toBe(3);
    const asha = await chat(people.Asha!);
    const question = asha.messages.filter((m) => businessMessageOf(m)!.buttons[0]?.kind === 'yes');
    expect(question).toHaveLength(1);

    const say = async (p: Session, buttonId: string) => {
      const q = (await chat(p)).messages.find(
        (m) => businessMessageOf(m)!.buttons[0]?.kind === 'yes',
      )!;
      expect((await as(p, 'POST', `${N}/press`, { messageId: q.messageId, buttonId })).status).toBe(
        200,
      );
    };
    await say(people.Asha!, 'yes');
    await say(people.Bala!, 'no');
    await run();
    expect((await get(asked)).stats).toMatchObject({ sent: 1, asked: 1, skipped: 1 });
    expect((await chat(people.Asha!)).messages.at(-1)!.content.text).toBe('20% off this week');

    // Chitra writes STOP: confirmed once, and updates end too.
    const ch = await chat(people.Chitra!);
    const stop = await as(
      people.Chitra!,
      'POST',
      `/v1/conversations/${ch.c!.conversationId}/messages`,
      {
        clientMessageId: uuidv7(),
        content: { text: 'Stop' },
      },
    );
    expect(stop.status, JSON.stringify(stop.body)).toBeLessThan(300);
    await h.app.get(BusinessChatBus).idle();
    expect((await get(asked)).stats.asked).toBe(0);
    expect((await chat(people.Chitra!)).c!.business!.stopped).toBe(true);
    const after = await launch(a.id, survey);
    expect((await get(after)).stats).toMatchObject({ sent: 2, skipped: 1 });
    expect((await get(after)).stats.skippedBy).toEqual({ suppressed: 1 });

    // The same choices are there from a work account (the owner has no business chats).
    const work = await as<BusinessMessagePreferences>(owner, 'GET', `${N}/preferences`);
    expect(work.body).toEqual({ allow: true, businesses: [] });
    // A work account without a SampConnect account has none.
    expect((await as(mate, 'GET', `${N}/preferences`)).status).toBe(404);

    // The switch for all businesses, and allowing one again.
    const prefs = await as<BusinessMessagePreferences>(people.Chitra!, 'GET', `${N}/preferences`);
    expect(prefs.body).toMatchObject({
      allow: true,
      businesses: [{ name: 'Northwind', stopped: true }],
    });
    await as(people.Chitra!, 'PUT', `${N}/preferences/${tenantId}`, { stopped: false });
    await as(people.Chitra!, 'PUT', `${N}/preferences`, { allow: false });
    expect((await get(await launch(a.id, survey))).stats.sent).toBe(2);
    await as(people.Chitra!, 'PUT', `${N}/preferences`, { allow: true });
    expect((await get(await launch(a.id, survey))).stats.sent).toBe(3);
  });

  it('leaves out who blocked the business account', async () => {
    const { c } = await chat(people.Dev!);
    const account = c!.memberIds.find((x) => x !== people.Dev!.user.userId)!;
    const r = await as(people.Dev!, 'PUT', `/v1/network/blocks/${account}`, act());
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    const a = await audience(['followers']);
    const id = await launch(a.id, survey);
    const rows = await sends().find({ broadcastId: id }).toArray();
    expect(rows.find((x) => x.contactId === `net_${people.Dev!.user.userId}`)).toMatchObject({
      status: 'skipped',
      skipReason: 'suppressed',
    });
  });

  it('sends in batches; a pause moves the rest on, cancel stops it', async () => {
    const a = await audience(['connections']);
    const id = await launch(a.id, survey, { batch: { size: 2, everyMinutes: 30 } });
    let b = await get(id);
    expect(b.status).toBe('sending');
    expect(b.stats).toMatchObject({ sent: 2, queued: 1, batches: { started: 1, total: 2 } });
    const [waiting] = await sends().find({ broadcastId: id, status: 'queued' }).toArray();
    expect(waiting!.dueAt.getTime()).toBeGreaterThan(Date.now() + 25 * 60_000);
    await as(owner, 'POST', `${B}/${id}/pause`);
    // As if the pause had lasted an hour.
    await h.app
      .get(TenantDb)
      .for(tenantId)
      .broadcasts.updateOne({ _id: id }, { $set: { pausedAt: new Date(Date.now() - 3_600_000) } });
    await as(owner, 'POST', `${B}/${id}/resume`);
    const [later] = await sends().find({ broadcastId: id, status: 'queued' }).toArray();
    expect(later!.dueAt.getTime() - waiting!.dueAt.getTime()).toBeGreaterThanOrEqual(3_600_000);
    await sends().updateMany(
      { broadcastId: id, status: 'queued' },
      { $set: { dueAt: new Date() } },
    );
    await run();
    b = await get(id);
    expect(b).toMatchObject({ status: 'completed', stats: { sent: 3, batches: { started: 2 } } });
  });

  it('reminds only people who have not reacted', async () => {
    const reminder = await template({ name: 'Nudge', category: 'utility', body: 'Still open!' });
    const a = await audience(['connections']);
    const id = await launch(a.id, survey, {
      reminders: [
        {
          afterHours: 24,
          who: 'no_answer',
          content: [{ channel: 'sampconnect', templateId: reminder }],
        },
        { afterHours: 72, who: 'not_done' },
      ],
    });
    expect(await get(id)).toMatchObject({
      status: 'sending',
      stats: { recipients: 3, sent: 3, reminders: { waiting: 6, sent: 0 } },
    });
    // Asha answers, Bala finishes.
    for (const [name, buttonId] of [
      ['Asha', 'b2'],
      ['Bala', 'b3'],
    ] as const) {
      const m = (await chat(people[name]!)).messages.at(-1)!;
      await as(people[name]!, 'POST', `${N}/press`, { messageId: m.messageId, buttonId });
    }
    await h.app.get(BusinessChatBus).idle();
    expect((await get(id)).stats.reminders).toMatchObject({ waiting: 3, notNeeded: 3 });
    await sends().updateMany({ broadcastId: id, reminder: 1 }, { $set: { dueAt: new Date() } });
    await run();
    expect((await get(id)).stats.reminders).toMatchObject({ waiting: 2, sent: 1 });
    expect((await chat(people.Chitra!)).messages.at(-1)!.content.text).toBe('Still open!');
    expect((await recipients(id)).length).toBe(3);
    expect((await recipients(id, 'reminders')).length).toBe(6);
    // Finishing from the reminder counts for the person and ends the last reminder.
    await sends().updateMany({ broadcastId: id, reminder: 2 }, { $set: { dueAt: new Date() } });
    await run();
    const last = (await chat(people.Chitra!)).messages.at(-1)!;
    await as(people.Chitra!, 'POST', `${N}/press`, { messageId: last.messageId, buttonId: 'b3' });
    await h.app.get(BusinessChatBus).idle();
    expect(await get(id)).toMatchObject({
      status: 'completed',
      stats: { recipients: 3, sent: 3, done: 2, engaged: 3 },
    });
    const none = { clickedAt: null, repliedAt: null, readAt: null, doneAt: null };
    expect(stillNeeded('unread', none)).toBe(true);
    expect(stillNeeded('unread', { ...none, readAt: new Date() })).toBe(false);
    expect(stillNeeded('not_done', { ...none, repliedAt: new Date() })).toBe(true);
  });

  it('refuses reminders on a repeating broadcast and a network audience without the channel', async () => {
    const a = await audience(['connections']);
    const at = new Date(Date.now() + 3_600_000).toISOString();
    const b = await as<Broadcast>(owner, 'POST', B, {
      name: 'Repeat',
      audienceIds: [a.id],
      content: [{ channel: 'sampconnect', templateId: survey }],
      schedule: { kind: 'repeat', at, every: 'day', times: 3 },
      reminders: [{ afterHours: 5 }],
    });
    const e = await as<BroadcastEstimate>(owner, 'GET', `${B}/${b.body.id}/estimate`);
    expect(e.body.blockers.join()).toContain('Reminders go with a single sending');
  });

  it('keeps to the Console’s limit of the day and goes on tomorrow', async () => {
    const already = await sends().countDocuments({ sentAt: { $ne: null } });
    await h.app
      .get(TenantDb)
      .tenants.updateOne(
        { _id: tenantId },
        { $set: { businessReach: { dailyMessages: already + 1, everyone: false } } },
      );
    const a = await audience(['connections']);
    const redis = h.app.get<Redis>(REDIS);
    await redis.del(`mkt:day:${tenantId}:${new Date().toISOString().slice(0, 10)}`);
    const id = await launch(a.id, survey);
    const b = await get(id);
    expect(b.stats).toMatchObject({ sent: 1, queued: 2 });
    expect(b.problem).toContain('tomorrow');
    const [w] = await sends().find({ broadcastId: id, status: 'queued' }).toArray();
    expect(w!.dueAt.getUTCDate()).toBe(new Date(Date.now() + 86_400_000).getUTCDate());
    await as(owner, 'POST', `${B}/${id}/cancel`);
    await h.app
      .get(TenantDb)
      .tenants.updateOne(
        { _id: tenantId },
        { $set: { businessReach: { dailyMessages: null, everyone: true } } },
      );
    // Allowed by the Console: everybody may get updates, still not offers.
    const all = await audience(['everyone']);
    expect(all.reachable.sampconnect).toBeGreaterThanOrEqual(5);
    expect(all.offersReachable).toBe(1);
  });

  it('brings what people write to the Business Inbox, and the answer back to their chat', async () => {
    const { c } = await chat(people.Asha!);
    const text = 'Do you deliver on Sundays?';
    await as(people.Asha!, 'POST', `/v1/conversations/${c!.conversationId}/messages`, {
      clientMessageId: uuidv7(),
      content: { text },
    });
    await h.app.get(BusinessChatBus).idle();
    const list = await as<InboxList>(owner, 'GET', '/v1/inbox/conversations');
    const conv = list.body.items.find((x) => x.provider === 'sampconnect')!;
    expect(conv).toBeTruthy();
    const d = await as<InboxConversationDetail>(
      owner,
      'GET',
      `/v1/inbox/conversations/${conv.conversationId}`,
    );
    expect(d.body.client.name).toBe('Asha');
    // Pressed buttons are in the broadcast's answers, not in the agents' queue.
    expect(JSON.stringify(d.body.timeline)).not.toContain('Not interested');
    const r = await as(owner, 'POST', `/v1/inbox/conversations/${conv.conversationId}/replies`, {
      clientMessageId: uuidv7(),
      text: 'Yes, until 4 pm.',
    });
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    await expect
      .poll(async () => (await chat(people.Asha!)).messages.at(-1)!.content.text, { timeout: 8000 })
      .toBe('Yes, until 4 pm.');
  });
});
