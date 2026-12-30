import type { LearnBlock } from './learning-books.js';

/**
 * Cards between the paragraphs of a book (docs/learning-hub.md → Books → Cards). Every word on them
 * is copied from the chapter itself; nothing is written, shortened or guessed here. Rules only, so
 * the same chapter always has the same cards.
 */
type Block = Pick<LearnBlock, 't' | 's'>;
const words = (b: Block) => b.s.join('');

// ─── a line worth stopping at ───────────────────────────────────────────────

/** Words that lines people remember are made of. */
const WEIGHT: Record<string, RegExp> = {
  en: /\b(truth|love|life|death|soul|heart|virtue|wisdom|wise|fool\w*|happiness|happy|sorrow|hope|courage|fear|freedom|liberty|honou?r|friendship|friends?|beaut\w+|nature|time|never|always|every ?(?:man|one|body|thing)|nothing|mankind|human|world|knowledge|duty|justice|pride|vanity|fortune|character|mind|genius|evil|good|power|dreams?|eternal|universally|greatest)\b/gi,
  hi: /(सत्य|प्रेम|जीवन|मृत्यु|आत्मा|हृदय|ज्ञान|धर्म|कर्म|सुख|दुःख|दुख|आशा|साहस|भय|स्वतंत्रता|मित्र|सौन्दर्य|प्रकृति|समय|कभी|सदा|मनुष्य|संसार|न्याय|शक्ति|विद्या|मन|शान्ति|शांति|ईश्वर)/g,
};
/** A line that leans on the one before it says little alone. */
const LEANS: Record<string, RegExp> = {
  en: /^(and|but|or|nor|so|then|thus|he|she|they|his|her|their|him|them|this|that|these|those|such|here|there|yes|no|oh|ah|well|now|for|because|which|who|yet|still|therefore|however|moreover|you|your|sir|madam|mr|mrs|in this|by this|at this|of this|from this|on this|in the (?:last|first|next)|thus|once|as|its|it(?! is (?:a|an|the)\b)|if both|both)\b/i,
  hi: /^(और|पर|परन्तु|परंतु|किन्तु|लेकिन|वह|वे|उस|उन|उसे|उसने|इस|यह|ये|इसी|तब|फिर|तो|हाँ|नहीं|मैं|मैंने|तुम|आप)(?=\s)/,
};
const ends = (lang: string) => (lang === 'hi' ? /(?<=[।?!])\s+/ : /(?<=[.!?])\s+(?=\p{Lu})/u);
/** What is said of everybody and always, not what somebody did in the story. */
const GENERAL: Record<string, RegExp> = {
  en: /\b(is|are|must|cannot|can|should|shall|will|makes?|gives?|never|always)\b/i,
  hi: /(है|हैं|चाहिए|चाहिये|सकता|सकती|सकते)\s*[।?!]$/,
};
const STORY: Record<string, RegExp> = {
  en: /\b(he|she|him|her|his|hers|they|them|their|was|were|had|did|went|came|we|us|our|been)\b/i,
  hi: /(था|थी|थे|गया|गयी|गये|उसने|उन्होंने|इन्होंने|आपने|मैंने|उनके|उनकी|उसके|उसकी|शायद)(?=[\s,।?!])|['‘]/,
};
/** Letters between two cards; the first one comes after the chapter has begun. */
export const LEARN_QUOTES_APART = 6500;

export interface LearnQuoteCard {
  /** The card stands after the paragraph with this number. */
  after: number;
  text: string;
}
/** Lines of a chapter that stand well alone, at most one in every long stretch of text. */
export function learnQuotes(blocks: readonly Block[], lang: string, taken: ReadonlySet<number> = new Set()): LearnQuoteCard[] {
  const weight = WEIGHT[lang];
  if (!weight) return [];
  const out: LearnQuoteCard[] = [];
  let since = LEARN_QUOTES_APART - 2600;
  let best: { text: string; score: number } | null = null;
  blocks.forEach((b, i) => {
    const t = words(b);
    since += t.length;
    if (b.t !== 'p') return;
    for (const line of t.split(ends(lang))) {
      const s = line.trim();
      if (s.length < 45 || s.length > 170 || LEANS[lang]!.test(s) || STORY[lang]!.test(s) || !GENERAL[lang]!.test(s)) continue;
      // Somebody speaking, a heading in the text, a list or a sum.
      if (/["“”«»‘(){}[\]_*=—:;]|\d|\b(I|my|me|said|says|cried|replied|asked)\b/.test(s) || !/[.!?।]$/.test(s) || s.split(/\s+/).length < 8) continue;
      if (/\b(Mr|Mrs|Dr|St)\.$/.test(s)) continue;
      const score = new Set((s.match(weight) ?? []).map((w) => w.toLowerCase())).size;
      if (score >= 2 && score > (best?.score ?? 1)) best = { text: s, score };
    }
    const near = [i - 1, i, i + 1, i + 2].some((n) => taken.has(n));
    if (since < LEARN_QUOTES_APART || !best || near || i >= blocks.length - 2 || blocks[i + 1]?.t !== 'p') return;
    out.push({ after: i, text: best.text });
    best = null;
    since = 0;
  });
  return out;
} // prettier-ignore

// ─── who and when ───────────────────────────────────────────────────────────

export interface LearnWhoWhen {
  /** In the order of time, each with the sentence it stands in. */
  years: { year: number; text: string }[];
  /** People and places the chapter speaks of most. */
  names: string[];
}
const MONTH =
  'January|February|March|April|May|June|July|August|September|October|November|December';
const YEAR_EN = new RegExp(`(?:\\b(?:in|of|year|since|until|till|by|from|to|before|after|${MONTH})|\\d(?:st|nd|rd|th)?,|\\()\\s(1[0-9]{3}|20[0-2][0-9])\\b(?!\\s+(?:[a-z]+s|men|people|others)\\b)(?![,.]\\d)`, 'gi'); // prettier-ignore
const YEAR_HI =
  /(?:सन्?|वर्ष|ई\.)\s*([12१२][\d०-९]{3})(?![\d०-९])|(?<![\d०-९])([12१२][\d०-९]{3})\s*(?:ई\.|ईस्वी)/g;
const number = (s: string) => Number(s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)));

const NOT_NAMES = new RegExp(`^(?:I|O|Oh|Ah|God|Lord|Heaven|Sir|Madam|Mr|Mrs|Miss|Dr|The|A|An|And|But|He|She|It|They|We|You|My|His|Her|Your|Their|Our|This|That|There|Then|What|When|Where|Why|How|Who|If|In|On|At|To|For|No|Yes|Not|Now|Well|All|Chapter|Book|Part|Volume|Vol|Fig|English|French|German|Greek|Greeks|Roman|Romans|Latin|Italian|Spanish|Indian|Indians|Christian|American|Americans|Englishman|Frenchman|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Christmas|Easter|Nature|State|King|Queen|Prince|Captain|Doctor|Exit|Enter|Scene|Flemish|Spaniards?|Englishmen|Frenchmen|Irishmen|Dutch|Scotch|Irish|Hindoos?|Baron|Count|Land|Baby|Father|Mother|Aunt|Uncle|${MONTH})$`); // prettier-ignore
const NAME =
  /(?:\b(?:Mr|Mrs|Dr|St)\.\s|\b(?:Miss|Sir|Lady|Lord|King|Queen|Prince|Princess|Captain|Colonel|General|Saint|Aunt|Uncle)\s)?\b\p{Lu}[\p{Ll}]{2,}(?:\s(?:of |de |von |van |the )?\p{Lu}[\p{Ll}’']{2,}){0,2}/gu;

/** The sentence a year stands in, as it is printed; a very long one is cut at a word, and says so. */
function around(t: string, at: number, lang: string): string {
  let from = 0;
  for (const m of t.matchAll(new RegExp(ends(lang).source, 'gu'))) {
    if (m.index >= at) {
      t = t.slice(0, m.index);
      break;
    }
    from = m.index + m[0].length;
  }
  const s = t.slice(from).trim();
  if (s.length <= 170) return s;
  const mid = at - from;
  const a = mid > 110 ? s.indexOf(' ', mid - 90) + 1 : 0;
  const cut = s.slice(a, a + 160).replace(/\s\S*$/, '');
  return `${a ? '… ' : ''}${cut}${a + cut.length < s.length ? ' …' : ''}`;
}
export function learnWhoWhen(blocks: readonly Block[], lang: string): LearnWhoWhen {
  const years = new Map<number, string>();
  const names = new Map<string, number>();
  const small = new Set(blocks.flatMap((b) => words(b).match(/(?<![\p{L}’'])\p{Ll}{3,}/gu) ?? []));
  if (lang !== 'en' && lang !== 'hi') return { years: [], names: [] };
  for (const b of blocks) {
    if (b.t !== 'p') continue;
    const t = words(b);
    for (const m of t.matchAll(lang === 'hi' ? YEAR_HI : YEAR_EN)) {
      const y = number(m[1] ?? m[2]!);
      if (!years.has(y)) years.set(y, around(t, m.index + m[0].length - 1, lang));
    }
    if (lang === 'hi') continue;
    for (const m of t.matchAll(NAME)) {
      // The first word of a sentence has a big letter whatever it is.
      const before = t.slice(Math.max(0, m.index - 3), m.index);
      if (!m.index || /[.!?”"“‘(—:]\s?$/.test(before)) continue;
      const n = m[0].replace(/[’']s$/, '').replace(/[’']$/, '');
      if (!NOT_NAMES.test(n) && !NOT_NAMES.test(n.split(' ')[0]!.replace('.', '')) || /^(?:Mr|Mrs|Dr|St)\.|^(?:Miss|Sir|Lady|Lord|King|Queen|Prince|Princess|Captain|Colonel|General|Saint|Aunt|Uncle)\s/.test(n)) names.set(n, (names.get(n) ?? 0) + 1); // prettier-ignore
    }
  }
  const top = [...names]
    .filter(
      ([name, n]) =>
        n >= 3 &&
        (name.length > 3 || /\s/.test(name)) &&
        !name.split(' ').every((w) => small.has(w.toLowerCase())),
    )
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const list: string[] = [];
  // "Bingley" beside "Mr. Bingley" is the same man.
  for (const [n] of top) if (!list.some((x) => x.includes(n) || n.includes(x))) list.push(n);
  return {
    years: years.size >= 2 ? [...years].sort((a, b) => a[0] - b[0]).slice(0, 8).map(([year, text]) => ({ year, text })) : [], // prettier-ignore
    names: list.length >= 3 ? list.slice(0, 8) : [],
  };
}
