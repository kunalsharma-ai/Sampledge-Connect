import { describe, expect, it } from 'vitest';
import { HttpTransport, TransportError } from './transport';

function transport(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const t = new HttpTransport({
    baseUrl: 'https://connect.example.com',
    getAccessToken: async () => 'tok',
    fetchImpl: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return respond(url, init);
    }) as unknown as typeof fetch,
  });
  return { t, calls };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const req = {
  conversationId: 'c 1',
  clientMessageId: '0190a000-0000-7000-8000-000000000001',
  content: { text: 'hi', mentions: [] },
};

describe('HttpTransport', () => {
  it('treats maintenance like no connection, so queued changes never use up their attempts', async () => {
    const error = {
      code: 'UNAVAILABLE',
      message: 'Being updated',
      details: { reason: 'maintenance' },
    };
    const { t } = transport(() => json(503, { error }));
    await expect(t.sendMessage(req)).rejects.toMatchObject({
      kind: 'network',
      message: 'Being updated',
      details: { reason: 'maintenance' },
    });
    // Any other refusal counts as before.
    const other = transport(() => json(503, { error: { ...error, details: undefined } }));
    await expect(other.t.sendMessage(req)).rejects.toMatchObject({ kind: 'api' });
  });

  it('asks network routes from Work with the linked network session', async () => {
    const auths: string[] = [];
    const t = new HttpTransport({
      baseUrl: 'https://connect.example.com',
      getAccessToken: async () => 'work',
      getNetworkToken: async () => 'net',
      fetchImpl: (async (_url: string, init: RequestInit) => {
        auths.push((init.headers as Record<string, string>).authorization!);
        return json(200, {});
      }) as unknown as typeof fetch,
    });
    await t.network('GET', '/v1/network/me');
    await t.linkNetwork({ device: { deviceId: 'd', name: 'Pixel', platform: 'android' } });
    await t.getAppearance();
    expect(auths).toEqual(['Bearer net', 'Bearer work', 'Bearer work']);
  });

  it('reads your own plan and features, and no other route outside the console', async () => {
    const { t, calls } = transport(() => json(200, { features: {} }));
    await t.platformRequest('GET', '/v1/me/entitlements');
    expect(calls[0]!.url).toContain('/v1/me/entitlements');
    expect(() => t.platformRequest('GET', '/v1/users')).toThrow();
    expect(() => t.platformRequest('PUT', '/v1/me/entitlements')).toThrow();
  });

  it('posts with a bearer token and returns the REST body directly', async () => {
    const { t, calls } = transport(() =>
      json(201, { clientMessageId: req.clientMessageId, duplicate: false, message: {} }),
    );
    const ack = await t.sendMessage(req);
    expect(ack.duplicate).toBe(false);
    expect(calls[0]!.url).toBe('https://connect.example.com/api/v1/conversations/c%201/messages');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
  });

  it('reaches every sign-in security route the screens use, and nothing else under auth', async () => {
    const { t, calls } = transport(() => json(200, {}));
    await t.mfa('GET', '/v1/auth/mfa');
    await t.mfa('POST', '/v1/auth/mfa/totp/setup');
    await t.mfa('GET', '/v1/auth/sign-ins');
    await t.mfa('POST', '/v1/auth/sign-out-others');
    await t.mfa('PUT', '/v1/auth/session-policy', {});
    expect(calls).toHaveLength(5);
    expect(() => t.mfa('POST', '/v1/auth/logout')).toThrow();
    expect(() => t.mfa('GET', '/v1/auth/sign-ins/../../users')).toThrow();
  });

  it('sends a caption clip as raw audio, not JSON', async () => {
    const { t, calls } = transport(() => json(200, { text: 'Hello' }));
    const clip = new Blob([new Uint8Array(8)], { type: 'audio/webm' });
    expect(await t.transcribeCaption('call 1', clip)).toEqual({ text: 'Hello' });
    expect(calls[0]!.url).toBe('https://connect.example.com/api/v1/calls/call%201/captions');
    expect((calls[0]!.init.headers as Record<string, string>)['content-type']).toBe('audio/webm');
    expect(calls[0]!.init.body).toBe(clip);
  });

  it('maps error envelopes and status codes to retryable or permanent errors', async () => {
    const limited = transport(() =>
      json(429, {
        error: { code: 'RATE_LIMITED', message: 'slow down', retryAfterMs: 1500 },
      }),
    ).t;
    const e1 = await limited.sendMessage(req).catch((e: TransportError) => e);
    expect(e1).toBeInstanceOf(TransportError);
    expect((e1 as TransportError).retryable).toBe(true);
    expect((e1 as TransportError).retryAfterMs).toBe(1500);

    const forbidden = transport(() => json(403, { message: 'nope' })).t;
    const e2 = (await forbidden.sendMessage(req).catch((e) => e)) as TransportError;
    expect(e2.code).toBe('FORBIDDEN');
    expect(e2.retryable).toBe(false);

    const receipts = transport(() => json(200, { conversationId: 'c' }));
    await receipts.t.ackReceipt({ conversationId: 'c', kind: 'read', upToSequence: 3 });
    expect(receipts.calls[0]!.url).toBe('https://connect.example.com/api/v1/messages/receipts');

    const expired = transport(() => new Response('', { status: 401 })).t;
    expect(((await expired.sync({}).catch((e) => e)) as TransportError).isAuth).toBe(true);
  });

  it('reports fetch failures as network errors', async () => {
    const down = transport(() => {
      throw new TypeError('Network request failed');
    }).t;
    const e = (await down.sync({}).catch((x) => x)) as TransportError;
    expect(e.kind).toBe('network');
    expect(e.retryable).toBe(true);
  });

  it('sends one request for the same read asked twice at once, and asks again after a change', async () => {
    const answers: ((r: Response) => void)[] = [];
    const { t, calls } = transport(() => new Promise<Response>((r) => answers.push(r)));
    const read = () => t.platformRequest<{ n: number }>('GET', '/v1/me/entitlements');
    const wait = () => new Promise((r) => setTimeout(r));
    const [a, b] = [read(), read()];
    await wait();
    expect(calls).toHaveLength(1);
    // Something changed on the server: this read must not get the answer already on its way.
    t.forgetReads();
    const c = read();
    await wait();
    expect(calls).toHaveLength(2);
    answers[0]!(json(200, { n: 1 }));
    answers[1]!(json(200, { n: 2 }));
    const [one, two, three] = await Promise.all([a, b, c]);
    expect([one.n, two.n, three.n]).toEqual([1, 1, 2]);
    expect(one).not.toBe(two);
    // Nothing is kept once it has arrived.
    void read();
    await wait();
    expect(calls).toHaveLength(3);
  });
});
