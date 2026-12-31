import type Express from 'express';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { indexRoutes, type RouterLike } from './route-index.js';

// The very Express that Nest runs on.
const nest = createRequire(createRequire(import.meta.url).resolve('@nestjs/platform-express'));
const express = nest('express') as typeof Express;

/** The same small API twice: as Express does it, and with the index. */
function api(index: boolean) {
  const app = express();
  app.use((_q, r, next) => {
    r.setHeader('x-first', 'yes');
    next();
  });
  const say = (s: string) => (q: Express.Request, r: Express.Response) =>
    void r.json({ s, p: q.params });
  app.get('/api/v1/users/me', say('me'));
  app.get('/api/v1/users/:id', say('user'));
  app.post('/api/v1/users', say('new'));
  app.get('/api/v1/users/me', say('never'));
  app.get('/api/v1/notes/:id/pages/:n', say('page'));
  app.get('/api/v1/:any/open', say('any'));
  app.get('/api/v1/broken', () => {
    throw new Error('x');
  });
  app.get('/api/health', say('health'));
  app.use((_q: Express.Request, r: Express.Response) => void r.status(404).json({ s: 'none' }));
  app.use(
    (_e: Error, _q: Express.Request, r: Express.Response, _n: Express.NextFunction) =>
      void r.status(500).json({ s: 'error' }),
  );
  if (index) indexRoutes(app.router as unknown as RouterLike, '/api/v1/');
  return app.listen(0);
}

describe('route index', () => {
  const plain = api(false);
  const quick = api(true);
  const ask = async (s: typeof plain, method: string, path: string) => {
    const r = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}${path}`, {
      method,
    });
    return [r.status, r.headers.get('x-first'), r.headers.get('allow'), await r.text()];
  };
  beforeAll(async () => {
    await Promise.all(
      [plain, quick].map((s) => s.listening || new Promise((r) => s.once('listening', r))),
    );
  });
  afterAll(() => void [plain, quick].map((s) => s.close()));

  it.each([
    ['GET', '/api/v1/users/me'],
    ['GET', '/api/v1/USERS/7?x=/notes'],
    ['GET', '/API/V1/users/7/'],
    ['POST', '/api/v1/users'],
    ['POST', '/api/v1/users?a=1'],
    ['PUT', '/api/v1/users'],
    ['HEAD', '/api/v1/users/me'],
    ['OPTIONS', '/api/v1/users/me'],
    ['GET', '/api/v1/notes/3/pages/4'],
    ['GET', '/api/v1/users/open'],
    ['GET', '/api/v1/other/open'],
    ['GET', '/api/v1/other'],
    ['GET', '/api/v1/'],
    ['GET', '/api/v1'],
    ['GET', '/api//v1/users/me'],
    ['GET', '/api/v1/%75sers/me'],
    ['GET', '/api/v1/broken'],
    ['GET', '/api/health'],
    ['GET', '/'],
  ])('%s %s answers as before', async (method, path) => {
    expect(await ask(quick, method, path)).toEqual(await ask(plain, method, path));
  });
});
