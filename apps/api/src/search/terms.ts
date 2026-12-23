import { FILE_TYPE_PATTERNS, type FileType } from '@sampledge/contracts';
import type { Filter } from 'mongodb';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Every term must occur in one of `fields` (case-insensitive substring, so partial words match),
 * and every filter in `also` must hold.
 */
export function allTerms<T>(terms: string[], fields: string[], also: object[] = []): Filter<T> {
  if (!terms.length && !also.length) return {};
  const each = terms.map((t) => {
    const rx = new RegExp(escapeRe(t), 'i');
    return { $or: fields.map((f) => ({ [f]: rx })) };
  });
  return { $and: [...each, ...also] } as Filter<T>;
}

/** A file of that type (contracts `isFileType`, for the database). */
export function ofFileType(type: FileType) {
  const p = FILE_TYPE_PATTERNS[type];
  return {
    $or: [
      { mimeType: { $regex: p.mime, $options: 'i' } },
      ...(p.name ? [{ fileName: { $regex: p.name, $options: 'i' } }] : []),
    ],
  };
}

/** The same terms for a text index: each one a phrase, so all of them must be there. */
export const wordQuery = (terms: string[]) =>
  terms
    .map((t) => t.replace(/["\\]/g, ' ').trim())
    .filter(Boolean)
    .map((t) => `"${t}"`)
    .join(' ');

/** Bounded so one broad query can never hold the database for long. */
export const MAX_TIME_MS = 2500;

/** MongoDB stopped a query at its `maxTimeMS`. */
export const ranOutOfTime = (e: unknown) => (e as { code?: unknown } | null)?.code === 50;
