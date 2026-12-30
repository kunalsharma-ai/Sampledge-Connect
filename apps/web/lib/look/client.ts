'use client';
import * as React from 'react';
import type { LookState } from '@sampledge/contracts';
import { apiRequest } from '../api';
import { useAuth } from '../auth';
import { API_URL } from '../config';

/** Your wardrobe, favourites and recent designs. Loaded when the studio opens. */
export function useLook() {
  const { getAccessToken } = useAuth();
  const [data, setData] = React.useState<LookState | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const call = React.useCallback(
    async (method: string, path: string, body?: unknown) => {
      const v = await apiRequest<LookState>(method, `/v1/me/look${path}`, {
        token: await getAccessToken(),
        body,
      });
      setData(v);
      setError(null);
      return v;
    },
    [getAccessToken],
  );
  const reload = React.useCallback(
    () => call('GET', '').catch((e: Error) => void setError(e.message)),
    [call],
  );
  React.useEffect(() => void reload(), [reload]);
  return {
    data,
    error,
    reload,
    favourite: (design: string, on: boolean) => {
      // Shown at once; the server's answer follows.
      setData((d) =>
        d
          ? {
              ...d,
              favourites: on
                ? [design, ...d.favourites.filter((x) => x !== design)]
                : d.favourites.filter((x) => x !== design),
            }
          : d,
      );
      return call('PUT', '/favourites', { design, on });
    },
    wear: (id: string) => call('POST', `/items/${id}/wear`),
    update: (id: string, body: { name?: string | null; pinned?: boolean }) =>
      call('PATCH', `/items/${id}`, body),
    remove: (id: string) => call('DELETE', `/items/${id}`),
  };
}

/** A kept picture: only its owner may load it, so it comes with your sign-in, not as a link. */
export function useKeptPicture(id: string): string | null {
  const { getAccessToken } = useAuth();
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    let made: string | null = null;
    let on = true;
    void (async () => {
      const res = await fetch(`${API_URL}/v1/me/look/items/${id}/image`, {
        headers: { authorization: `Bearer ${await getAccessToken()}` },
      }).catch(() => null);
      if (!res?.ok || !on) return;
      made = URL.createObjectURL(await res.blob());
      if (on) setUrl(made);
      else URL.revokeObjectURL(made);
    })();
    return () => {
      on = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, getAccessToken]);
  return url;
}

export async function readPicture(src: string): Promise<string> {
  const res = await fetch(src);
  if (!res.ok) throw new Error('Your photo could not be opened. Choose it again.');
  const blob = await res.blob();
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(new Error('Your photo could not be opened. Choose it again.'));
    r.readAsDataURL(blob);
  });
}
