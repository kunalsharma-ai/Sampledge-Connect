import { describe, expect, it } from 'vitest';
import { isCallRecordsRoute } from './transport';

describe('call recordings routes (docs/call-records.md)', () => {
  it('only reaches the recordings, notes, rules and per-call record routes', () => {
    expect(isCallRecordsRoute('/v1/call-records?tab=all')).toBe(true);
    expect(isCallRecordsRoute('/v1/call-records/abc/transcript')).toBe(true);
    expect(isCallRecordsRoute('/v1/call-notes?callId=x')).toBe(true);
    expect(isCallRecordsRoute('/v1/admin/call-recording-rules')).toBe(true);
    expect(isCallRecordsRoute('/v1/calls/65f0a1b2c3d4e5f6a7b8c9d0/record')).toBe(true);
    expect(isCallRecordsRoute('/v1/calls/65f0a1b2c3d4e5f6a7b8c9d0/live-transcript')).toBe(true);
    expect(isCallRecordsRoute('/v1/calls/65f0a1b2c3d4e5f6a7b8c9d0/timeline')).toBe(true);
    expect(isCallRecordsRoute('/v1/call-records/abc/pause')).toBe(true);
    expect(isCallRecordsRoute('/v1/call-notes/abc/history')).toBe(true);
    expect(isCallRecordsRoute('/v1/calls/65f0/end')).toBe(false);
    expect(isCallRecordsRoute('/v1/calls/65f0/captions')).toBe(false);
    expect(isCallRecordsRoute('/v1/admin/members')).toBe(false);
    expect(isCallRecordsRoute('/v1/attachments/x/url')).toBe(false);
  });
});
