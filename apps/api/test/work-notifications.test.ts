import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ObjectId } from 'mongodb';
import {
  notificationTargetOf,
  uuidv7,
  type ApplicationAdmin,
  type Approval,
  type Board,
  type Conversation,
  type Message,
  type Notification,
  type NotificationPage,
  type Project,
  type Session,
  type Task,
  type WorkCardMetadata,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Work sections tell the other person: a card in the chat and a named notification. */
let h: Harness;
let owner: Session;
let ravi: Session;
let lena: Session;
let marco: Session;

const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const notes = async (s: Session) =>
  (await as<NotificationPage>(s, 'GET', '/v1/notifications?limit=50')).body.items;
const dm = async (a: Session, b: Session) =>
  (
    await as<Conversation>(a, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [b.user.userId],
    })
  ).body;
const cardsIn = async (s: Session, conversationId: string) => {
  const r = await as<Message[]>(s, 'GET', `/v1/conversations/${conversationId}/messages`);
  return r.body.filter((m) => m.metadata?.work);
};
const work = (m: Message) => m.metadata!.work as WorkCardMetadata;
const latest = async (s: Session, where: (n: Notification) => boolean) =>
  (await notes(s)).find(where)!;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Acme Research');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  lena = await inviteAndLogin(h, owner, t.slug, 'Lena Fischer');
  marco = await inviteAndLogin(h, owner, t.slug, 'Marco Rossi');
}, 60_000);
afterAll(() => h?.close());

describe('tasks', () => {
  it('a task shows in your chat with the person and in the bell, and stays current', async () => {
    const task = (
      await as<Task>(ravi, 'POST', '/v1/tasks', {
        title: 'Prepare the report',
        assigneeIds: [lena.user.userId],
        watcherIds: [marco.user.userId],
      })
    ).body;
    const chat = await dm(lena, ravi);
    const [card] = await cardsIn(lena, chat.conversationId);
    expect(card!.senderId).toBe(ravi.user.userId);
    expect(work(card!)).toMatchObject({
      kind: 'task',
      id: task.taskId,
      action: 'gave you a task',
      toIds: [lena.user.userId],
    });
    const mine = (await notes(lena)).filter((n) => n.taskId === task.taskId);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      kind: 'task',
      headline: 'gave you a task',
      actorId: ravi.user.userId,
      messageId: card!.messageId,
      conversationId: chat.conversationId,
    });
    expect(notificationTargetOf(mine[0]!)).toMatchObject({ taskId: task.taskId });
    expect((await latest(marco, (n) => n.taskId === task.taskId)).headline).toBe(
      'added you as a watcher on a task',
    );

    await as(lena, 'PATCH', `/v1/tasks/${task.taskId}`, { status: 'done' });
    const after = await cardsIn(ravi, chat.conversationId);
    expect(after).toHaveLength(1);
    expect(work(after[0]!)).toMatchObject({ status: 'done', action: 'gave you a task' });
    expect(await latest(ravi, (n) => n.taskId === task.taskId)).toMatchObject({
      kind: 'work_update',
      headline: 'finished a task',
      actorId: lena.user.userId,
    });
    // Done: it no longer waits for Lena.
    expect((await latest(lena, (n) => n.kind === 'task')).doneAt).toBeTruthy();
  });

  it('someone taken off a task hears about it, nobody hears about themselves', async () => {
    const task = (
      await as<Task>(ravi, 'POST', '/v1/tasks', {
        title: 'Shared chore',
        assigneeIds: [ravi.user.userId, marco.user.userId],
      })
    ).body;
    expect((await notes(ravi)).some((n) => n.taskId === task.taskId)).toBe(false);
    await as(ravi, 'PATCH', `/v1/tasks/${task.taskId}`, { assigneeIds: [ravi.user.userId] });
    expect((await latest(marco, (n) => n.taskId === task.taskId)).headline).toBe(
      'took you off a task',
    );
  });
});

describe('requests and approvals', () => {
  it('each step is asked in the chat with the requester; the requester hears each decision', async () => {
    const a = (
      await as<Approval>(ravi, 'POST', '/v1/approvals', {
        title: 'New laptop',
        category: 'purchase',
        stages: [
          { name: 'Manager', approverIds: [lena.user.userId], policy: 'any' },
          { name: 'Finance', approverIds: [marco.user.userId], policy: 'any' },
        ],
        clientRequestId: uuidv7(),
      })
    ).body;
    const withLena = await dm(lena, ravi);
    const card = (await cardsIn(lena, withLena.conversationId)).find(
      (m) => work(m).id === a.approvalId,
    )!;
    expect(work(card)).toMatchObject({ kind: 'approval', action: 'asked for your approval' });
    expect((await notes(marco)).some((n) => n.approvalId === a.approvalId)).toBe(false);

    const r = await as<Approval>(lena, 'POST', `/v1/approvals/${a.approvalId}/decision`, {
      decision: 'approve',
    });
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    // The next step is Ravi's request too, not Lena's.
    const withMarco = await dm(marco, ravi);
    const second = (await cardsIn(marco, withMarco.conversationId)).find(
      (m) => work(m).id === a.approvalId,
    )!;
    expect(second.senderId).toBe(ravi.user.userId);
    expect(await latest(marco, (n) => n.approvalId === a.approvalId)).toMatchObject({
      kind: 'approval',
      actorId: ravi.user.userId,
    });
    expect(await latest(ravi, (n) => n.approvalId === a.approvalId)).toMatchObject({
      kind: 'work_update',
      headline: 'approved your request · others still to decide',
      actorId: lena.user.userId,
    });
    await as(marco, 'POST', `/v1/approvals/${a.approvalId}/decision`, {
      decision: 'reject',
      comment: 'Next quarter please',
    });
    const last = await latest(ravi, (n) => n.approvalId === a.approvalId);
    expect(last.headline).toBe('rejected your request');
    expect(last.preview).toContain('Next quarter please');
    expect(
      work(
        (await cardsIn(lena, withLena.conversationId)).find((m) => m.messageId === card.messageId)!,
      ).status,
    ).toBe('rejected');
  });
});

describe('projects and boards', () => {
  it('adding someone to a project gives them one card and one notification', async () => {
    const p = (
      await as<Project>(owner, 'POST', '/v1/projects', {
        name: 'Website relaunch',
        description: '',
        memberIds: [lena.user.userId],
      })
    ).body;
    const got = (await notes(lena)).filter(
      (n) => n.projectId === p.projectId || n.conversationId === p.conversationId,
    );
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ kind: 'work_shared', headline: 'added you to a project' });
    const chat = await dm(lena, owner);
    expect((await cardsIn(lena, chat.conversationId)).map((m) => work(m).kind)).toEqual([
      'project',
    ]);

    await as(owner, 'PATCH', `/v1/projects/${p.projectId}`, { status: 'at_risk' });
    expect((await latest(lena, (n) => n.projectId === p.projectId)).headline).toBe(
      'marked a project at risk',
    );
    await as(owner, 'DELETE', `/v1/projects/${p.projectId}/members/${lena.user.userId}`);
    const off = (await notes(lena))[0]!;
    expect(off.headline).toBe('took you off a project');
    expect(off.projectId ?? null).toBeNull();
  });

  it('boards tell the people added to them', async () => {
    const b = (
      await as<Board>(marco, 'POST', '/v1/boards', {
        name: 'Sprint',
        template: 'kanban',
        color: 'violet',
        memberIds: [lena.user.userId],
      })
    ).body;
    expect((await latest(lena, (n) => n.boardId === b.boardId)).headline).toBe(
      'added you to a board',
    );
    await as(marco, 'PUT', `/v1/boards/${b.boardId}/members/${lena.user.userId}`, {
      role: 'viewer',
    });
    expect((await latest(lena, (n) => n.boardId === b.boardId)).headline).toBe(
      'changed your access to a board: you can view it',
    );
  });
});

describe('notes and apps', () => {
  it('a shared note is a card in the chat it was shared with, once', async () => {
    const note = { id: new ObjectId().toHexString() };
    await as(ravi, 'PUT', `/v1/knowledge/items/${note.id}`, { kind: 'note', title: 'Plan' });
    const r = await as(ravi, 'PUT', `/v1/knowledge/items/${note.id}/shares`, {
      set: [{ type: 'user', id: marco.user.userId, role: 'viewer' }],
      remove: [],
      message: 'Have a look',
    });
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    const chat = await dm(marco, ravi);
    const card = (await cardsIn(marco, chat.conversationId)).find((m) => work(m).id === note.id)!;
    expect(work(card)).toMatchObject({ kind: 'knowledge', note: 'Have a look' });
    expect(await latest(marco, (n) => n.knowledgeId === note.id)).toMatchObject({
      kind: 'knowledge_shared',
      headline: 'shared a note with you',
      messageId: card.messageId,
    });
  });

  it('people newly let into an app are told, people who had it are not told again', async () => {
    const app = (
      await as<ApplicationAdmin>(owner, 'POST', '/v1/admin/apps', {
        name: 'Survey Builder',
        authType: 'login_page',
        environments: { production: { websiteUrl: 'https://survey.example.com' } },
      })
    ).body;
    const rule = (userIds: string[]) => ({
      mode: 'selected',
      userIds,
      groupIds: [],
      roles: [],
      blockedUserIds: [],
    });
    const url = `/v1/admin/apps/${app.id}/access`;
    await as(owner, 'PUT', url, rule([]));
    const first = await as(owner, 'PUT', url, rule([lena.user.userId]));
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    await as(owner, 'PUT', url, rule([lena.user.userId, marco.user.userId]));
    const about = async (s: Session) => (await notes(s)).filter((n) => n.appId === app.id);
    expect(await about(lena)).toHaveLength(1);
    expect(await about(marco)).toHaveLength(1);
    expect((await about(marco))[0]!.headline).toBe('gave you access to an app');
    expect(await about(ravi)).toHaveLength(0);
  });
});
