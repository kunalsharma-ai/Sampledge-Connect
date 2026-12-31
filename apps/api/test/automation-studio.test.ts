import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  businessMessageOf,
  uuidv7,
  type Broadcast,
  type ChatbotDetail,
  type ChatbotHome,
  type Conversation,
  type CrmContactDetail,
  type CrmContactList,
  type InboxConversationDetail,
  type InboxList,
  type MarketingAudience,
  type MarketingTemplate,
  type Message,
  type Session,
  type WebchatHome,
  type WebchatThread,
  type Workflow,
  type WorkflowLogEntry,
  type WorkflowRun,
  type WorkflowTestResult,
  type WorkflowVersion,
} from '@sampledge/contracts';
import { AutomationBus } from '../src/business/marketing/automation.bus.js';
import { dateFrom, nextFire } from '../src/business/marketing/automation.dates.js';
import { AutomationEngine } from '../src/business/marketing/automation.engine.js';
import {
  postWebhook,
  webhookSecret,
  webhookSignature,
} from '../src/business/marketing/automation.webhook.js';
import { MarketingSender } from '../src/business/marketing/marketing.sender.js';
import { BusinessChatBus } from '../src/business/reach/business-chat.bus.js';
import { TenantDb } from '../src/database/tenant-db.js';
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
 * Automation Studio (docs/automation.md): workflows started by conversations, chatbot choices,
 * broadcasts, connections, registrations, dates and birthdays; steps in the conversation and the
 * CRM; waiting for people; webhooks with retries; versions and the Console's limits.
 */
let h: Harness;
let owner: Session;
let ownerNet: Session;
let mia: Session; // Business seat, not a manager
let tenantId: string;
let bot: string;
let botKey: string;
let site: string;
const people: Record<string, Session> = {};
const A = '/v1/business/automation';
const B = '/v1/business/broadcasts';
const CRM = '/v1/business/crm';
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const db = () => h.app.get(TenantDb).for(tenantId);
const engine = () => h.app.get(AutomationEngine);

const settle = async () => {
  for (let i = 0; i < 2; i++) {
    await h.app.get(BusinessChatBus).idle();
    await h.app.get(AutomationBus).idle();
    await engine().runDue();
    await h.app.get(MarketingSender).runDue();
    await h.app.get(BusinessChatBus).idle();
    await h.app.get(AutomationBus).idle();
  }
  await engine().runDue();
};
const skipWaits = () =>
  db().marketing_enrollments.updateMany(
    { status: 'waiting' },
    { $set: { nextAt: new Date(Date.now() - 1000) } },
  );

async function person(name: string) {
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: name,
      email: `${name.toLowerCase()}@people.test`,
      password: 'a long enough password',
      device: device(),
    },
  });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return (people[name] = r.body);
}
async function befriend(b: Session) {
  const r = await as<{ requestId: string }>(ownerNet, 'POST', '/v1/network/requests', {
    clientActionId: uuidv7(),
    toUserId: b.user.userId,
    circle: 'business',
    message: 'Hi',
  });
  expect(r.status).toBe(201);
  await as(b, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
    clientActionId: uuidv7(),
    accept: true,
  });
}
class Visitor {
  readonly secret = randomBytes(32).toString('base64url');
  async send(body: object) {
    const res = await fetch(`${h.url}/v1/webchat/${site}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webchat-visitor': this.secret },
      body: JSON.stringify({ clientMessageId: randomUUID(), ...body }),
    });
    expect(res.status).toBe(200);
    return (await res.json()) as WebchatThread;
  }
  async thread() {
    const res = await fetch(`${h.url}/v1/webchat/${site}/messages`, {
      headers: { 'x-webchat-visitor': this.secret },
    });
    return (await res.json()) as WebchatThread;
  }
}
async function chat(p: Session) {
  await h.app.get(BusinessChatBus).idle();
  const list = await as<Conversation[]>(p, 'GET', '/v1/conversations');
  const c = list.body.find((x) => x.business?.businessId === tenantId);
  if (!c) return { id: '', messages: [] as Message[] };
  const m = await as<Message[]>(p, 'GET', `/v1/conversations/${c.conversationId}/messages`);
  return { id: c.conversationId, messages: m.body.filter((x) => x.senderId !== p.user.userId) };
}
/** Steps in a row, unless they say where they go. */
const chain = (steps: Record<string, unknown>[]) =>
  steps.map((s, i) => ({ id: `s${i + 1}`, next: steps[i + 1] ? `s${i + 2}` : null, ...s }));
const make = async (
  trigger: object,
  steps: Record<string, unknown>[],
  more: object = {},
  by = owner,
) => {
  const r = await as<Workflow>(by, 'POST', `${A}/workflows`, {
    name: 'Flow',
    trigger,
    start: 's1',
    steps: chain(steps),
    reentry: 'always',
    ...more,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const on = async (w: Workflow, by = owner) => {
  const r = await as<Workflow>(by, 'POST', `${A}/workflows/${w.id}/activate`);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const flow = async (...a: Parameters<typeof make>) => on(await make(...a));
const log = async (w: Workflow) =>
  (await as<WorkflowLogEntry[]>(owner, 'GET', `${A}/workflows/${w.id}/log`)).body
    .reverse()
    .filter((l) => l.stepId);
const runs = async (w: Workflow) =>
  (await as<{ items: WorkflowRun[] }>(owner, 'GET', `${A}/workflows/${w.id}/runs`)).body.items;
const contact = async (body: object) =>
  (await as<CrmContactDetail>(owner, 'POST', `${CRM}/contacts`, body)).body;

beforeAll(async () => {
  h = await startHarness({
    PUBLIC_WEB_URL: 'https://sc.example.test',
    FILES_URL_SECRET: 'a-test-secret-that-is-long-enough-for-this',
  });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  mia = await inviteAndLogin(h, owner, ws.slug, 'Mia Marketing');
  await enableBusiness(h, tenantId, [mia.user.userId]);
  ownerNet = (await as<Session>(owner, 'POST', '/v1/network/link', { device: device() })).body;
  for (const name of ['Asha', 'Bala', 'Chitra']) await befriend(await person(name));
  await as(owner, 'PUT', `${B}/settings`, {
    sampconnect: true,
    requireApproval: false,
    capPerContact: null,
    rate: { sampconnect: 50 },
  });
  const made = await as<ChatbotDetail>(owner, 'POST', '/v1/business/chatbots', { name: 'Welcome' });
  bot = made.body.bot.id;
  const f = made.body.bot.flow;
  for (const s of f.steps) if (s.kind === 'say') s.text = s.text.replace(/^\[.*/s, 'Our answer');
  await as(owner, 'PATCH', `/v1/business/chatbots/${bot}`, { flow: f });
  expect((await as(owner, 'POST', `/v1/business/chatbots/${bot}/publish`)).status).toBe(200);
  await as(owner, 'PUT', `/v1/business/chatbots/${bot}/sampconnect`, { on: true });
  botKey = (await as<ChatbotHome>(owner, 'GET', '/v1/business/chatbots')).body.chatLink.split(
    '/b/',
  )[1]!;
  expect(botKey).toBeTruthy();
  site = (
    await as<WebchatHome>(owner, 'POST', '/v1/business/webchat', {
      name: 'Main site',
      botId: bot,
      domains: ['shop.example.com'],
    })
  ).body.widgets[0]!.key;
}, 120_000);
afterAll(() => h.close());
// Each test has its own workflows.
beforeEach(() =>
  db().marketing_workflows.updateMany({}, { $set: { status: 'paused', nextFireAt: null } }),
);

const template = async (body: object) => {
  const r = await as<MarketingTemplate>(owner, 'POST', `${B}/templates`, {
    channel: 'sampconnect',
    category: 'utility',
    ...body,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
};
const connections = async () =>
  (
    await as<MarketingAudience>(owner, 'POST', `${B}/audiences`, {
      name: 'Connections',
      kind: 'network',
      network: { sources: ['connections'] },
    })
  ).body.id;
const launch = async (audienceId: string, templateId: string) => {
  const b = await as<Broadcast>(owner, 'POST', B, {
    name: 'Tea survey',
    audienceIds: [audienceId],
    content: [{ channel: 'sampconnect', templateId }],
    trackDone: true,
  });
  expect(b.status, JSON.stringify(b.body)).toBe(201);
  const sent = await as(owner, 'POST', `${B}/${b.body.id}/submit`);
  expect(sent.status, JSON.stringify(sent.body)).toBe(200);
  await settle();
  return b.body.id;
};
const press = async (p: Session, messageId: string, label: RegExp) => {
  const m = (await chat(p)).messages.find((x) => x.messageId === messageId)!;
  const b = businessMessageOf(m)!.buttons.find((x) => label.test(x.label))!;
  const r = await as(p, 'POST', '/v1/network/business/press', { messageId, buttonId: b.id });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
};

describe('conversations', () => {
  it('turns a website enquiry into one lead with a task, and writes in the chat', async () => {
    const w = await flow({ type: 'enquiry', enquiryFrom: 'website' }, [
      { type: 'follow_up', text: 'Too early', dueInDays: 0, assignee: 'owner' },
      { type: 'add_to_crm', addTags: ['website'] },
      { type: 'follow_up', text: 'Call them', dueInDays: 1, assignee: 'owner' },
      { type: 'reply_chat', text: 'Thanks, a colleague will look at it.' },
    ]);
    const other = await flow({ type: 'enquiry', enquiryFrom: 'sampconnect' }, [
      { type: 'close_chat' },
    ]);
    const v = new Visitor();
    await v.send({ text: 'Do you ship to Goa?' });
    await settle();
    expect((await log(w)).map((l) => [l.stepType, l.outcome])).toEqual([
      ['follow_up', 'skipped'],
      ['add_to_crm', 'done'],
      ['follow_up', 'done'],
      ['reply_chat', 'done'],
    ]);
    expect(await runs(other)).toHaveLength(0);
    const list = await as<CrmContactList>(owner, 'GET', `${CRM}/contacts?q=website`);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ source: 'website', tags: ['website'], consent: {} });
    // The run now names the contact.
    expect((await runs(w))[0]!.contact).toMatchObject({ id: list.body.items[0]!.id, inCrm: true });
    expect((await v.thread()).messages.at(-1)!.text).toBe('Thanks, a colleague will look at it.');
    const conv = await db().external_conversations.findOne({ provider: 'website' });
    const d = await as<InboxConversationDetail>(
      owner,
      'GET',
      `/v1/inbox/conversations/${conv!._id}`,
    );
    const said = d.body.timeline.flatMap((x) => (x.type === 'message' ? [x.message] : []));
    expect(said.at(-1)).toMatchObject({ direction: 'outbound', auto: true });
    // Writing on is not a second enquiry.
    await v.send({ text: 'Hello?' });
    await settle();
    expect(await runs(w)).toHaveLength(1);
  });

  it('never joins a guest to an existing contact by a typed email', async () => {
    await contact({ name: 'Real Ravi', emails: ['ravi@shop.test'] });
    const w = await flow({ type: 'asked_human', enquiryFrom: 'any' }, [
      { type: 'add_to_crm', addTags: [] },
    ]);
    const v = new Visitor();
    await v.send({ optionId: 'o_services' });
    await v.send({ text: 'Ravi' });
    await v.send({ text: 'ravi@shop.test' });
    await v.send({ text: 'Do you ship to Goa?' });
    await settle();
    const [l] = await log(w);
    expect(l).toMatchObject({ outcome: 'skipped' });
    expect(l!.detail).toContain('same email');
    const ravi = await as<CrmContactList>(owner, 'GET', `${CRM}/contacts?q=ravi@shop.test`);
    expect(ravi.body.items).toHaveLength(1);
    expect(ravi.body.items[0]!.inboxClientId).toBeNull();
  });

  it('starts on a chatbot choice, hands over with priority, and on resolving', async () => {
    const picked = await flow({ type: 'bot_option', botId: bot, answer: 'my applications' }, [
      { type: 'assign_chat', userId: mia.user.userId, priority: 'urgent' },
    ]);
    const solved = await flow({ type: 'chat_resolved', enquiryFrom: 'sampconnect' }, [
      { type: 'reply_chat', text: 'How did we do, {{first_name}}?' },
    ]);
    await as(people.Asha!, 'POST', '/v1/network/business/open', { key: botKey });
    const c = await chat(people.Asha!);
    const label = businessMessageOf(c.messages[0]!)!.buttons.find((b) => /applications/i.test(b.label))!.label; // prettier-ignore
    await db().marketing_workflows.updateOne(
      { _id: picked.id },
      { $set: { 'trigger.answer': label.toUpperCase() } },
    );
    engine().forget(tenantId);
    await press(people.Asha!, c.messages[0]!.messageId, /applications/i);
    await settle();
    const [mine] = (await as<InboxList>(mia, 'GET', '/v1/inbox/conversations?')).body.items;
    expect(mine).toMatchObject({ bot: 'human', priority: 'urgent', assigneeId: mia.user.userId });

    await as(owner, 'PATCH', `/v1/inbox/conversations/${mine!.conversationId}`, {
      status: 'resolved',
    });
    await settle();
    expect((await log(solved))[0]).toMatchObject({ outcome: 'done' });
    for (let i = 0; i < 40; i++) {
      if ((await chat(people.Asha!)).messages.at(-1)!.content.text === 'How did we do, Asha?')
        break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect((await chat(people.Asha!)).messages.at(-1)!.content.text).toBe('How did we do, Asha?');
  });
});

describe('broadcasts', () => {
  it('follows up who did not finish, wakes for who did, and gives an answer to the team', async () => {
    const survey = await template({
      name: 'Survey',
      body: 'Please take our survey.',
      buttons: [
        { kind: 'quick_reply', label: 'Call me' },
        { kind: 'done', label: 'I have finished' },
      ],
    });
    const again = await template({ name: 'Again', body: 'It is still open, {{first_name}}.' });
    const follow = await flow(
      { type: 'message_sent' },
      [
        { type: 'wait_reply', for: 'finish', amount: 3, unit: 'days' },
        {
          type: 'if',
          conditions: [{ kind: 'finished', negate: true }],
          yes: 's3',
          no: null,
          next: null,
        },
        { type: 'send', content: [{ channel: 'sampconnect', templateId: again }] },
      ],
      { exitOnReply: false },
    );
    const call = await flow({ type: 'answered', answer: 'call me' }, [
      { type: 'assign_chat', priority: 'high' },
    ]);
    await launch(await connections(), survey);
    let list = await runs(follow);
    expect(list).toHaveLength(3);
    expect(list.every((r) => r.status === 'waiting')).toBe(true);
    // Nobody is named before they write.
    expect(list.map((r) => r.contact!.name)).toContain('SampConnect member');
    expect(JSON.stringify(list)).not.toContain('Chitra');

    const last = async (p: Session) => (await chat(p)).messages.at(-1)!;
    await press(people.Bala!, (await last(people.Bala!)).messageId, /finished/);
    await press(people.Chitra!, (await last(people.Chitra!)).messageId, /Call me/);
    await settle();
    list = await runs(follow);
    expect(list.filter((r) => r.status === 'completed')).toHaveLength(1);
    expect(list.filter((r) => r.status === 'waiting')).toHaveLength(2);

    // The answer became a conversation of the Business Inbox, once.
    expect((await log(call))[0]).toMatchObject({ outcome: 'done' });
    const inbox = await as<InboxList>(owner, 'GET', '/v1/inbox/conversations?q=Chitra');
    expect(inbox.body.items).toHaveLength(1);
    expect(inbox.body.items[0]).toMatchObject({ priority: 'high' });

    await skipWaits();
    await settle();
    expect((await last(people.Chitra!)).content.text).toBe('It is still open, Chitra.');
    expect((await last(people.Bala!)).content.text).toBe('Please take our survey.');
    const lines = await log(follow);
    expect(lines.filter((l) => l.stepType === 'send' && l.outcome === 'done')).toHaveLength(2);
  });

  it('keeps to Stop: a workflow does not reach who does not want it', async () => {
    const t = await template({ name: 'Hello', body: 'Hello' });
    const audienceId = await connections();
    const me = await as<{ subscriptions?: unknown }>(
      people.Bala!,
      'PUT',
      `/v1/network/business/preferences/${tenantId}`,
      { stopped: true },
    );
    expect(me.status, JSON.stringify(me.body)).toBeLessThan(300);
    const w = await flow(
      { type: 'date', audienceId, at: new Date(Date.now() + 3_600_000).toISOString() },
      [{ type: 'send', content: [{ channel: 'sampconnect', templateId: t }] }],
    );
    expect(w.nextFireAt).toBeTruthy();
    expect(await engine().fireDue()).toBe(0);
    expect(await engine().fireDue(new Date(Date.now() + 3_700_000))).toBe(3);
    await settle();
    expect((await chat(people.Bala!)).messages.at(-1)!.content.text).not.toBe('Hello');
    expect((await chat(people.Asha!)).messages.at(-1)!.content.text).toBe('Hello');
    // Once means once.
    expect((await as<Workflow>(owner, 'GET', `${A}/workflows/${w.id}`)).body.nextFireAt).toBeNull();
    expect(await engine().fireDue(new Date(Date.now() + 9e7))).toBe(0);
  });
});

describe('people of SampConnect', () => {
  it('greets a new connection, but only those who came after it was turned on', async () => {
    const t = await template({ name: 'Intro', body: 'Nice to meet you, {{first_name}}.' });
    const w = await flow({ type: 'connected' }, [
      { type: 'send', content: [{ channel: 'sampconnect', templateId: t }] },
      { type: 'add_to_crm', addTags: [] },
    ]);
    expect(await engine().pollNew()).toBe(0);
    await befriend(await person('Devi'));
    expect(await engine().pollNew()).toBe(1);
    expect(await engine().pollNew()).toBe(0);
    await settle();
    expect((await chat(people.Devi!)).messages.at(-1)!.content.text).toBe(
      'Nice to meet you, Devi.',
    );
    // Who never wrote stays out of the CRM.
    expect((await log(w)).map((l) => l.outcome)).toEqual(['done', 'skipped']);
  });

  it('greets new registrations only when the Console allows writing to everyone', async () => {
    const t = await template({ name: 'Join', body: 'Welcome to SampConnect!' });
    const w = await make({ type: 'joined' }, [
      { type: 'send', content: [{ channel: 'sampconnect', templateId: t }] },
    ]);
    expect((await as(owner, 'POST', `${A}/workflows/${w.id}/activate`)).status).toBe(400);
    await h.app
      .get(TenantDb)
      .tenants.updateOne(
        { _id: tenantId },
        { $set: { businessReach: { dailyMessages: 1000, everyone: true } } },
      );
    await on(w);
    await person('Esha');
    expect(await engine().pollNew()).toBe(1);
    await settle();
    expect((await chat(people.Esha!)).messages.at(-1)!.content.text).toBe(
      'Welcome to SampConnect!',
    );
  });
});

describe('dates', () => {
  it('knows the next time by the clock of the business', () => {
    const at = (s: string) => new Date(s);
    const next = (t: object, now: string, tz = 'Asia/Kolkata') =>
      nextFire(
        { type: 'date', at: null, repeat: 'none', time: '09:00', ...t } as never,
        tz,
        at(now),
      )?.toISOString();
    // 9:00 in India is 3:30 UTC.
    expect(next({ type: 'yearly_date' }, '2027-01-01T03:00:00Z')).toBe('2027-01-01T03:30:00.000Z');
    expect(next({ type: 'yearly_date' }, '2027-01-01T03:30:00Z')).toBe('2027-01-02T03:30:00.000Z');
    const first = '2027-01-31T03:30:00.000Z';
    expect(next({ at: first }, '2027-01-01T00:00:00Z')).toBe(first);
    expect(next({ at: first }, '2027-02-01T00:00:00Z')).toBeUndefined();
    expect(next({ at: first, repeat: 'month' }, first)).toBe('2027-02-28T03:30:00.000Z');
    expect(next({ at: first, repeat: 'month' }, '2027-03-01T00:00:00Z')).toBe('2027-03-31T03:30:00.000Z'); // prettier-ignore
    expect(next({ at: first, repeat: 'week' }, first)).toBe('2027-02-07T03:30:00.000Z');
    expect(next({ at: first, repeat: 'day' }, first)).toBe('2027-02-01T03:30:00.000Z');
    // Summer time: 9:00 stays 9:00.
    const ny = '2027-03-10T14:00:00.000Z';
    expect(next({ at: ny, repeat: 'week' }, ny, 'America/New_York')).toBe('2027-03-17T13:00:00.000Z'); // prettier-ignore
    expect(dateFrom(at('2027-02-28T05:00:00Z'), 'Asia/Kolkata', 0)).toEqual(['-02-28', '-02-29']);
    expect(dateFrom(at('2028-02-28T05:00:00Z'), 'Asia/Kolkata', 0)).toEqual(['-02-28']);
    expect(dateFrom(at('2027-12-30T20:00:00Z'), 'Asia/Kolkata', 2)).toEqual(['-01-02']);
  });

  it('greets on a birthday, every year and once a day', async () => {
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(5, 10);
    const kid = await contact({ name: 'Birthday Bina', birthday: `1990-${soon}` });
    await contact({ name: 'Other Om', birthday: `1990-${soon === '06-06' ? '06-07' : '06-06'}` });
    const w = await flow({ type: 'yearly_date', date: 'birthday', daysBefore: 0, time: '09:00' }, [
      { type: 'follow_up', text: 'Congratulate', dueInDays: 0, assignee: 'owner' },
    ]);
    const day = (n: number) => {
      const d = new Date(Date.now() + n * 86_400_000);
      return new Date(`${d.toISOString().slice(0, 10)}T09:00:00Z`);
    };
    await db().marketing_workflows.updateOne({ _id: w.id }, { $set: { nextFireAt: day(2) } });
    expect(await engine().fireDue(new Date(day(2).getTime() + 1000))).toBe(1);
    expect(await engine().fireDue(new Date(day(2).getTime() + 2000))).toBe(0);
    await settle();
    expect((await runs(w)).map((r) => r.contact!.id)).toEqual([kid.id]);
    const now = (await as<Workflow>(owner, 'GET', `${A}/workflows/${w.id}`)).body;
    expect(now.nextFireAt).toBe(day(3).toISOString());
  });
});

describe('webhooks', () => {
  it('signs, tries again, gives up, and only managers turn it on', async () => {
    const got: { url: string; body: Record<string, unknown> }[] = [];
    let answer: string | null = 'answered with 500';
    engine().post = async (url, _secret, body) => {
      got.push({ url, body });
      return answer;
    };
    const w = await make(
      { type: 'manual' },
      [
        { type: 'webhook', url: 'https://crm.example.com/hook', retries: 1 },
        { type: 'follow_up', text: 'Next', dueInDays: 0, assignee: 'owner' },
      ],
      {},
      mia,
    );
    expect((await as(mia, 'POST', `${A}/workflows/${w.id}/activate`)).status).toBe(403);
    await on(w);
    const c = await contact({ name: 'Hooked Hari', emails: ['hari@x.test'] });
    const add = () =>
      as(owner, 'POST', `${A}/workflows/${w.id}/enrol`, { contactIds: [c.id], audienceId: null });
    await add();
    await settle();
    expect(got).toHaveLength(1);
    await skipWaits();
    await settle();
    expect(got).toHaveLength(2);
    // The same id both times, so the other side can leave out what it has.
    expect(got[0]!.body.id).toBe(got[1]!.body.id);
    expect(got[0]!.body.person).toMatchObject({ name: 'Hooked Hari', emails: ['hari@x.test'] });
    expect((await log(w)).map((l) => [l.stepType, l.outcome])).toEqual([
      ['webhook', 'waiting'],
      ['webhook', 'failed'],
      ['follow_up', 'done'],
    ]);
    answer = null;
    engine().post = postWebhook;
    const options = async (s: Session) =>
      (await as<{ webhookSecret: string | null }>(s, 'GET', `${A}/options`)).body.webhookSecret;
    expect(await options(mia)).toBeNull();
    expect(await options(owner)).toMatch(/^whsec_/);
  });

  it('refuses addresses inside a network and makes a signature others can check', async () => {
    for (const url of [
      'https://127.0.0.1/x',
      'https://localhost/x',
      'https://169.254.169.254/latest',
      'https://10.0.0.8/x',
      'http://example.com/x',
    ])
      expect(await postWebhook(url, 'k', { id: 'x' }), url).toBeTruthy();
    expect(webhookSignature('k', '{}', 1)).toMatch(/^t=1,v1=[0-9a-f]{64}$/);
    const cfg = { FILES_URL_SECRET: 'x'.repeat(40) };
    expect(webhookSecret(cfg as never, 'a')).not.toBe(webhookSecret(cfg as never, 'b'));
    expect(webhookSecret({} as never, 'a')).toBeNull();
  });
});

describe('studio', () => {
  it('keeps versions of what was turned on and brings one back', async () => {
    const w = await flow({ type: 'manual' }, [{ type: 'wait', amount: 1, unit: 'days' }], {
      name: 'First',
    });
    expect(w.version).toBe(1);
    const url = `${A}/workflows/${w.id}`;
    await as(owner, 'POST', `${url}/pause`);
    // Turning the same thing on again is not a new version.
    expect((await on(w)).version).toBe(1);
    expect((await as(owner, 'POST', `${url}/versions/1/restore`)).status).toBe(409);
    await as(owner, 'POST', `${url}/pause`);
    const edit = await as(owner, 'PATCH', url, {
      name: 'Second',
      trigger: { type: 'manual' },
      start: 's1',
      steps: chain([
        { type: 'wait', amount: 2, unit: 'days' },
        { type: 'wait', amount: 3, unit: 'days' },
      ]),
    });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    expect((await on(w)).version).toBe(2);
    await as(owner, 'POST', `${url}/pause`);
    const list = (await as<WorkflowVersion[]>(mia, 'GET', `${url}/versions`)).body;
    expect(list.map((v) => [v.version, v.name, v.steps])).toEqual([
      [2, 'Second', 2],
      [1, 'First', 1],
    ]);
    expect((await as(mia, 'POST', `${url}/versions/1/restore`)).status).toBe(403);
    const back = await as<Workflow>(owner, 'POST', `${url}/versions/1/restore`);
    expect(back.body).toMatchObject({ name: 'First', status: 'paused' });
    expect(back.body.steps).toHaveLength(1);
  });

  it('keeps to the Console: workflows on at once, and webhooks', async () => {
    const limit = (maxWorkflows: number | null, webhooks: boolean) =>
      h.app.get(TenantDb).tenants.updateOne(
        { _id: tenantId },
        {
          $set: {
            businessSupport: {
              maxChatbots: 10,
              maxWebsites: 5,
              webChatsPerDay: 2000,
              maxWorkflows,
              webhooks,
            },
          },
        },
      );
    await limit(1, false);
    const a = await make({ type: 'manual' }, [{ type: 'wait', amount: 1, unit: 'days' }]);
    const b = await make({ type: 'manual' }, [{ type: 'start_workflow', workflowId: a.id }]);
    const c = await make({ type: 'manual' }, [
      { type: 'webhook', url: 'https://crm.example.com/hook' },
    ]);
    expect(c.problems.join()).toContain('switched webhooks off');
    await on(a);
    expect((await as(owner, 'POST', `${A}/workflows/${b.id}/activate`)).status).toBe(400);
    await limit(null, true);
    await on(b);
    const who = await contact({ name: 'Chained Chand' });
    await as(owner, 'POST', `${A}/workflows/${b.id}/enrol`, { contactIds: [who.id] });
    await settle();
    expect((await runs(a)).map((r) => r.contact!.name)).toEqual(['Chained Chand']);
    // Members of SampConnect can't be picked one by one.
    const net = await as(owner, 'POST', `${A}/workflows/${a.id}/enrol`, {
      contactIds: [`net_${people.Asha!.user.userId}`],
    });
    expect(net.status).toBe(404);
  });

  it('a test run answers for them and changes nothing', async () => {
    const w = await make({ type: 'enquiry' }, [
      { type: 'wait_reply', for: 'reply', amount: 1, unit: 'hours' },
      { type: 'if', conditions: [{ kind: 'answer', value: 'Yes' }], yes: 's3', no: 's4', next: null }, // prettier-ignore
      { type: 'close_chat', next: null },
      { type: 'follow_up', text: 'Ask again', dueInDays: 1, assignee: 'owner' },
    ]);
    const search = await as<{ id: string; name: string }[]>(owner, 'GET', `${A}/contacts?q=Asha`);
    expect(search.body[0]!.id).toMatch(/^cli_/);
    const test = async (more: object) =>
      (
        await as<WorkflowTestResult>(owner, 'POST', `${A}/workflows/${w.id}/test`, {
          contactId: search.body[0]!.id,
          ...more,
        })
      ).body.lines.map((l) => l.stepType);
    expect(await test({ assumeAnswer: 'yes' })).toContain('close_chat');
    expect(await test({ assumeReplied: true })).toContain('follow_up');
    expect(await runs(w)).toHaveLength(0);
  });
});
