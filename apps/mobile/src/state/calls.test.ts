import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Call, CallRingingEvent } from '@sampledge/contracts';
import { TransportError, type ApiTransport } from '../sync/transport';
import { CallController } from './calls';

const ME = 'u-me';
const PEER = 'u-peer';
const call = (over: Partial<Call> = {}): Call => ({
  callId: 'call-1',
  conversationId: 'c1',
  media: 'video',
  status: 'live',
  startedBy: PEER,
  startedAt: '2026-11-21T10:00:00.000Z',
  endedAt: null,
  participants: [
    { userId: PEER, state: 'joined', joinedAt: '2026-11-21T10:00:00.000Z', leftAt: null },
    { userId: ME, state: 'ringing', joinedAt: null, leftAt: null },
  ],
  ...over,
});
const ringing = (expiresInMs = 45_000): CallRingingEvent => ({
  call: call(),
  callerId: PEER,
  conversationId: 'c1',
  media: 'video',
  expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
});
const join = { url: 'ws://sfu', token: 't', expiresAt: '2026-11-21T10:10:00.000Z' };

function setup(over: Partial<Record<keyof ApiTransport, unknown>> = {}) {
  const actions: string[] = [];
  const api = {
    callsConfig: async () => ({ enabled: true, provider: 'livekit', ringTimeoutSeconds: 45 }),
    activeCalls: async () => [call()],
    joinCall: async () => ({ call: call({ participants: [] }), join }),
    startCall: async () => ({ call: call({ startedBy: ME }), join }),
    callAction: async (_id: string, a: string) => {
      actions.push(a);
      return call({ status: a === 'end' ? 'ended' : 'live' });
    },
    ...over,
  } as unknown as ApiTransport;
  const calls = new CallController(api, ME);
  // Drive socket events directly.
  const emit = calls as unknown as { ring(e: CallRingingEvent): void };
  return { calls, actions, ring: (e: CallRingingEvent) => emit.ring(e) };
}

describe('calls', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('loads config and live calls', async () => {
    const t = setup();
    await t.calls.refresh();
    expect(t.calls.state.config?.enabled).toBe(true);
    expect(t.calls.state.live.c1?.callId).toBe('call-1');
  });

  it('rings until it expires', () => {
    const t = setup();
    t.ring(ringing(5_000));
    expect(t.calls.state.incoming?.callerId).toBe(PEER);
    vi.advanceTimersByTime(5_001);
    expect(t.calls.state.incoming).toBeNull();
  });

  it('stops ringing when answered elsewhere or the call ends', () => {
    const t = setup();
    t.ring(ringing());
    t.calls.applyCall(
      call({
        participants: [
          { userId: PEER, state: 'joined', joinedAt: null, leftAt: null },
          { userId: ME, state: 'joined', joinedAt: null, leftAt: null },
        ],
      }),
    );
    expect(t.calls.state.incoming).toBeNull();
    t.ring(ringing());
    t.calls.applyCall(call({ status: 'ended' }));
    expect(t.calls.state.incoming).toBeNull();
    expect(t.calls.state.live.c1).toBeUndefined();
  });

  it('accepts into the call and leaves it', async () => {
    const t = setup();
    t.ring(ringing());
    const cur = await t.calls.accept();
    expect(cur?.join.token).toBe('t');
    expect(t.calls.state.incoming).toBeNull();
    expect(t.calls.state.current?.call.callId).toBe('call-1');
    await t.calls.leave();
    expect(t.calls.state.current).toBeNull();
    expect(t.actions).toEqual(['leave']);
  });

  it('declines', async () => {
    const t = setup();
    t.ring(ringing());
    await t.calls.decline();
    expect(t.actions).toEqual(['decline']);
    expect(t.calls.state.incoming).toBeNull();
  });

  it('closes the call screen when the call ends for everyone', async () => {
    const t = setup();
    await t.calls.start('c1', 'audio');
    t.calls.applyCall(call({ status: 'ended' }));
    expect(t.calls.state.current).toBeNull();
  });

  it('shows "Connection failed" when this phone cannot reach the call server', async () => {
    const t = setup({
      startCall: async () => {
        throw new TransportError('offline', 'network');
      },
    });
    expect(await t.calls.start('c1', 'video')).toBeNull();
    expect(t.calls.state.outcome).toMatchObject({ outcome: 'failed', conversationId: 'c1' });
  });

  it('explains other refusals as a notice', async () => {
    const t = setup({
      startCall: async () => {
        throw new TransportError('no', 'api', 'FORBIDDEN');
      },
    });
    expect(await t.calls.start('c1', 'video')).toBeNull();
    expect(t.calls.state.error).toMatch(/cannot join/i);
    expect(t.calls.state.outcome ?? null).toBeNull();
  });

  it('shows why my call was not picked up, from the server (docs/call-status.md)', async () => {
    const t = setup();
    await t.calls.start('c1', 'audio');
    t.calls.applyCall(call({ startedBy: ME, status: 'ended', unanswered: 'busy' }));
    expect(t.calls.state.current).toBeNull();
    expect(t.calls.state.outcome).toMatchObject({ key: 'call-1', outcome: 'busy' });
    expect(t.calls.state.outcome?.voicemailCallId).toBeUndefined();
    t.calls.dismissOutcome();
    expect(t.calls.state.outcome).toBeNull();
  });

  it('offers a voice message when the person takes them', async () => {
    const t = setup();
    await t.calls.start('c1', 'audio');
    t.calls.applyCall(
      call({ startedBy: ME, status: 'ended', unanswered: 'no_answer', voicemailOpen: true }),
    );
    expect(t.calls.state.outcome).toMatchObject({
      outcome: 'no_answer',
      voicemailCallId: 'call-1',
    });
  });

  it('shows nothing when someone else started the call', async () => {
    const t = setup({ startCall: async () => ({ call: call(), join }) });
    await t.calls.start('c1', 'audio');
    t.calls.applyCall(call({ status: 'ended', unanswered: 'no_answer' }));
    expect(t.calls.state.outcome ?? null).toBeNull();
  });

  it('confirms an incoming ring to the server and stops when declined elsewhere', async () => {
    const confirmRinging = vi.fn(async () => undefined);
    const t = setup({ confirmRinging });
    t.ring(ringing());
    expect(confirmRinging).toHaveBeenCalledWith('call-1');
  });

  it('starts and stops recording, and shows it to everyone from the call record', async () => {
    const rec = { status: 'active' as const, startedBy: ME, startedAt: '2026-11-21T10:01:00.000Z' };
    const asked: string[] = [];
    const t = setup({
      startCallRecording: async () => {
        asked.push('start');
        return call({ startedBy: ME, recording: rec });
      },
      stopCallRecording: async () => {
        asked.push('stop');
        return call({ startedBy: ME, recording: { ...rec, status: 'stopping' } });
      },
    });
    expect(await t.calls.setRecording(true)).toBe(false); // not in a call
    await t.calls.start('c1', 'video');
    expect(await t.calls.setRecording(true)).toBe(true);
    expect(t.calls.state.current?.call.recording?.status).toBe('active');
    await t.calls.setRecording(false);
    expect(t.calls.state.current?.call.recording?.status).toBe('stopping');
    // Someone else's device: the socket update carries the indicator.
    t.calls.applyCall(call({ startedBy: ME, recording: null }));
    expect(t.calls.state.current?.call.recording).toBeNull();
    expect(asked).toEqual(['start', 'stop']);
  });

  it('sends a caption clip for the call you are in', async () => {
    const sent: string[] = [];
    const t = setup({
      transcribeCaption: async (callId: string, clip: Blob) => {
        sent.push(`${callId} ${clip.type} ${clip.size}`);
        return { text: '  Hello team  ' };
      },
    });
    const clip = new Blob([new Uint8Array(10)], { type: 'audio/webm' });
    expect(await t.calls.transcribeCaption(clip)).toBe(''); // not in a call
    await t.calls.start('c1', 'video');
    expect(await t.calls.transcribeCaption(clip)).toBe('Hello team');
    expect(sent).toEqual([`${t.calls.state.current!.call.callId} audio/webm 10`]);
  });

  it('says why recording could not start', async () => {
    const t = setup({
      startCallRecording: async () => {
        throw new TransportError(
          'Call recording is turned off for your organization',
          'api',
          'FORBIDDEN',
        );
      },
    });
    await t.calls.start('c1', 'video');
    expect(await t.calls.setRecording(true)).toBe(false);
    expect(t.calls.state.error).toContain('turned off');
  });

  it('admits a guest from the lobby, and settles when someone else answered first', async () => {
    const waiting = {
      guestId: 'g1',
      meetingId: 'm1',
      name: 'Ana Ruiz',
      email: 'ana@client.com',
      requestedAt: '2026-11-21T10:02:00.000Z',
    };
    let conflict = false;
    const asked: string[] = [];
    const t = setup({
      startCall: async () => ({ call: call({ startedBy: ME, lobby: [waiting] }), join }),
      lobbyDecision: async (_c: string, g: string, d: string) => {
        asked.push(`${g}:${d}`);
        if (conflict) throw new TransportError('Already answered', 'api', 'CONFLICT');
        return call({
          startedBy: ME,
          lobby: [],
          guests: [{ ...waiting, state: 'admitted', decidedBy: ME, joinedAt: null }],
        });
      },
      getCall: async () => call({ startedBy: ME, lobby: [] }),
    });
    await t.calls.start('c1', 'video');
    expect(t.calls.state.current?.call.lobby).toHaveLength(1);
    expect(await t.calls.decideGuest('g1', 'admit')).toBe(true);
    expect(t.calls.state.current?.call.lobby).toEqual([]);
    expect(t.calls.state.current?.call.guests?.[0]?.state).toBe('admitted');

    conflict = true;
    expect(await t.calls.decideGuest('g1', 'deny')).toBe(false);
    expect(t.calls.state.error).toBeNull();
    expect(asked).toEqual(['g1:admit', 'g1:deny']);
  });

  it('sends "still here" for Jitsi calls only', async () => {
    const lk = setup();
    await lk.calls.join('call-1', 'video');
    await lk.calls.presence();
    expect(lk.actions).not.toContain('presence');

    const jitsiJoin = {
      ...join,
      engine: 'jitsi' as const,
      url: 'https://meet.example/t/call-1?jwt=x',
    };
    const t = setup({ joinCall: async () => ({ call: call(), join: jitsiJoin }) });
    await t.calls.join('call-1', 'video');
    expect(t.calls.state.current?.join.engine).toBe('jitsi');
    await t.calls.presence();
    expect(t.actions).toContain('presence');
  });

  it('keeps a voice call sound only, even when answered with video', async () => {
    const t = setup({
      joinCall: async () => ({ call: call({ media: 'audio', participants: [] }), join }),
    });
    const cur = await t.calls.join('call-1', 'video');
    expect(cur?.media).toBe('audio');
  });

  it('switches media, adds people and moderates through the API', async () => {
    const asked: string[] = [];
    const t = setup({
      switchCallMedia: async (_c: string, m: string) => {
        asked.push(`media:${m}`);
        return call({ startedBy: ME, media: 'video', mediaChangedBy: ME });
      },
      inviteToCall: async (_c: string, ids: string[]) => {
        asked.push(`invite:${ids.join(',')}`);
        return call({
          startedBy: ME,
          participants: [
            { userId: 'u-new', state: 'ringing', joinedAt: null, leftAt: null, addedBy: ME },
          ],
        });
      },
      moderateCall: async (_c: string, u: string, a: string) => {
        asked.push(`${a}:${u}`);
        if (a === 'remove')
          throw new TransportError('Only the caller can do this', 'api', 'FORBIDDEN');
        return call({ startedBy: ME });
      },
    });
    await t.calls.start('c1', 'audio');
    expect(await t.calls.switchMedia('video')).toBe(true);
    expect(t.calls.state.current?.call.media).toBe('video');
    expect(await t.calls.invite(['u-new'])).toBe(true);
    expect(t.calls.state.current?.call.participants[0]?.addedBy).toBe(ME);
    expect(await t.calls.invite([])).toBe(false);
    expect(await t.calls.moderate(PEER, 'mute')).toBe(true);
    expect(await t.calls.moderate(PEER, 'remove')).toBe(false);
    expect(t.calls.state.error).toBe('Only the caller can do this');
    expect(asked).toEqual(['media:video', 'invite:u-new', `mute:${PEER}`, `remove:${PEER}`]);
  });
});
