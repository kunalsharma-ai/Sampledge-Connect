import { z } from 'zod';
import {
  LEARN_NEWS_CAT_IDS,
  LEARN_NEWS_WINDOW_MS,
  LearnLangSchema,
  LearnNewsSourceSchema,
  type LearnLang,
  type LearnNewsCat,
  type LearnNewsDesk,
  type LearnNewsPicture,
  type LearnNewsSource,
} from './learning-news.js';

/**
 * News our own team writes in MADP (docs/learning-hub.md → News → From our team). It is the only
 * news that is saved: what publishers send stays in the memory of the server. MADP writes it,
 * members read it among the other stories, under one name.
 */
export const LEARN_OWN_SOURCE = 'team';
export const LEARN_OWN_NAME = 'From our team';
export const LEARN_OWN_LICENCE = 'Written by our own team';
export const isOwnNews = (i: { source: string }) => i.source === LEARN_OWN_SOURCE;

/** One picture, made small in MADP before it is sent. */
export const LEARN_OWN_PICTURE_BYTES = 900 * 1024;
export const LEARN_OWN_MOST = 2000;

const Id = z.string().regex(/^[a-f0-9]{24}$/);
const Country = z.string().regex(/^[A-Z]{2}$/);
export const LearnOwnNewsInputSchema = z
  .object({
    title: z.string().trim().min(5, 'Write a headline').max(200),
    /** Plain words; a new line starts a new paragraph. */
    text: z.string().trim().max(10_000),
    /** Where to read more; empty when there is nothing. */
    link: z.string().trim().max(500).regex(/^(https:\/\/[^\s/]+\.[^\s]+)?$/, 'Give a full https:// address').default(''),
    lang: LearnLangSchema,
    cats: z.array(z.enum(LEARN_NEWS_CAT_IDS)).min(1, 'Choose a category').max(3),
    /** The countries it is about; none = shown in every country. */
    countries: z.array(Country).max(10).default([]),
    breaking: z.boolean().default(false),
    pinned: z.boolean().default(false),
    picture: z
      .object({
        id: Id,
        alt: z.string().trim().max(300).default(''),
        /** Who made it; empty = our own team. */
        credit: z.string().trim().max(200).default(''),
      })
      .strict()
      .nullable()
      .default(null),
    /** Kept to ourselves, out now, or out at that moment. */
    when: z.union([z.literal('draft'), z.literal('now'), z.iso.datetime()]),
  })
  .strict(); // prettier-ignore
export type LearnOwnNewsInput = z.input<typeof LearnOwnNewsInputSchema>;
export const LearnOwnNewsChangeSchema = z
  .object({ hidden: z.boolean(), pinned: z.boolean() })
  .partial()
  .strict();

/** `ended`: a week after it came out it leaves the page like every other story; it can go out again. */
export const LEARN_OWN_STATES = ['published', 'scheduled', 'draft', 'hidden', 'ended'] as const;
export type LearnOwnState = (typeof LEARN_OWN_STATES)[number];
export function learnOwnState(
  d: { state: 'draft' | 'live' | 'hidden'; at: Date | null },
  now = Date.now(),
): LearnOwnState {
  if (d.state !== 'live' || !d.at) return d.state === 'hidden' ? 'hidden' : 'draft';
  if (+d.at > now) return 'scheduled';
  return now - +d.at < LEARN_NEWS_WINDOW_MS ? 'published' : 'ended';
}
export interface LearnOwnNews {
  id: string;
  state: LearnOwnState;
  title: string;
  text: string;
  link: string;
  lang: LearnLang;
  cats: LearnNewsCat[];
  countries: string[];
  breaking: boolean;
  pinned: boolean;
  picture: Pick<LearnNewsPicture, 'id' | 'w' | 'h' | 'alt' | 'credit'> | null;
  /** When it came out or will. */
  at: string | null;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}
export const LearnOwnNewsQuerySchema = z
  .object({
    state: z.enum(['all', ...LEARN_OWN_STATES]).default('all'),
    q: z.string().trim().max(80).default(''),
    page: z.coerce.number().int().min(0).max(200).default(0),
  })
  .strict();
export const LEARN_OWN_PAGE = 20;
export interface LearnOwnNewsPage {
  items: LearnOwnNews[];
  total: number;
  counts: Record<'all' | LearnOwnState, number>;
}

/** GET /v1/panel-network/admin/news: what MADP needs to run the sources and to write. */
export interface LearnNewsControl {
  /** Off = members see no news at all, also not our own. */
  on: boolean;
  running: boolean;
  lastRunAt: string | null;
  langs: LearnLang[];
  cats: { id: LearnNewsCat; name: string }[];
  sources: (LearnNewsSource & { own: boolean } & Omit<LearnNewsDesk['sources'][number], 'id'>)[];
}
/** A source from MADP: somebody says they read its terms, and the day is written down. */
export const LearnNewsSourceAddSchema = LearnNewsSourceSchema.pick({
  name: true, feed: true, home: true, lang: true, category: true, country: true, licence: true, terms: true, summary: true,
}).extend({ termsRead: z.literal(true, 'Read the terms of the publisher first') }).strict(); // prettier-ignore
export type LearnNewsSourceAdd = z.input<typeof LearnNewsSourceAddSchema>;
