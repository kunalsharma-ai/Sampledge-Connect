import type Express from 'express';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { gunzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { compressAnswers } from './compress-answers.js';

// The very Express that Nest runs on.
const nest = createRequire(createRequire(import.meta.url).resolve('@nestjs/platform-express'));
const express = nest('express') as typeof Express;

const long = { words: 'नमस्ते hello '.repeat(400) };
const app = express();
app.use(compressAnswers);
app.get('/long', (_q, r) => void r.json(long));
app.get('/short', (_q, r) => void r.json({ ok: true }));
app.get('/error', (_q, r) => void r.status(422).json(long));
app.get('/file', (_q, r) => void r.type('text/plain').send(Buffer.alloc(5000, 'a')));
app.get('/stream', (_q, r) => {
  r.type('text/event-stream');
  r.write('data: 1\n\n');
  r.end('data: 2\n\n');
});
const server = app.listen(0);
afterAll(() => void server.close());

const ask = (path: string, headers: http.OutgoingHttpHeaders = { 'accept-encoding': 'gzip' }) =>
  new Promise<{ status?: number; headers: http.IncomingHttpHeaders; body: Buffer }>((ok, no) => {
    const { port } = server.address() as AddressInfo;
    http
      .get({ port, path, headers }, (r) => {
        const parts: Buffer[] = [];
        r.on('data', (d: Buffer) => parts.push(d));
        r.on('end', () =>
          ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(parts) }),
        );
      })
      .on('error', no);
  });

describe('compressed answers', () => {
  it('sends a long answer small, with the same content', async () => {
    const r = await ask('/long');
    expect(r.headers['content-encoding']).toBe('gzip');
    expect(r.headers.vary).toContain('Accept-Encoding');
    expect(r.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(Number(r.headers['content-length'])).toBe(r.body.length);
    expect(r.body.length).toBeLessThan(500);
    expect(JSON.parse(gunzipSync(r.body).toString())).toEqual(long);
  });

  it('keeps the status of an error', async () => {
    const r = await ask('/error');
    expect(r.status).toBe(422);
    expect(JSON.parse(gunzipSync(r.body).toString())).toEqual(long);
  });

  it('still answers "not changed"', async () => {
    const { etag } = (await ask('/long')).headers;
    const r = await ask('/long', { 'accept-encoding': 'gzip', 'if-none-match': etag });
    expect(r.status).toBe(304);
    expect(r.body.length).toBe(0);
  });

  it('leaves alone who did not ask, short answers, files and streams', async () => {
    const plain = await ask('/long', {});
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(JSON.parse(plain.body.toString())).toEqual(long);
    for (const p of ['/short', '/file', '/stream'])
      expect((await ask(p)).headers['content-encoding'], p).toBeUndefined();
  });
});
