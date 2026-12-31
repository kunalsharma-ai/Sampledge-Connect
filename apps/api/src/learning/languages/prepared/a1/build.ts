import {
  luTidy,
  type LuEntryInput,
  type LuKind,
  type LuTexts,
  type LuTone,
} from '@sampledge/contracts';
import { GRAMMAR } from './grammar.js';
import { LAB } from './lab.js';
import { SCENES } from './scenes.js';
import { SOUNDS } from './sounds.js';
import { UNIT1 } from './unit1.js';
import { UNIT2 } from './unit2.js';
import { UNIT3 } from './unit3.js';
import { UNIT4 } from './unit4.js';
import { UNIT5 } from './unit5.js';
import { UNIT6 } from './unit6.js';

/**
 * A1 in English, Hindi, French and Spanish, written as rows: one row is one meaning in all four
 * languages, so each can be learned from each. `|` parts the languages, ` ~ ` other right answers,
 * `:m` the gender where the article doesn't tell it. The letters:
 *   u unit · l lesson: key, art, title ×4, aim ×4 · g, t, r its grammar, conversation, reading ·
 *   w word · s sentence · x test over the unit
 * Everything here is a draft until a person who knows the language approved it in MADP.
 */
export const A1_LANGS = ['en', 'hi', 'fr', 'es'] as const;
type Lang = (typeof A1_LANGS)[number];
const SOURCE = 'Written for SampConnect, December 2026, with the help of AI; sound help made with eSpeak NG. Not checked by a speaker yet.'; // prettier-ignore
const LICENCE = 'Sampledge, all rights reserved';

const cut = (s: string) => s.split('|').map((x) => x.trim());
const four = (c: string[]): LuTexts => {
  if (c.length !== 4 || c.some((x) => !x))
    throw new Error(`Needs four languages: ${c.join(' | ')}`);
  return Object.fromEntries(A1_LANGS.map((l, i) => [l, c[i]!]));
};
const split = (s: string) => s.split(' ~~ ').map((x) => x.trim());
/** `en ~~ hi ~~ fr ~~ es`, as many as there are. */
const few = (s: string): LuTexts => Object.fromEntries(split(s).map((x, i) => [A1_LANGS[i]!, x]));

interface Row {
  key: string;
  type: string;
  topic: string;
  tone: LuTone;
  cells: string[];
}
interface Shared {
  words: Row[];
  sentences: Row[];
  lessons: {
    key: string; art: string; title: LuTexts; aim: LuTexts; words: string[]; sentences: string[];
    grammar: string | null; talk: string | null; reading: string | null; test: boolean;
  }[]; // prettier-ignore
  units: { title: LuTexts; lessons: string[] }[];
}

function read(text: string): Shared {
  const out: Shared = { words: [], sentences: [], lessons: [], units: [] };
  for (const line of text.split('\n').filter((l) => l.trim())) {
    const mark = line[0];
    const [head = '', ...rest] = cut(line.slice(2));
    const lesson = out.lessons.at(-1);
    if (mark === 'u') out.units.push({ title: four(rest), lessons: [] });
    else if (mark === 'l' || mark === 'x') {
      const test = mark === 'x';
      out.units.at(-1)!.lessons.push(head);
      const aim = four(test ? ['Show what you remember', 'दिखाइए कि आपको क्या याद है', 'Montrez ce que vous avez retenu', 'Muestra lo que recuerdas'] : rest.slice(6)); // prettier-ignore
      out.lessons.push({ key: head, art: test ? 'gradcap' : rest[0]!, title: four(test ? rest : rest.slice(2, 6)), aim, words: [], sentences: [], grammar: null, talk: null, reading: null, test }); // prettier-ignore
    } else if (mark === 'g') lesson!.grammar = head === '-' ? null : head;
    else if (mark === 't') lesson!.talk = head;
    else if (mark === 'r') lesson!.reading = head;
    else if (mark === 'w') {
      const [key, type, topic] = head.split(' ');
      out.words.push({ key: key!, type: type!.replace('-', ' '), topic: topic!, tone: 'any', cells: rest }); // prettier-ignore
      lesson!.words.push(key!);
    } else if (mark === 's') {
      const [key, tone, topic] = head.split(' ');
      out.sentences.push({ key: key!, type: '', topic: topic!, tone: tone as LuTone, cells: rest });
      lesson!.sentences.push(key!);
    } else throw new Error(`Unknown row: ${line}`);
  }
  return out;
}

const ARTICLE = /^(?:le |la |les |l’|un |une |el |los |las )/;
/** What somebody may type besides: without the article, or an English verb without “to”. */
const bare = (text: string, lang: Lang) =>
  lang === 'en' ? text.replace(/^to /, '') : lang === 'hi' ? text : text.replace(ARTICLE, '');
const GENDER: Record<string, 'm' | 'f'> = { le: 'm', la: 'f', el: 'm', un: 'm', une: 'f' };

function cell(row: Row, lang: Lang) {
  four(row.cells);
  const [first = '', ...more] = row.cells[A1_LANGS.indexOf(lang)]!.split(' ~ ').map((x) =>
    x.trim(),
  );
  const g = /:(m|f|mf)$/.exec(first);
  const text = g ? first.slice(0, g.index) : first;
  const gender = (g?.[1] as 'm' | 'f' | 'mf' | undefined) ?? (row.type === 'noun' ? GENDER[text.split(' ')[0]!] : undefined); // prettier-ignore
  const also = row.type
    ? [...new Set([...more, ...[text, ...more].map((x) => bare(x, lang))])].filter(
        (x) => x !== text,
      )
    : more;
  return { text, also: also.slice(0, 6), ...(gender ? { gender } : {}) };
}

const sound = (lang: Lang, text: string) => {
  const s = SOUNDS[lang]?.[text];
  const help: LuTexts = {};
  if (s?.[1] && lang !== 'hi') help['hi'] = s[1];
  if (s?.[2] && lang !== 'en') help['en'] = s[2];
  return { ipa: s?.[0] ? `/${s[0]}/` : '', help };
};
const padded = (s: string) => ` ${luTidy(s).replace(/[.,!?¿¡;:।"“”«»]/g, ' ').replace(/\s+/g, ' ').trim()} `; // prettier-ignore

const ALL = [UNIT1, UNIT2, UNIT3, UNIT4, UNIT5, UNIT6].join('\n');

export function a1(lang: Lang): LuEntryInput[] {
  const { words, sentences, lessons, units } = read(ALL);
  const out: LuEntryInput[] = [];
  const add = (kind: LuKind, key: string, data: Record<string, unknown>) =>
    out.push({ lang, kind, key, level: 'a1', data, source: SOURCE, licence: LICENCE });
  const at = A1_LANGS.indexOf(lang);
  /** Everybody's text but its own, which is no translation. */
  const mean = (cells: string[], keep = false) => {
    const all = four(
      cells.map((c) =>
        c
          .split(' ~ ')[0]!
          .trim()
          .replace(/:(m|f|mf)$/, ''),
      ),
    );
    if (!keep && lang !== 'en') delete all[lang];
    return all;
  };
  /** How many of the four languages have the word in the sentence. One alone may be chance: « elle porte ». */
  const said = sentences.map((r) => ({ r, in: A1_LANGS.map((l) => padded(cell(r, l).text)) }));
  const example = (r: Row) => {
    const forms = A1_LANGS.map((l) => {
      const c = cell(r, l);
      return [c.text, ...c.also].map(padded).filter((x) => x.length > 3);
    });
    const hits = (x: (typeof said)[number]) =>
      x.in.map((t, i) => forms[i]!.some((f) => t.includes(f)));
    let best: { r: Row; n: number } | null = null;
    for (const x of said) {
      const h = hits(x);
      const n = h.filter(Boolean).length;
      if (h[at] && n > 1 && n > (best?.n ?? 0)) best = { r: x.r, n };
    }
    return best?.r;
  };

  for (const r of words) {
    const c = cell(r, lang);
    const s = sound(lang, c.text);
    const ex = example(r);
    add('word', r.key, {
      ...c, mean: mean(r.cells), type: r.type, topic: r.topic, ipa: s.ipa, sound: s.help,
      ...(ex ? { example: { text: cell(ex, lang).text, mean: mean(ex.cells) } } : {}),
    }); // prettier-ignore
  }
  for (const r of sentences) {
    const c = cell(r, lang);
    add('sentence', r.key, { text: c.text, also: c.also, mean: mean(r.cells), sound: sound(lang, c.text).help, topic: r.topic, tone: r.tone }); // prettier-ignore
  }

  // Grammar: `en ~~ hi`; an English example is its own meaning, a Hindi one has only English.
  let g: { key: string; title: LuTexts; text: LuTexts; watch: LuTexts; parts: { title: LuTexts; examples: unknown[] }[]; quiz: unknown[] } | null = null; // prettier-ignore
  const end = () => g && add('grammar', g.key, { title: g.title, text: g.text, watch: g.watch, parts: g.parts, quiz: g.quiz }); // prettier-ignore
  for (const line of GRAMMAR[lang]!.split('\n').filter((l) => l.trim())) {
    const c = cut(line.slice(2));
    if (line[0] === 'g') {
      end();
      g = {
        key: c[0]!,
        title: few(c[1]!),
        text: few(c[2]!),
        watch: few(c[3]!),
        parts: [],
        quiz: [],
      };
    } else if (line[0] === 'p') g!.parts.push({ title: few(c[0]!), examples: [] });
    else if (line[0] === 'x')
      g!.parts
        .at(-1)!
        .examples.push({ text: c[0], mean: { en: c[1], ...(c[2] ? { hi: c[2] } : {}) } });
    else {
      // The right answer is written first; where it stands follows from the question.
      const right = (g!.quiz.length + c[0]!.length) % (c.length - 1);
      const opts = c.slice(2);
      opts.splice(right, 0, c[1]!);
      g!.quiz.push({ q: few(c[0]!), opts, right });
    }
  }
  end();

  type Line = { who?: number | string; text: string; mean: LuTexts; not?: string };
  let talk: { key: string; data: Record<string, unknown> & { lines: Line[] } } | null = null;
  let reading: { key: string; data: { title: LuTexts; topic: string; lines: Line[]; quiz: { q: LuTexts; opts: LuTexts[]; right: number }[] } } | null = null; // prettier-ignore
  const shut = () => {
    if (talk) add('talk', talk.key, talk.data);
    if (reading) add('reading', reading.key, reading.data);
    talk = reading = null;
  };
  for (const line of SCENES.split('\n').filter((l) => l.trim())) {
    const c = cut(line.slice(1)).filter((x, i) => i || x);
    if (/^[tr] /.test(line)) {
      shut();
      const [key, topic, art] = c[0]!.split(' ');
      const title = four(c.slice(1, 5));
      if (line[0] === 'r') reading = { key: key!, data: { title, topic: topic!, lines: [], quiz: [] } }; // prettier-ignore
      else talk = { key: key!, data: { title, topic, art, scene: four(c.slice(5, 9)), roles: [c[9 + at], c[13 + at]], lines: [] } }; // prettier-ignore
    } else if (talk) {
      if (line[0] === '!') talk.data.lines.at(-1)!.not = c[at]!;
      else talk.data.lines.push({ who: Number(line[0]) - 1, text: c[at]!, mean: mean(c) });
    } else if (reading) {
      const quiz = reading.data.quiz.at(-1);
      if (line[0] === '?') reading.data.quiz.push({ q: four(c), opts: [], right: 0 });
      else if (quiz) {
        if (line[0] === '+') quiz.right = quiz.opts.length;
        quiz.opts.push(four(c));
      } else {
        const who = /^([^\s:]+): (.+)$/.exec(c[at]!);
        const plain = c.map((x) => x.replace(/^[^\s:]+: /, ''));
        reading.data.lines.push({ ...(who ? { who: who[1]! } : {}), text: plain[at]!, mean: mean(plain) }); // prettier-ignore
      }
    }
  }
  shut();

  let lab: { key: string; data: { mean: LuTexts; ways: unknown[] } } | null = null;
  const put = () => lab && add('lab', lab.key, lab.data);
  for (const line of LAB.split('\n').filter((l) => l.trim())) {
    if (line.startsWith('m ')) {
      put();
      const [key, m] = cut(line.slice(2));
      lab = { key: key!, data: { mean: few(m!), ways: [] } };
    } else if (line.startsWith(`${lang}.`)) {
      const [, tone, text, note] = /^\w+\.(\w+) (.+?) \| (.+)$/.exec(line)!;
      lab!.data.ways.push({ text, tone, note: few(note!) });
    }
  }
  put();

  for (const { key, ...l } of lessons) add('lesson', key, l);
  add('course', 'a1', {
    title: four(['A1: the first steps', 'A1: पहले क़दम', 'A1 : les premiers pas', 'A1: los primeros pasos']),
    aim: four([
      'Greet people, talk about yourself, eat, shop, travel and make plans.',
      'अभिवादन करना, अपने बारे में बताना, खाना, ख़रीदारी, यात्रा और योजनाएँ।',
      'Saluer, parler de soi, manger, acheter, voyager et faire des projets.',
      'Saludar, hablar de ti, comer, comprar, viajar y hacer planes.',
    ]),
    units,
  }); // prettier-ignore
  return out;
}
