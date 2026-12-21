import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_TRANSLATION_PREFS as DEFAULTS,
  uuidv7,
  type Conversation,
  type MessageTranslation,
  type SendMessageAck,
  type Session,
  type TranslationPrefsState,
  type TranslationStatus,
} from '@sampledge/contracts';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * A stand-in LibreTranslate server: it "translates" by tagging each piece with the target, so
 * tests can see exactly what was sent. `mode` makes it fail; `calls` counts translate requests.
 */
let server: Server;
let base = '';
let mode: 'ok' | 'down' | 'slow' = 'ok';
let calls = 0;
let sent: string[][] = [];

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let outsider: Session;
let team: Conversation;
let mongo: MongoClient;
let db: Db;

const send = async (s: Session, text: string) =>
  (
    await api<SendMessageAck>(h, 'POST', `/v1/conversations/${team.conversationId}/messages`, {
      token: s.accessToken,
      body: { clientMessageId: uuidv7(), content: { text, mentions: [] } },
    })
  ).body.message;
const translate = (s: Session, messageId: string, body: object = { targetLanguage: 'en' }) =>
  api<MessageTranslation & { error?: { code: string; message: string } }>(
    h,
    'POST',
    `/v1/translation/messages/${messageId}`,
    { token: s.accessToken, body },
  );
const configure = (values: Record<string, unknown>, enabled = true) =>
  api(h, 'PUT', `/v1/admin/integrations/translation.server`, {
    token: owner.accessToken,
    body: { enabled, values },
  });

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (mode === 'down') return void res.writeHead(500).end('internal secret detail');
      if (req.url === '/languages')
        return void res.end(
          JSON.stringify(
            ['en', 'hi', 'es', 'de', 'pt', 'zh-Hans', 'zh-Hant'].map((code) => ({ code })),
          ),
        );
      const j = JSON.parse(body || '{}');
      if (req.url === '/detect')
        return void res.end(JSON.stringify([{ language: 'es', confidence: 90 }]));
      calls++;
      const q = j.q as string[];
      sent.push(q);
      const reply = () =>
        res.end(
          JSON.stringify({
            translatedText: q.map((p) => `[${j.target}] ${p}`),
            detectedLanguage: q.map(() => ({ language: 'es', confidence: 90 })),
          }),
        );
      if (mode === 'slow') setTimeout(reply, 300);
      else reply();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  h = await startHarness();
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  const t = await registerTenant(h, 'Polyglot Labs');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  outsider = await inviteAndLogin(h, owner, t.slug, 'Omar Outside');
  team = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Global team', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
});
afterAll(async () => {
  await mongo.close();
  await h.close();
  await new Promise((r) => server.close(r));
});

describe('message translation', () => {
  it('is off until an admin sets up a server, and says so to everyone', async () => {
    const st = await api<TranslationStatus>(h, 'GET', '/v1/translation/status', {
      token: ravi.accessToken,
    });
    expect(st.body).toMatchObject({ available: false, engine: null });
    expect(st.body.reason).toMatch(/not set up/);
    const m = await send(ravi, '¿Podemos mover la reunión al jueves por la tarde?');
    const r = await translate(mia, m.messageId);
    expect(r.status).toBe(503);
    // Only admins configure it.
    expect(
      (
        await api(h, 'PUT', `/v1/admin/integrations/translation.server`, {
          token: ravi.accessToken,
          body: { enabled: true, values: { baseUrl: base } },
        })
      ).status,
    ).toBe(403);
  });

  it('tests the connection and turns on for everyone (not only the owner)', async () => {
    expect((await configure({ engine: 'libretranslate', baseUrl: base })).status).toBe(200);
    const test = await api<{ ok: boolean; message: string }>(
      h,
      'POST',
      '/v1/admin/integrations/translation.server/test',
      { token: owner.accessToken, body: {} },
    );
    expect(test.body).toMatchObject({ ok: true });
    const st = await api<TranslationStatus>(h, 'GET', '/v1/translation/status', {
      token: mia.accessToken,
    });
    expect(st.body).toEqual({ available: true, engine: 'libretranslate', reason: null });
  });

  it('translates a group message, detecting the language and keeping formatting', async () => {
    const text = '¡Hola equipo! 👋\n\nLa reunión es el 12/05 a las 10:30.\nGracias @Mia Chen';
    const m = await send(ravi, text);
    const r = await translate(mia, m.messageId);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      messageId: m.messageId,
      sourceLanguage: 'es',
      targetLanguage: 'en',
      engine: 'libretranslate',
      cached: false,
    });
    expect(r.body.text).toBe(
      '[en] ¡Hola equipo! 👋\n\n[en] La reunión es el 12/05 a las 10:30.\n[en] Gracias @Mia Chen',
    );
    // Emoji, mentions and line breaks never went to the engine.
    expect(sent.at(-1)).toEqual([
      '¡Hola equipo!',
      'La reunión es el 12/05 a las 10:30.',
      'Gracias',
    ]);
    // The original message is untouched and nothing new was posted.
    const list = await api<{ messageId: string; content: { text: string } }[]>(
      h,
      'GET',
      `/v1/conversations/${team.conversationId}/messages`,
      { token: ravi.accessToken },
    );
    expect(list.body.find((x) => x.messageId === m.messageId)!.content.text).toBe(text);
    expect(list.body.some((x) => x.content.text.startsWith('[en]'))).toBe(false);
  });

  it('reuses the cached translation, for anyone who can read the message', async () => {
    const m = await send(ravi, 'Necesitamos el presupuesto final antes del viernes, por favor.');
    calls = 0;
    expect((await translate(mia, m.messageId)).body.cached).toBe(false);
    expect((await translate(mia, m.messageId)).body.cached).toBe(true);
    expect((await translate(owner, m.messageId)).body.cached).toBe(true);
    expect(calls).toBe(1);
    // Another target is a new translation.
    const de = await translate(mia, m.messageId, { targetLanguage: 'de' });
    expect(de.body.text).toBe(
      '[de] Necesitamos el presupuesto final antes del viernes, por favor.',
    );
    expect(calls).toBe(2);
    // The cache keeps the text encrypted.
    const row = await db.collection('message_translations').findOne({ messageId: m.messageId });
    expect(row?.text).toBeTruthy();
    expect(String(row?.text)).not.toMatch(/presupuesto/);
  });

  it('shares one engine call between duplicate requests in flight', async () => {
    const m = await send(ravi, 'Por favor revisen el documento compartido esta semana.');
    calls = 0;
    mode = 'slow';
    const all = await Promise.all([1, 2, 3].map(() => translate(mia, m.messageId)));
    mode = 'ok';
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(calls).toBe(1);
  });

  it('translates again after an edit (new text, new translation)', async () => {
    const m = await send(ravi, 'El informe está listo para revisar.');
    await translate(mia, m.messageId);
    await api(h, 'PATCH', `/v1/messages/${m.messageId}`, {
      token: ravi.accessToken,
      body: { content: { text: 'El informe final está listo para revisar hoy.' } },
    });
    const r = await translate(mia, m.messageId);
    expect(r.body).toMatchObject({
      cached: false,
      text: '[en] El informe final está listo para revisar hoy.',
    });
  });

  it('skips the engine when the message is already in your language', async () => {
    const m = await send(ravi, 'The final report is ready for review today, thank you all.');
    calls = 0;
    const r = await translate(mia, m.messageId);
    expect(r.body).toMatchObject({ text: null, sourceLanguage: 'en' });
    expect(calls).toBe(0);
  });

  it('finds every language in a mixed message', async () => {
    const m = await send(
      ravi,
      'Please check the numbers before the meeting today.\nकल की मीटिंग में हम इसे फिर से देखेंगे।',
    );
    const r = await translate(mia, m.messageId, { targetLanguage: 'es' });
    expect(r.body.sourceLanguages).toEqual(['en', 'hi']);
    expect(r.body.text?.split('\n')).toHaveLength(2);
  });

  it('fails with a friendly retryable error, keeps the original, and works on retry', async () => {
    const m = await send(ravi, 'La entrega se retrasa un día por el feriado nacional.');
    mode = 'down';
    const bad = await translate(mia, m.messageId);
    mode = 'ok';
    expect(bad.status).toBe(503);
    expect(bad.body.error?.message).toMatch(/try again/i);
    expect(JSON.stringify(bad.body)).not.toMatch(/secret/);
    // Nothing was cached from the failure; the retry translates.
    const retry = await translate(mia, m.messageId);
    expect(retry.status).toBe(200);
    expect(retry.body).toMatchObject({ cached: false });
    expect(retry.body.text).toMatch(/^\[en\]/);
  });

  it('says clearly when the server has no such language', async () => {
    const m = await send(ravi, 'Hablamos mañana sobre el nuevo proyecto de investigación.');
    const r = await translate(mia, m.messageId, { targetLanguage: 'ta' });
    expect(r.status).toBe(400);
    expect(r.body.error?.message).toMatch(/Tamil/);
  });

  it('checks access, and refuses deleted, empty-text and bad requests', async () => {
    const m = await send(ravi, 'Este mensaje es privado para el equipo global.');
    expect((await translate(outsider, m.messageId)).status).toBe(404);
    expect((await translate(mia, m.messageId, { targetLanguage: 'not a tag' })).status).toBe(400);
    expect((await translate(mia, m.messageId, { extra: 1 })).status).toBe(400);
    await api(h, 'DELETE', `/v1/messages/${m.messageId}`, { token: ravi.accessToken });
    expect((await translate(mia, m.messageId)).status).toBe(404);
  });

  it('keeps nothing when the admin sets 0 days', async () => {
    await configure({ engine: 'libretranslate', baseUrl: base, cacheDays: 0 });
    const m = await send(ravi, 'No guardes esta traducción en ningún lugar, gracias.');
    await translate(mia, m.messageId);
    expect(
      await db.collection('message_translations').countDocuments({ messageId: m.messageId }),
    ).toBe(0);
    await configure({ engine: 'libretranslate', baseUrl: base });
  });

  it('refuses cloud metadata addresses for the server', async () => {
    await configure({ engine: 'libretranslate', baseUrl: 'http://169.254.169.254' });
    const st = await api<TranslationStatus>(h, 'GET', '/v1/translation/status', {
      token: mia.accessToken,
    });
    expect(st.body.available).toBe(false);
    await configure({ engine: 'libretranslate', baseUrl: base });
  });
});

describe('translation preferences', () => {
  const get = async (s: Session) =>
    (await api<TranslationPrefsState>(h, 'GET', '/v1/me/translation', { token: s.accessToken }))
      .body;
  const put = (s: Session, body: unknown) =>
    api<TranslationPrefsState>(h, 'PUT', '/v1/me/translation', { token: s.accessToken, body });

  it('starts on the defaults, saves per person and syncs to your devices', async () => {
    expect(await get(mia)).toEqual({ prefs: DEFAULTS });
    const sock = await connect(h, mia.accessToken);
    const live = nextEvent(sock, 'translation:changed', (e) => e.prefs.never.includes('hi'));
    const r = await put(mia, { language: 'pt-BR', show: 'auto', never: ['hi', 'hi-IN', 'ckb'] });
    expect(r.status).toBe(200);
    await live;
    // After signing out and in again (a fresh read) the choices are still there.
    expect(await get(mia)).toEqual({
      prefs: { language: 'pt-BR', suggest: true, show: 'auto', never: ['hi', 'ckb'] },
    });
    // Yours only: other people (even the owner) keep their own.
    expect(await get(owner)).toEqual({ prefs: DEFAULTS });
    sock.close();
  });

  it('uses your language when a request names none', async () => {
    const m = await send(ravi, 'Gracias por enviar el resumen de la llamada de ayer.');
    const r = await translate(mia, m.messageId, {});
    expect(r.body.targetLanguage).toBe('pt-BR');
  });

  it('restores the defaults and refuses bad values', async () => {
    await put(mia, DEFAULTS);
    expect(await get(mia)).toEqual({ prefs: DEFAULTS });
    for (const body of [{ show: 'always' }, { never: ['??'] }, { extra: true }, { suggest: 'no' }])
      expect((await put(mia, body)).status).toBe(400);
  });
});
