import type {
  SafetyCategory,
  SafetyCheckResult,
  SafetyContext,
  SafetyMatch,
  SafetySettings,
  SafetySeverity,
  SafetySurface,
} from '@sampledge/contracts';
import {
  PUBLIC_SURFACES,
  SAFETY_CATEGORY_INFO,
  SAFETY_CONTEXTS,
  SAFETY_CONTEXT_LABELS,
  SAFETY_SEVERITY_LABELS,
} from '@sampledge/contracts';
import { judge, strongCue, type ContextHit } from './context.js';
import {
  NO_SPACE_SCRIPT,
  basic,
  compact,
  cutWords,
  emojiTokens,
  flagWords,
  hashtags,
  insideTag,
  makeToken,
  pieceRuns,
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
  ambiguous?: boolean;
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
    if (!keys.length) keys.push(...emojiTokens(joined).map((t) => t.raw));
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

  /** One-word terms inside a hashtag written without spaces (#youword). */
  findInTag(whole: string): { entry: EngineEntry; sure: boolean }[] {
    const out: { entry: EngineEntry; sure: boolean }[] = [];
    for (const list of this.byLength.values())
      for (const { key, entry } of list) {
        if (key.length < 4 || key.length === whole.length) continue;
        const how = insideTag(whole, key);
        if (how) out.push({ entry, sure: how === 'sure' });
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

/**
 * True when the word is only written as part of a person's name: a capital, beside another word
 * with a capital that isn't "you". Used for words that are uncertain anyway, never for clear ones.
 */
function partOfName(text: string, word: string, you: ReadonlySet<string>): boolean {
  const parts = text.match(/[\p{L}\p{M}'’-]+|[^\p{L}\p{M}'’\s-]+/gu) ?? [];
  const named = (w: string | undefined) =>
    !!w && /^\p{Lu}[\p{L}\p{M}'’-]*\p{Ll}$/u.test(w) && !you.has(basic(w));
  let found = false;
  for (const [i, w] of parts.entries()) {
    if (basic(w) !== word) continue;
    if (!named(w) || !(named(parts[i - 1]) || named(parts[i + 1]))) return false;
    found = true;
  }
  return found;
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
  contexts(tokens: Token[], text: string): ContextHit[] {
    const found = new Map<SafetyContext, boolean>();
    for (const m of [...this.cueIndex.find(tokens), ...this.cueIndex.findSubstrings(text)]) {
      const c = m.entry.label as SafetyContext;
      found.set(c, !!found.get(c) || strongCue(m.entry.id.slice(`cue:${c}:`.length)));
    }
    return [...found].map(([context, strong]) => ({ context, strong }));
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
    const you = tokens
      .filter((t) => [...t.forms.keys()].some((k) => this.secondPerson.has(k)))
      .map((t) => t.index);
    const aimed = mentions || you.length > 0;
    /** "you" inside the words or right beside them. No position (joined text): anywhere counts. */
    const near = (start: number, end: number) =>
      start < 0 ? aimed : you.some((i) => i >= start - 4 && i <= end + 4);
    const matches = new Map<string, SafetyMatch>();
    const push = (e: EngineEntry, via: string[], at: [number, number], guess = false) => {
      if (e.targeted && !aimed) return;
      if (e.surfaces?.length && !e.surfaces.includes(surface)) return;
      const prev = matches.get(e.id);
      if (prev) {
        for (const v of via) if (!prev.via.includes(v)) prev.via.push(v);
        if (!guess && !e.ambiguous) prev.uncertain = false;
        if (near(...at)) prev.aimed = true;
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
        uncertain: guess || !!e.ambiguous,
        aimed: near(...at),
      });
    };
    const scan = (toks: Token[], extraVia: string | null) => {
      for (const m of this.phrases.find(toks)) {
        let inAllowed = true;
        for (let i = m.start; i <= m.end; i++) if (!allowed.has(toks[i]!.index)) inAllowed = false;
        if (extraVia === null && inAllowed) continue;
        // "Max Lund": people have names that are rude words in another language.
        if (
          m.start === m.end &&
          m.entry.ambiguous &&
          m.entry.severity <= 2 &&
          partOfName(text, tokens[m.start]?.raw ?? '', this.secondPerson)
        )
          continue;
        push(
          m.entry,
          extraVia ? [...m.via, extraVia] : m.via,
          extraVia ? [-1, -1] : [m.start, m.end],
          // Another language may have a short word like that, so a person decides.
          m.via.includes('doubled letters') && m.entry.label.length < 6,
        );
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
    const emoji = emojiTokens(text, 300_000);
    if (emoji.length) scan(emoji, 'emoji');
    // Small pieces: "ma da r ch od". A guess, so it never counts as a violation by itself.
    const pieces = pieceRuns(tokens).map((w, i) => makeToken(w, 400_000 + i));
    if (pieces.length)
      for (const m of this.phrases.find(pieces))
        if (m.start === m.end && m.entry.severity >= 2 && !m.entry.exact)
          push(m.entry, [...m.via, 'word in small pieces'], [-1, -1], true);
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
          push(m.entry, [...m.via, 'split word'], [m.start, m.start + 1]);
    // Cut by a sign: "wo-rd", "w.ord". Short results may be two real words, so they are a guess.
    for (const w of cutWords(text)) {
      const toks = [makeToken(w, 500_000)];
      for (const m of this.phrases.find(toks))
        if (m.entry.severity >= 2 && !m.entry.exact)
          push(m.entry, [...m.via, 'cut by signs'], [-1, -1], [...w].length < 6);
    }
    for (const w of flagWords(text))
      for (const m of this.phrases.find([makeToken(w, 600_000)]))
        push(m.entry, ['letters as flags'], [-1, -1], true);
    for (const tag of hashtags(text)) {
      if (tag.words.length > 1)
        for (const m of this.phrases.find(
          tag.words.map((w, i) => makeToken(basic(w), 700_000 + i)),
        ))
          push(m.entry, [...m.via, 'hashtag'], [-1, -1]);
      for (const m of this.phrases.findInTag(tag.whole))
        if (m.entry.severity >= 2) push(m.entry, ['hashtag'], [-1, -1], !m.sure);
    }
    for (const s of this.phrases.findSubstrings(text)) push(s.entry, s.via, [-1, -1]);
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
          push(rule, ['word combination'], [-1, -1]);
          continue;
        }
        // Smallest window holding one hit from every group.
        const all = positions
          .flatMap((p, gi) => p.map((x) => ({ x, gi })))
          .sort((a, b) => a.x - b.x);
        let best = Infinity;
        let at: [number, number] = [-1, -1];
        for (let i = 0; i < all.length; i++) {
          const seen = new Set<number>();
          for (let j = i; j < all.length; j++) {
            seen.add(all[j]!.gi);
            if (seen.size === positions.length) {
              if (all[j]!.x - all[i]!.x < best) {
                best = all[j]!.x - all[i]!.x;
                at = [all[i]!.x, all[j]!.x];
              }
              break;
            }
          }
        }
        if (best <= rule.within) push(rule, ['word combination'], at);
      } else push(rule, ['word combination'], [-1, -1]);
    }
    if (this.patternRules.length) {
      const views = [basic(text), stripMarks(basic(text))];
      for (const { rule, re } of this.patternRules)
        if (views.some((v) => re.test(v))) push(rule, ['pattern'], [-1, -1]);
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
    const hits = s.context.enabled ? this.contexts(own.tokens, input.text) : [];
    const contexts = hits.map((h) => h.context);
    const live = matches.filter((m) => s.categories[m.category]?.enabled !== false);
    for (const m of live) {
      if (m.support || !hits.length || m.kind === 'builtin') continue;
      if (s.context.scope !== 'all' && !this.isContextSensitive(m, input.extra)) continue;
      const why = judge(hits, m.category, !!m.aimed);
      if (!why) continue;
      // Critical words in a report, news or study: delivered when that is clear (a person still
      // looks), held for a person when it is only possible. Never waved through silently.
      if (m.severity <= s.context.maxSeverity || why.strong || m.category === 'child_safety')
        m.excused = why.context;
      else m.uncertain = true;
    }
    // Words can't prove workplace misconduct: always delivered, and a person looks.
    const workplace = live.filter((m) => m.category === 'organizational' && !m.excused);
    const counted = live.filter((m) => !m.excused && !m.support && m.category !== 'organizational');
    const supportOnly = live.some((m) => m.support && !m.excused);
    if (!counted.length) {
      const childFlag = live.some((m) => m.category === 'child_safety');
      const first = live.find((m) => m.excused);
      return {
        decision: supportOnly ? 'support' : live.length ? 'allow_flag' : 'allow',
        review:
          childFlag ||
          workplace.length > 0 ||
          live.some((m) => m.excused && m.severity >= 3) ||
          live.some((m) => m.support && m.severity >= 4),
        category: supportOnly ? 'self_harm' : (live[0]?.category ?? null),
        severity: (supportOnly ? live.find((m) => m.support)!.severity : live[0]?.severity) ?? null,
        matches: live,
        contexts,
        strike: false,
        explanation: supportOnly
          ? 'Someone may be asking for help: delivered, never punished.'
          : workplace.length && !first
            ? `Delivered, and a person looks: “${workplace[0]!.label}”.`
            : first
              ? `Delivered: “${first.label}” reads as ${SAFETY_CONTEXT_LABELS[first.excused!].toLowerCase()}.`
              : 'Nothing found.',
      };
    }
    const highest = (list: SafetyMatch[]) =>
      list.reduce((a, b) => (b.severity > a.severity ? b : a));
    const confirmed = counted.filter((m) => !m.uncertain);
    const top = highest(confirmed.length ? confirmed : counted);
    const how = top.via.filter((v) => v !== 'exact').join(', ');
    const found = `“${top.label}” (${SAFETY_CATEGORY_INFO[top.category].label}, ${SAFETY_SEVERITY_LABELS[top.severity].toLowerCase()})${how ? `, found through ${how}` : ''}`;
    const base = {
      category: top.category,
      severity: top.severity,
      matches: live,
      contexts,
    };
    // Only uncertain matches: serious ones wait for a person, mild ones go back for rewording.
    if (!confirmed.length)
      return top.severity >= 3
        ? {
            ...base,
            decision: 'hold',
            review: true,
            strike: false,
            explanation: `Held for a person: ${found} is not certain.`,
          }
        : {
            ...base,
            decision: 'block',
            review: false,
            strike: false,
            explanation: `Sent back for rewording: ${found} is not certain, so it does not count.`,
          };
    const sev = s.severity[String(top.severity) as '1'];
    let decision: SafetyCheckResult['decision'] =
      sev.action === 'allow_log'
        ? 'allow_flag'
        : sev.action === 'block_review'
          ? 'block_review'
          : 'block';
    if (decision === 'block' && s.categories[top.category]?.alwaysReview) decision = 'block_review';
    // The engine's own checks (card numbers, links) protect the sender; they aren't misconduct.
    const strike = decision !== 'allow_flag' && top.severity >= 2 && top.kind !== 'builtin';
    return {
      ...base,
      decision,
      review: decision === 'block_review',
      strike,
      explanation:
        decision === 'allow_flag'
          ? `Delivered and logged: ${found}.`
          : `Blocked: ${found}${hits.length ? '. The context does not explain it' : ''}${strike ? '.' : '. It does not count as a violation.'}`,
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
