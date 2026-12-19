import { describe, expect, it } from 'vitest';
import { JITSI_VIDEO_TOOLBAR, jitsiEmbedUrl } from '../src/calls/jitsi.js';

const s = { serverUrl: 'https://meet.example.com', appId: 'samp', appSecret: 'x'.repeat(32) };
const hashOf = (media: 'audio' | 'video') =>
  new URLSearchParams(
    new URL(jitsiEmbedUrl(s as never, { tenant: 't', room: 'r', token: 'jwt', media })).hash.slice(
      1,
    ),
  );

describe('Jitsi sharing buttons', () => {
  it('video calls get Share screen and Share video', () => {
    const buttons = JSON.parse(hashOf('video').get('config.toolbarButtons')!) as string[];
    expect(buttons).toEqual(JITSI_VIDEO_TOOLBAR);
    expect(buttons).toContain('desktop');
    expect(buttons).toContain('sharedvideo');
  });
  it('voice calls still cannot share', () => {
    const buttons = JSON.parse(hashOf('audio').get('config.toolbarButtons')!) as string[];
    expect(buttons).not.toContain('desktop');
    expect(buttons).not.toContain('sharedvideo');
  });
});

describe('Jitsi noise cancellation', () => {
  const hashWith = (noise?: 'off' | 'standard' | 'strong') =>
    new URLSearchParams(
      new URL(
        jitsiEmbedUrl(s as never, { tenant: 't', room: 'r', token: 'jwt', media: 'audio', noise }),
      ).hash.slice(1),
    );
  it('Off turns the browser noise suppression off, Standard/Strong/unset keep it on', () => {
    expect(hashWith('off').get('config.disableNS')).toBe('true');
    expect(hashWith('standard').get('config.disableNS')).toBe('false');
    expect(hashWith('strong').get('config.disableNS')).toBe('false');
    expect(hashWith().get('config.disableNS')).toBe('false');
  });
  it('echo cancellation always stays on', () => {
    expect(hashWith('off').get('config.disableAEC')).toBe('false');
  });
});

describe('Jitsi camera at join', () => {
  it('video and voice calls both start with the camera off, the camera button stays', () => {
    expect(hashOf('video').get('config.startWithVideoMuted')).toBe('true');
    expect(hashOf('audio').get('config.startWithVideoMuted')).toBe('true');
    expect(hashOf('video').get('config.startWithAudioMuted')).toBe('false');
    const buttons = JSON.parse(hashOf('video').get('config.toolbarButtons')!) as string[];
    expect(buttons).toContain('camera');
  });
});
