import { afterEach, beforeEach, expect, it } from 'vitest';
import type { INestApplicationContext } from '@nestjs/common';
import { Server } from 'socket.io';
import { RedisIoAdapter } from '../src/realtime/redis-io.adapter.js';
import { loadConfig } from '../src/config/config.js';

const unhandled: unknown[] = [];
const note = (e: unknown) => unhandled.push(e);
beforeEach(() => void process.on('unhandledRejection', note));
afterEach(() => void process.off('unhandledRejection', note));

it('a live event sent while the API shuts down is not an unhandled error', async () => {
  const adapter = new RedisIoAdapter(
    {} as INestApplicationContext,
    loadConfig({ ...process.env, NODE_ENV: 'test' }),
  );
  const io: Server = adapter.createIOServer(0);
  io.emit('before', {});
  const closed = adapter.close(io);
  io.emit('during', {});
  await closed;
  io.emit('after', {});
  await new Promise((r) => setTimeout(r, 200));
  expect(unhandled).toEqual([]);
});
