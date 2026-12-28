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
  type HubChangedEvent,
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
  type HubLibraryItem,
  type HubLibraryPage,
  type HubLimitPerson,
  type HubListPage,
  type HubPost,
  type HubPostAction,
  type HubPostMe,
  type HubPerson,
  type HubReaction,
  type HubReaderList,
  type HubReaders,
  type HubReportItem,
  type HubReportRequest,
  type HubSearchQuery,
  type HubSearchResult,
  type HubSettings,
  type HubUrgent,
  type UpdateHubBrandRequest,
  type UpdateHubCampaignRequest,
  type UpdateHubChannelRequest,
  type UpdateHubLibraryRequest,
  type UpdateHubPostRequest,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { openEventFile } from '../lib/calendarFiles';
import { TransportError } from '../sync/transport';
import { useWorkspace } from './AppProvider';
import {
  useRemote,
  useRemoteList,
  useUploads,
  type RemoteSource,
  type UploadItem,
} from './useRemote';

/**
 * Community Hub on the phone (docs/community-hub.md): the same routes and the same live
 * changes as on the web. Posts, comments, reactions and follows made offline wait in the
 * phone's queue.
 */
const HUB = '/v1/hub';

/** `when` must be stable: it says which live changes matter to a screen. */
function useSource(when: (e: HubChangedEvent) => boolean): RemoteSource {
  const { engine } = useWorkspace();
  return useMemo(
    () => ({
      cached: (path) => engine.hubCached(path),
      load: (path) => engine.hubLoad(path),
      get: (path) => engine.hubNow('GET', path),
      follow: (reload) => {
        // A burst of changes is one read.
        let timer: ReturnType<typeof setTimeout> | null = null;
        const off = engine.events.on('hub', (e) => {
          if (e && !when(e)) return;
          if (timer) clearTimeout(timer);
          timer = setTimeout(reload, 200);
        });
        return () => {
          off();
          if (timer) clearTimeout(timer);
        };
      },
    }),
    [engine, when],
  );
}

const frame = (e: HubChangedEvent) => !!e.list || !['post', 'comments'].includes(e.area);
export const useHubRead = <T>(path: string | null) =>
  useRemote<T>(useSource(frame), path === null ? null : HUB + path);

const urgent = (e: HubChangedEvent) => e.area === 'urgent' || !!e.list || e.area === 'post';
/** Urgent notices for me that I haven't read yet. */
export const useHubUrgent = (on: boolean) =>
  useRemote<HubUrgent>(useSource(urgent), on ? `${HUB}/urgent` : null);

export function useHubPost(postId: string) {
  const when = useCallback((e: HubChangedEvent) => e.postId === postId, [postId]);
  return useRemote<HubPost>(useSource(when), `${HUB}/posts/${postId}`);
}

const lists = (e: HubChangedEvent) => !!e.list;
export function useHubFeed(query: string) {
  const { engine } = useWorkspace();
  const list = useRemoteList<HubPost, HubListPage<HubPost>>(
    useSource(lists),
    `${HUB}/feed?${query}`,
    (p) => p.postId,
  );
  const latest = useRef(list);
  latest.current = list;
  // A reaction, comment or edit reads just that post; a busy one once for each pause.
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const off = engine.events.on('hub', (e) => {
      if (!e?.postId || e.list) return;
      const shown = latest.current.items?.find(
        (p) => p.postId === e.postId || p.repost?.postId === e.postId,
      )?.postId;
      if (!shown || timers.has(shown)) return;
      const read = () => {
        timers.delete(shown);
        engine.hubNow<HubPost>('GET', `${HUB}/posts/${shown}`).then(
          (p) => latest.current.put(shown, p),
          (err) => {
            if (err instanceof TransportError && err.code === 'NOT_FOUND')
              latest.current.put(shown, null);
          },
        );
      };
      timers.set(shown, setTimeout(read, 400));
    });
    return () => {
      off();
      timers.forEach((t) => clearTimeout(t));
    };
  }, [engine]);
  return list;
}

export function useHubComments(postId: string, parentId: string | null, on = true) {
  const when = useCallback(
    (e: HubChangedEvent) => e.area === 'comments' && e.postId === postId,
    [postId],
  );
  return useRemoteList<HubComment, HubListPage<HubComment>>(
    useSource(when),
    on ? `${HUB}/posts/${postId}/comments${parentId ? `?parent=${parentId}` : ''}` : null,
    (c) => c.commentId,
  );
}

export function useHubPeople(channelId: string, list: 'members' | 'followers', q: string) {
  const when = useCallback(
    (e: HubChangedEvent) => e.area === 'channel' && e.channelId === channelId,
    [channelId],
  );
  return useRemoteList<HubChannelPerson, HubListPage<HubChannelPerson>>(
    useSource(when),
    `${HUB}/channels/${channelId}/people?list=${list}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
    (p) => p.userId,
  );
}

/** Who read an announcement (or hasn't); `null` = not needed yet. */
export function useHubReaders(postId: string | null, list: HubReaderList, q: string) {
  const when = useCallback((e: HubChangedEvent) => e.postId === postId, [postId]);
  return useRemoteList<HubPerson & { at: string | null }, HubReaders>(
    useSource(when),
    postId && `${HUB}/posts/${postId}/readers?${new URLSearchParams({ list, q }).toString()}`,
    (p) => p.userId,
  );
}

const reports = (e: HubChangedEvent) => e.area === 'reports';
export const useHubReports = () =>
  useRemoteList<HubReportItem, HubListPage<HubReportItem>>(
    useSource(reports),
    `${HUB}/reports`,
    (r) => r.targetId,
  );

const decided = (e: HubChangedEvent) => e.area === 'reports' || e.area === 'limits';
export const useHubHistory = (channelId: string) =>
  useRemoteList<HubHistoryItem, HubListPage<HubHistoryItem>>(
    useSource(decided),
    `${HUB}/moderation/history${channelId ? `?channelId=${channelId}` : ''}`,
    (h) => h.id,
  );

const anything = () => true;
/** One campaign; a vote or a post changes its numbers. */
export const useHubCampaign = (id: string | null) =>
  useRemote<HubCampaign>(useSource(anything), id && `${HUB}/campaigns/${id}`);

const campaigns = (e: HubChangedEvent) => e.area === 'campaigns' || e.area === 'channel';
export function useHubCampaigns(state: 'current' | 'over') {
  const list = useRemoteList<HubCampaign, HubCampaignList>(
    useSource(campaigns),
    `${HUB}/campaigns?state=${state}`,
    (c) => c.campaignId,
  );
  return { ...list, canCreate: !!list.data?.canCreate };
}

const library = (e: HubChangedEvent) => e.area === 'library' || e.area === 'channel';
export function useHubLibrary(f: {
  channelId?: string;
  q: string;
  kind: string | null;
  tag: string | null;
}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const list = useRemoteList<HubLibraryItem, HubLibraryPage>(
    useSource(library),
    `${HUB}/library?${p.toString()}`,
    (i) => i.itemId,
  );
  // The kinds stay while the next search loads, so the row does not jump.
  const kinds = useRef<HubLibraryPage['kinds']>({});
  if (list.data) kinds.current = list.data.kinds;
  return { ...list, kinds: kinds.current };
}

/**
 * What was found; an older answer never replaces a newer one, and `null` asks for nothing.
 * `loadMore` adds the next page of the one kind that is open. It needs a connection.
 */
export function useHubSearch(query: HubSearchQuery | null) {
  const { engine } = useWorkspace();
  const key = query && JSON.stringify(query);
  const now = useRef(key);
  now.current = key;
  const [got, setGot] = useState<{ key: string; data: HubSearchResult } | null>(null);
  const [failed, setFailed] = useState<{ key: string; error: Error } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const read = useCallback(
    (q: HubSearchQuery) => {
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
      return engine.hubNow<HubSearchResult>('GET', `${HUB}/search?${p.toString()}`);
    },
    [engine],
  );
  const search = useCallback(async () => {
    if (!key) return;
    setFailed(null);
    try {
      const data = await read(JSON.parse(key) as HubSearchQuery);
      if (now.current === key) setGot({ key, data });
    } catch (e) {
      if (now.current === key) setFailed({ key, error: e as Error });
    }
  }, [key, read]);
  useEffect(() => {
    const t = setTimeout(() => void search(), 300);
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
  const { engine } = useWorkspace();
  return useMemo(() => {
    const send = <T>(method: 'POST' | 'PUT', path: string, label: string, body: unknown) =>
      engine.hubSend<T>({ method, path: HUB + path, label, body });
    const now = <T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) =>
      engine.hubNow<T>(method, HUB + path, body);
    return {
      createPost: (b: CreateHubPostRequest) => send<HubPost>('POST', '/posts', 'Post', b),
      updatePost: (id: string, b: UpdateHubPostRequest) => now<HubPost>('PATCH', `/posts/${id}`, b),
      remind: (id: string) => now<{ sent: number }>('POST', `/posts/${id}/remind`),
      deletePost: (id: string) => now<void>('DELETE', `/posts/${id}`),
      engage: (id: string, b: HubPostMe) => send<HubPost>('PUT', `/posts/${id}/me`, 'Reaction', b),
      seen: (postIds: string[]) =>
        now<void>('POST', '/posts/seen', { postIds }).catch(() => undefined),
      comment: (postId: string, b: Omit<CreateHubCommentRequest, 'clientId'>) =>
        send<HubComment>('POST', `/posts/${postId}/comments`, 'Comment', {
          ...b,
          clientId: uuidv7(),
        }),
      updateComment: (id: string, text: string, mentionIds: string[]) =>
        now<HubComment>('PATCH', `/comments/${id}`, { text, mentionIds }),
      deleteComment: (id: string) => now<void>('DELETE', `/comments/${id}`),
      reactComment: (id: string, reaction: HubReaction | null) =>
        send<HubComment>('PUT', `/comments/${id}/me`, 'Reaction', { reaction }),
      createChannel: (b: CreateHubChannelRequest) => now<HubChannelPage>('POST', '/channels', b),
      updateChannel: (id: string, b: UpdateHubChannelRequest) =>
        now<HubChannelPage>('PATCH', `/channels/${id}`, b),
      follow: (id: string, b: HubFollowRequest) =>
        send<HubChannelPage>('PUT', `/channels/${id}/follow`, 'Follow', b),
      member: (id: string, member: boolean) =>
        now<{ channel: HubChannelPage | null }>('PUT', `/channels/${id}/member`, { member }),
      opened: (id: string) => now<void>('POST', `/channels/${id}/opened`).catch(() => undefined),
      recommend: (id: string, userIds: string[]) =>
        now<{ sent: number }>('POST', `/channels/${id}/recommend`, { userIds, note: '' }),
      report: (b: HubReportRequest) => now<void>('POST', '/reports', b),
      decide: (id: string, b: HubDecisionRequest) => now<void>('POST', `/reports/${id}`, b),
      moderatePost: (id: string, b: HubPostAction) =>
        now<HubPost>('POST', `/moderation/posts/${id}`, b),
      moderateComment: (id: string, b: HubCommentAction) =>
        now<HubComment>('POST', `/moderation/comments/${id}`, b),
      limitPerson: (userId: string, b: HubLimitPerson) =>
        now<void>('PUT', `/moderation/people/${userId}`, b),
      /** Makes the report and offers to save or send it. */
      saveInsights: async (query: string, format: HubInsightFile) =>
        openEventFile(
          await engine.hubSource(`${HUB}/insights/file?${query}&format=${format}`),
          `channel-analytics.${format}`,
          format === 'pdf'
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ),
      boardMe: (hidden: boolean) => now<void>('PUT', '/board/me', { hidden }),
      giveBadge: (b: HubGiveBadgeRequest) => now<void>('POST', '/badges', b),
      takeBadge: (userId: string, badgeId: string) =>
        now<void>('DELETE', `/badges/${userId}/${encodeURIComponent(badgeId)}`),
      createCampaign: (b: CreateHubCampaignRequest) => now<HubCampaign>('POST', '/campaigns', b),
      updateCampaign: (id: string, b: UpdateHubCampaignRequest) =>
        now<HubCampaign>('PATCH', `/campaigns/${id}`, b),
      deleteCampaign: (id: string) => now<void>('DELETE', `/campaigns/${id}`),
      answerIdea: (postId: string, b: HubIdeaAnswer) => now<HubPost>('PUT', `/ideas/${postId}`, b),
      addLibrary: (b: CreateHubLibraryRequest) => now<HubLibraryItem>('POST', '/library', b),
      updateLibrary: (id: string, b: UpdateHubLibraryRequest) =>
        now<HubLibraryItem>('PATCH', `/library/${id}`, b),
      removeLibrary: (id: string) => now<void>('DELETE', `/library/${id}`),
      saveBrand: (b: UpdateHubBrandRequest) => now<HubBrand>('PUT', '/brand', b),
      saveSettings: (s: HubSettings) => now<HubSettings>('PUT', '/settings', s),
    };
  }, [engine]);
}

/** Files being added to a post. */
export function useHubFiles(start?: UploadItem[]) {
  const { engine } = useWorkspace();
  return useUploads((f) => engine.hubUpload(f), undefined, start);
}

/** Posts that were on screen, told in batches; each counts once for a person. */
export function useSeenPosts() {
  const { seen } = useHubActions();
  const done = useRef(new Set<string>());
  const waiting = useRef<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  return useCallback(
    (postId: string) => {
      if (done.current.has(postId)) return;
      done.current.add(postId);
      waiting.current.push(postId);
      timer.current ??= setTimeout(() => {
        timer.current = null;
        void seen(waiting.current.splice(0, 50));
      }, 1500);
    },
    [seen],
  );
}
