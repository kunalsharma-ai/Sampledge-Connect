import {
  uuidv7,
  type CreateHubChannelRequest,
  type CreateHubCommentRequest,
  type CreateHubPostRequest,
  type HubBrand,
  type HubChangedEvent,
  type HubChannelPage,
  type HubChannelPerson,
  type HubComment,
  type HubDecisionRequest,
  type HubFollowRequest,
  type HubListPage,
  type HubPost,
  type HubPostMe,
  type HubPerson,
  type HubReaderList,
  type HubReaders,
  type HubReportItem,
  type HubReportRequest,
  type HubSettings,
  type UpdateHubBrandRequest,
  type UpdateHubChannelRequest,
  type UpdateHubPostRequest,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef } from 'react';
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
 * Teams & Channels on the phone (docs/community-hub.md): the same routes and the same live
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
export const useHubRead = <T>(path: string) => useRemote<T>(useSource(frame), HUB + path);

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
      likeComment: (id: string, liked: boolean) =>
        send<HubComment>('PUT', `/comments/${id}/me`, 'Like', { liked }),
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
