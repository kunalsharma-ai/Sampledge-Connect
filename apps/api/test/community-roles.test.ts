import { RequestMethod } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_RECOGNITION,
  uuidv7,
  type HubChannelPage,
  type HubHome,
  type HubPost,
  type Session,
} from '@sampledge/contracts';
import { HubController } from '../src/community-hub/hub.controller.js';
import {
  CompanySocialController,
  HubBrandController,
} from '../src/community-hub/company-social.controller.js';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Who may do what in Community Hub, asked of the API itself (docs/community-hub.md): every
 * route is in this table, once for each kind of account. A new route without a line fails.
 */
const ROLES = [
  'owner', // super workspace admin
  'manager', // admin with "Community Hub"
  'other_admin', // admin of other things only
  'channel_admin', // an employee who runs the channel
  'member', // an employee in the channel
  'colleague', // an employee who isn't
  'guest',
  'stranger', // owner of another company
  'console', // SampConnect's own team
  'nobody', // not signed in
] as const;
type Role = (typeof ROLES)[number];
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

let h: Harness;
const who = {} as Record<Role, Session | null>;
let openId: string;
let secretId: string;
let home: HubHome;

const call = <T>(r: Role, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, {
    ...(who[r] ? { token: who[r].accessToken } : {}),
    ...(body === undefined ? {} : { body }),
  });
/** Only the answer's number: some of these answer with a file. */
const status = async (r: Role, m: Method, path: string, body?: unknown) => {
  const x = await fetch(h.url + path, {
    method: m,
    headers: {
      ...(who[r] ? { authorization: `Bearer ${who[r].accessToken}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: x.status, body: x.status >= 400 ? await x.text() : (await x.arrayBuffer(), '') };
};
const made = async <T>(r: Role, path: string, body: unknown): Promise<T> => {
  const x = await call<T>(r, 'POST', path, body);
  expect(x.status, `${path} ${JSON.stringify(x.body)}`).toBeLessThan(300);
  return x.body;
};
const post = async (channelId: string, by: Role = 'channel_admin', more = {}) =>
  (
    await made<HubPost>(by, '/v1/hub/posts', {
      clientId: uuidv7(),
      channelId,
      kind: 'update',
      text: 'Hello',
      ...more,
    })
  ).postId;
const comment = async (channelId: string) =>
  (
    await made<{ commentId: string }>(
      'channel_admin',
      `/v1/hub/posts/${await post(channelId)}/comments`,
      { clientId: uuidv7(), text: 'Hi' },
    )
  ).commentId;
const campaign = async (channelId: string) =>
  (
    await made<{ campaignId: string }>('channel_admin', '/v1/hub/campaigns', {
      clientId: uuidv7(),
      kind: 'ideas',
      title: 'Ideas',
      hashtag: `tag${uuidv7().slice(-8)}`,
      channelIds: [channelId],
      tell: false,
    })
  ).campaignId;
const item = async (channelId: string) =>
  (
    await made<{ itemId: string }>('channel_admin', '/v1/hub/library', {
      clientId: uuidv7(),
      channelId,
      kind: 'link',
      title: 'Link',
      source: { type: 'link', url: 'https://example.com' },
    })
  ).itemId;
const idea = async (channelId: string) =>
  post(channelId, 'channel_admin', {
    kind: 'idea',
    title: 'An idea',
    campaignId: await campaign(channelId),
  });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  who.owner = t.session;
  who.manager = await inviteAndLogin(h, t.session, t.slug, 'Maya Manager', 'admin');
  who.other_admin = await inviteAndLogin(h, t.session, t.slug, 'Omar Other', 'admin');
  who.channel_admin = await inviteAndLogin(h, t.session, t.slug, 'Ravi Kumar');
  who.member = await inviteAndLogin(h, t.session, t.slug, 'Mia Chen');
  who.colleague = await inviteAndLogin(h, t.session, t.slug, 'Zoe Lang');
  who.guest = await inviteAndLogin(h, t.session, t.slug, 'Gus Guest', 'guest');
  const s = await registerTenant(h);
  who.stranger = s.session;
  const c = await registerTenant(h);
  who.console = await grantPlatformRole(h, c.session);
  who.nobody = null;
  const { TenantDb } = await import('../src/database/tenant-db.js');
  const db = h.app.get(TenantDb).for(t.session.tenant.tenantId);
  const { SessionService } = await import('../src/auth/session.service.js');
  const powers = async (r: Role, permissions: string[]) => {
    await db.memberships.updateOne(
      { userId: who[r]!.user.userId },
      { $set: { adminAccess: { level: 'custom', permissions, groupIds: null } as never } },
    );
    await h.app
      .get(SessionService)
      .invalidateMember(t.session.tenant.tenantId, who[r]!.user.userId);
  };
  for (const r of ['owner', 'stranger'] as const)
    await call(r, 'PUT', '/v1/admin/integrations/social.x', {
      enabled: true,
      values: { clientId: 'client-abc', clientSecret: 'secret-xyz' },
    });
  await powers('manager', ['community.manage']);
  await powers('other_admin', ['analytics.org']);
  const make = async (body: Record<string, unknown>) =>
    (
      await made<HubChannelPage>('channel_admin', '/v1/hub/channels', {
        clientId: uuidv7(),
        memberIds: [who.member!.user.userId],
        ...body,
      })
    ).channelId;
  openId = await make({ type: 'community', visibility: 'open', name: 'Open one' });
  secretId = await make({ type: 'private', visibility: 'invite', name: 'Secret one' });
  home = (await call<HubHome>('owner', 'GET', '/v1/hub')).body;
});
afterAll(() => h.close());

/** The request for one route, made fresh for each account. */
type Make = (channelId: string) => Promise<[string, unknown?]> | [string, unknown?];
/**
 * Method, route, then one letter per ROLES entry: `y` is let in, `-` is refused. First in an
 * open channel, then in a private one. The stranger's `y` is about their own company.
 */
type Line = [Method, string, string, string, Make];
const V = '/v1/hub';
const LINES: Line[] = [
  ['GET', '', 'yyyyyyyyy-', 'yyyyyyyyy-', () => [V]],
  ['GET', 'side', 'yyyyyyyyy-', 'yyyyyyyyy-', () => [`${V}/side`]],
  ['GET', 'search', 'yyyyyy----', '---yy-----', (c) => [`${V}/search?q=hello&channelId=${c}`]],
  ['GET', 'insights', 'yy-y------', '---y------', (c) => [`${V}/insights?channelId=${c}`]],
  [
    'GET',
    'insights/file',
    'yy-y------',
    '---y------',
    (c) => [`${V}/insights/file?channelId=${c}&format=pdf`],
  ],
  ['GET', 'board', 'yyyyyy----', '---yy-----', (c) => [`${V}/board?channelId=${c}`]],
  ['PUT', 'board/me', 'yyyyyy-yy-', 'yyyyyy-yy-', () => [`${V}/board/me`, { hidden: false }]],
  ['GET', 'highlights', 'yyyyyyyyy-', 'yyyyyyyyy-', () => [`${V}/highlights`]],
  [
    'POST',
    'badges',
    'yy-y------',
    'yy-y------',
    () => [`${V}/badges`, { badgeId: 'spirit', userId: who.colleague!.user.userId }],
  ],
  [
    'DELETE',
    'badges/:userId/:badgeId',
    'yy--------',
    'yy--------',
    async () => {
      await call('owner', 'POST', `${V}/badges`, {
        badgeId: 'beyond',
        userId: who.member!.user.userId,
      });
      return [`${V}/badges/${who.member!.user.userId}/beyond`];
    },
  ],
  ['GET', 'campaigns', 'yyyyyyyyy-', 'yyyyyyyyy-', () => [`${V}/campaigns`]],
  [
    'POST',
    'campaigns',
    'yy-y------',
    '---y------',
    (c) => [
      `${V}/campaigns`,
      {
        clientId: uuidv7(),
        kind: 'ideas',
        title: 'X',
        hashtag: `h${uuidv7().slice(-8)}`,
        channelIds: [c],
        tell: false,
      },
    ],
  ],
  [
    'GET',
    'campaigns/:id',
    'yyyyyy----',
    '---yy-----',
    async (c) => [`${V}/campaigns/${await campaign(c)}`],
  ],
  [
    'GET',
    'campaigns/:id/results',
    'yy-y------',
    '---y------',
    async (c) => [`${V}/campaigns/${await campaign(c)}/results`],
  ],
  [
    'PATCH',
    'campaigns/:id',
    'yy-y------',
    '---y------',
    async (c) => [`${V}/campaigns/${await campaign(c)}`, { title: 'Y' }],
  ],
  [
    'DELETE',
    'campaigns/:id',
    'yy-y------',
    '---y------',
    async (c) => [`${V}/campaigns/${await campaign(c)}`],
  ],
  [
    'PUT',
    'ideas/:id',
    'yy-y------',
    '---y------',
    async (c) => [`${V}/ideas/${await idea(c)}`, { state: 'planned' }],
  ],
  ['GET', 'library', 'yyyyyy----', '---yy-----', (c) => [`${V}/library?channelId=${c}`]],
  [
    'GET',
    'library/recordings',
    'yyyyyy----',
    '---yy-----',
    (c) => [`${V}/library/recordings?channelId=${c}`],
  ],
  [
    'POST',
    'library',
    'yy-yy-----',
    '---yy-----',
    (c) => [
      `${V}/library`,
      {
        clientId: uuidv7(),
        channelId: c,
        kind: 'link',
        title: 'L',
        source: { type: 'link', url: 'https://example.com' },
      },
    ],
  ],
  [
    'PATCH',
    'library/:id',
    'yy-y------',
    '---y------',
    async (c) => [`${V}/library/${await item(c)}`, { title: 'M' }],
  ],
  [
    'DELETE',
    'library/:id',
    'yy-y------',
    '---y------',
    async (c) => [`${V}/library/${await item(c)}`],
  ],
  [
    'PUT',
    'settings',
    'yy-----y--',
    'yy-----y--',
    () => [`${V}/settings`, { ...home.settings, recognition: DEFAULT_RECOGNITION }],
  ],
  [
    'POST',
    'channels',
    'yy-----y--',
    'yy-----y--',
    () => [
      `${V}/channels`,
      { clientId: uuidv7(), type: 'company', visibility: 'open', name: `N ${uuidv7().slice(-8)}` },
    ],
  ],
  ['GET', 'channels/:id', 'yyyyyy----', '---yy-----', (c) => [`${V}/channels/${c}`]],
  [
    'PATCH',
    'channels/:id',
    'yy-y------',
    '---y------',
    (c) => [`${V}/channels/${c}`, { about: 'New words' }],
  ],
  [
    'GET',
    'channels/:id/people',
    'yyyyyy----',
    '---yy-----',
    (c) => [`${V}/channels/${c}/people?list=members`],
  ],
  [
    'PUT',
    'channels/:id/follow',
    'yyyyyy----',
    '---yy-----',
    (c) => [`${V}/channels/${c}/follow`, { follow: true }],
  ],
  [
    'PUT',
    'channels/:id/member',
    'yyyyyy----',
    '---yy-----',
    async (c) => [`${V}/channels/${c}/member`, { member: true }],
  ],
  ['POST', 'channels/:id/opened', 'yyyyyy----', '---yy-----', (c) => [`${V}/channels/${c}/opened`]],
  [
    'POST',
    'channels/:id/recommend',
    'yyyyyy----',
    '---yy-----',
    (c) => [`${V}/channels/${c}/recommend`, { userIds: [who.colleague!.user.userId], note: '' }],
  ],
  [
    'POST',
    'uploads',
    'yyyyyyyyy-',
    'yyyyyyyyy-',
    () => [`${V}/uploads`, { fileName: 'a.txt', mimeType: 'text/plain', sizeBytes: 5 }],
  ],
  ['GET', 'urgent', 'yyyyyyyyy-', 'yyyyyyyyy-', () => [`${V}/urgent`]],
  ['GET', 'feed', 'yyyyyy----', '---yy-----', (c) => [`${V}/feed?view=latest&channelId=${c}`]],
  [
    'POST',
    'posts',
    'yyyyyy----',
    '---yy-----',
    (c) => [`${V}/posts`, { clientId: uuidv7(), channelId: c, kind: 'update', text: 'Mine' }],
  ],
  [
    'POST',
    'posts/seen',
    'yyyyyyyyy-',
    'yyyyyyyyy-',
    async (c) => [`${V}/posts/seen`, { postIds: [await post(c)] }],
  ],
  [
    'GET',
    'posts/:id/readers',
    'yy-y------',
    '---y------',
    async (c) => [
      `${V}/posts/${await post(c, 'channel_admin', { kind: 'notice', title: 'N', announcement: { category: 'general', mustAck: true, expiresAt: null, target: null } })}/readers?list=read`,
    ],
  ],
  [
    'POST',
    'posts/:id/remind',
    'yy-y------',
    '---y------',
    async (c) => [
      `${V}/posts/${await post(c, 'channel_admin', { kind: 'notice', title: 'N', announcement: { category: 'general', mustAck: true, expiresAt: null, target: null } })}/remind`,
    ],
  ],
  ['GET', 'posts/:id', 'yyyyyy----', '---yy-----', async (c) => [`${V}/posts/${await post(c)}`]],
  [
    'PATCH',
    'posts/:id',
    '---y------',
    '---y------',
    async (c) => [`${V}/posts/${await post(c)}`, { text: 'Changed' }],
  ],
  ['DELETE', 'posts/:id', 'yy-y------', '---y------', async (c) => [`${V}/posts/${await post(c)}`]],
  [
    'PUT',
    'posts/:id/me',
    'yyyyyy----',
    '---yy-----',
    async (c) => [`${V}/posts/${await post(c)}/me`, { reaction: 'like' }],
  ],
  [
    'GET',
    'posts/:id/comments',
    'yyyyyy----',
    '---yy-----',
    async (c) => [`${V}/posts/${await post(c)}/comments`],
  ],
  [
    'POST',
    'posts/:id/comments',
    'yyyyyy----',
    '---yy-----',
    async (c) => [`${V}/posts/${await post(c)}/comments`, { clientId: uuidv7(), text: 'Yes' }],
  ],
  [
    'PATCH',
    'comments/:id',
    '---y------',
    '---y------',
    async (c) => [`${V}/comments/${await comment(c)}`, { text: 'No' }],
  ],
  [
    'DELETE',
    'comments/:id',
    'yy-y------',
    '---y------',
    async (c) => [`${V}/comments/${await comment(c)}`],
  ],
  [
    'PUT',
    'comments/:id/me',
    'yyyyyy----',
    '---yy-----',
    async (c) => [`${V}/comments/${await comment(c)}/me`, { liked: true }],
  ],
  [
    'POST',
    'reports',
    'yyyyyy----',
    '---yy-----',
    async (c) => [`${V}/reports`, { postId: await post(c, 'member'), reason: 'spam' }],
  ],
  ['GET', 'reports', 'yy-y---y--', 'yy-y---y--', () => [`${V}/reports`]],
  [
    'POST',
    'reports/:id',
    'yy-y------',
    '---y------',
    async (c) => {
      const id = await post(c, 'member');
      await call('channel_admin', 'POST', `${V}/reports`, { postId: id, reason: 'spam' });
      return [`${V}/reports/${id}`, { decision: 'keep' }];
    },
  ],
  [
    'POST',
    'moderation/posts/:id',
    'yy-y------',
    '---y------',
    async (c) => [`${V}/moderation/posts/${await post(c, 'member')}`, { action: 'hide' }],
  ],
  [
    'POST',
    'moderation/comments/:id',
    'yy-y------',
    '---y------',
    async (c) => [`${V}/moderation/comments/${await comment(c)}`, { action: 'hide' }],
  ],
  ['GET', 'moderation/people', 'yy-y---y--', 'yy-y---y--', () => [`${V}/moderation/people`]],
  [
    'PUT',
    'moderation/people/:id',
    'yy-y------',
    '----------',
    (c) => [
      `${V}/moderation/people/${who.guest!.user.userId}`,
      { channelId: c, limit: 'posting', days: 1 },
    ],
  ],
  [
    'GET',
    'moderation/history',
    'yy-y------',
    '---y------',
    (c) => [`${V}/moderation/history?channelId=${c}`],
  ],
];

const S = `${V}/social`;
const NONE = uuidv7();
/** Company social accounts: letters once, because they belong to the company, not to a channel. */
const SOCIAL: [Method, string, string, Make][] = [
  ['GET', '', 'yy-----y--', () => [S]],
  ['PUT', 'settings', 'yy-----y--', () => [`${S}/settings`, { publisherIds: [] }]],
  ['GET', 'history', 'yy-----y--', () => [`${S}/history`]],
  [
    'GET',
    'calendar',
    'yy-----y--',
    () => [`${S}/calendar?from=2027-01-01T00:00:00.000Z&to=2027-02-01T00:00:00.000Z`],
  ],
  ['POST', 'connect', 'yy-----y--', () => [`${S}/connect`, { platform: 'x' }]],
  [
    'POST',
    'connect-direct',
    'yy-----y--',
    () => [`${S}/connect-direct`, { platform: 'webhook', values: {} }],
  ],
  ['PATCH', 'accounts/:id', 'yy-----y--', () => [`${S}/accounts/${NONE}`, { label: 'x' }]],
  ['DELETE', 'accounts/:id', 'yy-----y--', () => [`${S}/accounts/${NONE}`]],
  ['GET', 'accounts/:id/options', 'yy-----y--', () => [`${S}/accounts/${NONE}/options`]],
  ['POST', 'accounts/:id/sync', 'yy-----y--', () => [`${S}/accounts/${NONE}/sync`]],
  [
    'POST',
    'uploads',
    'yy-----y--',
    () => [`${S}/uploads`, { fileName: 'a.png', mimeType: 'image/png', sizeBytes: 5 }],
  ],
  ['POST', 'check', 'yy-----y--', () => [`${S}/check`, {}]],
  ['POST', 'posts', 'yy-----y--', () => [`${S}/posts`, {}]],
  ['GET', 'posts', 'yy-----y--', () => [`${S}/posts`]],
  ['GET', 'posts/:id', 'yy-----y--', () => [`${S}/posts/${NONE}`]],
  ['PUT', 'posts/:id', 'yy-----y--', () => [`${S}/posts/${NONE}`, {}]],
  ['DELETE', 'posts/:id', 'yy-----y--', () => [`${S}/posts/${NONE}`]],
  [
    'POST',
    'posts/:id/review',
    'yy-----y--',
    () => [`${S}/posts/${NONE}/review`, { approve: true }],
  ],
  ['GET', 'library', 'yy-----y--', () => [`${S}/library`]],
  ['POST', 'library', 'yy-----y--', () => [`${S}/library`, {}]],
  ['PATCH', 'library/:id', 'yy-----y--', () => [`${S}/library/${NONE}`, { name: 'x' }]],
  ['DELETE', 'library/:id', 'yy-----y--', () => [`${S}/library/${NONE}`]],
  [
    'POST',
    'posts/:id/schedule',
    'yy-----y--',
    () => [`${S}/posts/${NONE}/schedule`, { at: '2027-01-01T00:00:00.000Z' }],
  ],
  ['POST', 'posts/:id/cancel', 'yy-----y--', () => [`${S}/posts/${NONE}/cancel`]],
  ['POST', 'posts/:id/retry', 'yy-----y--', () => [`${S}/posts/${NONE}/retry`]],
  [
    'POST',
    'posts/:id/deliveries/:deliveryId/posted',
    'yy-----y--',
    () => [`${S}/posts/${NONE}/deliveries/${NONE}/posted`, {}],
  ],
  ['POST', 'posts/:id/metrics', 'yy-----y--', () => [`${S}/posts/${NONE}/metrics`]],
  ['GET', 'analytics', 'yy-----y--', () => [`${S}/analytics`]],
];

/** What each account got, in the same letters as the table. */
async function answers(m: Method, make: Make, channelId: string) {
  let got = '';
  for (const r of ROLES) {
    const [path, body] = await make(channelId);
    const x = await status(r, m, path, body);
    expect(x.status, `${r} ${m} ${path} ${x.body}`).toBeLessThan(500);
    if (r === 'nobody') expect(x.status, `${m} ${path}`).toBe(401);
    got += [401, 403].includes(x.status) || (x.status === 404 && !path.includes(NONE)) ? '-' : 'y';
  }
  return got;
}

const routesOf = (c: { prototype: object }) =>
  Object.getOwnPropertyNames(c.prototype).flatMap((name) => {
    if (name === 'constructor') return [];
    const fn = (c.prototype as Record<string, unknown>)[name] as object;
    const path = Reflect.getMetadata('path', fn) as string | undefined;
    if (path === undefined) return [];
    return [
      `${RequestMethod[Reflect.getMetadata('method', fn) as number]} ${path.replace(/^\/$/, '')}`,
    ];
  });

describe('every route of Community Hub, for every kind of account', () => {
  it('has a line here', () => {
    const lines = (l: readonly (readonly [Method, string, ...unknown[]])[]) =>
      l.map(([m, route]) => `${m} ${route}`).sort();
    expect(lines(LINES)).toEqual(routesOf(HubController).sort());
    expect(lines(SOCIAL)).toEqual(routesOf(CompanySocialController).sort());
    expect(routesOf(HubBrandController).sort()).toEqual(['GET ', 'PUT ']);
  });

  it.each(['open', 'private'] as const)(
    'answers as the table says in the %s channel',
    async (which) => {
      for (const [m, route, open, secret, make] of LINES) {
        const got = await answers(m, make, which === 'open' ? openId : secretId);
        expect(`${m} ${route} ${got}`).toBe(`${m} ${route} ${which === 'open' ? open : secret}`);
      }
    },
    120_000,
  );

  it('keeps the company’s social accounts and page to the people who run them', async () => {
    for (const [m, route, want, make] of SOCIAL)
      expect(`${m} ${route} ${await answers(m, make, '')}`).toBe(`${m} ${route} ${want}`);
    expect(await answers('GET', () => [`${V}/brand`], '')).toBe('yyyyyyyyy-');
    expect(await answers('PUT', () => [`${V}/brand`, {}], '')).toBe('yy-----y--');
  }, 60_000);
});
