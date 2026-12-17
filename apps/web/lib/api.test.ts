import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './api';

/** One identical GET at a time (both accounts and several screens read the same settings). */
describe('apiRequest', () => {
  afterEach(() => vi.unstubAllGlobals());

  const stub = () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const fetchMock = vi.fn(async () => {
      await gate;
      return new Response(JSON.stringify({ theme: 'aurora', list: [1] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    return { fetchMock, release };
  };

  it('shares one request between identical GETs in flight, each with its own copy', async () => {
    const { fetchMock, release } = stub();
    const a = apiRequest<{ list: number[] }>('GET', '/v1/me/chat-theme', { token: 't1' });
    const b = apiRequest<{ list: number[] }>('GET', '/v1/me/chat-theme', { token: 't1' });
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(ra).toEqual(rb);
    ra.list.push(2);
    expect(rb.list).toEqual([1]);
  });

  it('keeps other accounts, other paths, writes and later reads separate', async () => {
    const { fetchMock, release } = stub();
    release();
    await Promise.all([
      apiRequest('GET', '/v1/me/chat-theme', { token: 't1' }),
      apiRequest('GET', '/v1/me/chat-theme', { token: 't2' }),
      apiRequest('GET', '/v1/me/appearance', { token: 't1' }),
      apiRequest('PUT', '/v1/me/appearance', { token: 't1', body: {} }),
      apiRequest('PUT', '/v1/me/appearance', { token: 't1', body: {} }),
    ]);
    await apiRequest('GET', '/v1/me/chat-theme', { token: 't1' });
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('gives every caller the failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response('{"error":{"code":"FORBIDDEN","message":"no"}}', { status: 403 }),
      ),
    );
    const a = apiRequest('GET', '/v1/x', { token: 't' });
    const b = apiRequest('GET', '/v1/x', { token: 't' });
    await expect(a).rejects.toMatchObject({ status: 403 });
    await expect(b).rejects.toMatchObject({ status: 403 });
  });
});
