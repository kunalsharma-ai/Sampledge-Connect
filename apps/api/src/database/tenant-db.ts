import { luCollections } from '../learning/languages/docs.js';
import {
  ObjectId,
  type AggregateOptions,
  type BulkWriteOptions,
  type Collection,
  type CountDocumentsOptions,
  type Db,
  type Document,
  type Filter,
  type FindOneAndUpdateOptions,
  type FindOptions,
  type UpdateFilter,
  type UpdateOptions,
} from 'mongodb';
import type {
  AddOnDoc,
  CalendarPolicyDoc,
  WorldEventCommentDoc,
  VoiceCommentDoc,
  VoiceIdeaDoc,
  VoiceIdeaPersonDoc,
  VoiceReportDoc,
  VoiceSettingsDoc,
  WorldEventDoc,
  WorldEventPersonDoc,
  WorldEventReportDoc,
  WorldFollowDoc,
  BillingPlanDoc,
  FeatureCatalogueDoc,
  GamingIdentityDoc,
  FeatureChangeDoc,
  SectionLayoutDoc,
  LearnArticleDoc,
  LearnBookDoc,
  LearnBookPartDoc,
  LearnBookPicDoc,
  LearnLibraryLogDoc,
  LearnFeedDoc,
  LearnMeDoc,
  LearnNoteDoc,
  LearnOwnNewsDoc,
  LearnOwnNewsPicDoc,
  LearnListDoc,
  LearnPolicyDoc,
  LearnReadingDoc,
  LearnReportDoc,
  LearnRoundDoc,
  LearnSeenDoc,
  LearnSettingsDoc,
  LegalTextDoc,
  ReadyLineDoc,
  OccasionThemesDoc,
  CreativeLibraryDoc,
  OidcKeyDoc,
  PlatformAdminDoc,
  PlatformAuditDoc,
  PlatformSettingDoc,
  StreakBoardSnapshotDoc,
  SocialAuthEventDoc,
  SampledgePersonDoc,
  SocialIdentityDoc,
  SocialPrefsDoc,
  TenantCollections,
  TenantDoc,
} from './documents.js';

export const newId = (): string => new ObjectId().toHexString();

type Owned = { _id: string; tenantId: string };
type Insert<T extends Owned> = Omit<T, 'tenantId' | '_id'> & { _id?: string };

/**
 * A collection view bound to one tenant. Every read adds `tenantId` to the
 * filter and every write stamps it, so feature code cannot forget it.
 * This class is the only way feature modules touch tenant data.
 */
export class TenantCollection<T extends Owned> {
  constructor(
    private readonly col: Collection<T>,
    readonly tenantId: string,
  ) {}

  private scope(filter: Filter<T> = {}): Filter<T> {
    if ('tenantId' in filter && (filter as { tenantId?: unknown }).tenantId !== this.tenantId) {
      throw new Error('Cross-tenant filter rejected');
    }
    return { ...filter, tenantId: this.tenantId } as Filter<T>;
  }

  find(filter: Filter<T> = {}, options?: FindOptions) {
    return this.col.find(this.scope(filter), options);
  }
  findOne(filter: Filter<T>, options?: FindOptions) {
    return this.col.findOne(this.scope(filter), options);
  }
  countDocuments(filter: Filter<T> = {}, options?: CountDocumentsOptions) {
    return this.col.countDocuments(this.scope(filter), options);
  }
  async insertOne(doc: Insert<T>): Promise<T> {
    const full = { ...doc, _id: doc._id ?? newId(), tenantId: this.tenantId } as unknown as T;
    await this.col.insertOne(full as never);
    return full;
  }
  async insertMany(docs: Insert<T>[], options?: BulkWriteOptions): Promise<T[]> {
    if (docs.length === 0) return [];
    const full = docs.map(
      (d) => ({ ...d, _id: d._id ?? newId(), tenantId: this.tenantId }) as unknown as T,
    );
    await this.col.insertMany(full as never[], options);
    return full;
  }
  updateOne(filter: Filter<T>, update: UpdateFilter<T>, options?: UpdateOptions) {
    return this.col.updateOne(
      this.scope(filter),
      this.guardUpdate(update, options?.upsert),
      options,
    );
  }
  updateMany(filter: Filter<T>, update: UpdateFilter<T>) {
    return this.col.updateMany(this.scope(filter), this.guardUpdate(update));
  }
  findOneAndUpdate(
    filter: Filter<T>,
    update: UpdateFilter<T>,
    options: FindOneAndUpdateOptions = {},
  ) {
    return this.col.findOneAndUpdate(
      this.scope(filter),
      this.guardUpdate(update, options.upsert),
      options,
    );
  }
  deleteMany(filter: Filter<T>) {
    return this.col.deleteMany(this.scope(filter));
  }
  distinct(key: string, filter: Filter<T> = {}) {
    return this.col.distinct(key, this.scope(filter));
  }
  aggregate<R extends Document>(pipeline: Document[], options?: AggregateOptions) {
    return this.col.aggregate<R>([{ $match: { tenantId: this.tenantId } }, ...pipeline], options);
  }

  /** Updates may never change tenantId. Upserts inherit it from the scoped filter. */
  private guardUpdate(update: UpdateFilter<T>, upsert = false): UpdateFilter<T> {
    const u = update as Record<string, Record<string, unknown> | undefined>;
    for (const op of ['$set', '$unset', '$rename'] as const) {
      if (u[op] && 'tenantId' in u[op]!) throw new Error('tenantId is immutable');
    }
    if (u.$setOnInsert && 'tenantId' in u.$setOnInsert) throw new Error('tenantId is immutable');
    // Our ids are ObjectId hex strings; without this an upsert would insert a BSON ObjectId _id.
    if (upsert)
      return {
        ...update,
        $setOnInsert: { _id: newId(), ...(u.$setOnInsert ?? {}) },
      } as UpdateFilter<T>;
    return update;
  }
}

export type ScopedDb = { [K in keyof TenantCollections]: TenantCollection<TenantCollections[K]> };

/** Tenants whose collections are kept ready. */
const MAX_SCOPES = 500;

export class TenantDb {
  constructor(private readonly db: Db) {}

  /**
   * Cross-tenant lookups that cannot know the tenant up front: the public webhook endpoint
   * (resolves a connector by its random webhook key) and the outbound worker (claims queued
   * replies from every tenant). Callers must switch to `for(tenantId)` straight after.
   */
  get unscoped() {
    return {
      connectors: this.db.collection<TenantCollections['connectors']>('connectors'),
      external_messages:
        this.db.collection<TenantCollections['external_messages']>('external_messages'),
      chatbot_sessions:
        this.db.collection<TenantCollections['chatbot_sessions']>('chatbot_sessions'),
      shops: this.db.collection<TenantCollections['shops']>('shops'),
      shop_orders: this.db.collection<TenantCollections['shop_orders']>('shop_orders'),
      booking_desks: this.db.collection<TenantCollections['booking_desks']>('booking_desks'),
      business_api_keys:
        this.db.collection<TenantCollections['business_api_keys']>('business_api_keys'),
      business_hook_deliveries: this.db.collection<TenantCollections['business_hook_deliveries']>(
        'business_hook_deliveries',
      ),
      business_forms: this.db.collection<TenantCollections['business_forms']>('business_forms'),
      business_pages: this.db.collection<TenantCollections['business_pages']>('business_pages'),
      support_desks: this.db.collection<TenantCollections['support_desks']>('support_desks'),
      support_tickets: this.db.collection<TenantCollections['support_tickets']>('support_tickets'),
      loyalty_programs:
        this.db.collection<TenantCollections['loyalty_programs']>('loyalty_programs'),
      loyalty_members: this.db.collection<TenantCollections['loyalty_members']>('loyalty_members'),
      loyalty_entries: this.db.collection<TenantCollections['loyalty_entries']>('loyalty_entries'),
      loyalty_claims: this.db.collection<TenantCollections['loyalty_claims']>('loyalty_claims'),
      business_feedback:
        this.db.collection<TenantCollections['business_feedback']>('business_feedback'),
      business_reports:
        this.db.collection<TenantCollections['business_reports']>('business_reports'),
      service_bookings:
        this.db.collection<TenantCollections['service_bookings']>('service_bookings'),
      web_widgets: this.db.collection<TenantCollections['web_widgets']>('web_widgets'),
      web_visitors: this.db.collection<TenantCollections['web_visitors']>('web_visitors'),
      external_conversations:
        this.db.collection<TenantCollections['external_conversations']>('external_conversations'),
    };
  }

  /** Help center queries across organizations: only the SampConnect Console's support queue. */
  get supportQueriesAllTenants(): Collection<TenantCollections['support_queries']> {
    return this.db.collection<TenantCollections['support_queries']>('support_queries');
  }

  /** Streak reminder sweeps (docs/streaks.md): profiles and friend streaks due, any tenant. */
  get streaksDue() {
    return {
      reward_profiles: this.db.collection<TenantCollections['reward_profiles']>('reward_profiles'),
      friend_streaks: this.db.collection<TenantCollections['friend_streaks']>('friend_streaks'),
      reward_ledger: this.db.collection<TenantCollections['reward_ledger']>('reward_ledger'),
      streaks: this.db.collection<TenantCollections['streaks']>('streaks'),
      streak_events: this.db.collection<TenantCollections['streak_events']>('streak_events'),
      streak_recoveries:
        this.db.collection<TenantCollections['streak_recoveries']>('streak_recoveries'),
      streak_challenges:
        this.db.collection<TenantCollections['streak_challenges']>('streak_challenges'),
      activity_days: this.db.collection<TenantCollections['activity_days']>('activity_days'),
    };
  }

  /**
   * StreakSphere (docs/streaks.md): one feed for people of every organization. StreakSocialService
   * checks each owner's visibility before anything read here is sent.
   */
  get achievements() {
    return {
      posts: this.db.collection<TenantCollections['achievement_posts']>('achievement_posts'),
      reactions:
        this.db.collection<TenantCollections['achievement_reactions']>('achievement_reactions'),
      comments:
        this.db.collection<TenantCollections['achievement_comments']>('achievement_comments'),
      reports: this.db.collection<TenantCollections['achievement_reports']>('achievement_reports'),
      duels: this.db.collection<TenantCollections['achievement_duels']>('achievement_duels'),
      tracks: this.db.collection<TenantCollections['achievement_tracks']>('achievement_tracks'),
    };
  }

  /** Global: leaderboards as they stood each day (docs/streaks.md → Leaderboards). */
  get streakBoardSnapshots(): Collection<StreakBoardSnapshotDoc> {
    return this.db.collection<StreakBoardSnapshotDoc>('streak_board_snapshots');
  }

  /** Social publishing queue: deliveries due across tenants; claim one, then use `for(tenantId)`. */
  get socialDeliveriesDue(): Collection<TenantCollections['social_deliveries']> {
    return this.db.collection<TenantCollections['social_deliveries']>('social_deliveries');
  }

  /** My Calendar sweeps: reminders due, any tenant; then use `for(tenantId)`. */
  get calendyDue() {
    return {
      events: this.db.collection<TenantCollections['calendy_events']>('calendy_events'),
      prefs: this.db.collection<TenantCollections['calendy_prefs']>('calendy_prefs'),
    };
  }

  /** My Journey sweeps: reminders due, any tenant (docs/my-journey.md). */
  get journeyDue() {
    return {
      profiles: this.db.collection<TenantCollections['journey_profiles']>('journey_profiles'),
      habits: this.db.collection<TenantCollections['journey_habits']>('journey_habits'),
      goals: this.db.collection<TenantCollections['journey_goals']>('journey_goals'),
      files: this.db.collection<TenantCollections['journey_files']>('journey_files'),
    };
  }

  /**
   * My Journey's challenges, groups and shares join people of different organizations. Only
   * journey/social.service.ts reads them, always for somebody who is in them.
   */
  get journeyShared() {
    return {
      challenges: this.db.collection<TenantCollections['journey_challenges']>('journey_challenges'),
      circles: this.db.collection<TenantCollections['journey_circles']>('journey_circles'),
      shares: this.db.collection<TenantCollections['journey_shares']>('journey_shares'),
    };
  }

  /**
   * Shared events (docs/global-calendar.md) cross organizations by design. Only
   * calendy/world-events.service.ts reads them, always with the reader's audience filter.
   */
  get world() {
    return {
      events: this.db.collection<WorldEventDoc>('world_events'),
      people: this.db.collection<WorldEventPersonDoc>('world_event_people'),
      comments: this.db.collection<WorldEventCommentDoc>('world_event_comments'),
      reports: this.db.collection<WorldEventReportDoc>('world_event_reports'),
      follows: this.db.collection<WorldFollowDoc>('world_follows'),
    };
  }
  /**
   * Your Voice (docs/your-voice.md). Public ideas cross organizations by design; only voice/
   * reads them, always filtered to what the reader may see.
   */
  get voice() {
    return {
      ideas: this.db.collection<VoiceIdeaDoc>('voice_ideas'),
      people: this.db.collection<VoiceIdeaPersonDoc>('voice_idea_people'),
      comments: this.db.collection<VoiceCommentDoc>('voice_comments'),
      reports: this.db.collection<VoiceReportDoc>('voice_reports'),
      settings: this.db.collection<VoiceSettingsDoc>('voice_settings'),
    };
  }
  /** Calendar publishing rules: the console's and each organization's. */
  get calendarPolicies(): Collection<CalendarPolicyDoc> {
    return this.db.collection<CalendarPolicyDoc>('calendar_policies');
  }

  /** Global: MADP's changes to the ready-made messages. */
  get readyLines(): Collection<ReadyLineDoc> {
    return this.db.collection<ReadyLineDoc>('ready_lines');
  }

  /** Global: the published terms, offers and privacy texts, and MADP's draft. */
  get legalTexts(): Collection<LegalTextDoc> {
    return this.db.collection<LegalTextDoc>('legal_texts');
  }

  /** Global: Learning Hub. Only learning/ reads these; a person's record is found by the person. */
  get learning() {
    return {
      me: this.db.collection<LearnMeDoc>('learn_me'),
      rounds: this.db.collection<LearnRoundDoc>('learn_rounds'),
      seen: this.db.collection<LearnSeenDoc>('learn_seen'),
      policy: this.db.collection<LearnPolicyDoc>('learn_policy'),
      articles: this.db.collection<LearnArticleDoc>('learn_articles'),
      reports: this.db.collection<LearnReportDoc>('learn_reports'),
      settings: this.db.collection<LearnSettingsDoc>('learn_settings'),
      feeds: this.db.collection<LearnFeedDoc>('learn_feeds'),
      ownNews: this.db.collection<LearnOwnNewsDoc>('learn_own_news'),
      ownNewsPics: this.db.collection<LearnOwnNewsPicDoc>('learn_own_news_pics'),
      books: this.db.collection<LearnBookDoc>('learn_books'),
      bookParts: this.db.collection<LearnBookPartDoc>('learn_book_parts'),
      bookPics: this.db.collection<LearnBookPicDoc>('learn_book_pics'),
      libraryLog: this.db.collection<LearnLibraryLogDoc>('learn_library_log'),
      reading: this.db.collection<LearnReadingDoc>('learn_reading'),
      notes: this.db.collection<LearnNoteDoc>('learn_notes'),
      lists: this.db.collection<LearnListDoc>('learn_lists'),
    };
  }

  /** Global: Language Universe (docs/language-universe.md). Only learning/languages/ reads these. */
  get languageUniverse() {
    return luCollections(this.db);
  }

  /** Global: what the Console added to the Creative Studio library. */
  get creativeLibrary(): Collection<CreativeLibraryDoc> {
    return this.db.collection<CreativeLibraryDoc>('creative_library');
  }

  /** Global: the console's occasion theme rules. */
  get occasionThemes(): Collection<OccasionThemesDoc> {
    return this.db.collection<OccasionThemesDoc>('occasion_themes');
  }

  /** Mastodon: SampConnect's app registration on each server (shared by every workspace). */
  get socialInstanceApps(): Collection<{
    _id: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    createdAt: Date;
  }> {
    return this.db.collection('social_instance_apps');
  }

  /** Call Recordings & Transcripts sweeps: sessions, transcript jobs and note reminders due. */
  get unscopedCallRecords(): Collection<TenantCollections['call_records']> {
    return this.db.collection<TenantCollections['call_records']>('call_records');
  }
  get unscopedCallTranscripts(): Collection<TenantCollections['call_transcripts']> {
    return this.db.collection<TenantCollections['call_transcripts']>('call_transcripts');
  }
  get unscopedCallNotes(): Collection<TenantCollections['call_notes']> {
    return this.db.collection<TenantCollections['call_notes']>('call_notes');
  }

  /** Games hub sweep: rooms whose timer ran out, across tenants; then use `for(tenantId)`. */
  /** Business → Broadcasts worker and public routes (webhooks, tracked links): every tenant. */
  get marketingDue() {
    return {
      broadcasts: this.db.collection<TenantCollections['broadcasts']>('broadcasts'),
      sends: this.db.collection<TenantCollections['marketing_sends']>('marketing_sends'),
      settings: this.db.collection<TenantCollections['marketing_settings']>('marketing_settings'),
      workflows:
        this.db.collection<TenantCollections['marketing_workflows']>('marketing_workflows'),
      enrollments:
        this.db.collection<TenantCollections['marketing_enrollments']>('marketing_enrollments'),
      links: this.db.collection<TenantCollections['marketing_links']>('marketing_links'),
    };
  }

  /** Cross-tenant: competitive matches a crash left half-settled (sweep). */
  get gameMatchesDue(): Collection<TenantCollections['game_matches']> {
    return this.db.collection<TenantCollections['game_matches']>('game_matches');
  }

  /** Cross-tenant: team battles to start expiring or settle (sweep). */
  get gameBattlesDue(): Collection<TenantCollections['game_battles']> {
    return this.db.collection<TenantCollections['game_battles']>('game_battles');
  }

  get gameTournamentsDue(): Collection<TenantCollections['game_tournaments']> {
    return this.db.collection<TenantCollections['game_tournaments']>('game_tournaments');
  }

  /** Every workspace's game results (season settlement finds the workspaces that played). */
  get gameScoresAll(): Collection<TenantCollections['game_scores']> {
    return this.db.collection<TenantCollections['game_scores']>('game_scores');
  }

  /** Loop components: messages whose reminders are due, across tenants (sweep). */
  get loopMessagesDue(): Collection<TenantCollections['messages']> {
    return this.db.collection<TenantCollections['messages']>('messages');
  }

  /** A shared avatar by its public code (any tenant). */
  shownAvatarByCode(code: string) {
    return this.db
      .collection<TenantCollections['shown_avatars']>('shown_avatars')
      .findOne({ code });
  }

  /** A shared score by its public code (any tenant). */
  gameShareByCode(code: string) {
    return this.db.collection<TenantCollections['game_shares']>('game_shares').findOne({ code });
  }

  /** Finding an opponent, across tenants (sweep). */
  get gameOffersDue(): Collection<TenantCollections['game_offers']> {
    return this.db.collection<TenantCollections['game_offers']>('game_offers');
  }
  get gameChallengesDue(): Collection<TenantCollections['game_challenges']> {
    return this.db.collection<TenantCollections['game_challenges']>('game_challenges');
  }
  get gameSeekersAll(): Collection<TenantCollections['game_seekers']> {
    return this.db.collection<TenantCollections['game_seekers']>('game_seekers');
  }

  get gameRoomsDue(): Collection<TenantCollections['game_rooms']> {
    return this.db.collection<TenantCollections['game_rooms']>('game_rooms');
  }

  /** Scan Profile: find a card by its public code (any tenant), then use `for(tenantId)`. */
  get scanCardsByCode(): Collection<TenantCollections['scan_cards']> {
    return this.db.collection<TenantCollections['scan_cards']>('scan_cards');
  }

  /** My Applications sign-in server: find an application by its OIDC client id (any tenant). */
  get applicationsByClient(): Collection<TenantCollections['applications']> {
    return this.db.collection<TenantCollections['applications']>('applications');
  }

  /** Global: the sign-in server's signing keys. */
  get oidcKeys(): Collection<OidcKeyDoc> {
    return this.db.collection<OidcKeyDoc>('oidc_keys');
  }

  /** Global (non-tenant) collection. Only auth/tenancy bootstrap code uses this. */
  get tenants(): Collection<TenantDoc> {
    return this.db.collection<TenantDoc>('tenants');
  }

  /** Global plan catalog. Only billing code uses this. */
  get billingPlans(): Collection<BillingPlanDoc> {
    return this.db.collection<BillingPlanDoc>('billing_plans');
  }

  /** Global: Console Admins and their roles. Only the SampConnect Console uses this. */
  get platformAdmins(): Collection<PlatformAdminDoc> {
    return this.db.collection<PlatformAdminDoc>('platform_admins');
  }

  /** Global: the Console Admin audit log. */
  get platformAudit(): Collection<PlatformAuditDoc> {
    return this.db.collection<PlatformAuditDoc>('platform_audit');
  }

  /** The underlying database, for the cross-organization console totals and the erase job. */
  get platformSettings(): Collection<PlatformSettingDoc> {
    return this.db.collection<PlatformSettingDoc>('platform_settings');
  }

  /** Global: social sign-in identities (issuer + subject → account). Only auth code uses this. */
  get sampledgePeople(): Collection<SampledgePersonDoc> {
    return this.db.collection<SampledgePersonDoc>('sampledge_people');
  }
  get socialIdentities(): Collection<SocialIdentityDoc> {
    return this.db.collection<SocialIdentityDoc>('social_identities');
  }

  /** Global: social sign-in attempts (kept 180 days). */
  get socialAuthEvents(): Collection<SocialAuthEventDoc> {
    return this.db.collection<SocialAuthEventDoc>('social_auth_events');
  }

  /** Global: Console Admin display choices for social sign-in. */
  get socialPrefs(): Collection<SocialPrefsDoc> {
    return this.db.collection<SocialPrefsDoc>('social_prefs');
  }

  /** Global: the console's menu section names, order and visibility. */
  get sectionLayout(): Collection<SectionLayoutDoc> {
    return this.db.collection<SectionLayoutDoc>('section_layout');
  }

  /** Global: what the console changed on each feature, for its history. */
  get featureChanges(): Collection<FeatureChangeDoc> {
    return this.db.collection<FeatureChangeDoc>('feature_changes');
  }

  /** Global: Console Admin changes to the feature catalogue, and custom features. */
  get featureCatalogue(): Collection<FeatureCatalogueDoc> {
    return this.db.collection<FeatureCatalogueDoc>('feature_catalogue');
  }

  /** Global: add-ons for plans. */
  get addOns(): Collection<AddOnDoc> {
    return this.db.collection<AddOnDoc>('billing_addons');
  }

  /** Is this gaming name somebody else's, in any workspace (docs/gaming-profile.md)? */
  async gamingNamesTaken(keys: string[], mine: string | null): Promise<Set<string>> {
    const rows = await this.db
      .collection<GamingIdentityDoc>('gaming_identities')
      .find(
        {
          $or: [{ key: { $in: keys } }, { 'held.key': { $in: keys } }],
          ...(mine ? { _id: { $ne: mine } } : {}),
        },
        { projection: { key: 1, held: 1 } },
      )
      .toArray();
    const now = new Date();
    return new Set(
      rows.flatMap((r) => [
        ...(r.key ? [r.key] : []),
        ...r.held.filter((h) => h.until > now).map((h) => h.key),
      ]),
    );
  }

  get raw(): Db {
    return this.db;
  }

  /**
   * Today every tenant lives in the shared database. A dedicated-database
   * tenant would resolve to a different `Db` here, without changing callers.
   */
  for(tenantId: string): ScopedDb {
    if (!tenantId) throw new Error('tenantId required');
    // It holds no state besides the tenant's id, so one is kept per tenant: making some 250
    // collections for every call was a sixth of all the API's work.
    const kept = this.scopes.get(tenantId);
    if (kept) return kept;
    if (this.scopes.size >= MAX_SCOPES) this.scopes.clear();
    const made = this.scoped(tenantId);
    this.scopes.set(tenantId, made);
    return made;
  }

  private readonly scopes = new Map<string, ScopedDb>();
  private scoped(tenantId: string): ScopedDb {
    const c = <K extends keyof TenantCollections>(name: K) =>
      new TenantCollection<TenantCollections[K]>(
        this.db.collection<TenantCollections[K]>(name),
        tenantId,
      );
    return {
      users: c('users'),
      applications: c('applications'),
      app_categories: c('app_categories'),
      app_prefs: c('app_prefs'),
      app_hub_state: c('app_hub_state'),
      app_activity: c('app_activity'),
      oidc_refresh_tokens: c('oidc_refresh_tokens'),
      memberships: c('memberships'),
      workspaces: c('workspaces'),
      conversations: c('conversations'),
      conversation_members: c('conversation_members'),
      messages: c('messages'),
      message_edits: c('message_edits'),
      scan_cards: c('scan_cards'),
      scan_events: c('scan_events'),
      scan_saved: c('scan_saved'),
      call_log_state: c('call_log_state'),
      message_receipts: c('message_receipts'),
      receipt_marks: c('receipt_marks'),
      devices: c('devices'),
      sync_checkpoints: c('sync_checkpoints'),
      audit_logs: c('audit_logs'),
      attachments: c('attachments'),
      notifications: c('notifications'),
      calls: c('calls'),
      meetings: c('meetings'),
      meeting_series: c('meeting_series'),
      booking_pages: c('booking_pages'),
      booking_profiles: c('booking_profiles'),
      booking_files: c('booking_files'),
      calendar_feeds: c('calendar_feeds'),
      calendar_blocks: c('calendar_blocks'),
      calendar_keys: c('calendar_keys'),
      storage_policies: c('storage_policies'),
      storage_allocations: c('storage_allocations'),
      storage_usage: c('storage_usage'),
      member_groups: c('member_groups'),
      integration_access: c('integration_access'),
      calendar_webhooks: c('calendar_webhooks'),
      calendar_sync_log: c('calendar_sync_log'),
      user_settings: c('user_settings'),
      tenant_settings: c('tenant_settings'),
      connectors: c('connectors'),
      external_accounts: c('external_accounts'),
      client_profiles: c('client_profiles'),
      external_conversations: c('external_conversations'),
      external_messages: c('external_messages'),
      inbox_notes: c('inbox_notes'),
      inbox_activity: c('inbox_activity'),
      inbox_templates: c('inbox_templates'),
      inbox_settings: c('inbox_settings'),
      bookmarks: c('bookmarks'),
      support_queries: c('support_queries'),
      live_sessions: c('live_sessions'),
      live_viewers: c('live_viewers'),
      live_comments: c('live_comments'),
      live_pictures: c('live_pictures'),
      live_suspensions: c('live_suspensions'),
      live_questions: c('live_questions'),
      live_polls: c('live_polls'),
      live_votes: c('live_votes'),
      live_events: c('live_events'),
      live_event_people: c('live_event_people'),
      live_rooms: c('live_rooms'),
      live_room_people: c('live_room_people'),
      live_room_posts: c('live_room_posts'),
      live_replays: c('live_replays'),
      live_replay_views: c('live_replay_views'),
      live_creators: c('live_creators'),
      search_history: c('search_history'),
      user_avatars: c('user_avatars'),
      user_characters: c('user_characters'),
      shown_avatars: c('shown_avatars'),
      shown_avatar_likes: c('shown_avatar_likes'),
      profile_endorsements: c('profile_endorsements'),
      social_spheres: c('social_spheres'),
      social_highlights: c('social_highlights'),
      call_background_prefs: c('call_background_prefs'),
      call_background_images: c('call_background_images'),
      chat_theme_images: c('chat_theme_images'),
      notification_tones: c('notification_tones'),
      scheduled_messages: c('scheduled_messages'),
      reminders: c('reminders'),
      ai_embeddings: c('ai_embeddings'),
      ai_index_state: c('ai_index_state'),
      ai_summaries: c('ai_summaries'),
      ai_proposals: c('ai_proposals'),
      ai_transcripts: c('ai_transcripts'),
      meeting_minutes: c('meeting_minutes'),
      call_captions: c('call_captions'),
      call_records: c('call_records'),
      call_record_uploads: c('call_record_uploads'),
      call_transcripts: c('call_transcripts'),
      call_notes: c('call_notes'),
      call_live_lines: c('call_live_lines'),
      call_events: c('call_events'),
      loop_revisions: c('loop_revisions'),
      message_translations: c('message_translations'),
      ai_suggestion_dismissals: c('ai_suggestion_dismissals'),
      billing_subscriptions: c('billing_subscriptions'),
      billing_invoices: c('billing_invoices'),
      network_profiles: c('network_profiles'),
      network_requests: c('network_requests'),
      network_request_weeks: c('network_request_weeks'),
      network_alerts: c('network_alerts'),
      network_connections: c('network_connections'),
      network_follows: c('network_follows'),
      network_blocks: c('network_blocks'),
      network_follow_requests: c('network_follow_requests'),
      network_reports: c('network_reports'),
      network_invites: c('network_invites'),
      network_prospects: c('network_prospects'),
      network_suggestion_dismissals: c('network_suggestion_dismissals'),
      network_recent_searches: c('network_recent_searches'),
      network_saved_searches: c('network_saved_searches'),
      jobs: c('jobs'),
      job_applications: c('job_applications'),
      job_comments: c('job_comments'),
      job_files: c('job_files'),
      job_companies: c('job_companies'),
      job_logos: c('job_logos'),
      job_drafts: c('job_drafts'),
      job_marks: c('job_marks'),
      job_wishes: c('job_wishes'),
      job_settings: c('job_settings'),
      cp_communities: c('cp_communities'),
      cp_posts: c('cp_posts'),
      cp_media: c('cp_media'),
      cp_marks: c('cp_marks'),
      cp_comments: c('cp_comments'),
      cp_members: c('cp_members'),
      cp_settings: c('cp_settings'),
      rb_settings: c('rb_settings'),
      rb_categories: c('rb_categories'),
      rb_brands: c('rb_brands'),
      rb_rewards: c('rb_rewards'),
      rb_codes: c('rb_codes'),
      rb_games: c('rb_games'),
      rb_campaigns: c('rb_campaigns'),
      rb_plays: c('rb_plays'),
      rb_orders: c('rb_orders'),
      rb_clicks: c('rb_clicks'),
      rb_members: c('rb_members'),
      rb_pictures: c('rb_pictures'),
      network_statuses: c('network_statuses'),
      network_status_views: c('network_status_views'),
      network_status_comments: c('network_status_comments'),
      network_status_lists: c('network_status_lists'),
      network_actions: c('network_actions'),
      communities: c('communities'),
      community_members: c('community_members'),
      community_links: c('community_links'),
      insight_events: c('insight_events'),
      insight_subjects: c('insight_subjects'),
      insight_days: c('insight_days'),
      insight_goals: c('insight_goals'),
      insight_reports: c('insight_reports'),
      birthday_notices: c('birthday_notices'),
      birthday_wishes: c('birthday_wishes'),
      wish_reports: c('wish_reports'),
      achievements: c('achievements'),
      posts: c('posts'),
      post_reactions: c('post_reactions'),
      post_comments: c('post_comments'),
      post_comment_likes: c('post_comment_likes'),
      post_reposts: c('post_reposts'),
      post_saves: c('post_saves'),
      post_poll_votes: c('post_poll_votes'),
      post_hashtag_sets: c('post_hashtag_sets'),
      message_hides: c('message_hides'),
      message_trash: c('message_trash'),
      deleted_conversations: c('deleted_conversations'),
      removed_groups: c('removed_groups'),
      entitlement_overrides: c('entitlement_overrides'),
      usage_counters: c('usage_counters'),
      personal_plans: c('personal_plans'),
      game_rooms: c('game_rooms'),
      game_solo: c('game_solo'),
      game_seekers: c('game_seekers'),
      rank_leagues: c('rank_leagues'),
      rank_groups: c('rank_groups'),
      rank_follows: c('rank_follows'),
      rank_cheers: c('rank_cheers'),
      game_offers: c('game_offers'),
      game_challenges: c('game_challenges'),
      game_parties: c('game_parties'),
      game_meets: c('game_meets'),
      game_scores: c('game_scores'),
      game_matches: c('game_matches'),
      game_teams: c('game_teams'),
      game_battles: c('game_battles'),
      game_tournaments: c('game_tournaments'),
      game_seasons: c('game_seasons'),
      game_cheers: c('game_cheers'),
      game_ratings: c('game_ratings'),
      player_ranks: c('player_ranks'),
      gaming_identities: c('gaming_identities'),
      game_config_versions: c('game_config_versions'),
      game_achievements: c('game_achievements'),
      game_shares: c('game_shares'),
      game_prefs: c('game_prefs'),
      brain_snapshots: c('brain_snapshots'),
      brain_history: c('brain_history'),
      brain_packs: c('brain_packs'),
      game_reports: c('game_reports'),
      social_accounts: c('social_accounts'),
      social_posts: c('social_posts'),
      social_deliveries: c('social_deliveries'),
      social_stats: c('social_stats'),
      social_library: c('social_library'),
      streaks: c('streaks'),
      streak_marks: c('streak_marks'),
      reward_profiles: c('reward_profiles'),
      reward_ledger: c('reward_ledger'),
      activity_days: c('activity_days'),
      streak_events: c('streak_events'),
      streak_recoveries: c('streak_recoveries'),
      streak_challenges: c('streak_challenges'),
      achievement_posts: c('achievement_posts'),
      achievement_reactions: c('achievement_reactions'),
      achievement_comments: c('achievement_comments'),
      achievement_reports: c('achievement_reports'),
      achievement_duels: c('achievement_duels'),
      achievement_tracks: c('achievement_tracks'),
      friend_streaks: c('friend_streaks'),
      business_access: c('business_access'),
      business_profiles: c('business_profiles'),
      crm_contacts: c('crm_contacts'),
      crm_stages: c('crm_stages'),
      crm_deals: c('crm_deals'),
      crm_activities: c('crm_activities'),
      business_subscribers: c('business_subscribers'),
      chatbots: c('chatbots'),
      chatbot_versions: c('chatbot_versions'),
      chatbot_sessions: c('chatbot_sessions'),
      web_widgets: c('web_widgets'),
      shops: c('shops'),
      shop_products: c('shop_products'),
      shop_coupons: c('shop_coupons'),
      shop_orders: c('shop_orders'),
      booking_desks: c('booking_desks'),
      bookable_services: c('bookable_services'),
      service_bookings: c('service_bookings'),
      business_reports: c('business_reports'),
      business_api_keys: c('business_api_keys'),
      business_hooks: c('business_hooks'),
      business_hook_deliveries: c('business_hook_deliveries'),
      business_forms: c('business_forms'),
      business_form_answers: c('business_form_answers'),
      business_pages: c('business_pages'),
      business_roles: c('business_roles'),
      business_activity: c('business_activity'),
      support_desks: c('support_desks'),
      support_tickets: c('support_tickets'),
      support_ticket_messages: c('support_ticket_messages'),
      help_articles: c('help_articles'),
      loyalty_programs: c('loyalty_programs'),
      loyalty_members: c('loyalty_members'),
      loyalty_entries: c('loyalty_entries'),
      loyalty_claims: c('loyalty_claims'),
      business_feedback: c('business_feedback'),
      web_visitors: c('web_visitors'),
      inbox_agents: c('inbox_agents'),
      marketing_audiences: c('marketing_audiences'),
      marketing_audience_members: c('marketing_audience_members'),
      marketing_templates: c('marketing_templates'),
      broadcasts: c('broadcasts'),
      marketing_sends: c('marketing_sends'),
      marketing_suppressions: c('marketing_suppressions'),
      marketing_settings: c('marketing_settings'),
      marketing_workflows: c('marketing_workflows'),
      marketing_enrollments: c('marketing_enrollments'),
      marketing_workflow_logs: c('marketing_workflow_logs'),
      marketing_workflow_versions: c('marketing_workflow_versions'),
      marketing_campaigns: c('marketing_campaigns'),
      marketing_links: c('marketing_links'),
      avatar_studios: c('avatar_studios'),
      avatar_sticker_stats: c('avatar_sticker_stats'),
      creative_items: c('creative_items'),
      hub_channels: c('hub_channels'),
      hub_follows: c('hub_follows'),
      hub_posts: c('hub_posts'),
      hub_comments: c('hub_comments'),
      hub_reactions: c('hub_reactions'),
      hub_saves: c('hub_saves'),
      hub_votes: c('hub_votes'),
      hub_views: c('hub_views'),
      hub_acks: c('hub_acks'),
      hub_reports: c('hub_reports'),
      hub_limits: c('hub_limits'),
      hub_mod_log: c('hub_mod_log'),
      hub_follower_sets: c('hub_follower_sets'),
      hub_follow_log: c('hub_follow_log'),
      hub_campaigns: c('hub_campaigns'),
      hub_library: c('hub_library'),
      hub_badges: c('hub_badges'),
      hub_people: c('hub_people'),
      hub_settings: c('hub_settings'),
      hub_brand: c('hub_brand'),
      creative_links: c('creative_links'),
      gif_prefs: c('gif_prefs'),
      gif_library: c('gif_library'),
      gif_reports: c('gif_reports'),
      gif_blocks: c('gif_blocks'),
      icon_collections: c('icon_collections'),
      icon_uploads: c('icon_uploads'),
      studio_designs: c('studio_designs'),
      studio_prefs: c('studio_prefs'),
      kh_items: c('kh_items'),
      kh_versions: c('kh_versions'),
      kh_marks: c('kh_marks'),
      kh_comments: c('kh_comments'),
      kh_templates: c('kh_templates'),
      kh_template_prefs: c('kh_template_prefs'),
      calendy_events: c('calendy_events'),
      calendy_prefs: c('calendy_prefs'),
      calendar_files: c('calendar_files'),
      journey_profiles: c('journey_profiles'),
      journey_habits: c('journey_habits'),
      journey_habit_days: c('journey_habit_days'),
      journey_goals: c('journey_goals'),
      journey_goal_log: c('journey_goal_log'),
      journey_events: c('journey_events'),
      journey_notes: c('journey_notes'),
      journey_focus: c('journey_focus'),
      journey_boards: c('journey_boards'),
      journey_files: c('journey_files'),
      journey_challenges: c('journey_challenges'),
      journey_circles: c('journey_circles'),
      journey_shares: c('journey_shares'),
      vault_folders: c('vault_folders'),
      vault_marks: c('vault_marks'),
      vault_activity: c('vault_activity'),
      vault_prefs: c('vault_prefs'),
    };
  }
}
