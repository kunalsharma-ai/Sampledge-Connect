import type {
  LuAnswered,
  LuBadgeId,
  LuData,
  LuKind,
  LuLanguage,
  LuLevel,
  LuPolicy,
  LuPrefs,
  LuRoundKind,
  LuState,
  LuStep,
  LearnArt,
  LearnStreakState,
} from '@sampledge/contracts';
import type { Binary, Collection, Db } from 'mongodb';

/** What Language Universe keeps (docs/language-universe.md → Data). Nothing here belongs to a workspace. */
export interface LuEntryDoc {
  /** `fr:word:thanks` */
  _id: string;
  lang: string;
  kind: LuKind;
  key: string;
  level: LuLevel;
  data: LuData;
  source: string;
  licence: string;
  state: LuState;
  version: number;
  /** The copy members see, taken when it was published. */
  live: { data: LuData; level: LuLevel; version: number } | null;
  note: string;
  by: string;
  createdAt: Date;
  updatedAt: Date;
  checkedBy: string | null;
  checkedAt: Date | null;
  publishedBy: string | null;
  publishedAt: Date | null;
}
export interface LuLanguageDoc extends LuLanguage {
  _id: string;
  updatedAt: Date;
  by: string;
}
/** `policy` holds the switches, `beta` the languages shown before the check, `rev` is new with everything published, so every server reads it again. */
export interface LuSettingDoc {
  _id: 'policy' | 'beta' | 'rev';
  policy?: LuPolicy;
  langs?: string[];
  at?: string;
}
export interface LuAudioDoc {
  _id: string;
  entry: string;
  kind: 'native' | 'computer';
  speaker: string;
  licence: string;
  source: string;
  type: string;
  data: Binary;
  ok: boolean;
  by: string;
  checkedBy: string | null;
  createdAt: Date;
}
export interface LuReportDoc {
  _id: string;
  entry: string;
  text: string;
  /** Only to stop floods; no screen shows it. */
  owner: string;
  open: boolean;
  answer: string;
  createdAt: Date;
}
export interface LuLogDoc {
  _id: string;
  at: Date;
  by: string;
  did: string;
  lang: string;
  text: string;
}
/** One person's learning. Keyed by the person, like their streak; no console or MADP route returns it. */
export interface LuMeDoc {
  _id: string;
  prefs: Partial<LuPrefs>;
  xp: number;
  /** By the person's own date: seconds, XP, and cards that counted. */
  days: Record<string, { s?: number; x?: number; c?: number }>;
  streak: LearnStreakState;
  done: { id: string; lang: string; at: Date }[];
  /** Languages somebody started, last used first. */
  langs: { lang: string; level: LuLevel; at: Date }[];
  /** After a level test: lessons up to and with this one are open. */
  placed: { id: string }[];
  tests: { right: number; of: number };
  heard: number;
  daily: string | null;
  votes: string[];
  badges: LuBadgeId[];
  createdAt: Date;
  updatedAt: Date;
}
export interface LuCardDoc {
  /** `<person>:fr:word:thanks` */
  _id: string;
  owner: string;
  lang: string;
  item: string;
  saved: boolean;
  /** The person's date it comes back; null = saved, not learned yet. */
  due: string | null;
  days: number;
  last: string | null;
  at: Date;
}
export type LuKey =
  | { is: 'pick'; right: number; answer: string; why: string; heard: boolean; tries: number }
  | { is: 'text'; accept: string[]; answer: string; why: string; tries: number };
/** A question and its answer; the answer stays here. */
export interface LuQuestion {
  step: Extract<LuStep, { q: number }>;
  key: LuKey;
}
export interface LuRoundDoc {
  _id: string;
  owner: string;
  lang: string;
  base: string;
  kind: LuRoundKind;
  key: string | null;
  level: LuLevel;
  day: string;
  title: string;
  aim: string;
  art: LearnArt;
  steps: LuStep[];
  keys: Record<string, LuKey>;
  marks: Record<string, LuAnswered>;
  /** Words it taught: they become cards at the end. */
  words: string[];
  /** Level test only: questions by unit, where it stands, and the lesson each unit starts with. */
  ladder?: { pool: LuQuestion[][]; at: number; starts: { unit: string; lesson: string }[] };
  last: Date;
  done: boolean;
  createdAt: Date;
}

export const luCollections = (db: Db) => ({
  entries: db.collection('lu_entries') as unknown as Collection<LuEntryDoc>,
  languages: db.collection('lu_languages') as unknown as Collection<LuLanguageDoc>,
  settings: db.collection('lu_settings') as unknown as Collection<LuSettingDoc>,
  audio: db.collection('lu_audio') as unknown as Collection<LuAudioDoc>,
  reports: db.collection('lu_reports') as unknown as Collection<LuReportDoc>,
  log: db.collection('lu_log') as unknown as Collection<LuLogDoc>,
  me: db.collection('lu_me') as unknown as Collection<LuMeDoc>,
  cards: db.collection('lu_cards') as unknown as Collection<LuCardDoc>,
  rounds: db.collection('lu_rounds') as unknown as Collection<LuRoundDoc>,
});
