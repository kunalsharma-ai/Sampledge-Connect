import { createHash } from 'node:crypto';
import { AppError } from '../common/errors.js';
import { commandsFor } from './commands.js';
import type { Kind, Params, Scalar } from './fields.js';
import type { ListKey } from './manifest.js';

export type Field = string | number | boolean | Date | null | undefined;
export interface Query {
  q?: string;
  parent?: string;
  after?: string;
  limit: number;
}

/** These change while people simply use SampConnect, so they never make a prepared change outdated. */
const MOVING = ['lastActiveAt', 'lastLoginAt', 'lastSeenAt', 'people30Days', 'dismissed', 'users', 'daysLeft', 'updatedAt', 'viewers', 'openReports', 'alsoReported', 'points', 'votes', 'problem', 'count', 'lastAt', 'lastUsedAt']; // prettier-ignore

export const clean = (v: Field): Scalar =>
  v instanceof Date ? v.toISOString() : typeof v === 'string' ? v.slice(0, 4000) : (v ?? null);
export const day = (v: string | null | undefined) => v?.slice(0, 10);

/**
 * One record for the Master Console. Fields that are no column of the list fill the forms. The
 * version changes whenever a field changes that somebody decides about.
 */
export function row(list: ListKey, id: string, label: string, input: Record<string, Field>) {
  const fields: Params = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, clean(v)]));
  const decided = Object.entries(fields).filter(([k]) => !MOVING.includes(k));
  const version = createHash('sha256').update(JSON.stringify(decided)).digest('base64url');
  return {
    id,
    version: version.slice(0, 22),
    label: label.slice(0, 300),
    fields,
    commands: commandsFor(list, fields),
  };
}
export type Row = ReturnType<typeof row>;
export interface Page {
  items: Row[];
  next: string | null;
  total?: number;
}

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The Console's own searches take at most this much. */
export const search = (q: Query) => q.q?.slice(0, 100) || undefined;

export function offset(q: Query): number {
  if (q.after && !/^\d{1,6}$/.test(q.after))
    throw new AppError('VALIDATION_FAILED', 'Unknown page');
  return Number(q.after ?? 0);
}
/** The Console's lists go by page number, so a page here starts where one of theirs does. */
export function pageNumber(q: Query): number {
  const from = offset(q);
  if (from % q.limit) throw new AppError('VALIDATION_FAILED', 'Unknown page');
  return from / q.limit + 1;
}
export const page = (items: Row[], q: Query, total: number): Page => {
  const end = offset(q) + q.limit;
  return { items, next: end < total ? String(end) : null, total };
};
/** For lists the Console loads whole: search and paging happen here. */
export function whole(rows: Row[], q: Query): Page {
  const needle = q.q?.toLowerCase();
  const found = needle
    ? rows.filter((r) => Object.values(r.fields).join('\n').toLowerCase().includes(needle))
    : rows;
  return page(found.slice(offset(q), offset(q) + q.limit), q, found.length);
}

export const facts = (title: string, list: [label: string, value: Field, kind?: Kind][]) => ({
  kind: 'facts',
  title,
  facts: list
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([label, value, kind = 'text']) => ({ label, value: clean(value), kind })),
});
export const table = <K extends string>(
  title: string,
  columns: Record<K, [label: string, kind?: Kind]>,
  rows: Record<K, Field>[],
) => ({
  kind: 'table',
  title,
  columns: Object.entries<[string, Kind?]>(columns).map(([key, [label, kind = 'text']]) => ({
    key,
    label,
    kind,
  })),
  rows: rows
    .slice(0, 200)
    .map((r) => Object.fromEntries(Object.entries<Field>(r).map(([k, v]) => [k, clean(v)]))),
});

/** For services with pages of their own size: the part of their list that this page asks for. */
export async function paged<T>(
  q: Query,
  size: number,
  load: (page: number) => Promise<{ items: T[]; total: number }>,
  toRow: (item: T) => Row,
): Promise<Page> {
  const from = offset(q);
  const first = Math.floor(from / size);
  const skip = from - first * size;
  const found: T[] = [];
  for (let n = first + 1; ; n++) {
    const r = await load(n);
    found.push(...r.items);
    if (!r.items.length || found.length >= skip + q.limit || n * size >= r.total)
      return page(found.slice(skip, skip + q.limit).map(toRow), q, r.total);
  }
}
