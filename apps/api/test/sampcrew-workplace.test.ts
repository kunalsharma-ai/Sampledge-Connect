import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import { uuidv7 } from '@sampledge/contracts';
import type {
  Conversation,
  LaunchTicket,
  PartnerCredentials,
  PartnerOrgResult,
  PartnerPeopleResult,
  SendMessageAck,
  Session,
  WorkplaceActivity,
} from '@sampledge/contracts';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Workplace mode (docs/sampcrew-partner.md → Workplace mode): one SampConnect account, two views. A workplace session
 * opened from SampCrew reaches only the organization (the server refuses Network, games and social routes), the
 * activity feed SampCrew shows counts only verified colleagues (people SampCrew linked, still active), and SampCrew's
 * switches become the organization's and the person's feature rules.
 */
let h: Harness;
let crewKey: string;
let org: PartnerOrgResult;
let moduleKey: string;
const ORG = 'crew-wp-1';
const ids: Record<string, string> = {};
const sessions: Record<string, Session> = {};

const asPartner = <T>(method: string, path: string, body?: unknown) =>
  fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${crewKey}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as T }));

const launch = (externalUserId: string, mode?: 'workplace' | 'full') =>
  fetch(`${h.url}/v1/integration/launch`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${moduleKey}` },
    body: JSON.stringify({
      user: { externalUserId },
      view: mode === 'full' ? 'tab' : 'embed',
      ...(mode ? { mode } : {}),
    }),
  }).then(async (r) => ({ status: r.status, body: (await r.json()) as LaunchTicket }));

const open = async (externalUserId: string, mode: 'workplace' | 'full') => {
  const t = await launch(externalUserId, mode);
  expect(t.status).toBe(201);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device() },
  });
  expect(s.status).toBe(200);
  return s.body;
};

const activity = (externalUserId: string, preview = false) =>
  asPartner<WorkplaceActivity>(
    'GET',
    `/v1/partner/orgs/${ORG}/people/${externalUserId}/workplace-activity${preview ? '?preview=1' : ''}`,
  );

/** Their chat in SampCrew, or the SampConnect-only one with `app: null` (docs/app-chats.md). */
const dm = async (from: Session, toUserId: string, app: 'sampcrew' | null = 'sampcrew') =>
  (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: from.accessToken,
      body: { kind: 'dm', memberIds: [toUserId], app },
    })
  ).body;
const send = async (from: Session, conversationId: string, text: string) =>
  (
    await api<SendMessageAck>(h, 'POST', `/v1/conversations/${conversationId}/messages`, {
      token: from.accessToken,
      body: { clientMessageId: uuidv7(), content: { text } },
    })
  ).body.message;

const db = async <T>(fn: (d: import('mongodb').Db) => Promise<T>) => {
  const c = await MongoClient.connect(h.mongoUrl);
  try {
    return await fn(c.db(h.dbName));
  } finally {
    await c.close();
  }
};

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  const consoleAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, consoleAdmin);
  const key = await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
    token: consoleAdmin.accessToken,
    body: { product: 'sampcrew', origins: ['https://crew.example.com'] },
  });
  crewKey = key.body.partnerKey;
  org = (
    await asPartner<PartnerOrgResult>('PUT', `/v1/partner/orgs/${ORG}`, {
      name: 'Frequent Research',
      owner: { externalUserId: 'crew-super', email: 'super@frequent.test', name: 'Super Admin' },
    })
  ).body;
  moduleKey = org.moduleKey!.connectApiKey;
  const people = await asPartner<PartnerPeopleResult>('PUT', `/v1/partner/orgs/${ORG}/people`, {
    people: [
      { externalUserId: 'crew-kunal', email: 'kunal@frequent.test', name: 'Kunal' },
      { externalUserId: 'crew-manager', email: 'manager@frequent.test', name: 'Reporting Manager' },
      { externalUserId: 'crew-colleague', email: 'colleague@frequent.test', name: 'Colleague' },
    ],
  });
  for (const r of people.body.results) ids[r.externalUserId] = r.userId!;
  for (const ext of ['crew-super', 'crew-kunal', 'crew-manager', 'crew-colleague'])
    sessions[ext] = await open(ext, 'full');
}, 90_000);
afterAll(() => h?.close());

describe('workplace session', () => {
  it('reaches the organization but not the personal Network, games or social', async () => {
    const wp = await open('crew-kunal', 'workplace');
    const row = await db((d) =>
      d.collection('devices').findOne({
        tenantId: org.tenantId,
        userId: wp.user.userId,
        revokedAt: null,
        context: 'workplace',
      }),
    );
    expect(row).toBeTruthy();
    expect((await api(h, 'GET', '/v1/me', { token: wp.accessToken })).status).toBe(200);
    expect((await api(h, 'GET', '/v1/conversations', { token: wp.accessToken })).status).toBe(200);
    for (const path of [
      '/v1/network/link',
      '/v1/games/teams',
      '/v1/brain/packs',
      '/v1/streaks/me',
      '/v1/social-publishing/posts',
    ]) {
      const r = await api<{ message?: string }>(h, 'GET', path, { token: wp.accessToken });
      expect(r.status, path).toBe(403);
    }
    expect(
      (
        await api(h, 'POST', '/v1/network/link', {
          token: wp.accessToken,
          body: { device: device() },
        })
      ).status,
    ).toBe(403);
    // The full session of the same person is not limited (the route answers, whatever it says).
    expect(
      (await api(h, 'GET', '/v1/network/link', { token: sessions['crew-kunal']!.accessToken }))
        .status,
    ).not.toBe(403);
  });

  it('keeps the full session when the workplace view signs in on the same device', async () => {
    const both = device();
    const full = await launch('crew-colleague', 'full');
    const a = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: full.body.code, device: both },
    });
    const wpDevice = { ...both, deviceId: uuidv7() };
    const wp = await launch('crew-colleague', 'workplace');
    const b = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: wp.body.code, device: wpDevice },
    });
    expect(b.status).toBe(200);
    expect((await api(h, 'GET', '/v1/me', { token: a.body.accessToken })).status).toBe(200);
  });
});

describe('workplace activity (what SampCrew may show)', () => {
  it('counts only verified colleagues: not someone SampCrew never linked', async () => {
    const kunal = ids['crew-kunal']!;
    const unlinked = await inviteAndLogin(
      h,
      sessions['crew-super']!,
      org.slug,
      'Not From SampCrew',
    );
    const fromManager = await dm(sessions['crew-manager']!, kunal);
    await send(
      sessions['crew-manager']!,
      fromManager.conversationId,
      'Please review the Wave 3 quotas',
    );
    const fromColleague = await dm(sessions['crew-colleague']!, kunal);
    await send(sessions['crew-colleague']!, fromColleague.conversationId, 'Lunch at 1?');
    await send(sessions['crew-colleague']!, fromColleague.conversationId, 'Or 2?');
    const fromUnlinked = await dm(unlinked, kunal, null);
    await send(unlinked, fromUnlinked.conversationId, 'Not a SampCrew colleague');
    // Written in SampConnect only: SampCrew's page never shows or counts it.
    const priv = await dm(sessions['crew-colleague']!, kunal, null);
    await send(sessions['crew-colleague']!, priv.conversationId, 'Only in SampConnect');

    const a = await activity('crew-kunal');
    expect(a.status).toBe(200);
    expect(a.body.unread).toBe(3);
    expect(a.body.chats.map((c) => c.last.sender.externalUserId).sort()).toEqual([
      'crew-colleague',
      'crew-manager',
    ]);
    expect(a.body.chats.every((c) => c.last.preview === null)).toBe(true);
    expect(JSON.stringify(a.body)).not.toContain('Not a SampCrew colleague');
    expect(a.body.chats.map((c) => c.conversationId)).not.toContain(priv.conversationId);

    const withPreview = await activity('crew-kunal', true);
    expect(
      withPreview.body.chats.find((c) => c.last.sender.externalUserId === 'crew-manager')!.last
        .preview,
    ).toBe('Please review the Wave 3 quotas');

    // Reading in SampConnect clears it here too (one conversation, one read state).
    const top = (
      await api<{ serverSequence: number }[]>(
        h,
        'GET',
        `/v1/conversations/${fromColleague.conversationId}/messages`,
        { token: sessions['crew-kunal']!.accessToken },
      )
    ).body;
    await api(h, 'POST', '/v1/messages/receipts', {
      token: sessions['crew-kunal']!.accessToken,
      body: {
        conversationId: fromColleague.conversationId,
        kind: 'read',
        upToSequence: Math.max(...top.map((m) => m.serverSequence)),
      },
    });
    expect((await activity('crew-kunal')).body.unread).toBe(1);
  });

  it('drops a colleague SampCrew removed', async () => {
    const kunal = ids['crew-kunal']!;
    const c = await dm(sessions['crew-colleague']!, kunal);
    await send(sessions['crew-colleague']!, c.conversationId, 'One more thing');
    expect((await activity('crew-kunal')).body.unread).toBe(2);
    await asPartner('PUT', `/v1/partner/orgs/${ORG}/people`, {
      people: [
        {
          externalUserId: 'crew-colleague',
          email: 'colleague@frequent.test',
          name: 'Colleague',
          status: 'removed',
        },
      ],
    });
    const a = await activity('crew-kunal');
    expect(a.body.unread).toBe(1);
    expect(a.body.chats.map((x) => x.last.sender.externalUserId)).toEqual(['crew-manager']);
  });

  it('lists calls ringing from colleagues and their meeting invitations', async () => {
    const kunal = ids['crew-kunal']!;
    const now = new Date();
    const ring = (startedBy: string, id: string) => ({
      _id: id,
      tenantId: org.tenantId,
      conversationId: 'c-' + id,
      media: 'video',
      status: 'live',
      startedBy,
      startedAt: now,
      endedAt: null,
      room: 'r-' + id,
      participants: [
        { userId: startedBy, state: 'joined', joinedAt: now, leftAt: null, ringUntil: null },
        {
          userId: kunal,
          state: 'ringing',
          joinedAt: null,
          leftAt: null,
          ringUntil: new Date(now.getTime() + 45_000),
        },
      ],
      messageId: null,
      lastActivityAt: now,
    });
    const stranger = await db(
      async (d) =>
        (await d
          .collection('users')
          .findOne({ tenantId: org.tenantId, displayName: 'Not From SampCrew' }))!
          ._id as unknown as string,
    );
    await db((d) =>
      d
        .collection('calls')
        .insertMany([
          ring(ids['crew-manager']!, 'call-manager'),
          ring(stranger, 'call-stranger'),
        ] as never),
    );
    const meeting = await api<{ meetingId: string }>(h, 'POST', '/v1/meetings', {
      token: sessions['crew-manager']!.accessToken,
      body: {
        title: 'Quarterly review',
        agenda: '',
        startsAt: new Date(now.getTime() + 3600_000).toISOString(),
        endsAt: new Date(now.getTime() + 5400_000).toISOString(),
        timeZone: 'Asia/Kolkata',
        attendeeIds: [kunal],
      },
    });
    expect(meeting.status).toBe(201);
    const a = await activity('crew-kunal');
    expect(a.body.calls).toEqual([
      expect.objectContaining({
        callId: 'call-manager',
        media: 'video',
        caller: { externalUserId: 'crew-manager', name: 'Reporting Manager' },
      }),
    ]);
    expect(a.body.meetings).toEqual([
      expect.objectContaining({
        title: 'Quarterly review',
        response: 'pending',
        organizer: { externalUserId: 'crew-manager', name: 'Reporting Manager' },
      }),
    ]);
  });

  it('answers only for the partner’s own people', async () => {
    expect((await activity('nobody')).status).toBe(404);
  });
});

describe('SampCrew switches', () => {
  it('become the organization’s and the person’s feature rules, and full SampConnect can be closed', async () => {
    await asPartner('PUT', `/v1/partner/orgs/${ORG}`, {
      name: 'Frequent Research',
      owner: { externalUserId: 'crew-super', email: 'super@frequent.test', name: 'Super Admin' },
      features: { chat: true, voiceCalls: true, videoCalls: false, meetings: true, fullApp: false },
    });
    const orgRule = await db((d) =>
      d
        .collection('entitlement_overrides')
        .findOne({ tenantId: org.tenantId, subject: 'workspace', by: 'workspace' }),
    );
    expect(Object.keys(orgRule!.rules).sort()).toEqual(['calls.group_video', 'calls.video']);
    expect(orgRule!.rules['calls.video']).toMatchObject({ access: 'off' });
    expect((await launch('crew-kunal', 'full')).status).toBe(403);
    expect((await launch('crew-kunal', 'workplace')).status).toBe(201);

    await asPartner('PUT', `/v1/partner/orgs/${ORG}/people`, {
      people: [
        {
          externalUserId: 'crew-kunal',
          email: 'kunal@frequent.test',
          name: 'Kunal',
          features: { voiceCalls: false },
        },
      ],
    });
    const mine = await db((d) =>
      d
        .collection('entitlement_overrides')
        .findOne({ tenantId: org.tenantId, subject: 'member', subjectId: ids['crew-kunal'] }),
    );
    expect(Object.keys(mine!.rules).sort()).toEqual(['calls.group_voice', 'calls.voice']);

    // On again: the partner's "off" goes, nothing else is touched.
    await asPartner('PUT', `/v1/partner/orgs/${ORG}`, {
      name: 'Frequent Research',
      owner: { externalUserId: 'crew-super', email: 'super@frequent.test', name: 'Super Admin' },
      features: { videoCalls: true, fullApp: true },
    });
    expect(
      await db((d) =>
        d
          .collection('entitlement_overrides')
          .findOne({ tenantId: org.tenantId, subject: 'workspace', by: 'workspace' }),
      ),
    ).toBeNull();
    expect((await launch('crew-manager', 'full')).status).toBe(201);
  });
});
