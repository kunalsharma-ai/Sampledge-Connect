import type { Db } from 'mongodb';
import { initialMigration } from './001-initial.js';
import { attachmentsMigration } from './002-attachments.js';
import { notificationsMigration } from './003-notifications.js';
import { callsMigration } from './004-calls.js';
import { meetingsMigration } from './005-meetings.js';
import { recordingsMigration } from './006-recordings.js';
import { guestsMigration } from './007-guests.js';
import { clientInboxMigration } from './009-client-inbox.js';
import { sampledgeModulesMigration } from './012-sampledge-modules.js';
import { integrationSettingsMigration } from './010-integration-settings.js';
import { bookmarksMigration } from './008-bookmarks.js';
import { scheduledMessagesMigration } from './020-scheduled-messages.js';
import { aiMigration } from './011-ai.js';
import { aiTranscriptsMigration } from './013-ai-transcripts.js';
import { billingMigration } from './021-billing.js';
import { meetingSeriesMigration } from './030-meeting-series.js';
import { launchIndexesMigration } from './031-launch-indexes.js';
import { bookingPagesMigration } from './032-booking-pages.js';
import { aiSuggestionDismissalsMigration } from './014-ai-suggestion-dismissals.js';
import { searchMigration } from './040-search.js';
import { analyticsMigration } from './041-analytics.js';
import { minutesMigration } from './050-minutes.js';
import { callBackgroundsMigration } from './042-call-backgrounds.js';
import { networkMigration } from './033-network.js';
import { networkModerationMigration } from './051-network-moderation.js';
import { platformAdminsMigration } from './052-platform-admins.js';
import { platformControlsMigration } from './053-platform-controls.js';
import { messageEditsMigration } from './060-message-edits.js';
import { supportMigration } from './054-support.js';
import { networkNotificationsMigration } from './062-network-notifications.js';
import { followRequestsMigration } from './066-follow-requests.js';
import { scanProfileMigration } from './070-scan-profile.js';
import { privateProjectsMigration } from './061-private-projects.js';
import { normalizeEmailsMigration } from './063-normalize-emails.js';
import { statusOverhaulMigration } from './064-status-overhaul.js';
import { callLogMigration } from './065-call-log.js';
import { chatSpacesMigration } from './067-chat-spaces.js';
import { insightsMigration } from './070-insights.js';
import { calendarMigration } from './070-calendar.js';
import { chatThemeImagesMigration } from './070-chat-theme-images.js';
import { postsMigration } from './071-posts.js';
import { celebrationsMigration } from './072-celebrations.js';
import { contentPolicyMigration } from './073-content-policy.js';
import { messageLifecycleMigration } from './074-message-lifecycle.js';
import { socialLoginMigration } from './074-social-login.js';
import { contactsMigration } from './074-contacts.js';
import { discoveryMigration } from './077-discovery.js';
import { entitlementsMigration } from './090-entitlements.js';
import { consoleMigration } from './091-console.js';
import { liveCalendarMigration } from './095-live-calendar.js';
import { complianceMigration } from './095-compliance.js';
import { gamesHubMigration } from './096-games-hub.js';
import { socialPublishingMigration } from './102-social-publishing.js';
import { notificationTonesMigration } from './103-notification-tones.js';
import { streaksMigration } from './103-streaks.js';
import { callRecordsMigration } from './104-call-records.js';
import { avatarStudioMigration } from './104-avatar-studio.js';
import { workHubMigration } from './096-work-hub.js';
import { workspaceAdminsMigration } from './100-workspace-admins.js';
import { storageQuotasMigration } from './101-storage-quotas.js';
import { groupChatsMigration } from './104-group-chats.js';
import { peopleSearchMigration } from './103-people-search.js';
import { profileIdentityMigration } from './105-profile-identity.js';
import { socialSphereMigration } from './106-social-sphere.js';
import { businessMigration } from './104-business.js';
import { broadcastsMigration } from './107-broadcasts.js';
import { automationMigration } from './108-automation.js';
import { campaignsMigration } from './109-campaigns.js';
import { textStudioMigration } from './110-text-studio.js';
import { knowledgeHubMigration } from './133-knowledge-hub.js';
import { signInProtectionMigration } from './134-sign-in-protection.js';
import { calendyMigration } from './134-my-calendy.js';
import { socialSideMigration } from './134-social-side.js';
import { vaultMigration } from './134-vault.js';
import { knowledgeSharingMigration } from './134-knowledge-sharing.js';
import { gameStatisticsMigration } from './135-game-statistics.js';
import { gameSharesMigration } from './136-game-shares.js';
import { featureControlMigration } from './140-feature-control.js';
import { partnersMigration } from './141-partners.js';
import { teamStatusWorkMigration } from './141-team-status-work.js';
import { partnerConversationsMigration } from './142-partner-conversations.js';
import { lookupIndexesMigration } from './134-lookup-indexes.js';
import { notificationCleanupMigration } from './141-notification-cleanup.js';
import { messageWordsMigration } from './142-message-words.js';
import { healthHistoryMigration } from './143-health-history.js';
import { healthAlertsMigration } from './144-health-alerts.js';
import { systemNoticesMigration } from './145-system-notices.js';
import { engagementMigration } from './146-engagement.js';
import { systemConfigMigration } from './146-system-config.js';
import { globalCalendarMigration } from './154-global-calendar.js';
import { streakSphereMigration } from './155-streak-sphere.js';
import { iconverseMigration } from './156-iconverse.js';
import { yourVoiceMigration } from './158-your-voice.js';
import { learningHubMigration } from './160-learning-hub.js';
import { vibeLiveMigration } from './159-vibelive.js';
import { myJourneyMigration } from './160-my-journey.js';
import { clientAppsMigration } from './161-client-apps.js';
import { appLayoutsMigration } from './162-app-layouts.js';
import { trustSafetyMigration } from './163-trust-safety.js';
import { safetyLadderMigration } from './164-safety-ladder.js';
import { recipientProtectionMigration } from './165-recipient-protection.js';
import { internalRolesMigration } from './191-internal-roles.js';
import { profileBasicsMigration } from './193-profile-basics.js';
import { savedSearchesMigration } from './194-saved-searches.js';
import { jobsMigration } from './195-jobs.js';
import { communityPostsMigration } from './196-community-posts.js';
import { supportBroadcastsMigration } from './198-support-broadcasts.js';
import { panelKnocksMigration } from './174-panel-knocks.js';
import { learningLibraryMigration } from './176-learning-library.js';
import { learningReadingMigration } from './177-learning-reading.js';
import { digitalLibraryMigration } from './178-digital-library.js';
import { panelGrievancesMigration } from './175-panel-grievances.js';
import { publicStatusesMigration } from './189-public-statuses.js';
import { rewardsPolicyMigration } from './190-rewards-policy.js';
import { rankingsMigration } from './197-rankings.js';
import { smartLinksMigration } from './199-smart-links.js';
import { rewardsBenefitsMigration } from './200-rewards-benefits.js';
import { premiumRewardsMigration } from './201-premium-rewards.js';
import { newsInMemoryMigration } from './203-news-in-memory.js';
import { greatBooksMigration } from './203-great-books.js';
import { gameChallengesMigration } from './202-game-challenges.js';
import { gameBattlesMigration } from './203-game-battles.js';
import { openCupsMigration } from './204-open-cups.js';
import { gamePartiesMigration } from './205-game-parties.js';
import { ownNewsMigration } from './206-own-news.js';
import { recruitmentMigration } from './207-recruitment.js';
import { emailKeysMigration } from './207-email-keys.js';
import { wardrobeMigration } from './214-wardrobe.js';
import { charactersMigration } from './215-characters.js';
import { playerRanksMigration } from './216-player-ranks.js';
import { gamingIdentitiesMigration } from './217-gaming-identities.js';
import { avatarGalleryMigration } from './230-avatar-gallery.js';
import { businessReachMigration } from './232-business-reach.js';
import { businessSupportMigration } from './233-business-support.js';
import { automationStudioMigration } from './234-automation-studio.js';
import { shopMigration } from './235-shop.js';
import { serviceBookingsMigration } from './236-service-bookings.js';
import { businessReportsMigration } from './237-business-reports.js';
import { loyaltyMigration } from './238-loyalty.js';
import { businessIntegrationsMigration } from './239-business-integrations.js';
import { supportTicketsMigration } from './240-support-tickets.js';
import { legalTextsMigration } from './241-legal-texts.js';
import { copyProtectionMigration } from './242-copy-protection.js';
import { siteSettingsMigration } from './243-site-settings.js';
import { connectLookMigration } from './244-connect-look.js';
import { sampledgeAccountMigration } from './245-sampledge-account.js';
import { languageUniverseMigration } from './231-language-universe.js';
import { gameMatchingMigration } from './192-game-matching.js';
import { networkRedesignMigration } from './173-network-redesign.js';
import { liveSocialMigration } from './172-live-social.js';
import { securityMigration } from './170-security.js';
import { learningSubjectsMigration } from './171-learning-subjects.js';
import { socialStudioMigration } from './171-social-studio.js';
import { panelNetworkMigration } from './171-panel-network.js';
import { creativeStudioMigration } from './163-creative-studio.js';
import { communityAnnouncementsMigration } from './165-community-announcements.js';
import { companySocialMigration } from './166-company-social.js';
import { communityInsightsMigration } from './167-community-insights.js';
import { communityEngageMigration } from './168-community-engage.js';
import { communityHubMigration } from './164-community-hub.js';
import { creativeSharingMigration } from './164-creative-sharing.js';
import { appChatsMigration } from './159-app-chats.js';
import { sampAppsMigration } from './160-samp-apps.js';
import { companyChatMigration } from './155-company-chat.js';
import { consoleControlMigration } from './153-console-control.js';
import { accountEmailMigration } from './152-account-email.js';
import { insightsHubMigration } from './150-insights-hub.js';
import { universalHierarchyMigration } from './151-universal-hierarchy.js';
import { planExpiryMigration } from './151-plan-expiry.js';
import { rewardsWalletMigration } from './111-rewards-wallet.js';
import { gameCompetitionMigration } from './113-game-competition.js';
import { sweepIndexesMigration } from './114-sweep-indexes.js';
import { sampforceOffByDefaultMigration } from './115-sampforce-off-by-default.js';
import { deleteControlsMigration } from './115-delete-controls.js';
import { applicationsMigration } from './118-applications.js';
import { gamerNamesMigration } from './117-gamer-names.js';
import { gameRoomChatMigration } from './119-game-room-chat.js';
import { callNotepadMigration } from './115-call-notepad.js';
import { brainPerformanceMigration } from './125-brain-performance.js';
import { gameTeamsMigration } from './126-game-teams.js';
import { brainPacksMigration } from './127-brain-packs.js';
import { gameTournamentsMigration } from './127-game-tournaments.js';
import { gameFameMigration } from './128-game-fame.js';
import { callEventsMigration } from './129-call-events.js';
import { loopComponentsMigration } from './130-loop-components.js';
import { gifsMigration } from './130-gifs.js';
import { avatarReactionsMigration } from './132-avatar-reactions.js';
import { messageTranslationsMigration } from './130-message-translations.js';
import { gifSafetyMigration } from './131-gif-safety.js';
import { statusExpiryMigration } from './132-status-expiry.js';
import { gameChatRanksMigration } from './112-game-chat-ranks.js';
import { safetyMigration } from './111-safety.js';

export interface Migration {
  id: string;
  up(db: Db): Promise<void>;
}

/** Ordered list. Append only; never edit a migration that has shipped. */
export const MIGRATIONS: Migration[] = [
  initialMigration,
  attachmentsMigration,
  notificationsMigration,
  callsMigration,
  meetingsMigration,
  recordingsMigration,
  guestsMigration,
  clientInboxMigration,
  integrationSettingsMigration,
  aiMigration,
  sampledgeModulesMigration,
  aiTranscriptsMigration,
  bookmarksMigration,
  scheduledMessagesMigration,
  billingMigration,
  meetingSeriesMigration,
  launchIndexesMigration,
  bookingPagesMigration,
  aiSuggestionDismissalsMigration,
  searchMigration,
  analyticsMigration,
  minutesMigration,
  callBackgroundsMigration,
  networkMigration,
  networkModerationMigration,
  platformAdminsMigration,
  platformControlsMigration,
  messageEditsMigration,
  supportMigration,
  networkNotificationsMigration,
  followRequestsMigration,
  scanProfileMigration,
  // Added together in the December 2026 release, in number order. 071 and 072 leave the
  // notification kind open (the contract validates it), so they run after 064's kind list.
  privateProjectsMigration,
  normalizeEmailsMigration,
  statusOverhaulMigration,
  callLogMigration,
  chatSpacesMigration,
  insightsMigration,
  calendarMigration,
  chatThemeImagesMigration,
  postsMigration,
  celebrationsMigration,
  contentPolicyMigration,
  messageLifecycleMigration,
  socialLoginMigration,
  contactsMigration,
  discoveryMigration,
  entitlementsMigration,
  consoleMigration,
  liveCalendarMigration,
  complianceMigration,
  gamesHubMigration,
  workHubMigration,
  workspaceAdminsMigration,
  storageQuotasMigration,
  socialPublishingMigration,
  notificationTonesMigration,
  peopleSearchMigration,
  streaksMigration,
  groupChatsMigration,
  callRecordsMigration,
  avatarStudioMigration,
  profileIdentityMigration,
  socialSphereMigration,
  businessMigration,
  broadcastsMigration,
  automationMigration,
  campaignsMigration,
  textStudioMigration,
  rewardsWalletMigration,
  gameChatRanksMigration,
  gameCompetitionMigration,
  safetyMigration,
  sweepIndexesMigration,
  sampforceOffByDefaultMigration,
  deleteControlsMigration,
  applicationsMigration,
  gamerNamesMigration,
  gameRoomChatMigration,
  callNotepadMigration,
  brainPerformanceMigration,
  gameTeamsMigration,
  brainPacksMigration,
  gameTournamentsMigration,
  gameFameMigration,
  callEventsMigration,
  loopComponentsMigration,
  gifsMigration,
  messageTranslationsMigration,
  gifSafetyMigration,
  statusExpiryMigration,
  avatarReactionsMigration,
  knowledgeHubMigration,
  signInProtectionMigration,
  calendyMigration,
  socialSideMigration,
  vaultMigration,
  knowledgeSharingMigration,
  gameStatisticsMigration,
  gameSharesMigration,
  featureControlMigration,
  partnersMigration,
  teamStatusWorkMigration,
  partnerConversationsMigration,
  lookupIndexesMigration,
  notificationCleanupMigration,
  messageWordsMigration,
  healthHistoryMigration,
  healthAlertsMigration,
  systemNoticesMigration,
  engagementMigration,
  systemConfigMigration,
  insightsHubMigration,
  // Before 153: it replaces the whole platform_settings rule, 153 adds to whatever is there.
  planExpiryMigration,
  universalHierarchyMigration,
  accountEmailMigration,
  consoleControlMigration,
  globalCalendarMigration,
  streakSphereMigration,
  iconverseMigration,
  yourVoiceMigration,
  learningHubMigration,
  myJourneyMigration,
  clientAppsMigration,
  appLayoutsMigration,
  trustSafetyMigration,
  safetyLadderMigration,
  creativeStudioMigration,
  communityHubMigration,
  creativeSharingMigration,
  recipientProtectionMigration,
  communityAnnouncementsMigration,
  companySocialMigration,
  communityInsightsMigration,
  communityEngageMigration,
  companyChatMigration,
  vibeLiveMigration,
  appChatsMigration,
  sampAppsMigration,
  securityMigration,
  learningSubjectsMigration,
  liveSocialMigration,
  socialStudioMigration,
  panelNetworkMigration,
  networkRedesignMigration,
  panelKnocksMigration,
  panelGrievancesMigration,
  learningLibraryMigration,
  learningReadingMigration,
  digitalLibraryMigration,
  publicStatusesMigration,
  rewardsPolicyMigration,
  internalRolesMigration,
  gameMatchingMigration,
  profileBasicsMigration,
  savedSearchesMigration,
  jobsMigration,
  communityPostsMigration,
  rankingsMigration,
  supportBroadcastsMigration,
  smartLinksMigration,
  rewardsBenefitsMigration,
  premiumRewardsMigration,
  newsInMemoryMigration,
  greatBooksMigration,
  gameChallengesMigration,
  gameBattlesMigration,
  openCupsMigration,
  gamePartiesMigration,
  ownNewsMigration,
  recruitmentMigration,
  emailKeysMigration,
  wardrobeMigration,
  charactersMigration,
  playerRanksMigration,
  gamingIdentitiesMigration,
  avatarGalleryMigration,
  languageUniverseMigration,
  businessReachMigration,
  businessSupportMigration,
  automationStudioMigration,
  shopMigration,
  serviceBookingsMigration,
  businessReportsMigration,
  loyaltyMigration,
  businessIntegrationsMigration,
  supportTicketsMigration,
  legalTextsMigration,
  copyProtectionMigration,
  siteSettingsMigration,
  connectLookMigration,
  sampledgeAccountMigration,
];

/**
 * Applies pending migrations in order. A lock document prevents two API
 * replicas from migrating concurrently; migrations themselves are idempotent.
 */
export async function runMigrations(
  db: Db,
  log: (msg: string) => void = () => {},
): Promise<string[]> {
  const state = db.collection<{ _id: string; appliedAt?: Date; lockedAt?: Date }>('_migrations');
  const lockId = '__lock__';
  const staleBefore = new Date(Date.now() - 5 * 60_000);
  try {
    await state.updateOne(
      { _id: lockId, $or: [{ lockedAt: { $exists: false } }, { lockedAt: { $lt: staleBefore } }] },
      { $set: { lockedAt: new Date() } },
      { upsert: true },
    );
  } catch (e) {
    if ((e as { code?: number }).code === 11000)
      throw new Error('Another process is running migrations');
    throw e;
  }
  const applied: string[] = [];
  try {
    for (const m of MIGRATIONS) {
      if (await state.findOne({ _id: m.id })) continue;
      log(`Applying migration ${m.id}`);
      await m.up(db);
      await state.insertOne({ _id: m.id, appliedAt: new Date() });
      applied.push(m.id);
    }
  } finally {
    await state.deleteOne({ _id: lockId });
  }
  return applied;
}
