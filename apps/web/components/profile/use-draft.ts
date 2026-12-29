'use client';
import * as React from 'react';
import type { ProfileDraft, SavedProfileDraft } from '@sampledge/contracts';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const CHANGED = 'sc:profile-draft';

/** What you filled in and have not published: kept on the server, so any device can go on. */
export function useProfileDraft() {
  const { getAccessToken } = useAuth();
  const [draft, setDraft] = React.useState<SavedProfileDraft>(null);
  const load = React.useCallback(async () => {
    try {
      const r = await apiRequest<{ draft: SavedProfileDraft }>('GET', '/v1/me/profile/draft', {
        token: await getAccessToken(),
      });
      setDraft(r.draft);
      return r.draft;
    } catch {
      return null;
    }
  }, [getAccessToken]);
  React.useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(CHANGED, again);
    return () => window.removeEventListener(CHANGED, again);
  }, [load]);
  const save = React.useCallback(
    async (d: ProfileDraft | null) => {
      await apiRequest(d ? 'PUT' : 'DELETE', '/v1/me/profile/draft', {
        token: await getAccessToken(),
        body: d ?? undefined,
      });
      window.dispatchEvent(new Event(CHANGED));
    },
    [getAccessToken],
  );
  return { draft, load, save };
}
