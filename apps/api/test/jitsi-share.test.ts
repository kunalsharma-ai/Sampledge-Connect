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
