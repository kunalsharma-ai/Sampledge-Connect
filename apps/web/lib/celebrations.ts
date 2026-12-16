'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  DEFAULT_CELEBRATION_POLICY,
  DEFAULT_CELEBRATION_PREFS,
  cardTemplate,
  uuidv7,
  type BirthdayCard,
  type CelebrationChangedEvent,
  type CelebrationPolicy,
  type CelebrationState,
  type CreateWish,
  type MyBirthdayToday,
} from '@sampledge/contracts';
import { birthdayCardSvg } from '@sampledge/design-tokens';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';
import { toApiUrl } from './config';

/**
 * Birthdays and achievements on the web (docs/celebrations.md). Every read is cached in this
 * identity's IndexedDB (shown at once and offline) and refetched when the server says that
 * part changed (`celebration:changed`), when an admin changes the rules (`tenant:updated`,
 * area `celebrations`), after one of our own changes is sent, and after a reconnect.
 * Every change goes through the engine's durable action queue, so wishes, reactions and
 * achievements made offline are sent when the connection is back, in order, exactly once
 * (each carries a clientId the server dedupes on).
 */

type Scope = CelebrationChangedEvent['scope'];
const KEY_PREFIX = 'celebr|';
const cacheKey = (path: string) => `celebrations:${path}`;

/**
 * People wished from this device in this session. Covers the moment between a queued wish being
 * sent (it leaves the queue) and the refreshed list arriving with wishedByMe, so a wished
 * birthday never pops back on Home.
 */
const wishedHere = new Set<string>();
export const wishedOnThisDevice = (userId: string) => wishedHere.has(userId);

/** Live data for one celebrations path. */
export function useCelebrations<T>(
  path: string | null,
  scopes: Scope[],
  opts: { userId?: string } = {},
): { data: T | undefined; loading: boolean; error: string | null; reload(): Promise<void> } {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.connectivity === 'online';
  const row = useLiveQuery(() => (path ? db.meta.get(cacheKey(path)) : undefined), [db, path]);
  const [loading, setLoading] = React.useState(!!path);
  const [error, setError] = React.useState<string | null>(null);
  const reload = React.useCallback(async () => {
    if (!path) return;
    try {
      const v = await apiRequest<T>('GET', path, { token: await getAccessToken() });
      await db.meta.put({ key: cacheKey(path), value: v });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [db, path, getAccessToken]);
  React.useEffect(() => {
    if (path && online) void reload();
  }, [path, online, reload]);
  const scopeKey = scopes.join(',');
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (
          e.type === 'reconnected' ||
          (e.type === 'tenant' && e.area === 'celebrations') ||
          (e.type === 'action' && e.key.startsWith(KEY_PREFIX)) ||
          (e.type === 'celebration' &&
            scopeKey.split(',').includes(e.scope) &&
            (!opts.userId || !e.userId || e.userId === opts.userId))
        )
          void reload();
      }),
    [engine, reload, scopeKey, opts.userId],
  );
  return { data: row?.value as T | undefined, loading: loading && !row, error, reload };
}

/** Queues a change (durable, in order). Resolves once it is saved on this device. */
export function useCelebrationActions() {
  const { engine } = useEngine();
  return React.useMemo(() => {
    const act = (
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      label: string,
      body?: unknown,
      key = `${KEY_PREFIX}${uuidv7()}`,
    ) => engine.queueAction({ key, method, path, body, label });
    return {
      act,
      wish: (userId: string, name: string, w: Omit<CreateWish, 'clientId'>) => {
        const clientId = uuidv7();
        wishedHere.add(userId);
        return act(
          'POST',
          `/v1/celebrations/birthdays/${userId}/wishes`,
          `Birthday wish for ${name}`,
          { ...w, clientId },
          `${KEY_PREFIX}wish|${userId}|${clientId}`,
        );
      },
      react: (wishId: string, emoji: string | null) =>
        act(
          'PUT',
          `/v1/celebrations/wishes/${wishId}/reaction`,
          'React to a birthday wish',
          { emoji },
          `${KEY_PREFIX}react|${wishId}`,
        ),
      hide: (wishId: string, hidden: boolean) =>
        act(
          'PUT',
          `/v1/celebrations/wishes/${wishId}/hidden`,
          hidden ? 'Hide a wish' : 'Show a wish',
          { hidden },
          `${KEY_PREFIX}hide|${wishId}`,
        ),
      removeWish: (wishId: string) =>
        act('DELETE', `/v1/celebrations/wishes/${wishId}`, 'Remove a birthday wish'),
      report: (wishId: string, reason: string, details = '') =>
        act('POST', `/v1/celebrations/wishes/${wishId}/report`, 'Report a birthday wish', {
          reason,
          details,
        }),
      remind: (userId: string, name: string, at: 'later' | string) =>
        act(
          'POST',
          `/v1/celebrations/birthdays/${userId}/remind`,
          `Remind me about ${name}’s birthday`,
          { at },
          `${KEY_PREFIX}remind|${userId}`,
        ),
      prefs: (patch: Record<string, unknown>) =>
        act('PUT', '/v1/celebrations/prefs', 'Celebration settings', patch, `${KEY_PREFIX}prefs`),
    };
  }, [engine]);
}

/** Wishes written on this device that haven't reached the server yet. */
export function usePendingWishes(userId: string) {
  const { db } = useEngine();
  return (
    useLiveQuery(
      () => db.actions.filter((a) => a.key.startsWith(`${KEY_PREFIX}wish|${userId}|`)).toArray(),
      [db, userId],
    ) ?? []
  );
}

/** The organization's rules and your own settings. */
export function useCelebrationState() {
  const q = useCelebrations<CelebrationState>('/v1/celebrations/policy', ['prefs', 'policy']);
  return {
    policy: q.data?.policy ?? DEFAULT_CELEBRATION_POLICY,
    prefs: q.data?.prefs ?? DEFAULT_CELEBRATION_PREFS,
    timeZone: q.data?.timeZone ?? 'UTC',
    loaded: !!q.data,
    reload: q.reload,
  };
}

/** Whether it's your birthday celebration right now (drives the Home takeover). */
export function useMyBirthdayToday() {
  const tz = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';
  const q = useCelebrations<MyBirthdayToday>(
    `/v1/celebrations/me/today?tz=${encodeURIComponent(tz)}`,
    ['wishes', 'birthdays', 'prefs', 'policy'],
  );
  // The celebration ends on its own at midnight (or when the configured period is over).
  const endsAt = q.data?.celebration?.endsAt;
  const { reload } = q;
  React.useEffect(() => {
    if (!endsAt) return;
    const ms = new Date(endsAt).getTime() - Date.now();
    if (ms <= 0 || ms > 3 * 86_400_000) return;
    const t = setTimeout(() => void reload(), ms + 1000);
    return () => clearTimeout(t);
  }, [endsAt, reload]);
  return q;
}

/** Saves a picture (data URL) for a card or certificate; returns its API path. Online only. */
export function useCelebrationImage() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async (image: string) =>
      (
        await apiRequest<{ url: string }>('POST', '/v1/celebrations/images', {
          token: await getAccessToken(),
          body: { image },
        })
      ).url,
    [getAccessToken],
  );
}

/** Resizes an image file to fit `max` pixels and returns a JPEG data URL. */
export async function fileToDataUrl(file: File, max = 1200): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The SVG of a studio card (built-in or an admin's custom template). */
export function cardSvg(
  card: BirthdayCard,
  message: string,
  from: string | null,
  policy: CelebrationPolicy,
  organizationName?: string | null,
): string {
  const custom = policy.customTemplates.find((t) => t.id === card.templateId);
  const base = custom ? custom.base : cardTemplate(card.templateId).id;
  const colors = custom
    ? custom.colors
    : (cardTemplate(card.templateId).palettes[card.palette] ??
      cardTemplate(card.templateId).palettes[0]);
  return birthdayCardSvg({
    base,
    colors,
    title: card.title,
    to: card.to,
    message,
    from,
    stickers: card.stickers,
    photoHref: card.photoUrl ? toApiUrl(card.photoUrl) : null,
    organizationName,
    seed: `${card.templateId}:${card.title}:${card.to ?? ''}`,
  });
}

export const svgDataUrl = (svg: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Draws a card SVG to a PNG blob (for downloading and sharing). */
export async function svgToPng(svg: string, scale = 2): Promise<Blob> {
  // Inline the photo so the canvas isn't tainted and the PNG carries it.
  let s = svg;
  const m = /href="(https?:[^"]+|\/[^"]+)"/.exec(svg);
  if (m) {
    try {
      const blob = await (await fetch(m[1]!.replace(/&amp;/g, '&'))).blob();
      const data = await new Promise<string>((res) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.readAsDataURL(blob);
      });
      s = svg.replace(m[1]!, data);
    } catch {
      /* draw without the photo */
    }
  }
  const img = new Image();
  img.src = svgDataUrl(s);
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width * scale;
  c.height = img.height * scale;
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'),
  );
}

/** Links to share a greeting outside SampConnect. */
export function shareLinks(text: string) {
  const t = encodeURIComponent(text);
  return [
    { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${t}` },
    { id: 'sms', label: 'SMS', href: `sms:?&body=${t}` },
    {
      id: 'email',
      label: 'Email',
      href: `mailto:?subject=${encodeURIComponent('Happy Birthday! 🎂')}&body=${t}`,
    },
    { id: 'x', label: 'X', href: `https://x.com/intent/post?text=${t}` },
    {
      id: 'linkedin',
      label: 'LinkedIn',
      href: `https://www.linkedin.com/feed/?shareActive=true&text=${t}`,
    },
    {
      id: 'facebook',
      label: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?quote=${t}&u=${encodeURIComponent('https://sampledge.com')}`,
    },
    {
      id: 'telegram',
      label: 'Telegram',
      href: `https://t.me/share/url?url=${encodeURIComponent('https://sampledge.com')}&text=${t}`,
    },
  ];
}

/** "in 3 days", "tomorrow", "today". */
export function whenText(days: number) {
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}
