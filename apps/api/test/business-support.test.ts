import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  businessMessageOf,
  supportStage,
  type ChatbotDetail,
  type ChatbotHome,
  type Conversation,
  type InboxAgents,
  type InboxConversationDetail,
  type InboxList,
  type Message,
  type Notification,
  type Session,
  type WebchatConfig,
  type WebchatHome,
  type WebchatThread,
} from '@sampledge/contracts';
import { BusinessChatBus } from '../src/business/reach/business-chat.bus.js';
import { SupportDesk } from '../src/business/support/support-desk.service.js';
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
 * Chatbot, website chat and live support (docs/chatbot.md, docs/website-chat.md): building and
 * publishing, the chat on SampConnect and on a website, handing over to the team and back, and a
 * visitor who goes on with their account. Real API, database and accounts.
 */
let h: Harness;
let owner: Session;
let agent: Session; // Business seat
let outsider: Session; // no Business seat
let asha: Session; // on the network
let tenantId: string;
let bot: string;
let widget: WebchatHome['widgets'][number];
const as = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const BOTS = '/v1/business/chatbots';
const WEB = '/v1/business/webchat';

/** A browser on the business's website. */
class Browser {
  readonly secret = randomBytes(32).toString('base64url');
  constructor(private readonly key: string) {}
  async call<T = WebchatThread>(method: string, path = '', body?: unknown) {
    const res = await fetch(`${h.url}/v1/webchat/${this.key}${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-webchat-visitor': this.secret },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, body: (await res.json()) as T & { v?: string; same?: true } };
  }
  say(text: string, more: object = {}) {
    return this.call('POST', '/messages', { clientMessageId: randomUUID(), text, ...more });
  }
  press(optionId: string) {
    return this.call('POST', '/messages', { clientMessageId: randomUUID(), optionId });
  }
}
const inbox = async (s: Session, q = '') =>
  (await as<InboxList>(s, 'GET', `/v1/inbox/conversations?${q}`)).body;
const detail = async (id: string) =>
  (await as<InboxConversationDetail>(owner, 'GET', `/v1/inbox/conversations/${id}`)).body;
const idle = () => h.app.get(BusinessChatBus).idle();
const bell = async (s: Session) =>
  (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications')).body.items.filter(
    (n) => n.inboxConversationId,
  );
const eventually = async (check: () => Promise<boolean>) => {
  for (let i = 0; i < 40; i++) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};
async function chat(p: Session) {
  await idle();
  const list = await as<Conversation[]>(p, 'GET', '/v1/conversations');
  const c = list.body.find((x) => x.business?.businessId === tenantId);
  if (!c) return { id: '', messages: [] as Message[] };
  const m = await as<Message[]>(p, 'GET', `/v1/conversations/${c.conversationId}/messages`);
  return { id: c.conversationId, messages: m.body };
}

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://sc.example.test' });
  const ws = await registerTenant(h, 'Northwind');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  agent = await inviteAndLogin(h, owner, ws.slug, 'Mia Support');
  outsider = await inviteAndLogin(h, owner, ws.slug, 'Olaf Outside');
  await enableBusiness(h, tenantId, [agent.user.userId]);
  const r = await api<Session>(h, 'POST', '/v1/network/public/signup', {
    body: {
      displayName: 'Asha Rao',
      email: 'asha@people.test',
      password: 'a long enough password',
      device: device(),
    },
  });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  asha = r.body;
}, 120_000);
afterAll(() => h.close());

describe('building a chatbot', () => {
  it('starts from the welcome questions and goes live only when complete', async () => {
    expect((await as(outsider, 'GET', BOTS)).status).toBe(403);
    const made = await as<ChatbotDetail>(owner, 'POST', BOTS, { name: 'Welcome' });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    bot = made.body.bot.id;
    expect(made.body.bot).toMatchObject({ status: 'draft', version: 0 });
    // The examples have to become the business's own words before people get them.
    expect(made.body.bot.problems).toHaveLength(5);
    expect((await as(owner, 'POST', `${BOTS}/${bot}/publish`)).status).toBe(400);
    for (const s of made.body.bot.flow.steps)
      if (s.kind === 'say' && s.text.startsWith('[')) s.text = `About ${s.title}`;

    const flow = structuredClone(made.body.bot.flow);
    const hello = flow.steps.find((s) => s.id === 'hello')!;
    if (hello.kind !== 'say') throw new Error('hello');
    hello.options[0]!.next = null;
    const broken = await as<ChatbotDetail>(agent, 'PATCH', `${BOTS}/${bot}`, { flow });
    expect(broken.body.bot.problems.length).toBe(1);
    expect((await as(owner, 'POST', `${BOTS}/${bot}/publish`)).status).toBe(400);

    // Somebody who still has the old copy can't overwrite the change.
    const late = await as(owner, 'PATCH', `${BOTS}/${bot}`, {
      name: 'Mine',
      basedOn: made.body.bot.updatedAt,
    });
    expect(late.status).toBe(409);

    await as(owner, 'PATCH', `${BOTS}/${bot}`, {
      flow: {
        ...made.body.bot.flow,
        followUp: { afterMinutes: 10, text: 'Are you still there?' },
      },
    });
    const live = await as<ChatbotDetail>(owner, 'POST', `${BOTS}/${bot}/publish`);
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    expect(live.body.bot).toMatchObject({ status: 'live', version: 1, changed: false });
  });

  it('keeps within the number of chatbots the Console allows', async () => {
    const tenants = h.app.get(TenantDb).tenants;
    const limit = (maxChatbots: number | null) =>
      tenants.updateOne(
        { _id: tenantId },
        { $set: { businessSupport: { maxChatbots, maxWebsites: 5, webChatsPerDay: 2000 } } },
      );
    await limit(1);
    expect((await as(owner, 'POST', `${BOTS}/${bot}/copy`)).status).toBe(409);
    await limit(10);
    const copy = await as<ChatbotDetail>(owner, 'POST', `${BOTS}/${bot}/copy`);
    expect(copy.status).toBe(201);
    const home = await as<ChatbotHome>(owner, 'DELETE', `${BOTS}/${copy.body.bot.id}`);
    expect(home.body.bots).toHaveLength(1);
  });
});

describe('on SampConnect', () => {
  it('greets, answers choices, and connects with an executive', async () => {
    await as(owner, 'PUT', `${BOTS}/${bot}/sampconnect`, { on: true });
    const { chatLink } = (await as<ChatbotHome>(owner, 'GET', BOTS)).body;
    const key = chatLink.split('/b/')[1]!;
    const opened = await as<{ conversationId: string }>(asha, 'POST', '/v1/network/business/open', {
      key,
    });
    expect(opened.status, JSON.stringify(opened.body)).toBe(200);
    // Opening it twice greets once, and nothing is in the inbox before they answer.
    await as(asha, 'POST', '/v1/network/business/open', { key });
    let c = await chat(asha);
    expect(c.id).toBe(opened.body.conversationId);
    expect(c.messages).toHaveLength(1);
    const hello = businessMessageOf(c.messages[0]!)!;
    expect(c.messages[0]!.content.text).toContain('How can we assist you today?');
    expect(hello.bot).toBe(true);
    expect((await inbox(owner, 'bot=any')).items).toHaveLength(0);

    const press = (messageId: string, label: RegExp) => {
      const m = c.messages.find((x) => x.messageId === messageId)!;
      const b = businessMessageOf(m)!.buttons.find((x) => label.test(x.label))!;
      return as(asha, 'POST', '/v1/network/business/press', { messageId, buttonId: b.id });
    };
    expect((await press(c.messages[0]!.messageId, /applications/i)).status).toBe(200);
    c = await chat(asha);
    const apps = c.messages.at(-1)!;
    expect(apps.content.text).toContain('Which application');
    expect(businessMessageOf(apps)!.buttons.map((b) => b.label)).toContain('What is SampForce?');

    // The team sees it apart from its own work, with everything that was said.
    const own = await inbox(agent);
    expect(own.items).toHaveLength(0);
    expect(own.counts).toMatchObject({ active: 0, bot: 1 });
    const [withBot] = (await inbox(agent, 'bot=only')).items;
    expect(supportStage(withBot!)).toBe('bot');
    const said = (await detail(withBot!.conversationId)).timeline.flatMap((x) =>
      x.type === 'message' ? [x.message] : [],
    );
    expect(said.map((m) => [m.direction, m.bot])).toEqual([
      ['outbound', true],
      ['inbound', false],
      ['outbound', true],
    ]);
    expect(await bell(agent)).toHaveLength(0);

    await press(apps.messageId, /executive/i);
    c = await chat(asha);
    expect(c.messages.at(-1)!.content.text).toContain('connecting you with an executive');
    const d = await detail(withBot!.conversationId);
    expect(supportStage(d.conversation)).toBe('new');
    expect(d.timeline.some((x) => x.type === 'activity' && x.activity.kind === 'handover')).toBe(
      true,
    );
    expect(await eventually(async () => (await bell(agent)).length === 1)).toBe(true);
    expect((await bell(outsider)).length).toBe(0);

    // The chatbot stays out while the team has it.
    await as(asha, 'POST', `/v1/conversations/${c.id}/messages`, {
      conversationId: c.id,
      clientMessageId: randomUUID(),
      content: { text: 'menu' },
    });
    await idle();
    expect((await chat(asha)).messages.at(-1)!.content.text).toBe('menu');
  });

  it('goes back to the chatbot, and an executive can take over at any time', async () => {
    const [c] = (await inbox(owner)).items;
    const path = `/v1/inbox/conversations/${c!.conversationId}`;
    const back = await as<InboxConversationDetail>(agent, 'POST', `${path}/hand-back`);
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(back.body.conversation).toMatchObject({ bot: 'bot', awaitingReply: 0 });
    expect((await chat(asha)).messages.at(-1)!.content.text).toContain('assist you today');
    const mine = await as<InboxConversationDetail>(agent, 'POST', `${path}/take-over`);
    expect(mine.body.conversation).toMatchObject({ bot: 'human', assigneeId: agent.user.userId });
    expect((await as(agent, 'POST', `${path}/take-over`)).status).toBe(409);

    const sent = await as(agent, 'POST', `${path}/replies`, {
      clientMessageId: randomUUID(),
      text: 'Hello Asha, Mia here.',
    });
    expect(sent.status).toBe(201);
    expect(
      await eventually(
        async () => (await chat(asha)).messages.at(-1)!.content.text === 'Hello Asha, Mia here.',
      ),
    ).toBe(true);
    expect(supportStage((await detail(c!.conversationId)).conversation)).toBe('waiting_user');

    // Handed to a colleague by name, then closed; the next message starts with the chatbot again.
    await as(agent, 'PATCH', path, { assigneeId: owner.user.userId });
    await as(owner, 'PATCH', path, { status: 'closed' });
    const d = await detail(c!.conversationId);
    expect(supportStage(d.conversation)).toBe('closed');
    const acts = d.timeline.flatMap((x) => (x.type === 'activity' ? [x.activity.summary] : []));
    expect(acts.some((x) => x.startsWith('Handed over to '))).toBe(true);
    const { id } = await chat(asha);
    await as(asha, 'POST', `/v1/conversations/${id}/messages`, {
      conversationId: id,
      clientMessageId: randomUUID(),
      content: { text: 'hi' },
    });
    expect((await chat(asha)).messages.at(-1)!.content.text).toContain('assist you today');
    expect((await inbox(owner, 'bot=only')).items).toHaveLength(1);
  });
});

describe('on a website', () => {
  it('opens only while it is switched on and names the websites that may show it', async () => {
    expect((await as(outsider, 'GET', WEB)).status).toBe(403);
    const made = await as<WebchatHome>(owner, 'POST', WEB, {
      name: 'Main site',
      botId: bot,
      domains: ['https://Shop.example.com/x', '*.example.org'],
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    widget = made.body.widgets[0]!;
    expect(widget.snippet).toContain(`data-chat="${widget.key}"`);
    const frame = await api<{ origins: string[] }>(h, 'GET', `/v1/webchat/${widget.key}/frame`);
    expect(frame.body.origins).toEqual([
      'https://shop.example.com',
      'https://www.shop.example.com',
      'https://*.example.org',
    ]);
    const cfg = await api<WebchatConfig>(h, 'GET', `/v1/webchat/${widget.key}`);
    expect(cfg.body).toMatchObject({ bot: true, online: true, businessName: 'Northwind' });
    expect(cfg.body.welcome[0]!.options.length).toBeGreaterThan(5);

    await as(owner, 'PATCH', `${WEB}/${widget.id}`, { enabled: false });
    expect((await api(h, 'GET', `/v1/webchat/${widget.key}`)).status).toBe(404);
    const on = await as<WebchatHome>(owner, 'PATCH', `${WEB}/${widget.id}`, { enabled: true });
    // Changing one setting leaves the others alone.
    expect(on.body.widgets[0]).toMatchObject({ enabled: true, botId: bot, name: 'Main site' });
    // A chatbot in use can't vanish.
    expect((await as(owner, 'DELETE', `${BOTS}/${bot}`)).status).toBe(409);
  });

  it('lets a guest ask, leave details and talk to the team without an account', async () => {
    const users = await h.app.get(TenantDb).for(tenantId).users.countDocuments({});
    const b = new Browser(widget.key);
    expect((await b.call('GET', '/messages')).status).toBe(404);
    const first = await b.call('POST', '/messages', {
      clientMessageId: randomUUID(),
      optionId: 'o_services',
      page: 'https://shop.example.com/pricing?token=secret#x',
    });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.state).toBe('bot');
    expect(first.body.messages.map((m) => m.from)).toEqual(['bot', 'visitor', 'bot', 'bot']);
    expect(first.body.messages.at(-1)!.text).toBe('What is your name?');
    // Nothing new costs nothing.
    expect((await b.call('GET', `/messages?v=${first.body.v}`)).body.same).toBe(true);

    await b.say('Ravi Kumar');
    expect((await b.say('not an address')).body.messages.at(-1)!.text).toContain('email address');
    await b.say('Ravi@Shop.test');
    const asked = await b.say('Do you ship to Goa?');
    expect(asked.body.state).toBe('waiting');
    expect((await b.press('nothing')).status).toBe(409);

    const [c] = (await inbox(agent, 'provider=website')).items;
    expect(c).toMatchObject({
      client: { name: 'Ravi Kumar' },
      bot: 'human',
      visitor: {
        site: 'shop.example.com',
        page: 'https://shop.example.com/pricing',
        signedIn: false,
      },
    });
    expect((await detail(c!.conversationId)).client.email).toBe('ravi@shop.test');
    await as(agent, 'POST', `/v1/inbox/conversations/${c!.conversationId}/replies`, {
      clientMessageId: randomUUID(),
      text: 'Yes, in two days.',
    });
    const got = await b.call('GET', '/messages?seen=1');
    expect(got.body).toMatchObject({ state: 'human' });
    expect(got.body.messages.at(-1)).toMatchObject({
      from: 'team',
      name: 'Mia Support',
      text: 'Yes, in two days.',
    });
    const last = (await detail(c!.conversationId)).timeline
      .flatMap((x) => (x.type === 'message' ? [x.message] : []))
      .at(-1)!;
    expect(last.deliveryState).toBe('read');

    // Another browser sees nothing of it, and no account was made for anybody.
    expect((await new Browser(widget.key).call('GET', '/messages')).status).toBe(404);
    expect(await h.app.get(TenantDb).for(tenantId).users.countDocuments({})).toBe(users);
    await b.call('POST', '/leave');
    expect((await b.call('GET', '/messages')).status).toBe(404);
  });

  it('sends a retried message once', async () => {
    const b = new Browser(widget.key);
    const m = { clientMessageId: randomUUID(), text: 'price' };
    await b.call('POST', '/messages', m);
    const again = await b.call('POST', '/messages', m);
    expect(again.body.messages.filter((x) => x.from === 'visitor')).toHaveLength(1);
  });

  it('does not let more people in than the Console allows a day', async () => {
    const tenants = h.app.get(TenantDb).tenants;
    const set = (webChatsPerDay: number) =>
      tenants.updateOne(
        { _id: tenantId },
        { $set: { businessSupport: { maxChatbots: 10, maxWebsites: 1, webChatsPerDay } } },
      );
    await set(0);
    expect((await new Browser(widget.key).say('hello')).status).toBe(503);
    expect((await as(owner, 'POST', WEB, { name: 'Second' })).status).toBe(409);
    await set(1000);
    expect((await new Browser(widget.key).say('hello')).status).toBe(200);
  });

  it('goes on with a SampConnect account: one conversation, one client, nothing lost', async () => {
    const before = (await inbox(owner, 'provider=sampconnect&bot=any')).items;
    expect(before).toHaveLength(1);
    const b = new Browser(widget.key);
    await b.say('I need help with my order');
    const human = await b.say('talk to someone');
    expect(human.body.state).toBe('waiting');

    const code = await as<{ code: string }>(asha, 'POST', '/v1/network/business/chat-code', {
      key: widget.key,
    });
    expect(code.status, JSON.stringify(code.body)).toBe(200);
    const linked = await b.call('POST', '/link', { code: code.body.code });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    expect(linked.body.account).toEqual({ name: 'Asha Rao' });
    expect(linked.body.messages.some((m) => m.text === 'I need help with my order')).toBe(true);
    // A code works once.
    expect((await new Browser(widget.key).call('POST', '/link', code.body)).status).toBe(409);

    const after = (await inbox(owner, 'provider=sampconnect&bot=any')).items;
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({
      conversationId: before[0]!.conversationId,
      client: { name: 'Asha Rao' },
      visitor: { signedIn: true },
      bot: 'human',
    });
    expect((await chat(asha)).messages.at(-1)!.content.text).toContain('I need help with my order');

    // What they write on the website is in their chat on SampConnect, and answers are in both.
    const sent = await b.say('Order 42');
    expect(sent.body.messages.at(-1)).toMatchObject({ from: 'visitor', text: 'Order 42' });
    const c = await chat(asha);
    expect(c.messages.at(-1)).toMatchObject({
      senderId: asha.user.userId,
      content: { text: 'Order 42' },
    });
    await as(agent, 'POST', `/v1/inbox/conversations/${after[0]!.conversationId}/replies`, {
      clientMessageId: randomUUID(),
      text: 'Found it.',
    });
    expect((await b.call('GET', '/messages?seen=1')).body.messages.at(-1)!.text).toBe('Found it.');
    expect(
      await eventually(
        async () => (await chat(asha)).messages.at(-1)!.content.text === 'Found it.',
      ),
    ).toBe(true);
  });
});

describe('the team', () => {
  it('says who is taking chats, and visitors are told when nobody is', async () => {
    for (const s of [owner, agent])
      await as<InboxAgents>(s, 'PUT', '/v1/inbox/agents/me', { available: false });
    const list = await as<InboxAgents>(agent, 'GET', '/v1/inbox/agents');
    expect(list.body.me.available).toBe(false);
    expect(list.body.agents.map((a) => a.userId).sort()).toEqual(
      [owner.user.userId, agent.user.userId].sort(),
    );
    const cfg = await api<WebchatConfig>(h, 'GET', `/v1/webchat/${widget.key}`);
    expect(cfg.body.online).toBe(false);
    const b = new Browser(widget.key);
    expect((await b.press('o_person')).body.messages.at(-1)!.text).toContain('not available');
    for (const s of [owner, agent]) await as(s, 'PUT', '/v1/inbox/agents/me', { available: true });
  });

  it('reminds a silent visitor once, then closes the chat', async () => {
    const b = new Browser(widget.key);
    await b.press('o_apps');
    const desk = h.app.get(SupportDesk);
    const later = (min: number) => new Date(Date.now() + min * 60_000);
    await desk.sweep(later(11));
    const one = await b.call('GET', '/messages');
    expect(one.body.messages.at(-1)!.text).toBe('Are you still there?');
    await desk.sweep(later(12));
    expect((await b.call('GET', '/messages')).body.messages).toHaveLength(one.body.messages.length);
    await desk.sweep(later(11 + 24 * 60 + 1));
    expect((await b.call('GET', '/messages')).body.state).toBe('done');
    const numbers = (await as<ChatbotDetail>(owner, 'GET', `${BOTS}/${bot}`)).body.numbers;
    expect(numbers.left).toBeGreaterThan(0);
    expect(numbers.human).toBeGreaterThan(0);
    expect(numbers.steps.apps).toBeGreaterThan(0);
  });

  it('answers without the chatbot when it is paused', async () => {
    await as(owner, 'PUT', `${BOTS}/${bot}/live`, { on: false });
    const cfg = await api<WebchatConfig>(h, 'GET', `/v1/webchat/${widget.key}`);
    expect(cfg.body).toMatchObject({
      bot: false,
      welcome: [{ text: 'Hello! How can we help you?' }],
    });
    const b = new Browser(widget.key);
    const r = await b.say('Anybody there?');
    expect(r.body).toMatchObject({ state: 'waiting', needDetails: true });
    const d = await b.call('PUT', '/details', { name: 'Nina', email: 'nina@x.test' });
    expect(d.body.needDetails).toBe(false);
    const [c] = (await inbox(owner, 'provider=website')).items.filter(
      (x) => x.client.name === 'Nina',
    );
    expect(c).toMatchObject({ bot: null, awaitingReply: 1 });
  });
});
