import { describe, expect, it } from 'vitest';
import {
  callShareLabel,
  encodeCallShare,
  formatShareTime,
  readCallShare,
  CALL_SHARE_TITLE_MAX,
} from './call-share.js';

describe('call share attribute', () => {
  it('round-trips a video share', () => {
    const raw = encodeCallShare({ kind: 'video', title: 'launch.mp4', sound: true });
    expect(readCallShare(raw)).toEqual({ kind: 'video', title: 'launch.mp4', sound: true });
  });
  it('reads empty as nothing and junk as a screen share', () => {
    expect(readCallShare('')).toBeNull();
    expect(readCallShare(undefined)).toBeNull();
    expect(readCallShare('{oops')).toEqual({ kind: 'screen', title: '', sound: false });
  });
  it('shortens long names and strips control characters', () => {
    const info = readCallShare(
      encodeCallShare({ kind: 'video', title: `a\u0007${'x'.repeat(200)}`, sound: false }),
    );
    expect(info?.title.length).toBe(CALL_SHARE_TITLE_MAX);
    expect(info?.title.startsWith('ax')).toBe(true);
  });
  it('labels', () => {
    expect(callShareLabel(null, { kind: 'screen', title: '', sound: true })).toBe(
      'You are presenting',
    );
    expect(callShareLabel('Asha', { kind: 'video', title: 'demo.mp4', sound: true })).toBe(
      'Asha is playing demo.mp4',
    );
    expect(callShareLabel('Asha', null)).toBe('Asha is presenting');
  });
  it('formats time', () => {
    expect(formatShareTime(0)).toBe('0:00');
    expect(formatShareTime(65.4)).toBe('1:05');
    expect(formatShareTime(3725)).toBe('1:02:05');
    expect(formatShareTime(Number.NaN)).toBe('0:00');
  });
});
