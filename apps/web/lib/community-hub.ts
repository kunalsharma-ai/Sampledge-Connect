'use client';
import * as React from 'react';
import {
  uuidv7,
  type CreateHubCampaignRequest,
  type CreateHubChannelRequest,
  type CreateHubCommentRequest,
  type CreateHubLibraryRequest,
  type CreateHubPostRequest,
  type HubBrand,
  type HubCampaign,
  type HubCampaignList,
  type HubChannelPage,
  type HubChannelPerson,
  type HubComment,
  type HubCommentAction,
  type HubDecisionRequest,
  type HubFollowRequest,
  type HubGiveBadgeRequest,
  type HubHistoryItem,
  type HubIdeaAnswer,
  type HubInsightFile,
  type HubInsights,
  type HubLibraryItem,
  type HubLibraryPage,
  type HubLimitPerson,
  type HubLimitedPerson,
  type HubListPage,
  type HubPost,
  type HubPostAction,
  type HubPostMe,
  type HubReportItem,
  type HubReportRequest,
  type HubSearchQuery,
  type HubSearchResult,
  type HubReaction,
  type HubSettings,
  type HubUrgent,
  type UpdateHubBrandRequest,
  type UpdateHubCampaignRequest,
  type UpdateHubChannelRequest,
  type UpdateHubLibraryRequest,
  type UpdateHubPostRequest,
  type UploadTicket,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { toApiUrl } from './config';
import { useEngine, useEngineChange } from './engine';
import { insightsQuery, type InsightsSelection } from './insights';
import { saveBlob } from './knowledge-export';
import { useLiveList, useLiveRead } from './live-read';
import { imageSize, putBytes } from './uploads';

/**
 * Community Hub on the web (docs/community-hub.md). Reads follow `hub:changed`, which carries
 * ids only: a new or removed post reloads the list, a reaction or an edit just that post. What
 * people do goes to the server at once so a refusal is seen, and waits in the device's queue
 * when there is no connection.
 */
const KEY = 'hub|';
const HUB = '/v1/hub';

/** What is on screen in Community Hub: a menu entry, or one channel, post or #topic. */
export interface HubFocus {
  view: string;
  channelId?: string | null;
  postId?: string | null;
  commentId?: string | null;
  tag?: string | null;
  campaignId?: string | null;
  /** What is looked for, on the search page. */
  q?: string | null;
}

/** Kept for this tab, so a refresh stays where you were. */
export function useHubFocus() {
  const [focus, set] = React.useState<HubFocus>({ view: 'home' });
  React.useEffect(() => {
    try {
      const kept = JSON.parse(sessionStorage.getItem('sc:hub') ?? 'null') as HubFocus | null;
      // A link may already have opened something.
      if (kept?.view) set((f) => (f.view === 'home' ? kept : f));
    } catch {
      // Nothing usable kept: the feed.
    }
  }, []);
  const go = React.useCallback((f: HubFocus) => {
    sessionStorage.setItem('sc:hub', JSON.stringify(f));
    set(f);
  }, []);
  return [focus, go] as const;
}

export const useHubRead = <T>(path: string | null, areas?: string[]) =>
  useLiveRead<T>(
    path === null ? null : HUB + path,
    ['hub'],
    (e) =>
      e.type === 'hub' &&
      (!areas || areas.includes(e.area) || (areas.includes('list') && !!e.list)),
  );

export function useHubFeed(query: string) {
  const { getAccessToken } = useAuth();
  const list = useLiveList<HubPost, HubListPage<HubPost>>(
    `${HUB}/feed?${query}`,
    (p) => p.postId,
    ['hub'],
    (e) => e.type === 'hub' && !!e.list,
  );
  const timers = React.useRef(new Map<string, ReturnType<typeof setTimeout>>());
  React.useEffect(() => {
    const all = timers.current;
    return () => all.forEach((t) => clearTimeout(t));
  }, []);
  const latest = React.useRef(list);
  latest.current = list;
  // A busy post changes many times a second: one read for each pause.
  useEngineChange(['hub'], (e) => {
    if (e.type !== 'hub' || !e.postId || e.list) return;
    const id = e.postId;
    const holds = (p: HubPost) => p.postId === id || p.repost?.postId === id;
    const shown = latest.current.items?.find(holds);
    if (!shown || timers.current.has(shown.postId)) return;
    timers.current.set(
      shown.postId,
      setTimeout(() => {
        timers.current.delete(shown.postId);
        void getAccessToken()
          .then((token) => apiRequest<HubPost>('GET', `${HUB}/posts/${shown.postId}`, { token }))
          .then(
            (p) => latest.current.put(p.postId, p),
            (err) => {
              if (err instanceof ApiFailure && err.status === 404)
                latest.current.put(shown.postId, null);
            },
          );
      }, 400),
    );
  });
  return list;
}

/** Urgent announcements I haven't read yet, for the strip above every screen. */
export const useHubUrgent = (on: boolean) =>
  useHubRead<HubUrgent>(on ? '/urgent' : null, ['urgent', 'list', 'post']);

export const useHubComments = (postId: string, parentId: string | null, on = true) =>
  useLiveList<HubComment, HubListPage<HubComment>>(
    on ? `${HUB}/posts/${postId}/comments${parentId ? `?parent=${parentId}` : ''}` : null,
    (c) => c.commentId,
    ['hub'],
    (e) => e.type === 'hub' && e.area === 'comments' && e.postId === postId,
  );

export const useHubPeople = (channelId: string, list: 'members' | 'followers', q: string) =>
  useLiveList<HubChannelPerson, HubListPage<HubChannelPerson>>(
    `${HUB}/channels/${channelId}/people?list=${list}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
    (p) => p.userId,
    ['hub'],
    (e) => e.type === 'hub' && e.area === 'channel' && e.channelId === channelId,
  );

export function useHubCampaigns(state: 'current' | 'over') {
  const list = useLiveList<HubCampaign, HubCampaignList>(
    `${HUB}/campaigns?state=${state}`,
    (c) => c.campaignId,
    ['hub'],
    (e) => e.type === 'hub' && (e.area === 'campaigns' || e.area === 'channel'),
  );
  return { ...list, canCreate: !!list.data?.canCreate };
}

export function useHubLibrary(f: {
  channelId?: string;
  q: string;
  kind: string | null;
  tag: string | null;
}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const list = useLiveList<HubLibraryItem, HubLibraryPage>(
    `${HUB}/library?${p.toString()}`,
    (i) => i.itemId,
    ['hub'],
    (e) => e.type === 'hub' && (e.area === 'library' || e.area === 'channel'),
  );
  // The kinds stay while the next search loads, so the row does not jump.
  const kinds = React.useRef<HubLibraryPage['kinds']>({});
  if (list.data) kinds.current = list.data.kinds;
  return { ...list, kinds: kinds.current };
}

export const useHubReports = () =>
  useLiveList<HubReportItem, HubListPage<HubReportItem>>(
    `${HUB}/reports`,
    (r) => r.targetId,
    ['hub'],
    (e) => e.type === 'hub' && e.area === 'reports',
  );

export const useHubLimited = () =>
  useHubRead<{ items: HubLimitedPerson[] }>('/moderation/people', ['limits', 'reports']);

export const useHubHistory = (query: string) =>
  useLiveList<HubHistoryItem, HubListPage<HubHistoryItem>>(
    `${HUB}/moderation/history${query && `?${query}`}`,
    (h) => h.id,
    ['hub'],
    (e) => e.type === 'hub' && ['reports', 'limits'].includes(e.area),
  );

export function useHubInsights(sel: InsightsSelection, channelId: string | null) {
  const ready = sel.period !== 'custom' || (!!sel.from && !!sel.to);
  return useHubRead<HubInsights>(
    ready ? `/insights?${insightsQuery(sel, channelId ? { channelId } : {})}` : null,
    ['list'],
  );
}

/**
 * What was found, newest question first: an older answer never replaces a newer one. `null`
 * asks for nothing. `loadMore` adds the next page of the one kind that is open.
 */
export function useHubSearch(query: HubSearchQuery | null) {
  const { getAccessToken } = useAuth();
  const key = query && JSON.stringify(query);
  const now = React.useRef(key);
  now.current = key;
  const [got, setGot] = React.useState<{ key: string; data: HubSearchResult } | null>(null);
  const [failed, setFailed] = React.useState<{ key: string; error: Error } | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const read = React.useCallback(
    async (q: HubSearchQuery) => {
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
      return apiRequest<HubSearchResult>('GET', `${HUB}/search?${p.toString()}`, {
        token: await getAccessToken(),
      });
    },
    [getAccessToken],
  );
  const search = React.useCallback(async () => {
    if (!key) return;
    setFailed(null);
    try {
      const data = await read(JSON.parse(key) as HubSearchQuery);
      if (now.current === key) setGot({ key, data });
    } catch (e) {
      if (now.current === key) setFailed({ key, error: e as Error });
    }
  }, [key, read]);
  React.useEffect(() => {
    const t = setTimeout(() => void search(), 250);
    return () => clearTimeout(t);
  }, [search]);
  const data = got && got.key === key ? got.data : null;
  const loadMore = async () => {
    const type = query?.type;
    const found = type && data?.[type];
    if (!found || found.next === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const more = (await read({ ...query, offset: found.next }))[type];
      if (now.current === key && more)
        setGot({
          key: key!,
          data: { [type]: { items: [...found.items, ...more.items], next: more.next } },
        });
    } catch {
      // The button stays; tapping it tries again.
    } finally {
      setLoadingMore(false);
    }
  };
  return {
    data,
    error: failed && failed.key === key ? failed.error : null,
    again: search,
    loadMore,
    loadingMore,
  };
}

export function useHubActions() {
  const { engine } = useEngine();
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const now = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    /** The answer, or null when it waits on this device for a connection. */
    const send = async <T>(
      key: string,
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      label: string,
      body?: unknown,
    ): Promise<T | null> => {
      try {
        return await now<T>(method, HUB + path, body);
      } catch (e) {
        if (!(e instanceof ApiFailure) || e.status !== 0) throw e;
        await engine.queueAction({ key: KEY + key, method, path: HUB + path, body, label });
        return null;
      }
    };
    const post = (id: string) => `/posts/${id}`;
    const channel = (id: string) => `/channels/${id}`;
    const chat = (id: string) => `/v1/conversations/${id}`;
    return {
      get: <T>(path: string) => now<T>('GET', HUB + path),
      remind: (id: string) => now<{ sent: number }>('POST', `${HUB}${post(id)}/remind`),
      createPost: (b: CreateHubPostRequest) =>
        send<HubPost>(`post|${b.clientId}`, 'POST', '/posts', 'Post in a channel', b),
      updatePost: (id: string, b: UpdateHubPostRequest) => now<HubPost>('PATCH', HUB + post(id), b),
      deletePost: (id: string) => now<void>('DELETE', HUB + post(id)),
      // One key per kind of choice, so only the last one is sent after being offline.
      engage: (id: string, b: HubPostMe) =>
        send<HubPost>(`me|${id}|${Object.keys(b).join()}`, 'PUT', `${post(id)}/me`, 'React', b),
      seen: (postIds: string[]) =>
        now<void>('POST', `${HUB}/posts/seen`, { postIds }).catch(() => undefined),
      comment: (postId: string, b: Omit<CreateHubCommentRequest, 'clientId'>) => {
        const clientId = uuidv7();
        return send<HubComment>(
          `comment|${clientId}`,
          'POST',
          `${post(postId)}/comments`,
          'Comment',
          { ...b, clientId },
        );
      },
      updateComment: (id: string, text: string, mentionIds: string[]) =>
        now<HubComment>('PATCH', `${HUB}/comments/${id}`, { text, mentionIds }),
      deleteComment: (id: string) => now<void>('DELETE', `${HUB}/comments/${id}`),
      reactComment: (id: string, reaction: HubReaction | null) =>
        send<HubComment>(`like|${id}`, 'PUT', `/comments/${id}/me`, 'React to a comment', {
          reaction,
        }),

      createChannel: (b: CreateHubChannelRequest) =>
        now<HubChannelPage>('POST', `${HUB}/channels`, b),
      updateChannel: (id: string, b: UpdateHubChannelRequest) =>
        now<HubChannelPage>('PATCH', HUB + channel(id), b),
      follow: (id: string, b: HubFollowRequest) =>
        send<HubChannelPage>(
          `follow|${id}|${Object.keys(b).join()}`,
          'PUT',
          `${channel(id)}/follow`,
          'Follow a channel',
          b,
        ),
      member: (id: string, member: boolean) =>
        now<{ channel: HubChannelPage | null }>('PUT', `${HUB}${channel(id)}/member`, { member }),
      opened: (id: string) =>
        now<void>('POST', `${HUB}${channel(id)}/opened`).catch(() => undefined),
      recommend: (id: string, userIds: string[], note: string) =>
        now<{ sent: number }>('POST', `${HUB}${channel(id)}/recommend`, { userIds, note }),

      // The chat behind the channel keeps its own name, icon and people.
      renameChat: (id: string, name: string) => now('PATCH', chat(id), { name }),
      setIcon: (id: string, icon: unknown) =>
        icon ? now('PUT', `${chat(id)}/icon`, icon) : now('DELETE', `${chat(id)}/icon`),
      addPeople: (id: string, userIds: string[]) => now('POST', `${chat(id)}/members`, { userIds }),
      removePerson: (id: string, userId: string) => now('DELETE', `${chat(id)}/members/${userId}`),
      setAdmin: (id: string, userId: string, admin: boolean) =>
        now('PUT', `${chat(id)}/members/${userId}/role`, { role: admin ? 'moderator' : 'member' }),
      archive: (id: string, archived: boolean) => now('PATCH', chat(id), { archived }),

      report: (b: HubReportRequest) => now<void>('POST', `${HUB}/reports`, b),
      decide: (targetId: string, b: HubDecisionRequest) =>
        now<void>('POST', `${HUB}/reports/${targetId}`, b),
      moderatePost: (id: string, b: HubPostAction) =>
        now<HubPost>('POST', `${HUB}/moderation${post(id)}`, b),
      moderateComment: (id: string, b: HubCommentAction) =>
        now<HubComment>('POST', `${HUB}/moderation/comments/${id}`, b),
      limitPerson: (userId: string, b: HubLimitPerson) =>
        now<void>('PUT', `${HUB}/moderation/people/${userId}`, b),
      saveInsights: async (
        sel: InsightsSelection,
        channelId: string | null,
        format: HubInsightFile,
      ) => {
        const q = insightsQuery(sel, { format, ...(channelId ? { channelId } : {}) });
        const res = await fetch(toApiUrl(`${HUB}/insights/file?${q}`), {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) {
          const e = (await res.json().catch(() => null)) as { error?: { message: string } } | null;
          throw new Error(e?.error?.message ?? 'The download did not work');
        }
        saveBlob(await res.blob(), `channel-analytics.${format}`);
      },
      boardMe: (hidden: boolean) => now<void>('PUT', `${HUB}/board/me`, { hidden }),
      giveBadge: (b: HubGiveBadgeRequest) => now<void>('POST', `${HUB}/badges`, b),
      takeBadge: (userId: string, badgeId: string) =>
        now<void>('DELETE', `${HUB}/badges/${userId}/${encodeURIComponent(badgeId)}`),
      createCampaign: (b: CreateHubCampaignRequest) =>
        now<HubCampaign>('POST', `${HUB}/campaigns`, b),
      updateCampaign: (id: string, b: UpdateHubCampaignRequest) =>
        now<HubCampaign>('PATCH', `${HUB}/campaigns/${id}`, b),
      deleteCampaign: (id: string) => now<void>('DELETE', `${HUB}/campaigns/${id}`),
      answerIdea: (postId: string, b: HubIdeaAnswer) =>
        now<HubPost>('PUT', `${HUB}/ideas/${postId}`, b),
      addLibrary: (b: CreateHubLibraryRequest) => now<HubLibraryItem>('POST', `${HUB}/library`, b),
      updateLibrary: (id: string, b: UpdateHubLibraryRequest) =>
        now<HubLibraryItem>('PATCH', `${HUB}/library/${id}`, b),
      removeLibrary: (id: string) => now<void>('DELETE', `${HUB}/library/${id}`),
      saveBrand: (b: UpdateHubBrandRequest) => now<HubBrand>('PUT', `${HUB}/brand`, b),
      saveSettings: (s: HubSettings) => now<HubSettings>('PUT', `${HUB}/settings`, s),
      upload: async (file: File, onProgress: (n: number) => void, signal: AbortSignal) => {
        const token = await getAccessToken();
        const t = await apiRequest<UploadTicket>('POST', `${HUB}/uploads`, {
          token,
          body: {
            fileName: file.name,
            mimeType: (file.type || 'application/octet-stream').split(';')[0]!.trim(),
            sizeBytes: file.size,
            ...(await imageSize(file)),
          },
        });
        await putBytes(t.uploadUrl, file, token ?? '', onProgress, signal);
        await apiRequest('POST', `/v1/uploads/${t.uploadId}/complete`, {
          token: await getAccessToken(),
        });
        return t.attachment.attachmentId;
      },
    };
  }, [engine, getAccessToken]);
}
export type HubActions = ReturnType<typeof useHubActions>;

export interface HubUpload {
  key: string;
  name: string;
  type: string;
  size: number;
  preview: string | null;
  progress: number;
  attachmentId: string | null;
  alt: string;
  error: string | null;
}

/** Files being added to a post: uploaded right away, sent by id. */
export function useHubFiles(start: HubUpload[] = []) {
  const { upload } = useHubActions();
  const [items, setItems] = React.useState(start);
  const aborts = React.useRef(new Map<string, AbortController>());
  const urls = React.useRef<string[]>([]);
  React.useEffect(
    () => () => {
      urls.current.forEach((u) => URL.revokeObjectURL(u));
      aborts.current.forEach((a) => a.abort());
    },
    [],
  );
  const patch = (key: string, p: Partial<HubUpload>) =>
    setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const add = async (file: File) => {
    const key = uuidv7();
    const preview = /^(image|video)\//.test(file.type) ? URL.createObjectURL(file) : null;
    if (preview) urls.current.push(preview);
    setItems((l) => [
      ...l,
      {
        key,
        name: file.name,
        type: file.type,
        size: file.size,
        preview,
        progress: 0,
        attachmentId: null,
        alt: '',
        error: null,
      },
    ]);
    const ctrl = new AbortController();
    aborts.current.set(key, ctrl);
    try {
      const attachmentId = await upload(file, (progress) => patch(key, { progress }), ctrl.signal);
      patch(key, { attachmentId, progress: 1 });
    } catch (e) {
      if (!ctrl.signal.aborted) patch(key, { error: (e as Error).message });
    }
  };
  return {
    items,
    add,
    patch,
    remove: (key: string) => {
      aborts.current.get(key)?.abort();
      setItems((l) => l.filter((i) => i.key !== key));
    },
    busy: items.some((i) => !i.attachmentId && !i.error),
    failed: items.some((i) => i.error),
  };
}

/** Counts a post as seen once half of it has been on screen for a moment; sent in batches. */
export function useSeenPosts() {
  const { seen } = useHubActions();
  const done = React.useRef(new Set<string>());
  const waiting = React.useRef(new Set<string>());
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  return React.useCallback(
    (postId: string) => {
      if (done.current.has(postId)) return;
      done.current.add(postId);
      waiting.current.add(postId);
      timer.current ??= setTimeout(() => {
        timer.current = null;
        const ids = [...waiting.current].slice(0, 50);
        waiting.current.clear();
        void seen(ids);
      }, 1500);
    },
    [seen],
  );
}
