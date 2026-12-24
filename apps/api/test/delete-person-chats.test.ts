import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Conversation,
  type DeletePersonChatsResult,
  type DeletedConversationList,
  type ManagedAccounts,
  type PersonChatList,
  type Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Settings → Members → Manage → Delete chats: chats go, the account stays. */
let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let sam: Session;

const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const dm = async (s: Session, other: Session) =>
  (
    await as<Conversation>(s, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [other.user.userId],
    })
  ).body;
const send = (s: Session, c: string, text: string) =>
  as(s, 'POST', `/v1/conversations/${c}/messages`, {
    clientMessageId: uuidv7(),
    content: { text, mentions: [] },
  });
const ids = async (s: Session) =>
  (await as<Conversation[]>(s, 'GET', '/v1/conversations')).body.map((c) => c.conversationId);

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  sam = await inviteAndLogin(h, owner, t.slug, 'Sam Admin');
}, 90_000);
afterAll(() => h.close());

describe('Delete chats without removing the account', () => {
  it('lists the person’s one-to-one chats, deletes them for both, keeps the account, restores', async () => {
    const withMia = await dm(ravi, mia);
    const withSam = await dm(ravi, sam);
    await send(ravi, withMia.conversationId, 'hello Mia');
    await send(mia, withMia.conversationId, 'hi Ravi');
    await send(sam, withSam.conversationId, 'hi');
    const group = (
      await as<Conversation>(ravi, 'POST', '/v1/conversations', {
        kind: 'group',
        name: 'Team',
        memberIds: [mia.user.userId],
      })
    ).body;

    // A plain member can't even list them.
    expect((await as(mia, 'GET', `/v1/admin/people/${ravi.user.userId}/chats`)).status).toBe(403);

    const list = await as<PersonChatList>(
      owner,
      'GET',
      `/v1/admin/people/${ravi.user.userId}/chats`,
    );
    expect(list.status).toBe(200);
    expect(list.body.chats.map((c) => c.conversationId).sort()).toEqual(
      [withMia.conversationId, withSam.conversationId].sort(),
    );
    const mia1 = list.body.chats.find((c) => c.conversationId === withMia.conversationId)!;
    expect(mia1).toMatchObject({ otherName: 'Mia Chen', held: false });
    expect(mia1.messages).toBeGreaterThanOrEqual(2);

    // Groups are refused here (they have their own Delete for everyone).
    const del = await as<DeletePersonChatsResult>(
      owner,
      'POST',
      `/v1/admin/people/${ravi.user.userId}/chats/delete`,
      { conversationIds: [withMia.conversationId, group.conversationId], reason: 'Cleanup' },
    );
    expect(del.status).toBe(200);
    expect(del.body.deleted).toEqual([withMia.conversationId]);
    expect(del.body.failed.map((f) => f.conversationId)).toEqual([group.conversationId]);
    expect(del.body.restoreDays).toBe(30);

    // Gone for both people; the other chats stay.
    expect(await ids(ravi)).not.toContain(withMia.conversationId);
    expect(await ids(mia)).not.toContain(withMia.conversationId);
    expect(await ids(ravi)).toEqual(
      expect.arrayContaining([withSam.conversationId, group.conversationId]),
    );

    // The account is untouched: still active, can still sign in and use the app.
    const people = await as<ManagedAccounts>(owner, 'GET', '/v1/admin/people');
    expect(people.body.accounts.find((a) => a.userId === ravi.user.userId)?.state).toBe('active');
    expect((await as(ravi, 'GET', '/v1/conversations')).status).toBe(200);

    // Audited, and waiting in Deleted items under both names.
    const audit = await as<{ items: { action: string }[] }>(
      owner,
      'GET',
      '/v1/admin/audit?deletions=true&limit=200',
    );
    expect(audit.body.items.map((a) => a.action)).toEqual(
      expect.arrayContaining(['member.chats_deleted', 'conversation.direct_chat_deleted']),
    );
    const deleted = await as<DeletedConversationList>(owner, 'GET', '/v1/conversations/deleted');
    const row = deleted.body.items.find((i) => i.conversationId === withMia.conversationId)!;
    expect(row).toMatchObject({ kind: 'dm', name: 'Ravi Kumar & Mia Chen', canRestore: true });

    // Restore brings it back for both, history intact.
    expect(
      (await as(owner, 'POST', `/v1/conversations/deleted/${withMia.conversationId}/restore`))
        .status,
    ).toBeLessThan(300);
    expect(await ids(mia)).toContain(withMia.conversationId);
    const again = await dm(mia, ravi);
    expect(again.conversationId).toBe(withMia.conversationId);
  });

  it('lets the two people start a fresh chat straight away, and then refuses to restore the old one', async () => {
    const c = await dm(ravi, mia);
    await as(owner, 'POST', `/v1/admin/people/${ravi.user.userId}/chats/delete`, {
      conversationIds: [c.conversationId],
    });
    const fresh = await dm(mia, ravi);
    expect(fresh.conversationId).not.toBe(c.conversationId);
    expect((await send(mia, fresh.conversationId, 'new start')).status).toBe(200);
    const r = await as(owner, 'POST', `/v1/conversations/deleted/${c.conversationId}/restore`);
    expect(r.status).toBe(409);
  });

  it('only the owner or a full super admin, never on themselves or the owner', async () => {
    await as(owner, 'POST', `/v1/admin/people/${sam.user.userId}/actions`, {
      action: 'set_role',
      assign: { role: 'admin' },
    });
    const r = await as(sam, 'GET', `/v1/admin/people/${ravi.user.userId}/chats`);
    expect(r.status).toBe(403);
    expect((await as(owner, 'GET', `/v1/admin/people/${owner.user.userId}/chats`)).status).toBe(
      403,
    );
  });

  it('a legal hold lets the chat leave the app but never be erased', async () => {
    const c = await dm(ravi, sam);
    await send(ravi, c.conversationId, 'held words');
    await as(owner, 'PUT', `/v1/compliance/grants/${owner.user.userId}`, {
      roles: ['compliance_officer'],
    });
    const hold = await as(owner, 'POST', '/v1/compliance/holds', {
      name: 'Dispute',
      reason: 'Notice received from the vendor',
      authorityReference: 'X/1',
      scope: { userIds: [sam.user.userId] },
    });
    expect(hold.status).toBe(201);
    const list = await as<PersonChatList>(
      owner,
      'GET',
      `/v1/admin/people/${ravi.user.userId}/chats`,
    );
    expect(list.body.chats.find((x) => x.conversationId === c.conversationId)?.held).toBe(true);
    const del = await as<DeletePersonChatsResult>(
      owner,
      'POST',
      `/v1/admin/people/${ravi.user.userId}/chats/delete`,
      { conversationIds: [c.conversationId] },
    );
    expect(del.body.held).toEqual([c.conversationId]);
    const purge = await as<{ purged: string[]; kept: unknown[] }>(
      owner,
      'POST',
      '/v1/conversations/deleted/purge',
      { conversationIds: [c.conversationId] },
    );
    expect(purge.body.purged).toEqual([]);
    expect(purge.body.kept).toHaveLength(1);
  });
});
