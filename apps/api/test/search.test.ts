import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  newKhId,
  uuidv7,
  type GamesSettings,
  type Conversation,
  type Message,
  type SendMessageAck,
  type SearchResponse,
  type RecentSearches,
  type Session,
  type UploadTicket,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';
import { SearchService } from '../src/search/search.service.js';

let h: Harness;
let slug: string;
let owner: Session;
let ravi: Session;
let olga: Session;
let other: Session;
let privateGroup: Conversation;
let publicChannel: Conversation;

const send = async (s: Session, c: Conversation, text: string) => {
  const r = await api<SendMessageAck>(h, 'POST', `/v1/conversations/${c.conversationId}/messages`, {
    token: s.accessToken,
    body: { clientMessageId: uuidv7(), content: { text, mentions: [] } },
  });
  if (r.status !== 201 && r.status !== 200) throw new Error(`send ${r.status}`);
  return r.body.message as Message;
};
const search = async (s: Session, params: Record<string, string>) => {
  const r = await api<SearchResponse>(h, 'GET', `/v1/search?${new URLSearchParams(params)}`, {
    token: s.accessToken,
  });
  return r;
};

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  slug = t.slug;
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
  olga = await inviteAndLogin(h, owner, slug, 'Olga Novak');
  const mia = await inviteAndLogin(h, owner, slug, 'Mia Chen');
  other = (await registerTenant(h, 'Other Research')).session;
  privateGroup = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Bid team', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
  publicChannel = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'channel_public', name: 'fieldwork-germany' },
    })
  ).body;
  await send(owner, privateGroup, 'The Q4 quota budget for Germany is approved');
  await send(ravi, privateGroup, 'Budget sheet v3 is attached in the drive');
  await send(owner, publicChannel, 'Germany fieldwork starts Monday, quota 400 completes');
  await send(owner, publicChannel, 'Unrelated lunch plans');
});
afterAll(() => h.close());

describe('universal search', () => {
  it('finds messages by partial words, requires every term, newest first, with highlights', async () => {
    const r = await search(owner, { q: 'budg germ' });
    expect(r.status).toBe(200);
    const texts = r.body.messages.items.map((m) => m.snippet);
    expect(texts).toEqual(['The Q4 quota budget for Germany is approved']);
    const hit = r.body.messages.items[0]!;
    expect(hit.snippet.slice(hit.matches[0]![0], hit.matches[0]![1]).toLowerCase()).toBe('budg');
    expect(r.body.terms).toEqual(['budg', 'germ']);

    const quota = await search(owner, { q: 'quota' });
    expect(quota.body.messages.items).toHaveLength(2);
    // Newest first.
    expect(quota.body.messages.items[0]!.conversationId).toBe(publicChannel.conversationId);
  });

  it('never shows a private conversation to someone outside it, but public channels are searchable', async () => {
    const r = await search(olga, { q: 'quota' });
    expect(r.body.messages.items.map((m) => m.conversationId)).toEqual([
      publicChannel.conversationId,
    ]);
    const outsider = await search(other, { q: 'quota' });
    expect(outsider.body.messages.items).toHaveLength(0);
    expect(outsider.body.people.items).toHaveLength(0);
  });

  it('filters by person, conversation and date', async () => {
    const fromRavi = await search(owner, { q: 'budget', from: ravi.user.userId });
    expect(fromRavi.body.messages.items.map((m) => m.senderId)).toEqual([ravi.user.userId]);
    // Person-only search (no text) lists everything they said.
    const all = await search(owner, { from: ravi.user.userId });
    expect(all.status).toBe(200);
    expect(all.body.messages.items).toHaveLength(1);
    expect(all.body.people.items).toHaveLength(0);

    const inChannel = await search(owner, { q: 'quota', in: publicChannel.conversationId });
    expect(inChannel.body.messages.items).toHaveLength(1);
    const future = await search(owner, { q: 'quota', after: '2999-01-01T00:00:00.000Z' });
    expect(future.body.messages.items).toHaveLength(0);
    // A conversation you cannot read returns nothing rather than an error that leaks it.
    const peek = await search(olga, { q: 'budget', in: privateGroup.conversationId });
    expect(peek.body.messages.items).toHaveLength(0);
  });

  it('filters messages that have a link, and refuses unknown has values', async () => {
    await send(owner, publicChannel, 'Roadmap deck at https://docs.example.com/roadmap');
    await send(owner, publicChannel, 'Roadmap deck coming soon.');
    const links = await search(owner, { q: 'roadmap', has: 'link' });
    expect(links.status).toBe(200);
    expect(links.body.messages.items.map((m) => m.snippet)).toEqual([
      'Roadmap deck at https://docs.example.com/roadmap',
    ]);
    // A has filter alone is a search (people and chats are left out, like has:file).
    const only = await search(owner, { has: 'link' });
    expect(only.status).toBe(200);
    expect(only.body.people.items).toHaveLength(0);
    expect((await search(owner, { q: 'roadmap', has: 'gif' })).body.messages.items).toHaveLength(0);
    expect((await search(owner, { q: 'roadmap', has: 'pdf' })).status).toBe(400);
  });

  it('finds people, conversations and DMs by name', async () => {
    const people = await search(owner, { q: 'novak' });
    expect(people.body.people.items.map((p) => p.displayName)).toEqual(['Olga Novak']);
    const convs = await search(olga, { q: 'fieldwork' });
    expect(convs.body.conversations.items).toEqual([
      expect.objectContaining({ conversationId: publicChannel.conversationId, isMember: false }),
    ]);
    expect((await search(olga, { q: 'bid team' })).body.conversations.items).toHaveLength(0);

    await api(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    });
    const dm = await search(owner, { q: 'ravi', types: 'conversations' });
    expect(dm.body.conversations.items.map((c) => c.kind)).toEqual(['dm']);
    expect(dm.body.people.items).toHaveLength(0); // types narrows the search
  });

  it('finds tasks and meetings the caller can see', async () => {
    await api(h, 'POST', '/v1/tasks', {
      token: owner.accessToken,
      body: {
        title: 'Translate the Germany screener',
        conversationId: privateGroup.conversationId,
      },
    });
    const start = new Date(Date.now() + 86400_000);
    await api(h, 'POST', '/v1/meetings', {
      token: owner.accessToken,
      body: {
        title: 'Germany kickoff',
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 1800_000).toISOString(),
        attendeeIds: [ravi.user.userId],
      },
    });
    const r = await search(ravi, { q: 'germany' });
    expect(r.body.tasks.items.map((t) => t.title)).toEqual(['Translate the Germany screener']);
    expect(r.body.meetings.items.map((m) => m.title)).toEqual(['Germany kickoff']);
    const o = await search(olga, { q: 'germany' });
    expect(o.body.tasks.items).toHaveLength(0);
    expect(o.body.meetings.items).toHaveLength(0);
  });

  it('finds your notes and those shared with you, and nobody else’s', async () => {
    const id = newKhId();
    const kh = (s: Session, method: string, path: string, body?: unknown) =>
      api(h, method, `/v1/knowledge/items/${id}${path}`, { token: s.accessToken, body });
    const text = 'Interview the wholesalers about saffron pricing';
    const saved = await kh(owner, 'PUT', '', {
      kind: 'note',
      title: 'Spice study',
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
      },
    });
    expect(saved.status).toBe(200);
    const notes = async (s: Session, q = 'saffron wholes') =>
      (await search(s, { q })).body.notes.items.map((n) => n.itemId);

    const mine = (await search(owner, { q: 'saffron wholes' })).body.notes.items[0]!;
    expect(mine).toMatchObject({ itemId: id, kind: 'note', title: 'Spice study', archived: false });
    expect(mine.matches.map(([a, b]) => mine.snippet.slice(a, b))).toEqual(['wholes', 'saffron']);
    // Private: not a colleague, not another company.
    for (const s of [ravi, olga, other]) expect(await notes(s)).toEqual([]);

    await kh(owner, 'PUT', '/shares', {
      set: [{ type: 'user', id: ravi.user.userId, role: 'viewer' }],
    });
    expect(await notes(ravi)).toEqual([id]);
    expect(await notes(olga)).toEqual([]);
    // Taken back: gone from the results at once.
    await kh(ravi, 'DELETE', '/shares/me');
    expect(await notes(ravi)).toEqual([]);
    await kh(owner, 'DELETE', '');
    expect(await notes(owner)).toEqual([]);
  });

  it('finds games that are switched on, and your own achievements only', async () => {
    const games = async (s: Session) =>
      (await search(s, { q: 'coin quest' })).body.games.items.map((g) => g.gameId);
    expect((await games(ravi))[0]).toBe('coinquest');
    const path = '/v1/games/admin/settings';
    const settings = (await api<GamesSettings>(h, 'GET', path, { token: owner.accessToken })).body;
    const set = (body: GamesSettings) => api(h, 'PUT', path, { token: owner.accessToken, body });
    await set({ ...settings, disabledGames: ['coinquest'] });
    expect(await games(ravi)).not.toContain('coinquest');
    await set(settings);

    await api(h, 'POST', '/v1/celebrations/achievements', {
      token: ravi.accessToken,
      body: {
        clientId: uuidv7(),
        title: 'Promoted to Senior Analyst',
        date: '2026-04-01',
        category: 'promotion',
        visibility: 'private',
      },
    });
    const wins = async (s: Session) =>
      (await search(s, { q: 'senior analyst' })).body.achievements.items.map((a) => a.title);
    expect(await wins(ravi)).toEqual(['Promoted to Senior Analyst']);
    expect(await wins(owner)).toEqual([]);
  });

  it('finds announcements when asked, from channels the caller can read', async () => {
    const make = async (kind: string, name: string) => {
      const c = (
        await api<Conversation>(h, 'POST', '/v1/conversations', {
          token: owner.accessToken,
          body: { kind, name },
        })
      ).body;
      const r = await api(h, 'PUT', `/v1/conversations/${c.conversationId}/posting-policy`, {
        token: owner.accessToken,
        body: { policy: 'moderators' },
      });
      expect(r.status).toBe(200);
      return send(owner, c, `Office closed for Diwali (${name})`);
    };
    const open = await make('channel_public', 'news');
    await make('channel_private', 'leaders');
    await send(owner, publicChannel, 'Diwali lunch at noon');
    const only = await search(ravi, { q: 'diwali', types: 'announcements' });
    expect(only.body.announcements.items.map((m) => m.messageId)).toEqual([open.messageId]);
    // Without asking they are ordinary messages, listed once.
    const all = await search(ravi, { q: 'diwali' });
    expect(all.body.announcements.items).toEqual([]);
    expect(all.body.messages.items).toHaveLength(2);
  });

  it('finds calendar events for their owner and guests, and nobody else', async () => {
    const made = await api(h, 'POST', '/v1/calendy/events', {
      token: ravi.accessToken,
      body: {
        eventId: uuidv7(),
        title: 'Zephyr dentist visit',
        type: 'personal',
        allDay: false,
        date: '2027-03-04',
        time: '10:30',
        timeZone: 'Asia/Kolkata',
        guestIds: [olga.user.userId],
      },
    });
    expect(made.status).toBe(201);
    const found = async (s: Session, more: Record<string, string> = {}) =>
      (await search(s, { q: 'zephyr', ...more })).body.events.items.map((e) => e.date);
    expect(await found(ravi)).toEqual(['2027-03-04']);
    expect(await found(olga)).toEqual(['2027-03-04']);
    expect(await found(owner)).toEqual([]);
    expect(await found(other)).toEqual([]);
    expect(await found(ravi, { after: '2027-04-01T00:00:00.000Z' })).toEqual([]);
    expect(await found(ravi, { from: ravi.user.userId })).toEqual([]);
  });

  it('filters by file type, and finds Vault uploads for their owner only', async () => {
    const upload = async (path: string, extra: object, fileName: string, mimeType: string) => {
      const bytes = Buffer.from(`${fileName} bytes`);
      const t = await api<UploadTicket>(h, 'POST', path, {
        token: ravi.accessToken,
        body: { fileName, mimeType, sizeBytes: bytes.length, ...extra },
      });
      expect(t.status).toBe(201);
      await fetch(h.url + t.body.uploadUrl, {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${ravi.accessToken}`,
          'content-type': 'application/octet-stream',
        },
        body: new Uint8Array(bytes),
      });
      const done = await api<{ attachmentId: string }>(
        h,
        'POST',
        `${path}/${t.body.uploadId}/complete`,
        { token: ravi.accessToken },
      );
      return done.body.attachmentId;
    };
    const inChat = { conversationId: privateGroup.conversationId };
    const ids = [
      await upload('/v1/uploads', inChat, 'kestrel plan.pdf', 'application/pdf'),
      await upload('/v1/uploads', inChat, 'kestrel map.png', 'image/png'),
    ];
    for (const id of ids)
      await api(h, 'POST', `/v1/conversations/${privateGroup.conversationId}/messages`, {
        token: ravi.accessToken,
        body: {
          clientMessageId: uuidv7(),
          content: { text: '', mentions: [] },
          attachmentIds: [id],
        },
      });
    const kept = await upload(
      '/v1/vault/uploads',
      { folderId: null },
      'kestrel lease.pdf',
      'application/pdf',
    );

    const all = (await search(ravi, { q: 'kestrel' })).body;
    expect(all.files.items).toHaveLength(2);
    expect(all.vault.items.map((f) => f.fileName)).toEqual(['kestrel lease.pdf']);
    const pdf = (await search(ravi, { q: 'kestrel', fileType: 'pdf' })).body;
    expect(pdf.files.items.map((f) => f.fileName)).toEqual(['kestrel plan.pdf']);
    expect(pdf.messages.items.flatMap((m) => m.fileNames)).toEqual(['kestrel plan.pdf']);
    expect(pdf.vault.items).toHaveLength(1);
    // Together with "has an image", both must hold.
    const both = (await search(ravi, { q: 'kestrel', fileType: 'pdf', has: 'image' })).body;
    expect(both.messages.items).toEqual([]);
    const byType = (await search(ravi, { fileType: 'image' })).body;
    expect(byType.files.items.map((f) => f.fileName)).toEqual(['kestrel map.png']);
    expect(byType.vault.items).toEqual([]);
    // The workspace owner is in the chat, but never sees into the Vault.
    const theirs = (await search(owner, { q: 'kestrel' })).body;
    expect(theirs.files.items).toHaveLength(2);
    expect(theirs.vault.items).toEqual([]);
    expect((await search(ravi, { q: 'x', fileType: 'exe' })).status).toBe(400);
    // In the Trash it is not found.
    await api(h, 'POST', '/v1/vault/files/trash', {
      token: ravi.accessToken,
      body: { attachmentIds: [kept] },
    });
    expect((await search(ravi, { q: 'kestrel' })).body.vault.items).toEqual([]);
  });

  it('uses the word index when the exact search is too slow, with the same rules', async () => {
    const service = h.app.get(SearchService) as unknown as {
      readMessages: (...a: unknown[]) => Promise<unknown>;
    };
    const real = service.readMessages.bind(service);
    const slow = vi.spyOn(service, 'readMessages').mockImplementation((...a) => {
      const filter = a[1] as { $text?: unknown };
      return filter.$text ? real(...a) : Promise.reject(Object.assign(new Error(), { code: 50 }));
    });
    try {
      const r = await search(ravi, { q: 'quota "germany"', types: 'messages' });
      expect(r.body.messages.items).toHaveLength(2);
      expect(r.body.partial).toBe(true);
      // The private group stays private on this path too.
      const o = await search(olga, { q: 'quota germany', types: 'messages' });
      expect(o.body.messages.items.map((m) => m.conversationId)).toEqual([
        publicChannel.conversationId,
      ]);
      // Nothing found in time: an honest empty answer, and the other groups still arrive.
      const none = await search(ravi, { q: 'germa' });
      expect(none.status).toBe(200);
      expect(none.body.partial).toBe(true);
      expect(none.body.conversations.items.length).toBeGreaterThan(0);
    } finally {
      slow.mockRestore();
    }
  });

  it('pages with offset and more', async () => {
    for (let i = 0; i < 5; i++) await send(owner, publicChannel, `Pager note ${i}`);
    const p1 = await search(owner, { q: 'pager', types: 'messages', limit: '3' });
    expect(p1.body.messages.items).toHaveLength(3);
    expect(p1.body.messages.more).toBe(true);
    const p2 = await search(owner, { q: 'pager', types: 'messages', limit: '3', offset: '3' });
    expect(p2.body.messages.items).toHaveLength(2);
    expect(p2.body.messages.more).toBe(false);
  });

  it('rejects an empty search and treats regex characters literally', async () => {
    expect((await search(owner, { q: '' })).status).toBe(400);
    const r = await search(owner, { q: '.*' });
    expect(r.status).toBe(200);
    expect(r.body.messages.items).toHaveLength(0);
  });

  it('syncs recent searches to every device of the person, and only theirs', async () => {
    const second = (
      await api<Session>(h, 'POST', '/v1/auth/login', {
        body: {
          tenantSlug: slug,
          email: ravi.user.email,
          password: 'temporary password 123',
          device: device('Second laptop'),
        },
      })
    ).body;
    const sock = await connect(h, second.accessToken);
    const event = nextEvent(sock, 'search:recent', () => true);
    const put = await api<{ recent: string[] }>(h, 'PUT', '/v1/search/recent', {
      token: ravi.accessToken,
      body: { recent: ['budget', 'Budget', ' germany ', ''] },
    });
    expect(put.body.recent).toEqual(['budget', 'germany']);
    expect((await event).recent).toEqual(['budget', 'germany']);
    const mine = await api<{ recent: string[] }>(h, 'GET', '/v1/search/recent', {
      token: second.accessToken,
    });
    expect(mine.body.recent).toEqual(['budget', 'germany']);
    const theirs = await api<{ recent: string[] }>(h, 'GET', '/v1/search/recent', {
      token: olga.accessToken,
    });
    expect(theirs.body.recent).toEqual([]);
    sock.disconnect();
  });

  it('remembers nothing new once remembering is off, whichever device asks', async () => {
    const put = async (body: object) =>
      (await api<RecentSearches>(h, 'PUT', '/v1/search/recent', { token: ravi.accessToken, body }))
        .body;
    await put({ recent: ['budget', 'germany'] });
    expect(await put({ recent: ['budget', 'germany'], saving: false })).toEqual({
      recent: ['budget', 'germany'],
      saving: false,
    });
    // A device that has not heard yet.
    expect((await put({ recent: ['private thing', 'budget', 'germany'] })).recent).toEqual([
      'budget',
      'germany',
    ]);
    expect(await put({ recent: [] })).toEqual({ recent: [], saving: false });
    expect(await put({ recent: ['back on'], saving: true })).toEqual({
      recent: ['back on'],
      saving: true,
    });
  });
});
