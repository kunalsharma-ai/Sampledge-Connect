import type { KhDoc, KhNode } from './knowledge.js';

/**
 * Voice notes in the Knowledge Hub (docs/knowledge-hub.md → Voice notes): the languages people
 * can speak, and turning what a speech recogniser heard into tidy notes. Shared by the web, the
 * phone and the server; nothing here touches sound.
 */

export interface KhVoiceLanguage {
  /** BCP 47 tag, as speech recognisers take it. */
  tag: string;
  name: string;
  native: string;
  group: 'india' | 'world';
  /** Many recognisers don't know it yet: the app says so before someone starts. */
  varies?: true;
}

const india = (tag: string, name: string, native: string, varies?: true): KhVoiceLanguage => ({
  tag,
  name,
  native,
  group: 'india',
  ...(varies ? { varies } : {}),
});
const world = (tag: string, name: string, native: string, varies?: true): KhVoiceLanguage => ({
  tag,
  name,
  native,
  group: 'world',
  ...(varies ? { varies } : {}),
});

export const KH_VOICE_LANGUAGES: readonly KhVoiceLanguage[] = [
  india('en-IN', 'English (India)', 'English'),
  india('hi-IN', 'Hindi', 'हिन्दी'),
  india('bn-IN', 'Bengali', 'বাংলা'),
  india('te-IN', 'Telugu', 'తెలుగు'),
  india('mr-IN', 'Marathi', 'मराठी'),
  india('ta-IN', 'Tamil', 'தமிழ்'),
  india('gu-IN', 'Gujarati', 'ગુજરાતી'),
  india('kn-IN', 'Kannada', 'ಕನ್ನಡ'),
  india('ml-IN', 'Malayalam', 'മലയാളം'),
  india('pa-IN', 'Punjabi', 'ਪੰਜਾਬੀ'),
  india('ur-IN', 'Urdu', 'اردو'),
  india('as-IN', 'Assamese', 'অসমীয়া', true),
  india('or-IN', 'Odia', 'ଓଡ଼ିଆ', true),
  world('en-US', 'English (United States)', 'English'),
  world('en-GB', 'English (United Kingdom)', 'English'),
  world('en-AU', 'English (Australia)', 'English'),
  world('af-ZA', 'Afrikaans', 'Afrikaans'),
  world('am-ET', 'Amharic', 'አማርኛ'),
  world('ar-SA', 'Arabic (Saudi Arabia)', 'العربية'),
  world('ar-AE', 'Arabic (UAE)', 'العربية'),
  world('ar-EG', 'Arabic (Egypt)', 'العربية'),
  world('hy-AM', 'Armenian', 'Հայերեն'),
  world('az-AZ', 'Azerbaijani', 'Azərbaycanca'),
  world('eu-ES', 'Basque', 'Euskara'),
  world('bn-BD', 'Bengali (Bangladesh)', 'বাংলা'),
  world('bg-BG', 'Bulgarian', 'Български'),
  world('my-MM', 'Burmese', 'မြန်မာ', true),
  world('yue-Hant-HK', 'Cantonese', '廣東話'),
  world('ca-ES', 'Catalan', 'Català'),
  world('zh-CN', 'Chinese (Simplified)', '简体中文'),
  world('zh-TW', 'Chinese (Traditional)', '繁體中文'),
  world('hr-HR', 'Croatian', 'Hrvatski'),
  world('cs-CZ', 'Czech', 'Čeština'),
  world('da-DK', 'Danish', 'Dansk'),
  world('nl-NL', 'Dutch', 'Nederlands'),
  world('et-EE', 'Estonian', 'Eesti'),
  world('fil-PH', 'Filipino', 'Filipino'),
  world('fi-FI', 'Finnish', 'Suomi'),
  world('fr-FR', 'French', 'Français'),
  world('fr-CA', 'French (Canada)', 'Français'),
  world('gl-ES', 'Galician', 'Galego'),
  world('ka-GE', 'Georgian', 'ქართული'),
  world('de-DE', 'German', 'Deutsch'),
  world('el-GR', 'Greek', 'Ελληνικά'),
  world('he-IL', 'Hebrew', 'עברית'),
  world('hu-HU', 'Hungarian', 'Magyar'),
  world('is-IS', 'Icelandic', 'Íslenska'),
  world('id-ID', 'Indonesian', 'Bahasa Indonesia'),
  world('it-IT', 'Italian', 'Italiano'),
  world('ja-JP', 'Japanese', '日本語'),
  world('kk-KZ', 'Kazakh', 'Қазақша'),
  world('km-KH', 'Khmer', 'ខ្មែរ'),
  world('ko-KR', 'Korean', '한국어'),
  world('lo-LA', 'Lao', 'ລາວ'),
  world('lv-LV', 'Latvian', 'Latviešu'),
  world('lt-LT', 'Lithuanian', 'Lietuvių'),
  world('ms-MY', 'Malay', 'Bahasa Melayu'),
  world('mn-MN', 'Mongolian', 'Монгол'),
  world('ne-NP', 'Nepali', 'नेपाली'),
  world('nb-NO', 'Norwegian', 'Norsk'),
  world('fa-IR', 'Persian', 'فارسی'),
  world('pl-PL', 'Polish', 'Polski'),
  world('pt-BR', 'Portuguese (Brazil)', 'Português'),
  world('pt-PT', 'Portuguese (Portugal)', 'Português'),
  world('ro-RO', 'Romanian', 'Română'),
  world('ru-RU', 'Russian', 'Русский'),
  world('sr-RS', 'Serbian', 'Српски'),
  world('si-LK', 'Sinhala', 'සිංහල'),
  world('sk-SK', 'Slovak', 'Slovenčina'),
  world('sl-SI', 'Slovenian', 'Slovenščina'),
  world('es-ES', 'Spanish (Spain)', 'Español'),
  world('es-MX', 'Spanish (Mexico)', 'Español'),
  world('sw-KE', 'Swahili', 'Kiswahili'),
  world('sv-SE', 'Swedish', 'Svenska'),
  world('th-TH', 'Thai', 'ไทย'),
  world('tr-TR', 'Turkish', 'Türkçe'),
  world('uk-UA', 'Ukrainian', 'Українська'),
  world('ur-PK', 'Urdu (Pakistan)', 'اردو'),
  world('uz-UZ', 'Uzbek', 'Oʻzbekcha'),
  world('vi-VN', 'Vietnamese', 'Tiếng Việt'),
  world('zu-ZA', 'Zulu', 'isiZulu'),
];

/** "Detect automatically": only the organization's own speech server can do that. */
export const KH_VOICE_AUTO = 'auto';

export const khVoiceLanguage = (tag: string): KhVoiceLanguage | undefined =>
  KH_VOICE_LANGUAGES.find((l) => l.tag === tag);
/** `hi-IN` → `hi`, `yue-Hant-HK` → `zh`: what translators and Whisper take. */
export const khVoiceBase = (tag: string): string => {
  const base = tag.toLowerCase().split('-')[0]!;
  return base === 'yue' ? 'zh' : base === 'nb' ? 'no' : base;
};

/** The language to start with: a language the device uses, else Indian English. */
export function khVoiceDefault(wanted: readonly string[]): string {
  for (const w of wanted) {
    const exact = KH_VOICE_LANGUAGES.find((l) => l.tag.toLowerCase() === w.toLowerCase());
    if (exact) return exact.tag;
    const base = khVoiceBase(w);
    const near = KH_VOICE_LANGUAGES.find((l) => khVoiceBase(l.tag) === base);
    if (near) return near.tag;
  }
  return 'en-IN';
}

/** What the workspace's own servers add to voice notes (GET /v1/knowledge/voice). */
export interface KhVoiceStatus {
  /** The organization's own speech-to-text server is set up (Whisper; detects the language). */
  speechServer: boolean;
  /** Its own translation server is set up. */
  translation: boolean;
}
export interface KhVoiceText {
  text: string;
  /** The language heard, when the server said so (ISO 639-1). */
  language: string | null;
}
/** Longest stretch sent to the organization's speech server at once (about 25 s of speech). */
export const KH_VOICE_CLIP_MAX_BYTES = 1024 * 1024;
export const KH_VOICE_TRANSLATE_MAX = 5000;

// ── From speech to notes ──

/** Notes being dictated. `auto` is the full stop we added ourselves, so it can be taken back. */
export interface KhVoiceNotes {
  text: string;
  auto: string;
}
export const emptyVoiceNotes = (text = ''): KhVoiceNotes => ({ text, auto: '' });

/** A pause this long starts a new paragraph. */
export const KH_VOICE_PARAGRAPH_MS = 4000;
const LONG_PARAGRAPH = 700;

type Cmd = 'para' | 'line' | 'bullet' | 'todo' | 'heading' | 'stop' | 'comma' | 'ask' | 'wow';
const COMMANDS: Record<string, [Cmd, string][]> = {
  en: [
    ['para', 'new paragraph|next paragraph'],
    ['line', 'new line|next line'],
    ['bullet', 'bullet point|next point|new bullet'],
    ['todo', 'checklist item|to-do item|to do item'],
    ['stop', 'full stop'],
    ['ask', 'question mark'],
    ['wow', 'exclamation mark|exclamation point'],
    ['comma', 'comma'],
  ],
  hi: [
    ['para', 'नया पैराग्राफ|नया अनुच्छेद|new paragraph'],
    ['line', 'नई लाइन|नई पंक्ति|new line'],
    ['bullet', 'बुलेट पॉइंट|अगला बिंदु|bullet point'],
    ['todo', 'चेकलिस्ट आइटम'],
    ['stop', 'पूर्ण विराम|फुल स्टॉप'],
    ['ask', 'प्रश्न चिह्न|प्रश्नचिह्न|प्रश्न चिन्ह'],
    ['wow', 'विस्मयादिबोधक चिह्न'],
    ['comma', 'अल्पविराम|कॉमा'],
  ],
};
const HEADING: Record<string, RegExp> = { en: /^heading\s+/i, hi: /^(शीर्षक|हेडिंग)\s+/ };

/** Sentence ends of a language: full stop, question mark, comma. */
function marks(base: string): { stop: string; ask: string; comma: string } {
  if (base === 'zh' || base === 'ja') return { stop: '。', ask: '？', comma: '，' };
  if (['hi', 'bn', 'pa', 'or', 'as', 'ne'].includes(base))
    return { stop: '।', ask: '?', comma: ',' };
  if (base === 'ur') return { stop: '۔', ask: '؟', comma: '،' };
  if (base === 'ar' || base === 'fa') return { stop: '.', ask: '؟', comma: '،' };
  if (base === 'am') return { stop: '።', ask: '?', comma: '፣' };
  if (base === 'my') return { stop: '။', ask: '?', comma: '၊' };
  if (base === 'km') return { stop: '។', ask: '?', comma: ',' };
  // Thai and Lao end a sentence with a space.
  if (base === 'th' || base === 'lo') return { stop: '', ask: '?', comma: ',' };
  return { stop: '.', ask: '?', comma: ',' };
}
const spaced = (base: string) => base !== 'zh' && base !== 'ja';

/** Words a sentence can't end on: what follows a short pause belongs to it. */
const DANGLING: Record<string, Set<string>> = {
  en: new Set(
    'a an the and or but of to in on at for with from by as if because that which who my our your his her their this is are was were be been will would can could should than about into very'.split(
      ' ',
    ),
  ),
  hi: new Set('और या लेकिन कि का की के को में से पर तो जो अगर क्योंकि मगर ने'.split(' ')),
};
const ENDS = /[.!?…。！？।॥؟۔።။។:;]["'”’)\]]*$/;
const COMMA_END = /[,，،፣၊]$/;

const isQuestion = (s: string, base: string): boolean =>
  base === 'en'
    ? /^(what|where|when|why|who|whose|which|how)('s| is| are| was| were| do| does| did| can| could| will| would| should| has| have| many| much| long| often)\b/i.test(
        s,
      ) ||
      /^(is|are|was|were|do|does|did|can|could|will|would|should|shall|has|have) (i|you|we|they|he|she|it|there|this|that|anyone|someone)\b/i.test(
        s,
      )
    : base === 'hi'
      ? /^क्या\s/.test(s) || /\sक्या( है| हैं)?$/.test(s)
      : false;

const capital = (s: string) => {
  const m = /^(["'“‘(¿¡]*)([\s\S])/.exec(s);
  return m ? m[1]! + m[2]!.toLocaleUpperCase() + s.slice(m[0].length) : s;
};
const lastLine = (s: string) => s.slice(s.lastIndexOf('\n') + 1);
const lineStart = (s: string) => /^(- |# |\[ \] )?$/.test(lastLine(s));

/** Splits what was heard into words and spoken commands ("new paragraph", "full stop"). */
function pieces(text: string, base: string): (string | Cmd)[] {
  let left = text;
  const out: (string | Cmd)[] = [];
  const list = COMMANDS[base];
  if (!list) return [text];
  const head = HEADING[base]!;
  if (head.test(left)) {
    out.push('heading');
    left = left.replace(head, '');
  }
  const all = new RegExp(
    `(^|\\s)(${list.map(([, w]) => w).join('|')})(?=$|[\\s,.!?।])[,.।]?`,
    'gi',
  );
  let at = 0;
  for (const m of left.matchAll(all)) {
    const before = left.slice(at, m.index).trim();
    if (before) out.push(before);
    const said = m[2]!.toLowerCase();
    out.push(list.find(([, w]) => w.toLowerCase().split('|').includes(said))![0]);
    at = m.index + m[0].length;
  }
  const rest = left.slice(at).trim();
  if (rest) out.push(rest);
  return out;
}
const CMDS = new Set<string>([
  'para',
  'line',
  'bullet',
  'todo',
  'heading',
  'stop',
  'comma',
  'ask',
  'wow',
]);

/**
 * Adds one stretch of speech to the notes: sentences get a capital and an end, a long pause starts
 * a paragraph, spoken commands become punctuation, lists and headings, and a sentence that was
 * only interrupted by a breath goes on. Text someone typed or corrected is never changed.
 */
export function addVoice(
  notes: KhVoiceNotes,
  heard: string,
  opts: {
    lang: string;
    /** Silence before it. */
    gapMs?: number;
    /** It was cut in the middle of speech, so it goes on from what was there. */
    joined?: boolean;
  },
): KhVoiceNotes {
  const base = khVoiceBase(opts.lang);
  const m = marks(base);
  const gap = opts.gapMs ?? 1000;
  let said = heard.replace(/\s+/g, ' ').trim();
  if (!said) return notes;
  if (base === 'en') said = said.replace(/\bi(?=$|\s|['’](m|ve|ll|d)\b)/g, 'I');

  let out = notes.text.replace(/[ \t]+$/, '');
  // Only a full stop we put there ourselves may be taken back.
  let auto = notes.auto && out.endsWith(notes.auto) ? notes.auto : '';
  const bare = auto ? out.slice(0, -auto.length) : out;
  const lastWord = bare.split(/\s/).pop()?.toLowerCase() ?? '';
  const open =
    !!bare &&
    !lineStart(out) &&
    (!!auto || !ENDS.test(out)) &&
    gap < KH_VOICE_PARAGRAPH_MS &&
    (!!opts.joined || !!DANGLING[base]?.has(lastWord));

  const list = pieces(said, base);
  const starts = typeof list[0] === 'string' && !CMDS.has(list[0]);
  if (open) {
    out = bare;
    auto = '';
  } else if (starts && out && !lineStart(out)) {
    const line = lastLine(out);
    if (line.startsWith('# ')) out += '\n\n';
    else if (line.startsWith('- ')) out += gap >= KH_VOICE_PARAGRAPH_MS ? '\n\n' : '\n- ';
    else if (line.startsWith('[ ] ')) out += gap >= KH_VOICE_PARAGRAPH_MS ? '\n\n' : '\n[ ] ';
    else if (gap >= KH_VOICE_PARAGRAPH_MS || (line.length > LONG_PARAGRAPH && ENDS.test(out)))
      out += '\n\n';
  }

  const mark = (c: string) => {
    if (auto && out.endsWith(auto)) out = out.slice(0, -auto.length);
    auto = '';
    out = out.replace(/[ \t]+$/, '');
    if (!out || lineStart(out)) return;
    out = (COMMA_END.test(out) || ENDS.test(out) ? out.slice(0, -1) : out) + c;
  };
  const fresh = (prefix: string, blank = false) => {
    auto = '';
    // An empty bullet left behind by another command goes away.
    if (lineStart(out)) out = out.slice(0, out.length - lastLine(out).length);
    out = out.replace(/\s+$/, '');
    if (out) out += blank ? '\n\n' : '\n';
    out += prefix;
  };

  for (const p of list) {
    if (!CMDS.has(p)) {
      const words = p;
      if (lineStart(out)) out += capital(words);
      else if (ENDS.test(out) || !m.stop) out += (spaced(base) ? ' ' : '') + capital(words);
      else out += (spaced(base) ? ' ' : '') + words;
      auto = '';
      continue;
    }
    if (p === 'para') fresh('', true);
    else if (p === 'line') fresh('');
    else if (p === 'bullet') fresh('- ');
    else if (p === 'todo') fresh('[ ] ');
    else if (p === 'heading') fresh('# ', true);
    else if (p === 'comma') mark(m.comma);
    else if (p === 'ask') mark(m.ask);
    else if (p === 'wow') mark('!');
    else mark(m.stop);
  }

  // End the sentence, unless it has an end or sits in a list or heading.
  const line = lastLine(out);
  if (line && !/^(- |# |\[ \] )/.test(line) && !ENDS.test(out) && !COMMA_END.test(out)) {
    const from = Math.max(...['. ', '? ', '! ', '। ', '。'].map((e) => line.lastIndexOf(e)));
    const sentence = line.slice(from < 0 ? 0 : from + 1).trim();
    auto = isQuestion(sentence, base) ? m.ask : m.stop;
    out += auto;
  } else auto = '';
  return { text: out, auto };
}

/** Someone changed the text by hand: from here on it is theirs. */
export const editVoice = (notes: KhVoiceNotes, text: string): KhVoiceNotes =>
  text === notes.text ? notes : { text, auto: '' };

const TITLE_MAX = 70;
/** A title from what was said: the first heading, else the first sentence. */
export function khVoiceTitle(text: string): string {
  const lines = text.split('\n').map((l) => l.trim());
  const head = lines.find((l) => l.startsWith('# '))?.slice(2);
  const first =
    head ||
    lines
      .find(Boolean)
      ?.replace(/^(- |\[[ x]\] |\d+[.)] )/, '')
      .split(/(?<=[.!?।؟۔])\s|[。！？]/)[0] ||
    '';
  const t = first.replace(/[.。।۔]$/, '').trim();
  if (t.length <= TITLE_MAX) return t;
  const cut = t.slice(0, TITLE_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > 30 ? cut.slice(0, space) : cut).trim()}…`;
}

/** The reviewed text as note content: paragraphs, headings (#), bullets (-), checklists ([ ]). */
export function khVoiceDoc(text: string): KhDoc {
  const content: KhNode[] = [];
  const para = (t: string): KhNode =>
    t ? { type: 'paragraph', content: [{ type: 'text', text: t }] } : { type: 'paragraph' };
  const into = (list: string, item: KhNode, broken: boolean) => {
    const last = content[content.length - 1];
    if (last?.type === list && !broken) last.content!.push(item);
    else
      content.push({
        type: list,
        ...(list === 'orderedList' ? { attrs: { start: 1 } } : {}),
        content: [item],
      });
  };
  let broken = true;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      broken = true;
      continue;
    }
    const head = /^(#{1,3})\s+(.+)$/.exec(line);
    const todo = /^(?:[-*]\s+)?\[([ xX]?)\]\s*(.+)$/.exec(line);
    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    const number = /^\d{1,3}[.)]\s+(.+)$/.exec(line);
    if (head)
      content.push({
        type: 'heading',
        attrs: { level: head[1]!.length + 1 },
        content: [{ type: 'text', text: head[2]! }],
      });
    else if (todo)
      into(
        'taskList',
        {
          type: 'taskItem',
          attrs: { checked: todo[1]!.toLowerCase() === 'x' },
          content: [para(todo[2]!)],
        },
        broken,
      );
    else if (bullet) into('bulletList', { type: 'listItem', content: [para(bullet[1]!)] }, broken);
    else if (number) into('orderedList', { type: 'listItem', content: [para(number[1]!)] }, broken);
    else if (!/^([-*•]|#{1,3}|\d{1,3}[.)])$/.test(line)) content.push(para(line));
    broken = false;
  }
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}
