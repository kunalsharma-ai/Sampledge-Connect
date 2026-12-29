'use client';
import * as React from 'react';
import { Button, StateView } from '@sampledge/ui';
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
