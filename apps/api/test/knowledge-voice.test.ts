import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { KhVoiceStatus, KhVoiceText, Session } from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';
import { TranscriptsService } from '../src/ai/transcripts.service.js';
import { TranslationService } from '../src/translation/translation.service.js';

/** Knowledge Hub voice notes: the optional servers of the organization itself. */
let h: Harness;
let owner: Session;
let ravi: Session;
const sent: { url: string; language: unknown; file: string }[] = [];
let down = false;

const json = (v: unknown) =>
  new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } });
const clip = async (query = '', type = 'audio/webm;codecs=opus', s: Session | null = ravi) => {
  const res = await fetch(`${h.url}/v1/knowledge/voice/transcribe${query}`, {
    method: 'POST',
    headers: { 'content-type': type, ...(s ? { authorization: `Bearer ${s.accessToken}` } : {}) },
    body: new Uint8Array(Buffer.from('fake opus audio')),
  });
  return {
    status: res.status,
    body: (await res.json()) as KhVoiceText & { error?: { details?: { reason?: string } } },
  };
};
const status = async () =>
  (await api<KhVoiceStatus>(h, 'GET', '/v1/knowledge/voice', { token: ravi.accessToken })).body;
const integration = (id: string, body: unknown) =>
  api(h, 'PUT', `/v1/admin/integrations/${id}`, { token: owner.accessToken, body });
const translate = (body: unknown) =>
  api<{ text: string }>(h, 'POST', '/v1/knowledge/voice/translate', {
    token: ravi.accessToken,
    body,
  });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  h.app.get(TranscriptsService).fetchImpl = (async (url: string, init: RequestInit) => {
    if (down) throw new Error('refused');
    const form = init.body as FormData;
    sent.push({
      url,
      language: form.get('language'),
      file: (form.get('file') as File).name,
    });
    return url.endsWith('/translations')
      ? json({ text: ' The meeting is tomorrow. ' })
      : json({ text: ' कल मीटिंग है। ', language: 'hindi' });
  }) as typeof fetch;
  h.app.get(TranslationService).fetchImpl = (async (url: string, init: RequestInit) => {
    if (url.endsWith('/languages')) return json([{ code: 'en' }, { code: 'hi' }]);
    const q = (JSON.parse(String(init.body)) as { q: string[] }).q;
    return json({ translatedText: q.map((x) => `EN(${x})`) });
  }) as typeof fetch;
});
afterAll(() => h.close());

describe('voice notes', () => {
  it('needs nothing set up, and says what is missing', async () => {
    expect(await status()).toEqual({ speechServer: false, translation: false });
    const r = await clip();
    expect([r.status, r.body.error?.details?.reason]).toEqual([503, 'not_configured']);
    expect((await translate({ text: 'नमस्ते', target: 'en' })).status).toBe(503);
    expect((await clip('', undefined, null)).status).toBe(401);
  });

  it('uses the organization’s own speech server: chosen language, detection, English notes', async () => {
    await integration('ai.transcription', {
      enabled: true,
      // The server's fixed language is for calls; voice notes ask for their own.
      values: { baseUrl: 'http://stt.acme.test', model: 'whisper-small', language: 'de' },
    });
    expect((await status()).speechServer).toBe(true);
    expect((await clip('?language=hi-IN')).body).toEqual({ text: 'कल मीटिंग है।', language: 'hi' });
    expect((await clip('', 'audio/mp4')).status).toBe(200);
    expect((await clip('?language=hi-IN&to=en')).body.text).toBe('The meeting is tomorrow.');
    expect((await clip('?language=en-IN&to=en')).status).toBe(200);
    expect(sent.map((s) => [s.url.split('/').pop(), s.language, s.file])).toEqual([
      ['transcriptions', 'hi', 'clip.webm'],
      ['transcriptions', null, 'clip.m4a'],
      ['translations', null, 'clip.webm'],
      ['transcriptions', 'en', 'clip.webm'],
    ]);
    expect((await clip('', 'text/plain')).status).toBe(400);
    down = true;
    expect((await clip()).body.error?.details?.reason).toBe('engine');
    down = false;
  });

  it('translates dictated text with the organization’s own translation server', async () => {
    await integration('translation.server', {
      enabled: true,
      values: { engine: 'libretranslate', baseUrl: 'http://lt.acme.test' },
    });
    expect((await status()).translation).toBe(true);
    const r = await translate({ text: 'कल मीटिंग है', target: 'en' });
    expect([r.status, r.body.text]).toEqual([200, 'EN(कल मीटिंग है)']);
    expect((await translate({ text: ' ', target: 'en' })).status).toBe(400);
    expect((await translate({ text: 'x'.repeat(5001), target: 'en' })).status).toBe(400);
  });

  it('stops when the Knowledge Hub is off', async () => {
    const p = await api(h, 'PUT', '/v1/knowledge/policy', {
      token: owner.accessToken,
      body: { enabled: false },
    });
    expect(p.status).toBe(200);
    expect((await clip()).status).toBe(403);
    expect((await translate({ text: 'hello', target: 'en' })).status).toBe(403);
  });
});
