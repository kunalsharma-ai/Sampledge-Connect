import { describe, expect, it } from 'vitest';
import { CALL_EVENT_TYPES, callEventGroup, callEventText } from './call-events.js';
import {
  CallNoteSchema,
  RECORDING_MODES,
  RECORDING_MODE_INFO,
  StartCallRecordingSchema,
  modeOf,
  CallRecordingRulesSchema,
  DEFAULT_CALL_RECORDING_RULES,
  RecordingSessionSchema,
  buildCallSummary,
  liveTranscriptOn,
  noteTimestamp,
  type CallNote,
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

describe('call summary and notepad helpers', () => {
  const note = (o: Partial<CallNote>): CallNote =>
    CallNoteSchema.parse({
      noteId: 'n'.padEnd(24, '0'),
      recordId: 'r'.padEnd(24, '0'),
      callId: 'c'.padEnd(24, '0'),
      conversationId: 'v'.padEnd(24, '0'),
      callTitle: 'Call',
      authorId: 'a'.padEnd(24, '0'),
      kind: 'note',
      text: 'x',
      atMs: null,
      followUpAt: null,
      remindAt: null,
      remindedAt: null,
      contact: null,
      shared: true,
      done: false,
      duringCall: true,
      createdAt: '2026-12-18T10:00:00.000Z',
      updatedAt: '2026-12-18T10:00:00.000Z',
      canEdit: true,
      ...o,
    });

  it('sorts decisions, actions, the timeline and who spoke; private notes only for the author', () => {
    const me = 'a'.padEnd(24, '0');
    const s = buildCallSummary(
      [
        note({ kind: 'decision', text: 'Plan B', callAtMs: 90_000 }),
        note({ kind: 'action', text: 'Send quote', callAtMs: 30_000, shared: false }),
        note({ kind: 'note', text: 'Other private', shared: false, authorId: 'b'.padEnd(24, '0') }),
        note({ kind: 'point', text: 'Follow it', followUpAt: '2026-12-20T09:00:00.000Z' }),
      ],
      [
        { speakerName: 'Asha', text: 'one two three' },
        { speakerName: 'Ravi', text: 'four' },
      ],
      me,
    );
    expect(s.decisions.map((n) => n.text)).toEqual(['Plan B']);
    expect(s.actions.map((n) => n.text)).toEqual(['Send quote', 'Follow it']);
    expect(s.moments.map((m) => m.atMs)).toEqual([30_000, 90_000]);
    expect(s.speakers).toEqual([
      { name: 'Asha', segments: 1, share: 75 },
      { name: 'Ravi', segments: 1, share: 25 },
    ]);
    expect(s.mine.map((n) => n.text)).toEqual(['Send quote']);
    expect(s.shared).toHaveLength(2);
    expect(noteTimestamp(65_000)).toBe('[01:05] ');
  });

  it('reads paused sessions and live transcription state', () => {
    const base = {
      sessionId: 's'.padEnd(24, '0'),
      source: 'app',
      startedBy: 'a'.padEnd(24, '0'),
      startedByName: 'Asha',
      recorderId: null,
      options: { audio: false, video: false, transcript: true },
      requestedAt: '2026-12-18T10:00:00.000Z',
      liveAt: '2026-12-18T10:00:00.000Z',
      consentUntil: null,
      consent: [],
      part: 1,
    };
    const live = RecordingSessionSchema.parse({ ...base, state: 'live' });
    expect(live.pausedMs).toBe(0);
    expect(liveTranscriptOn(live)).toBe(true);
    expect(liveTranscriptOn(RecordingSessionSchema.parse({ ...base, state: 'paused' }))).toBe(
      false,
    );
    expect(DEFAULT_CALL_RECORDING_RULES.sharedNotesEdit).toBe('participants');
    expect(
      CallRecordingRulesSchema.parse({
        ...DEFAULT_CALL_RECORDING_RULES,
        sharedNotesEdit: undefined,
      }).sharedNotesEdit,
    ).toBe('participants');
  });
});

describe('recording modes', () => {
  it('reads the mode of older sessions from their options', () => {
    expect(modeOf({ video: true })).toBe('full');
    expect(modeOf({ video: false })).toBe('audio');
    expect(modeOf({ mode: 'screen', video: true })).toBe('screen');
  });

  it('describes every mode and says which need a video call', () => {
    for (const m of RECORDING_MODES) expect(RECORDING_MODE_INFO[m].label).toBeTruthy();
    expect(RECORDING_MODE_INFO.audio.needsVideoCall).toBe(false);
    expect(RECORDING_MODE_INFO.screen.needsVideoCall).toBe(true);
  });

  it('lets the server pick the recorder by default', () => {
    const parsed = StartCallRecordingSchema.parse({});
    expect(parsed.source).toBe('auto');
  });
});

describe('call activity history', () => {
  it('describes each step in plain words and groups it', () => {
    expect(callEventText({ type: 'person.dropped', data: {} }, 'Asha')).toBe(
      'Asha dropped off (reconnecting)',
    );
    expect(
      callEventText({ type: 'recording.started', data: { where: 'on the server', part: 2 } }, 'x'),
    ).toBe('Recording started (on the server), part 2');
    expect(callEventText({ type: 'recording.ended', data: { why: 'declined' } }, 'x')).toMatch(
      /didn’t allow/,
    );
    expect(callEventGroup('screen.started')).toBe('screen');
    expect(callEventGroup('guest.left')).toBe('people');
    for (const t of CALL_EVENT_TYPES)
      expect(callEventText({ type: t, data: {} }, 'X')).toBeTruthy();
  });
});
