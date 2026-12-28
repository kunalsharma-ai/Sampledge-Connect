import {
  uuidv7,
  type CreateVoiceRequest,
  type ModerateIdeaRequest,
  type UpdateMyVoiceRequest,
  type UpdateVoiceRequest,
  type VoiceIdeaMe,
  type VoicePage,
  type VoicePrefs,
  type VoiceRatingRequest,
  type VoiceReplyRequest,
  type VoiceReportReason,
  type VoiceRoute,
} from '@sampledge/contracts';
import { useEffect, useMemo, useState } from 'react';
import type { PendingVoice } from '../db/work';
import { useWorkspace } from './AppProvider';
import { useRemote, useRemoteList, useUploads, type RemoteSource } from './useRemote';

/**
 * Your Voice on the phone (docs/your-voice.md). The same routes as the web: the copy seen last
 * shows at once (offline too), then the server's, and open screens follow live changes. What
 * people send goes through the phone's queue; the desk's changes are asked directly.
 */
export type VoiceBase = '/v1/voice' | '/v1/voice-desk';

const useSource = (): RemoteSource => {
  const { engine } = useWorkspace();
  return useMemo(
    () => ({
      cached: (path) => engine.supportCached(path),
      load: (path) => engine.supportLoad(path),
      get: (path) => engine.voiceNow('GET', path),
      follow: (reload) => engine.events.on('support', reload),
    }),
    [engine],
  );
};
export const useVoice = <T>(path: string | null) => useRemote<T>(useSource(), path);
export const useVoiceList = <T, P extends VoicePage<T> = VoicePage<T>>(
  path: string | null,
  idOf: (item: T) => string,
) => useRemoteList<T, P>(useSource(), path, idOf);

/** Changes made here that have not reached the server yet. */
export function useVoicePending(): PendingVoice[] {
  const { engine } = useWorkspace();
  const [pending, setPending] = useState<PendingVoice[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => void engine.supportPending().then((p) => live && setPending(p));
    read();
    const off = engine.events.on('support', read);
    const offWork = engine.store.work.events.on('changed', (e) => e.kind === 'support' && read());
    return () => {
      live = false;
      off();
      offWork();
    };
  }, [engine]);
  return pending;
}

export function useVoiceActions(base: VoiceBase = '/v1/voice') {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const sub = (id: string) => `${base}/submissions/${id}`;
    const idea = (id: string) => `${base}/ideas/${id}`;
    const queue = (method: 'POST' | 'PUT' | 'PATCH', path: string, label: string, body: unknown) =>
      engine.supportAct({ method, path, body, label });
    return {
      send: (b: Omit<CreateVoiceRequest, 'clientId'>, clientId: string) =>
        queue('POST', '/v1/voice/submissions', `Send “${b.title}”`, { ...b, clientId }),
      reply: (id: string, title: string, b: Omit<VoiceReplyRequest, 'clientId'>) =>
        queue('POST', `${sub(id)}/replies`, `Reply to “${title}”`, { ...b, clientId: uuidv7() }),
      read: (id: string) => engine.voiceNow('POST', `${sub(id)}/read`, {}).catch(() => undefined),
      updateMine: (id: string, title: string, b: UpdateMyVoiceRequest) =>
        queue('PATCH', sub(id), `Update “${title}”`, b),
      rate: (id: string, title: string, b: VoiceRatingRequest) =>
        queue('PUT', `${sub(id)}/rating`, `Rate “${title}”`, b),
      helpful: (id: string, replyId: string, helpful: boolean | null) =>
        queue('PUT', `${sub(id)}/replies/${replyId}/helpful`, 'Mark an answer', { helpful }),
      prefs: (p: VoicePrefs) => queue('PUT', '/v1/voice/me/prefs', 'Your Voice email choice', p),
      engage: (id: string, b: VoiceIdeaMe) => queue('PUT', `${idea(id)}/me`, 'Support an idea', b),
      comment: (id: string, text: string) =>
        queue('POST', `${idea(id)}/comments`, 'Comment', { clientId: uuidv7(), text }),
      report: (id: string, reason: VoiceReportReason, commentId: string | null) =>
        queue('POST', `${idea(id)}/report`, 'Report', { reason, commentId }),
      removeComment: (id: string, commentId: string) =>
        engine.voiceNow('DELETE', `${idea(id)}/comments/${commentId}`),
      // The team
      update: (id: string, b: UpdateVoiceRequest) => engine.voiceNow('PATCH', sub(id), b),
      note: (id: string, text: string) =>
        engine.voiceNow('POST', `${sub(id)}/notes`, { clientId: uuidv7(), text }),
      merge: <T>(id: string, intoRef: string) =>
        engine.voiceNow<T>('POST', `${sub(id)}/merge`, { intoRef }),
      moderate: (id: string, b: ModerateIdeaRequest) => engine.voiceNow('PATCH', idea(id), b),
      /** A refused change the person gave up on. */
      discard: async (id: string) => {
        await engine.store.work.discardAction(id);
        engine.refreshSupport();
      },
    };
  }, [engine, base]);
}

/** Files being added to a submission or reply: uploaded right away, sent by id. */
export function useVoiceFiles(base: VoiceBase, route: VoiceRoute) {
  const { engine } = useWorkspace();
  return useUploads(
    (f) => engine.voiceUpload(base, { ...f, route }),
    (id) => void engine.voiceNow('DELETE', `${base}/uploads/${id}`).catch(() => undefined),
  );
}
export type VoiceFiles = ReturnType<typeof useVoiceFiles>;
