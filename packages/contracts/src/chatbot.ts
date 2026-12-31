import { z } from 'zod';

/**
 * Business → Chatbot (docs/chatbot.md): conversations a business prepares, with clickable
 * questions, answers it asks for, branches and a way to a person. The same flow runs in the chat
 * with the business on SampConnect and in the chat on its website. `runBot` is pure, so the
 * server, the "Try it" panel of the builder and the tests run exactly the same thing.
 */

export const BOT_STEP_KINDS = ['say', 'ask', 'check', 'human', 'end'] as const;
export type BotStepKind = (typeof BOT_STEP_KINDS)[number];
export const BOT_STEP_LABELS: Record<BotStepKind, { label: string; hint: string }> = {
  say: { label: 'Message', hint: 'Text, links and choices people can click' },
  ask: { label: 'Ask for an answer', hint: 'Name, email, phone or anything they type' },
  check: { label: 'If / else', hint: 'Go one way or the other' },
  human: { label: 'Connect with an executive', hint: 'Hands the chat to your team' },
  end: { label: 'Finish', hint: 'Closing message; the question is solved' },
};

/** Places every flow has. Everything else is the id of a step. */
export const BOT_HOME = '@home';
export const BOT_HUMAN = '@human';
export const BOT_END = '@end';
const PLACES: readonly string[] = [BOT_HOME, BOT_HUMAN, BOT_END];

export const MAX_BOT_STEPS = 200;
export const MAX_BOT_OPTIONS = 10;
const id = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
/** A step id, one of the places above, or null = not chosen yet. */
const goTo = z
  .string()
  .regex(/^(@home|@human|@end|[A-Za-z0-9_-]{1,32})$/)
  .nullable()
  .default(null);

export const BotLinkSchema = z.object({
  label: z.string().trim().min(1, 'Name the link').max(60),
  url: z
    .string()
    .trim()
    .max(1000)
    .regex(/^https?:\/\/[^\s]+\.[^\s]+$/, 'Start the link with https://'),
});
export type BotLink = z.infer<typeof BotLinkSchema>;

export const BotOptionSchema = z.object({
  id,
  label: z.string().trim().min(1, 'Name every choice').max(60),
  next: goTo,
});
export type BotOption = z.infer<typeof BotOptionSchema>;

const place = { x: z.number().min(-20000).max(20000), y: z.number().min(-20000).max(20000) };
const base = {
  id,
  /** For the team, shown in the builder. */
  title: z.string().trim().max(80).default(''),
  at: z.object(place).default({ x: 0, y: 0 }),
};

export const BOT_FIELDS = ['name', 'email', 'phone', 'company', 'text'] as const;
export type BotField = (typeof BOT_FIELDS)[number];
export const BOT_FIELD_LABELS: Record<BotField, string> = {
  name: 'Their name',
  email: 'Email address',
  phone: 'Phone number',
  company: 'Company',
  text: 'Anything (saved under a name you choose)',
};

export const BOT_CHECKS = ['signed_in', 'open_now', 'agent_free', 'answer'] as const;
export type BotCheck = (typeof BOT_CHECKS)[number];
export const BOT_CHECK_LABELS: Record<BotCheck, string> = {
  signed_in: 'They have a SampConnect account',
  open_now: 'It is within your business hours',
  agent_free: 'Someone of your team is taking chats',
  answer: 'An earlier answer contains',
};

export const BotStepSchema = z.discriminatedUnion('kind', [
  z.object({
    ...base,
    kind: z.literal('say'),
    text: z.string().trim().min(1, 'Write the message').max(2000),
    links: z.array(BotLinkSchema).max(3).default([]),
    options: z.array(BotOptionSchema).max(MAX_BOT_OPTIONS).default([]),
    /** Without choices: what comes right after. */
    next: goTo,
    /** Typing one of these words jumps here ("price, cost, fees"). */
    keywords: z.array(z.string().trim().toLowerCase().min(2).max(40)).max(20).default([]),
  }),
  z.object({
    ...base,
    kind: z.literal('ask'),
    text: z.string().trim().min(1, 'Write the question').max(1000),
    field: z.enum(BOT_FIELDS).default('text'),
    /** field 'text': the name the answer is kept under ({{answer.topic}}). */
    saveAs: z
      .string()
      .trim()
      .regex(/^[a-z0-9_]{1,30}$/, 'Small letters, digits and _ only')
      .default('answer'),
    optional: z.boolean().default(false),
    next: goTo,
  }),
  z.object({
    ...base,
    kind: z.literal('check'),
    check: z.enum(BOT_CHECKS),
    saveAs: z.string().trim().max(30).default('answer'),
    value: z.string().trim().max(120).default(''),
    yes: goTo,
    no: goTo,
  }),
  z.object({
    ...base,
    kind: z.literal('human'),
    /** Empty = the flow's own words. */
    text: z.string().trim().max(1000).default(''),
    teamId: z.string().max(64).nullable().default(null),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  }),
  z.object({
    ...base,
    kind: z.literal('end'),
    text: z.string().trim().min(1, 'Write the closing message').max(1000),
  }),
]);
export type BotStep = z.output<typeof BotStepSchema>;
export type BotStepOf<K extends BotStepKind> = Extract<BotStep, { kind: K }>;

export const BotFlowSchema = z
  .object({
    start: id,
    steps: z.array(BotStepSchema).min(1).max(MAX_BOT_STEPS),
    /** Under every message with choices, and after a closing message. */
    offerHuman: z.boolean().default(true),
    humanLabel: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .default('I still need help – Connect with an Executive'),
    humanText: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .default('I am connecting you with an executive. They will reply right here.'),
    /** Outside business hours, or when nobody is taking chats. */
    awayText: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .default(
        'Our team is not available right now. Your question is saved and we will reply here as soon as we are back.',
      ),
    fallbackText: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .default('Sorry, I did not understand that. Please choose one of these:'),
    /** After this many answers the bot could not use, a person takes over. */
    missesToHuman: z.number().int().min(1).max(5).default(2),
    closingText: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .default('Glad I could help. Write to us again at any time.'),
    /** One reminder when they stop answering in the middle. */
    followUp: z
      .object({
        afterMinutes: z.number().int().min(5).max(1440),
        text: z.string().trim().min(1).max(500),
      })
      .nullable()
      .default(null),
  })
  .superRefine((f, ctx) => {
    const seen = new Set<string>();
    for (const s of f.steps) {
      for (const x of [s.id, ...(s.kind === 'say' ? s.options.map((o) => o.id) : [])]) {
        if (seen.has(x)) ctx.addIssue({ code: 'custom', message: 'Two steps have the same id' });
        seen.add(x);
      }
    }
  });
export type BotFlow = z.output<typeof BotFlowSchema>;
export type BotFlowInput = z.input<typeof BotFlowSchema>;

/** Every way out of a step, for lines in the builder and for the checks below. */
export function botExits(s: BotStep): { port: string; label: string; to: string | null }[] {
  switch (s.kind) {
    case 'say':
      return s.options.length
        ? s.options.map((o) => ({ port: o.id, label: o.label, to: o.next }))
        : [{ port: 'next', label: 'Then', to: s.next }];
    case 'ask':
      return [{ port: 'next', label: 'Then', to: s.next }];
    case 'check':
      return [
        { port: 'yes', label: 'Yes', to: s.yes },
        { port: 'no', label: 'No', to: s.no },
      ];
    default:
      return [];
  }
}

export interface BotProblem {
  stepId: string | null;
  text: string;
}

/** What has to be fixed before a flow goes live. Empty = ready. */
export function botProblems(f: BotFlow): BotProblem[] {
  const out: BotProblem[] = [];
  const steps = new Map(f.steps.map((s) => [s.id, s]));
  const name = (s: BotStep) => s.title || BOT_STEP_LABELS[s.kind].label;
  if (!steps.has(f.start)) out.push({ stepId: null, text: 'Choose the first message' });
  // Ready-made flows leave texts only the business can write in [brackets]: people never get them.
  for (const s of f.steps)
    if (s.kind !== 'check' && /^\[[^\]]*\]$/.test(s.text.trim()))
      out.push({ stepId: s.id, text: `“${name(s)}”: replace the example with your own text` });
  for (const s of f.steps)
    for (const e of botExits(s)) {
      if (!e.to)
        out.push({ stepId: s.id, text: `“${name(s)}”: choose what comes after “${e.label}”` });
      else if (!PLACES.includes(e.to) && !steps.has(e.to))
        out.push({ stepId: s.id, text: `“${name(s)}”: “${e.label}” leads to a deleted step` });
    }
  if (steps.has(f.start)) {
    const reached = new Set<string>();
    const todo = [
      f.start,
      ...f.steps.filter((s) => s.kind === 'say' && s.keywords.length).map((s) => s.id),
    ];
    while (todo.length) {
      const at = todo.pop()!;
      if (reached.has(at)) continue;
      reached.add(at);
      const s = steps.get(at);
      if (s) for (const e of botExits(s)) if (e.to && steps.has(e.to)) todo.push(e.to);
    }
    for (const s of f.steps)
      if (!reached.has(s.id))
        out.push({ stepId: s.id, text: `Nothing leads to “${name(s)}”. Connect or delete it` });
    // Messages that only lead to each other would never wait for the person.
    for (const s of f.steps) {
      const path = new Set<string>();
      let at: BotStep | undefined = s;
      while (at && at.kind === 'say' && !at.options.length) {
        if (path.has(at.id)) {
          out.push({
            stepId: s.id,
            text: `“${name(s)}” goes round in a circle without a question`,
          });
          break;
        }
        path.add(at.id);
        const to: string | null = at.next === BOT_HOME ? f.start : at.next;
        at = to ? steps.get(to) : undefined;
      }
    }
  }
  return out;
}

// ─── running a flow ─────────────────────────────────────────────────────────

export interface BotState {
  /** The step that waits for the person. */
  stepId: string | null;
  misses: number;
  answers: Record<string, string>;
}
export const NEW_BOT_STATE: BotState = { stepId: null, misses: 0, answers: {} };

export type BotInput =
  { type: 'start' } | { type: 'option'; optionId: string } | { type: 'text'; text: string };

export interface BotFacts {
  signedIn: boolean;
  /** null = the business has not set its hours. */
  openNow: boolean | null;
  agentFree: boolean;
  personName: string | null;
  businessName: string;
}
export interface BotReply {
  stepId: string | null;
  text: string;
  links: BotLink[];
  options: { id: string; label: string }[];
}
export interface BotRun {
  state: BotState;
  replies: BotReply[];
  /** waiting: the bot goes on. human: a person takes over. done: solved. */
  outcome: 'waiting' | 'human' | 'done';
  handover: { teamId: string | null; priority: 'low' | 'normal' | 'high' | 'urgent' } | null;
  /** The input was not one the bot could use. */
  missed: boolean;
  /** Steps passed, for the numbers in the builder. */
  visited: string[];
}

export const BOT_SKIP = '@skip';
const HUMAN_WORDS =
  /\b(human|agent|executive|representative|real person|customer care|talk to (some|any)one|speak (to|with))\b/i;
const HOME_WORDS =
  /^(menu|main menu|start|start over|restart|home|hi+|hello|hey|namaste|good (morning|afternoon|evening))$/i;
const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The choices shown under a step, with the ways every step has. */
export function botOptions(f: BotFlow, s: BotStep | null): BotReply['options'] {
  const human = f.offerHuman ? [{ id: BOT_HUMAN, label: f.humanLabel }] : [];
  if (s?.kind === 'say') {
    const own = s.options.map((o) => ({ id: o.id, label: o.label }));
    const leads = s.options.some((o) => o.next === BOT_HUMAN);
    const home =
      s.id === f.start || s.options.some((o) => o.next === BOT_HOME || o.next === f.start)
        ? []
        : [{ id: BOT_HOME, label: 'Main menu' }];
    return [...own, ...home, ...(leads ? [] : human)];
  }
  if (s?.kind === 'ask') return s.optional ? [{ id: BOT_SKIP, label: 'Skip' }] : [];
  return [{ id: BOT_HOME, label: 'Main menu' }, ...human];
}

const VALID: Partial<Record<BotField, { ok: (v: string) => boolean; say: string }>> = {
  email: {
    ok: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 254,
    say: 'Please enter an email address like name@example.com.',
  },
  phone: {
    ok: (v) => /^\+?[\d\s().-]{6,24}$/.test(v) && v.replace(/\D/g, '').length >= 6,
    say: 'Please enter a phone number with its country code, like +91 98765 43210.',
  },
};

export function runBot(f: BotFlow, before: BotState, input: BotInput, facts: BotFacts): BotRun {
  const steps = new Map(f.steps.map((s) => [s.id, s]));
  const state: BotState = { ...before, answers: { ...before.answers } };
  const run: BotRun = {
    state,
    replies: [],
    outcome: 'waiting',
    handover: null,
    missed: false,
    visited: [],
  };
  const fill = (text: string) => {
    const name = state.answers.name || facts.personName || '';
    return text
      .replace(/\{\{\s*([\w.]+)\s*\}\}/g, (all, k: string) => {
        if (k === 'name') return name || 'there';
        if (k === 'first_name') return name.split(/\s+/)[0] || 'there';
        if (k === 'business_name') return facts.businessName;
        if (k.startsWith('answer.')) return state.answers[k.slice(7)] ?? '';
        return all;
      })
      .slice(0, 4000);
  };
  const reply = (s: BotStep | null, text: string, links: BotLink[], options: BotReply['options']) =>
    run.replies.push({ stepId: s?.id ?? null, text: fill(text), links, options });

  const toHuman = (s: BotStepOf<'human'> | null) => {
    const here = facts.openNow !== false && facts.agentFree;
    reply(s, here ? s?.text || f.humanText : f.awayText, [], []);
    run.outcome = 'human';
    run.handover = { teamId: s?.teamId ?? null, priority: s?.priority ?? 'normal' };
    state.stepId = null;
    state.misses = 0;
  };
  const finish = (s: BotStep | null, text: string) => {
    reply(s, text, [], botOptions(f, null));
    run.outcome = 'done';
    state.stepId = null;
    state.misses = 0;
  };

  const go = (to: string | null) => {
    let at = to;
    for (let hops = 0; hops < 40; hops++) {
      if (at === BOT_HOME) at = f.start;
      if (at === BOT_HUMAN) return toHuman(null);
      if (at === BOT_END) return finish(null, f.closingText);
      const s = at ? steps.get(at) : undefined;
      // A step that is gone must never leave somebody without an answer.
      if (!s) return toHuman(null);
      run.visited.push(s.id);
      if (s.kind === 'human') return toHuman(s);
      if (s.kind === 'end') return finish(s, s.text);
      if (s.kind === 'check') {
        const yes =
          s.check === 'signed_in'
            ? facts.signedIn
            : s.check === 'open_now'
              ? facts.openNow !== false
              : s.check === 'agent_free'
                ? facts.agentFree
                : !!s.value && plain(state.answers[s.saveAs] ?? '').includes(plain(s.value));
        at = yes ? s.yes : s.no;
        continue;
      }
      if (s.kind === 'ask') {
        reply(s, s.text, [], botOptions(f, s));
        state.stepId = s.id;
        state.misses = 0;
        return;
      }
      if (s.options.length) {
        reply(s, s.text, s.links, botOptions(f, s));
        state.stepId = s.id;
        state.misses = 0;
        return;
      }
      reply(s, s.text, s.links, []);
      at = s.next;
    }
    toHuman(null);
  };

  const waiting = state.stepId ? (steps.get(state.stepId) ?? null) : null;
  const miss = (text: string) => {
    run.missed = true;
    state.misses += 1;
    if (state.misses >= f.missesToHuman) return toHuman(null);
    reply(waiting, text, [], botOptions(f, waiting));
  };

  if (input.type === 'start') {
    state.stepId = null;
    state.misses = 0;
    go(BOT_HOME);
    return run;
  }

  if (input.type === 'option') {
    if (input.optionId === BOT_SKIP) {
      if (waiting?.kind === 'ask') go(waiting.next);
      else go(BOT_HOME);
      return run;
    }
    if (PLACES.includes(input.optionId)) {
      go(input.optionId);
      return run;
    }
    // Choices of earlier messages stay clickable, so look through the whole flow.
    for (const s of f.steps)
      if (s.kind === 'say') {
        const o = s.options.find((x) => x.id === input.optionId);
        if (o) {
          go(o.next);
          return run;
        }
      }
    miss(f.fallbackText);
    return run;
  }

  const text = input.text.trim();
  if (waiting?.kind === 'ask') {
    const rule = VALID[waiting.field];
    if (rule && !rule.ok(text)) {
      if (f.offerHuman && HUMAN_WORDS.test(text)) go(BOT_HUMAN);
      else miss(rule.say);
      return run;
    }
    state.answers[waiting.field === 'text' ? waiting.saveAs : waiting.field] = text.slice(0, 500);
    go(waiting.next);
    return run;
  }
  const said = plain(text);
  const offered = botOptions(f, waiting);
  const typed = /^\d{1,2}$/.test(said) ? offered[Number(said) - 1] : undefined;
  const chosen = typed ?? offered.find((o) => plain(o.label) === said);
  if (chosen) return runBot(f, before, { type: 'option', optionId: chosen.id }, facts);
  if (HOME_WORDS.test(said)) {
    go(BOT_HOME);
    return run;
  }
  // The longest matching word wins, so "refund policy" beats "refund".
  let best: { id: string; length: number } | null = null;
  for (const s of f.steps)
    if (s.kind === 'say')
      for (const k of s.keywords) {
        const word = plain(k);
        if (word && ` ${said} `.includes(` ${word} `) && word.length > (best?.length ?? 0))
          best = { id: s.id, length: word.length };
      }
  if (best) {
    go(best.id);
    return run;
  }
  if (f.offerHuman && HUMAN_WORDS.test(text)) {
    go(BOT_HUMAN);
    return run;
  }
  // Their first words ("hi"): greet them instead of saying they were not understood.
  if (!waiting) go(BOT_HOME);
  else miss(f.fallbackText);
  return run;
}

// ─── API ────────────────────────────────────────────────────────────────────

export const BOT_STATUSES = ['draft', 'live', 'paused'] as const;
export type BotStatus = (typeof BOT_STATUSES)[number];

export interface BotNumbers {
  /** Last 30 days. */
  chats: number;
  solved: number;
  human: number;
  left: number;
  /** People who passed each step. */
  steps: Record<string, number>;
}
export interface Chatbot {
  id: string;
  name: string;
  status: BotStatus;
  /** What is being edited. */
  flow: BotFlow;
  /** Published version (0 = never). */
  version: number;
  publishedAt: string | null;
  /** The draft differs from what people get. */
  changed: boolean;
  /** Answers people who write to the business on SampConnect. */
  onSampConnect: boolean;
  /** Website chats that use it. */
  websites: string[];
  problems: BotProblem[];
  updatedAt: string;
  updatedByName: string | null;
}
export interface ChatbotSummary extends Omit<Chatbot, 'flow' | 'problems'> {
  steps: number;
  problems: number;
  numbers: Omit<BotNumbers, 'steps'>;
}
export interface ChatbotDetail {
  bot: Chatbot;
  numbers: BotNumbers;
  versions: { version: number; at: string; byName: string | null }[];
}
export interface ChatbotHome {
  bots: ChatbotSummary[];
  /** How many this workspace may have (null = no limit). */
  max: number | null;
  /** Opens the chat with the business on SampConnect. */
  chatLink: string;
  teams: { teamId: string; name: string }[];
  /** People taking chats now, and whether the business is open. */
  agentFree: boolean;
  openNow: boolean | null;
}

export const CreateChatbotSchema = z.object({
  name: z.string().trim().min(1, 'Name the chatbot').max(80),
  template: z.string().max(40).default('welcome'),
});
export const SaveChatbotSchema = z.object({
  name: z.string().trim().min(1, 'Name the chatbot').max(80).optional(),
  flow: BotFlowSchema.optional(),
  /** `updatedAt` of the copy that was edited: refuses to overwrite somebody else's change. */
  basedOn: z.string().max(40).optional(),
});
export const ChatbotSwitchSchema = z.object({ on: z.boolean() });

// ─── ready-made flows ───────────────────────────────────────────────────────

const say = (
  sid: string,
  x: number,
  y: number,
  title: string,
  text: string,
  options: [string, string, string][],
  more: { links?: BotLink[]; keywords?: string[]; next?: string } = {},
) => ({
  id: sid,
  kind: 'say' as const,
  title,
  at: { x, y },
  text,
  options: options.map(([oid, label, next]) => ({ id: oid, label, next })),
  links: more.links ?? [],
  keywords: more.keywords ?? [],
  next: more.next ?? null,
});

export interface BotTemplate {
  id: string;
  name: string;
  description: string;
  flow: BotFlowInput;
}
export const BOT_TEMPLATES: readonly BotTemplate[] = [
  {
    id: 'welcome',
    name: 'Welcome and applications',
    description:
      'Greets people, tells them about your applications and services, and hands over when needed',
    flow: {
      start: 'hello',
      steps: [
        say(
          'hello',
          40,
          260,
          'Welcome',
          'Welcome to {{business_name}}! How can we assist you today?',
          [
            ['o_about', 'Learn about SampConnect', 'about'],
            ['o_apps', 'Explore our applications', 'apps'],
            ['o_account', 'Account registration and login', 'account'],
            ['o_services', 'Business services', 'services'],
            ['o_support', 'Technical support', 'problem'],
            ['o_partner', 'Partnership opportunities', 'partner'],
            ['o_general', 'General enquiries', 'general'],
            ['o_person', 'Speak with a support executive', BOT_HUMAN],
          ],
        ),
        say(
          'about',
          460,
          40,
          'About SampConnect',
          'SampConnect brings chat, calls, meetings, work and your own network together in one place, on the web, on phones and on computers.',
          [
            ['about_apps', 'Explore our applications', 'apps'],
            ['about_done', 'That answers my question', BOT_END],
          ],
          { keywords: ['sampconnect'] },
        ),
        say(
          'apps',
          460,
          300,
          'Our applications',
          'Which application would you like to know more about?',
          [
            ['a_force', 'What is SampForce?', 'force'],
            ['a_bidx', 'What is SampBidx?', 'bidx'],
            ['a_crew', 'What is SampCrew?', 'crew'],
            ['a_code', 'What is SampCode?', 'code'],
            ['a_connect', 'What is SampConnect?', 'about'],
            ['a_supply', 'What is Supply360?', 'supply'],
            ['a_other', 'Other application enquiries', 'general'],
          ],
          { keywords: ['applications', 'products', 'apps'] },
        ),
        ...(
          [
            ['force', 'SampForce', 'sampforce', 0],
            ['bidx', 'SampBidx', 'sampbidx', 1],
            ['crew', 'SampCrew', 'sampcrew', 2],
            ['code', 'SampCode', 'sampcode', 3],
            ['supply', 'Supply360', 'supply360', 4],
          ] as const
        ).map(([sid, name, word, i]) =>
          say(
            sid,
            900,
            20 + i * 230,
            name,
            `[Write here what ${name} does, its main features and who it is for]`,
            [
              [`${sid}_more`, 'Other applications', 'apps'],
              [`${sid}_done`, 'That answers my question', BOT_END],
            ],
            { keywords: [word] },
          ),
        ),
        say(
          'account',
          460,
          620,
          'Registration and login',
          'You can create an account or sign in from the SampConnect start page. Forgot your password? Choose “Forgot password” there and follow the email.',
          [
            ['acc_help', 'I cannot sign in', 'problem'],
            ['acc_done', 'That answers my question', BOT_END],
          ],
          { keywords: ['login', 'sign in', 'password', 'register'] },
        ),
        say(
          'services',
          460,
          860,
          'Business services',
          'Tell us a little about your business and an executive will come back to you.',
          [],
          { next: 'your_name', keywords: ['price', 'pricing', 'demo', 'quote'] },
        ),
        say(
          'partner',
          40,
          860,
          'Partnerships',
          'We are happy to talk about working together. Please leave your details.',
          [],
          { next: 'your_name', keywords: ['partner', 'partnership'] },
        ),
        {
          id: 'your_name',
          kind: 'ask',
          title: 'Name',
          at: { x: 460, y: 1080 },
          text: 'What is your name?',
          field: 'name',
          next: 'your_email',
        },
        {
          id: 'your_email',
          kind: 'ask',
          title: 'Email',
          at: { x: 900, y: 1180 },
          text: 'Thank you, {{first_name}}. Which email address can we reach you on?',
          field: 'email',
          next: 'general',
        },
        {
          id: 'general',
          kind: 'ask',
          title: 'Their question',
          at: { x: 1340, y: 620 },
          text: 'Please write your question in a few words.',
          field: 'text',
          saveAs: 'question',
          next: BOT_HUMAN,
        },
        {
          id: 'problem',
          kind: 'ask',
          title: 'Technical problem',
          at: { x: 40, y: 1080 },
          text: 'Please describe what does not work, and on which device.',
          field: 'text',
          saveAs: 'problem',
          next: 'tech',
        },
        {
          id: 'tech',
          kind: 'human',
          title: 'Technical support',
          at: { x: 460, y: 1300 },
          text: 'Thank you. A support executive will look at it and reply here.',
          priority: 'high',
        },
      ],
    },
  },
  {
    id: 'questions',
    name: 'Common questions',
    description: 'A short list of questions with answers, for a shop or a service',
    flow: {
      start: 'hello',
      steps: [
        say('hello', 40, 160, 'Welcome', 'Hello {{first_name}}, what would you like to know?', [
          ['q_hours', 'When are you open?', 'hours'],
          ['q_where', 'Where are you?', 'where'],
          ['q_price', 'What does it cost?', 'price'],
        ]),
        say(
          'hours',
          460,
          40,
          'Opening hours',
          '[Write your opening hours here]',
          [['h_done', 'Thank you', BOT_END]],
          { keywords: ['open', 'hours', 'closed'] },
        ),
        say(
          'where',
          460,
          260,
          'Address',
          '[Write your address here]',
          [['w_done', 'Thank you', BOT_END]],
          { keywords: ['address', 'where', 'location'] },
        ),
        say(
          'price',
          460,
          480,
          'Prices',
          '[Write your prices here, or add a link to them]',
          [['p_done', 'Thank you', BOT_END]],
          { keywords: ['price', 'cost', 'fees'] },
        ),
      ],
    },
  },
  {
    id: 'lead',
    name: 'Collect enquiries',
    description: 'Asks for name, email, phone and the request, then hands over to sales',
    flow: {
      start: 'hello',
      steps: [
        say(
          'hello',
          40,
          120,
          'Welcome',
          'Hello! Leave your details and we will come back to you quickly.',
          [],
          { next: 'name' },
        ),
        {
          id: 'name',
          kind: 'ask',
          title: 'Name',
          at: { x: 460, y: 120 },
          text: 'What is your name?',
          field: 'name',
          next: 'email',
        },
        {
          id: 'email',
          kind: 'ask',
          title: 'Email',
          at: { x: 900, y: 120 },
          text: 'Which email address can we reach you on?',
          field: 'email',
          next: 'phone',
        },
        {
          id: 'phone',
          kind: 'ask',
          title: 'Phone',
          at: { x: 460, y: 380 },
          text: 'And your phone number, if you like a call?',
          field: 'phone',
          optional: true,
          next: 'need',
        },
        {
          id: 'need',
          kind: 'ask',
          title: 'Request',
          at: { x: 900, y: 380 },
          text: 'What are you looking for?',
          field: 'text',
          saveAs: 'request',
          next: BOT_HUMAN,
        },
      ],
    },
  },
  {
    id: 'blank',
    name: 'Start blank',
    description: 'One welcome message, the rest is yours',
    flow: {
      start: 'hello',
      steps: [
        say('hello', 40, 120, 'Welcome', 'Hello! How can we help?', [
          ['hello_done', 'Just looking, thank you', BOT_END],
        ]),
      ],
    },
  },
];
