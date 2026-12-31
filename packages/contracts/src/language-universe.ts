import { z } from 'zod';
import { LEARN_ART, type LearnArt } from './learning-covers.js';

/**
 * Language Universe (docs/language-universe.md): courses to learn a language with, the third part
 * of My Library. Everything that is taught is an **entry** in the database, never code: a word, a
 * sentence, a grammar topic, a conversation, a reading, a translation, a lesson, a course. Adding a
 * language or a level is adding entries. MADP writes and checks them, members learn from them.
 */

// ─── languages ──────────────────────────────────────────────────────────────

export const LU_REGIONS = {
  india: 'India',
  europe: 'Europe',
  'middle-east': 'Middle East',
  asia: 'East and Southeast Asia',
  africa: 'Africa',
  more: 'More languages',
} as const;
export type LuRegion = keyof typeof LU_REGIONS;
export const LU_CODE = /^[a-z]{2,3}(-[A-Z][A-Za-z]{1,3})?$/;
const Code = z.string().regex(LU_CODE, 'Use a language code such as fr or pt-BR');

export const LuLanguageInputSchema = z
  .object({
    code: Code,
    /** In English. */
    name: z.string().trim().min(2).max(60),
    /** As its own speakers write it. */
    native: z.string().trim().min(1).max(60),
    /** A greeting, shown beside the name. */
    hello: z.string().trim().min(1).max(60),
    rtl: z.boolean().default(false),
    region: z.enum(Object.keys(LU_REGIONS) as [LuRegion, ...LuRegion[]]).default('more'),
    /** Which voice and speech recognition the device is asked for. */
    voice: z.string().trim().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, 'Use a code such as fr-FR'),
    /** The letters it is written in; a check warns about any other script. */
    script: z.string().trim().max(60).regex(/^[A-Za-z]+(,[A-Za-z]+)*$/, 'Use script names such as Latin or Devanagari').default('Latin'),
    /** Letters that are hard to find on a keyboard, offered under a writing task. */
    keys: z.string().trim().max(120).default(''),
    art: z.enum(LEARN_ART).default('flagglobe'),
    color: z.string().regex(/^#[0-9a-f]{6}$/).default('#1746b8'),
    /** Hidden = members don't see it, not even to vote for. */
    hidden: z.boolean().default(false),
    order: z.number().int().min(0).max(999).default(500),
  })
  .strict(); // prettier-ignore
export type LuLanguageInput = z.input<typeof LuLanguageInputSchema>;
export type LuLanguage = z.output<typeof LuLanguageInputSchema>;

const L = (
  code: string, name: string, native: string, hello: string, region: LuRegion, voice: string, order: number,
  more: Partial<LuLanguage> = {},
): LuLanguage => LuLanguageInputSchema.parse({ code, name, native, hello, region, voice, order, ...more }); // prettier-ignore

/** Known from the start. Without a published course a language can only be asked for. */
export const LU_LANGUAGES: readonly LuLanguage[] = [
  L('fr', 'French', 'Français', 'Bonjour', 'europe', 'fr-FR', 10, { keys: 'àâçéèêëîïôùûüœ', art: 'eiffel', color: '#1f45b0' }),
  L('hi', 'Hindi', 'हिन्दी', 'नमस्ते', 'india', 'hi-IN', 20, { script: 'Devanagari', keys: 'ँंःािीुूृेैोौ्', art: 'tajdome', color: '#a83c0c' }),
  L('en', 'English', 'English', 'Hello', 'europe', 'en-GB', 30, { art: 'bigben', color: '#8c1735' }),
  L('es', 'Spanish', 'Español', 'Hola', 'europe', 'es-ES', 40, { keys: 'áéíñóúü¿¡', art: 'sunrise', color: '#8f4a00' }),
  L('de', 'German', 'Deutsch', 'Hallo', 'europe', 'de-DE', 50, { keys: 'äöüß' }),
  L('it', 'Italian', 'Italiano', 'Ciao', 'europe', 'it-IT', 60, { keys: 'àèéìòù', art: 'column' }),
  L('pt-BR', 'Portuguese (Brazil)', 'Português', 'Olá', 'europe', 'pt-BR', 70, { keys: 'áâãàçéêíóôõú' }),
  L('ar', 'Arabic', 'العربية', 'مرحبا', 'middle-east', 'ar-SA', 80, { script: 'Arabic', rtl: true, art: 'pyramid' }),
  L('ru', 'Russian', 'Русский', 'Привет', 'europe', 'ru-RU', 90, { script: 'Cyrillic' }),
  L('ja', 'Japanese', '日本語', 'こんにちは', 'asia', 'ja-JP', 100, { script: 'Hiragana,Katakana,Han', art: 'pagoda' }),
  L('ko', 'Korean', '한국어', '안녕하세요', 'asia', 'ko-KR', 110, { script: 'Hangul' }),
  L('zh', 'Mandarin Chinese', '中文', '你好', 'asia', 'zh-CN', 120, { script: 'Han', art: 'lantern' }),
  L('bn', 'Bengali', 'বাংলা', 'নমস্কার', 'india', 'bn-IN', 130, { script: 'Bengali' }),
  L('ta', 'Tamil', 'தமிழ்', 'வணக்கம்', 'india', 'ta-IN', 140, { script: 'Tamil' }),
  L('te', 'Telugu', 'తెలుగు', 'నమస్కారం', 'india', 'te-IN', 150, { script: 'Telugu' }),
  L('mr', 'Marathi', 'मराठी', 'नमस्कार', 'india', 'mr-IN', 160, { script: 'Devanagari' }),
  L('gu', 'Gujarati', 'ગુજરાતી', 'નમસ્તે', 'india', 'gu-IN', 170, { script: 'Gujarati' }),
  L('pa', 'Punjabi', 'ਪੰਜਾਬੀ', 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', 'india', 'pa-IN', 180, { script: 'Gurmukhi' }),
  L('kn', 'Kannada', 'ಕನ್ನಡ', 'ನಮಸ್ಕಾರ', 'india', 'kn-IN', 190, { script: 'Kannada' }),
  L('ml', 'Malayalam', 'മലയാളം', 'നമസ്കാരം', 'india', 'ml-IN', 200, { script: 'Malayalam' }),
  L('or', 'Odia', 'ଓଡ଼ିଆ', 'ନମସ୍କାର', 'india', 'or-IN', 210, { script: 'Oriya' }),
  L('as', 'Assamese', 'অসমীয়া', 'নমস্কাৰ', 'india', 'as-IN', 220, { script: 'Bengali' }),
  L('ur', 'Urdu', 'اردو', 'السلام علیکم', 'india', 'ur-PK', 230, { script: 'Arabic', rtl: true }),
  L('sa', 'Sanskrit', 'संस्कृतम्', 'नमस्ते', 'india', 'sa-IN', 240, { script: 'Devanagari' }),
  L('nl', 'Dutch', 'Nederlands', 'Hallo', 'europe', 'nl-NL', 250, { art: 'windmill' }),
  L('el', 'Greek', 'Ελληνικά', 'Γεια σας', 'europe', 'el-GR', 260, { script: 'Greek' }),
  L('pl', 'Polish', 'Polski', 'Cześć', 'europe', 'pl-PL', 270),
  L('uk', 'Ukrainian', 'Українська', 'Привіт', 'europe', 'uk-UA', 280, { script: 'Cyrillic' }),
  L('sv', 'Swedish', 'Svenska', 'Hej', 'europe', 'sv-SE', 290),
  L('tr', 'Turkish', 'Türkçe', 'Merhaba', 'middle-east', 'tr-TR', 300),
  L('fa', 'Persian', 'فارسی', 'سلام', 'middle-east', 'fa-IR', 310, { script: 'Arabic', rtl: true }),
  L('he', 'Hebrew', 'עברית', 'שלום', 'middle-east', 'he-IL', 320, { script: 'Hebrew', rtl: true }),
  L('th', 'Thai', 'ไทย', 'สวัสดี', 'asia', 'th-TH', 330, { script: 'Thai' }),
  L('vi', 'Vietnamese', 'Tiếng Việt', 'Xin chào', 'asia', 'vi-VN', 340),
  L('id', 'Indonesian', 'Bahasa Indonesia', 'Halo', 'asia', 'id-ID', 350),
  L('ms', 'Malay', 'Bahasa Melayu', 'Helo', 'asia', 'ms-MY', 360),
  L('fil', 'Filipino', 'Filipino', 'Kumusta', 'asia', 'fil-PH', 370),
  L('sw', 'Swahili', 'Kiswahili', 'Habari', 'africa', 'sw-KE', 380),
  L('yo', 'Yoruba', 'Yorùbá', 'Báwo', 'africa', 'yo-NG', 390),
  L('ha', 'Hausa', 'Hausa', 'Sannu', 'africa', 'ha-NG', 400),
  L('zu', 'Zulu', 'isiZulu', 'Sawubona', 'africa', 'zu-ZA', 410),
  L('am', 'Amharic', 'አማርኛ', 'ሰላም', 'africa', 'am-ET', 420, { script: 'Ethiopic' }),
]; // prettier-ignore

export const LU_LEVELS = {
  a1: { label: 'A1', name: 'Beginner', text: 'Greet people, say who you are, ask simple things' },
  a2: { label: 'A2', name: 'Elementary', text: 'Shopping, travel, family and your day' },
  b1: { label: 'B1', name: 'Intermediate', text: 'Tell a story, give a reason, manage on a trip' },
  b2: { label: 'B2', name: 'Upper intermediate', text: 'Discuss, argue and follow the news' },
  c1: { label: 'C1', name: 'Advanced', text: 'Work and study in the language' },
  c2: { label: 'C2', name: 'Proficient', text: 'Nearly everything, with fine shades' },
} as const;
export type LuLevel = keyof typeof LU_LEVELS;
const Level = z.enum(Object.keys(LU_LEVELS) as [LuLevel, ...LuLevel[]]);

// ─── what an entry holds ────────────────────────────────────────────────────

/** The same text in the languages of the learners: `{ en: 'Thank you', hi: 'धन्यवाद' }`. */
const inLangs = (max: number) => z.record(Code, z.string().trim().min(1).max(max));
export type LuTexts = Record<string, string>;
const Short = inLangs(200).refine((t) => !!t.en, 'Give it in English too');
const Long = inLangs(1500).refine((t) => !!t.en, 'Give it in English too');
const Text = z.string().trim().min(1).max(400);
/**
 * An entry's own name inside its language and kind. The same meaning has the same key in every
 * language (`thanks` is Merci in French and Gracias in Spanish), so a new language can be learned
 * from any other one without writing the meanings again.
 */
export const LU_KEY = /^[a-z0-9]+([.-][a-z0-9]+)*$/;
const Key = z.string().max(60).regex(LU_KEY, 'Use small letters, digits, dots and dashes');
const Keys = (most: number) => z.array(Key).max(most).default([]);

export const LU_WORD_TYPES = ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'number', 'question word', 'preposition', 'conjunction', 'article', 'phrase', 'letter'] as const; // prettier-ignore
export const LU_TONES = ['any', 'formal', 'informal'] as const;
export type LuTone = (typeof LU_TONES)[number];

const Said = z.object({ text: Text, mean: inLangs(400) }).strict();
/** A question somebody wrote; most questions are made from the words and sentences themselves. */
const Asked = z
  .object({
    q: Short,
    /** In the language that is learned, or each in the learners' languages. */
    opts: z.array(z.union([Text, inLangs(200)])).min(2).max(5),
    right: z.number().int().min(0).max(4),
    why: Short.optional(),
  })
  .strict()
  .refine((x) => x.right < x.opts.length, 'The right answer is not in the list'); // prettier-ignore
export type LuAsked = z.output<typeof Asked>;

export const LU_DATA = {
  word: z
    .object({
      text: Text,
      mean: inLangs(200).default({}),
      type: z.enum(LU_WORD_TYPES),
      /** Family, food, travel…: the shelves of the vocabulary. */
      topic: Key,
      gender: z.enum(['m', 'f', 'n', 'mf']).optional(),
      ipa: z.string().trim().max(120).default(''),
      /** Roughly how it sounds, in letters the learner can read. Only a help beside the voice. */
      sound: inLangs(120).default({}),
      when: inLangs(300).optional(),
      example: Said.optional(),
      tone: z.enum(LU_TONES).default('any'),
      /** Other spellings that are right too. */
      also: z.array(Text).max(6).default([]),
    })
    .strict(),
  sentence: z
    .object({
      text: Text,
      mean: inLangs(400).default({}),
      sound: inLangs(400).default({}),
      topic: Key,
      tone: z.enum(LU_TONES).default('any'),
      /** Other ways to say it that count as right. */
      also: z.array(Text).max(6).default([]),
    })
    .strict(),
  grammar: z
    .object({
      title: Short,
      text: Long,
      parts: z
        .array(z.object({ title: Short, text: Long.optional(), examples: z.array(Said).max(12).default([]) }).strict())
        .min(1)
        .max(8),
      /** When the learner should watch out. */
      watch: Long.optional(),
      quiz: z.array(Asked).max(10).default([]),
    })
    .strict(),
  talk: z
    .object({
      title: Short,
      scene: Short,
      topic: Key,
      art: z.enum(LEARN_ART).default('people'),
      roles: z.tuple([z.string().trim().min(1).max(40), z.string().trim().min(1).max(40)]),
      /** `not`: an answer that is real language but wrong here. */
      lines: z.array(Said.extend({ who: z.union([z.literal(0), z.literal(1)]), not: Text }).strict()).min(4).max(30),
    })
    .strict(),
  reading: z
    .object({
      title: Short,
      topic: Key,
      lines: z.array(Said.extend({ who: z.string().trim().max(40).optional() }).strict()).min(2).max(30),
      quiz: z.array(Asked).min(1).max(8),
    })
    .strict(),
  /** One meaning, and every natural way to say it, with when. */
  lab: z
    .object({
      mean: Short,
      ways: z.array(z.object({ text: Text, tone: z.enum(LU_TONES), note: Short }).strict()).min(1).max(6),
      note: Short.optional(),
    })
    .strict(),
  lesson: z
    .object({
      title: Short,
      aim: Short,
      art: z.enum(LEARN_ART).default('openbook'),
      words: Keys(30),
      sentences: Keys(30),
      grammar: Key.nullable().default(null),
      talk: Key.nullable().default(null),
      reading: Key.nullable().default(null),
      /** A test over everything since the last one; it teaches nothing new. */
      test: z.boolean().default(false),
    })
    .strict()
    .refine((x) => x.test || (x.words.length >= 3 && x.sentences.length >= 2), 'A lesson needs at least 3 words and 2 sentences, or it is a test'),
  /** Key = its level. */
  course: z
    .object({
      title: Short,
      aim: Short,
      units: z.array(z.object({ title: Short, lessons: z.array(Key).min(1).max(20) }).strict()).min(1).max(20),
    })
    .strict(),
} as const; // prettier-ignore
export const LU_KINDS = ['course', 'lesson', 'word', 'sentence', 'grammar', 'talk', 'reading', 'lab'] as const; // prettier-ignore
export type LuKind = (typeof LU_KINDS)[number];
export type LuData<K extends LuKind = LuKind> = z.output<(typeof LU_DATA)[K]>;
export const LU_KIND_NAMES: Record<LuKind, string> = {
  course: 'Courses',
  lesson: 'Lessons',
  word: 'Words',
  sentence: 'Sentences',
  grammar: 'Grammar',
  talk: 'Conversations',
  reading: 'Readings',
  lab: 'Translation Lab',
};
export const luId = (lang: string, kind: LuKind, key: string) => `${lang}:${kind}:${key}`;

// ─── making and checking it (MADP) ──────────────────────────────────────────

/**
 * draft → review → approved → published. What members see is a copy taken when somebody publishes,
 * so a published entry that is changed stays as it was until the change is checked and published.
 */
export const LU_STATES = ['draft', 'review', 'approved', 'published'] as const;
export type LuState = (typeof LU_STATES)[number];

const Source = z.string().trim().min(3, 'Say where it comes from').max(300);
export const LuEntryInputSchema = z
  .object({
    lang: Code,
    kind: z.enum(LU_KINDS),
    key: Key,
    level: Level,
    data: z.record(z.string(), z.unknown()),
    source: Source,
    licence: z.string().trim().min(2, 'Say under which licence').max(120),
  })
  .strict();
export type LuEntryInput = z.input<typeof LuEntryInputSchema>;

export interface LuEntry {
  id: string;
  lang: string;
  kind: LuKind;
  key: string;
  level: LuLevel;
  data: LuData;
  source: string;
  licence: string;
  state: LuState;
  /** Members see it now, perhaps an earlier version than `data`. */
  live: boolean;
  changed: boolean;
  version: number;
  /** What the person who sent it back wrote. */
  note: string;
  by: string;
  updatedAt: string;
  checkedBy: string | null;
  checkedAt: string | null;
  publishedBy: string | null;
  publishedAt: string | null;
  audio: LuAudioRow[];
  /** Left by the checks; nothing with `stop` can go to review. */
  issues: LuIssue[];
}
export interface LuIssue {
  stop: boolean;
  text: string;
}
/** One line of a list: what it says, without the whole entry. */
export type LuEntryRow = Omit<LuEntry, 'data' | 'audio' | 'issues'> & {
  title: string;
  about: string;
  audio: number;
  /** Has a recording of a native speaker. */
  native: boolean;
};
export const LuEntryQuerySchema = z
  .object({
    lang: Code.optional(),
    kind: z.enum(LU_KINDS).optional(),
    level: Level.optional(),
    state: z.enum(['all', ...LU_STATES, 'changed', 'live', 'no-audio']).default('all'),
    /** Only what this lesson uses. */
    lesson: Key.optional(),
    q: z.string().trim().max(80).default(''),
    page: z.coerce.number().int().min(0).max(2000).default(0),
  })
  .strict();
export const LU_PAGE = 50;
export interface LuEntryPage {
  items: LuEntryRow[];
  total: number;
}
const Ids = z.array(z.string().max(90)).min(1).max(500);
export const LuMoveSchema = z
  .object({
    ids: Ids,
    to: z.enum(['draft', 'review', 'approved']),
    note: z.string().trim().max(500).default(''),
  })
  .strict();
/** Publishing a lesson takes along everything it teaches; a course only itself. */
export const LuPublishSchema = z.object({ ids: Ids }).strict();
/** One step for everything of a language, or of one level of it, that is ready for it, so nobody has to go through it page by page. */
export const LuCourseStepSchema = z
  .object({ lang: Code, level: Level.optional(), to: z.enum(['review', 'approved', 'published']) })
  .strict();
/** Members see the entries of this language before they are checked, with a label that says so. */
export const LuBetaSchema = z.object({ lang: Code, on: z.boolean() }).strict();
export interface LuDone {
  done: number;
  /** What was left out, and why. */
  left: { id: string; why: string }[];
}

/** One file with everything of a language. MADP sends a large one in several pieces. */
export const LU_PACK = 'language-universe/1';
export const LU_IMPORT_MOST = 200;
export const LuImportSchema = z
  .object({
    format: z.literal(LU_PACK),
    /** Only look, change nothing. */
    dry: z.boolean().default(false),
    languages: z.array(LuLanguageInputSchema).max(50).default([]),
    entries: z.array(z.unknown()).max(LU_IMPORT_MOST),
  })
  .strict();
export interface LuImported {
  added: number;
  changed: number;
  same: number;
  wrong: { at: number; id: string; why: string }[];
}
export interface LuPack {
  format: typeof LU_PACK;
  languages: LuLanguage[];
  entries: LuEntryInput[];
}

// ─── voices ─────────────────────────────────────────────────────────────────

/** Never shown as one another: a member always reads which of the three they hear. */
export const LU_VOICES = {
  native: 'Native speaker',
  computer: 'Computer voice',
  device: 'Device voice',
} as const;
export type LuVoice = keyof typeof LU_VOICES;
export const LU_AUDIO_BYTES = 900 * 1024;
export const LuAudioInputSchema = z
  .object({
    entry: z.string().max(90),
    kind: z.enum(['native', 'computer']),
    /** Who speaks, or which voice made it. */
    speaker: z.string().trim().min(2, 'Say who speaks').max(120),
    licence: z.string().trim().min(2, 'Say under which licence').max(120),
    source: Source,
  })
  .strict();
export interface LuAudioRow {
  id: string;
  kind: 'native' | 'computer';
  speaker: string;
  licence: string;
  source: string;
  /** Listened to by somebody who knows the language. Nobody hears it before. */
  ok: boolean;
  by: string;
  checkedBy: string | null;
  at: string;
}

export interface LuReport {
  id: string;
  entry: string;
  title: string;
  text: string;
  open: boolean;
  answer: string;
  at: string;
}
export const LuReportSchema = z
  .object({ entry: z.string().max(90), text: z.string().trim().min(3).max(500) })
  .strict();
export const LuReportAnswerSchema = z
  .object({ open: z.boolean(), answer: z.string().trim().max(500).default('') })
  .strict();

export const LuPolicySchema = z
  .object({
    /** Off = members don't see Language Universe at all. */
    on: z.boolean().default(true),
    /** The browser's own speech recognition; in Chrome it sends the sound to Google. */
    speechCheck: z.boolean().default(false),
  })
  .strict();
export type LuPolicy = z.output<typeof LuPolicySchema>;

export interface LuDeskLanguage extends LuLanguage {
  counts: Record<LuState | 'live' | 'changed', number>;
  kinds: Record<LuKind, number>;
  votes: number;
  learners: number;
  /** Entries of a prepared set that can still be loaded as drafts. */
  prepared: number;
  /** Members see it before it is checked, labelled. */
  beta: boolean;
}
export interface LuDesk {
  policy: LuPolicy;
  languages: LuDeskLanguage[];
  /** Totals only; who learns what is nobody's business. */
  learners: number;
  activeWeek: number;
  lessonsDone: number;
  openReports: number;
}
export interface LuHistoryRow {
  at: string;
  by: string;
  did: string;
  lang: string;
  text: string;
}

// ─── learning ───────────────────────────────────────────────────────────────

export const LU_GOALS = ['Travel', 'Work', 'Study', 'Family and friends', 'Fun'] as const;
export const LU_MINUTES = [5, 10, 15, 20, 30] as const;
export const LuPrefsSchema = z
  .object({
    /** The language meanings and help are given in. */
    base: Code,
    goal: z.enum(LU_GOALS),
    /** Minutes a day. */
    minutes: z.union(LU_MINUTES.map((n) => z.literal(n)) as [z.ZodLiteral<5>, z.ZodLiteral<10>]),
  })
  .partial()
  .strict();
export interface LuPrefs {
  base: string;
  goal: (typeof LU_GOALS)[number];
  minutes: number;
}

export const LU_BADGES = [
  { id: 'first', label: 'First words', text: 'Finish your first lesson', art: 'megaphone' },
  { id: 'unit', label: 'First test', text: 'Pass a unit test', art: 'target' },
  { id: 'ear', label: 'Good listener', text: '50 listening questions right', art: 'note' },
  { id: 'hundred', label: '100 words', text: 'Know 100 words', art: 'envelope' },
  { id: 'week', label: 'A whole week', text: '7 days in a row', art: 'hourglass' },
  { id: 'two', label: 'Two languages', text: 'Finish a lesson in two languages', art: 'flagglobe' },
  { id: 'course', label: 'Course finished', text: 'Pass the last test of a level', art: 'gradcap' },
] as const satisfies readonly { id: string; label: string; text: string; art: LearnArt }[];
export type LuBadgeId = (typeof LU_BADGES)[number]['id'];

/** Counted once each, by the server: repeating a lesson trains, but earns nothing new. */
export const LU_XP = { lesson: 20, test: 30, daily: 10, card: 1, cardsADay: 20 } as const;
/** Part of a test that has to be right. */
export const LU_PASS = 0.7;

export const LU_ROUNDS = ['lesson', 'test', 'level', 'daily', 'listen', 'grammar', 'reading', 'talk'] as const; // prettier-ignore
export type LuRoundKind = (typeof LU_ROUNDS)[number];
export const LuStartSchema = z
  .object({
    lang: Code,
    base: Code,
    kind: z.enum(LU_ROUNDS),
    /** The lesson, grammar topic, reading or conversation. */
    key: Key.optional(),
    day: z.string().regex(/^\d{4}-\d\d-\d\d$/),
  })
  .strict();
export type LuStart = z.input<typeof LuStartSchema>;

/** The audio of an entry, best voice first; none = the device's own voice. */
export interface LuHear {
  id: string;
  kind: 'native' | 'computer';
  speaker: string;
}
export interface LuWordView {
  id: string;
  text: string;
  mean: string;
  type: string;
  topic: string;
  gender?: string;
  tone: LuTone;
  ipa: string;
  sound: string;
  when: string;
  example: { text: string; mean: string } | null;
  hear: LuHear | null;
}
export interface LuSentenceView {
  id: string;
  text: string;
  mean: string;
  sound: string;
  tone: LuTone;
  hear: LuHear | null;
}
export interface LuGrammarView {
  id: string;
  title: string;
  text: string;
  parts: { title: string; text: string; examples: { text: string; mean: string }[] }[];
  watch: string;
  /** The help is in English because nobody wrote it in the learner's language yet. */
  english: boolean;
}
export interface LuTalkView {
  id: string;
  title: string;
  scene: string;
  art: LearnArt;
  roles: [string, string];
  /** `opts`: what the learner can choose from when it is their turn. */
  lines: { who: 0 | 1; text: string; mean: string; opts: string[] }[];
}
export interface LuReadingView {
  id: string;
  title: string;
  lines: { who?: string; text: string; mean: string }[];
}

/** What is asked; the page has the words for it. */
export type LuAsk = 'mean' | 'say' | 'hear' | 'heard-mean' | 'own';
/** A step of the player. The right answer is never part of it. */
export type LuStep =
  | { k: 'intro' }
  | { k: 'word'; word: LuWordView }
  | { k: 'sentences'; list: LuSentenceView[] }
  | { k: 'grammar'; grammar: LuGrammarView }
  | { k: 'reading'; reading: LuReadingView }
  | { k: 'talk'; talk: LuTalkView }
  | { k: 'speak'; sentence: LuSentenceView }
  /** `mean`: asked instead when somebody can't listen now, or the device has no voice. */
  | { k: 'pick'; q: number; ask: LuAsk; text: string; mean?: string; hear: LuHear | null; opts: string[]; test: boolean }
  | { k: 'order'; q: number; text: string; tiles: string[]; test: boolean }
  | { k: 'write'; q: number; text: string; test: boolean }; // prettier-ignore
export interface LuRound {
  id: string;
  kind: LuRoundKind;
  lang: string;
  title: string;
  aim: string;
  art: LearnArt;
  steps: LuStep[];
  /** Answered before the page was closed. */
  marks: Record<number, LuMark>;
}
export const LuAnswerSchema = z
  .object({
    q: z.number().int().min(0).max(80),
    answer: z.union([z.number().int().min(0).max(10), z.string().max(400), z.array(z.string().max(80)).max(40)]),
  })
  .strict(); // prettier-ignore
export interface LuMark {
  /** `near`: right but for an accent or a capital. */
  is: 'right' | 'near' | 'wrong';
  /** The right answer. Not given while the learner may try again. */
  answer: string;
  /** What it means, or why. */
  why: string;
  given: number | null;
  /** Another try is open (building and writing, outside a test). */
  again: boolean;
}
export interface LuAnswered extends LuMark {
  /** A level test chooses the next question by the answer. */
  next?: LuStep;
}
export interface LuFinished {
  right: number;
  of: number;
  xp: number;
  /** Done before: nothing counts twice. */
  repeated: boolean;
  passed: boolean | null;
  words: number;
  badges: LuBadgeId[];
  /** After a level test: the unit to start with. */
  startAt?: { unit: string; lesson: string };
}

export interface LuLessonRow {
  key: string;
  title: string;
  art: LearnArt;
  test: boolean;
  words: number;
  sentences: number;
  state: 'done' | 'open' | 'closed';
}
export interface LuCourseView {
  lang: LuLanguage;
  level: LuLevel;
  /** Something in it was not checked by a person yet; the screen says so. */
  beta: boolean;
  title: string;
  aim: string;
  words: number;
  sentences: number;
  units: { title: string; lessons: LuLessonRow[] }[];
  done: number;
  lessons: number;
  /** Languages the meanings of the whole course exist in. */
  bases: string[];
  grammar: { key: string; title: string; met: boolean }[];
  talks: { key: string; title: string; scene: string; art: LearnArt; met: boolean }[];
  readings: { key: string; title: string; met: boolean }[];
  lab: { id: string; mean: string; ways: { text: string; tone: LuTone; note: string }[]; note: string }[]; // prettier-ignore
  /** Other levels that are published. */
  levels: LuLevel[];
}

export interface LuLearning {
  lang: string;
  level: LuLevel;
  title: string;
  next: { key: string; title: string } | null;
  done: number;
  lessons: number;
  at: string;
}
export interface LuHome {
  policy: LuPolicy;
  prefs: LuPrefs;
  /** `open`: it has lessons. `beta`: not all of them are checked. `soon`: its course is written and waits for the check. */
  languages: (LuLanguage & { open: boolean; beta: boolean; soon: boolean; levels: LuLevel[]; bases: string[]; wanted: boolean })[];
  learning: LuLearning[];
  today: {
    lang: string;
    word: LuWordView | null;
    sentence: LuSentenceView | null;
    cards: number;
    daily: 'open' | 'done' | 'later';
  } | null;
  me: {
    xp: number;
    streak: number;
    words: number;
    /** Percent right in tests; null before the first one. */
    right: number | null;
    /** The last seven days, oldest first. */
    week: { day: string; minutes: number; xp: number }[];
    badges: LuBadgeId[];
  };
} // prettier-ignore

/** Spaced repetition: an easy word comes back later, a forgotten one at once. */
export const LU_RATES = ['forgot', 'hard', 'good', 'easy'] as const;
export type LuRate = (typeof LU_RATES)[number];
export const LuRateSchema = z
  .object({ rate: z.enum(LU_RATES), day: z.string().regex(/^\d{4}-\d\d-\d\d$/) })
  .strict();
/** Days until a card comes back. */
export function luNextIn(days: number, rate: LuRate): number {
  if (rate === 'forgot') return 0;
  if (rate === 'hard') return Math.max(1, Math.floor(days / 2));
  const next = rate === 'good' ? Math.max(3, days * 2) : Math.max(7, days * 3);
  return Math.min(180, next);
}
export interface LuCard {
  word: LuWordView;
  /** What each answer would do, in days. */
  back: Record<LuRate, number>;
}
export interface LuMyWord extends LuWordView {
  saved: boolean;
  /** Days until it comes back; null = saved only. */
  due: number | null;
  known: boolean;
}
export interface LuMyWords {
  items: LuMyWord[];
  total: number;
  counts: { all: number; saved: number; due: number; known: number };
  topics: string[];
}
export const LuMyWordsQuerySchema = z
  .object({
    show: z.enum(['all', 'saved', 'due', 'known']).default('all'),
    q: z.string().trim().max(60).default(''),
    topic: Key.optional(),
    base: Code.default('en'),
    day: z.string().regex(/^\d{4}-\d\d-\d\d$/),
    page: z.coerce.number().int().min(0).max(500).default(0),
  })
  .strict();
/** Known: it stayed for two weeks. */
export const LU_KNOWN_DAYS = 14;

// ─── marking ────────────────────────────────────────────────────────────────

/** Capitals, spaces and the marks around a sentence never make an answer wrong. */
export const luTidy = (t: string) =>
  t
    .normalize('NFC')
    .replace(/[’‘ʼ`´]/g, "'")
    .replace(/[\s\u00a0\u202f]+/g, ' ')
    .replace(/[.,;:!?¿¡…"“”«»।॥،؛؟。、！？·()-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
/** The same without accents. The vowel signs of Indian scripts are letters and stay. */
export const luPlain = (t: string) =>
  luTidy(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/ß/g, 'ss'); // prettier-ignore
export function luMark(given: string, right: readonly string[]): LuMark['is'] {
  const g = luTidy(given);
  if (!g) return 'wrong';
  if (right.some((r) => luTidy(r) === g)) return 'right';
  const p = luPlain(given);
  return right.some((r) => luPlain(r) === p) ? 'near' : 'wrong';
}
/** The pieces a sentence is built from; a mark that stands alone (« allez-vous ? ») stays with its word. */
export const luTiles = (text: string): string[] =>
  text
    .replace(/[\s\u00a0\u202f]+([?!:;»])/g, '\u00a0$1')
    .replace(/([«¿¡])[\s\u00a0\u202f]+/g, '$1\u00a0')
    .split(' ')
    .filter(Boolean);

// ─── checks ─────────────────────────────────────────────────────────────────

const inScript = (text: string, scripts: string) => {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  if (!letters.length) return true;
  const re = scripts.split(',').map((s) => new RegExp(`\\p{Script=${s}}`, 'u'));
  return letters.every((c) => re.some((r) => r.test(c)));
};
/** What a computer can see is wrong. Whether it is good language only a person can say. */
export function luIssues(lang: LuLanguage, kind: LuKind, data: LuData): LuIssue[] {
  const out: LuIssue[] = [];
  const stop = (text: string) => out.push({ stop: true, text });
  const say = (text: string) => out.push({ stop: false, text });
  const texts: string[] = [];
  const means = (m: LuTexts, what: string) => {
    if (!m.en) stop(`${what}: no meaning in English`);
    else if (!m.hi && lang.code !== 'hi') say(`${what}: no meaning in Hindi`);
  };
  if (kind === 'word' || kind === 'sentence') {
    const d = data as LuData<'word'>;
    texts.push(d.text, ...d.also);
    if (lang.code !== 'en') means(d.mean, d.text);
    if (kind === 'word') {
      if (!d.ipa && !Object.keys(d.sound).length) say('No help with the sound');
      if (!d.example) say('No example sentence');
      else {
        texts.push(d.example.text);
        if (lang.code !== 'en') means(d.example.mean, d.example.text);
      }
    }
  } else if (kind === 'talk' || kind === 'reading') {
    const d = data as LuData<'talk'>;
    for (const l of d.lines) {
      texts.push(l.text, ...(l.not ? [l.not] : []));
      if (lang.code !== 'en') means(l.mean, l.text);
      if (l.not && luTidy(l.not) === luTidy(l.text))
        stop(`“${l.text}”: the wrong answer is the same`);
    }
  } else if (kind === 'grammar')
    for (const p of (data as LuData<'grammar'>).parts)
      for (const x of p.examples) {
        texts.push(x.text);
        if (lang.code !== 'en') means(x.mean, x.text);
      }
  else if (kind === 'lab') texts.push(...(data as LuData<'lab'>).ways.map((w) => w.text));
  const odd = texts.find((t) => !inScript(t, lang.script));
  if (odd) stop(`“${odd}” has letters that are not ${lang.script.replace(/,/g, ' or ')}`);
  if (texts.some((t) => /\s{2,}|�|<\/?[a-z]/i.test(t))) stop('A text has double spaces, broken letters or code in it'); // prettier-ignore
  return out;
}
/** What it says, for a list. */
export function luTitle(kind: LuKind, data: LuData): [title: string, about: string] {
  const d = data as Partial<LuData<'word'> & LuData<'lesson'> & LuData<'lab'>>;
  if (kind === 'word' || kind === 'sentence') return [d.text ?? '', d.mean?.en ?? ''];
  if (kind === 'lab') return [d.mean?.en ?? '', (d.ways ?? []).map((w) => w.text).join(' · ')];
  return [(d as LuData<'lesson'>).title.en ?? '', kind === 'lesson' || kind === 'course' ? (d.aim?.en ?? '') : '']; // prettier-ignore
}
