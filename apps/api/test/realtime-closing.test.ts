import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { RedisIoAdapter } from '../src/realtime/redis-io.adapter.js';

@Module({})
class Empty {}

const unhandled: unknown[] = [];
const note = (e: unknown) => void unhandled.push(e);
beforeAll(() => void process.on('unhandledRejection', note));
afterAll(() => void process.off('unhandledRejection', note));

// A missed call or a meeting answer is told in the background, so it can land while the server
// stops (a deployment). That must not surface as an unhandled error.
it('live updates sent while the server stops are dropped quietly', async () => {
  const app = await NestFactory.createApplicationContext(Empty, { logger: false });
  const adapter = new RedisIoAdapter(
    app,
    loadConfig({ ...process.env, NODE_ENV: 'test', MONGO_DB: 'sc_test_closing' }),
  );
  const server = adapter.createIOServer(0);
  server.to('someone').emit('notification:new', {});
  const closing = adapter.close(server);
  for (let i = 0; i < 20; i++) {
    server.to('someone').emit('notification:new', {});
    await new Promise((r) => setImmediate(r));
  }
  await closing;
  server.to('someone').emit('notification:new', {});
  await new Promise((r) => setTimeout(r, 100));
  expect(unhandled).toEqual([]);
  await app.close();
});
