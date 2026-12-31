import type { Document } from 'mongodb';

/**
 * What one account leaves behind, and how two copies of the same thing become one
 * (docs/network.md → One e-mail, one account → Joining two). Everything here is pure, so it is tested
 * on its own; account-merge.service.ts reads and writes.
 */

/** Stays with the old account or is no person's: never looked at. */
export const MERGE_SKIPS: ReadonlySet<string> = new Set([
  // The account itself, handled by name in the service.
  'users',
  'memberships',
  'network_profiles',
  'devices',
  'user_avatars',
  'sync_checkpoints',
  'social_identities',
  'network_email_keys',
  'network_email_twins',
  'network_email_salt',
  'account_merges',
  'account_merge_log',
  'account_invitations',
  'oidc_refresh_tokens',
  // Records of what happened, written once; they keep naming the account of that day.
  'audit_logs',
  'platform_audit',
  'safety_audit',
  'email_deliveries',
  'social_auth_events',
  'streak_board_snapshots',
  'feature_changes',
  'learn_library_log',
  'plan_expiry_events',
  'compliance_archive',
  'compliance_archive_state',
  'compliance_backup_runs',
  'compliance_grants',
  'compliance_policies',
  'compliance_restores',
  'evidence_exports',
  'legal_holds',
  'legal_requests',
  // The state of a safety case belongs to the account it was opened on; such accounts are not joined.
  'safety_accounts',
  'safety_media',
  'safety_releases',
  'safety_terms',
  'safety_tokens',
  // The installation, companies and partners.
  '_migrations',
  'tenants',
  'workspaces',
  'tenant_settings',
  'platform_admins',
  'platform_announcements',
  'platform_config_drafts',
  'platform_config_versions',
  'platform_health_alerts',
  'platform_health_days',
  'platform_health_hours',
  'platform_health_recent',
  'platform_legal_grants',
  'platform_settings',
  'billing_addons',
  'billing_invoices',
  'billing_plans',
  'billing_subscriptions',
  'client_apps',
  'hierarchy_backup',
  'identity_links',
  'integration_access',
  'integration_events',
  'integration_settings',
  'module_actions',
  'module_bots',
  'module_keys',
  'partner_conversations',
  'partner_org_requests',
  'partner_orgs',
  'partner_safety_outbox',
  'partners',
  'section_layout',
  'security_days',
  'usage_counters',
  'webhook_deliveries',
  'webhook_subscriptions',
  'app_layouts',
  'app_categories',
  'app_hub_state',
  'applications',
  'job_settings',
  'cp_settings',
  'rb_settings',
  'rb_games',
  'rb_rewards',
  'rb_campaigns',
  'rb_categories',
  'rb_brands',
  'rb_pictures',
  'cp_communities',
  'hub_settings',
  'hub_brand',
  'inbox_settings',
  'marketing_settings',
  'storage_policies',
  'business_profiles',
  'avatar_sticker_stats',
  'brain_packs',
  'game_config_versions',
  'rank_groups',
  'social_stats',
  // The panels' own side: support chats and complaints hang on the panel account.
  'panel_accounts',
  'panel_panels',
  'panel_settings',
  'panel_knocks',
  'panel_support_broadcasts',
  'panel_support_chats',
  'panel_support_files',
  'panel_support_messages',
  'panel_grievances',
  // Written by the team, read by everybody.
  'learn_articles',
  'learn_book_parts',
  'learn_book_pics',
  'learn_books',
  'learn_own_news',
  'learn_own_news_pics',
  'learn_seen',
  'learn_settings',
  'lu_entries',
  'lu_languages',
  'lu_settings',
  'lu_audio',
  'lu_log',
  'voice_settings',
  // Made again from the messages when needed.
  'ai_embeddings',
  'ai_index_state',
  'ai_summaries',
  'message_translations',
  'loop_revisions',
]);

/** Every way a row names a person. New collections that use one of these names come along by themselves. */
export const MERGE_PATHS: readonly string[] = [
  '_id',
  'userId',
  'userIds',
  'ownerId',
  'ownerKey',
  'owner',
  'owner.userId',
  'person',
  'personId',
  'authorId',
  'postAuthorId',
  'creatorId',
  'createdBy',
  'jobCreatorId',
  'applicantId',
  'hostId',
  'hostIds',
  'memberIds',
  'members',
  'members.userId',
  'invited',
  'invited.userId',
  'invitedUserIds',
  'invitedBy',
  'users',
  'people',
  'people.key',
  'people.userId',
  'playerIds',
  'players.userId',
  'podium.userId',
  'results.userId',
  'captainId',
  'fromMembers',
  'toMembers',
  'winner',
  'winners',
  'actorId',
  'senderId',
  'uploaderId',
  'startedBy',
  'participants.userId',
  'organizerId',
  'attendees.userId',
  'requesterId',
  'reporterId',
  'reporters.userId',
  'subjectUserId',
  'subject.userId',
  'targetId',
  'toUserId',
  'to.userId',
  'fromUserId',
  'fromKey',
  'otherUserId',
  'blockedUserId',
  'dismissedUserId',
  'followerId',
  'inviterId',
  'acceptedBy',
  'joins.userId',
  'joinedUserId',
  'viewerId',
  'viewerIds',
  'endorserId',
  'recipientId',
  'birthdayUserId',
  'exceptUserIds',
  'hiddenFrom',
  'mentionIds',
  'guests.userId',
  'reactions.userIds',
  'mutedPlayers',
  'moderators.userId',
  'focusUserId',
  'replyTo.userId',
  'shares.userId',
  'votes.userId',
  'followers',
  'approverIds',
  'watcherIds',
  'assigneeIds',
  'reviewerIds',
  'recordedBy',
  'by',
  'uploadedBy',
];

/** Rows about two people: with both accounts in it, nothing is left to say. */
export const MERGE_PAIRS: Readonly<Record<string, readonly [string, string]>> = {
  network_connections: ['userId', 'otherUserId'],
  network_requests: ['fromUserId', 'toUserId'],
  network_follows: ['followerId', 'targetId'],
  network_follow_requests: ['followerId', 'targetId'],
  network_blocks: ['userId', 'blockedUserId'],
  network_suggestion_dismissals: ['userId', 'dismissedUserId'],
  network_status_views: ['authorId', 'viewerId'],
  profile_endorsements: ['ownerId', 'endorserId'],
  rank_follows: ['userId', 'targetId'],
  rank_cheers: ['userId', 'targetId'],
};

/** Two people by position (a game, a duel): with both accounts in it, the row stays as it was. */
const TUPLES = new Set(['users', 'people', 'members', 'playerIds']);
const TUPLE_ROWS = new Set([
  'game_offers',
  'game_challenges',
  'game_meets',
  'game_matches',
  'achievement_duels',
  'friend_streaks',
  'game_battles',
]);
export const isGameOfBoth = (name: string, d: Document, from: string, keep: string) =>
  TUPLE_ROWS.has(name) &&
  Object.entries(d).some(([k, v]) => {
    if (!TUPLES.has(k) || !Array.isArray(v)) return false;
    return v.includes(from) && v.includes(keep);
  });

/** Never rewritten: where a file lies, and what somebody wrote. */
const LITERAL = new Set([
  'storageKey',
  'path',
  'url',
  'text',
  'content',
  'body',
  'hash',
  'tokenHash',
]);
/** Two ids in alphabetical order. */
const SORTED = new Set(['pairKey', 'dmKey', 'deletedDmKey', 'pair']);

const isPlain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

function word(s: string, from: string, keep: string, sorted: boolean): string {
  if (s === from) return keep;
  if (!s.includes(':')) return s;
  const parts = s.split(':');
  if (!parts.includes(from)) return s;
  const next = parts.map((p) => (p === from ? keep : p));
  // "<id>:<id>" and "<id>:<id>:<app>"
  if (sorted && next.length >= 2) next.splice(0, 2, ...next.slice(0, 2).sort());
  return next.join(':');
}

/** The same value with the kept account in place of the other one. Answers the same object when nothing changed. */
export function renamed(v: unknown, from: string, keep: string, key = ''): unknown {
  if (typeof v === 'string') return word(v, from, keep, SORTED.has(key));
  if (Array.isArray(v)) {
    const next = v.map((x) => renamed(x, from, keep, key));
    if (next.every((x, i) => x === v[i])) return v;
    const seen = new Set<string>();
    return next.filter((x, i) => {
      // Once in a list of people, also when both accounts were in it. Theirs comes first.
      const id = typeof x === 'string' ? x : personIn(x);
      if (id === null || !named(id, keep)) return true;
      const other = v[i] !== x;
      if (seen.has(id)) return false;
      if (other && v.some((y) => (typeof y === 'string' ? y : personIn(y)) === id)) return false;
      seen.add(id);
      return true;
    });
  }
  if (!isPlain(v)) return v;
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    const name = word(k, from, keep, false);
    const val = LITERAL.has(k) ? x : renamed(x, from, keep, k);
    if (name !== k || val !== x) changed = true;
    if (name !== k && name in v) continue;
    out[name] = val;
  }
  return changed ? out : v;
}
const named = (id: string, keep: string) => id === keep || id.split(':').includes(keep);
function personIn(x: unknown): string | null {
  if (!isPlain(x)) return null;
  const id = x.userId ?? x.key;
  return typeof id === 'string' ? id : null;
}

const num = (v: unknown) => (typeof v === 'number' ? v : 0);
const add = (a: Document, b: Document, keys: string[]) =>
  Object.fromEntries(
    keys.filter((k) => num(b[k])).map((k) => [k, num(a[k]) + num(b[k])]),
  ) as Document;
const most = (a: Document, b: Document, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => num(b[k]) > num(a[k])).map((k) => [k, b[k]])) as Document;
const sums = (a: unknown, b: unknown) => {
  const out: Record<string, unknown> = { ...((a as Document) ?? {}) };
  for (const [k, n] of Object.entries((b as Document) ?? {}))
    if (typeof n === 'number') out[k] = num(out[k]) + n;
    else if (!(k in out)) out[k] = n;
  return out;
};
const both = (a: unknown, b: unknown) => {
  const id = (x: unknown) => (isPlain(x) && 'id' in x ? String(x.id) : JSON.stringify(x));
  const list = (Array.isArray(a) ? a : []) as unknown[];
  const have = new Set(list.map(id));
  return [...list, ...((Array.isArray(b) ? b : []) as unknown[]).filter((x) => !have.has(id(x)))];
};

const STREAK_NOW = ['current', 'lastDay', 'lastAt', 'todayDay', 'todayCount', 'lost', 'frozenDays'];

/**
 * Both accounts have this row and only one can stay. What the kept row gets from the other one; the
 * other row then goes. Nothing listed: the kept account's own row stays as it is.
 */
export const MERGE_TOGETHER: Readonly<
  Record<string, (keep: Document, from: Document) => Document>
> = {
  reward_profiles: (a, b) => ({
    ...add(a, b, ['xp', 'spent', 'lapsed', 'benefitUsed', 'benefitOld', 'prizes', 'tokens']),
    ...most(a, b, ['level', 'bestWinRun', 'bestCompletionRun']),
    badges: both(a.badges, b.badges),
    owned: both(a.owned, b.owned),
    recentKeys: both(a.recentKeys, b.recentKeys),
    ...(a.comp || b.comp ? { comp: sums(a.comp, b.comp) } : {}),
    // A pause by the console is not escaped by joining.
    ...(b.suspended && !a.suspended ? { suspended: b.suspended } : {}),
    v: num(a.v) + 1,
  }),
  streaks: (a, b) => ({
    ...(num(b.current) > num(a.current)
      ? Object.fromEntries(STREAK_NOW.filter((k) => k in b).map((k) => [k, b[k]]))
      : {}),
    ...most(a, b, ['longest', 'totalDays', 'completedRuns', 'freezes']),
    v: num(a.v) + 1,
  }),
  activity_days: (a, b) => ({ ...add(a, b, ['xp']), counts: sums(a.counts, b.counts) }),
  storage_usage: (a, b) => add(a, b, ['bytes', 'files']),
  journey_profiles: (a, b) => ({
    ...add(a, b, ['xp']),
    counts: sums(a.counts, b.counts),
    badges: both(a.badges, b.badges),
    garden: both(a.garden, b.garden),
    future: { ...((b.future as Document) ?? {}), ...((a.future as Document) ?? {}) },
  }),
  learn_me: (a, b) => ({
    ...add(a, b, ['points']),
    saved: both(a.saved, b.saved),
    badges: both(a.badges, b.badges),
    results: both(a.results, b.results),
    countries: both(a.countries, b.countries),
    quizzes: both(a.quizzes, b.quizzes),
    tally: sums(a.tally, b.tally),
    days: sums(a.days, b.days),
  }),
  // XP is counted once per lesson, so what both finished is not added twice.
  lu_me: (a, b) => {
    const langs = new Map(
      [...((b.langs as Document[]) ?? []), ...((a.langs as Document[]) ?? [])].map((l) => [
        l.lang,
        l,
      ]),
    );
    return {
      ...most(a, b, ['xp', 'heard']),
      done: both(a.done, b.done),
      placed: both(a.placed, b.placed),
      langs: [...langs.values()],
      votes: [...new Set([...((a.votes as []) ?? []), ...((b.votes as []) ?? [])])],
      badges: [...new Set([...((a.badges as []) ?? []), ...((b.badges as []) ?? [])])],
    };
  },
  game_ratings: (a, b) => most(a, b, ['rating']),
  // A no from either account stays a no.
  business_subscribers: (a, b) => ({
    stopped: !!a.stopped || !!b.stopped,
    offers:
      a.offers === false || b.offers === false ? false : ((a.offers ?? b.offers ?? null) as never),
    askedAt: a.askedAt ?? b.askedAt ?? null,
    wroteAt: a.wroteAt ?? b.wroteAt ?? null,
  }),
  // The higher rank stays, and the best one ever reached. The Player ID and the gaming name
  // (gaming_identities) are the kept account's own.
  player_ranks: (a, b) => {
    const games = both(a.games, b.games);
    return {
      ...most(a, b, ['rating', 'rank', 'variety', 'upTo']),
      ...(num(b.best) > num(a.best) ? { best: b.best, bestAt: b.bestAt ?? null } : {}),
      ...(num(b.rating) > num(a.rating) && 'game' in b ? { game: b.game } : {}),
      ...(a.games || b.games ? { games, variety: games.length } : {}),
      ...add(a, b, ['runs']),
      v: num(a.v) + 1,
    };
  },
  conversation_members: (a, b) => {
    const order = ['member', 'admin', 'owner'];
    return {
      ...(order.indexOf(String(b.role)) > order.indexOf(String(a.role)) ? { role: b.role } : {}),
      ...(a.joinedAt instanceof Date && b.joinedAt instanceof Date && b.joinedAt < a.joinedAt
        ? { joinedAt: b.joinedAt }
        : {}),
    };
  },
};

/** How a row is counted for the admin who looks before joining. */
export const MERGE_GROUPS: Readonly<Record<string, readonly string[]>> = {
  chats: ['conversation_members'],
  messages: ['messages'],
  connections: ['network_connections'],
  posts: ['cp_posts', 'posts', 'network_statuses', 'achievement_posts', 'jobs'],
  follows: ['network_follows'],
  games: ['game_scores', 'game_solo', 'game_matches'],
};
