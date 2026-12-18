import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Conversation,
  type DeleteChatsResult,
  type DeleteForEveryonePreview,
  type DeleteNotificationsResult,
  type DeletedConversationList,
  type NotificationPage,
  type PurgeConversationsResult,
  type SendMessageAck,
  type Session,
} from '@sampledge/contracts';
import { ConversationDeleteService } from '../src/conversations/conversation-delete.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let other: Session;

const create = async (s: Session, body: Record<string, unknown>) => {
  const r = await api<Conversation>(h, 'POST', '/v1/conversations', {
    token: s.accessToken,
    body,
  });
  if (r.status !== 201 && r.status !== 200) throw new Error(`create ${r.status}`);
  return r.body;
};
const send = async (s: Session, c: string, text: string, mentions: string[] = []) => {
  const r = await api<SendMessageAck>(h, 'POST', `/v1/conversations/${c}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), content: { text, mentions } },
  });
  if (r.status !== 200) throw new Error(`send ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.message;
};
const delAll = (s: Session, id: string, body: unknown = {}) =>
  api<DeleteForEveryonePreview>(h, 'POST', `/v1/conversations/${id}/delete-for-everyone`, {
    token: s.accessToken,
    body,
  });
const list = async (s: Session) =>
  (await api<Conversation[]>(h, 'GET', '/v1/conversations', { token: s.accessToken })).body;
const deleted = async (s: Session) =>
  (
    await api<DeletedConversationList>(h, 'GET', '/v1/conversations/deleted', {
      token: s.accessToken,
    })
  ).body;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  other = (await registerTenant(h, 'Other Co')).session;
});
afterAll(() => h.close());

describe('Delete a group or channel for everyone', () => {
  it('previews counts, deletes for every member, restores, then purges', async () => {
    const g = await create(ravi, {
      kind: 'group',
      name: 'Bid team',
      memberIds: [mia.user.userId],
    });
    await send(ravi, g.conversationId, 'one');
    await send(mia, g.conversationId, 'two');

    // A plain member can't; the group's owner can.
    expect((await delAll(mia, g.conversationId)).status).toBe(403);
    const dry = await delAll(ravi, g.conversationId, { dryRun: true });
    expect(dry.status).toBe(200);
    expect(dry.body).toMatchObject({ members: 2, held: false, restoreDays: 30 });
    expect(dry.body.messages).toBeGreaterThanOrEqual(2);
    expect((await list(mia)).some((c) => c.conversationId === g.conversationId)).toBe(true);

    const r = await delAll(ravi, g.conversationId);
    expect(r.status).toBe(200);
    for (const s of [ravi, mia])
      expect((await list(s)).some((c) => c.conversationId === g.conversationId)).toBe(false);
    const read = await api(h, 'GET', `/v1/conversations/${g.conversationId}`, {
      token: mia.accessToken,
    });
    expect(read.status).toBe(404);

    // Ravi (who deleted it) and the workspace owner see it in Deleted; Mia doesn't.
    expect((await deleted(ravi)).items.map((i) => i.conversationId)).toContain(g.conversationId);
    expect((await deleted(owner)).items[0]).toMatchObject({
      conversationId: g.conversationId,
      deletedByName: 'Ravi Kumar',
      members: 2,
      canRestore: true,
    });
    expect((await deleted(mia)).items).toHaveLength(0);
    // Another workspace never sees or touches it.
    expect((await deleted(other)).items).toHaveLength(0);
    const cross = await api(h, 'POST', `/v1/conversations/deleted/${g.conversationId}/restore`, {
      token: other.accessToken,
    });
    expect(cross.status).toBe(404);

    const back = await api<Conversation>(
      h,
      'POST',
      `/v1/conversations/deleted/${g.conversationId}/restore`,
      { token: owner.accessToken },
    );
    expect(back.status).toBe(200);
    expect((await list(mia)).some((c) => c.conversationId === g.conversationId)).toBe(true);
    const msgs = await api<unknown[]>(
      h,
      'GET',
      `/v1/conversations/${g.conversationId}/messages?limit=10`,
      { token: mia.accessToken },
    );
    expect(msgs.body.length).toBeGreaterThanOrEqual(2);

    // Delete again and Permanently delete now: gone for good.
    expect((await delAll(ravi, g.conversationId)).status).toBe(200);
    const p = await api<PurgeConversationsResult>(h, 'POST', '/v1/conversations/deleted/purge', {
      token: owner.accessToken,
      body: { conversationIds: [g.conversationId] },
    });
    expect(p.body.purged).toEqual([g.conversationId]);
    expect((await deleted(owner)).items).toHaveLength(0);
    const gone = await api(h, 'POST', `/v1/conversations/deleted/${g.conversationId}/restore`, {
      token: owner.accessToken,
    });
    expect(gone.status).toBe(404);

    // Administration → Deleted items: the deletion history shows only deletions and restores.
    const hist = await api<{ items: { action: string }[] }>(
      h,
      'GET',
      '/v1/admin/audit?deletions=true&limit=200',
      { token: owner.accessToken },
    );
    const actions = hist.body.items.map((i) => i.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'conversation.deleted_for_everyone',
        'conversation.restored',
        'conversation.purged',
      ]),
    );
    expect(actions.every((a) => /(delet|purg|eras|remov|restor|retention)/.test(a))).toBe(true);
    // Members can't read it.
    expect(
      (await api(h, 'GET', '/v1/admin/audit?deletions=true', { token: mia.accessToken })).status,
    ).toBe(403);
  });

  it('lets workspace admins delete public channels and erases them when the period ends', async () => {
    const ch = await create(mia, { kind: 'channel_public', name: 'old-launch' });
    // The workspace owner never joined, but can delete it.
    expect((await delAll(owner, ch.conversationId)).status).toBe(200);
    expect((await list(ravi)).some((c) => c.conversationId === ch.conversationId)).toBe(false);
    // The name is free again.
    const again = await create(mia, { kind: 'channel_public', name: 'old-launch' });
    const clash = await api(h, 'POST', `/v1/conversations/deleted/${ch.conversationId}/restore`, {
      token: owner.accessToken,
    });
    expect(clash.status).toBe(409);
    await delAll(owner, again.conversationId);

    const sweep = await h.app
      .get(ConversationDeleteService)
      .purgeDue(new Date(Date.now() + 31 * 86_400_000));
    expect(sweep.purged).toBeGreaterThanOrEqual(2);
    expect((await deleted(owner)).items).toHaveLength(0);
  });

  it('refuses DMs and Personal Space', async () => {
    const dm = await create(owner, { kind: 'dm', memberIds: [ravi.user.userId] });
    expect((await delAll(owner, dm.conversationId)).status).toBe(400);
  });
});

describe('Delete several chats for me', () => {
  it('deletes the ones you are in and reports the rest', async () => {
    const a = await create(owner, { kind: 'dm', memberIds: [mia.user.userId] });
    const b = await create(owner, { kind: 'group', name: 'Two', memberIds: [ravi.user.userId] });
    const theirs = await create(ravi, {
      kind: 'group',
      name: 'Not mine',
      memberIds: [mia.user.userId],
    });
    await send(owner, a.conversationId, 'hi');
    const r = await api<DeleteChatsResult>(h, 'POST', '/v1/conversations/delete-for-me', {
      token: owner.accessToken,
      body: { conversationIds: [a.conversationId, b.conversationId, theirs.conversationId] },
    });
    expect(r.status).toBe(200);
    expect(r.body.deleted.sort()).toEqual([a.conversationId, b.conversationId].sort());
    expect(r.body.failed.map((f) => f.conversationId)).toEqual([theirs.conversationId]);
    // Mia still has the DM.
    expect(
      (await list(mia)).some((c) => c.conversationId === a.conversationId && !c.myDeletedAt),
    ).toBe(true);
  });
});

describe('Delete notifications', () => {
  it('deletes selected ones, then all, only ever your own', async () => {
    const g = await create(owner, {
      kind: 'group',
      name: 'Pings',
      memberIds: [ravi.user.userId, mia.user.userId],
    });
    for (const n of [1, 2, 3])
      await send(owner, g.conversationId, `@Ravi Kumar ping ${n}`, [ravi.user.userId]);
    await send(owner, g.conversationId, '@Mia Chen hi', [mia.user.userId]);
    const page = async (s: Session) =>
      (await api<NotificationPage>(h, 'GET', '/v1/notifications', { token: s.accessToken })).body;
    const mine = (await page(ravi)).items;
    expect(mine.length).toBeGreaterThanOrEqual(3);
    const miaIds = (await page(mia)).items.map((n) => n.notificationId);

    // Ravi can't delete Mia's.
    const sneaky = await api<DeleteNotificationsResult>(h, 'POST', '/v1/notifications/delete', {
      token: ravi.accessToken,
      body: { notificationIds: miaIds },
    });
    expect(sneaky.body.deleted).toBe(0);

    const one = await api<DeleteNotificationsResult>(h, 'POST', '/v1/notifications/delete', {
      token: ravi.accessToken,
      body: { notificationIds: [mine[0]!.notificationId] },
    });
    expect(one.body.deleted).toBe(1);
    expect((await page(ravi)).items).toHaveLength(mine.length - 1);

    const all = await api<DeleteNotificationsResult>(h, 'POST', '/v1/notifications/delete', {
      token: ravi.accessToken,
      body: { all: true },
    });
    expect(all.body).toMatchObject({ deleted: mine.length - 1, unreadCount: 0 });
    expect((await page(ravi)).items).toHaveLength(0);
    expect((await page(mia)).items.length).toBe(miaIds.length);
  });
});
