#!/usr/bin/env node
/**
 * Load test for Find an Opponent (docs/multiplayer.md). For a test server only, never production:
 * it signs up --players demo accounts (`demo-load-…@example.invalid`), and the server must run with
 * RATE_LIMIT_DISABLED=true because they all come from one address.
 *
 *   node apps/api/scripts/match-load-test.mjs --url http://localhost:8080/api --players 200
 *
 * Everybody presses Find an opponent within --ramp seconds, accepts, plays Tic-tac-toe to its result
 * and leaves. Reported: the wait for an opponent, the time of the requests, and whether every match
 * had exactly two players and nobody was in two matches at once.
 */
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:8080/api' },
    players: { type: 'string', default: '200' },
    ramp: { type: 'string', default: '3' },
  },
});
const URL_ = o.url.replace(/\/$/, '');
const PLAYERS = Math.floor(Number(o.players) / 2) * 2;
const RAMP = Number(o.ramp) * 1000;
const GIVE_UP = 60_000;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const times = {};
let errors = 0;
async function call(kind, method, path, token, body) {
  const t0 = performance.now();
  const res = await fetch(URL_ + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  (times[kind] ??= []).push(performance.now() - t0);
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 160)}`);
  return JSON.parse(text);
}
const pct = (xs, p) =>
  [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const fmt = (xs) =>
  xs?.length
    ? `n=${xs.length} p50=${pct(xs, 0.5).toFixed(0)}ms p95=${pct(xs, 0.95).toFixed(0)}ms max=${Math.max(...xs).toFixed(0)}ms`
    : 'none';

console.log(`Signing up ${PLAYERS} demo players on ${URL_}`);
const run = randomUUID().slice(0, 6);
const players = [];
for (let i = 0; i < PLAYERS; i += 8)
  players.push(
    ...(await Promise.all(
      Array.from({ length: Math.min(8, PLAYERS - i) }, async (_, k) => {
        const s = await call('sign up', 'POST', '/v1/network/public/signup', null, {
          email: `demo-load-${run}-${i + k}@example.invalid`,
          password: `Demo-${randomUUID()}`,
          displayName: `Load Demo${i + k}`,
          device: { deviceId: randomUUID(), name: 'Load test', platform: 'web' },
        });
        return { token: s.accessToken, id: s.user.userId ?? s.user.id };
      }),
    )),
  );

const found = [];
const started = [];
const rooms = new Map();
let results = 0;

async function play(p, i) {
  await wait((RAMP * i) / PLAYERS);
  const t0 = performance.now();
  let s = await call('find', 'POST', '/v1/games/match/find', p.token, { game: 'tictactoe' });
  let offer = null;
  while (s.status !== 'matched') {
    if (performance.now() - t0 > GIVE_UP) throw new Error('no opponent in a minute');
    if (s.status === 'offered' && !s.offer.accepted) {
      if (offer !== s.offer.offerId) found.push(performance.now() - t0);
      offer = s.offer.offerId;
      s = await call('accept', 'POST', '/v1/games/match/offer', p.token, {
        offerId: offer,
        accept: true,
      });
      continue;
    }
    // The app hears of an offer over its socket; this asks every second, the app every three.
    await wait(1_000);
    s = await call('beat', 'POST', '/v1/games/match/beat', p.token);
  }
  started.push(performance.now() - t0);
  const { roomId } = s;
  rooms.set(roomId, [...(rooms.get(roomId) ?? []), i]);
  let room = await call('room', 'GET', `/v1/games/rooms/${roomId}`, p.token);
  await wait(Math.max(0, new Date(room.startedAt).getTime() - room.serverNow + 100));
  while (room.status === 'active') {
    if (performance.now() - t0 > GIVE_UP * 1.5) throw new Error('the match did not end');
    room = await call('room', 'GET', `/v1/games/rooms/${roomId}`, p.token);
    if (room.status === 'active' && room.board.turn === room.mySeat) {
      const free = room.board.cells.flatMap((c, k) => (c === null ? [k] : []));
      room = await call('move', 'POST', `/v1/games/rooms/${roomId}/actions`, p.token, {
        action: 'move',
        version: room.version,
        move: { cell: free[Math.floor(Math.random() * free.length)] },
      });
    } else if (room.status === 'active') await wait(500);
  }
  if (room.status === 'finished') results += 1;
}

console.log('Everybody looks for an opponent…');
const t0 = performance.now();
await Promise.all(
  players.map((p, i) =>
    play(p, i).catch((e) => {
      errors += 1;
      if (errors <= 5) console.log(`player ${i}: ${e.message}`);
    }),
  ),
);
const pairs = [...rooms.values()];
const wrong = pairs.filter((x) => x.length !== 2).length;
const seen = pairs.flat();
console.log(`
${PLAYERS} players, ${pairs.length} matches in ${((performance.now() - t0) / 1000).toFixed(1)} s
opponent found   ${fmt(found)}
match open       ${fmt(started)}
players with a result ${results} of ${PLAYERS}, errors ${errors}
matches without exactly two players ${wrong}, players in two matches ${seen.length - new Set(seen).size}
requests:`);
for (const [k, xs] of Object.entries(times)) console.log(`  ${k.padEnd(8)} ${fmt(xs)}`);
process.exit(errors || wrong ? 1 : 0);
