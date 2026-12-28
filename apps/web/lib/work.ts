'use client';
import * as React from 'react';
import type {
  ApprovalTemplate,
  Board,
  BulkUpdateTasksRequest,
  BulkUpdateTasksResponse,
  CreateApprovalTemplateRequest,
  CreateBoardRequest,
  CreateWorkCommentRequest,
  DelegateApprovalRequest,
  LogTimeRequest,
  ResubmitApprovalRequest,
  UpdateApprovalRequest,
  UpdateBoardRequest,
  BoardRole,
  UploadTicket,
  WorkActivity,
  WorkComment,
  WorkReport,
  Approval,
  CreateApprovalRequest,
  CreateProjectRequest,
  CreateTaskRequest,
  DecideApprovalRequest,
  LinkedRecord,
  ModuleAction,
  ModuleActionDef,
  Project,
  ProjectRole,
  Task,
  UpdateTaskRequest,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { putBytes } from './uploads';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';
import type { WorkEvent } from '@sampledge/offline';

export type RecordWithActions = LinkedRecord & {
  actions: Pick<ModuleActionDef, 'type' | 'label' | 'description'>[];
};

export function useWorkApi() {
  const { getAccessToken } = useAuth();
  const { db, engine } = useEngine();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    return {
      tasks: (q: string) => req<Task[]>('GET', `/v1/tasks?${q}`),
      createTask: (b: CreateTaskRequest) => req<Task>('POST', '/v1/tasks', b),
      updateTask: (id: string, b: UpdateTaskRequest) => req<Task>('PATCH', `/v1/tasks/${id}`, b),
      /**
       * Change a task through the device's action queue: works offline, and edits made
       * before it is sent merge into one request. Returns the task as it will be.
       */
      queueTaskUpdate: async (t: Task, b: UpdateTaskRequest): Promise<Task> => {
        const key = `task|${t.taskId}`;
        const prev = await db.actions.get(key);
        const body = { ...(prev?.state === 'queued' ? (prev.body as object) : {}), ...b };
        await engine.queueAction({
          key,
          method: 'PATCH',
          path: `/v1/tasks/${t.taskId}`,
          body,
          label: `Update task “${t.title}”`,
          conversationId: t.conversationId ?? undefined,
        });
        return { ...t, ...b, updatedAt: new Date().toISOString() } as Task;
      },
      /** Decide while offline: sent on reconnect. The list updates when the server confirms. */
      queueDecision: (a: Approval, b: DecideApprovalRequest) =>
        engine.queueAction({
          key: `decide|${a.approvalId}`,
          method: 'POST',
          path: `/v1/approvals/${a.approvalId}/decision`,
          body: b,
          label: `${b.decision === 'approve' ? 'Approve' : 'Reject'} “${a.title}”`,
          conversationId: a.conversationId ?? undefined,
        }),
      approvals: (q: string) => req<Approval[]>('GET', `/v1/approvals?${q}`),
      createApproval: (b: CreateApprovalRequest) => req<Approval>('POST', '/v1/approvals', b),
      decide: (id: string, b: DecideApprovalRequest) =>
        req<Approval>('POST', `/v1/approvals/${id}/decision`, b),
      cancelApproval: (id: string) => req<Approval>('POST', `/v1/approvals/${id}/cancel`),
      projects: () => req<Project[]>('GET', '/v1/projects'),
      createProject: (b: CreateProjectRequest) => req<Project>('POST', '/v1/projects', b),
      setProjectMember: (id: string, userId: string, role: ProjectRole) =>
        req<Project>('PUT', `/v1/projects/${id}/members/${userId}`, { role }),
      removeProjectMember: (id: string, userId: string) =>
        req<Project>('DELETE', `/v1/projects/${id}/members/${userId}`),
      task: (id: string) => req<Task>('GET', `/v1/tasks/${id}`),
      bulkTasks: (b: BulkUpdateTasksRequest) =>
        req<BulkUpdateTasksResponse>('POST', '/v1/tasks/bulk', b),
      duplicateTask: (id: string) => req<Task>('POST', `/v1/tasks/${id}/duplicate`),
      logTime: (id: string, b: LogTimeRequest) => req<Task>('POST', `/v1/tasks/${id}/time`, b),
      activity: (kind: 'task' | 'approval', id: string) =>
        req<WorkActivity[]>('GET', `/v1/${kind}s/${id}/activity`),
      comments: (kind: 'task' | 'approval', id: string) =>
        req<WorkComment[]>('GET', `/v1/${kind}s/${id}/comments`),
      addComment: (kind: 'task' | 'approval', id: string, b: CreateWorkCommentRequest) =>
        req<WorkComment>('POST', `/v1/${kind}s/${id}/comments`, b),
      editComment: (kind: 'task' | 'approval', id: string, commentId: string, text: string) =>
        req<WorkComment>('PATCH', `/v1/${kind}s/${id}/comments/${commentId}`, { text }),
      deleteComment: (kind: 'task' | 'approval', id: string, commentId: string) =>
        req<WorkComment>('DELETE', `/v1/${kind}s/${id}/comments/${commentId}`),
      /** Uploads a file into a task or approval and returns the updated item. */
      attachFile: async <T>(kind: 'task' | 'approval', id: string, file: File): Promise<T> => {
        const t = await req<UploadTicket>('POST', `/v1/${kind}s/${id}/attachments/upload`, {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
        });
        await putBytes(
          t.uploadUrl,
          file,
          (await getAccessToken()) ?? '',
          () => undefined,
          new AbortController().signal,
        );
        await req('POST', `/v1/uploads/${t.uploadId}/complete`);
        return req<T>('POST', `/v1/${kind}s/${id}/attachments`, { attachmentId: t.uploadId });
      },
      removeFile: <T>(kind: 'task' | 'approval', id: string, attachmentId: string) =>
        req<T>('DELETE', `/v1/${kind}s/${id}/attachments/${attachmentId}`),
      updateApproval: (id: string, b: UpdateApprovalRequest) =>
        req<Approval>('PATCH', `/v1/approvals/${id}`, b),
      approval: (id: string) => req<Approval>('GET', `/v1/approvals/${id}`),
      resubmit: (id: string, b: ResubmitApprovalRequest) =>
        req<Approval>('POST', `/v1/approvals/${id}/resubmit`, b),
      delegate: (id: string, b: DelegateApprovalRequest) =>
        req<Approval>('POST', `/v1/approvals/${id}/delegate`, b),
      remind: (id: string) => req<Approval>('POST', `/v1/approvals/${id}/remind`),
      templates: () => req<ApprovalTemplate[]>('GET', '/v1/approval-templates'),
      createTemplate: (b: CreateApprovalTemplateRequest) =>
        req<ApprovalTemplate>('POST', '/v1/approval-templates', b),
      deleteTemplate: (id: string) => req('DELETE', `/v1/approval-templates/${id}`),
      boards: (archived = false) =>
        req<Board[]>('GET', `/v1/boards${archived ? '?archived=true' : ''}`),
      createBoard: (b: CreateBoardRequest) => req<Board>('POST', '/v1/boards', b),
      updateBoard: (id: string, b: UpdateBoardRequest) =>
        req<Board>('PATCH', `/v1/boards/${id}`, b),
      deleteBoard: (id: string) => req('DELETE', `/v1/boards/${id}`),
      setBoardMember: (id: string, userId: string, role: BoardRole) =>
        req<Board>('PUT', `/v1/boards/${id}/members/${userId}`, { role }),
      removeBoardMember: (id: string, userId: string) =>
        req<Board>('DELETE', `/v1/boards/${id}/members/${userId}`),
      report: (q: string) => req<WorkReport>('GET', `/v1/work/report?${q}`),
      records: (conversationId: string) =>
        req<RecordWithActions[]>(
          'GET',
          `/v1/integrations/records?conversationId=${conversationId}`,
        ),
      runAction: (linkId: string, action: string, note: string, messageId?: string) =>
        req<ModuleAction>('POST', `/v1/integrations/records/${linkId}/actions`, {
          action,
          note,
          messageId,
        }),
    };
  }, [getAccessToken, db, engine]);
}

/**
 * A list fetched over REST, kept live by task/approval socket events, and cached in this
 * identity's IndexedDB so it still shows (read-only) offline.
 */
function useCachedList<T>(
  cacheKey: string,
  fetcher: () => Promise<T[]>,
  live: (prev: T[], e: WorkEvent) => T[] | null,
  /** Other live changes that mean "fetch again". */
  refetchOn: 'project'[] = [],
) {
  const { db, engine, state } = useEngine();
  const [items, setItems] = React.useState<T[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const online = state.online;
  const fetchRef = React.useRef(fetcher);
  fetchRef.current = fetcher;
  const liveRef = React.useRef(live);
  liveRef.current = live;
  const keyRef = React.useRef(cacheKey);
  keyRef.current = cacheKey;

  const refresh = React.useCallback(async () => {
    try {
      const v = await fetchRef.current();
      // The list switched (another conversation) while this was in flight.
      if (keyRef.current !== cacheKey) return;
      setItems(v);
      setError(null);
      void db.meta.put({ key: cacheKey, value: v });
    } catch (e) {
      if (keyRef.current === cacheKey) setError((e as Error).message);
    }
  }, [db, cacheKey]);

  React.useEffect(() => {
    setItems(null);
    setError(null);
    void db.meta.get(cacheKey).then((row) => {
      if (row && keyRef.current === cacheKey) setItems((s) => s ?? (row.value as T[]));
    });
  }, [db, cacheKey]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  // Live events may have been missed while disconnected, and a queued change was refused.
  useEngineChange(['action', ...refetchOn], (e) => {
    if (e.type === 'reconnected' || e.type === 'project' || (e.type === 'action' && !e.ok))
      void refresh();
  });
  React.useEffect(
    () =>
      engine.onWork((e) => {
        setItems((prev) => {
          if (!prev) return prev;
          const next = liveRef.current(prev, e);
          if (next === null) {
            void refresh();
            return prev;
          }
          void db.meta.put({ key: cacheKey, value: next });
          return next;
        });
      }),
    [engine, db, cacheKey, refresh],
  );
  return { items, setItems, error, refresh, online };
}

const ACTIVE = new Set(['open', 'in_progress', 'review', 'blocked']);

export type TaskScope = 'mine' | 'created' | 'watching' | 'involved' | 'board' | 'conversation';

export function useTasks(scope: TaskScope, me: string, conversationId?: string, boardId?: string) {
  const api = useWorkApi();
  const q =
    `scope=${scope}&status=any&limit=500` +
    (conversationId ? `&conversationId=${conversationId}` : '') +
    (boardId ? `&boardId=${boardId}` : '');
  return useCachedList<Task>(
    `work.tasks.${scope}.${conversationId ?? ''}${boardId ?? ''}`,
    // A conversation or board list with nothing open is simply empty.
    () =>
      (scope === 'conversation' && !conversationId) || (scope === 'board' && !boardId)
        ? Promise.resolve([])
        : api.tasks(q),
    (prev, e) => {
      if (e.type === 'board_removed' && scope === 'board' && e.boardId === boardId) return [];
      if (e.type !== 'task') return prev;
      const t = e.task;
      const belongs =
        !t.archivedAt &&
        (scope === 'mine'
          ? t.assigneeIds.includes(me)
          : scope === 'created'
            ? t.createdBy === me
            : scope === 'watching'
              ? t.watcherIds.includes(me)
              : scope === 'involved'
                ? t.assigneeIds.includes(me) || t.createdBy === me || t.watcherIds.includes(me)
                : scope === 'board'
                  ? t.boardId === boardId
                  : t.conversationId === conversationId);
      const had = prev.some((x) => x.taskId === t.taskId);
      if (!had) return belongs ? [t, ...prev] : prev;
      return belongs
        ? prev.map((x) => (x.taskId === t.taskId ? t : x))
        : prev.filter((x) => x.taskId !== t.taskId);
    },
  );
}

export type ApprovalScope =
  'to_decide' | 'requested' | 'watching' | 'decided_by_me' | 'conversation';

export function useApprovals(scope: ApprovalScope, me: string, conversationId?: string) {
  const api = useWorkApi();
  const q = `scope=${scope}&status=any${conversationId ? `&conversationId=${conversationId}` : ''}`;
  return useCachedList<Approval>(
    `work.approvals.${scope}.${conversationId ?? ''}`,
    () => (scope === 'conversation' && !conversationId ? Promise.resolve([]) : api.approvals(q)),
    (prev, e) => {
      if (e.type !== 'approval') return prev;
      const a = e.approval;
      const belongs =
        scope === 'to_decide'
          ? a.approverIds.includes(me)
          : scope === 'requested'
            ? a.requesterId === me
            : scope === 'watching'
              ? a.watcherIds.includes(me)
              : scope === 'decided_by_me'
                ? a.decisions.some((d) => d.userId === me)
                : a.conversationId === conversationId;
      const rest = prev.filter((x) => x.approvalId !== a.approvalId);
      return belongs ? [a, ...rest] : rest;
    },
  );
}

/** Boards I'm on, live. */
export function useBoards() {
  const api = useWorkApi();
  return useCachedList<Board>(
    'work.boards',
    () => api.boards(),
    (prev, e) => {
      if (e.type === 'board_removed') return prev.filter((b) => b.boardId !== e.boardId);
      if (e.type === 'board') {
        const rest = prev.filter((b) => b.boardId !== e.board.boardId);
        return e.board.archivedAt ? rest : [e.board, ...rest];
      }
      // Card counts change with tasks on boards.
      if (e.type === 'task' && e.task.boardId) return null;
      return prev;
    },
  );
}

/** Comments and history of one task or approval, kept live. */
export function useWorkThread(kind: 'task' | 'approval', id: string | null) {
  const api = useWorkApi();
  const { engine } = useEngine();
  const [comments, setComments] = React.useState<WorkComment[] | null>(null);
  const [activity, setActivity] = React.useState<WorkActivity[] | null>(null);
  const refresh = React.useCallback(async () => {
    if (!id) return;
    const [c, a] = await Promise.all([
      api.comments(kind, id).catch(() => null),
      api.activity(kind, id).catch(() => null),
    ]);
    if (c) setComments(c);
    if (a) setActivity(a);
  }, [api, kind, id]);
  React.useEffect(() => {
    setComments(null);
    setActivity(null);
    void refresh();
  }, [refresh]);
  React.useEffect(
    () =>
      engine.onWork((e) => {
        if (e.type === 'comment' && e.comment.target.id === id) {
          setComments((cur) => {
            const rest = (cur ?? []).filter((c) => c.commentId !== e.comment.commentId);
            return [...rest, e.comment].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          });
          void api
            .activity(kind, id)
            .then(setActivity)
            .catch(() => undefined);
        }
        if (
          (e.type === 'task' && e.task.taskId === id) ||
          (e.type === 'approval' && e.approval.approvalId === id)
        )
          void api
            .activity(kind, id)
            .then(setActivity)
            .catch(() => undefined);
      }),
    [engine, api, kind, id],
  );
  return { comments, activity, setComments, refresh };
}

export function useProjects() {
  const api = useWorkApi();
  // Counts change with every task: refetch on work events rather than patching locally.
  return useCachedList<Project>(
    'work.projects',
    () => api.projects(),
    () => null,
    ['project'],
  );
}

export const isActiveTask = (t: Pick<Task, 'status'>) => ACTIVE.has(t.status);

export function sortTasks(tasks: Task[]) {
  const pr = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
  return [...tasks].sort((a, b) => {
    const act = Number(isActiveTask(b)) - Number(isActiveTask(a));
    if (act) return act;
    const da = a.dueAt ? Date.parse(a.dueAt) : Infinity;
    const dbb = b.dueAt ? Date.parse(b.dueAt) : Infinity;
    if (da !== dbb) return da - dbb;
    return pr[a.priority] - pr[b.priority];
  });
}

export function dueLabel(iso: string | null): { text: string; overdue: boolean } | null {
  if (!iso) return null;
  const d = new Date(iso);
  const days = Math.round((d.getTime() - Date.now()) / 86_400_000);
  const text =
    days === 0
      ? 'Due today'
      : days === 1
        ? 'Due tomorrow'
        : days === -1
          ? 'Due yesterday'
          : days < 0
            ? `${-days} days overdue`
            : `Due ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  return { text, overdue: d.getTime() < Date.now() };
}

/**
 * "Open this task / approval / board" from anywhere (a notification, a push click, a chat card).
 * The hub picks it up when it mounts or, if already open, at once.
 */
export type WorkOpenRequest = { taskId?: string; approvalId?: string; boardId?: string };
let pendingWorkOpen: WorkOpenRequest | null = null;
const workOpenListeners = new Set<(o: WorkOpenRequest) => void>();
export function openWorkItem(o: WorkOpenRequest) {
  pendingWorkOpen = o;
  for (const l of workOpenListeners) l(o);
}
export function useWorkOpenRequests(cb: (o: WorkOpenRequest) => void) {
  const ref = React.useRef(cb);
  ref.current = cb;
  React.useEffect(() => {
    const run = (o: WorkOpenRequest) => {
      pendingWorkOpen = null;
      ref.current(o);
    };
    if (pendingWorkOpen) run(pendingWorkOpen);
    workOpenListeners.add(run);
    return () => {
      workOpenListeners.delete(run);
    };
  }, []);
}

/** A work card's "Open" (detail: a notification target); the workspace opens the exact item. */
export const OPEN_TARGET_EVENT = 'sc:open-target';

/**
 * Brings one item of a list into view and lights it up for a moment: a project or app opened
 * from a notification. Items carry `data-focus-id`.
 */
export function useFocusItem(id: string | null | undefined, ready: boolean, done?: () => void) {
  const doneRef = React.useRef(done);
  doneRef.current = done;
  React.useEffect(() => {
    if (!id || !ready) return;
    const el = document.querySelector<HTMLElement>(`[data-focus-id="${CSS.escape(id)}"]`);
    if (el) {
      el.scrollIntoView({ block: 'center' });
      el.animate(
        [
          { outline: '3px solid var(--color-accent)', outlineOffset: '2px' },
          { outline: '3px solid transparent', outlineOffset: '2px' },
        ],
        { duration: 2600, easing: 'ease-in' },
      );
    }
    doneRef.current?.();
  }, [id, ready]);
}
