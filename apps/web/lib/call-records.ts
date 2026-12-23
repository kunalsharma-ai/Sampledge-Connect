'use client';
import * as React from 'react';
import type {
  CallNote,
  CallNoteHistory,
  CallNoteList,
  CallRecord,
  CallRecordExport,
  CallRecordExportLink,
  CallRecordList,
  CallRecordState,
  CallRecordTab,
  CallRecordingRules,
  CallRecordingRulesView,
  CallTranscript,
  CreateCallNote,
  EditTranscript,
  LiveTranscript,
  SpeakerTurns,
  StartCallRecording,
  UpdateCallNote,
} from '@sampledge/contracts';
import { apiRequest, ApiFailure } from './api';
import { API_URL } from './config';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/** List filters (Recordings & transcripts): type, person, what was kept, dates. */
export interface CallRecordFilters {
  media?: 'audio' | 'video';
  participant?: string;
  has?: 'recording' | 'transcript' | 'notes';
  from?: string;
  to?: string;
}

/** Call Recordings & Transcripts API (docs/call-records.md). */
export function callRecordsApi(getToken: () => Promise<string | null>) {
  const req = async <T>(method: string, path: string, body?: unknown) =>
    apiRequest<T>(method, path, { token: await getToken(), body });
  return {
    state: (callId: string) => req<CallRecordState>('GET', `/v1/calls/${callId}/record`),
    start: (callId: string, body: StartCallRecording) =>
      req<CallRecord>('POST', `/v1/calls/${callId}/record`, body),
    /** Answers one request (its id), so a late click never answers a newer one. */
    consent: (recordId: string, accept: boolean, requestId?: string) =>
      req<CallRecord>('POST', `/v1/call-records/${recordId}/consent`, { accept, requestId }),
    /** `failure`: why this browser could not record (kept on the request). */
    stop: (recordId: string, failure?: string) =>
      req<CallRecord>('POST', `/v1/call-records/${recordId}/stop`, failure ? { failure } : {}),
    pause: (recordId: string) => req<CallRecord>('POST', `/v1/call-records/${recordId}/pause`),
    resume: (recordId: string) => req<CallRecord>('POST', `/v1/call-records/${recordId}/resume`),
    liveTranscript: (callId: string) =>
      req<LiveTranscript>('GET', `/v1/calls/${callId}/live-transcript`),
    createFile: (
      recordId: string,
      body: { sessionId: string; kind: 'audio' | 'video'; mimeType: string; instanceId?: string },
    ) =>
      req<{ fileId: string; nextSeq: number }>('POST', `/v1/call-records/${recordId}/files`, body),
    complete: (recordId: string, fileId: string, body: { durationMs: number; chunks: number }) =>
      req<CallRecord>('POST', `/v1/call-records/${recordId}/files/${fileId}/complete`, body),
    speakers: (recordId: string, body: SpeakerTurns) =>
      req<{ ok: true }>('POST', `/v1/call-records/${recordId}/speakers`, body),
    /** One upload piece. Resolves with the next piece the server expects. */
    putChunk: async (recordId: string, fileId: string, seq: number, blob: Blob) => {
      const res = await fetch(
        `${API_URL}/v1/call-records/${recordId}/files/${fileId}/chunks/${seq}`,
        {
          method: 'PUT',
          headers: {
            'content-type': 'application/octet-stream',
            authorization: `Bearer ${await getToken()}`,
          },
          body: blob,
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        nextSeq?: number;
        error?: { code: string; message: string; details?: { nextSeq?: number } };
      };
      if (res.status === 409 && typeof json.error?.details?.nextSeq === 'number')
        return { nextSeq: json.error.details.nextSeq, gap: true };
      if (!res.ok)
        throw new ApiFailure(res.status, {
          code: (json.error?.code as never) ?? 'UNAVAILABLE',
          message: json.error?.message ?? `HTTP ${res.status}`,
        });
      return { nextSeq: json.nextSeq ?? seq + 1, gap: false };
    },
    list: (q: { tab: CallRecordTab; q?: string; before?: string } & CallRecordFilters) => {
      const p = new URLSearchParams({ tab: q.tab });
      if (q.q) p.set('q', q.q);
      if (q.media) p.set('media', q.media);
      if (q.participant) p.set('participant', q.participant);
      if (q.has) p.set('has', q.has);
      if (q.from) p.set('from', q.from);
      if (q.to) p.set('to', q.to);
      if (q.before) p.set('before', q.before);
      return req<CallRecordList>('GET', `/v1/call-records?${p}`);
    },
    get: (recordId: string) => req<CallRecord>('GET', `/v1/call-records/${recordId}`),
    remove: (recordId: string) => req<{ deleted: true }>('DELETE', `/v1/call-records/${recordId}`),
    share: (recordId: string, userIds: string[]) =>
      req<CallRecord>('POST', `/v1/call-records/${recordId}/share`, { userIds }),
    unshare: (recordId: string, userId: string) =>
      req<CallRecord>('DELETE', `/v1/call-records/${recordId}/share/${userId}`),
    removeFile: (recordId: string, fileId: string) =>
      req<{ deleted: true }>('DELETE', `/v1/call-records/${recordId}/files/${fileId}`),
    fileUrl: (recordId: string, fileId: string, download = false) =>
      req<{ url: string; fileName: string; mimeType: string }>(
        'GET',
        `/v1/call-records/${recordId}/files/${fileId}/url${download ? '?download=1' : ''}`,
      ),
    exportLink: (recordId: string, what: CallRecordExport) =>
      req<CallRecordExportLink>('POST', `/v1/call-records/${recordId}/export`, {
        what,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    activity: (recordId: string) =>
      req<{ items: { action: string; actorName: string; at: string }[] }>(
        'GET',
        `/v1/call-records/${recordId}/activity`,
      ),
    transcript: (recordId: string) =>
      req<CallTranscript>('GET', `/v1/call-records/${recordId}/transcript`),
    editTranscript: (recordId: string, body: EditTranscript) =>
      req<CallTranscript>('PATCH', `/v1/call-records/${recordId}/transcript`, body),
    requestTranscript: (recordId: string) =>
      req<CallTranscript>('POST', `/v1/call-records/${recordId}/transcript`),
    notes: (q: { recordId?: string; callId?: string; q?: string; followUps?: boolean }) => {
      const p = new URLSearchParams();
      if (q.recordId) p.set('recordId', q.recordId);
      if (q.callId) p.set('callId', q.callId);
      if (q.q) p.set('q', q.q);
      if (q.followUps) p.set('followUps', '1');
      return req<CallNoteList>('GET', `/v1/call-notes?${p}`);
    },
    createNote: (body: CreateCallNote) => req<CallNote>('POST', '/v1/call-notes', body),
    updateNote: (noteId: string, body: UpdateCallNote) =>
      req<CallNote>('PATCH', `/v1/call-notes/${noteId}`, body),
    removeNote: (noteId: string) => req<{ deleted: true }>('DELETE', `/v1/call-notes/${noteId}`),
    noteHistory: (noteId: string) =>
      req<CallNoteHistory>('GET', `/v1/call-notes/${noteId}/history`),
    rules: () => req<CallRecordingRulesView>('GET', '/v1/admin/call-recording-rules'),
    saveRules: (rules: CallRecordingRules, fileRetentionDays?: number | null) =>
      req<CallRecordingRulesView>('PUT', '/v1/admin/call-recording-rules', {
        rules,
        ...(fileRetentionDays !== undefined ? { fileRetentionDays } : {}),
      }),
  };
}
export type CallRecordsApi = ReturnType<typeof callRecordsApi>;

export function useCallRecordsApi(): CallRecordsApi {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => callRecordsApi(getAccessToken), [getAccessToken]);
}

/** Refetch when a record changes on any device (`callrecord:changed`) or after a reconnect. */
export function useCallRecordChange(
  fn: (e: { recordId?: string; callId?: string; noteId?: string }) => void,
) {
  useEngineChange(['callRecord'], (e) => fn(e.type === 'callRecord' ? e : {}));
}

/** The record list for a tab and search, newest first. */
export function useCallRecordList(tab: CallRecordTab, q: string, filters: CallRecordFilters = {}) {
  const { media, participant, has, from, to } = filters;
  const api = useCallRecordsApi();
  const { state } = useEngine();
  const online = state.online;
  const [data, setData] = React.useState<CallRecordList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const load = React.useCallback(
    async (before?: string) => {
      try {
        const r = await api.list({
          tab,
          q: q || undefined,
          media,
          participant,
          has,
          from,
          to,
          before,
        });
        setData((cur) => (before && cur ? { ...r, items: [...cur.items, ...r.items] } : r));
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [api, tab, q, media, participant, has, from, to],
  );
  React.useEffect(() => {
    setData(null);
    const t = setTimeout(() => void load(), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q, online]);
  useCallRecordChange(() => void load());
  // While something is recording or processing, refresh now and then as well.
  const busy = data?.items.some(
    (r) => r.status === 'recording' || r.status === 'processing' || r.status === 'consent',
  );
  React.useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void load(), 8000);
    return () => clearInterval(t);
  }, [busy, load]);
  return {
    data,
    error,
    reload: () => load(),
    loadingMore,
    loadMore: async () => {
      if (!data?.nextBefore) return;
      setLoadingMore(true);
      await load(data.nextBefore);
      setLoadingMore(false);
    },
  };
}

/** Saves a text download through a signed link (works in every browser). */
export async function downloadExport(
  api: CallRecordsApi,
  recordId: string,
  what: CallRecordExport,
) {
  const link = await api.exportLink(recordId, what);
  const a = document.createElement('a');
  a.href = absoluteApiUrl(link.url);
  a.download = link.fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Signed file links from the API are absolute (PUBLIC_API_URL) or start with /v1. */
export function absoluteApiUrl(url: string): string {
  if (/^https?:/.test(url) || url.startsWith(API_URL)) return url;
  return API_URL + url;
}
