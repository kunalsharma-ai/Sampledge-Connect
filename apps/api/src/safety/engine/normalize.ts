/**
 * Text normalisation for the safety engine (docs/safety.md → How matching works).
 *
 * Every check works on tokens, and every token gets a small set of candidate spellings:
 * the plain form, accents and look-alike letters folded, number swaps undone (sh1t → shit),
 * stretched letters squeezed (fuuuck → fuck). Dictionary terms are keyed the same way, so a
 * term matches whichever spelling the sender used, without matching inside other words.
 */

/** Invisible characters people insert to break words up. Removed before anything else. */
const INVISIBLE =
  /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/g;

/** Latin combining accents (not Indic vowel signs, which carry meaning). */
const LATIN_MARKS = /[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g;
/** Nuktas (ड़ vs ड), Arabic diacritics and tatweel, Hebrew points. */
const SCRIPT_MARKS =
  /[\u093C\u09BC\u0A3C\u0ABC\u0B3C\u0CBC\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u0591-\u05C7]/g;

const SCRIPT_FOLD: Record<string, string> = {
  // Arabic letter variants (and the Urdu/Persian forms of k and y).
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  ٱ: 'ا',
  ى: 'ي',
  ی: 'ي',
  ک: 'ك',
  ۃ: 'ه',
  // Devanagari chandrabindu → anusvara.
  'ँ': 'ं',
};

/** Cyrillic and Greek letters that look like Latin ones (used only inside Latin-looking words). */
const CONFUSABLES: Record<string, string> = {
  а: 'a',
  в: 'b',
  е: 'e',
  ё: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  ї: 'i',
  ј: 'j',
  ѕ: 's',
  һ: 'h',
  ԁ: 'd',
  ԛ: 'q',
  ԝ: 'w',
  α: 'a',
  β: 'b',
  ε: 'e',
  η: 'n',
  ι: 'i',
  κ: 'k',
  ν: 'v',
  ο: 'o',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
  ω: 'w',
  ɑ: 'a',
  ɡ: 'g',
  ı: 'i',
  ł: 'l',
  ø: 'o',
  đ: 'd',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
};

/** Number and symbol swaps. `1` can be i or l, so it yields both. */
const LEET: Record<string, string[]> = {
  '0': ['o'],
  '1': ['i', 'l'],
  '2': ['z'],
  '3': ['e'],
  '4': ['a'],
  '5': ['s'],
  '6': ['g'],
  '7': ['t'],
  '8': ['b'],
  '9': ['g'],
  '@': ['a'],
  $: ['s'],
  '!': ['i'],
  '|': ['i', 'l'],
  '+': ['t'],
  '€': ['e'],
  '¡': ['i'],
};

const MASK = /[*#%]/;
const LATIN = /[a-z]/;
const NON_LATIN_LETTER = /[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u;

/** Scripts written without spaces between words: terms in them match inside longer text. */
export const NO_SPACE_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/** Letters drawn as something else, which Unicode does not fold itself: ᴀ, 🅐, 🅰 and ɐ. */
const DRAWN = new Map<string, string>([
  ...[...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ'].map((c, i): [string, string] => [
    c,
    'abcdefghijklmnoprstuvwyz'[i]!,
  ]),
  ...[...'ɐɔǝɟƃɥᴉɾʞɯɹʇʌʍʎ'].map((c, i): [string, string] => [c, 'acefghijkmrtvwy'[i]!]),
  ...[0x1f150, 0x1f170].flatMap((from) =>
    Array.from({ length: 26 }, (_, i): [string, string] => [
      String.fromCodePoint(from + i),
      String.fromCharCode(97 + i),
    ]),
  ),
]);
const DRAWN_RE = new RegExp(`[${[...DRAWN.keys()].join('')}]`, 'gu');

/** Unicode compatibility form, lower case, invisible characters removed. */
export function basic(text: string): string {
  return text
    .normalize('NFKC')
    .replace(DRAWN_RE, (c) => DRAWN.get(c)!)
    .replace(INVISIBLE, '')
    .replace(/[‘’ʼ`´]/g, "'")
    .toLowerCase();
}

/** Accents, nuktas, Arabic points and letter variants folded. */
export function stripMarks(s: string): string {
  let out = s.normalize('NFD').replace(LATIN_MARKS, '').replace(SCRIPT_MARKS, '');
  out = out.replace(/[أإآٱىیکۃँ]/g, (c) => SCRIPT_FOLD[c] ?? c);
  return out.normalize('NFC');
}

function foldConfusables(s: string): string {
  let out = '';
  for (const ch of s) out += CONFUSABLES[ch] ?? ch;
  return out;
}

/** All leet readings of a token, capped (a token full of 1s would otherwise explode). */
function deLeet(token: string): string[] {
  let outs = [''];
  for (const ch of token) {
    const subs = LEET[ch];
    if (!subs) {
      outs = outs.map((o) => o + ch);
      continue;
    }
    const next: string[] = [];
    for (const o of outs) for (const s of subs) next.push(o + s);
    outs = next.slice(0, 8);
  }
  return outs;
}

/** Longest run of one repeated letter. */
function longestRun(s: string): number {
  let best = 1;
  let run = 1;
  const chars = [...s];
  for (let i = 1; i < chars.length; i++) {
    run = chars[i] === chars[i - 1] ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

export function squeeze(s: string, max = 1): string {
  const chars = [...s];
  let out = '';
  let run = 0;
  for (let i = 0; i < chars.length; i++) {
    run = i > 0 && chars[i] === chars[i - 1] ? run + 1 : 1;
    if (run <= max) out += chars[i];
  }
  return out;
}

/** The key a dictionary term (or one of its words) is stored under. */
export function termKey(word: string, exact: boolean): string {
  const b = basic(word);
  return exact ? b : stripMarks(foldConfusables(b));
}

export interface Token {
  /** As written (after basic normalisation). */
  raw: string;
  /** Position among the message's tokens. */
  index: number;
  /** Exact form, for `exact` terms. */
  plain: string;
  /** Candidate keys for ordinary terms, with how each was reached. */
  forms: Map<string, string>;
  /** Squeezed keys that may match only longer terms (see `collapsedForms`). */
  squeezed: Map<string, string>;
  /** Contains a mask such as f**k. */
  masked: boolean;
}

/** Characters that can sit inside a word as a disguise. */
const TOKEN_RE = /[\p{L}\p{M}\p{N}*#%@$!|+€¡']+/gu;
const EDGE_JUNK = /^[_*#%!|+'¡]+|[_*#%!|+'.¡]+$/gu;

/** Splits text into words. Apostrophes inside words are dropped (you're → youre). */
export function tokenize(text: string): Token[] {
  const b = basic(text);
  const out: Token[] = [];
  for (const m of b.matchAll(TOKEN_RE)) {
    let raw = m[0].replace(EDGE_JUNK, '').replace(/'/g, '');
    if (!raw) continue;
    if (raw.length > 64) raw = raw.slice(0, 64);
    out.push(makeToken(raw, out.length));
  }
  return out;
}

export function makeToken(raw: string, index: number): Token {
  const forms = new Map<string, string>();
  const squeezed = new Map<string, string>();
  const add = (k: string, via: string) => {
    if (k && !forms.has(k)) forms.set(k, via);
  };
  const stripped = stripMarks(raw);
  add(stripped, stripped === raw ? 'exact' : 'accents');
  const hasLatin = LATIN.test(stripMarks(foldConfusables(raw)));
  // Look-alike letters only inside words that also use Latin letters (keeps Russian intact),
  // or for a whole word that turns fully Latin.
  const folded = stripMarks(foldConfusables(raw));
  if (folded !== stripped && (hasLatin || !NON_LATIN_LETTER.test(folded)))
    add(folded, 'look-alike letters');
  const hasLetter = /\p{L}/u.test(raw);
  if (hasLetter && /[0-9@$!|+€¡]/.test(raw))
    for (const d of deLeet(folded)) add(stripMarks(d), 'numbers or symbols for letters');
  // "wordword": the same word over and over without a space.
  const twice = /^(.{3,}?)\1+$/u.exec(folded);
  if (twice) add(twice[1]!, 'repeated word');
  for (const [k, via] of [...forms]) {
    const run = longestRun(k);
    if (run >= 2) {
      const two = squeeze(k, 2);
      if (two !== k) add(two, 'stretched letters');
      // Squeezing double letters ("pakki" → "paki") would hit innocent words: only for 3+.
      // English never doubles a, i or u, so "shiit" is a trick. "aa" is normal in names and
      // Hindi written in Latin letters, so it only counts in longer words.
      const single = k.replace(/([iu])\1/g, '$1');
      if (single !== k && single.length >= 4) add(single, 'doubled letters');
      const long = k.replace(/([aiu])\1/g, '$1');
      if (long !== k && long.length >= 6) add(long, 'doubled letters');
      if (run >= 3) squeezed.set(squeeze(k, 1), 'stretched letters');
    }
  }
  return {
    raw,
    index,
    plain: raw,
    forms,
    squeezed,
    masked: MASK.test(raw) && /\p{L}/u.test(raw),
  };
}

/**
 * Runs of single letters ("f u c k", "f.u.c.k", "f-u-c-k") joined into one word, with the
 * token position of the first letter. Needs at least three letters in a row.
 */
export function singleLetterRuns(text: string): { word: string; at: number }[] {
  const tokens = [...basic(text).matchAll(TOKEN_RE)].map((m) => m[0].replace(EDGE_JUNK, ''));
  const runs: { word: string; at: number }[] = [];
  let cur = '';
  let start = -1;
  let i = 0;
  for (const t of tokens) {
    if (!t) continue;
    if ([...t].length === 1) {
      if (!cur) start = i;
      cur += t;
    } else {
      if ([...cur].length >= 3) runs.push({ word: cur, at: start });
      cur = '';
    }
    i++;
  }
  if ([...cur].length >= 3) runs.push({ word: cur, at: start });
  return runs;
}

/**
 * Words cut by a sign and no space ("wo-rd", "w.ord", "wo/rd"), joined again. Web addresses and
 * email addresses are left alone.
 */
export function cutWords(text: string): string[] {
  const out: string[] = [];
  for (const m of basic(text).matchAll(/[^\s]+/gu)) {
    if (/:\/\/|^www\.|@.*\./.test(m[0])) continue;
    for (const c of m[0].matchAll(
      /[\p{L}\p{M}\p{N}]+(?:[^\p{L}\p{M}\p{N}\s]{1,3}[\p{L}\p{M}\p{N}]+)+/gu,
    )) {
      const word = c[0].replace(/[^\p{L}\p{M}\p{N}]/gu, '');
      if ([...word].length >= 4 && [...word].length <= 24) out.push(word);
    }
  }
  return out;
}

/** Letters written as flags (🇼🇴🇷🇩). Two flags side by side can read like a word: a guess. */
export function flagWords(text: string): string[] {
  return [
    ...text.matchAll(/[\u{1F1E6}-\u{1F1FF}](?:[\s\u200B-\u200D]*[\u{1F1E6}-\u{1F1FF}]){2,}/gu),
  ].map((m) =>
    [...m[0]]
      .map((c) => c.codePointAt(0)! - 0x1f1e6)
      .filter((n) => n >= 0 && n < 26)
      .map((n) => String.fromCharCode(97 + n))
      .join(''),
  );
}

/** Short words that stand around another one inside a hashtag. */
const TAG_FILLERS =
  'you|your|ur|u|r|are|is|am|a|an|the|this|that|he|she|they|them|him|her|his|we|us|me|my|i|all|every|everyone|everybody|always|so|such|just|big|dirty|stupid|bloody|fucking|to|of|for|in|on|and|or|with|go|be|tu|tum|hai|ho|sab|ka|ki|ke|ko|team|army|gang|club|fan|life|day|now|here|\\d+';
const FILLED = new RegExp(`^(?:${TAG_FILLERS})*$`);

/** #TwoWords gives its words; #allinone gives itself, to be looked into. */
export function hashtags(text: string): { words: string[]; whole: string }[] {
  return [...text.normalize('NFKC').matchAll(/#([\p{L}\p{M}\p{N}_]{3,80})/gu)].map((m) => ({
    words: m[1]!
      .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
      .split(/[\s_]+/)
      .filter(Boolean),
    whole: stripMarks(foldConfusables(basic(m[1]!.replace(/_/g, '')))),
  }));
}

/** Whether everything around `word` in a hashtag is small words (sure), or something else (a guess). */
export function insideTag(whole: string, word: string): 'sure' | 'guess' | null {
  const at = whole.indexOf(word);
  if (at < 0) return null;
  if (FILLED.test(whole.slice(0, at)) && FILLED.test(whole.slice(at + word.length))) return 'sure';
  return [...word].length >= 6 ? 'guess' : null;
}

/** Emoji in the text, one token each (skin tones dropped), for terms written in emoji. */
export function emojiTokens(text: string, from = 0): Token[] {
  return [...basic(text).matchAll(/\p{Extended_Pictographic}/gu)].map((m, i) =>
    makeToken(m[0], from + i),
  );
}

/**
 * Words broken into small pieces ("ma da r ch od"): every stretch of three or more pieces of up
 * to three letters, joined. Only long results, and always treated as a guess.
 */
export function pieceRuns(tokens: Token[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    let word = '';
    for (let j = i; j < tokens.length && j < i + 9; j++) {
      const raw = tokens[j]!.raw;
      if ([...raw].length > 3) break;
      word += raw;
      if (j - i >= 2 && [...word].length >= 7) out.push(word);
    }
  }
  return out;
}

/** Text with spaces and punctuation removed, for no-space scripts (Chinese, Japanese, Thai…). */
export function compact(text: string): string {
  return stripMarks(basic(text)).replace(/[\s\p{P}\p{S}_]+/gu, '');
}
