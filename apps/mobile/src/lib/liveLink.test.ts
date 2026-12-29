import { liveLinkPath } from '@sampledge/contracts';
import { describe, expect, it } from 'vitest';
import { liveIdOf } from './liveLink';

describe('Vibe Live links in messages', () => {
  const server = 'https://connect.example.com';
  it('open in the app when they are of this server', () => {
    expect(liveIdOf(server + liveLinkPath('0192-ab'), server)).toBe('0192-ab');
    expect(liveIdOf(`${server}/app?live=x&s=live`, `${server}/`)).toBe('x');
  });
  it('leaves everything else to the browser', () => {
    expect(liveIdOf(`https://evil.example${liveLinkPath('x')}`, server)).toBeNull();
    expect(liveIdOf(`${server}/app?s=people&live=x`, server)).toBeNull();
    expect(liveIdOf('mailto:a@b.c', server)).toBeNull();
  });
});
