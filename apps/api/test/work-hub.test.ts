import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Approval,
  type ApprovalTemplate,
  type Attachment,
  type Board,
  type BulkUpdateTasksResponse,
  type NotificationPage,
  type Session,
  type Task,
  type UploadTicket,
  type WorkActivity,
  type WorkComment,
  type WorkReport,
} from '@sampledge/contracts';
import { WorkRemindersService } from '../src/work/work-reminders.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Tasks & Approvals hub (docs/work.md): boards, cards, comments, multi-stage approvals. */
let h: Harness;
let owner: Session;
let ravi: Session;
let lena: Session;
let marco: Session;
let board: Board;

const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const notes = async (s: Session) =>
  (await as<NotificationPage>(s, 'GET', '/v1/notifications?limit=50')).body.items;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Acme Research');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  lena = await inviteAndLogin(h, owner, t.slug, 'Lena Fischer');
  marco = await inviteAndLogin(h, owner, t.slug, 'Marco Rossi');
}, 60_000);
afterAll(() => h?.close());

describe('boards', () => {
  it('creates a board from a template; only members see it', async () => {
    const r = await as<Board>(ravi, 'POST', '/v1/boards', {
      name: 'Q1 Launch',
      template: 'kanban',
      color: 'violet',
      memberIds: [lena.user.userId],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    board = r.body;
    expect(board.stacks.map((s) => s.name)).toEqual(['To do', 'In progress', 'Review', 'Done']);
    expect(board.myRole).toBe('admin');
    expect(board.members).toContainEqual({ userId: lena.user.userId, role: 'editor' });
    const marcoList = await as<Board[]>(marco, 'GET', '/v1/boards');
    expect(marcoList.body.some((b) => b.boardId === board.boardId)).toBe(false);
    expect((await as(marco, 'GET', `/v1/boards/${board.boardId}`)).status).toBe(404);
    // The workspace owner manages everything.
    expect((await as(owner, 'GET', `/v1/boards/${board.boardId}`)).status).toBe(200);
  });

  it('viewers cannot add cards; editors can', async () => {
    await as(ravi, 'PUT', `/v1/boards/${board.boardId}/members/${marco.user.userId}`, {
      role: 'viewer',
    });
    const denied = await as(marco, 'POST', '/v1/tasks', {
      title: 'Nope',
      boardId: board.boardId,
    });
    expect(denied.status).toBe(403);
    const ok = await as<Task>(lena, 'POST', '/v1/tasks', {
      title: 'Draft launch email',
      boardId: board.boardId,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.stackId).toBe(board.stacks[0]!.stackId);
    // Viewers still see the cards.
    const seen = await as<Task[]>(
      marco,
      'GET',
      `/v1/tasks?scope=board&boardId=${board.boardId}&status=any`,
    );
    expect(seen.body.map((t) => t.title)).toContain('Draft launch email');
  });

  it('moving a card to a list with a status changes its status, and back', async () => {
    const t = (
      await as<Task>(ravi, 'POST', '/v1/tasks', {
        title: 'Book venue',
        boardId: board.boardId,
        assigneeIds: [lena.user.userId],
      })
    ).body;
    const review = board.stacks.find((s) => s.status === 'review')!;
    const moved = await as<Task>(ravi, 'PATCH', `/v1/tasks/${t.taskId}`, {
      stackId: review.stackId,
      position: 5,
    });
    expect(moved.body.status).toBe('review');
    const done = await as<Task>(lena, 'PATCH', `/v1/tasks/${t.taskId}`, { status: 'done' });
    expect(done.body.stackId).toBe(board.stacks.find((s) => s.status === 'done')!.stackId);
    expect(done.body.completedAt).not.toBeNull();
    const act = await as<WorkActivity[]>(ravi, 'GET', `/v1/tasks/${t.taskId}/activity`);
    expect(act.body.map((a) => a.action)).toEqual(
      expect.arrayContaining(['created', 'moved', 'status']),
    );
  });

  it('a list with cards cannot be deleted', async () => {
    const r = await as(ravi, 'PATCH', `/v1/boards/${board.boardId}`, {
      stacks: board.stacks.slice(1),
    });
    expect(r.status).toBe(409);
    const renamed = await as<Board>(ravi, 'PATCH', `/v1/boards/${board.boardId}`, {
      stacks: [...board.stacks, { stackId: 'ideas', name: 'Ideas', status: null }],
      labels: [{ name: 'Urgent', color: 'rose' }],
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body.stacks.at(-1)!.name).toBe('Ideas');
  });
});

describe('task details', () => {
  let task: Task;
  it('creates a task with checklist, watchers, labels, dates and repeat; assignees are told', async () => {
    const r = await as<Task>(ravi, 'POST', '/v1/tasks', {
      title: 'Weekly status report',
      description: 'Summarise fieldwork',
      priority: 'high',
      assigneeIds: [lena.user.userId],
      watcherIds: [marco.user.userId],
      labels: ['Reporting', 'Reporting'],
      startAt: '2027-01-04T09:00:00.000Z',
      dueAt: '2027-01-08T17:00:00.000Z',
      estimateMinutes: 90,
      recurrence: { freq: 'weekly', interval: 1 },
      checklist: [
        { itemId: 'a', text: 'Collect numbers' },
        { itemId: 'b', text: 'Write summary', assigneeId: lena.user.userId },
      ],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    task = r.body;
    expect(task.labels).toEqual(['Reporting']);
    expect(task.checklist).toHaveLength(2);
    const n = await notes(lena);
    expect(n.some((x) => x.taskId === task.taskId && x.kind === 'task')).toBe(true);
    // Watchers see it.
    const watching = await as<Task[]>(marco, 'GET', '/v1/tasks?scope=watching&status=any');
    expect(watching.body.map((t) => t.taskId)).toContain(task.taskId);
  });

  it('ticks checklist items, logs time and keeps a history', async () => {
    const r = await as<Task>(lena, 'PATCH', `/v1/tasks/${task.taskId}`, {
      checklist: task.checklist.map((i) => (i.itemId === 'a' ? { ...i, done: true } : i)),
    });
    expect(r.body.checklist.find((i) => i.itemId === 'a')!.done).toBe(true);
    const t = await as<Task>(lena, 'POST', `/v1/tasks/${task.taskId}/time`, {
      minutes: 45,
      note: 'Pulled the numbers',
    });
    expect(t.body.timeSpentMinutes).toBe(45);
    const act = (await as<WorkActivity[]>(ravi, 'GET', `/v1/tasks/${task.taskId}/activity`)).body;
    expect(act.find((a) => a.action === 'checklist')!.detail).toContain('Collect numbers');
    expect(act.find((a) => a.action === 'time_logged')!.minutes).toBe(45);
  });

  it('comments notify the people on the task, mentions notify the mentioned', async () => {
    const c = await as<WorkComment>(lena, 'POST', `/v1/tasks/${task.taskId}/comments`, {
      text: 'Numbers are in, @Marco please check',
      mentionIds: [marco.user.userId],
      clientRequestId: uuidv7(),
    });
    expect(c.status).toBe(201);
    const mn = await notes(marco);
    expect(mn.some((x) => x.kind === 'mention' && x.taskId === task.taskId)).toBe(true);
    const rn = await notes(ravi);
    expect(rn.some((x) => x.kind === 'work_update' && x.preview.includes('Numbers are in'))).toBe(
      true,
    );
    const list = await as<WorkComment[]>(ravi, 'GET', `/v1/tasks/${task.taskId}/comments`);
    expect(list.body).toHaveLength(1);
    expect((await as<Task>(ravi, 'GET', `/v1/tasks/${task.taskId}`)).body.commentCount).toBe(1);
    // Only the author edits; the author or the creator deletes.
    expect(
      (
        await as(ravi, 'PATCH', `/v1/tasks/${task.taskId}/comments/${c.body.commentId}`, {
          text: 'x',
        })
      ).status,
    ).toBe(403);
    const del = await as<WorkComment>(
      ravi,
      'DELETE',
      `/v1/tasks/${task.taskId}/comments/${c.body.commentId}`,
    );
    expect(del.body.deletedAt).not.toBeNull();
    expect(del.body.text).toBe('');
  });

  it('anyone who can see a task may watch it, but not change it', async () => {
    const outsiderTask = (
      await as<Task>(ravi, 'POST', '/v1/tasks', {
        title: 'Board-only card',
        boardId: board.boardId,
      })
    ).body;
    // Marco is a viewer of the board.
    const watch = await as<Task>(marco, 'PATCH', `/v1/tasks/${outsiderTask.taskId}`, {
      watcherIds: [marco.user.userId],
    });
    expect(watch.status).toBe(200);
    const edit = await as(marco, 'PATCH', `/v1/tasks/${outsiderTask.taskId}`, { title: 'Hacked' });
    expect(edit.status).toBe(403);
  });

  it('finishing a repeating task creates the next one, once', async () => {
    await as(lena, 'PATCH', `/v1/tasks/${task.taskId}`, { status: 'done' });
    const mine = (await as<Task[]>(lena, 'GET', '/v1/tasks?scope=mine&status=active')).body;
    const next = mine.filter((t) => t.title === 'Weekly status report');
    expect(next).toHaveLength(1);
    expect(next[0]!.dueAt).toBe('2027-01-15T17:00:00.000Z');
    expect(next[0]!.checklist.every((i) => !i.done)).toBe(true);
    // Reopen and finish again: no second copy.
    await as(lena, 'PATCH', `/v1/tasks/${task.taskId}`, { status: 'open' });
    await as(lena, 'PATCH', `/v1/tasks/${task.taskId}`, { status: 'done' });
    const again = (await as<Task[]>(lena, 'GET', '/v1/tasks?scope=mine&status=active')).body;
    expect(again.filter((t) => t.title === 'Weekly status report')).toHaveLength(1);
  });

  it('bulk changes and duplicates; archive hides from lists', async () => {
    const a = (
      await as<Task>(ravi, 'POST', '/v1/tasks', {
        title: 'Bulk A',
        assigneeIds: [ravi.user.userId],
      })
    ).body;
    const b = (
      await as<Task>(ravi, 'POST', '/v1/tasks', {
        title: 'Bulk B',
        assigneeIds: [ravi.user.userId],
      })
    ).body;
    const foreign = (await as<Task>(owner, 'POST', '/v1/tasks', { title: 'Not Ravi’s' })).body;
    const r = await as<BulkUpdateTasksResponse>(ravi, 'POST', '/v1/tasks/bulk', {
      taskIds: [a.taskId, b.taskId, foreign.taskId],
      patch: { priority: 'urgent', addLabel: 'Sprint 3' },
    });
    expect(r.status).toBe(200);
    expect(r.body.updated.map((t) => t.priority)).toEqual(['urgent', 'urgent']);
    expect(r.body.failed.map((f) => f.taskId)).toEqual([foreign.taskId]);
    const dup = await as<Task>(ravi, 'POST', `/v1/tasks/${a.taskId}/duplicate`);
    expect(dup.body.title).toBe('Bulk A (copy)');
    expect(dup.body.labels).toEqual(['Sprint 3']);
    await as(ravi, 'POST', '/v1/tasks/bulk', { taskIds: [a.taskId], patch: { archived: true } });
    const listed = (await as<Task[]>(ravi, 'GET', '/v1/tasks?scope=mine&status=any')).body;
    expect(listed.some((t) => t.taskId === a.taskId)).toBe(false);
    const archived = (
      await as<Task[]>(ravi, 'GET', '/v1/tasks?scope=mine&status=any&archived=true')
    ).body;
    expect(archived.map((t) => t.taskId)).toContain(a.taskId);
  });

  it('files: upload into the task, signed link in the detail', async () => {
    const bytes = Buffer.from('agenda,time\nkickoff,9am\n');
    const t = await as<UploadTicket>(lena, 'POST', `/v1/tasks/${task.taskId}/attachments/upload`, {
      fileName: 'agenda.csv',
      mimeType: 'text/csv',
      sizeBytes: bytes.length,
    });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    const put = await fetch(h.url + t.body.uploadUrl, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${lena.accessToken}`,
        'content-type': 'application/octet-stream',
      },
      body: bytes,
    });
    expect(put.status).toBe(200);
    const done = await as<Attachment>(lena, 'POST', `/v1/uploads/${t.body.uploadId}/complete`);
    expect(done.body.status).toBe('ready');
    const added = await as<Task>(lena, 'POST', `/v1/tasks/${task.taskId}/attachments`, {
      attachmentId: t.body.uploadId,
    });
    expect(added.status).toBe(201);
    expect(added.body.attachments[0]!.fileName).toBe('agenda.csv');
    const url = added.body.attachments[0]!.url!;
    const file = await fetch(url.startsWith('http') ? url : h.url + url);
    expect(await file.text()).toContain('kickoff');
  });

  it('due reminders go out once per due date', async () => {
    const soon = new Date(Date.now() + 10 * 60_000).toISOString();
    const t = (
      await as<Task>(ravi, 'POST', '/v1/tasks', {
        title: 'Send invoice',
        assigneeIds: [lena.user.userId],
        dueAt: soon,
        reminderMinutes: 30,
      })
    ).body;
    const sweeper = h.app.get(WorkRemindersService);
    expect(await sweeper.sweep()).toBeGreaterThanOrEqual(1);
    expect(await sweeper.sweep()).toBe(0);
    const n = await notes(lena);
    expect(n.some((x) => x.kind === 'reminder' && x.taskId === t.taskId)).toBe(true);
  });
});

describe('multi-stage approvals', () => {
  let a: Approval;
  it('runs stages in order and only asks the current stage', async () => {
    const r = await as<Approval>(ravi, 'POST', '/v1/approvals', {
      title: 'New laptop',
      category: 'purchase',
      amount: { amountMinor: 145_000_00, currency: 'INR' },
      priority: 'high',
      watcherIds: [marco.user.userId],
      stages: [
        { name: 'Manager', approverIds: [lena.user.userId] },
        { name: 'Finance', approverIds: [owner.user.userId, marco.user.userId], policy: 'all' },
      ],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    a = r.body;
    expect(a.waitingOn).toEqual([lena.user.userId]);
    expect((await notes(lena)).some((x) => x.approvalId === a.approvalId)).toBe(true);
    expect((await notes(owner)).some((x) => x.approvalId === a.approvalId)).toBe(false);
    // Finance can't decide yet.
    const early = await as(owner, 'POST', `/v1/approvals/${a.approvalId}/decision`, {
      decision: 'approve',
    });
    expect(early.status).toBe(409);
  });

  it('sends it back for changes, then the requester resubmits', async () => {
    const empty = await as(lena, 'POST', `/v1/approvals/${a.approvalId}/decision`, {
      decision: 'request_changes',
    });
    expect(empty.status).toBe(400);
    const back = await as<Approval>(lena, 'POST', `/v1/approvals/${a.approvalId}/decision`, {
      decision: 'request_changes',
      comment: 'Add the quote PDF',
    });
    expect(back.body.status).toBe('changes_requested');
    expect(back.body.waitingOn).toEqual([]);
    const re = await as<Approval>(ravi, 'POST', `/v1/approvals/${a.approvalId}/resubmit`, {
      amount: { amountMinor: 139_000_00, currency: 'INR' },
      note: 'Cheaper model',
    });
    expect(re.body.status).toBe('pending');
    expect(re.body.round).toBe(1);
    expect(re.body.waitingOn).toEqual([lena.user.userId]);
  });

  it('advances to the next stage; all of Finance must approve', async () => {
    const s1 = await as<Approval>(lena, 'POST', `/v1/approvals/${a.approvalId}/decision`, {
      decision: 'approve',
    });
    expect(s1.body.currentStage).toBe(1);
    expect(s1.body.waitingOn.sort()).toEqual([owner.user.userId, marco.user.userId].sort());
    const s2 = await as<Approval>(owner, 'POST', `/v1/approvals/${a.approvalId}/decision`, {
      decision: 'approve',
    });
    expect(s2.body.status).toBe('pending');
    expect(s2.body.waitingOn).toEqual([marco.user.userId]);
  });

  it('an approver hands their decision to someone else; reminders are rate limited', async () => {
    const d = await as<Approval>(marco, 'POST', `/v1/approvals/${a.approvalId}/delegate`, {
      toUserId: lena.user.userId,
      note: 'On leave',
    });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    expect(d.body.waitingOn).toEqual([lena.user.userId]);
    expect(d.body.watcherIds).toContain(marco.user.userId);
    expect((await as(ravi, 'POST', `/v1/approvals/${a.approvalId}/remind`)).status).toBe(200);
    expect((await as(ravi, 'POST', `/v1/approvals/${a.approvalId}/remind`)).status).toBe(429);
    const fin = await as<Approval>(lena, 'POST', `/v1/approvals/${a.approvalId}/decision`, {
      decision: 'approve',
      comment: 'OK for Marco',
    });
    expect(fin.body.status).toBe('approved');
    const act = (await as<WorkActivity[]>(ravi, 'GET', `/v1/approvals/${a.approvalId}/activity`))
      .body;
    expect(act.map((x) => x.action)).toEqual(
      expect.arrayContaining([
        'created',
        'changes_requested',
        'resubmitted',
        'stage_advanced',
        'delegated',
        'reminded',
        'decided',
      ]),
    );
    // Lists.
    const decided = (await as<Approval[]>(lena, 'GET', '/v1/approvals?scope=decided_by_me')).body;
    expect(decided.map((x) => x.approvalId)).toContain(a.approvalId);
    const watching = (await as<Approval[]>(marco, 'GET', '/v1/approvals?scope=watching')).body;
    expect(watching.map((x) => x.approvalId)).toContain(a.approvalId);
  });

  it('one-stage requests still work as before', async () => {
    const r = await as<Approval>(ravi, 'POST', '/v1/approvals', {
      title: 'Leave Friday',
      category: 'leave',
      approverIds: [lena.user.userId],
    });
    expect(r.body.stages).toHaveLength(1);
    expect(r.body.waitingOn).toEqual([lena.user.userId]);
    const own = await as(ravi, 'POST', '/v1/approvals', {
      title: 'Self',
      approverIds: [ravi.user.userId],
    });
    expect(own.status).toBe(400);
  });

  it('templates save a route; only admins share them', async () => {
    const denied = await as(ravi, 'POST', '/v1/approval-templates', {
      name: 'Purchases',
      shared: true,
      stages: [{ name: 'Manager', approverIds: [lena.user.userId] }],
    });
    expect(denied.status).toBe(403);
    const t = await as<ApprovalTemplate>(owner, 'POST', '/v1/approval-templates', {
      name: 'Purchases over ₹1L',
      category: 'purchase',
      shared: true,
      stages: [
        { name: 'Manager', approverIds: [lena.user.userId] },
        { name: 'Finance', approverIds: [owner.user.userId] },
      ],
    });
    expect(t.status).toBe(201);
    const list = (await as<ApprovalTemplate[]>(ravi, 'GET', '/v1/approval-templates')).body;
    expect(list.map((x) => x.name)).toContain('Purchases over ₹1L');
  });
});

describe('reports', () => {
  it('counts tasks, time and approvals for me and for the team', async () => {
    const me = await as<WorkReport>(lena, 'GET', '/v1/work/report?days=30&who=me');
    expect(me.status, JSON.stringify(me.body)).toBe(200);
    expect(me.body.tasks.completedInRange).toBeGreaterThanOrEqual(1);
    expect(me.body.tasks.timeLoggedMinutes).toBe(45);
    expect(me.body.trend).toHaveLength(31);
    expect(me.body.approvals.approved).toBeGreaterThanOrEqual(0);
    const b = await as<WorkReport>(ravi, 'GET', `/v1/work/report?boardId=${board.boardId}`);
    expect(b.body.tasks.total).toBeGreaterThanOrEqual(3);
    const team = await as<WorkReport>(owner, 'GET', '/v1/work/report?who=team');
    expect(team.body.people.length).toBeGreaterThanOrEqual(2);
  });
});
