import { describe, expect, it } from 'vitest';
import { normalizeRtcUrl } from './livekit.js';

describe('normalizeRtcUrl', () => {
  it('turns site addresses into WebSocket addresses without /rtc', () => {
    expect(normalizeRtcUrl('https://connect.example.com/')).toBe('wss://connect.example.com');
    expect(normalizeRtcUrl('https://connect.example.com/rtc')).toBe('wss://connect.example.com');
    expect(normalizeRtcUrl(' http://10.0.0.5:7880/rtc/ ')).toBe('ws://10.0.0.5:7880');
    expect(normalizeRtcUrl('wss://lk.example.com')).toBe('wss://lk.example.com');
  });
});
