import { describe, expect, it } from 'vitest';
import {
  CALL_CAMERA_ON_AT_JOIN,
  CallReactionPacketSchema,
  dtmfFrequencies,
  encodeCallPacket,
  localRecordingName,
  publishSourcesFor,
  readCallPacket,
} from './call-controls.js';

describe('call controls', () => {
  it('lets a voice call publish the microphone only', () => {
    expect(publishSourcesFor('audio')).toEqual(['microphone']);
    expect(publishSourcesFor('video')).toContain('camera');
    expect(publishSourcesFor('video')).toContain('screen_share');
  });

  it('starts everyone with the camera off', () => {
    expect(CALL_CAMERA_ON_AT_JOIN).toBe(false);
  });

  it('plays the standard keypad tones', () => {
    expect(dtmfFrequencies('1')).toEqual([697, 1209]);
    expect(dtmfFrequencies('5')).toEqual([770, 1336]);
    expect(dtmfFrequencies('#')).toEqual([941, 1477]);
    expect(dtmfFrequencies('0')).toEqual([941, 1336]);
    expect(dtmfFrequencies('A')).toBeNull();
  });

  it('round-trips data packets and rejects junk', () => {
    const p = encodeCallPacket({ emoji: '👍', at: 5 });
    expect(readCallPacket(CallReactionPacketSchema, p)).toEqual({ emoji: '👍', at: 5 });
    expect(readCallPacket(CallReactionPacketSchema, encodeCallPacket({ emoji: '💩', at: 1 }))).toBe(
      null,
    );
    expect(readCallPacket(CallReactionPacketSchema, new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('names local recordings by date', () => {
    expect(localRecordingName(new Date(2026, 11, 10, 9, 5), 'webm')).toBe(
      'SampConnect call 2026-12-10 09-05.webm',
    );
  });
});
