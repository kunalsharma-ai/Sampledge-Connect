import { z } from 'zod';

/**
 * What the SampConnect team writes for the Learning Hub (docs/learning-hub.md → Console): articles
 * with a source, checked before anybody sees them, and the corrections people send in.
 */
export const LEARN_STATES = {
  draft: 'Draft',
  review: 'In review',
  approved: 'Approved',
  published: 'Published',
  archived: 'Archived',
} as const;
export type LearnState = keyof typeof LEARN_STATES;
/** What may follow what. Nothing is published without having been approved first. */
export const LEARN_NEXT: Record<LearnState, readonly LearnState[]> = {
  draft: ['review', 'archived'],
  review: ['approved', 'draft', 'archived'],
  approved: ['published', 'draft', 'archived'],
  published: ['archived', 'draft'],
  archived: ['draft'],
};

const Url = z.string().trim().max(500).regex(/^https:\/\/\S+\.\S+$/, 'Give a full https:// address'); // prettier-ignore
export const LearnArticleInputSchema = z
  .object({
    /** Built-in or own category. */
    category: z.string().regex(/^[a-z0-9-]{1,40}$/),
    title: z.string().trim().min(3).max(120),
    summary: z.string().trim().min(10).max(300),
    /** Plain text; an empty line starts a new paragraph. */
    body: z.string().trim().min(20).max(12_000),
    countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(20).default([]),
    /** What the article is about, when a year matters. */
    year: z.string().trim().max(40).default(''),
    source: z
      .object({
        name: z.string().trim().min(2).max(160),
        url: Url,
        licence: z.string().trim().min(2).max(80),
        /** When somebody last compared the text with the source. */
        checked: z.string().regex(/^\d{4}-\d\d-\d\d$/),
      })
      .strict(),
    /** On the hub's first page. */
    pinned: z.boolean().default(false),
  })
  .strict(); // prettier-ignore
export type LearnArticleInput = z.infer<typeof LearnArticleInputSchema>;
/** What everybody reads. */
export interface LearnArticle extends LearnArticleInput {
  id: string;
  publishedAt: string | null;
  updatedAt: string;
}
/** What the console works with. */
export interface LearnArticleRow extends LearnArticle {
  state: LearnState;
  version: number;
  history: { at: string; by: string; state: LearnState; note: string }[];
}
export const LearnStateSchema = z
  .object({
    state: z.enum(Object.keys(LEARN_STATES) as [LearnState, ...LearnState[]]),
    note: z.string().trim().max(300).default(''),
    version: z.number().int().min(1),
  })
  .strict();

export const LearnReportSchema = z
  .object({
    /** What it is about, as the person saw it. */
    about: z.string().trim().min(1).max(200),
    /** `country:JP`, `thing:Q123`, `article:…` */
    item: z.string().max(100).default(''),
    text: z.string().trim().min(5).max(1000),
  })
  .strict();
export interface LearnReport {
  id: string;
  about: string;
  item: string;
  text: string;
  open: boolean;
  createdAt: string;
  note: string;
}
export const LearnReportAnswerSchema = z
  .object({ open: z.boolean(), note: z.string().trim().max(300).default('') })
  .strict();

/** A category or a country that was opened; no names, no person. */
export const LearnSeenSchema = z
  .object({ topic: z.string().regex(/^(?:[a-z0-9-]{1,40}|country:[A-Z]{2})$/) })
  .strict();
export interface LearnTrend {
  topic: string;
  n: number;
}
/** Fewer opens than this say nothing, and could point at one person. */
export const LEARN_TREND_LEAST = 5;

/** Totals for the console; nothing about any one person. */
export interface LearnUsage {
  days: { day: string; opens: number }[];
  categories: LearnTrend[];
  countries: LearnTrend[];
  learners: { week: number; month: number };
  rounds: number;
  answered: number;
  right: number;
  openReports: number;
  articles: Partial<Record<LearnState, number>>;
}
