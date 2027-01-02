/** The shapes of the contract's input fields and columns (docs/master-console.md). */
export type Kind = 'text' | 'number' | 'date' | 'status' | 'boolean';
export type Scalar = string | number | boolean | null;
export type Params = Record<string, Scalar>;
export interface Field {
  key: string;
  label: string;
  kind: 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'multiselect' | 'date';
  required: boolean;
  help?: string;
  options?: { value: string; label: string }[];
  source?: string;
  min?: number;
  max?: number;
  from?: string;
}
type More = Partial<Omit<Field, 'key' | 'label' | 'kind'>>;
const field =
  (kind: Field['kind']) =>
  (key: string, label: string, more: More = {}): Field => ({
    key,
    label,
    kind,
    required: false,
    ...more,
  });
export const text = field('text');
export const area = field('textarea');
export const number = field('number');
export const yesNo = field('boolean');
export const date = field('date');
/** The choices of another list, by id. */
export const from = (source: string, key: string, label: string, more: More = {}) =>
  field('select')(key, label, { ...more, source });
/**
 * A choice whose value is the wording the Console shows, so a record's current value fills it in.
 * `raw` turns the wording back into SampConnect's own value.
 */
export const choice = (
  key: string,
  label: string,
  words: Record<string, string>,
  more: More = {},
): Field =>
  field('select')(key, label, {
    ...more,
    options: Object.values(words).map((w) => ({ value: w, label: w })),
  });
export const raw = <K extends string>(words: Record<K, string>, v: Scalar | undefined) =>
  (Object.keys(words) as K[]).find((k) => words[k] === v);

export const WHY = area('reason', 'Reason', {
  required: true,
  help: 'At least 3 characters. Kept in the audit log.',
});
export const NOTE = area('reason', 'Note', { help: 'Optional. Kept in the audit log.' });

export const str = (v: Scalar | undefined) => (typeof v === 'string' ? v : '');
export const becomes = (to: string) => (now: Params) =>
  [['status', 'Status', now.status ?? null, to]] as [string, string, Scalar, Scalar][];
/** For commands that fit only some states of a record. */
export const is =
  (...states: string[]) =>
  (now: Params) =>
    states.includes(str(now.status));
