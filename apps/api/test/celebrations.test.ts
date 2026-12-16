import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Achievement,
  type AchievementList,
  type BirthdayCelebration,
  type BirthdayWish,
  type CelebrationActivity,
  type CelebrationState,
  type MyBirthdayToday,
  type NotificationPage,
  type RichProfile,
  type Session,
  type UpcomingBirthdays,
} from '@sampledge/contracts';
import { CelebrationsService } from '../src/celebrations/celebrations.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

/** Birthdays and achievements (docs/celebrations.md). */
let h: Harness;
let owner: Session; // Priya, admin
let ravi: Session;
let mia: Session;
let guest: Session;
let raviSocket: ClientSocket;
let sweep: CelebrationsService['sweep'];
let slug: string;

const now = new Date();
const today = { day: now.getUTCDate(), month: now.getUTCMonth() + 1 };
const tmr = new Date(now.getTime() + 86_400_000);
const tomorrow = { day: tmr.getUTCDate(), month: tmr.getUTCMonth() + 1 };

const get = <T>(s: Session, path: string) => api<T>(h, 'GET', path, { token: s.accessToken });
const send = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const inbox = async (s: Session) => (await get<NotificationPage>(s, '/v1/notifications')).body;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Celebrations Co');
  slug = t.slug;
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  guest = await inviteAndLogin(h, owner, t.slug, 'Gail Guest', 'guest');
  raviSocket = await connect(h, ravi.accessToken);
  const svc = h.app.get(CelebrationsService);
  sweep = (at?: Date) => svc.sweep(at);
  // Everyone in UTC, reminders at the current hour so the sweep sends them now.
  for (const s of [owner, ravi, mia, guest]) await get(s, '/v1/celebrations/me/today?tz=UTC');
  const policy = (await get<CelebrationState>(owner, '/v1/celebrations/policy')).body.policy;
  const r = await send(owner, 'PUT', '/v1/celebrations/admin/policy', {
    ...policy,
    notifyHour: now.getUTCHours(),
  });
  expect(r.status).toBe(200);
}, 60_000);
afterAll(async () => {
  raviSocket?.disconnect();
  await h?.close();
});

describe('birthdays', () => {
  it('tells colleagues on the day and the day before, once, without the year', async () => {
    await send(owner, 'PATCH', '/v1/me/profile/full', {
      birthday: { ...today, year: 1990, showYear: false },
    });
    await send(mia, 'PATCH', '/v1/me/profile/full', {
      birthday: { ...tomorrow, year: null, showYear: false },
    });
    const live = nextEvent(raviSocket, 'notification:new', (n) => n.kind === 'birthday_today');
    const first = await sweep();
    expect(first.sent).toBeGreaterThan(0);
    const n = await live;
    expect(n).toMatchObject({
      kind: 'birthday_today',
      conversationId: null,
      actorId: owner.user.userId,
      actorName: 'Priya Owner',
    });
    expect(n.preview).toContain('Today is Priya Owner’s birthday');
    const page = await inbox(ravi);
    expect(page.items.filter((x) => x.kind === 'birthday_today')).toHaveLength(1);
    expect(page.items.filter((x) => x.kind === 'birthday_tomorrow')).toHaveLength(1);
    // The birthday person gets their own greeting; guests are not told.
    expect((await inbox(owner)).items.some((x) => x.kind === 'birthday_today')).toBe(true);
    expect((await inbox(guest)).items.some((x) => x.kind.startsWith('birthday'))).toBe(false);
    // Running again (or on another replica) never repeats.
    await sweep();
    expect((await inbox(ravi)).items.filter((x) => x.kind.startsWith('birthday'))).toHaveLength(2);
  });

  it('lists upcoming birthdays as day and month only', async () => {
    const r = await get<UpcomingBirthdays>(ravi, '/v1/celebrations/birthdays');
    expect(r.status).toBe(200);
    expect(r.body.today.map((p) => p.displayName)).toEqual(['Priya Owner']);
    expect(r.body.today[0]).toMatchObject({ celebrating: true, daysUntil: 0, wishedByMe: false });
    expect(r.body.tomorrow.map((p) => p.displayName)).toEqual(['Mia Chen']);
    expect(JSON.stringify(r.body)).not.toContain('1990');
  });

  it('turns on the takeover for the birthday person only', async () => {
    const mine = (await get<MyBirthdayToday>(owner, '/v1/celebrations/me/today')).body;
    expect(mine.celebrating).toBe(true);
    expect(mine.celebration).toMatchObject({ isSelf: true, wishCount: 0, canPost: false });
    const other = (await get<MyBirthdayToday>(ravi, '/v1/celebrations/me/today')).body;
    expect(other).toMatchObject({ celebrating: false, hasBirthday: false });
  });

  it('posts wishes on the wall, counts people, notifies once per person and keeps video private', async () => {
    const live = nextEvent(raviSocket, 'celebration:changed', (e) => e.scope === 'wishes');
    const w1 = await send<BirthdayWish>(
      ravi,
      'POST',
      `/v1/celebrations/birthdays/${owner.user.userId}/wishes`,
      {
        clientId: uuidv7(),
        kind: 'message',
        text: 'Happy birthday Priya! 🎉',
      },
    );
    expect(w1.status).toBe(201);
    await live;
    const clientId = uuidv7();
    const card = await send<BirthdayWish>(
      ravi,
      'POST',
      `/v1/celebrations/birthdays/${owner.user.userId}/wishes`,
      {
        clientId,
        kind: 'card',
        text: 'Have the best day',
        card: {
          templateId: 'premium',
          palette: 1,
          title: 'Happy Birthday',
          to: 'Priya',
          stickers: ['🎂'],
        },
      },
    );
    expect(card.status).toBe(201);
    // A retry with the same clientId returns the same wish.
    const again = await send<BirthdayWish>(
      ravi,
      'POST',
      `/v1/celebrations/birthdays/${owner.user.userId}/wishes`,
      {
        clientId,
        kind: 'card',
        text: 'Have the best day',
        card: { templateId: 'premium', title: 'Happy Birthday' },
      },
    );
    expect(again.body.wishId).toBe(card.body.wishId);
    const video = await send<BirthdayWish>(
      mia,
      'POST',
      `/v1/celebrations/birthdays/${owner.user.userId}/wishes`,
      {
        clientId: uuidv7(),
        kind: 'video',
        text: 'Sent you a little video in chat',
      },
    );
    expect(video.status).toBe(201);
    expect(video.body.private).toBe(true);

    const seen = (
      await get<BirthdayCelebration>(ravi, `/v1/celebrations/birthdays/${owner.user.userId}`)
    ).body;
    expect(seen.wishCount).toBe(2);
    expect(seen.wishes).toHaveLength(3);
    expect(seen.wishes.find((w) => w.kind === 'video')!.text).toBe('');
    const mine = (
      await get<BirthdayCelebration>(owner, `/v1/celebrations/birthdays/${owner.user.userId}`)
    ).body;
    expect(mine.wishes.find((w) => w.kind === 'video')!.text).toBe(
      'Sent you a little video in chat',
    );
    const wishNotes = (await inbox(owner)).items.filter((x) => x.kind === 'birthday_wish');
    expect(wishNotes).toHaveLength(2); // Ravi once (two wishes), Mia once

    const upcoming = (await get<UpcomingBirthdays>(ravi, '/v1/celebrations/birthdays')).body;
    expect(upcoming.today[0]!.wishedByMe).toBe(true);
  });

  it('marks the birthday notification done for whoever wished (Home lifecycle)', async () => {
    // Ravi wished Priya in the test above: his "It's Priya's birthday" is done and read.
    const ravis = (await inbox(ravi)).items.filter(
      (x) => x.kind === 'birthday_today' && x.actorId === owner.user.userId,
    );
    expect(ravis.length).toBeGreaterThan(0);
    for (const n of ravis) {
      expect(n.doneAt).toBeTruthy();
      expect(n.readAt).toBeTruthy();
    }
    // Priya clears "Ravi wished you" herself: it becomes done and read, and stays in history.
    const wished = (await inbox(owner)).items.filter((x) => x.kind === 'birthday_wish');
    expect(wished.length).toBeGreaterThan(0);
    expect(wished.every((n) => !n.doneAt)).toBe(true);
    const r = await send<{ unreadCount: number }>(owner, 'POST', '/v1/notifications/done', {
      notificationIds: wished.map((n) => n.notificationId),
    });
    expect(r.status).toBe(200);
    const after = (await inbox(owner)).items.filter((x) =>
      wished.some((m) => m.notificationId === x.notificationId),
    );
    expect(after).toHaveLength(wished.length);
    expect(after.every((n) => n.doneAt && n.readAt)).toBe(true);
    // Only your own notifications: clearing someone else's ids does nothing.
    const other = (await inbox(owner)).items.find((x) => !x.doneAt);
    if (other) {
      await send(mia, 'POST', '/v1/notifications/done', {
        notificationIds: [other.notificationId],
      });
      const still = (await inbox(owner)).items.find(
        (x) => x.notificationId === other.notificationId,
      );
      expect(still?.doneAt ?? null).toBeNull();
    }
  });

  it('counts a birthday card sent in a direct chat as a wish (Home clears, wall untouched)', async () => {
    // Sam joins and hasn't wished Priya: Priya waits on his Home and bell.
    const sam = await inviteAndLogin(h, owner, slug, 'Sam Lee');
    await get(sam, '/v1/celebrations/me/today?tz=UTC');
    await sweep();
    const before = (await get<UpcomingBirthdays>(sam, '/v1/celebrations/birthdays')).body;
    expect(before.today.find((p) => p.userId === owner.user.userId)?.wishedByMe).toBe(false);
    const wallBefore = (
      await get<BirthdayCelebration>(sam, `/v1/celebrations/birthdays/${owner.user.userId}`)
    ).body.wishCount;
    const dm = (
      await send<{ conversationId: string }>(sam, 'POST', '/v1/conversations', {
        kind: 'dm',
        memberIds: [owner.user.userId],
      })
    ).body;
    // Another occasion changes nothing.
    const sendCard = (occasionId: string) =>
      send(sam, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
        clientMessageId: uuidv7(),
        content: { text: 'For you', mentions: [] },
        greeting: { occasionId, styleId: 'radiant', title: 'Hello', to: 'Priya' },
      });
    expect((await sendCard('diwali')).status).toBe(200);
    await new Promise((r) => setTimeout(r, 300));
    expect(
      (await get<UpcomingBirthdays>(sam, '/v1/celebrations/birthdays')).body.today.find(
        (p) => p.userId === owner.user.userId,
      )?.wishedByMe,
    ).toBe(false);
    expect((await sendCard('birthday')).status).toBe(200);
    let after: UpcomingBirthdays | undefined;
    for (let i = 0; i < 20; i++) {
      after = (await get<UpcomingBirthdays>(sam, '/v1/celebrations/birthdays')).body;
      if (after.today.find((p) => p.userId === owner.user.userId)?.wishedByMe) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(after!.today.find((p) => p.userId === owner.user.userId)?.wishedByMe).toBe(true);
    // His "It's Priya's birthday" is done everywhere; it stays in history.
    const sams = (await inbox(sam)).items.filter(
      (x) => x.kind === 'birthday_today' && x.actorId === owner.user.userId,
    );
    expect(sams.length).toBeGreaterThan(0);
    expect(sams.every((n) => n.doneAt)).toBe(true);
    // The card stays private in the chat: nothing new on the wall.
    const wallAfter = (
      await get<BirthdayCelebration>(sam, `/v1/celebrations/birthdays/${owner.user.userId}`)
    ).body.wishCount;
    expect(wallAfter).toBe(wallBefore);
  });

  it('reacts, hides and reports wishes; admins moderate', async () => {
    const page = (
      await get<BirthdayCelebration>(mia, `/v1/celebrations/birthdays/${owner.user.userId}`)
    ).body;
    const target = page.wishes.find((w) => w.kind === 'message')!;
    const r = await send<BirthdayWish>(
      mia,
      'PUT',
      `/v1/celebrations/wishes/${target.wishId}/reaction`,
      { emoji: '❤️' },
    );
    expect(r.body.reactions).toEqual([{ emoji: '❤️', count: 1, mine: true }]);
    const swap = await send<BirthdayWish>(
      mia,
      'PUT',
      `/v1/celebrations/wishes/${target.wishId}/reaction`,
      { emoji: '🎉' },
    );
    expect(swap.body.reactions).toEqual([{ emoji: '🎉', count: 1, mine: true }]);
    // Only the birthday person hides.
    expect(
      (await send(mia, 'PUT', `/v1/celebrations/wishes/${target.wishId}/hidden`, { hidden: true }))
        .status,
    ).toBe(403);
    expect(
      (
        await send(owner, 'PUT', `/v1/celebrations/wishes/${target.wishId}/hidden`, {
          hidden: true,
        })
      ).status,
    ).toBe(200);
    const after = (
      await get<BirthdayCelebration>(mia, `/v1/celebrations/birthdays/${owner.user.userId}`)
    ).body;
    expect(after.wishes.some((w) => w.wishId === target.wishId)).toBe(false);
    // The author still sees it.
    const author = (
      await get<BirthdayCelebration>(ravi, `/v1/celebrations/birthdays/${owner.user.userId}`)
    ).body;
    expect(author.wishes.find((w) => w.wishId === target.wishId)!.hidden).toBe(true);

    const card = author.wishes.find((w) => w.kind === 'card')!;
    expect(
      (await send(mia, 'POST', `/v1/celebrations/wishes/${card.wishId}/report`, { reason: 'spam' }))
        .status,
    ).toBe(201);
    const q = await get<{ items: { reportId: string; status: string }[] }>(
      owner,
      '/v1/celebrations/admin/reports',
    );
    expect(q.body.items).toHaveLength(1);
    expect((await get(ravi, '/v1/celebrations/admin/reports')).status).toBe(403);
    await send(owner, 'POST', `/v1/celebrations/admin/reports/${q.body.items[0]!.reportId}`, {
      action: 'remove',
    });
    const gone = (
      await get<BirthdayCelebration>(ravi, `/v1/celebrations/birthdays/${owner.user.userId}`)
    ).body;
    expect(gone.wishes.some((w) => w.wishId === card.wishId)).toBe(false);
  });

  it('respects birthday privacy and the wall audience', async () => {
    await send(mia, 'PATCH', '/v1/me/profile/full', { privacy: { birthday: 'nobody' } });
    const r = await get<UpcomingBirthdays>(ravi, '/v1/celebrations/birthdays');
    expect(r.body.tomorrow).toHaveLength(0);
    expect((await get(ravi, `/v1/celebrations/birthdays/${mia.user.userId}`)).status).toBe(404);
    await send(mia, 'PATCH', '/v1/me/profile/full', { privacy: { birthday: 'connections' } });

    await send(owner, 'PUT', '/v1/celebrations/prefs', { wallVisibility: 'only_me' });
    const p = (
      await get<BirthdayCelebration>(mia, `/v1/celebrations/birthdays/${owner.user.userId}`)
    ).body;
    expect(p.wallHidden).toBe(true);
    expect(p.wishes.every((w) => w.authorId === mia.user.userId)).toBe(true);
    expect(p.wishCount).toBeGreaterThan(0); // the counter still shows
    await send(owner, 'PUT', '/v1/celebrations/prefs', {
      wallVisibility: 'connections',
      wallPosting: 'nobody',
    });
    const blocked = await send(
      mia,
      'POST',
      `/v1/celebrations/birthdays/${owner.user.userId}/wishes`,
      {
        clientId: uuidv7(),
        kind: 'message',
        text: 'One more!',
      },
    );
    expect(blocked.status).toBe(403);
    await send(owner, 'PUT', '/v1/celebrations/prefs', { wallPosting: 'connections' });
  });

  it('reminds later, once', async () => {
    const r = await send<{ remindAt: string }>(
      ravi,
      'POST',
      `/v1/celebrations/birthdays/${mia.user.userId}/remind`,
      { at: 'later' },
    );
    expect(r.status).toBe(201);
    const before = (await inbox(ravi)).items.length;
    await sweep(new Date(Date.now() + 4 * 3_600_000));
    await sweep(new Date(Date.now() + 5 * 3_600_000));
    expect((await inbox(ravi)).items.length).toBe(before + 1);
  });

  it('lets people turn off reminders and their own celebration', async () => {
    await send(mia, 'PUT', '/v1/celebrations/prefs', { celebrateMine: false });
    const r = await get<UpcomingBirthdays>(ravi, '/v1/celebrations/birthdays');
    expect(r.body.tomorrow).toHaveLength(0);
    await send(mia, 'PUT', '/v1/celebrations/prefs', { celebrateMine: true });
  });
});

describe('achievements', () => {
  it('adds, edits and shows achievements by visibility', async () => {
    const a = await send<Achievement>(ravi, 'POST', '/v1/celebrations/achievements', {
      clientId: uuidv7(),
      title: 'Promoted to Senior Analyst',
      description: 'After leading three trackers',
      date: '2026-04-01',
      category: 'promotion',
      visibility: 'public',
    });
    expect(a.status).toBe(201);
    expect(a.body.emoji).toBe('🚀');
    await send<Achievement>(ravi, 'POST', '/v1/celebrations/achievements', {
      clientId: uuidv7(),
      title: 'Ran a half marathon',
      date: '2026-02-11',
      category: 'personal',
      visibility: 'private',
    });
    expect(
      (
        await send(ravi, 'POST', '/v1/celebrations/achievements', {
          clientId: uuidv7(),
          title: 'X',
          date: '2026-02-11',
          category: 'nope',
        })
      ).status,
    ).toBe(400);
    const mine = (await get<AchievementList>(ravi, '/v1/celebrations/achievements')).body;
    expect(mine.items.filter((x) => x.kind === 'user')).toHaveLength(2);
    expect(mine.profileCompletion).toBeGreaterThanOrEqual(0);
    const seen = (
      await get<AchievementList>(mia, `/v1/celebrations/achievements/user/${ravi.user.userId}`)
    ).body;
    expect(seen.items.filter((x) => x.kind === 'user').map((x) => x.title)).toEqual([
      'Promoted to Senior Analyst',
    ]);
    expect(seen.hiddenCount).toBeGreaterThanOrEqual(1);
    const edit = await send<Achievement>(
      ravi,
      'PATCH',
      `/v1/celebrations/achievements/${a.body.id}`,
      {
        visibility: 'connections',
        title: 'Promoted to Senior Research Analyst',
      },
    );
    expect(edit.body.title).toBe('Promoted to Senior Research Analyst');
  });

  it('awards milestones once and records the birthday', async () => {
    const mine = (await get<AchievementList>(owner, '/v1/celebrations/achievements')).body;
    expect(mine.items.some((x) => x.kind === 'birthday' && x.emoji === '🎂')).toBe(true);
    const ravis = (await get<AchievementList>(ravi, '/v1/celebrations/achievements')).body;
    const notes = (await inbox(ravi)).items.filter((x) => x.kind === 'achievement');
    // Ravi has conversations (DMs with the owner are created on invite? not always), so just
    // check that milestones never repeat.
    const ids = ravis.items.filter((x) => x.kind === 'milestone').map((x) => x.ruleId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(notes.length).toBeLessThanOrEqual(ids.length);
  });

  it('builds the activity dashboard', async () => {
    const r = (await get<CelebrationActivity>(owner, '/v1/celebrations/me/activity')).body;
    expect(r.birthday).toEqual(today);
    expect(r.wishesReceivedThisYear).toBeGreaterThanOrEqual(2);
    expect(r.recentWishes.length).toBeGreaterThan(0);
  });

  it('turns achievements off for the organization', async () => {
    const st = (await get<CelebrationState>(owner, '/v1/celebrations/policy')).body;
    await send(owner, 'PUT', '/v1/celebrations/admin/policy', {
      ...st.policy,
      achievementsEnabled: false,
    });
    expect((await get<AchievementList>(ravi, '/v1/celebrations/achievements')).body.items).toEqual(
      [],
    );
    expect((await send(ravi, 'PUT', '/v1/celebrations/admin/policy', st.policy)).status).toBe(403);
    await send(owner, 'PUT', '/v1/celebrations/admin/policy', st.policy);
  });
});

describe('SampConnect Network', () => {
  it('tells connections, not strangers, and never shows the year', async () => {
    const link = async (s: Session) =>
      (
        await api<Session>(h, 'POST', '/v1/network/link', {
          token: s.accessToken,
          body: { device: device() },
        })
      ).body;
    const a = await link(ravi);
    const b = await link(mia);
    // A stranger: Owner's Network identity, not connected to Ravi.
    const c = await link(owner);
    const req = await send<{ requestId: string }>(b, 'POST', '/v1/network/requests', {
      clientActionId: uuidv7(),
      toUserId: a.user.userId,
      message: '',
    });
    await send(a, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      clientActionId: uuidv7(),
      accept: true,
      circle: 'friends',
    });
    await get(a, '/v1/celebrations/me/today?tz=UTC');
    await get(b, '/v1/celebrations/me/today?tz=UTC');
    await send(a, 'PATCH', '/v1/me/profile/full', {
      birthday: { ...today, year: 1995, showYear: false },
    });
    // The Network's rules are SampConnect's own (no organization admin): send at this hour.
    await h.app
      .get(TenantDb)
      .tenants.updateOne(
        { _id: a.tenant.tenantId },
        { $set: { celebrationPolicy: { notifyHour: new Date().getUTCHours() } } },
      );
    await sweep();
    const n = (await inbox(b)).items.find((x) => x.kind === 'birthday_today');
    expect(n?.actorId).toBe(a.user.userId);
    const page = await get<BirthdayCelebration>(b, `/v1/celebrations/birthdays/${a.user.userId}`);
    expect(page.status).toBe(200);
    expect(JSON.stringify(page.body)).not.toContain('1995');
    const profile = await get<RichProfile>(b, `/v1/profiles/${a.user.userId}`);
    expect(profile.body.birthday?.year).toBeNull();
    // Not a connection, and the birthday audience is "connections": nothing to see or hear.
    expect((await get(c, `/v1/celebrations/birthdays/${a.user.userId}`)).status).toBe(404);
    expect((await inbox(c)).items.some((x) => x.kind === 'birthday_today')).toBe(false);
  });
});
