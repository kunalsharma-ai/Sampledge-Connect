import type {
  SafetyCategory,
  SafetyCheckResult,
  SafetyContext,
  SafetyMatch,
  SafetySettings,
  SafetySeverity,
  SafetySurface,
} from '@sampledge/contracts';
import { PUBLIC_SURFACES, SAFETY_CONTEXTS } from '@sampledge/contracts';
import {
  NO_SPACE_SCRIPT,
  basic,
  compact,
  makeToken,
  singleLetterRuns,
  squeeze,
  stripMarks,
  termKey,
  tokenize,
  type Token,
} from './normalize.js';
import { SECOND_PERSON } from './defaults.js';

/** One dictionary term or rule, as the engine uses it. */
export interface EngineEntry {
  id: string;
  kind: 'term' | 'rule';
  label: string;
  category: SafetyCategory;
  severity: SafetySeverity;
  language: string;
  contextSensitive: boolean;
  targeted: boolean;
  exact: boolean;
  support: boolean;
  /** Rules only: where the rule applies (empty = everywhere). */
  surfaces?: SafetySurface[];
}

export interface EngineTerm extends EngineEntry {
  kind: 'term';
  words: string[];
}

export interface EngineRule extends EngineEntry {
  kind: 'rule';
  ruleKind: 'combo' | 'pattern';
  groups: string[][];
  within: number | null;
  pattern: string;
}

interface Phrase {
  keys: string[];
  entry: EngineEntry;
  exact: boolean;
}

/** Simple phrase index: first word → phrases starting with it. */
class PhraseIndex {
  private readonly byFirst = new Map<string, Phrase[]>();
  /** One-word phrases that can also be found squeezed (fuuuck) or masked (f**k). */
  private readonly squeezed = new Map<string, EngineEntry[]>();
  private readonly byLength = new Map<number, { key: string; entry: EngineEntry }[]>();
  /** Terms in scripts without spaces: matched inside the compacted text. */
  readonly substrings: { key: string; entry: EngineEntry }[] = [];
  size = 0;

  add(words: string[], entry: EngineEntry, exact: boolean) {
    const joined = words.join(' ');
    if (NO_SPACE_SCRIPT.test(joined)) {
      const key = compact(joined);
      if (key) this.substrings.push({ key, entry });
      this.size++;
      return;
    }
    const keys = words
      .flatMap((w) => tokenize(w).map((t) => t.raw))
      .map((w) => (exact ? basic(w) : termKey(w, false)))
      .filter(Boolean);
    if (!keys.length) return;
    const list = this.byFirst.get(keys[0]!) ?? [];
    list.push({ keys, entry, exact });
    this.byFirst.set(keys[0]!, list);
    this.size++;
    if (keys.length === 1 && !exact) {
      const k = keys[0]!;
      if ([...k].length >= 4) {
        const sq = squeeze(k, 1);
        const l = this.squeezed.get(sq) ?? [];
        l.push(entry);
        this.squeezed.set(sq, l);
      }
      const len = [...k].length;
      if (len >= 3 && len <= 12 && /^\p{Script=Latin}+$/u.test(k)) {
        const l = this.byLength.get(len) ?? [];
        l.push({ key: k, entry });
        this.byLength.set(len, l);
      }
    }
  }

  /** Every phrase found in the tokens: entry, first and last token, how it was found. */
  find(tokens: Token[]): { entry: EngineEntry; start: number; end: number; via: string[] }[] {
    const out: { entry: EngineEntry; start: number; end: number; via: string[] }[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]!;
      const seen = new Set<string>();
      const firstKeys: [string, string][] = [...t.forms, [t.plain, 'exact']];
      for (const [k, via] of firstKeys) {
        for (const p of this.byFirst.get(k) ?? []) {
          if (seen.has(p.entry.id)) continue;
          if (p.exact && k !== t.plain) continue;
          const vias = new Set<string>([via]);
          let ok = true;
          for (let j = 1; j < p.keys.length; j++) {
            const n = tokens[i + j];
            if (!n) {
              ok = false;
              break;
            }
            if (p.exact) {
              if (n.plain !== p.keys[j]) ok = false;
            } else {
              const v = n.forms.get(p.keys[j]!);
              if (v === undefined) ok = false;
              else vias.add(v);
            }
            if (!ok) break;
          }
          if (!ok) continue;
          seen.add(p.entry.id);
          out.push({ entry: p.entry, start: i, end: i + p.keys.length - 1, via: [...vias] });
        }
      }
      // Stretched letters: fuuuck, shiit.
      for (const [sq, via] of t.squeezed)
        for (const e of this.squeezed.get(sq) ?? [])
          if (!seen.has(e.id) && !e.exact) {
            seen.add(e.id);
            out.push({ entry: e, start: i, end: i, via: [via] });
          }
      // Masked letters: f**k, s#it. Needs the first letter and two letters in all.
      if (t.masked) {
        const chars = [...t.raw];
        const letters = chars.filter((c) => /\p{L}/u.test(c)).length;
        if (letters >= 2 && /\p{L}/u.test(chars[0]!))
          for (const c of this.byLength.get(chars.length) ?? []) {
            if (seen.has(c.entry.id) || c.entry.exact) continue;
            const kc = [...c.key];
            if (chars.every((ch, x) => /[*#%]/.test(ch) || stripMarks(ch) === kc[x])) {
              seen.add(c.entry.id);
              out.push({ entry: c.entry, start: i, end: i, via: ['hidden letters (*)'] });
            }
          }
      }
    }
    return out;
  }

  findSubstrings(text: string): { entry: EngineEntry; via: string[] }[] {
    if (!this.substrings.length) return [];
    const c = compact(text);
    return this.substrings
      .filter((s) => c.includes(s.key))
      .map((s) => ({ entry: s.entry, via: ['exact'] }));
  }
}

export interface EngineInput {
  terms: EngineTerm[];
  rules: EngineRule[];
  allow: string[];
  settings: SafetySettings;
}

export interface CheckInput {
  text: string;
  surface: SafetySurface;
  /** The message mentions someone (counts as aimed at a person). */
  mentions?: boolean;
  /** The sender's last few short messages in this chat, oldest first. */
  previous?: string[];
  /** Workspace-only extra terms and rules (they can only add, never remove). */
  extra?: CompiledEngine | null;
}

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/giu;
const IP_HOST = /^\d{1,3}(?:\.\d{1,3}){3}$|^\[[0-9a-f:]+\]$/i;

function luhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

const VD = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VP = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
/** Aadhaar numbers carry a Verhoeff check digit; random 12-digit numbers mostly don't. */
function verhoeff(num: string): boolean {
  let c = 0;
  const digits = num.split('').reverse().map(Number);
  for (let i = 0; i < digits.length; i++) c = VD[c]![VP[i % 8]![digits[i]!]!]!;
  return c === 0;
}

/** Things the engine knows without a dictionary: identity numbers, card numbers, bad links. */
function builtins(text: string, surface: SafetySurface, settings: SafetySettings): SafetyMatch[] {
  const out: SafetyMatch[] = [];
  const b = (
    id: string,
    label: string,
    category: SafetyCategory,
    severity: SafetySeverity,
    via: string,
  ) =>
    out.push({
      ruleId: `builtin:${id}`,
      kind: 'builtin',
      label,
      category,
      severity,
      language: 'any',
      via: [via],
      excused: null,
      support: false,
    });
  if (PUBLIC_SURFACES.includes(surface)) {
    for (const m of text.matchAll(/(?<![\d-])(?:\d[ -]?){13,19}(?![\d-])/g)) {
      const d = m[0].replace(/\D/g, '');
      if (d.length >= 13 && d.length <= 19 && luhn(d) && !/^(\d)\1+$/.test(d)) {
        b('card_number', 'Payment card number', 'privacy', 3, 'number pattern');
        break;
      }
    }
    for (const m of text.matchAll(/(?<!\d)[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/g))
      if (verhoeff(m[0].replace(/\D/g, ''))) {
        b('aadhaar', 'Aadhaar number', 'privacy', 3, 'number pattern');
        break;
      }
    if (/(?<![A-Z0-9])[A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z](?![A-Z0-9])/.test(text))
      b('pan', 'PAN number', 'privacy', 2, 'number pattern');
    if (/(?<!\d)(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?!\d)/.test(text))
      b('ssn', 'Social Security number', 'privacy', 3, 'number pattern');
  }
  const blocked = settings.links.blockedDomains;
  for (const m of text.matchAll(URL_RE)) {
    let host = '';
    try {
      host = new URL(m[0].startsWith('www.') ? `http://${m[0]}` : m[0]).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (blocked.some((d) => host === d || host.endsWith(`.${d}`))) {
      b('blocked_domain', `Blocked website (${host})`, 'spam', 3, 'link');
      continue;
    }
    if (settings.links.blockIpLinks && IP_HOST.test(host)) {
      b('ip_link', 'Link to a bare IP address', 'fraud_scams', 2, 'link');
      continue;
    }
    if (
      settings.links.blockLookalikeDomains &&
      (host.split('.').some((l) => l.startsWith('xn--')) || /[^\x00-\x7f]/.test(host))
    )
      b('lookalike_link', `Look-alike web address (${host})`, 'fraud_scams', 3, 'link');
  }
  return out;
}

/** Rejects regular expressions that are slow or invalid (no nested repeats). */
export function safePattern(pattern: string): RegExp | null {
  if (!pattern || pattern.length > 300) return null;
  if (/\([^)]*[+*}][^)]*\)\s*[+*{]/.test(pattern)) return null;
  if (/\\[1-9]/.test(pattern)) return null;
  try {
    return new RegExp(pattern, 'iu');
  } catch {
    return null;
  }
}

/** A compiled dictionary, ready to check text quickly. Rebuilt when the dictionary changes. */
export class CompiledEngine {
  private readonly phrases = new PhraseIndex();
  private readonly allowIndex = new PhraseIndex();
  private readonly cueIndex = new PhraseIndex();
  private readonly comboRules: { rule: EngineRule; index: PhraseIndex }[] = [];
  private readonly patternRules: { rule: EngineRule; re: RegExp }[] = [];
  private readonly secondPerson = new Set(SECOND_PERSON.map((w) => termKey(w, false)));
  readonly settings: SafetySettings;

  constructor(input: EngineInput) {
    this.settings = input.settings;
    for (const t of input.terms) for (const w of t.words) this.phrases.add([w], t, t.exact);
    const allowEntry = (phrase: string): EngineEntry => ({
      id: `allow:${phrase}`,
      kind: 'term',
      label: phrase,
      category: 'spam',
      severity: 1,
      language: 'any',
      contextSensitive: false,
      targeted: false,
      exact: false,
      support: false,
    });
    for (const a of input.allow) this.allowIndex.add([a], allowEntry(a), false);
    for (const ctx of SAFETY_CONTEXTS)
      for (const cue of input.settings.context.cues[ctx] ?? [])
        this.cueIndex.add(
          [cue],
          { ...allowEntry(cue), id: `cue:${ctx}:${cue}`, label: ctx },
          false,
        );
    for (const r of input.rules) {
      if (r.ruleKind === 'pattern') {
        const re = safePattern(r.pattern);
        if (re) this.patternRules.push({ rule: r, re });
        continue;
      }
      const index = new PhraseIndex();
      r.groups.forEach((g, gi) => {
        for (const w of g) index.add([w], { ...r, id: `${r.id}#${gi}`, label: String(gi) }, false);
      });
      this.comboRules.push({ rule: r, index });
    }
  }

  get size() {
    return this.phrases.size + this.comboRules.length + this.patternRules.length;
  }

  /** Contexts present in the text (news, medical, reporting…). */
  contexts(tokens: Token[], text: string): SafetyContext[] {
    const found = new Set<SafetyContext>();
    for (const m of [...this.cueIndex.find(tokens), ...this.cueIndex.findSubstrings(text)])
      found.add(m.entry.label as SafetyContext);
    // Quoting someone in a report ("he wrote: '…'") counts as reporting when a reporting cue
    // is present too; quotes alone don't excuse anything.
    return [...found];
  }

  /** Raw matches in one text (terms, rules), without context decisions. */
  matchText(
    text: string,
    surface: SafetySurface,
    mentions: boolean,
  ): { matches: SafetyMatch[]; tokens: Token[] } {
    const tokens = tokenize(text);
    const allowed = new Set<number>();
    for (const a of this.allowIndex.find(tokens))
      for (let i = a.start; i <= a.end; i++) allowed.add(i);
    const aimed =
      mentions || tokens.some((t) => [...t.forms.keys()].some((k) => this.secondPerson.has(k)));
    const matches = new Map<string, SafetyMatch>();
    const push = (e: EngineEntry, via: string[]) => {
      if (e.targeted && !aimed) return;
      if (e.surfaces?.length && !e.surfaces.includes(surface)) return;
      const prev = matches.get(e.id);
      if (prev) {
        for (const v of via) if (!prev.via.includes(v)) prev.via.push(v);
        return;
      }
      matches.set(e.id, {
        ruleId: e.id,
        kind: e.kind,
        label: e.label,
        category: e.category,
        severity: e.severity,
        language: e.language,
        via: [...via],
        excused: null,
        support: e.support,
      });
    };
    const scan = (toks: Token[], extraVia: string | null) => {
      for (const m of this.phrases.find(toks)) {
        let inAllowed = true;
        for (let i = m.start; i <= m.end; i++) if (!allowed.has(toks[i]!.index)) inAllowed = false;
        if (extraVia === null && inAllowed) continue;
        push(m.entry, extraVia ? [...m.via, extraVia] : m.via);
      }
    };
    scan(tokens, null);
    // Spaced-out letters: "f u c k", "f.u.c.k".
    const runs = singleLetterRuns(text);
    if (runs.length)
      scan(
        runs.map((r, i) => makeToken(r.word, 100_000 + i)),
        'spaced-out letters',
      );
    // Two words written as one split in the middle ("mother fucker", "madar chod"): only long
    // results, so "pen is" never reads as one word.
    const joined: Token[] = [];
    for (let i = 0; i + 1 < tokens.length; i++) {
      const w = tokens[i]!.raw + tokens[i + 1]!.raw;
      if ([...w].length >= 6) joined.push(makeToken(w, 200_000 + i));
    }
    if (joined.length)
      for (const m of this.phrases.find(joined))
        if (m.start === m.end && m.entry.severity >= 2 && !m.entry.exact)
          push(m.entry, [...m.via, 'split word']);
    for (const s of this.phrases.findSubstrings(text)) push(s.entry, s.via);
    // Combination rules: one word from each group, optionally close together.
    for (const { rule, index } of this.comboRules) {
      const hits = [
        ...index.find(tokens),
        ...index.findSubstrings(text).map((s) => ({ ...s, start: -1, end: -1 })),
      ];
      const byGroup = new Map<string, number[]>();
      for (const h of hits) {
        const g = h.entry.label;
        if (h.start >= 0 && allowed.has(tokens[h.start]!.index)) continue;
        byGroup.set(g, [...(byGroup.get(g) ?? []), h.start]);
      }
      if (byGroup.size !== rule.groups.length) continue;
      if (rule.within) {
        const positions = [...byGroup.values()].map((p) => p.filter((x) => x >= 0));
        if (positions.some((p) => !p.length)) {
          push(rule, ['word combination']);
          continue;
        }
        // Smallest window holding one hit from every group.
        const all = positions
          .flatMap((p, gi) => p.map((x) => ({ x, gi })))
          .sort((a, b) => a.x - b.x);
        let best = Infinity;
        for (let i = 0; i < all.length; i++) {
          const seen = new Set<number>();
          for (let j = i; j < all.length; j++) {
            seen.add(all[j]!.gi);
            if (seen.size === positions.length) {
              best = Math.min(best, all[j]!.x - all[i]!.x);
              break;
            }
          }
        }
        if (best <= rule.within) push(rule, ['word combination']);
      } else push(rule, ['word combination']);
    }
    if (this.patternRules.length) {
      const views = [basic(text), stripMarks(basic(text))];
      for (const { rule, re } of this.patternRules)
        if (views.some((v) => re.test(v))) push(rule, ['pattern']);
    }
    return { matches: [...matches.values()], tokens };
  }

  check(input: CheckInput): SafetyCheckResult {
    const s = this.settings;
    const mentions = !!input.mentions;
    const own = this.matchText(input.text, input.surface, mentions);
    const extra = input.extra ? input.extra.matchText(input.text, input.surface, mentions) : null;
    const matches = [
      ...own.matches,
      ...(extra?.matches ?? []),
      ...builtins(input.text, input.surface, s),
    ];
    // Split across messages: "f" "u" "c" "k", or "idi" "ot", sent one after another.
    const prev = (input.previous ?? []).filter(Boolean);
    if (s.splitMessages.enabled && prev.length && input.text.trim().length <= 24) {
      const parts = [...prev.slice(-(s.splitMessages.maxParts - 1)), input.text];
      const have = new Set(matches.map((m) => m.ruleId));
      for (const joined of [parts.join(''), parts.join(' ')]) {
        for (const m of this.matchText(joined, input.surface, mentions).matches)
          if (!have.has(m.ruleId)) {
            have.add(m.ruleId);
            matches.push({ ...m, via: [...m.via, 'split across messages'] });
          }
      }
    }
    const contexts = s.context.enabled ? this.contexts(own.tokens, input.text) : [];
    const disabled = (c: SafetyCategory) => s.categories[c]?.enabled === false;
    const live = matches.filter((m) => !disabled(m.category));
    for (const m of live) {
      if (m.support) continue;
      const entryCtx =
        m.kind === 'builtin'
          ? false
          : s.context.scope === 'all' || this.isContextSensitive(m, input.extra);
      if (entryCtx && contexts.length && m.severity <= s.context.maxSeverity)
        m.excused = contexts[0]!;
      // Child safety words in a report or news piece: delivered, but a person still looks.
      if (
        m.category === 'child_safety' &&
        entryCtx &&
        contexts.some((c) => c === 'reporting' || c === 'news' || c === 'academic')
      )
        m.excused = contexts.find((c) => c === 'reporting' || c === 'news' || c === 'academic')!;
    }
    const counted = live.filter((m) => !m.excused && !m.support);
    const supportOnly = live.some((m) => m.support && !m.excused);
    if (!counted.length) {
      const childFlag = live.some((m) => m.category === 'child_safety');
      return {
        decision: supportOnly ? 'support' : childFlag || live.length ? 'allow_flag' : 'allow',
        review:
          childFlag ||
          live.some((m) => m.excused && m.severity >= 3) ||
          live.some((m) => m.support && m.severity >= 4),
        category: supportOnly ? 'self_harm' : (live[0]?.category ?? null),
        severity: (supportOnly ? live.find((m) => m.support)!.severity : live[0]?.severity) ?? null,
        points: 0,
        matches: live,
        contexts,
      };
    }
    const top = counted.reduce((a, b) => (b.severity > a.severity ? b : a));
    const sev = s.severity[String(top.severity) as '1'];
    let decision: SafetyCheckResult['decision'] =
      sev.action === 'allow_log'
        ? 'allow_flag'
        : sev.action === 'block_review'
          ? 'block_review'
          : 'block';
    if (decision === 'block' && s.categories[top.category]?.alwaysReview) decision = 'block_review';
    return {
      decision,
      review: decision === 'block_review',
      category: top.category,
      severity: top.severity,
      points: decision === 'allow_flag' ? 0 : sev.points,
      matches: live,
      contexts,
    };
  }

  private contextFlags = new Map<string, boolean>();
  /** Registers which entries a context can excuse (filled while compiling). */
  markContext(id: string, v: boolean) {
    this.contextFlags.set(id, v);
  }
  private isContextSensitive(m: SafetyMatch, extra?: CompiledEngine | null): boolean {
    return this.contextFlags.get(m.ruleId) ?? extra?.contextFlags.get(m.ruleId) ?? false;
  }
}

/** Builds an engine and remembers which entries are context-sensitive. */
export function compile(input: EngineInput): CompiledEngine {
  const e = new CompiledEngine(input);
  for (const t of input.terms) e.markContext(t.id, t.contextSensitive);
  for (const r of input.rules) e.markContext(r.id, r.contextSensitive);
  return e;
}
