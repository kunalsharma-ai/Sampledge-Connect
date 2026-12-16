import { describe, expect, it } from 'vitest';
import {
  RecordingOptionsSchema,
  segmentAt,
  speakerFor,
  subtitleTime,
  transcriptAs,
  type CallTranscriptSegment,
} from './call-records.js';

const seg = (i: number, startMs: number, endMs: number, speakerName: string, text: string) =>
  ({
    i,
    startMs,
    endMs,
    part: 1,
    speakerId: null,
    speakerName,
    text,
    edited: false,
  }) satisfies CallTranscriptSegment;

const segs = [seg(0, 0, 3000, 'Kunal', 'Hello.'), seg(1, 3200, 6000, 'Ravi', 'Hi there.')];

describe('call transcripts (docs/call-records.md)', () => {
  it('names the speaker who talked most during a segment', () => {
    const turns = [
      { identity: 'a', name: 'Kunal', startMs: 0, endMs: 2500 },
      { identity: 'b', name: 'Ravi', startMs: 2500, endMs: 7000 },
    ];
    expect(speakerFor({ startMs: 0, endMs: 3000 }, turns)?.name).toBe('Kunal');
    expect(speakerFor({ startMs: 3200, endMs: 6000 }, turns)?.name).toBe('Ravi');
    expect(speakerFor({ startMs: 8000, endMs: 9000 }, turns)).toBeNull();
  });

  it('finds the line being spoken at a playback position', () => {
    expect(segmentAt(segs, 0)).toBe(0);
    expect(segmentAt(segs, 3100)).toBe(0);
    expect(segmentAt(segs, 4000)).toBe(1);
    expect(segmentAt([], 10)).toBe(-1);
  });

  it('writes text, SRT and VTT', () => {
    expect(transcriptAs(segs, 'txt', 'Call')).toBe(
      'Call\n\n[00:00] Kunal: Hello.\n[00:03] Ravi: Hi there.\n',
    );
    expect(transcriptAs(segs, 'srt')).toContain('1\n00:00:00,000 --> 00:00:03,000\nKunal: Hello.');
    expect(transcriptAs(segs, 'vtt').startsWith('WEBVTT\n\n00:00:00.000 --> 00:00:03.000')).toBe(
      true,
    );
    expect(subtitleTime(3_723_004, false)).toBe('01:02:03,004');
  });

  it('lets any mix of audio, video and transcript be chosen, but not nothing', () => {
    expect(
      RecordingOptionsSchema.safeParse({ audio: false, video: false, transcript: true }).success,
    ).toBe(true);
    expect(
      RecordingOptionsSchema.safeParse({ audio: true, video: true, transcript: false }).success,
    ).toBe(true);
    expect(
      RecordingOptionsSchema.safeParse({ audio: false, video: false, transcript: false }).success,
    ).toBe(false);
  });
});
