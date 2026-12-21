'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  overlayLoop,
  uuidv7,
  type LoopChange,
  type LoopConflict,
  type LoopDraft,
  type LoopOp,
  type LoopResponse,
  type LoopView,
} from '@sampledge/contracts';
import type { PendingAction } from '@sampledge/offline';
import { apiRequest } from './api';
import { useEngine } from './engine';

type Token = () => Promise<string | null>;

export interface LoopRevision {
  version: number;
  userId: string;
  at: string;
  changes: LoopChange[];
}

export const loopApi = {
  history: async (t: Token, messageId: string, before?: number) =>
    apiRequest<{ revisions: LoopRevision[] }>(
      'GET',
      `/v1/messages/${messageId}/loop/history${before ? `?before=${before}` : ''}`,
      { token: await t() },
    ),
  mine: async (t: Token, messageId: string) =>
    apiRequest<{ vote: string[]; answers: Record<string, string> | null }>(
      'GET',
      `/v1/messages/${messageId}/loop/mine`,
      { token: await t() },
    ),
  responses: async (t: Token, messageId: string) =>
    apiRequest<{ responses: LoopResponse[] }>('GET', `/v1/messages/${messageId}/loop/responses`, {
      token: await t(),
    }),
};

const TEXT_KEYS = new Set(['set', 'title']);

/** Queue key: a text field's edits coalesce while waiting; everything else stays separate. */
export function loopActionKey(messageId: string, ops: LoopOp[], opId: string): string {
  if (ops.length === 1) {
    const o = ops[0]!;
    if (o.op === 'set') return `loop|${messageId}|${o.item}|${o.key}`;
    if (o.op === 'title') return `loop|${messageId}|title`;
    if (o.op === 'vote') return `loop|${messageId}|vote`;
    if (o.op === 'respond') return `loop|${messageId}|respond`;
  }
  return `loop|${messageId}|${opId}`;
}

export interface LoopFailure {
  key: string;
  ops: LoopOp[];
  message: string;
  conflict: LoopConflict | null;
}

/**
 * A live component: the server's view with this device's queued changes on top, a way to queue
 * more (they go out right away when online and wait offline), and changes the server refused.
 */
export function useLiveLoop(messageId: string, conversationId: string, view: LoopView, me: string) {
  const { db, engine } = useEngine();
  const actions = useLiveQuery(
    () => db.actions.where('messageId').equals(messageId).toArray(),
    [db, messageId],
  ) as PendingAction[] | undefined;
  const mine = (actions ?? []).filter((a) => a.key.startsWith(`loop|${messageId}|`));
  const queued = mine
    .filter((a) => a.state === 'queued')
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((a) => a.body as { ops: LoopOp[] });
  const shown = React.useMemo(
    () => overlayLoop(view, queued, me),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, JSON.stringify(queued), me],
  );
  const failures: LoopFailure[] = mine
    .filter((a) => a.state === 'failed')
    .map((a) => {
      const details = a.lastError?.details as { loopConflict?: LoopConflict } | undefined;
      return {
        key: a.key,
        ops: (a.body as { ops: LoopOp[] }).ops,
        message: a.lastError?.message ?? 'Couldn’t save this change',
        conflict: details?.loopConflict ?? null,
      };
    });
  const send = React.useCallback(
    (ops: LoopOp[], label = 'Edit Loop component') => {
      if (!ops.length) return;
      const opId = uuidv7();
      void engine.queueAction({
        key: loopActionKey(messageId, ops, opId),
        method: 'POST',
        path: `/v1/messages/${messageId}/loop`,
        body: { opId, ops },
        label,
        conversationId,
        messageId,
      });
    },
    [engine, messageId, conversationId],
  );
  /** Keep mine: send the refused text again over theirs. */
  const overwrite = React.useCallback(
    (f: LoopFailure) => {
      void engine.discardAction(f.key);
      send(f.ops.map((o) => (TEXT_KEYS.has(o.op) ? { ...o, base: undefined } : o)) as LoopOp[]);
    },
    [engine, send],
  );
  const dismiss = React.useCallback((f: LoopFailure) => void engine.discardAction(f.key), [engine]);
  const voteAction = mine.find((a) => a.key === `loop|${messageId}|vote` && a.state === 'queued');
  const pendingVote = voteAction
    ? ((voteAction.body as { ops: { options?: string[] }[] }).ops[0]?.options ?? null)
    : null;
  return { view: shown, send, failures, overwrite, dismiss, pending: queued.length, pendingVote };
}

/** Composer drafts survive switching chats and reloads (per conversation, this device). */
export function loadLoopDraft(conversationId: string): LoopDraft | null {
  try {
    const raw = localStorage.getItem(`sc.loopDraft.${conversationId}`);
    return raw ? (JSON.parse(raw) as LoopDraft) : null;
  } catch {
    return null;
  }
}
export function saveLoopDraft(conversationId: string, d: LoopDraft | null) {
  try {
    if (d) localStorage.setItem(`sc.loopDraft.${conversationId}`, JSON.stringify(d));
    else localStorage.removeItem(`sc.loopDraft.${conversationId}`);
  } catch {
    /* private mode: the draft just doesn't survive a reload */
  }
}
