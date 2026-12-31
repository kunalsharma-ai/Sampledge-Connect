import { describe, expect, it } from 'vitest';
import {
  BOT_HUMAN,
  BOT_SKIP,
  BOT_TEMPLATES,
  BotFlowSchema,
  NEW_BOT_STATE,
  botProblems,
  runBot,
  type BotFacts,
  type BotFlow,
  type BotInput,
  type BotRun,
} from './chatbot.js';
import {
  webchatAllows,
  webchatOrigins,
  WebchatPatchSchema,
  WebchatSettingsSchema,
} from './webchat.js';
import { isOpenNow } from './business.js';

const facts: BotFacts = {
  signedIn: false,
  openNow: true,
  agentFree: true,
  personName: null,
  businessName: 'Sampledge',
};
const flow = (id: string) => BotFlowSchema.parse(BOT_TEMPLATES.find((t) => t.id === id)!.flow);
const play = (f: BotFlow, inputs: BotInput[], over: Partial<BotFacts> = {}) => {
  let state = NEW_BOT_STATE;
  const runs: BotRun[] = [];
  for (const i of inputs) {
    const r = runBot(f, state, i, { ...facts, ...over });
    state = r.state;
    runs.push(r);
  }
  return runs.at(-1)!;
};
const pick = (optionId: string): BotInput => ({ type: 'option', optionId });
const type = (text: string): BotInput => ({ type: 'text', text });

describe('chatbot flows', () => {
  it('ships ready-made flows that only ask for the texts a business has to write', () => {
    for (const t of BOT_TEMPLATES) {
      const f = flow(t.id);
      for (const p of botProblems(f)) expect(p.text, t.id).toContain('replace the example');
      for (const s of f.steps)
        if (s.kind !== 'check' && s.text.startsWith('[')) s.text = 'Our own words';
      expect(botProblems(f), t.id).toEqual([]);
    }
  });

  it('greets with clickable choices and walks to an application and back', () => {
    const f = flow('welcome');
    const hello = play(f, [{ type: 'start' }]);
    expect(hello.replies[0]!.text).toBe('Welcome to Sampledge! How can we assist you today?');
    expect(hello.replies[0]!.options).toHaveLength(8);
    const apps = play(f, [{ type: 'start' }, pick('o_apps')]);
    expect(apps.replies[0]!.options.map((o) => o.label)).toContain('What is SampBidx?');
    // Each choice list has the way to a person and home.
    expect(apps.replies[0]!.options.at(-1)!.id).toBe(BOT_HUMAN);
    const bidx = play(f, [{ type: 'start' }, pick('o_apps'), pick('a_bidx')]);
    expect(bidx.replies[0]!.text).toContain('SampBidx');
    const done = play(f, [{ type: 'start' }, pick('o_apps'), pick('a_bidx'), pick('bidx_done')]);
    expect(done.outcome).toBe('done');
    // Not solved after all: the closing message still has the executive.
    expect(done.replies[0]!.options.map((o) => o.id)).toContain(BOT_HUMAN);
  });

  it('takes numbers, labels and keywords typed by hand', () => {
    const f = flow('welcome');
    expect(play(f, [{ type: 'start' }, type('2')]).visited).toEqual(['apps']);
    expect(play(f, [{ type: 'start' }, type('explore our applications')]).visited).toEqual([
      'apps',
    ]);
    expect(play(f, [{ type: 'start' }, type('Tell me about SampCrew please')]).visited).toEqual([
      'crew',
    ]);
    expect(play(f, [type('Hi')]).visited).toEqual(['hello']);
  });

  it('asks for details, checks them and keeps them', () => {
    const f = flow('lead');
    const steps: BotInput[] = [{ type: 'start' }, type('Priya Nair'), type('not an email')];
    const bad = play(f, steps);
    expect(bad.missed).toBe(true);
    expect(bad.replies[0]!.text).toContain('name@example.com');
    const end = play(f, [...steps, type('priya@acme.test'), pick(BOT_SKIP), type('A quote')]);
    expect(end.outcome).toBe('human');
    expect(end.state.answers).toEqual({
      name: 'Priya Nair',
      email: 'priya@acme.test',
      request: 'A quote',
    });
  });

  it('hands over after two answers it could not use, or when asked', () => {
    const f = flow('questions');
    const one = play(f, [{ type: 'start' }, type('blah blah')]);
    expect(one.outcome).toBe('waiting');
    expect(one.replies[0]!.options.length).toBeGreaterThan(3);
    expect(play(f, [{ type: 'start' }, type('blah'), type('bleh')]).outcome).toBe('human');
    expect(play(f, [{ type: 'start' }, type('I want to talk to someone')]).outcome).toBe('human');
  });

  it('says so when nobody is there', () => {
    const f = flow('questions');
    const r = play(f, [{ type: 'start' }, pick(BOT_HUMAN)], { openNow: false });
    expect(r.replies[0]!.text).toBe(f.awayText);
    expect(r.outcome).toBe('human');
  });

  it('branches on an answer', () => {
    const f = BotFlowSchema.parse({
      start: 'a',
      steps: [
        { id: 'a', kind: 'ask', text: 'City?', saveAs: 'city', next: 'b' },
        {
          id: 'b',
          kind: 'check',
          check: 'answer',
          saveAs: 'city',
          value: 'delhi',
          yes: 'c',
          no: '@human',
        },
        { id: 'c', kind: 'end', text: 'We are in {{answer.city}} too, {{first_name}}.' },
      ],
    });
    expect(botProblems(f)).toEqual([]);
    const r = play(f, [{ type: 'start' }, type('New Delhi')], { personName: 'Asha Rao' });
    expect(r.replies[0]!.text).toBe('We are in New Delhi too, Asha.');
    expect(play(f, [{ type: 'start' }, type('Pune')]).outcome).toBe('human');
  });

  it('never loops for ever and never leaves a person without an answer', () => {
    const f = BotFlowSchema.parse({
      start: 'a',
      steps: [
        { id: 'a', kind: 'say', text: 'A', next: 'b' },
        { id: 'b', kind: 'say', text: 'B', next: 'a' },
        { id: 'z', kind: 'say', text: 'Z', next: 'gone' },
      ],
    });
    const texts = botProblems(f).map((p) => p.text);
    expect(texts.some((t) => t.includes('circle'))).toBe(true);
    expect(texts.some((t) => t.includes('deleted step'))).toBe(true);
    expect(texts.some((t) => t.includes('Nothing leads to'))).toBe(true);
    expect(play(f, [{ type: 'start' }]).outcome).toBe('human');
  });
});

describe('website chat addresses', () => {
  it('allows the listed sites only', () => {
    const d = ['example.com', '*.shop.test', 'localhost:3000'];
    expect(webchatOrigins(d)).toContain('https://www.example.com');
    expect(webchatAllows(d, 'https://example.com')).toBe(true);
    expect(webchatAllows(d, 'https://a.shop.test')).toBe(true);
    expect(webchatAllows(d, 'http://localhost:3000')).toBe(true);
    for (const no of [
      'http://example.com',
      'https://evil-example.com',
      'https://example.com.evil.test',
      'https://shop.test.evil.com',
      'null',
    ])
      expect(webchatAllows(d, no), no).toBe(false);
  });
  it('cleans what is typed and changes only what a patch names', () => {
    expect(
      WebchatSettingsSchema.parse({ name: 'Site', domains: ['https://Example.com/contact'] })
        .domains,
    ).toEqual(['example.com']);
    expect(WebchatSettingsSchema.safeParse({ name: 'Site', domains: ['*'] }).success).toBe(false);
    expect(WebchatPatchSchema.parse({ enabled: false })).toEqual({ enabled: false });
  });
});

it('knows opening hours in the business’s own time zone', () => {
  const p = {
    timezone: 'Asia/Kolkata',
    hours: [{ day: 4, closed: false, open: '09:00', close: '18:00' }],
  };
  expect(isOpenNow(p, new Date('2026-12-31T04:00:00Z'))).toBe(true); // Thursday 09:30 IST
  expect(isOpenNow(p, new Date('2026-12-31T13:00:00Z'))).toBe(false); // 18:30 IST
  expect(isOpenNow({ timezone: null, hours: [] })).toBe(null);
});
