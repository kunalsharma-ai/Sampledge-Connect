import { describe, expect, it } from 'vitest';
import {
  CALL_RECONNECT_GRACE_MS,
  CALL_VIDEO_PRESETS,
  callShouldEnd,
  callVideoPreset,
  describeCallStats,
  isOneToOneCall,
  resolutionLabel,
} from './call-quality.js';

const at = '2026-12-16T10:00:00.000Z';
const p = (userId: string, state: string, joined = true) => ({
  userId,
  state,
  joinedAt: joined ? at : null,
});

describe('call quality', () => {
  it('defaults to Auto HD and sends HD with smaller simulcast layers', () => {
    expect(callVideoPreset(undefined).id).toBe('auto');
    expect(callVideoPreset('nonsense').id).toBe('auto');
    expect(CALL_VIDEO_PRESETS.auto.capture.height).toBe(720);
    expect(CALL_VIDEO_PRESETS.fullhd.capture.height).toBe(1080);
    for (const q of Object.values(CALL_VIDEO_PRESETS))
      for (const l of q.layers) expect(l.height).toBeLessThan(q.capture.height);
  });

  it('names resolutions and stats in plain words', () => {
    expect(resolutionLabel(1080)).toBe('Full HD');
    expect(resolutionLabel(720)).toBe('HD');
    expect(describeCallStats({ height: 720, fps: 29.7, kbps: 2400 })).toBe(
      '720p · 30 fps · 2.4 Mbps',
    );
  });
});

describe('when a call ends', () => {
  it('ends a one-to-one call when either person hangs up', () => {
    const call = { participants: [p('a', 'joined'), p('b', 'left')] };
    expect(isOneToOneCall(call)).toBe(true);
    expect(callShouldEnd(call)).toBe(true);
    expect(callShouldEnd({ participants: [p('a', 'left'), p('b', 'joined')] })).toBe(true);
  });

  it('keeps a call going while someone reloads the page (they are reconnecting)', () => {
    const back = { ...p('b', 'left'), reconnecting: true };
    expect(callShouldEnd({ participants: [p('a', 'joined'), back] })).toBe(false);
    expect(CALL_RECONNECT_GRACE_MS).toBeGreaterThanOrEqual(10_000);
  });

  it('keeps a one-to-one call ringing while the other person has not answered', () => {
    expect(callShouldEnd({ participants: [p('a', 'joined'), p('b', 'ringing', false)] })).toBe(
      false,
    );
  });

  it('keeps a group call open while two people are in it, and a meeting with guests', () => {
    const group = { participants: [p('a', 'joined'), p('b', 'left'), p('c', 'joined')] };
    expect(callShouldEnd(group)).toBe(false);
    const meeting = {
      participants: [p('a', 'joined'), p('b', 'left')],
      guests: [{ state: 'left', joinedAt: at }],
    };
    expect(isOneToOneCall(meeting)).toBe(false);
    expect(callShouldEnd(meeting)).toBe(false);
  });

  it('ends any call nobody is left in, and an unanswered call', () => {
    expect(callShouldEnd({ participants: [p('a', 'left'), p('b', 'joined', false)] })).toBe(true);
    expect(
      callShouldEnd({
        participants: [p('a', 'joined'), p('b', 'declined', false), p('c', 'missed', false)],
      }),
    ).toBe(true);
    expect(callShouldEnd({ status: 'ended', participants: [] })).toBe(false);
  });
});
