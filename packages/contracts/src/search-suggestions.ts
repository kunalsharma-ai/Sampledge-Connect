import { FILE_TYPES, FILE_TYPE_LABELS } from './files.js';
import { SEARCH_HAS, SEARCH_HAS_LABELS } from './search.js';

/** What a suggestion is, for its icon. */
export type SuggestionKind = 'recent' | 'person' | 'place' | 'type' | 'has' | 'date';

export interface SearchSuggestion {
  kind: SuggestionKind;
  /** The recent search, person, chat, type or period. */
  label: string;
  /** What the box holds once it is picked. */
  value: string;
}

export interface SuggestionSources {
  recent: readonly string[];
  /** Names, most likely first. */
  people: readonly string[];
  /** Chat, group and channel titles, most recent first. */
  places: readonly string[];
  now?: Date;
}

/** The filters a person can start from, in the order shown. */
export const SEARCH_OPERATORS = [
  { op: 'from:', label: 'From' },
  { op: 'in:', label: 'In' },
  { op: 'type:', label: 'File type' },
  { op: 'has:', label: 'Has' },
  { op: 'after:', label: 'Date' },
] as const;

const PERIODS = [
  { label: 'Past week', days: 7 },
  { label: 'Past month', days: 31 },
  { label: 'Past 3 months', days: 92 },
  { label: 'Past year', days: 366 },
] as const;

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const quote = (s: string) => {
  const v = s.replace(/"/g, '').replace(/^#/, '').trim();
  return /\s/.test(v) ? `"${v}"` : v;
};
/** Starts with what was typed, or a later word does. */
const starts = (name: string, typed: string) => {
  const n = name.toLowerCase().replace(/^#/, '');
  return n.startsWith(typed) || n.split(/[\s\-_]+/).some((w) => w.startsWith(typed));
};

/**
 * What to offer while someone types in Find. Everything comes from the device (recent
 * searches, people and chats it already lists), so it works offline and tells the server nothing.
 */
export function searchSuggestions(
  raw: string,
  from: SuggestionSources,
  limit = 6,
): SearchSuggestion[] {
  // The word being typed: an operator with its (perhaps still open) quoted value, or a word.
  const m = /(?:^|\s)((?:from|in|type|has|after):(?:"[^"]*|[^\s"]*)|[^\s"]+)$/i.exec(raw);
  const word = m?.[1] ?? '';
  const before = raw.slice(0, raw.length - word.length);
  const op = /^(from|in|type|has|after):"?[@#]?(.*)$/i.exec(word);
  const out: SearchSuggestion[] = [];
  const add = (kind: SuggestionKind, label: string, value: string) => {
    if (value.trim() !== raw.trim() && !out.some((s) => s.value === value))
      out.push({ kind, label, value });
  };
  if (op) {
    const key = op[1]!.toLowerCase();
    const typed = op[2]!.toLowerCase();
    const pick = (kind: SuggestionKind, label: string, value: string) =>
      add(kind, label, `${before}${key}:${value} `);
    if (key === 'from')
      from.people.filter((p) => starts(p, typed)).forEach((p) => pick('person', p, quote(p)));
    else if (key === 'in')
      from.places.filter((p) => starts(p, typed)).forEach((p) => pick('place', p, quote(p)));
    else if (key === 'type')
      FILE_TYPES.filter((t) => t.startsWith(typed) || starts(FILE_TYPE_LABELS[t], typed)).forEach(
        (t) => pick('type', FILE_TYPE_LABELS[t], t),
      );
    else if (key === 'has')
      SEARCH_HAS.filter((h) => h.startsWith(typed)).forEach((h) =>
        pick('has', SEARCH_HAS_LABELS[h], h),
      );
    else if (!typed)
      PERIODS.forEach((p) => {
        const d = new Date(from.now ?? Date.now());
        d.setDate(d.getDate() - p.days);
        pick('date', p.label, ymd(d));
      });
    return out.slice(0, limit);
  }
  const typed = raw.trim().toLowerCase();
  if (!typed) return [];
  from.recent
    .filter((r) => r.toLowerCase().includes(typed))
    .slice(0, 3)
    .forEach((r) => add('recent', r, r));
  if (word.length >= 2) {
    const w = word.toLowerCase();
    from.people
      .filter((p) => starts(p, w))
      .slice(0, 2)
      .forEach((p) => add('person', p, `${before}from:${quote(p)} `));
    from.places
      .filter((p) => starts(p, w))
      .slice(0, 2)
      .forEach((p) => add('place', p, `${before}in:${quote(p)} `));
  }
  return out.slice(0, limit);
}
