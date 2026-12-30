'use client';
import * as React from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { Button, StateView } from '@sampledge/ui';
import type { LearnCountry } from '@sampledge/contracts';
import { errorText, usePlatformChange } from './api';

/** What the parts of the console's Learning Hub desk share. */
export type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;
export const select =
  'h-10 rounded-md border border-input-border bg-input px-3 text-label text-text disabled:opacity-50';
export const card = 'rounded-2xl border border-border bg-surface p-4 md:p-5';
export const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Reads one address, again when another console changes something. */
export function useDesk<T>(call: Call, path: string) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState('');
  const load = React.useCallback(
    () =>
      call<T>('GET', path).then(
        (d) => {
          setData(d);
          setError('');
        },
        (e) => setError(errorText(e)),
      ),
    [call, path],
  );
  React.useEffect(() => void load(), [load]);
  usePlatformChange(['content'], () => void load());
  return { data, setData, error, load };
}
export const NotYet = ({ error, retry }: { error: string; retry: () => void }) =>
  error ? (
    <StateView
      state="error"
      title="This could not be loaded"
      description={error}
      action={<Button onClick={retry}>Try again</Button>}
    />
  ) : (
    <StateView state="loading" title="Loading…" />
  );

export const move = <T,>(list: T[], i: number, d: -1 | 1) => {
  const next = [...list];
  const [x] = next.splice(i, 1);
  next.splice(i + d, 0, x!);
  return next;
};
/** Moves one line of a list up or down. */
export function Order({
  i,
  n,
  name,
  onMove,
}: {
  i: number;
  n: number;
  name: string;
  onMove: (d: -1 | 1) => void;
}) {
  return (
    <span className="flex">
      <Button
        size="icon"
        variant="ghost"
        disabled={!i}
        aria-label={`Move ${name} up`}
        onClick={() => onMove(-1)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        disabled={i === n - 1}
        aria-label={`Move ${name} down`}
        onClick={() => onMove(1)}
      >
        <ArrowDown aria-hidden />
      </Button>
    </span>
  );
}

export function CountryPick({
  label,
  countries,
  onPick,
}: {
  label: string;
  countries: LearnCountry[];
  onPick: (code: string) => void;
}) {
  return (
    <select
      aria-label={label}
      className={select}
      value=""
      onChange={(e) => e.target.value && onPick(e.target.value)}
    >
      <option value="">{label}</option>
      {countries.map((c) => (
        <option key={c.code} value={c.code}>
          {c.name}
        </option>
      ))}
    </select>
  );
}
export const Tag = ({ name, onRemove }: { name: string; onRemove: () => void }) => (
  <li className="flex items-center gap-1 rounded-full border border-border bg-surface-raised py-1 pl-3 pr-1 text-label text-text">
    {name}
    <button
      type="button"
      aria-label={`Remove ${name}`}
      onClick={onRemove}
      className="flex size-7 items-center justify-center rounded-full hover:bg-surface"
    >
      <X aria-hidden className="size-4" />
    </button>
  </li>
);
