import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('./api', () => ({ apiRequest }));
vi.mock('./notification-sounds', () => ({ playUiSound: vi.fn(), stopUiSound: vi.fn() }));
import { cheered, introSeen, loadWelcomeNews, markIntroSeen, nextTurn } from './welcome';

const token = async () => 'token';
const rank = { id: 'r1', kind: 'rank', title: 'Gold', emoji: '🥇', at: new Date().toISOString() };

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  });
  apiRequest.mockReset();
});

describe('welcome', () => {
  it('introduces SampConnect once to each person on this device', () => {
    expect(introSeen('kunal')).toBe(false);
    markIntroSeen('kunal');
    expect(introSeen('kunal')).toBe(true);
    expect(introSeen('asha')).toBe(false);
    expect([nextTurn(), nextTurn(), nextTurn()]).toEqual([0, 1, 2]);
  });

  it('congratulates once, and tells the streaks it was seen', async () => {
    apiRequest.mockImplementation(async (_m: string, path: string) =>
      path === '/v1/streaks/moments' ? { celebrations: [rank] } : null,
    );
    const news = await loadWelcomeNews(token);
    expect(news).toMatchObject({ birthday: false, achievement: { id: 'r1', title: 'Gold' } });
    await cheered(news.achievement!, token);
    expect(apiRequest).toHaveBeenLastCalledWith('POST', '/v1/streaks/celebrations/seen', {
      token: 'token',
      body: { ids: ['r1'] },
    });
    expect((await loadWelcomeNews(token)).achievement).toBeNull();
  });

  it('greets as usual when the server cannot be reached', async () => {
    apiRequest.mockRejectedValue(new Error('offline'));
    expect(await loadWelcomeNews(token)).toEqual({ birthday: false, achievement: null });
  });
});
