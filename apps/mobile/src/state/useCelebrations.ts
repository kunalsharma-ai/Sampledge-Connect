import {
  DEFAULT_CELEBRATION_POLICY,
  DEFAULT_CELEBRATION_PREFS,
  cardTemplate,
  uuidv7,
  type BirthdayCard,
  type CelebrationChangedEvent,
  type CelebrationPolicy,
  type CelebrationState,
  type CreateAchievement,
  type CreateWish,
  type MyBirthdayToday,
  type UpdateAchievement,
  type UpdateCelebrationPrefs,
} from '@sampledge/contracts';
import { birthdayCardSvg } from '@sampledge/design-tokens';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActionInput } from '../db/work';
import { useWorkspace } from './AppProvider';

type Scope = CelebrationChangedEvent['scope'];

/**
 * Birthdays and achievements on the phone (docs/celebrations.md): the cached copy at once
 * (offline too), then the server's. Re-read on `celebration:changed`, after each queued change
 * is sent, and after a reconnect.
 */
export function useCelebrations<T>(
  path: string | null,
  scopes: readonly Scope[],
  userId?: string,
): { data: T | undefined; loading: boolean; reload(): Promise<void> } {
  const { engine } = useWorkspace();
  const [data, setData] = useState<T | undefined>(undefined);
  const [loading, setLoading] = useState(!!path);
  const reload = useCallback(async () => {
    if (!path) return;
    const v = await engine.celebrLoad<T>(path);
    setData(v);
    setLoading(false);
  }, [engine, path]);
  const scopeKey = scopes.join(',');
  useEffect(() => {
    if (!path) return;
    let live = true;
    void engine.celebrCached<T>(path).then((v) => {
      if (live && v) {
        setData(v);
        setLoading(false);
      }
      void reload();
    });
    const off = engine.events.on('celebration', (e) => {
      if (e.scope && !scopeKey.split(',').includes(e.scope)) return;
      if (userId && e.userId && e.userId !== userId) return;
      void engine.celebrCached<T>(path).then((v) => live && v && setData(v));
    });
    return () => {
      live = false;
      off();
    };
  }, [engine, path, reload, scopeKey, userId]);
  return { data, loading: loading && !data, reload };
}

/** The organization's rules and your own settings. */
export function useCelebrationState() {
  const q = useCelebrations<CelebrationState>('/v1/celebrations/policy', ['prefs', 'policy']);
  return {
    policy: q.data?.policy ?? DEFAULT_CELEBRATION_POLICY,
    prefs: q.data?.prefs ?? DEFAULT_CELEBRATION_PREFS,
    timeZone: q.data?.timeZone ?? 'UTC',
    loaded: !!q.data,
  };
}

/** Whether it's your birthday celebration right now (drives the Home takeover). */
export function useMyBirthdayToday() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
  const q = useCelebrations<MyBirthdayToday>(
    `/v1/celebrations/me/today?tz=${encodeURIComponent(tz)}`,
    ['wishes', 'birthdays', 'prefs', 'policy'],
  );
  const endsAt = q.data?.celebration?.endsAt;
  const { reload } = q;
  useEffect(() => {
    if (!endsAt) return;
    const ms = new Date(endsAt).getTime() - Date.now();
    if (ms <= 0 || ms > 3 * 86_400_000) return;
    const t = setTimeout(() => void reload(), ms + 1000);
    return () => clearTimeout(t);
  }, [endsAt, reload]);
  return q;
}

type Pending = Extract<ActionInput, { kind: 'celebrations.act' }>;

/** Wishes and achievement changes made here that have not reached the server yet. */
export function useCelebrationsPending(): Pending[] {
  const { engine } = useWorkspace();
  const [pending, setPending] = useState<Pending[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => void engine.celebrPending().then((p) => live && setPending(p));
    read();
    const off = engine.events.on('celebration', read);
    const offWork = engine.store.work.events.on(
      'changed',
      (e) => e.kind === 'celebrations' && read(),
    );
    return () => {
      live = false;
      off();
      offWork();
    };
  }, [engine]);
  return pending;
}

/**
 * People wished from this device in this session. Covers the moment between a queued wish being
 * sent (it leaves the queue) and the refreshed list arriving with wishedByMe, so a wished
 * birthday never pops back on Home.
 */
const wishedHere = new Set<string>();
export const wishedOnThisDevice = (userId: string) => wishedHere.has(userId);

/** Every change is queued (durable, in order, sent exactly once thanks to its clientId). */
export function useCelebrationActions() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const act = (
      method: Pending['method'],
      path: string,
      label: string,
      body?: unknown,
    ): Promise<void> => engine.celebrAct({ method, path, body, label });
    return {
      wish: (userId: string, name: string, w: Omit<CreateWish, 'clientId'>) => {
        wishedHere.add(userId);
        return act(
          'POST',
          `/v1/celebrations/birthdays/${userId}/wishes`,
          `Birthday wish for ${name}`,
          { ...w, clientId: uuidv7() },
        );
      },
      react: (wishId: string, emoji: string | null) =>
        act('PUT', `/v1/celebrations/wishes/${wishId}/reaction`, 'React to a birthday wish', {
          emoji,
        }),
      hide: (wishId: string, hidden: boolean) =>
        act(
          'PUT',
          `/v1/celebrations/wishes/${wishId}/hidden`,
          hidden ? 'Hide a wish' : 'Show a wish',
          {
            hidden,
          },
        ),
      removeWish: (wishId: string) =>
        act('DELETE', `/v1/celebrations/wishes/${wishId}`, 'Remove a birthday wish'),
      report: (wishId: string, reason: string) =>
        act('POST', `/v1/celebrations/wishes/${wishId}/report`, 'Report a birthday wish', {
          reason,
          details: '',
        }),
      remind: (userId: string, name: string, at: 'later' | string) =>
        act(
          'POST',
          `/v1/celebrations/birthdays/${userId}/remind`,
          `Remind me about ${name}’s birthday`,
          {
            at,
          },
        ),
      prefs: (patch: UpdateCelebrationPrefs) =>
        act('PUT', '/v1/celebrations/prefs', 'Celebration settings', patch),
      addAchievement: (a: Omit<CreateAchievement, 'clientId'>) =>
        act('POST', '/v1/celebrations/achievements', `Achievement “${a.title}”`, {
          ...a,
          clientId: uuidv7(),
        }),
      updateAchievement: (id: string, patch: UpdateAchievement) =>
        act('PATCH', `/v1/celebrations/achievements/${id}`, 'Achievement change', patch),
      removeAchievement: (id: string) =>
        act('DELETE', `/v1/celebrations/achievements/${id}`, 'Removing an achievement'),
      policy: (p: CelebrationPolicy) =>
        act('PUT', '/v1/celebrations/admin/policy', 'Celebration rules', p),
      resolveReport: (reportId: string, action: 'remove' | 'dismiss') =>
        act('POST', `/v1/celebrations/admin/reports/${reportId}`, 'Reported wish', { action }),
    };
  }, [engine]);
}

/** The SVG of a studio card (built-in or an admin's custom template). Same art as the web. */
export function cardSvg(
  card: BirthdayCard,
  message: string,
  from: string | null,
  policy: CelebrationPolicy,
  photoHref: string | null,
): string {
  const custom = policy.customTemplates.find((t) => t.id === card.templateId);
  const t = cardTemplate(card.templateId);
  return birthdayCardSvg({
    base: custom ? custom.base : t.id,
    colors: custom ? custom.colors : (t.palettes[card.palette] ?? t.palettes[0]),
    title: card.title,
    to: card.to,
    message,
    from,
    stickers: card.stickers,
    photoHref,
    seed: `${card.templateId}:${card.title}:${card.to ?? ''}`,
  });
}

/** "in 3 days", "tomorrow", "today". */
export const whenText = (days: number) =>
  days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
