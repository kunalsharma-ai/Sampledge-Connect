import { writeFileSync } from 'node:fs';
import { MongoClient } from 'mongodb';
import { it } from 'vitest';
import { uuidv7, type Session } from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness } from './harness.js';

// Local demo seed for screenshots (never committed).
const GAMES: [string, number][] = [
  ['brain-typing', 0],
  ['brain-quickcalc', 1],
  ['brain-flags', 2],
  ['brain-memory-grid', 3],
  ['brain-spot-difference', 4],
  ['brain-logic-grid', 5],
  ['brain-word-builder', 6],
];
const DIFFS = ['easy', 'medium', 'hard', 'impossible'] as const;

it('seeds', async () => {
  const h = await startHarness({}, { port: 4100, dbName: 'sc_bp_demo' });
  const t = await registerTenant(h, 'Northwind Research');
  const owner = t.session;
  const names = [
    ['Ravi Kumar', 'Research'], ['Meera Iyer', 'Research'], ['Arjun Mehta', 'Research'],
    ['Sara Khan', 'Research'], ['Dev Patel', 'Research'], ['Neha Gupta', 'Sales'],
    ['Tom Becker', 'Sales'], ['Lina Costa', 'Sales'], ['Omar Haddad', 'Sales'], ['Yuki Sato', 'Sales'],
  ];
  const people: { s: Session; dept: string; skill: number }[] = [{ s: owner, dept: 'Research', skill: 0.9 }];
  for (const [i, [n, d]] of names.entries())
    people.push({ s: await inviteAndLogin(h, owner, t.slug, n!), dept: d!, skill: 0.55 + ((i * 37) % 40) / 100 });
  const c = await MongoClient.connect(h.mongoUrl);
  const db = c.db('sc_bp_demo');
  const tenantId = owner.tenant.tenantId;
  const now = Date.now();
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (const p of people) {
    await db.collection('users').updateOne({ _id: p.s.user.userId as never }, { $set: { department: p.dept } });
    const rows: unknown[] = [];
    const n = p.s === owner ? 90 : 30 + Math.floor(rnd() * 40);
    for (let i = 0; i < n; i++) {
      const [game, k] = GAMES[(i * 3 + Math.floor(rnd() * 7)) % GAMES.length]!;
      const age = (i / n) * 55; // days
      const growth = 1 - age / 140;
      const d = DIFFS[Math.min(3, Math.floor(rnd() * (p.s === owner ? 4 : 3.2)))]!;
      const acc = Math.min(1, p.skill * growth + rnd() * 0.15 + (k === 2 ? 0.05 : 0));
      const total = 10 + Math.floor(rnd() * 14);
      const right = Math.round(total * acc);
      const secs = 60 + Math.floor(rnd() * 60);
      const wpm = game === 'brain-typing' ? Math.round(40 + p.skill * 45 * growth + rnd() * 10) : undefined;
      rows.push({
        _id: uuidv7(), tenantId, userId: p.s.user.userId, sourceId: uuidv7(), game, mode: 'solo', difficulty: d,
        score: right * 10, won: acc >= 0.7, draw: false, lost: acc < 0.7,
        points: { easy: 10, medium: 25, hard: 50, impossible: 90 }[d] + (p.s === owner ? 3 : 0),
        team: null, daily: null, with: [], summary: '', perfect: right === total, hidden: false,
        right, wrong: total - right, elapsedMs: secs * 1000, stats: wpm ? { wpm } : {},
        at: new Date(now - age * 86_400_000 - rnd() * 3_600_000),
      });
    }
    await db.collection('game_scores').insertMany(rows as never[]);
    const hist = [];
    if (p.s === owner)
      for (let d = 29; d >= 1; d--)
        hist.push({ _id: uuidv7(), tenantId, userId: p.s.user.userId, day: new Date(now - d * 86_400_000).toISOString().slice(0, 10), index: Math.round(66 + (29 - d) * 0.6 + Math.sin(d) * 2), iqStyle: null, level: 'advanced', at: new Date() });
    if (hist.length) await db.collection('brain_history').insertMany(hist as never[]);
  }
  await db.collection('member_groups').insertOne({ _id: uuidv7(), tenantId, name: 'Insights team', description: '', color: '#6366F1', memberIds: people.slice(0, 5).map((p) => p.s.user.userId), createdBy: owner.user.userId, createdAt: new Date(), updatedAt: new Date() } as never);
  for (const [i, p] of people.entries()) {
    await api(h, 'GET', '/v1/brain/performance/me', { token: p.s.accessToken });
    if (i % 4 !== 3) await api(h, 'PUT', '/v1/brain/performance/prefs', { token: p.s.accessToken, body: { leaderboard: 'org' } });
  }
  writeFileSync('/tmp/bp/login.json', JSON.stringify({ slug: t.slug, email: `priya@${t.slug}.test`, password: t.password }));
  await c.close();
  await h.close(false);
}, 120_000);
