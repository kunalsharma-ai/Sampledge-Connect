import { ChatbotsService } from './business/support/chatbots.service.js';
import { SupportDesk } from './business/support/support-desk.service.js';
import {
  MyShopController,
  OrdersController,
  PublicOrderController,
  PublicShopController,
  ShopController,
  ShopPaymentsController,
} from './business/shop/shop.controller.js';
import { OrdersService } from './business/shop/orders.service.js';
import { CustomersService } from './business/customers.service.js';
import {
  BookingsController,
  MyBookingsController,
  PublicBookingsController,
  PublicVisitController,
} from './business/bookings/bookings.controller.js';
import { BookingDeskService } from './business/bookings/booking-desk.service.js';
import { ServiceBookingsService } from './business/bookings/service-bookings.service.js';
import { BusinessReportsController } from './business/reports/business-reports.controller.js';
import { BusinessReportsService } from './business/reports/business-reports.service.js';
import { ReportNumbers } from './business/reports/report-numbers.service.js';
import {
  LoyaltyController,
  MyPointsController,
  PublicFeedbackController,
  PublicPointsController,
} from './business/loyalty/loyalty.controller.js';
import { BusinessApiService } from './business/integrations/business-api.service.js';
import {
  BusinessActivityInterceptor,
  BusinessActivityService,
} from './business/activity/business-activity.service.js';
import { BusinessActivityController } from './business/activity/business-activity.controller.js';
import { HelpService } from './business/tickets/help.service.js';
import {
  MyTicketController,
  PublicTicketController,
  SupportPageController,
  TicketsController,
} from './business/tickets/tickets.controller.js';
import { TicketsService } from './business/tickets/tickets.service.js';
import { EventHooks } from './business/integrations/event-hooks.service.js';
import {
  BusinessApiController,
  BusinessIntegrationsController,
  PublicBusinessPagesController,
} from './business/integrations/integrations.controller.js';
import { BusinessIntegrationsService } from './business/integrations/integrations.service.js';
import { FeedbackService } from './business/loyalty/feedback.service.js';
import { LoyaltyPoints } from './business/loyalty/loyalty-points.service.js';
import { LoyaltyService } from './business/loyalty/loyalty.service.js';
import { ShopService } from './business/shop/shop.service.js';
import { WebchatService } from './business/support/webchat.service.js';
import {
  BusinessChatLinkController,
  ChatbotsController,
  LiveSupportController,
  WebchatAdminController,
  WebchatPublicController,
} from './business/support/support.controller.js';
import { BusinessChatBus } from './business/reach/business-chat.bus.js';
import { BusinessReachService } from './business/reach/business-reach.service.js';
import { BusinessReachController } from './business/reach/business-reach.controller.js';
import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import {
  MyEntitlementsController,
  PlatformEntitlementsController,
  WorkspaceEntitlementsController,
} from './entitlements/entitlements.controller.js';
import { EntitlementsService } from './entitlements/entitlements.service.js';
import { EntitlementsAdminService } from './entitlements/entitlements-admin.service.js';
import { FeatureControlService } from './entitlements/feature-control.service.js';
import { AllocationHistory } from './entitlements/allocation-history.service.js';
import { AccountManagementService } from './workspace-admins/account-management.service.js';
import { EntitlementsInterceptor } from './entitlements/entitlements.interceptor.js';
import { PlatformDirectoryController } from './platform/directory.controller.js';
import { PlatformDirectoryService } from './platform/directory.service.js';
import { APP_CONFIG, type AppConfig } from './config/config.js';
import { ApiExceptionFilter } from './common/errors.js';
import { DatabaseModule } from './database/database.module.js';
import { RedisModule } from './redis/redis.module.js';
import { AuditService } from './audit/audit.service.js';
import { RecordingsController } from './recordings/recordings.controller.js';
import { CallRecordsController } from './call-records/call-records.controller.js';
import { CallRecordsService } from './call-records/call-records.service.js';
import { CallTranscriptsService } from './call-records/call-transcripts.service.js';
import { CallNotesService } from './call-records/call-notes.service.js';
import { CallTextVault } from './call-records/call-text-vault.js';
import { RecordingsService } from './recordings/recordings.service.js';
import { TokenService } from './auth/token.service.js';
import { SessionService } from './auth/session.service.js';
import { MfaService } from './auth/mfa.service.js';
import { SignInAlertsService } from './auth/sign-in-alerts.service.js';
import { SignInHistoryService } from './auth/sign-in-history.service.js';
import { AuthService } from './auth/auth.service.js';
import { AuthController } from './auth/auth.controller.js';
import { PasswordResetService } from './auth/password-reset.service.js';
import { SsoController } from './auth/sso.controller.js';
import { SsoService } from './auth/sso.service.js';
import {
  MyIdentitiesController,
  PlatformSocialController,
  SampledgeAuthController,
  SocialAuthController,
} from './auth/social.controller.js';
import { SampledgeAccounts } from './auth/sampledge-accounts.service.js';
import { SocialService } from './auth/social.service.js';
import { SocialProviderDirectory } from './auth/social-providers.js';
import {
  BillingController,
  PlatformBillingController,
  PublicPlansController,
} from './billing/billing.controller.js';
import { PlanCatalogue } from './billing/plan-catalogue.service.js';
import { BillingService } from './billing/billing.service.js';
import { BrandingController } from './branding/branding.controller.js';
import { BrandingService } from './branding/branding.service.js';
import { AdminController } from './admin/admin.controller.js';
import { AdminService } from './admin/admin.service.js';
import { PlatformAdmins } from './platform/platform-admins.js';
import { PermissionPolicy } from './platform/permission-policy.service.js';
import { PlatformControlService } from './platform/platform-control.service.js';
import { PlatformAudit } from './platform/platform-audit.service.js';
import { PlatformService } from './platform/platform.service.js';
import { PlatformAdminsService } from './platform/platform-admins.service.js';
import {
  ConsoleControlController,
  PreviewController,
} from './platform/console-control.controller.js';
import { ConsoleOrgService } from './platform/console-org.service.js';
import { ConsoleOverviewService } from './platform/console-overview.service.js';
import { PreviewService } from './platform/preview.service.js';
import { PreviewGate } from './auth/preview-gate.js';
import { PlatformController } from './platform/platform.controller.js';
import { MasterActing } from './master/master-acting.service.js';
import { MasterCommands } from './master/master-commands.service.js';
import { MasterEmail } from './master/master-email.service.js';
import { MasterLaunch } from './master/master-launch.service.js';
import { MasterOpenController } from './master/master-open.controller.js';
import { MasterController } from './master/master.controller.js';
import { MasterOidc } from './master/master-oidc.service.js';
import { MasterOperators } from './master/master-operators.js';
import { MasterSections } from './master/master-sections.service.js';
import { MasterService } from './master/master.service.js';
import { MasterControls } from './master/master-controls.service.js';
import { MasterPlans } from './master/master-plans.service.js';
import { MasterIdentity } from './master/master-identity.service.js';
import { MasterTrial } from './master/master-trial.service.js';
import { ConsoleSetupController } from './platform/console-setup.controller.js';
import { ConsoleSetupService } from './platform/console-setup.service.js';
import { OrgPurgeWorker } from './platform/org-purge.worker.js';
import { DirectoryController } from './directory/directory.controller.js';
import { AvatarsController, ProfileController } from './directory/profile.controller.js';
import { CharactersController } from './directory/characters.controller.js';
import { LookController } from './directory/look.controller.js';
import { LookService } from './directory/look.service.js';
import { RichProfileController } from './directory/rich-profile.controller.js';
import {
  ProfileIdentityController,
  ProfileOptionsAdminController,
} from './directory/profile-identity.controller.js';
import { ProfileIdentityService } from './directory/profile-identity.service.js';
import { ContactsController } from './contacts/contacts.controller.js';
import { ContactsService } from './contacts/contacts.service.js';
import { AppearanceController } from './directory/appearance.controller.js';
import { LanguageController } from './directory/language.controller.js';
import { ShortcutsController } from './directory/shortcuts.controller.js';
import { AppLinksService } from './conversations/app-links.service.js';
import { ConversationsService } from './conversations/conversations.service.js';
import { ConversationDeleteService } from './conversations/conversation-delete.service.js';
import {
  ConversationsController,
  GroupInvitesController,
  MessagesController,
} from './conversations/conversations.controller.js';
import { MessagesService } from './messages/messages.service.js';
import {
  MessageEditingController,
  MessageEditingService,
} from './messages/message-editing.service.js';
import { SyncService } from './sync/sync.service.js';
import { SyncController } from './sync/sync.controller.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import {
  ScanCardController,
  ScanController,
  ScanPublicController,
  ScannedCardsController,
} from './scan-profile/scan-profile.controller.js';
import { ScanProfileService } from './scan-profile/scan-profile.service.js';
import { ScanInsightsBridge } from './scan-profile/scan-insights.js';
import { RealtimeGateway } from './realtime/realtime.gateway.js';
import { HealthController } from './health/health.controller.js';
import { ClientErrorsController } from './health/client-errors.controller.js';
import { HealthAlertsService } from './health/health-alerts.service.js';
import { AppSwitches } from './system/app-switches.service.js';
import { MaintenanceService } from './system/maintenance.service.js';
import { PlanExpiryService } from './plan-expiry/plan-expiry.service.js';
import { PlanExpiryWorker } from './plan-expiry/plan-expiry.worker.js';
import {
  PlanExpiryController,
  PlatformPlanExpiryController,
} from './plan-expiry/plan-expiry.controller.js';
import { SystemController } from './system/system.controller.js';
import { SystemNoticesService } from './system/system-notices.service.js';
import { SystemConfigController } from './system/system-config.controller.js';
import { SystemConfigService } from './system/system-config.service.js';
import { HealthHistoryService } from './health/health-history.service.js';
import { Metrics } from './health/metrics.js';
import { AttachmentsController } from './attachments/attachments.controller.js';
import { AttachmentsService } from './attachments/attachments.service.js';
import { FILE_STORAGE, GridFsStorage } from './attachments/file-storage.js';
import { DiskStorage, filesDir } from './attachments/disk-storage.js';
import { COMPLIANCE_CONTROLLERS, COMPLIANCE_PROVIDERS } from './compliance/index.js';
import { STORAGE_CONTROLLERS, STORAGE_PROVIDERS } from './storage/index.js';
import {
  PlatformLimitsController,
  PlatformPeopleController,
  RolePermissionsController,
  SuperAdminsController,
  WorkspacePeopleController,
  WorkspaceAccessController,
} from './workspace-admins/workspace-admins.controller.js';
import { WorkspaceAdminsService } from './workspace-admins/workspace-admins.service.js';
import { WorkspaceLimitsService } from './workspace-admins/workspace-limits.service.js';
import {
  IntegrationHubController,
  PlatformIntegrationHealthController,
  MemberGroupsController,
  MyIntegrationsController,
} from './integration-hub/integration-hub.controller.js';
import { IntegrationHubService } from './integration-hub/integration-hub.service.js';
import { IntegrationAccessService } from './integration-hub/integration-access.service.js';
import {
  ApplicationsAdminController,
  MyApplicationsController,
  OidcController,
  OidcRequestsController,
} from './applications/applications.controller.js';
import { ApplicationsService } from './applications/applications.service.js';
import { OneClickService } from './applications/one-click.service.js';
import { OidcService } from './applications/oidc.service.js';
import { NextcloudIntegration } from './attachments/nextcloud-integration.js';
import { RoutingStorage } from './attachments/routing-storage.js';
import { IntegrationSettingsService } from './integration-settings/integration-settings.service.js';
import { MONGO_DB } from './database/database.module.js';
import { NotificationsController } from './notifications/notifications.controller.js';
import {
  NotificationPrefsController,
  NotificationTonesController,
} from './notifications/notification-prefs.controller.js';
import { NotificationsService } from './notifications/notifications.service.js';
import { PushController, PushRenewController } from './push/push.controller.js';
import { PushProviders } from './push/push-provider.js';
import { IntegrationSettingsModule } from './integration-settings/integration-settings.module.js';
import {
  PlatformIntegrationsController,
  TenantIntegrationsController,
} from './integration-settings/integration-settings.controller.js';
import { BookmarksController } from './bookmarks/bookmarks.controller.js';
import { LinkPreviewsController } from './link-previews/link-previews.controller.js';
import { LinkPreviewsService } from './link-previews/link-previews.service.js';
import { MessageLifecycleService } from './messages/message-lifecycle.service.js';
import {
  RecentlyDeletedController,
  TemporaryMessagesController,
} from './messages/message-lifecycle.controller.js';
import { TemporaryMessagesService } from './messages/temporary-messages.service.js';
import { BookmarksService } from './bookmarks/bookmarks.service.js';
import { SupportController } from './support/support.controller.js';
import { SupportService } from './support/support.service.js';
import {
  VoiceController,
  VoiceDeskController,
  VoicePlatformController,
} from './voice/voice.controller.js';
import {
  LiveAroundController,
  LiveConsoleController,
  LiveController,
  LiveReplayFileController,
} from './live/live.controller.js';
import { LiveActivitiesService } from './live/live-activities.service.js';
import { LiveChatService } from './live/live-chat.service.js';
import { LiveConsoleService } from './live/live-console.service.js';
import { LiveEventsService } from './live/live-events.service.js';
import { LiveInsightsService } from './live/live-insights.service.js';
import { LiveRecordingsService } from './live/live-recordings.service.js';
import { LiveRoomsService } from './live/live-rooms.service.js';
import { LiveStageService } from './live/live-stage.service.js';
import { LiveDoorService } from './live/live-door.service.js';
import { LiveService } from './live/live.service.js';
import { LiveSettingsService } from './live/live-settings.service.js';
import { VoiceDeskService } from './voice/voice-desk.service.js';
import { VoiceIdeasService } from './voice/voice-ideas.service.js';
import { VoiceService } from './voice/voice.service.js';
import { VoiceSettingsService } from './voice/voice-settings.service.js';
import { SearchController } from './search/search.controller.js';
import { SearchService } from './search/search.service.js';
import { FilesController, FilesService } from './files/files.controller.js';
import { FileSharingController, FileSharingService } from './files/file-sharing.service.js';
import { AnalyticsController, AnalyticsService } from './analytics/analytics.controller.js';
import { ChatThemesController, ChatThemesService } from './chat-themes/chat-themes.controller.js';
import { ZoneThemesController, ZoneThemesService } from './zone-themes/zone-themes.controller.js';
import { ChatSettingsService } from './messages/chat-settings.service.js';
import { GroupsService } from './conversations/groups.service.js';
import { GamesController } from './games/games.controller.js';
import { GamesService } from './games/games.service.js';
import { LoopController } from './loop/loop.controller.js';
import { LoopService } from './loop/loop.service.js';
import {
  GameGuestLinksController,
  GameGuestsController,
} from './games-hub/game-guests.controller.js';
import {
  GameSharePublicController,
  GameSharesController,
} from './games-hub/game-shares.controller.js';
import { GameSharesService } from './games-hub/game-shares.service.js';
import { GameGuestsService } from './games-hub/game-guests.service.js';
import { GameMatchController } from './games-hub/game-match.controller.js';
import { GameBattleService } from './games-hub/game-battle.service.js';
import { GameMatchService } from './games-hub/game-match.service.js';
import { GameChallengeService } from './games-hub/game-challenge.service.js';
import { GamePartyService } from './games-hub/game-party.service.js';
import { GameLiveService } from './games-hub/game-live.service.js';
import { GameWatchService } from './games-hub/game-watch.service.js';
import { GamingProfileService } from './games-hub/gaming-profile.service.js';
import { GamingIdentityService } from './games-hub/gaming-identity.service.js';
import { PlayerBoardsService } from './games-hub/player-boards.service.js';
import { MatchOnline } from './games-hub/match-online.js';
import { MatchPeople } from './games-hub/match-people.js';
import { GamesHubController } from './games-hub/games-hub.controller.js';
import { BrainArenaController, BrainArenaService } from './brain-arena/brain-arena.service.js';
import { BrainPacksController, BrainPacksService } from './brain-arena/brain-packs.service.js';
import { GamesHubService } from './games-hub/games-hub.service.js';
import { PlayerRanksService } from './games-hub/player-ranks.service.js';
import { CompetitionService } from './games-hub/competition.service.js';
import { MissionsService } from './games-hub/missions.service.js';
import { TeamsService } from './games-hub/teams.service.js';
import { TournamentsService } from './games-hub/tournaments.service.js';
import { OpenCupsService } from './games-hub/open-cups.service.js';
import { FameService } from './games-hub/fame.service.js';
import { GamesControlService } from './games-hub/control.service.js';
import { GameRewardsController, GameRewardsService } from './games-hub/game-rewards.service.js';
import { GameRanksService } from './games-hub/game-ranks.service.js';
import { BrainPerformanceController } from './brain-performance/brain-performance.controller.js';
import { BrainPerformanceService } from './brain-performance/brain-performance.service.js';
import { SocialSphereController } from './social-sphere/social-sphere.controller.js';
import { SocialSphereService } from './social-sphere/social-sphere.service.js';
import { RewardsController, StreaksController } from './streaks/streaks.controller.js';
import { RewardsService } from './streaks/rewards.service.js';
import {
  BusinessAccessController,
  BusinessMeController,
  BusinessProfileController,
  ConsoleBusinessController,
  CrmController,
} from './business/business.controller.js';
import { BusinessAccessService } from './business/business-access.service.js';
import { BusinessProfileService } from './business/business-profile.service.js';
import { BusinessGuard } from './business/business.guard.js';
import { CrmService } from './business/crm.service.js';
import { CrmToolsService } from './business/crm-tools.service.js';
import {
  BroadcastsController,
  MarketingPublicController,
} from './business/marketing/marketing.controller.js';
import { MarketingService } from './business/marketing/marketing.service.js';
import { MarketingSender } from './business/marketing/marketing.sender.js';
import { AutomationBus } from './business/marketing/automation.bus.js';
import { AutomationSubjects } from './business/marketing/automation.subjects.js';
import { AutomationEngine } from './business/marketing/automation.engine.js';
import { AutomationService } from './business/marketing/automation.service.js';
import { AutomationController } from './business/marketing/automation.controller.js';
import { CampaignsService } from './business/marketing/campaigns.service.js';
import {
  CampaignsController,
  TrackedLinkPublicController,
} from './business/marketing/campaigns.controller.js';
import { StreaksService } from './streaks/streaks.service.js';
import { StreakPeople } from './streaks/people.service.js';
import { StreakSocialService } from './streaks/social.service.js';
import { SphereController } from './streaks/social.controller.js';
import { EngagementService } from './streaks/engagement.service.js';
import {
  EngagementAdminController,
  EngagementAdminService,
} from './streaks/engagement-admin.service.js';
import { AvatarStudioController } from './avatar-studio/avatar-studio.controller.js';
import { AvatarStudioService } from './avatar-studio/avatar-studio.service.js';
import {
  AvatarSharePublicController,
  ShownAvatarsController,
} from './avatar-studio/shown-avatars.controller.js';
import { ShownAvatarsService } from './avatar-studio/shown-avatars.service.js';
import { ProfileCompletionService } from './directory/profile-completion.service.js';
import { IconsController } from './icons/icons.controller.js';
import { IconsService } from './icons/icons.service.js';
import { TextStudioController } from './text-studio/text-studio.controller.js';
import { TextStudioService } from './text-studio/text-studio.service.js';
import { KnowledgeVoiceService } from './knowledge/knowledge-voice.service.js';
import { KnowledgeController } from './knowledge/knowledge.controller.js';
import { KnowledgeService } from './knowledge/knowledge.service.js';
import { KnowledgeJobs } from './knowledge/knowledge.jobs.js';
import { KnowledgeAccess } from './knowledge/knowledge-access.js';
import { KnowledgeExportService } from './knowledge/knowledge-export.service.js';
import { KnowledgeSharingService } from './knowledge/knowledge-sharing.service.js';
import { LearningAdminController, LearningController } from './learning/learning.controller.js';
import { LearningConsoleService } from './learning/learning-console.service.js';
import { LearningService } from './learning/learning.service.js';
import {
  DigitalLibraryController,
  LearnBookPicturesController,
} from './learning/digital-library.controller.js';
import { DigitalLibraryService } from './learning/digital-library.service.js';
import { LearnBookDeskService } from './learning/book-desk.service.js';
import { LearnBookArtService } from './learning/book-art.service.js';
import { LearnBookImport } from './learning/book-import.service.js';
import { LearnBooksService } from './learning/books.service.js';
import {
  LearnLibraryAdminController,
  LearnLibraryController,
  LearnPicturesController,
  LearnEarthController,
  LearnEarthPicturesController,
} from './learning/library.controller.js';
import { LearnReadService } from './learning/read.service.js';
import { LearnEarthService } from './learning/earth.service.js';
import { LearnNewsService } from './learning/news.service.js';
import {
  ReadyLinesAdminController,
  ReadyLinesController,
} from './ready-lines/ready-lines.controller.js';
import {
  LegalTextsAdminController,
  LegalTextsController,
} from './legal-texts/legal-texts.controller.js';
import { SiteAdminController, SiteController } from './site/site.controller.js';
import { SiteService } from './site/site.service.js';
import { LegalTextsService } from './legal-texts/legal-texts.service.js';
import { ReadyLinesService } from './ready-lines/ready-lines.service.js';
import { RequestGreetingsService } from './ready-lines/request-greetings.service.js';
import {
  LanguageAudioController,
  LanguageDeskController,
  LanguagesController,
} from './learning/languages/languages.controller.js';
import { LanguageDeskService } from './learning/languages/language-desk.service.js';
import { LanguageLearnService } from './learning/languages/language-learn.service.js';
import { LanguageStore } from './learning/languages/language-store.service.js';
import { OwnNewsController } from './learning/own-news.controller.js';
import { OwnNewsService } from './learning/own-news.service.js';
import { CalendyController, SeasonsAdminController } from './calendy/calendy.controller.js';
import { CalendyService } from './calendy/calendy.service.js';
import { SeasonsService } from './calendy/seasons.service.js';
import {
  GlobalCalendarAdminController,
  CalendarFilesController,
  PublicWorldEventController,
  WorldEventsController,
} from './calendy/world-events.controller.js';
import { CalendarFilesService } from './calendy/calendar-files.service.js';
import { CalendarMail } from './calendy/calendar-mail.js';
import { CalendarPolicyService } from './calendy/calendar-policy.service.js';
import { HolidaysService } from './calendy/holidays.service.js';
import { WorldEventsService } from './calendy/world-events.service.js';
import { WorldJobs } from './calendy/world-jobs.service.js';
import { JourneyFiles } from './journey/journey-files.service.js';
import { JourneyJobs } from './journey/journey-jobs.service.js';
import { JourneyPolicyService } from './journey/journey-policy.service.js';
import { JourneyReports } from './journey/journey-reports.service.js';
import { JourneySocial } from './journey/journey-social.service.js';
import { JourneyStore } from './journey/journey-store.js';
import {
  JourneyAdminController,
  JourneyController,
  JourneySocialController,
} from './journey/journey.controller.js';
import { JourneyService } from './journey/journey.service.js';
import { WorldModerationService } from './calendy/world-moderation.service.js';
import { WorldNotices } from './calendy/world-notices.service.js';
import { VaultController } from './vault/vault.controller.js';
import { VaultService } from './vault/vault.service.js';
import { VaultJobs } from './vault/vault.jobs.js';
import {
  SocialPublishingCallbackController,
  SocialPublishingController,
} from './social-publishing/social-publishing.controller.js';
import { SocialLibraryService } from './social-publishing/social-library.service.js';
import { SocialPublishingService } from './social-publishing/social-publishing.service.js';
import { GreetingsController, GreetingsService } from './greetings/greetings.controller.js';
import { CreativeController } from './creative/creative.controller.js';
import { CreativeService } from './creative/creative.service.js';
import { HubChannelsService } from './community-hub/hub-channels.service.js';
import { HubCommentsService } from './community-hub/hub-comments.service.js';
import { HubPostsService } from './community-hub/hub-posts.service.js';
import { HubReportsService } from './community-hub/hub-reports.service.js';
import { HubController } from './community-hub/hub.controller.js';
import { HubGuardService } from './community-hub/hub-guard.service.js';
import { HubCampaignsService } from './community-hub/hub-campaigns.service.js';
import { HubInsightsService } from './community-hub/hub-insights.service.js';
import { HubLibraryService } from './community-hub/hub-library.service.js';
import { HubRecognitionService } from './community-hub/hub-recognition.service.js';
import { HubSearchService } from './community-hub/hub-search.service.js';
import {
  CompanySocialController,
  HubBrandController,
} from './community-hub/company-social.controller.js';
import { CompanySocialService } from './community-hub/company-social.service.js';
import { CreativeLibraryAdminController } from './creative/creative-library.controller.js';
import { CreativeLibraryService } from './creative/creative-library.service.js';
import { CreativeLinksService } from './creative/creative-links.service.js';
import { GifsController } from './gifs/gifs.controller.js';
import { GifsService } from './gifs/gifs.service.js';
import { CelebrationsController } from './celebrations/celebrations.controller.js';
import { CelebrationsService } from './celebrations/celebrations.service.js';
import { AchievementsService } from './celebrations/achievements.service.js';
import { StatusController } from './directory/status.controller.js';
import { ScheduledMessagesController } from './scheduled/scheduled-messages.controller.js';
import { ChatSpacesController } from './chat-spaces/chat-spaces.controller.js';
import { ChatSpacesService } from './chat-spaces/chat-spaces.service.js';
import { ScheduledMessagesService } from './scheduled/scheduled-messages.service.js';
import { CallsController } from './calls/calls.controller.js';
import { JitsiBrandingController } from './calls/jitsi-branding.controller.js';
import { CallsService } from './calls/calls.service.js';
import { CallLogService } from './calls/call-log.service.js';
import { MeetingsController } from './meetings/meetings.controller.js';
import { GuestsController } from './meetings/guests.controller.js';
import {
  GuestLinkPublicController,
  MeetingGuestLinkController,
} from './meetings/guest-links.controller.js';
import { GuestLinksService } from './meetings/guest-links.service.js';
import {
  BookingPagesController,
  PublicBookingController,
  BookingProfileController,
  BookingFilesController,
} from './meetings/booking.controller.js';
import {
  CalendarAdminController,
  CalendarKeyGuard,
  SampforceCalendarController,
  ScheduleController,
} from './calendar/calendar.controller.js';
import { CalendarBus } from './calendar/calendar-bus.js';
import { CalendarFeedsService } from './calendar/calendar-feeds.service.js';
import { CalendarService } from './calendar/calendar.service.js';
import { SampforceSyncService } from './calendar/sampforce-sync.service.js';
import { BookingService } from './meetings/booking.service.js';
import { CaptionsService } from './calls/captions.service.js';
import { CallBackgroundsController } from './calls/call-backgrounds.controller.js';
import { CallBackgroundsService } from './calls/call-backgrounds.service.js';
import { CallSettingsController } from './calls/call-settings.controller.js';
import { CallDiagnosticsService } from './calls/call-diagnostics.service.js';
import { GuestsService } from './meetings/guests.service.js';
import { MailerService } from './mail/mailer.service.js';
import { AccountMailService } from './mail/account-mail.service.js';
import { EmailAdminService } from './mail/email-admin.service.js';
import { EmailAdminController } from './mail/email-admin.controller.js';
import { InvitationsService } from './invitations/invitations.service.js';
import {
  InvitationLinkController,
  InvitationsController,
  PlatformInvitationsController,
} from './invitations/invitations.controller.js';
import { MeetingsService } from './meetings/meetings.service.js';
import {
  ConnectorsController,
  ConnectorWebhooksController,
} from './connectors/connectors.controller.js';
import { ConnectorsService } from './connectors/connectors.service.js';
import { WebhookService } from './connectors/webhook.service.js';
import { CredentialVault } from './connectors/credential-vault.js';
import { ConnectorHttp } from './connectors/transport.js';
import { InboxController } from './client-inbox/inbox.controller.js';
import { InboxService } from './client-inbox/inbox.service.js';
import { InboxAdminService } from './client-inbox/inbox-admin.service.js';
import { InboxAccess } from './client-inbox/inbox-events.js';
import { OutboundWorker } from './client-inbox/outbound.worker.js';
import { OutboxSignal } from './client-inbox/outbox-signal.js';
import { LINKED_RECORD_RESOLVER } from './client-inbox/linked-records.js';
import { ModuleRecordsResolver } from './client-inbox/records-resolver.js';
import { WorkStore } from './integrations/collections.js';
import { ModuleSettingsService } from './integrations/module-settings.service.js';
import { RecordsService } from './integrations/records.service.js';
import { WebhooksService } from './integrations/webhooks.service.js';
import { ModuleActionsService } from './integrations/module-actions.service.js';
import { ModuleEventsService } from './integrations/module-events.service.js';
import { ModuleKeyGuard, ModuleKeysService } from './integrations/module-keys.service.js';
import { IntegrationApiController } from './integrations/integration-api.controller.js';
import {
  EmbedOriginsController,
  PartnerCircleController,
  SampAppLogoController,
  SampAppsConsoleController,
  SampAppsController,
  LaunchController,
  PartnerApiController,
  PartnerConsoleController,
  PartnerKeyGuard,
} from './partner/partner.controller.js';
import {
  ClientAppFrameController,
  ClientAppsConsoleController,
  ClientAppSignInController,
} from './client-apps/client-apps.controller.js';
import { ClientAppsService } from './client-apps/client-apps.service.js';
import { PanelAccess } from './panel-network/panel-access.js';
import {
  MadpKeyGuard,
  MyConnectController,
  PanelLaunchController,
  PanelNewsController,
  PanelNetworkAdminController,
} from './panel-network/panel-network.controller.js';
import { MadpLinkController } from './panel-network/madp-link.controller.js';
import { MadpLinkService } from './panel-network/madp-link.service.js';
import { PanelAlertsService } from './panel-network/panel-alerts.service.js';
import { PanelNetworkService } from './panel-network/panel-network.service.js';
import { NetworkSettingsService } from './network/network-settings.service.js';
import { LiveNowService } from './network/live-now.service.js';
import { PeopleDirectoryService } from './network/people-directory.service.js';
import { PanelSecurityController } from './panel-network/panel-security.controller.js';
import { PanelOversightService } from './panel-network/panel-oversight.service.js';
import {
  ConnectPeopleController,
  PanelOversightController,
} from './panel-network/panel-oversight.controller.js';
import {
  ConnectSupportController,
  PanelSupportAdminController,
  PanelBroadcastAdminController,
  PanelGrievanceAdminController,
  ConnectGrievanceController,
} from './panel-network/panel-support.controller.js';
import { PanelGrievanceService } from './panel-network/panel-grievance.service.js';
import { PanelBroadcastService } from './panel-network/panel-broadcast.service.js';
import { PanelSupportService } from './panel-network/panel-support.service.js';
import { PanelStore } from './panel-network/panel-store.js';
import { SampAppsService } from './partner/samp-apps.service.js';
import { AppLayoutsService } from './partner/app-layouts.service.js';
import {
  AppLayoutsConsoleController,
  MyAppLayoutController,
} from './partner/app-layouts.controller.js';
import { PartnerSafetyService } from './partner/partner-safety.service.js';
import { PartnerService } from './partner/partner.service.js';
import { CompanyDoublesService } from './partner/company-doubles.service.js';
import { WorkplaceService } from './partner/workplace.service.js';
import { PartnerSupportService } from './partner/partner-support.service.js';
import { IntegrationsController } from './integrations/integrations.controller.js';
import { TasksService } from './work/tasks.service.js';
import { ApprovalsService } from './work/approvals.service.js';
import { ProjectsService } from './work/projects.service.js';
import { WorkController } from './work/work.controller.js';
import { BoardsService } from './work/boards.service.js';
import { WorkCardsService } from './work/work-cards.service.js';
import { WorkActivityService } from './work/work-activity.service.js';
import { WorkReportService } from './work/work-report.service.js';
import { WorkRemindersService } from './work/work-reminders.service.js';
import { AiController } from './ai/ai.controller.js';
import { AiService } from './ai/ai.service.js';
import { AiIntegration } from './ai/ai-integration.js';
import { TranslationService } from './translation/translation.service.js';
import {
  TranslationController,
  TranslationPrefsController,
} from './translation/translation.controller.js';
import { TranscriptsService } from './ai/transcripts.service.js';
import { AI_SETTINGS_SOURCE, SwappableSettingsSource } from './ai/settings.js';
import { MinutesController } from './minutes/minutes.controller.js';
import { MinutesService } from './minutes/minutes.service.js';
import type { Db } from 'mongodb';
import { NetworkTenant } from './network/network-tenant.js';
import { EmailKeys } from './network/email-keys.service.js';
import { AccountMerge } from './network/account-merge.service.js';
import { LinkedIdentity } from './network/linked-identity.js';
import { PresenceService } from './presence/presence.service.js';
import { CallReachService } from './calls/call-reach.service.js';
import { TeamStatusService } from './team-status/team-status.service.js';
import { TeamStatusController } from './team-status/team-status.controller.js';
import { PresenceController } from './presence/presence.controller.js';
import { NetworkPolicyService } from './network/network-policy.service.js';
import { NetworkGate } from './network/network-gate.js';
import { ContactRules } from './network/contact-rules.js';
import { NetworkRules } from './network/network-rules.js';
import { NetworkService } from './network/network.service.js';
import { InsightsService } from './insights/insights.service.js';
import { InsightsController } from './insights/insights.controller.js';
import { InsightsHubController } from './insights/hub.controller.js';
import { InsightsHubService } from './insights/hub.service.js';
import { ActivityFactsService } from './insights/activity-facts.service.js';
import { ChatDaysService } from './insights/chat-days.service.js';
import { ProgressFactsService } from './insights/progress-facts.service.js';
import { SocialFactsService } from './insights/social-facts.service.js';
import { HomeSummaryController, HomeSummaryService } from './insights/home.controller.js';
import { MySpaceController, MySpaceService } from './insights/myspace.controller.js';
import { PostsService } from './posts/posts.service.js';
import { PostsController } from './posts/posts.controller.js';
import { ContentPolicyController } from './posts/content-policy.controller.js';
import {
  SafetyConsoleController,
  SafetyController,
  SafetyPortalController,
} from './safety/safety.controller.js';
import { SafetyService } from './safety/safety.service.js';
import { MediaScreener } from './safety/media/media-screener.service.js';
import { Antivirus } from './security/antivirus.service.js';
import { Incidents } from './security/incidents.service.js';
import { Reputation } from './security/reputation.service.js';
import { SecurityAdmin } from './security/security-admin.service.js';
import { SecurityConsoleController, SecurityController } from './security/security.controller.js';
import { SecurityGate } from './security/security-gate.service.js';
import { SecurityInterceptor } from './security/security.interceptor.js';
import { SecurityJobs } from './security/security-jobs.service.js';
import { SecuritySettings } from './security/security-settings.service.js';
import { SafetyInterceptor } from './safety/safety.interceptor.js';
import { SafetyAdminService } from './safety/safety-admin.service.js';
import { SafetyGate } from './safety/gate.js';
import { SafetyAppeals } from './safety/safety-appeals.service.js';
import { SafetyNotices } from './safety/safety-notices.service.js';
import { AccountStatusService } from './safety/account-status.service.js';
import { SafetyProtectionService } from './safety/safety-protection.service.js';
import { SafetyReports } from './safety/safety-reports.service.js';
import { ContentPolicyService } from './posts/content-policy.service.js';
import { ModerationService } from './network/moderation.service.js';
import { DiscoveryIndexer } from './network/discovery-index.js';
import { DiscoveryService } from './network/discovery.service.js';
import { ProspectsService } from './network/prospects.service.js';
import { RecentSearchesService } from './network/recent-searches.service.js';
import { SavedSearchesService } from './network/saved-searches.service.js';
import { JobsAdminController, JobLogosController, JobsController } from './jobs/jobs.controller.js';
import { JobApplicationsService } from './jobs/job-applications.service.js';
import { JobCommentsService } from './jobs/job-comments.service.js';
import { JobCompaniesService } from './jobs/job-companies.service.js';
import { RankingScores } from './rankings/ranking-scores.js';
import { RankingsController } from './rankings/rankings.controller.js';
import { RankingsService } from './rankings/rankings.service.js';
import { JobsService } from './jobs/jobs.service.js';
import {
  CommunityPostMediaController,
  CommunityPostsAdminController,
  CommunityPostsController,
} from './community-posts/community-posts.controller.js';
import { CommunityPostsService } from './community-posts/community-posts.service.js';
import {
  BenefitsAdminController,
  BenefitsController,
  BenefitsOpenController,
} from './benefits/benefits.controller.js';
import { BenefitsAdminService } from './benefits/benefits-admin.service.js';
import { BenefitsService } from './benefits/benefits.service.js';
import { StatusService } from './network/status.service.js';
import { SocialAccounts } from './network/social-accounts.service.js';
import { CommunitiesService } from './network/communities.service.js';
import { SocialSideService } from './network/social-side.service.js';
import {
  NetworkAdminController,
  NetworkController,
  NetworkModerationController,
  NetworkPublicController,
} from './network/network.controller.js';

@Module({})
export class AppModule {
  static forRoot(cfg: AppConfig): DynamicModule {
    const configModule: DynamicModule = {
      module: class ConfigModule {},
      global: true,
      providers: [{ provide: APP_CONFIG, useValue: cfg }],
      exports: [APP_CONFIG],
    };
    return {
      module: AppModule,
      imports: [
        configModule,
        DatabaseModule,
        RedisModule,
        RealtimeModule,
        IntegrationSettingsModule,
      ],
      controllers: [
        TenantIntegrationsController,
        PlatformIntegrationsController,
        AuthController,
        SsoController,
        SampledgeAuthController,
        SocialAuthController,
        MyIdentitiesController,
        PlatformSocialController,
        BillingController,
        PublicPlansController,
        PlatformBillingController,
        BrandingController,
        AdminController,
        RecordingsController,
        CallRecordsController,
        DirectoryController,
        ProfileController,
        RichProfileController,
        LookController,
        CharactersController,
        ShownAvatarsController,
        AvatarSharePublicController,
        ProfileIdentityController,
        JobLogosController,
        JobsController,
        RankingsController,
        JobsAdminController,
        CommunityPostMediaController,
        CommunityPostsController,
        CommunityPostsAdminController,
        BenefitsOpenController,
        BenefitsController,
        BenefitsAdminController,
        ContactsController,
        AppearanceController,
        LanguageController,
        ShortcutsController,
        TranslationController,
        TranslationPrefsController,
        AvatarsController,
        ScanCardController,
        ScannedCardsController,
        ScanController,
        ScanPublicController,
        ConversationsController,
        GroupInvitesController,
        MessagesController,
        RecentlyDeletedController,
        TemporaryMessagesController,
        MessageEditingController,
        SyncController,
        HealthController,
        ClientErrorsController,
        SystemController,
        SystemConfigController,
        AttachmentsController,
        NotificationsController,
        NotificationPrefsController,
        NotificationTonesController,
        PushController,
        PushRenewController,
        BookmarksController,
        LinkPreviewsController,
        SupportController,
        LiveAroundController,
        LiveController,
        LiveReplayFileController,
        LiveConsoleController,
        VoiceController,
        VoiceDeskController,
        VoicePlatformController,
        SearchController,
        FilesController,
        FileSharingController,
        AnalyticsController,
        ChatThemesController,
        ZoneThemesController,
        GreetingsController,
        CreativeController,
        CompanySocialController,
        HubBrandController,
        HubController,
        GifsController,
        GamesController,
        LoopController,
        BrainPerformanceController,
        // Before the hub: /v1/games/match/... is its own.
        GameMatchController,
        GamesHubController,
        GameGuestLinksController,
        GameGuestsController,
        GameSharesController,
        GameSharePublicController,
        BrainArenaController,
        BrainPacksController,
        GameRewardsController,
        SphereController,
        StreaksController,
        EngagementAdminController,
        RewardsController,
        BusinessMeController,
        BusinessAccessController,
        BusinessProfileController,
        CrmController,
        BusinessReachController,
        BusinessChatLinkController,
        ShopController,
        OrdersController,
        PublicShopController,
        PublicOrderController,
        ShopPaymentsController,
        MyShopController,
        BookingsController,
        PublicBookingsController,
        PublicVisitController,
        MyBookingsController,
        BusinessReportsController,
        BusinessIntegrationsController,
        BusinessActivityController,
        TicketsController,
        PublicTicketController,
        SupportPageController,
        MyTicketController,
        PublicBusinessPagesController,
        BusinessApiController,
        LoyaltyController,
        PublicPointsController,
        PublicFeedbackController,
        MyPointsController,
        ChatbotsController,
        LiveSupportController,
        WebchatAdminController,
        WebchatPublicController,
        BroadcastsController,
        MarketingPublicController,
        AutomationController,
        CampaignsController,
        TrackedLinkPublicController,
        ConsoleBusinessController,
        AvatarStudioController,
        IconsController,
        TextStudioController,
        KnowledgeController,
        JourneySocialController,
        JourneyController,
        JourneyAdminController,
        CalendyController,
        SeasonsAdminController,
        CreativeLibraryAdminController,
        LearningController,
        LearningAdminController,
        LearnPicturesController,
        LearnEarthPicturesController,
        LearnEarthController,
        LearnBookPicturesController,
        DigitalLibraryController,
        OwnNewsController,
        LanguageAudioController,
        LanguagesController,
        LanguageDeskController,
        LegalTextsController,
        SiteController,
        SiteAdminController,
        LegalTextsAdminController,
        ReadyLinesController,
        ReadyLinesAdminController,
        LearnLibraryController,
        LearnLibraryAdminController,
        PublicWorldEventController,
        WorldEventsController,
        CalendarFilesController,
        GlobalCalendarAdminController,
        VaultController,
        SocialSphereController,
        SocialPublishingController,
        SocialPublishingCallbackController,
        CelebrationsController,
        StatusController,
        PresenceController,
        TeamStatusController,
        ScheduledMessagesController,
        ChatSpacesController,
        CallsController,
        JitsiBrandingController,
        CallBackgroundsController,
        CallSettingsController,
        MeetingsController,
        GuestsController,
        GuestLinkPublicController,
        MeetingGuestLinkController,
        ConnectorsController,
        ConnectorWebhooksController,
        InboxController,
        BookingPagesController,
        PublicBookingController,
        BookingProfileController,
        BookingFilesController,
        SampforceCalendarController,
        ScheduleController,
        CalendarAdminController,
        IntegrationApiController,
        PartnerApiController,
        PartnerConsoleController,
        EmbedOriginsController,
        PartnerCircleController,
        SampAppLogoController,
        SampAppsConsoleController,
        SampAppsController,
        LaunchController,
        ClientAppsConsoleController,
        PanelNetworkAdminController,
        ProfileOptionsAdminController,
        MadpLinkController,
        PanelLaunchController,
        PanelNewsController,
        MyConnectController,
        ConnectPeopleController,
        PanelOversightController,
        PanelSecurityController,
        ConnectSupportController,
        PanelSupportAdminController,
        PanelBroadcastAdminController,
        PanelGrievanceAdminController,
        ConnectGrievanceController,
        AppLayoutsConsoleController,
        MyAppLayoutController,
        ClientAppFrameController,
        ClientAppSignInController,
        IntegrationsController,
        WorkController,
        AiController,
        NetworkPublicController,
        NetworkAdminController,
        NetworkController,
        NetworkModerationController,
        InsightsController,
        InsightsHubController,
        HomeSummaryController,
        MySpaceController,
        PostsController,
        ContentPolicyController,
        SafetyController,
        SafetyPortalController,
        SafetyConsoleController,
        SecurityController,
        SecurityConsoleController,
        MinutesController,
        ConsoleControlController,
        PreviewController,
        PlatformController,
        MasterController,
        MasterOpenController,
        EmailAdminController,
        InvitationLinkController,
        InvitationsController,
        PlatformInvitationsController,
        ConsoleSetupController,
        MyEntitlementsController,
        WorkspaceEntitlementsController,
        PlatformEntitlementsController,
        PlatformDirectoryController,
        ...COMPLIANCE_CONTROLLERS,
        ...STORAGE_CONTROLLERS,
        WorkspaceAccessController,
        RolePermissionsController,
        SuperAdminsController,
        PlatformLimitsController,
        WorkspacePeopleController,
        PlatformPeopleController,
        IntegrationHubController,
        PlatformIntegrationHealthController,
        MyApplicationsController,
        ApplicationsAdminController,
        OidcRequestsController,
        OidcController,
        MemberGroupsController,
        MyIntegrationsController,
        PlanExpiryController,
        PlatformPlanExpiryController,
      ],
      providers: [
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: EntitlementsInterceptor },
        { provide: APP_INTERCEPTOR, useClass: SecurityInterceptor },
        { provide: APP_INTERCEPTOR, useClass: SafetyInterceptor },
        { provide: APP_INTERCEPTOR, useClass: BusinessActivityInterceptor },
        EntitlementsService,
        EntitlementsAdminService,
        FeatureControlService,
        AllocationHistory,
        AccountManagementService,
        PlatformDirectoryService,
        { provide: Metrics, useValue: new Metrics() },
        HealthHistoryService,
        HealthAlertsService,
        AppSwitches,
        MaintenanceService,
        PlanExpiryService,
        PlanExpiryWorker,
        SystemNoticesService,
        SystemConfigService,
        AuditService,
        ScanProfileService,
        ScanInsightsBridge,
        RecordingsService,
        CallRecordsService,
        CallTranscriptsService,
        CallNotesService,
        CallTextVault,
        TokenService,
        SessionService,
        AuthService,
        PasswordResetService,
        MfaService,
        SignInAlertsService,
        SignInHistoryService,
        SsoService,
        SampledgeAccounts,
        SocialService,
        SocialProviderDirectory,
        BillingService,
        BrandingService,
        AdminService,
        PlatformAdmins,
        PermissionPolicy,
        PlatformControlService,
        ConsoleOrgService,
        ConsoleOverviewService,
        PreviewService,
        PreviewGate,
        PlatformAudit,
        PlatformService,
        MasterOperators,
        MasterActing,
        MasterCommands,
        MasterEmail,
        MasterLaunch,
        MasterOidc,
        MasterTrial,
        MasterIdentity,
        MasterPlans,
        MasterControls,
        PlanCatalogue,
        MasterSections,
        MasterService,
        PlatformAdminsService,
        OrgPurgeWorker,
        ConsoleSetupService,
        ...COMPLIANCE_PROVIDERS,
        ...STORAGE_PROVIDERS,
        WorkspaceLimitsService,
        WorkspaceAdminsService,
        IntegrationAccessService,
        OneClickService,
        ApplicationsService,
        OidcService,
        IntegrationHubService,
        AppLinksService,
        ConversationsService,
        ConversationDeleteService,
        MessagesService,
        MessageEditingService,
        SyncService,
        RealtimeGateway,
        AttachmentsService,
        NotificationsService,
        BookmarksService,
        LinkPreviewsService,
        MessageLifecycleService,
        TemporaryMessagesService,
        SupportService,
        VoiceService,
        VoiceDeskService,
        VoiceIdeasService,
        LiveSettingsService,
        LiveService,
        LiveDoorService,
        LiveChatService,
        LiveStageService,
        LiveActivitiesService,
        LiveRecordingsService,
        LiveEventsService,
        LiveRoomsService,
        LiveInsightsService,
        LiveConsoleService,
        VoiceSettingsService,
        SearchService,
        FilesService,
        FileSharingService,
        AnalyticsService,
        ChatThemesService,
        ZoneThemesService,
        ChatSettingsService,
        GroupsService,
        GamesService,
        LoopService,
        BrainPerformanceService,
        GamesHubService,
        MatchPeople,
        MatchOnline,
        GameChallengeService,
        GamePartyService,
        GameWatchService,
        GameLiveService,
        GamingProfileService,
        GamingIdentityService,
        PlayerBoardsService,
        GameBattleService,
        GameMatchService,
        GameGuestsService,
        GameSharesService,
        CompetitionService,
        PlayerRanksService,
        MissionsService,
        TeamsService,
        TournamentsService,
        OpenCupsService,
        FameService,
        GamesControlService,
        GameRewardsService,
        BrainArenaService,
        BrainPacksService,
        GameRanksService,
        StreaksService,
        StreakPeople,
        StreakSocialService,
        EngagementService,
        EngagementAdminService,
        RewardsService,
        BusinessAccessService,
        BusinessProfileService,
        BusinessGuard,
        CrmService,
        CrmToolsService,
        BusinessChatBus,
        BusinessReachService,
        SupportDesk,
        ChatbotsService,
        WebchatService,
        ShopService,
        OrdersService,
        CustomersService,
        BookingDeskService,
        ServiceBookingsService,
        ReportNumbers,
        BusinessReportsService,
        EventHooks,
        TicketsService,
        HelpService,
        BusinessActivityService,
        BusinessIntegrationsService,
        BusinessApiService,
        LoyaltyPoints,
        FeedbackService,
        LoyaltyService,
        MarketingService,
        MarketingSender,
        AutomationBus,
        AutomationSubjects,
        AutomationEngine,
        AutomationService,
        CampaignsService,
        AvatarStudioService,
        ShownAvatarsService,
        ProfileCompletionService,
        ProfileIdentityService,
        LookService,
        IconsService,
        TextStudioService,
        KnowledgeService,
        KnowledgeVoiceService,
        KnowledgeJobs,
        KnowledgeAccess,
        KnowledgeSharingService,
        KnowledgeExportService,
        CalendyService,
        SeasonsService,
        LearningService,
        LearningConsoleService,
        LearnNewsService,
        LearnEarthService,
        OwnNewsService,
        LanguageStore,
        LanguageDeskService,
        LanguageLearnService,
        LegalTextsService,
        SiteService,
        ReadyLinesService,
        RequestGreetingsService,
        LearnReadService,
        LearnBooksService,
        LearnBookArtService,
        LearnBookImport,
        DigitalLibraryService,
        LearnBookDeskService,
        CalendarFilesService,
        CalendarMail,
        CalendarPolicyService,
        HolidaysService,
        WorldEventsService,
        WorldJobs,
        JourneyStore,
        JourneyFiles,
        JourneyPolicyService,
        JourneySocial,
        JourneyReports,
        JourneyJobs,
        JourneyService,
        WorldModerationService,
        WorldNotices,
        VaultService,
        VaultJobs,
        SocialSphereService,
        SocialPublishingService,
        SocialLibraryService,
        GreetingsService,
        CreativeService,
        HubChannelsService,
        HubGuardService,
        HubInsightsService,
        HubSearchService,
        HubRecognitionService,
        HubCampaignsService,
        HubLibraryService,
        HubPostsService,
        HubCommentsService,
        HubReportsService,
        CompanySocialService,
        CreativeLinksService,
        CreativeLibraryService,
        GifsService,
        CelebrationsService,
        AchievementsService,
        ScheduledMessagesService,
        ChatSpacesService,
        CallsService,
        CallLogService,
        CallReachService,
        MeetingsService,
        GuestsService,
        GuestLinksService,
        BookingService,
        CalendarBus,
        CalendarService,
        CalendarFeedsService,
        SampforceSyncService,
        CalendarKeyGuard,
        CaptionsService,
        CallBackgroundsService,
        CallDiagnosticsService,
        MailerService,
        AccountMailService,
        EmailAdminService,
        InvitationsService,
        CredentialVault,
        ConnectorHttp,
        ConnectorsService,
        WebhookService,
        InboxAccess,
        InboxService,
        InboxAdminService,
        OutboxSignal,
        OutboundWorker,
        { provide: LINKED_RECORD_RESOLVER, useClass: ModuleRecordsResolver },
        WorkStore,
        ModuleSettingsService,
        RecordsService,
        WebhooksService,
        ModuleActionsService,
        ModuleEventsService,
        ModuleKeysService,
        ModuleKeyGuard,
        PartnerService,
        PartnerSafetyService,
        CompanyDoublesService,
        SampAppsService,
        AppLayoutsService,
        ClientAppsService,
        WorkplaceService,
        PartnerSupportService,
        PartnerKeyGuard,
        PanelStore,
        PanelAccess,
        PanelNetworkService,
        PanelAlertsService,
        MadpLinkService,
        PanelSupportService,
        PanelBroadcastService,
        PanelGrievanceService,
        PeopleDirectoryService,
        LiveNowService,
        NetworkSettingsService,
        PanelOversightService,
        MadpKeyGuard,
        TasksService,
        ApprovalsService,
        ProjectsService,
        BoardsService,
        WorkActivityService,
        WorkCardsService,
        WorkReportService,
        WorkRemindersService,
        AiService,
        AiIntegration,
        TranslationService,
        TranscriptsService,
        NetworkTenant,
        EmailKeys,
        AccountMerge,
        LinkedIdentity,
        PresenceService,
        TeamStatusService,
        NetworkPolicyService,
        NetworkGate,
        NetworkRules,
        ContactRules,
        NetworkService,
        ContactsService,
        InsightsService,
        InsightsHubService,
        ActivityFactsService,
        ChatDaysService,
        ProgressFactsService,
        SocialFactsService,
        HomeSummaryService,
        MySpaceService,
        PostsService,
        ContentPolicyService,
        SecuritySettings,
        Antivirus,
        Reputation,
        Incidents,
        SecurityGate,
        SecurityAdmin,
        SecurityJobs,
        SafetyGate,
        SafetyService,
        MediaScreener,
        SafetyAdminService,
        SafetyNotices,
        SafetyAppeals,
        SafetyReports,
        SafetyProtectionService,
        AccountStatusService,
        StatusService,
        CommunitiesService,
        SocialAccounts,
        SocialSideService,
        ModerationService,
        DiscoveryIndexer,
        DiscoveryService,
        ProspectsService,
        RecentSearchesService,
        SavedSearchesService,
        JobsService,
        JobApplicationsService,
        JobCommentsService,
        JobCompaniesService,
        CommunityPostsService,
        BenefitsService,
        BenefitsAdminService,
        RankingScores,
        RankingsService,
        MinutesService,
        { provide: AI_SETTINGS_SOURCE, useValue: new SwappableSettingsSource() },
        PushProviders,
        NextcloudIntegration,
        {
          provide: FILE_STORAGE,
          inject: [MONGO_DB, IntegrationSettingsService],
          // Folder store on disk by default (docs/storage-quotas.md); GridFS stays readable
          // for files stored before, which the mover job relocates in the background.
          useFactory: (db: Db, settings: IntegrationSettingsService) =>
            new RoutingStorage(
              new GridFsStorage(db),
              settings,
              cfg.FILE_STORAGE === 'disk' ? new DiskStorage(filesDir(cfg)) : null,
            ),
        },
      ],
    };
  }
}
