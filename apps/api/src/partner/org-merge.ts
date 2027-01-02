import { MongoServerError, type Db, type Document } from 'mongodb';
import { CREATIVE_MEDIA_PATTERN } from '@sampledge/contracts';
import type { SafetyPrivacyDoc } from '../network/contact-rules.js';
import { accountId, type SafetyAccountDoc } from '../safety/store.js';

/**
 * Moves one organization's people, chats, files, calls, calendar and work into another of the same company
 * (docs/company-chat.md → Here twice). Rows keep their ids and only change organization, so nothing is copied and
 * nothing is sent twice. Every step looks only at what is still in the old organization, so a move that stopped half
 * way is finished by running it again. What is about the old organization itself (its bill, settings, audit log and
 * compliance archive) stays there.
 */

/** Moved in this order: people first, so a chat never arrives before the account that wrote in it. */
const MOVED = [
  'users',
  'memberships',
  'user_settings',
  'user_avatars',
  'conversations',
  'conversation_members',
  'messages',
  'message_receipts',
  'receipt_marks',
  'message_edits',
  'message_hides',
  'message_trash',
  'deleted_conversations',
  'removed_groups',
  'scheduled_messages',
  'reminders',
  'bookmarks',
  'loop_revisions',
  'attachments',
  'vault_folders',
  'vault_marks',
  'calls',
  'call_events',
  'call_records',
  'call_transcripts',
  'call_notes',
  'call_captions',
  'meeting_minutes',
  'ai_transcripts',
  'meetings',
  'meeting_series',
  'calendar_blocks',
  'calendar_keys',
  'calendar_webhooks',
  'booking_pages',
  'booking_profiles',
  'member_groups',
  'projects',
  'work_boards',
  'tasks',
  'approvals',
  'approval_templates',
  'work_comments',
  'work_activity',
  'linked_records',
  'partner_conversations',
  'module_bots',
  'module_keys',
  'webhook_subscriptions',
  'integration_access',
  // Community Hub (docs/community-hub.md). Its settings stay: an organization has one set.
  'hub_channels',
  'hub_follows',
  'hub_posts',
  'hub_comments',
  'hub_reactions',
  'hub_saves',
  'hub_votes',
  'hub_views',
  'hub_acks',
  'hub_reports',
  'hub_limits',
  'hub_mod_log',
  'hub_follower_sets',
  'hub_follow_log',
  'hub_brand',
  'hub_campaigns',
  'hub_library',
  'hub_badges',
  'hub_people',
  'social_accounts',
  'social_posts',
  'social_deliveries',
  'social_stats',
  'social_library',
  'creative_items',
  'creative_links',
  'kh_items',
  'kh_versions',
  'kh_comments',
  'kh_marks',
  'kh_templates',
  'kh_template_prefs',
  'calendy_events',
  'calendy_prefs',
  // Last: from here on the app's people are found in the other organization.
  'identity_links',
] as const;

type Row = Document & { _id: string; tenantId: string };
const ID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|[0-9a-f]{24}/g;
/** A studio picture's address is signed as it is: with another id in it the picture is gone. */
const SIGNED = new RegExp(`(${CREATIVE_MEDIA_PATTERN})|${ID.source}`, 'g');
/** Where the bytes are; the file itself does not move. */
const KEEP = new Set(['_id', 'storageKey']);

/** The same document with every id in `map` replaced, also inside keys, addresses and joined ids. */
export function replaceIds<T>(value: T, map: ReadonlyMap<string, string>): T {
  if (typeof value === 'string')
    return value.replace(SIGNED, (id, signed?: string) => signed ?? map.get(id) ?? id) as T;
  if (Array.isArray(value)) {
    const out = value.map((v) => replaceIds(v, map) as unknown);
    // Two accounts of one person in a list become one.
    return (
      out.every((v) => typeof v === 'string') && value.some((v, i) => v !== out[i])
        ? [...new Set(out)]
        : out
    ) as T;
  }
  if (!value || typeof value !== 'object') return value;
  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [
      replaceIds(k, map),
      KEEP.has(k) && typeof v === 'string' ? v : (replaceIds(v, map) as unknown),
    ]),
  ) as T;
}

/**
 * Platform safety follows the person (docs/safety.md): joining two organizations must not let a
 * suspended or banned account back in. When both of a person's accounts have a record, a lock on
 * either one counts. The safety audit log stays as it was written.
 */
async function moveSafety(raw: Db, from: string, into: string, map: ReadonlyMap<string, string>) {
  const accounts = raw.collection<SafetyAccountDoc>('safety_accounts');
  for (const old of await accounts.find({ tenantId: from }).toArray()) {
    const next = replaceIds(old, map);
    next._id = accountId(into, next.userId);
    const theirs = await accounts.findOne({ _id: next._id });
    if (!theirs) await accounts.insertOne(next);
    else
      await accounts.updateOne(
        { _id: next._id },
        {
          $set: {
            banned: theirs.banned ?? next.banned,
            lock: theirs.lock ?? next.lock ?? null,
            underReview: theirs.underReview || next.underReview,
            appealPending: theirs.appealPending || next.appealPending,
            points: Math.max(theirs.points, next.points),
            violations: Math.max(theirs.violations, next.violations),
          },
          $max: {
            'restrictions.publishUntil': next.restrictions.publishUntil,
            'restrictions.messageUntil': next.restrictions.messageUntil,
            'restrictions.suspendedUntil': next.restrictions.suspendedUntil,
          },
          $addToSet: { suspendedAt: { $each: next.suspendedAt ?? [] } },
        },
      );
    await accounts.deleteOne({ _id: old._id });
  }
  for (const name of [
    'safety_violations',
    'safety_appeals',
    'safety_appeal_files',
    'safety_tokens',
  ]) {
    const col = raw.collection<Row>(name);
    for (const userId of (await col.distinct('userId', { tenantId: from })) as string[])
      await col.updateMany(
        { tenantId: from, userId },
        { $set: { tenantId: into, userId: map.get(userId) ?? userId } },
      );
  }
  // My Safety & Privacy: the account that is kept keeps its own choices.
  const privacy = raw.collection<SafetyPrivacyDoc>('safety_privacy');
  for (const old of await privacy.find({ tenantId: from }).toArray()) {
    const userId = map.get(old.userId) ?? old.userId;
    const _id = accountId(into, userId);
    const { _id: _old, ...rest } = old;
    await privacy.updateOne(
      { _id },
      { $setOnInsert: { ...rest, tenantId: into, userId } },
      { upsert: true },
    );
    await privacy.deleteOne({ _id: old._id });
  }
  const incidents = raw.collection<Row>('safety_incidents');
  for (const old of await incidents.find({ tenantId: from }).toArray())
    await incidents.replaceOne({ _id: old._id }, replaceIds({ ...old, tenantId: into }, map));
  const blocks = raw.collection<Row & { userId: string; blockedUserId: string }>('network_blocks');
  for (const old of await blocks.find({ tenantId: from }).toArray()) {
    const next = replaceIds({ ...old, tenantId: into }, map);
    const pair = { tenantId: into, userId: next.userId, blockedUserId: next.blockedUserId };
    if (next.userId !== next.blockedUserId && !(await blocks.findOne(pair)))
      await blocks.replaceOne({ _id: old._id }, next);
    else await blocks.deleteOne({ _id: old._id });
  }
  const cases = raw.collection<Row>('safety_cases');
  for (const userId of (await cases.distinct('subject.userId', {
    'subject.tenantId': from,
  })) as string[])
    await cases.updateMany(
      { 'subject.tenantId': from, 'subject.userId': userId },
      { $set: { subject: { tenantId: into, userId: map.get(userId) ?? userId } } },
    );
}

export interface MovePlan {
  from: { id: string; name: string };
  into: { id: string };
  /** The app whose organization is being moved: chats without an app that clash become that app's. */
  app: string;
}
export interface MoveResult {
  /** Accounts that had a twin and are now one. */
  joined: number;
  moved: Record<string, number>;
  /** Rows that already had an equal in the other organization; they stay in the old one. */
  left: Record<string, number>;
}

/** Old account id → the account the person keeps, by email. Kept in the plan so that a second run knows it too. */
export async function twinAccounts(raw: Db, from: string, into: string) {
  const users = raw.collection<{ _id: string; tenantId: string; email: string }>('users');
  const old = await users.find({ tenantId: from }, { projection: { email: 1 } }).toArray();
  const theirs = await users
    .find({ tenantId: into, email: { $in: old.map((u) => u.email) } }, { projection: { email: 1 } })
    .toArray();
  const byEmail = new Map(theirs.map((u) => [u.email, u._id]));
  return new Map(
    old.flatMap((u): [string, string][] => {
      const keep = byEmail.get(u.email);
      return keep ? [[u._id, keep]] : [];
    }),
  );
}

export async function moveOrganization(
  raw: Db,
  plan: MovePlan,
  twins: ReadonlyMap<string, string>,
): Promise<MoveResult> {
  const { from, into, app } = plan;
  const spaces = raw.collection<{ _id: string; tenantId: string; isDefault?: boolean }>(
    'workspaces',
  );
  const home = await spaces.findOne({ tenantId: into.id, isDefault: true });
  if (!home) throw new Error('Workspace missing');
  const map = new Map([...twins, [from.id, into.id]]);
  for (const w of await spaces.find({ tenantId: from.id }).toArray()) map.set(w._id, home._id);

  // Before the people: nobody may have a moment without the lock on their account.
  await moveSafety(raw, from.id, into.id, map);

  const result: MoveResult = { joined: twins.size, moved: {}, left: {} };
  const count = (to: Record<string, number>, name: string) => (to[name] = (to[name] ?? 0) + 1);
  const chats = raw.collection<Row>('conversations');
  const posts = raw.collection<Row>('hub_posts');
  const taken = async (filter: Document) =>
    !!(await chats.findOne({ tenantId: into.id, ...filter }));

  /**
   * One direct chat per pair and app, one Personal Space each, channel names once. Null = nothing was ever written in
   * it and the other organization has the same chat: it stays behind.
   */
  const settleChat = async (old: Row, c: Row): Promise<Row | null> => {
    if (typeof c.dmKey === 'string' && c.kind === 'dm') {
      const [a = '', b = '', own] = c.dmKey.split(':');
      const pair = [a, b].sort().join(':');
      const key = own ? `${pair}:${own}` : pair;
      if (!(await taken({ dmKey: key }))) return { ...c, dmKey: key };
      const appsOwn = { tenantId: from.id, dmKey: `${old.dmKey as string}:${app}` };
      if (!own && !(await taken({ dmKey: `${pair}:${app}` })) && !(await chats.findOne(appsOwn)))
        return { ...c, app, dmKey: `${pair}:${app}` };
    } else if (typeof c.dmKey === 'string') {
      if (!(await taken({ dmKey: c.dmKey }))) return c;
    } else if (c.kind === 'channel_public' || c.kind === 'channel_private') {
      const clash = await taken({
        kind: { $in: ['channel_public', 'channel_private'] },
        name: c.name,
      });
      if (!clash) return c;
      if (c.lastMessageAt || (await posts.findOne({ tenantId: from.id, channelId: old._id })))
        return { ...c, name: `${c.name} (${from.name})`.slice(0, 80) };
    } else return c;
    if (!c.lastMessageAt) return null;
    // The other organization has this very chat: the old one stays readable as a group.
    const { dmKey: _key, app: _app, ...rest } = c;
    return {
      ...rest,
      kind: 'group',
      name: `${c.kind === 'personal' ? 'Personal Space' : 'Earlier chat'} (${from.name})`.slice(
        0,
        80,
      ),
    } as Row;
  };

  let staying = new Set<string>();
  for (const name of MOVED) {
    if (name === 'conversation_members')
      staying = new Set(
        (await chats.find({ tenantId: from.id }, { projection: { _id: 1 } }).toArray()).map(
          (c) => c._id,
        ),
      );
    const col = raw.collection<Row>(name);
    // Read in pages of ids: the filter changes under a cursor as rows leave.
    let after = '';
    for (;;) {
      const rows = await col
        .find({ tenantId: from.id, _id: { $gt: after } })
        .sort({ _id: 1 })
        .limit(500)
        .toArray();
      if (!rows.length) break;
      after = rows.at(-1)!._id;
      const ready: Row[] = [];
      for (const row of rows) {
        // The person keeps the account they had: its twin and that one's settings stay behind.
        const person = name === 'users' ? row._id : (row.userId as string);
        if (
          (name === 'users' || name === 'memberships' || name === 'user_settings') &&
          twins.has(person)
        ) {
          count(result.left, name);
          continue;
        }
        // A channel's page has the id of its chat.
        const chat = name === 'hub_channels' ? row._id : (row.conversationId ?? row.channelId);
        if (staying.has(chat as string)) {
          count(result.left, name);
          continue;
        }
        // Going out right now: moved, its result would be lost and it would be posted twice.
        if (name === 'social_deliveries' && row.status === 'publishing') {
          count(result.left, name);
          continue;
        }
        let next: Row = { ...replaceIds(row, map), _id: row._id };
        if (name === 'conversations') {
          const settled = await settleChat(row, next);
          if (!settled) {
            count(result.left, name);
            continue;
          }
          next = settled;
        }
        // An organization has one owner.
        if (name === 'memberships' && next.role === 'owner') next = { ...next, role: 'admin' };
        ready.push(next);
      }
      if (!ready.length) continue;
      let failed = new Set<number>();
      try {
        await col.bulkWrite(
          ready.map((r) => ({
            replaceOne: { filter: { _id: r._id, tenantId: from.id }, replacement: r },
          })),
          { ordered: false },
        );
      } catch (e) {
        const errors = (e as { writeErrors?: { index: number; code: number }[] }).writeErrors;
        const list = Array.isArray(errors) ? errors : errors ? [errors] : [];
        if (!(e instanceof MongoServerError) || !list.length || list.some((x) => x.code !== 11000))
          throw e;
        failed = new Set(list.map((x) => x.index));
      }
      ready.forEach((_, i) => count(failed.has(i) ? result.left : result.moved, name));
    }
  }

  // "Sign in with SampConnect" of the app (docs/applications.md) goes on with the client id and secret the app has.
  const apps = raw.collection<Row>('applications');
  for (const old of await apps
    .find({ tenantId: from.id, 'oidc.clientId': { $type: 'string' } })
    .toArray()) {
    const identifier = old.identifier as string;
    const same = await apps.findOne({ tenantId: into.id, identifier });
    // The entry every organization starts with, never set up: the one that works takes its place.
    if (same && !same.oidc) await apps.deleteOne({ _id: same._id });
    await apps.updateOne(
      { _id: old._id },
      {
        $set: {
          ...(replaceIds(
            { access: old.access as Document, createdBy: old.createdBy },
            map,
          ) as object),
          tenantId: into.id,
          categoryId: same?.categoryId ?? null,
          identifier: same?.oidc ? `${identifier}-${old._id.slice(-6)}` : identifier,
          ...(same?.oidc ? { seedKey: null } : {}),
        },
      },
    );
    count(result.moved, 'applications');
  }

  // "Sign in with Google" and the like open the account the person keeps.
  const logins = raw.collection<Row>('social_identities');
  for (const l of await logins.find({ tenantId: from.id }).toArray())
    await logins
      .updateOne(
        { _id: l._id },
        { $set: { tenantId: into.id, userId: map.get(l.userId as string) ?? l.userId } },
      )
      .catch((e: { code?: number }) => {
        // The person already signs in to the organization that stays with the same login.
        if (e.code !== 11000) throw e;
        return logins.deleteOne({ _id: l._id });
      });

  // The personal side of people who keep their account from the old organization follows them.
  const profiles = raw.collection<Row>('network_profiles');
  for (const p of await profiles.find({ homeTenantId: from.id }).toArray()) {
    const homeUserId = map.get(p.homeUserId as string) ?? (p.homeUserId as string);
    if (await profiles.findOne({ homeTenantId: into.id, homeUserId })) {
      count(result.left, 'network_profiles');
      continue;
    }
    await profiles.updateOne({ _id: p._id }, { $set: { homeTenantId: into.id, homeUserId } });
    count(result.moved, 'network_profiles');
  }
  return result;
}
