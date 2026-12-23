import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeJwt, jwtVerify } from 'jose';
import {
  uuidv7,
  type Call,
  type CallJoinResponse,
  type Conversation,
  type FeatureBulkRequest,
  type FeatureBulkResult,
  type FeatureControlDetail,
  type FeatureControlView,
  type Message,
  type MyEntitlements,
  type PlanBlockDetails,
  type SectionLayoutView,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  connect,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

/** Feature Management and the calling permissions it enforces (docs/feature-control.md). */
const KEY = 'sampledge';
const SECRET = 'test-secret-test-secret-test-secret-1234';

/** LiveKit RoomService stand-in: rooms, who is in them, and their published tracks. */
function fakeSfu() {
  const rooms = new Map<string, Set<string>>();
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const method = req.url!.split('/').pop()!;
      try {
        const auth = (req.headers.authorization ?? '').replace('Bearer ', '');
        await jwtVerify(auth, new TextEncoder().encode(SECRET), { issuer: KEY });
      } catch {
        res.writeHead(401).end('{"code":"unauthenticated"}');
        return;
      }
      const body = JSON.parse(raw || '{}');
      calls.push({ method, body });
      res.setHeader('content-type', 'application/json');
      if (method === 'CreateRoom') {
        rooms.set(body.name, rooms.get(body.name) ?? new Set());
        return res.end(JSON.stringify({ name: body.name }));
      }
      if (method === 'ListParticipants') {
        const r = rooms.get(body.room);
        if (!r) return res.writeHead(404).end('{"code":"not_found"}');
        return res.end(JSON.stringify({ participants: [...r].map((identity) => ({ identity })) }));
      }
      if (method === 'GetParticipant')
        return res.end(
          JSON.stringify({
            identity: body.identity,
            tracks: [
              { sid: `TR_mic_${body.identity}`, source: 'MICROPHONE', muted: false },
              { sid: `TR_cam_${body.identity}`, source: 1, muted: false },
            ],
          }),
        );
      res.end('{}');
    });
  });
  return { server, rooms, calls };
}

interface Client {
  id: string;
  owner: Session;
  ravi: Session;
  mia: Session;
  dm: Conversation;
  group: Conversation;
}
type Err = { error?: { code: string; message: string; details?: PlanBlockDetails } };

let h: Harness;
let sfu: ReturnType<typeof fakeSfu>;
let admin: Session;
let viewer: Session;
let a: Client;
let b: Client;
let c: Client;
let d: Client;

const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & Err>(h, method, path, { token: s.accessToken, body });
const bulk = (body: FeatureBulkRequest, s = admin) =>
  as<FeatureBulkResult>(s, 'POST', '/v1/platform/feature-control/bulk', body);
const forClient = (x: Client, keys: string[], access: 'on' | 'locked' | 'off' | null) =>
  bulk({ keys, target: { kind: 'clients', ids: [x.id] }, access });
const mine = async (s: Session) => (await as<MyEntitlements>(s, 'GET', '/v1/me/entitlements')).body;
const row = async (key: string) =>
  (await as<FeatureControlView>(admin, 'GET', '/v1/platform/feature-control')).body.features.find(
    (f) => f.key === key,
  )!;
const start = (s: Session, conv: Conversation, media: 'audio' | 'video') =>
  as<CallJoinResponse>(s, 'POST', `/v1/conversations/${conv.conversationId}/calls`, { media });
const end = (s: Session, call: Call) => as(s, 'POST', `/v1/calls/${call.callId}/end`);
const sources = (r: CallJoinResponse) =>
  (decodeJwt(r.join.token).video as { canPublishSources?: string[] }).canPublishSources;
const blocked = (r: { status: number; body: Err }, feature: string) => {
  expect(r.body.error?.details).toMatchObject({ reason: 'plan', feature });
  expect(r.status).toBe(403);
};

async function client(name: string): Promise<Client> {
  const t = await registerTenant(h, name);
  const owner = t.session;
  const ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  const mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  const conv = async (body: unknown) =>
    (await as<Conversation>(owner, 'POST', '/v1/conversations', body)).body;
  return {
    id: owner.tenant.tenantId,
    owner,
    ravi,
    mia,
    dm: await conv({ kind: 'dm', memberIds: [ravi.user.userId] }),
    group: await conv({
      kind: 'group',
      name: 'Team',
      memberIds: [ravi.user.userId, mia.user.userId],
    }),
  };
}

beforeAll(async () => {
  sfu = fakeSfu();
  await new Promise<void>((r) => sfu.server.listen(0, '127.0.0.1', r));
  const port = (sfu.server.address() as { port: number }).port;
  h = await startHarness({
    LIVEKIT_PUBLIC_URL: 'ws://rtc.example.test',
    LIVEKIT_API_URL: `http://127.0.0.1:${port}`,
    LIVEKIT_API_KEY: KEY,
    LIVEKIT_API_SECRET: SECRET,
  });
  const hq = await registerTenant(h, 'SampConnect HQ');
  admin = hq.session;
  await grantPlatformRole(h, admin, 'owner');
  viewer = (await registerTenant(h, 'SampConnect Support')).session;
  await grantPlatformRole(h, viewer, 'support');
  [a, b, c, d] = [
    await client('Client A'),
    await client('Client B'),
    await client('Client C'),
    await client('Client D'),
  ];
});
afterAll(async () => {
  await h.close();
  sfu.server.close();
});

describe('calling permissions per client', () => {
  beforeAll(async () => {
    // A: voice and video. B: voice only. C: everything. D: voice and video, no recording.
    await forClient(a, ['calls.screen_share'], 'off');
    await forClient(b, ['calls.video', 'calls.group_video'], 'off');
    await forClient(d, ['calls.recording'], 'off');
  });

  it('gives everyone voice and video until the console says otherwise', async () => {
    const r = await start(c.owner, c.dm, 'video');
    expect(r.status).toBe(200);
    expect(sources(r.body)).toEqual(
      expect.arrayContaining(['camera', 'microphone', 'screen_share', 'screen_share_audio']),
    );
    expect(r.body.join.can).toEqual({ voice: true, video: true, screenShare: true });
    await end(c.owner, r.body.call);
  });

  it('leaves screen sharing out of the call token of a client without it', async () => {
    const r = await start(a.owner, a.dm, 'video');
    expect(sources(r.body)).toContain('camera');
    expect(sources(r.body)!.some((s) => s.startsWith('screen_share'))).toBe(false);
    expect(r.body.join.can).toMatchObject({ screenShare: false });
    await end(a.owner, r.body.call);
  });

  it('voice only: no video call, and no way to video through a voice call', async () => {
    blocked(await start(b.owner, b.dm, 'video'), 'calls.video');
    blocked(await start(b.owner, b.group, 'video'), 'calls.group_video');
    const r = await start(b.owner, b.dm, 'audio');
    expect(r.status).toBe(200);
    expect(sources(r.body)).toEqual(['microphone']);
    const id = r.body.call.callId;
    blocked(await as(b.owner, 'POST', `/v1/calls/${id}/media`, { media: 'video' }), 'calls.video');
    await end(b.owner, r.body.call);
  });

  it('someone with voice only joins a video call without a camera', async () => {
    const ravi = c.ravi.user.userId;
    const path = `/v1/platform/people/${c.id}/${ravi}/entitlements`;
    const rules = { 'calls.group_video': { access: 'off', limits: [], allow: null } };
    expect((await as(admin, 'PUT', path, { rules, note: '' })).status).toBe(200);
    const r = await start(c.owner, c.group, 'video');
    const id = r.body.call.callId;
    const joined = await as<CallJoinResponse>(c.ravi, 'POST', `/v1/calls/${id}/join`);
    expect(joined.status).toBe(200);
    expect(sources(joined.body)).not.toContain('camera');
    expect(sources(joined.body)).toContain('microphone');

    // Switching the call back and forth keeps it that way on the media server too.
    sfu.rooms.get([...sfu.rooms.keys()].find((x) => x.endsWith(id))!)!.add(ravi);
    await as(c.owner, 'POST', `/v1/calls/${id}/media`, { media: 'audio' });
    await as(c.owner, 'POST', `/v1/calls/${id}/media`, { media: 'video' });
    const last = sfu.calls
      .filter((x) => x.method === 'UpdateParticipant' && x.body.identity === ravi)
      .at(-1)!;
    expect(JSON.stringify(last.body)).toMatch(/microphone/i);
    expect(JSON.stringify(last.body)).not.toMatch(/camera/i);
    await end(c.owner, r.body.call);
    await as(admin, 'PUT', path, { rules: {}, note: '' });
  });

  it('someone without calls can’t join, and isn’t rung', async () => {
    const ravi = c.ravi.user.userId;
    const path = `/v1/platform/people/${c.id}/${ravi}/entitlements`;
    const off = { access: 'off', limits: [], allow: null };
    const rules = Object.fromEntries(
      ['calls.voice', 'calls.video', 'calls.group_voice', 'calls.group_video'].map((k) => [k, off]),
    );
    await as(admin, 'PUT', path, { rules, note: '' });
    const r = await start(c.owner, c.group, 'audio');
    expect(r.body.call.participants.map((p) => p.userId)).not.toContain(ravi);
    blocked(await as(c.ravi, 'POST', `/v1/calls/${r.body.call.callId}/join`), 'calls.group_voice');
    const again = await as(c.owner, 'POST', `/v1/calls/${r.body.call.callId}/invite`, {
      userIds: [ravi],
    });
    expect(again.status).toBe(403);
    await end(c.owner, r.body.call);
    const dm = await start(c.owner, c.dm, 'audio');
    expect(dm.status).toBe(403);
    expect(dm.body.error?.message).toBe('Calls are switched off for this person.');
    await as(admin, 'PUT', path, { rules: {}, note: '' });
  });

  it('refuses recording, transcripts, history and adding people where they are off', async () => {
    const r = await start(d.owner, d.dm, 'audio');
    const id = r.body.call.callId;
    blocked(await as(d.owner, 'POST', `/v1/calls/${id}/record`, {}), 'calls.recording');
    blocked(await as(d.owner, 'POST', `/v1/calls/${id}/recording/start`), 'calls.recording');
    await forClient(d, ['calls.transcription', 'calls.history', 'calls.add_people'], 'off');
    blocked(
      await as(d.owner, 'POST', `/v1/calls/${id}/record`, { audio: false, transcript: true }),
      'calls.transcription',
    );
    blocked(await as(d.owner, 'GET', '/v1/calls/history'), 'calls.history');
    blocked(
      await as(d.owner, 'POST', `/v1/calls/${id}/invite`, { userIds: [d.mia.user.userId] }),
      'calls.add_people',
    );
    await end(d.owner, r.body.call);
    // Client C, on the same plan, is untouched.
    expect((await as(c.owner, 'GET', '/v1/calls/history')).status).toBe(200);
  });

  it('records without a transcript when only transcripts are off', async () => {
    await forClient(c, ['calls.transcription'], 'off');
    const r = await start(c.owner, c.dm, 'audio');
    const rec = await as<{ session: { options: { audio: boolean; transcript: boolean } } }>(
      c.owner,
      'POST',
      `/v1/calls/${r.body.call.callId}/record`,
      { source: 'app' },
    );
    expect(rec.body.error).toBeUndefined();
    expect(rec.body.session.options).toMatchObject({ audio: true, transcript: false });
    await end(c.owner, r.body.call);
    await forClient(c, ['calls.transcription'], null);
  });
});

describe('no way around a switched-off feature', () => {
  const emit = (s: ClientSocket, event: string, body: unknown) =>
    new Promise<{ ok: boolean; error?: Err['error']; data?: { message: Message } }>((res) =>
      (s as unknown as { emit: (...x: unknown[]) => void }).emit(event, body, res),
    );
  const text = (over: Record<string, unknown> = {}) => ({
    conversationId: a.dm.conversationId,
    clientMessageId: uuidv7(),
    content: { text: 'Hello' },
    ...over,
  });

  it('holds the live connection to the same rules as the API', async () => {
    const socket = await connect(h, a.owner.accessToken);
    const sent = await emit(socket, 'message:send', text());
    expect(sent.ok).toBe(true);
    const react = (op: 'add' | 'remove') =>
      emit(socket, 'reaction:set', { messageId: sent.data!.message.messageId, emoji: '👍', op });
    expect((await react('add')).ok).toBe(true);
    await forClient(a, ['messaging.chat', 'messaging.reactions'], 'off');
    expect(await emit(socket, 'message:send', text())).toMatchObject({
      ok: false,
      error: { details: { reason: 'plan', feature: 'messaging.chat' } },
    });
    expect((await react('add')).ok).toBe(false);
    // Taking your own reaction back always works.
    expect((await react('remove')).ok).toBe(true);
    await forClient(a, ['messaging.chat', 'messaging.reactions'], null);
    expect((await emit(socket, 'message:send', text())).ok).toBe(true);
    socket.disconnect();
  });

  it('checks what a message carries: forwards, edits, disappearing', async () => {
    const send = (over = {}) =>
      as<{ message: Message }>(
        a.ravi,
        'POST',
        `/v1/conversations/${a.dm.conversationId}/messages`,
        text(over),
      );
    const m = (await send()).body.message;
    await forClient(a, ['messaging.forwarding', 'messaging.editing'], 'off');
    blocked(await send({ forwardOf: m.messageId }), 'messaging.forwarding');
    const path = `/v1/messages/${m.messageId}`;
    blocked(await as(a.ravi, 'PATCH', path, { content: { text: 'Hi' } }), 'messaging.editing');
    blocked(await as(a.ravi, 'DELETE', `${path}?scope=everyone`), 'messaging.editing');
    expect((await as(a.ravi, 'DELETE', `${path}?scope=me`)).status).toBe(200);
    await forClient(a, ['messaging.disappearing', 'messaging.channels'], 'off');
    blocked(
      await as(a.owner, 'PUT', `/v1/conversations/${a.dm.conversationId}/disappearing`, {
        seconds: 86400,
      }),
      'messaging.disappearing',
    );
    blocked(
      await as(a.owner, 'POST', '/v1/conversations', { kind: 'channel_public', name: 'news' }),
      'messaging.channels',
    );
  });

  it('hides read receipts and online status of people without them', async () => {
    const seen = async () =>
      (
        await as<Record<string, { status: string | null }> | { status: string | null }[]>(
          b.owner,
          'GET',
          `/v1/presence?userIds=${b.ravi.user.userId}`,
        )
      ).body;
    const s = await connect(h, b.ravi.accessToken);
    expect(JSON.stringify(await seen())).toMatch(/"status":"(online|available)"/);
    await forClient(b, ['messaging.presence'], 'off');
    expect(JSON.stringify(await seen())).toMatch(/"status":null/);
    await forClient(b, ['messaging.presence'], null);
    s.disconnect();
  });

  it('offers a client only the games it was given', async () => {
    const path = `/v1/platform/orgs/${b.id}/entitlements`;
    const rules = { 'games.library': { access: 'on', limits: [], allow: ['chess'] } };
    await as(admin, 'PUT', path, { rules, note: '' });
    const hub = await as<{ settings: { disabledGames: string[] } }>(
      b.owner,
      'GET',
      '/v1/games/hub',
    );
    expect(hub.body.settings.disabledGames).toContain('sudoku');
    expect(hub.body.settings.disabledGames).not.toContain('chess');
    const play = (game: string) =>
      as(b.owner, 'POST', '/v1/games/solo', { clientId: uuidv7(), game });
    expect((await play('sudoku')).status).toBe(403);
    await as(admin, 'PUT', path, { rules: {}, note: '' });
  });
});

describe('Feature Management dashboard', () => {
  it('shows every feature with its clients, plans, usage and last change', async () => {
    const v = await as<FeatureControlView>(viewer, 'GET', '/v1/platform/feature-control');
    expect(v.status).toBe(200);
    expect(v.body.clients.map((x) => x.name)).toEqual(
      expect.arrayContaining(['Client A', 'Client B', 'Client C', 'Client D']),
    );
    const f = v.body.features.find((x) => x.key === 'calls.recording')!;
    expect(f).toMatchObject({ module: 'calls', rollout: 'live', defaultAccess: 'on' });
    expect(f.clients.off).toBe(1);
    expect(f.clients.custom).toBe(1);
    expect(f.lastChange?.byName).toBeTruthy();
    expect(v.body.features.find((x) => x.key === 'messaging.chat')!.uses30Days).toBeGreaterThan(0);

    const one = await as<FeatureControlDetail>(
      viewer,
      'GET',
      '/v1/platform/feature-control/calls.recording',
    );
    expect(one.body.clients.find((x) => x.name === 'Client D')).toMatchObject({
      access: 'off',
      from: 'client',
    });
    expect(one.body.clients.find((x) => x.name === 'Client C')).toMatchObject({
      access: 'on',
      from: 'default',
    });
    expect(one.body.history[0]).toMatchObject({
      scope: 'client',
      scopeName: 'Client D',
      changes: [{ field: 'Access', before: 'Not set', after: 'Off' }],
    });
  });

  it('only console admins who manage plans can change anything', async () => {
    const body: FeatureBulkRequest = {
      keys: ['calls.voice'],
      target: { kind: 'everyone' },
      rollout: 'off',
    };
    expect((await bulk(body, viewer)).status).toBe(403);
    expect((await bulk(body, a.owner)).status).toBe(403);
    expect((await as(a.owner, 'GET', '/v1/platform/feature-control')).status).toBe(403);
    expect((await start(c.owner, c.dm, 'audio')).status).toBe(200);
  });

  it('changes many features at once for everyone, and back', async () => {
    const keys = ['messaging.polls', 'messaging.stickers'];
    const target = { kind: 'everyone' } as const;
    const r = await bulk({ keys, target, rollout: 'locked', note: 'Launch week' });
    expect(r.body.changed).toBe(2);
    expect((await mine(c.owner)).features['messaging.polls']).toMatchObject({
      access: 'locked',
      reason: 'rollout',
    });
    expect((await row('messaging.polls')).clients.locked).toBeGreaterThanOrEqual(4);
    // Nothing to change: nothing written.
    expect((await bulk({ keys, target, rollout: 'locked' })).body.changed).toBe(0);
    await bulk({ keys, target, rollout: 'live' });
    expect((await mine(c.owner)).features['messaging.polls']).toBeUndefined();
  });

  it('a default applies where a plan says nothing, and a client can still be given it', async () => {
    const key = 'workspace.approvals';
    await bulk({ keys: [key], target: { kind: 'everyone' }, defaultAccess: 'off' });
    expect((await mine(c.owner)).features[key]).toMatchObject({ access: 'off' });
    await forClient(c, [key], 'on');
    expect((await mine(c.owner)).features[key]).toBeUndefined();
    expect((await mine(a.owner)).features[key]).toMatchObject({ access: 'off' });
    await bulk({ keys: [key], target: { kind: 'everyone' }, defaultAccess: null });
  });

  it('hidden features keep working but tell the apps to show no button', async () => {
    await bulk({ keys: ['messaging.polls'], target: { kind: 'everyone' }, hidden: true });
    expect((await mine(c.owner)).features['messaging.polls']).toMatchObject({
      access: 'on',
      hidden: true,
    });
    await bulk({ keys: ['messaging.polls'], target: { kind: 'everyone' }, hidden: false });
  });

  it('a workspace can’t switch off a mandatory feature', async () => {
    await bulk({ keys: ['messaging.chat'], target: { kind: 'everyone' }, mandatory: true });
    const off = { 'messaging.chat': { access: 'off', limits: [], allow: null } };
    const r = await as(c.owner, 'PUT', '/v1/admin/entitlements/roles/member', {
      rules: off,
      note: '',
    });
    expect(r.status).toBe(403);
    expect(r.body.error?.message).toMatch(/always on for everyone/);
    await bulk({ keys: ['messaging.chat'], target: { kind: 'everyone' }, mandatory: false });
  });

  it('sets limits on plans in bulk, and refuses units a feature can’t count', async () => {
    const plan = (
      await as<{ planId: string }>(admin, 'POST', '/v1/platform/billing/plans', {
        name: 'Starter',
        currency: 'usd',
        monthlyPerSeat: 500,
        yearlyPerSeat: null,
        limits: { seats: null, storageGb: null, recordingHours: null },
      })
    ).body;
    const target: FeatureBulkRequest['target'] = { kind: 'plans', ids: [plan.planId] };
    const limit = { period: 'month', amount: 20, scope: 'member' } as const;
    const ok = await bulk({
      keys: ['messaging.polls'],
      target,
      access: 'on',
      limits: [{ ...limit, unit: 'uses' }],
    });
    expect(ok.body.view.features.find((f) => f.key === 'messaging.polls')!.plans).toEqual([
      { planId: plan.planId, name: 'Starter', access: 'on', limits: 1 },
    ]);
    const bad = await bulk({
      keys: ['messaging.polls'],
      target,
      limits: [{ ...limit, unit: 'minutes' }],
    });
    expect(bad.status).toBe(400);
    // Changing only the access keeps the limit.
    await bulk({ keys: ['messaging.polls'], target, access: 'locked' });
    expect((await row('messaging.polls')).plans[0]).toMatchObject({ access: 'locked', limits: 1 });
  });

  it('reorders one module and renames a feature everywhere', async () => {
    const keys = ['calls.video', 'calls.voice'];
    const r = await as<FeatureControlView>(admin, 'PUT', '/v1/platform/feature-control/order', {
      keys,
    });
    expect(r.body.features.find((f) => f.key === 'calls.video')!.order).toBe(0);
    const mixed = await as(admin, 'PUT', '/v1/platform/feature-control/order', {
      keys: ['calls.video', 'messaging.chat'],
    });
    expect(mixed.status).toBe(400);
    const f = await row('calls.video');
    await as(admin, 'PUT', '/v1/platform/features/calls.video', {
      label: 'Video chat',
      description: f.description,
      category: 'calls',
      audiences: f.audiences,
      units: ['uses', 'minutes'],
      rollout: 'live',
      addOnPrice: null,
      dependsOn: [],
    });
    expect((await mine(a.owner)).labels).toMatchObject({ 'calls.video': 'Video chat' });
    // The order set before stays: a save that doesn't mention it keeps it.
    expect((await row('calls.video')).order).toBe(0);
  });

  it('gives one client its own menu on top of the menu for everyone', async () => {
    const path = `/v1/platform/orgs/${a.id}/sections`;
    const save = (sections: unknown[]) => as<SectionLayoutView>(admin, 'PUT', path, { sections });
    const r = await save([{ id: 'calls', label: 'Phone', order: null, hidden: false }]);
    expect(r.body.sections.find((s) => s.id === 'calls')).toMatchObject({
      customLabel: 'Phone',
      own: true,
    });
    expect((await mine(a.owner)).sections?.calls?.label).toBe('Phone');
    expect((await mine(b.owner)).sections?.calls).toBeUndefined();
    const all = await as<SectionLayoutView>(admin, 'GET', '/v1/platform/sections');
    expect(all.body.sections.find((s) => s.id === 'calls')!.customLabel).toBeNull();
    // Back to what everyone gets.
    await save([{ id: 'calls', label: null, order: null, hidden: false }]);
    expect((await mine(a.owner)).sections?.calls).toBeUndefined();
    expect((await as(viewer, 'PUT', path, { sections: [] })).status).toBe(403);
  });
});
