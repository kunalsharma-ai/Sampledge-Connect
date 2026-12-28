import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AVATAR_STARTERS,
  PEOPLE_3D,
  withBody3d,
  avatarStickerOf,
  avatarStickerText,
  uuidv7,
  type AvatarStudioState,
  type Conversation,
  type Message,
  type PublicAvatar,
  type SendMessageAck,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const dataUrl = (b: Buffer, type = 'png') => `data:image/${type};base64,${b.toString('base64')}`;

let h: Harness;
let owner: Session;
let ravi: Session;
let raviDm = '';
const look = AVATAR_STARTERS[0]!.spec;
const other = AVATAR_STARTERS[3]!.spec;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method as never, `/v1/avatar-studio${path}`, { token: s.accessToken, body });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
});
afterAll(() => h.close());

describe('avatar studio', () => {
  it('starts empty with default privacy', async () => {
    const r = await call<AvatarStudioState>(owner, 'GET', '/me');
    expect(r.status).toBe(200);
    expect(r.body.avatar).toBeNull();
    expect(r.body.privacy.moodAvatar).toBe(false);
    expect(r.body.privacy.visibility).toBe('everyone');
  });

  it('keeps a 3D avatar, also when an older app saves without it', async () => {
    const body3d = PEOPLE_3D[1]!.spec;
    let r = await call<AvatarStudioState>(ravi, 'PUT', '/me', { spec: withBody3d(look, body3d) });
    expect(r.status).toBe(200);
    expect(r.body.avatar?.body3d).toEqual(body3d);
    const { body3d: _, ...old } = r.body.avatar!;
    r = await call<AvatarStudioState>(ravi, 'PUT', '/me', { spec: { ...old, pose: 'wave' } });
    expect(r.body.avatar?.pose).toBe('wave');
    expect(r.body.avatar?.body3d).toEqual(body3d);
    // A drawn avatar again, on purpose.
    r = await call<AvatarStudioState>(ravi, 'PUT', '/me', { spec: { ...old, body3d: null } });
    expect(r.body.avatar?.body3d).toBeNull();
    // Someone cannot be sent undressed or under age.
    const bare = { ...body3d, outfit: {} };
    r = await call<AvatarStudioState>(ravi, 'PUT', '/me', { spec: { ...old, body3d: bare } });
    expect(r.body.avatar?.body3d?.outfit.top).toBeTruthy();
    const child = { ...body3d, body: { ...body3d.body, age: 9 } };
    r = await call<AvatarStudioState>(ravi, 'PUT', '/me', { spec: { ...old, body3d: child } });
    expect(r.status).toBe(400);
    await call(ravi, 'DELETE', '/me');
  });

  it('saves, keeps versions without duplicates, and syncs live', async () => {
    const sock = await connect(h, owner.accessToken);
    const live = nextEvent(sock, 'avatar:changed', () => true);
    let r = await call<AvatarStudioState>(owner, 'PUT', '/me', { spec: look });
    expect(r.status).toBe(200);
    expect(r.body.avatar?.hair).toBe(look.hair);
    expect(await live).toEqual({ scope: 'me' });
    sock.disconnect();
    r = await call<AvatarStudioState>(owner, 'PUT', '/me', { spec: look });
    expect(r.body.versions).toHaveLength(1);
    r = await call<AvatarStudioState>(owner, 'PUT', '/me', { spec: other, note: 'New hair' });
    expect(r.body.versions.map((v) => v.note)).toEqual(['New hair', null]);
    // Restore the first version: it becomes the avatar and a new version.
    r = await call<AvatarStudioState>(owner, 'POST', `/versions/${r.body.versions[1]!.id}/restore`);
    expect(r.body.avatar?.hair).toBe(look.hair);
    expect(r.body.versions).toHaveLength(3);
    r = await call<AvatarStudioState>(owner, 'DELETE', `/versions/${r.body.versions[2]!.id}`);
    expect(r.body.versions).toHaveLength(2);
  });

  it('refuses recipes that are not avatars', async () => {
    const r = await call(owner, 'PUT', '/me', { spec: { ...look, skin: 'red' } });
    expect(r.status).toBe(400);
    const r2 = await call(owner, 'PUT', '/me', { spec: { ...look, hair: '<script>' } });
    expect(r2.status).toBe(400);
  });

  it('saves looks, wears one, renames and deletes, with a limit', async () => {
    let r = await call<AvatarStudioState>(owner, 'POST', '/looks', {
      name: 'Professional',
      spec: other,
    });
    expect(r.status).toBe(201);
    const id = r.body.looks[0]!.id;
    r = await call<AvatarStudioState>(owner, 'POST', `/looks/${id}/wear`);
    expect(r.body.avatar?.hair).toBe(other.hair);
    expect(r.body.versions[0]!.note).toContain('Professional');
    r = await call<AvatarStudioState>(owner, 'PUT', `/looks/${id}`, { name: 'Office' });
    expect(r.body.looks[0]!.name).toBe('Office');
    for (let i = 1; i < 20; i++)
      await call(owner, 'POST', '/looks', { name: `Look ${i}`, spec: look });
    const over = await call(owner, 'POST', '/looks', { name: 'One too many', spec: look });
    expect(over.status).toBe(400);
    r = await call<AvatarStudioState>(owner, 'DELETE', `/looks/${id}`);
    expect(r.body.looks).toHaveLength(19);
    // Someone else's look id is not found for you.
    expect((await call(ravi, 'POST', `/looks/${r.body.looks[0]!.id}/wear`)).status).toBe(404);
  });

  it('shows your avatar to others only as your privacy allows', async () => {
    await api(h, 'PATCH', '/v1/me/profile/full', {
      token: owner.accessToken,
      body: { mood: { emoji: '🎯', text: 'Focused' } },
    });
    let seen = await call<PublicAvatar>(ravi, 'GET', `/users/${owner.user.userId}`);
    expect(seen.body.avatar).not.toBeNull();
    // Mood avatar is off until you turn it on.
    expect(seen.body.moodExpression).toBeNull();
    await call(owner, 'PUT', '/privacy', { moodAvatar: true, moodAudience: 'everyone' });
    seen = await call<PublicAvatar>(ravi, 'GET', `/users/${owner.user.userId}`);
    expect(seen.body.moodExpression).toBe('thinking');
    await call(owner, 'PUT', '/privacy', { visibility: 'nobody' });
    seen = await call<PublicAvatar>(ravi, 'GET', `/users/${owner.user.userId}`);
    expect(seen.body.avatar).toBeNull();
    expect(seen.body.moodExpression).toBeNull();
    const mine = await call<PublicAvatar>(owner, 'GET', `/users/${owner.user.userId}`);
    expect(mine.body.avatar).not.toBeNull();
  });

  it('stops counting as the profile picture once another photo is uploaded', async () => {
    await call(owner, 'PUT', '/me', { spec: look });
    let r = await call<AvatarStudioState>(owner, 'PUT', '/me/photo', { used: true });
    expect(r.body.usedAsPhoto).toBe(true);
    const up = await api(h, 'PUT', '/v1/me/avatar', {
      token: owner.accessToken,
      body: { image: dataUrl(PNG) },
    });
    expect(up.status).toBe(200);
    r = await call<AvatarStudioState>(owner, 'GET', '/me');
    expect(r.body.usedAsPhoto).toBe(false);
  });

  it("looks up several people at once, with each one's privacy", async () => {
    await call(owner, 'PUT', '/me', { spec: look });
    await call(owner, 'PUT', '/privacy', { visibility: 'everyone' });
    await call(ravi, 'PUT', '/me', { spec: other });
    await call(ravi, 'PUT', '/privacy', { visibility: 'nobody' });
    const r = await call<PublicAvatar[]>(owner, 'POST', '/users/lookup', {
      userIds: [owner.user.userId, ravi.user.userId, 'aaaaaaaaaaaaaaaaaaaaaaaa'],
    });
    expect(r.status).toBe(200);
    expect(r.body).toHaveLength(2);
    expect(r.body.find((x) => x.userId === owner.user.userId)?.avatar?.hair).toBe(look.hair);
    expect(r.body.find((x) => x.userId === ravi.user.userId)?.avatar).toBeNull();
    const seenByRavi = await call<PublicAvatar[]>(ravi, 'POST', '/users/lookup', {
      userIds: [owner.user.userId],
    });
    expect(seenByRavi.body[0]?.avatar?.hair).toBe(look.hair);
    expect((await call(owner, 'POST', '/users/lookup', { userIds: [] })).status).toBe(400);
    await call(ravi, 'PUT', '/privacy', { visibility: 'everyone' });
    await call(owner, 'PUT', '/privacy', { visibility: 'nobody' });
  });

  it('shows your status avatar only to the audience you pick', async () => {
    await call(owner, 'PUT', '/privacy', { visibility: 'everyone' });
    const see = async () =>
      (await call<PublicAvatar>(ravi, 'GET', `/users/${owner.user.userId}`)).body;
    expect((await see()).status).toBeNull();
    expect((await see()).inLists).toBe(true);
    const until = new Date(Date.now() + 3_600_000).toISOString();
    const r = await call<AvatarStudioState>(owner, 'PUT', '/me/status', {
      status: 'meeting',
      until,
    });
    expect(r.status).toBe(200);
    expect(r.body.status).toEqual({ id: 'meeting', until });
    // Colleagues are your connections in a workspace (the default audience).
    expect((await see()).status).toBe('meeting');
    expect((await see()).statusFromPresence).toBe(false);
    await call(owner, 'PUT', '/privacy', {
      statusAudience: 'nobody',
      statusFromPresence: true,
      showInLists: false,
    });
    const hidden = await see();
    expect(hidden.status).toBeNull();
    expect(hidden.statusFromPresence).toBe(false);
    expect(hidden.inLists).toBe(false);
    const mine = await call<PublicAvatar>(owner, 'GET', `/users/${owner.user.userId}`);
    expect(mine.body.status).toBe('meeting');
    expect(mine.body.statusFromPresence).toBe(true);
    // A privacy change keeps the other choices (partial update).
    await call(owner, 'PUT', '/privacy', { statusAudience: 'everyone' });
    const shown = await see();
    expect(shown.statusFromPresence).toBe(true);
    expect(shown.inLists).toBe(false);
    const bad = [
      { status: 'sleeping' },
      { status: 'busy', until: new Date(Date.now() - 1000).toISOString() },
      { status: 'busy', until: new Date(Date.now() + 40 * 86_400_000).toISOString() },
    ];
    for (const body of bad) expect((await call(owner, 'PUT', '/me/status', body)).status).toBe(400);
    const cleared = await call<AvatarStudioState>(owner, 'PUT', '/me/status', { status: null });
    expect(cleared.body.status).toBeNull();
    expect((await see()).status).toBeNull();
    await call(owner, 'PUT', '/privacy', {
      visibility: 'nobody',
      statusAudience: 'connections',
      statusFromPresence: false,
      showInLists: true,
    });
  });

  it('exports and resets', async () => {
    const ex = await call<{ format: string; looks: unknown[] }>(owner, 'GET', '/me/export');
    expect(ex.body.format).toBe('sampconnect-avatar/1');
    expect(ex.body.looks.length).toBe(19);
    const r = await call<AvatarStudioState>(owner, 'DELETE', '/me');
    expect(r.body.avatar).toBeNull();
    expect(r.body.looks).toEqual([]);
    expect(r.body.versions).toEqual([]);
    // Privacy choices stay after a reset.
    expect(r.body.privacy.visibility).toBe('nobody');
  });
});

describe('avatar stickers in chat', () => {
  it('sends a sticker as a message with its caption as text', async () => {
    const dm = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: owner.accessToken,
        body: { kind: 'dm', memberIds: [ravi.user.userId] },
      })
    ).body;
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'message:new', (m) => !!avatarStickerOf(m));
    const r = await api<SendMessageAck>(
      h,
      'POST',
      `/v1/conversations/${dm.conversationId}/messages`,
      {
        token: owner.accessToken,
        body: {
          clientMessageId: uuidv7(),
          content: { text: '👋 Hi!', mentions: [] },
          avatarSticker: { sticker: 'hi', look },
        },
      },
    );
    expect(r.status).toBe(200);
    expect(avatarStickerOf(r.body.message)?.sticker).toBe('hi');
    expect(avatarStickerOf(await live)?.look.hair).toBe(look.hair);
    sock.disconnect();
    // Own words are the text of the message too, whatever the app says the text is.
    const own = await api<SendMessageAck>(
      h,
      'POST',
      `/v1/conversations/${dm.conversationId}/messages`,
      {
        token: owner.accessToken,
        body: {
          clientMessageId: uuidv7(),
          content: { text: 'something else', mentions: [] },
          avatarSticker: { sticker: 'hi', look, words: 'Welcome, Ravi!' },
        },
      },
    );
    expect(own.body.message.content.text).toBe('👋 Welcome, Ravi!');
    expect(avatarStickerOf(own.body.message)?.words).toBe('Welcome, Ravi!');
    const bad = await api(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
      token: owner.accessToken,
      body: {
        clientMessageId: uuidv7(),
        content: { text: 'x', mentions: [] },
        avatarSticker: { sticker: 'nope', look },
      },
    });
    expect(bad.status).toBe(400);
  });
});

describe('avatar reactions library', () => {
  const send = (convId: string, sticker: string, replyTo?: string) =>
    api<SendMessageAck>(h, 'POST', `/v1/conversations/${convId}/messages`, {
      token: owner.accessToken,
      body: {
        clientMessageId: uuidv7(),
        content: { text: avatarStickerText(sticker), mentions: [] },
        avatarSticker: { sticker, look },
        ...(replyTo ? { replyToMessageId: replyTo } : {}),
      },
    });

  it('sends new reactions in groups and channels, as replies too, and ranks them as trending', async () => {
    const group = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: owner.accessToken,
        body: { kind: 'group', name: 'Avatar fans', memberIds: [ravi.user.userId] },
      })
    ).body;
    const channel = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: owner.accessToken,
        body: { kind: 'channel_public', name: 'avatar-fun' },
      })
    ).body;
    const first = await send(group.conversationId, 'facepalm');
    expect(first.status).toBe(200);
    expect(avatarStickerOf(first.body.message)?.sticker).toBe('facepalm');
    const reply = await send(group.conversationId, 'happy-birthday', first.body.message.messageId);
    expect(reply.status).toBe(200);
    expect(reply.body.message.replyToMessageId).toBe(first.body.message.messageId);
    expect((await send(channel.conversationId, 'facepalm')).status).toBe(200);
    expect((await send(channel.conversationId, 'heart-eyes')).status).toBe(200);
    // Counters are written after the reply; give them a moment.
    let trending: string[] = [];
    for (let i = 0; i < 20 && trending[0] !== 'facepalm'; i++) {
      await new Promise((r) => setTimeout(r, 50));
      trending = (await call<{ stickers: string[] }>(ravi, 'GET', '/trending')).body.stickers;
    }
    expect(trending[0]).toBe('facepalm');
    expect(trending).toContain('happy-birthday');
    expect(trending).toContain('heart-eyes');
    // Topped up with built-in favourites, no duplicates.
    expect(trending.length).toBeGreaterThanOrEqual(12);
    expect(new Set(trending).size).toBe(trending.length);
  });

  it('follows the workspace rules for Avatar Studio and avatar packs', async () => {
    const rules = (r: Record<string, unknown>) =>
      api(h, 'PUT', `/v1/admin/entitlements/members/${ravi.user.userId}`, {
        token: owner.accessToken,
        body: { rules: r },
      });
    const dm = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: ravi.accessToken,
        body: { kind: 'dm', memberIds: [owner.user.userId] },
      })
    ).body;
    raviDm = dm.conversationId;
    const send = (sticker: string) =>
      api<SendMessageAck>(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
        token: ravi.accessToken,
        body: {
          clientMessageId: uuidv7(),
          content: { text: sticker, mentions: [] },
          avatarSticker: { sticker, look: other },
        },
      });
    expect((await call(ravi, 'PUT', '/me', { spec: other })).status).toBe(200);
    const sent = await send('working');
    expect(sent.status).toBe(200);
    const msgId = sent.body.message.messageId;
    const react = (key: string, method = 'PUT') =>
      api(h, method as never, `/v1/messages/${msgId}/reactions/${encodeURIComponent(key)}`, {
        token: ravi.accessToken,
      });
    expect((await react('avatar:party')).status).toBe(200);

    // Only the Office Life pack: a reaction from any allowed pack works, others are refused.
    expect((await rules({ 'avatar.stickers': { allow: ['office'] } })).status).toBe(200);
    expect((await send('facepalm')).status).toBe(200); // funny + office
    const party = await send('party');
    expect(party.status).toBe(403);
    expect(
      (party.body as unknown as { error: { details: { reason: string } } }).error.details.reason,
    ).toBe('plan');
    expect((await react('avatar:hug')).status).toBe(403);
    expect((await react('avatar:working')).status).toBe(200);
    // Taking a reaction away always works.
    expect((await react('avatar:party', 'DELETE')).status).toBe(200);

    // Avatar Studio off: no editing or sending, but reading and deleting still work.
    expect((await rules({ 'avatar.studio': { access: 'off' } })).status).toBe(200);
    expect((await call(ravi, 'PUT', '/me', { spec: look })).status).toBe(403);
    expect((await send('working')).status).toBe(403);
    expect((await call(ravi, 'GET', '/me')).status).toBe(200);
    expect((await rules({})).status).toBe(200);
  });

  it('can take your avatar out of the stickers you sent, keeping the words', async () => {
    const r = await call<AvatarStudioState & { stickersRemoved: number; stickersKept: number }>(
      ravi,
      'DELETE',
      '/me?stickers=remove',
    );
    expect(r.status).toBe(200);
    expect(r.body.avatar).toBeNull();
    expect(r.body.stickersRemoved).toBeGreaterThanOrEqual(2);
    expect(r.body.stickersKept).toBe(0);
    const msgs = await api<Message[]>(h, 'GET', `/v1/conversations/${raviDm}/messages`, {
      token: owner.accessToken,
    });
    const fromRavi = msgs.body.filter((m) => m.senderId === ravi.user.userId);
    expect(fromRavi.length).toBeGreaterThanOrEqual(2);
    for (const m of fromRavi) expect(avatarStickerOf(m)).toBeNull();
    expect(fromRavi.some((m) => m.content.text === 'working')).toBe(true);
  });
});
