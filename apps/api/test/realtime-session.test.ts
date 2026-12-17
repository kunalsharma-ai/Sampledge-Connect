/**
 * Live connections stay up and never miss events (docs/sync-coverage.md → Staying live):
 * - `session:ready` comes only after the connection joined its rooms, so an event sent right
 *   after it reaches the client (the catch-up sync starts there, not on `connect`);
 * - `session:renew` hands an open connection a fresh access token, so it isn't cut off with
 *   `session:expired` when the token it connected with runs out (it used to be dropped and
 *   rebuilt every 15 minutes, and every screen refetched each time);
 * - a token from another session is refused, and `link:check` answers at once.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io } from 'socket.io-client';
import { socketTarget, uuidv7, type Conversation, type Session } from '@sampledge/contracts';
import { TokenService } from '../src/auth/token.service.js';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let dm: Conversation;
const open: ClientSocket[] = [];

const ack = <T>(s: ClientSocket, event: 'session:renew' | 'link:check', body: unknown) =>
  (
    s.timeout(4000) as unknown as {
      emitWithAck(
        e: string,
        b: unknown,
      ): Promise<{ ok: boolean; data?: T; error?: { code: string } }>;
    }
  ).emitWithAck(event, body);

async function refresh(s: Session): Promise<Session> {
  const res = await api<Session>(h, 'POST', '/v1/auth/refresh', {
    body: { refreshToken: s.refreshToken },
  });
  expect(res.status).toBe(200);
  return res.body;
}

beforeAll(async () => {
  process.env.SOCKET_RECHECK_MS = '400';
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  const res = await api<Conversation>(h, 'POST', '/v1/conversations', {
    token: owner.accessToken,
    body: { kind: 'dm', memberIds: [ravi.user.userId] },
  });
  dm = res.body;
});

afterAll(async () => {
  for (const s of open) s.disconnect();
  delete process.env.SOCKET_RECHECK_MS;
  await h?.close();
});

describe('realtime session', () => {
  it('says ready once its rooms are joined, and events sent right after arrive', async () => {
    const t = socketTarget(h.url);
    const s: ClientSocket = io(t.url, {
      path: t.path,
      auth: { token: owner.accessToken },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    open.push(s);
    // Listening from the start: `session:ready` must follow `connect`.
    let connectedFirst = false;
    s.once('connect', () => (connectedFirst = true));
    await new Promise<void>((resolve) => s.once('session:ready', () => resolve()));
    expect(connectedFirst).toBe(true);
    const got = nextEvent(s, 'message:new', (m) => m.conversationId === dm.conversationId);
    const sent = await api(h, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
      token: ravi.accessToken,
      body: {
        conversationId: dm.conversationId,
        clientMessageId: uuidv7(),
        content: { text: 'right after ready', mentions: [] },
      },
    });
    expect(sent.status).toBe(200);
    expect((await got).content.text).toBe('right after ready');
  });

  it('answers a link check at once', async () => {
    const s = await connect(h, owner.accessToken);
    open.push(s);
    const res = await ack(s, 'link:check', {});
    expect(res.ok).toBe(true);
  });

  it('refuses a token from another session, and garbage', async () => {
    const s = await connect(h, owner.accessToken);
    open.push(s);
    const other = await ack(s, 'session:renew', { token: ravi.accessToken });
    expect(other.ok).toBe(false);
    expect(other.error?.code).toBe('FORBIDDEN');
    const bad = await ack(s, 'session:renew', { token: 'not a token' });
    expect(bad.ok).toBe(false);
    const missing = await ack(s, 'session:renew', {});
    expect(missing.error?.code).toBe('VALIDATION_FAILED');
  });

  it('keeps a renewing connection open when its first token expires, and cuts one that does not', async () => {
    // Short-lived tokens for this case only (the setting's floor is 60 s).
    const cfg = (
      h.app.get(TokenService) as unknown as { cfg: { ACCESS_TOKEN_TTL_SECONDS: number } }
    ).cfg;
    const ttl = cfg.ACCESS_TOKEN_TTL_SECONDS;
    cfg.ACCESS_TOKEN_TTL_SECONDS = 2;
    try {
      let mine = await refresh(owner);
      const renewing = await connect(h, mine.accessToken);
      const stale = await connect(h, mine.accessToken);
      open.push(renewing, stale);
      const cut = nextEvent(stale, 'session:expired', () => true, 6000);
      let renewDropped = false;
      renewing.on('session:expired', () => (renewDropped = true));
      const timer = setInterval(() => {
        void refresh(mine).then(async (next) => {
          mine = next;
          const r = await ack(renewing, 'session:renew', { token: next.accessToken });
          expect(r.ok).toBe(true);
        });
      }, 700);
      try {
        expect((await cut).reason).toBe('token_expired');
        await new Promise((r) => setTimeout(r, 2500));
      } finally {
        clearInterval(timer);
      }
      expect(renewDropped).toBe(false);
      expect(renewing.connected).toBe(true);
      owner = mine;
    } finally {
      cfg.ACCESS_TOKEN_TTL_SECONDS = ttl;
    }
  });
});
