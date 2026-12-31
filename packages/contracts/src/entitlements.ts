import { z } from 'zod';
import { BUSINESS_MODULES } from './business.js';
import type { BillingPlan } from './billing.js';
import type { SectionSetting } from './sections.js';

/**
 * Feature catalogue and entitlements (docs/entitlements.md).
 *
 * Every SampConnect feature is registered here (built in) or by a Console Admin in the console
 * (custom, stored in the database). A plan says, per feature, whether it is on, locked (shown
 * with an upgrade prompt) or off, and its usage limits (per day, week, month or a custom number
 * of days). Workspace plans apply to every member of the workspace; personal (SampConnect
 * Network) accounts have their own plans. Nothing about plans is hardcoded in the apps: they
 * read GET /v1/me/entitlements.
 *
 * With no plan, or a plan that doesn't mention a feature, the feature is on and unlimited, so
 * nobody loses anything until a Console Admin sets a rule.
 */

// ─── audiences, categories ──────────────────────────────────────────────────

/** `workspace`: SampConnect Enterprise (work accounts). `personal`: SampConnect Social. */
export const PLAN_AUDIENCES = ['workspace', 'personal'] as const;
export type PlanAudience = (typeof PLAN_AUDIENCES)[number];
export const PLAN_AUDIENCE_INFO: Record<PlanAudience, { label: string; short: string }> = {
  workspace: { label: 'SampConnect Enterprise (workspaces)', short: 'Workspace' },
  personal: { label: 'SampConnect Social (personal accounts)', short: 'Personal' },
};

export const FEATURE_CATEGORIES = [
  'messaging',
  'calls',
  'social',
  'professional',
  'workspace',
  'ai',
  'personalisation',
  'notifications',
  'storage',
  'business',
] as const;
export type FeatureCategory = (typeof FEATURE_CATEGORIES)[number];
export const FEATURE_CATEGORY_INFO: Record<
  FeatureCategory,
  { label: string; description: string; color: string }
> = {
  messaging: {
    label: 'Communication & messaging',
    description: 'Chats, groups, files, reactions and chat tools',
    color: '#10b981',
  },
  calls: {
    label: 'Voice, video & meetings',
    description: 'Calls, group meetings, recording, guests and scheduling',
    color: '#0ea5e9',
  },
  social: {
    label: 'Social network',
    description: 'Posts, stories and status, connections, followers and communities',
    color: '#ec4899',
  },
  professional: {
    label: 'Professional network',
    description: 'Professional profiles, digital business cards and discovery',
    color: '#6366f1',
  },
  workspace: {
    label: 'Enterprise collaboration',
    description: 'Projects, tasks, approvals, calendars and workspace tools',
    color: '#f59e0b',
  },
  ai: {
    label: 'AI & intelligent services',
    description: 'Assistant, summaries, transcription, translation and meeting notes',
    color: '#8b5cf6',
  },
  personalisation: {
    label: 'Personalisation & identity',
    description: 'App icons, app themes, chat themes, banners and sounds',
    color: '#f43f5e',
  },
  notifications: {
    label: 'Notifications & discovery',
    description: 'Push, reminders, celebrations and suggestions',
    color: '#14b8a6',
  },
  storage: {
    label: 'Files & storage',
    description: 'Uploads, media and cloud storage',
    color: '#64748b',
  },
  business: {
    label: 'Business (customers, sales, marketing)',
    description:
      'The Business side: Business Inbox, CRM, campaigns and more. Off unless turned on here.',
    color: '#0f766e',
  },
};

/** What a limit counts. `uses`: each time; `minutes`: call minutes. */
export const LIMIT_UNITS = ['uses', 'minutes'] as const;
export type LimitUnit = (typeof LIMIT_UNITS)[number];
export const LIMIT_UNIT_LABELS: Record<LimitUnit, string> = { uses: 'times', minutes: 'minutes' };

/**
 * Lists a plan can narrow: which app icons (by group), app colour themes, Text & Status Studio
 * fonts, text animations and premium effects, avatar reaction packs, or games may be picked.
 */
export const FEATURE_CHOICES = [
  'appIconGroups',
  'palettes',
  'studioFonts',
  'studioAnimations',
  'avatarPacks',
  'games',
] as const;
export type FeatureChoice = (typeof FEATURE_CHOICES)[number];

/**
 * How the feature is held to its plan. `server`: the API refuses it (and counts usage).
 * `app`: the apps read the entitlement and hide or lock it. `catalogue`: listed for plans and
 * reporting; developers wire it when the feature ships.
 */
export type FeatureEnforcement = 'server' | 'app' | 'catalogue';

export interface FeatureDefinition {
  key: string;
  label: string;
  category: FeatureCategory;
  description: string;
  audiences: readonly PlanAudience[];
  /** Units a limit can count; empty = on/off only. */
  units: readonly LimitUnit[];
  choice?: FeatureChoice;
  enforcement: FeatureEnforcement;
  /** Keys this feature needs; turning those off turns this off too. */
  dependsOn?: readonly string[];
  /** Built in (code) or added by a Console Admin. */
  builtIn: boolean;
  /**
   * What the feature is when no plan rule mentions it. Absent = 'on' (every feature before
   * Business). Business features are 'off': SampConnect turns them on per plan or workspace.
   */
  defaultAccess?: FeatureAccess;
  /** The console made it mandatory: workspaces can't turn it off for their people. */
  mandatory?: boolean;
}

const BOTH = ['workspace', 'personal'] as const;
const WORK = ['workspace'] as const;
const PERSONAL = ['personal'] as const;

type Def = Omit<FeatureDefinition, 'builtIn' | 'units' | 'enforcement'> & {
  units?: readonly LimitUnit[];
  enforcement?: FeatureEnforcement;
};
const f = (d: Def): FeatureDefinition => ({
  units: [],
  enforcement: 'server',
  ...d,
  builtIn: true,
});
const USES = ['uses'] as const;
const CALL = ['uses', 'minutes'] as const;

/** Every built-in SampConnect feature. Keys never change: plans and usage refer to them. */
export const BUILT_IN_FEATURES: readonly FeatureDefinition[] = [
  // Communication & messaging
  f({
    key: 'messaging.chat',
    label: 'One-to-one and group messaging',
    category: 'messaging',
    description: 'Send messages in chats, groups and channels',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'messaging.groups',
    label: 'Create groups and channels',
    category: 'messaging',
    description: 'Start new group chats and channels',
    audiences: BOTH,
    units: USES,
    dependsOn: ['messaging.chat'],
  }),
  f({
    key: 'messaging.channels',
    label: 'Create channels',
    category: 'messaging',
    description: 'Start new channels in Community Hub',
    audiences: BOTH,
    units: USES,
    dependsOn: ['messaging.groups'],
  }),
  f({
    key: 'messaging.voice_notes',
    label: 'Voice messages',
    category: 'messaging',
    description: 'Record and send voice notes',
    audiences: BOTH,
    dependsOn: ['messaging.chat'],
  }),
  f({
    key: 'messaging.reactions',
    label: 'Message reactions',
    category: 'messaging',
    description: 'React to messages with emoji',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.polls',
    label: 'Polls',
    category: 'messaging',
    description: 'Create polls in chats',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'messaging.games',
    label: 'Games in chats',
    category: 'messaging',
    description: 'Play chess, quizzes and more with people in a chat',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'messaging.loop',
    label: 'Loop components',
    category: 'messaging',
    description: 'Live tables, lists, checklists, task lists and votes inside chat messages',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'games.hub',
    label: 'Games hub',
    category: 'social',
    description: 'Solo puzzles, games against the computer and daily challenges',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'games.library',
    label: 'Which games can be played',
    category: 'social',
    description: 'Choose the single games people can open in Games and Brain Arena',
    audiences: BOTH,
    choice: 'games',
  }),
  f({
    key: 'brain.arena',
    label: 'Brain Arena',
    category: 'social',
    description: 'Memory, attention, maths, typing and geography training games',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'streaks.rewards',
    label: 'Streaks & Rewards',
    category: 'social',
    description: 'Check in, restore streaks, redeem SampCoins and share badges',
    audiences: BOTH,
  }),
  // My Journey (docs/my-journey.md), on the Connect side.
  f({
    key: 'journey.hub',
    label: 'My Journey',
    category: 'social',
    description: 'Habits, goals, reflection and growth in one private place',
    audiences: BOTH,
  }),
  f({
    key: 'journey.habits',
    label: 'Habits and streaks',
    category: 'social',
    description: 'Create and tick off habits, with streaks and rest days',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.goals',
    label: 'Goal Studio',
    category: 'social',
    description: 'Goals with milestones, action plans and SMART help',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.planner',
    label: 'Daily planner and calendar',
    category: 'social',
    description: 'Priorities, time blocks, reviews and a calendar of the journey',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.focus',
    label: 'Focus Zone',
    category: 'social',
    description: 'Focus timer with breaks, history and goal-linked sessions',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.growth',
    label: 'Garden, balance and future',
    category: 'social',
    description: 'Growth Garden, Life Balance Wheel, Future Me timeline and My Year',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.journal',
    label: 'Journal',
    category: 'social',
    description: 'Private daily journal with mood, energy, gratitude and photos',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.vision',
    label: 'Vision boards',
    category: 'social',
    description: 'Pictures, quotes and statements linked to goals',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.challenges',
    label: 'Challenges',
    category: 'social',
    description: 'Personal challenges and challenges with invited people',
    audiences: BOTH,
    dependsOn: ['journey.habits'],
  }),
  f({
    key: 'journey.sharing',
    label: 'Sharing and accountability',
    category: 'social',
    description: 'Share chosen progress, cheer and make accountability groups',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.analytics',
    label: 'Progress analytics',
    category: 'social',
    description: 'Daily to yearly charts of recorded activity',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.export',
    label: 'Reports',
    category: 'social',
    description: 'Download PDF and Excel reports (people can always take out their own data)',
    audiences: BOTH,
    dependsOn: ['journey.analytics'],
  }),
  f({
    key: 'journey.themes',
    label: 'Premium themes',
    category: 'social',
    description: 'The premium My Journey themes and own colours',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'journey.plus',
    label: 'My Journey Plus',
    category: 'social',
    description: 'The higher limits set in Console → My Journey',
    audiences: BOTH,
    dependsOn: ['journey.hub'],
  }),
  f({
    key: 'social.team_status',
    label: 'Team status board',
    category: 'social',
    description: 'See who is available, busy or away in one place',
    audiences: BOTH,
  }),
  f({
    key: 'social.publishing',
    label: 'Social Studio: publishing',
    category: 'social',
    description: 'Publish one post to Instagram, YouTube, X, LinkedIn, TikTok and more at once',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'social.accounts',
    label: 'Connected social accounts',
    category: 'social',
    description: 'Connect your own social media accounts for publishing',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'games.rooms',
    label: 'Multiplayer game rooms',
    category: 'social',
    description: 'Invite colleagues or connections to play together, teams included',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'games.competitive',
    label: 'Teams, tournaments and rewards',
    category: 'social',
    description:
      'Teams and team battles, tournaments and seasons, missions, mystery boxes and cheers',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'messaging.scheduled',
    label: 'Scheduled messages',
    category: 'messaging',
    description: 'Write now, send later',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'messaging.forwarding',
    label: 'Message forwarding',
    category: 'messaging',
    description: 'Forward messages to other chats',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.editing',
    label: 'Edit and delete messages',
    category: 'messaging',
    description: 'Edit sent messages and delete for everyone',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.disappearing',
    label: 'Disappearing messages',
    category: 'messaging',
    description: 'Messages that delete themselves after a time or after being viewed',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.pins_stars',
    label: 'Pinned and starred messages',
    category: 'messaging',
    description: 'Pin in chats, save messages to Saved items',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.archive',
    label: 'Archived chats and favourites',
    category: 'messaging',
    description: 'Archive and favourite conversations',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.stickers',
    label: 'Stickers',
    category: 'messaging',
    description: 'Send built-in and avatar stickers in chats',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.creative',
    label: 'Creative Studio',
    category: 'messaging',
    description: 'Send 3D and animated emoji and use the Creative Studio in chats',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.threads',
    label: 'Threads',
    category: 'messaging',
    description: 'Reply in Teams-style threads that stay out of the main chat',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.social_mode',
    label: 'Work and Social mode',
    category: 'messaging',
    description:
      'Switch a chat with someone in your SampConnect network between Work and a private Social side',
    audiences: ['workspace'],
  }),
  f({
    key: 'messaging.chat_sections',
    label: 'Chat sections and names',
    category: 'messaging',
    description: 'Group chats into your own sections and rename chats for yourself',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.export',
    label: 'Chat export',
    category: 'messaging',
    description: 'Export a conversation',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'messaging.read_receipts',
    label: 'Read receipts and typing',
    category: 'messaging',
    description: 'Ticks, seen by and typing indicators',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.presence',
    label: 'Online and last seen',
    category: 'messaging',
    description: 'Presence badges and last seen',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.announcements',
    label: 'Broadcasts and announcements',
    category: 'messaging',
    description: 'Announcement channels and broadcasts',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.greetings',
    label: 'Greeting cards',
    category: 'messaging',
    description: 'Festival and occasion cards in chat',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.gifs',
    label: 'GIFs',
    category: 'messaging',
    description: 'Search, send and upload GIFs in chats',
    audiences: BOTH,
  }),
  f({
    key: 'messaging.search',
    label: 'Message search',
    category: 'messaging',
    description: 'Search inside chats and across messages',
    audiences: BOTH,
  }),

  // Voice, video & meetings
  f({
    key: 'calls.voice',
    label: 'One-to-one voice calls',
    category: 'calls',
    description: 'Audio-only calls between two people',
    audiences: BOTH,
    units: CALL,
  }),
  f({
    key: 'calls.video',
    label: 'One-to-one video calls',
    category: 'calls',
    description: 'Video calls between two people',
    audiences: BOTH,
    units: CALL,
  }),
  f({
    key: 'calls.group_voice',
    label: 'Group voice calls',
    category: 'calls',
    description: 'Audio calls with three or more people',
    audiences: BOTH,
    units: CALL,
  }),
  f({
    key: 'calls.group_video',
    label: 'Group video meetings',
    category: 'calls',
    description: 'Video meetings with three or more people',
    audiences: BOTH,
    units: CALL,
  }),
  f({
    key: 'calls.screen_share',
    label: 'Screen sharing',
    category: 'calls',
    description: 'Share a screen or window in a call',
    audiences: BOTH,
  }),
  f({
    key: 'calls.recording',
    label: 'Call recording (with consent)',
    category: 'calls',
    description: 'Record calls and meetings to the cloud',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'calls.captions',
    label: 'Live captions',
    category: 'calls',
    description: 'Captions while people speak',
    audiences: BOTH,
  }),
  f({
    key: 'calls.transcription',
    label: 'Call transcripts',
    category: 'calls',
    description: 'Turn what was said in a call into a written, speaker-labelled transcript',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'calls.notes',
    label: 'Call notes',
    category: 'calls',
    description: 'Write shared or private notes during and after a call',
    audiences: BOTH,
  }),
  f({
    key: 'calls.history',
    label: 'Call history',
    category: 'calls',
    description: 'The list of past and missed calls',
    audiences: BOTH,
  }),
  f({
    key: 'calls.notifications',
    label: 'Call notifications',
    category: 'calls',
    description: 'Ring and missed-call alerts on devices where the app is closed',
    audiences: BOTH,
  }),
  f({
    key: 'calls.add_people',
    label: 'Add people to a call',
    category: 'calls',
    description: 'Ring more people into a call that is already running',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'calls.voicemail',
    label: 'Voicemail',
    category: 'calls',
    description: 'Leave a voice message after an unanswered call',
    audiences: BOTH,
    units: USES,
    dependsOn: ['messaging.voice_notes'],
  }),
  f({
    key: 'calls.voice_effects',
    label: 'Voice effects',
    category: 'calls',
    description: 'Voice changer presets and noise settings in calls',
    audiences: BOTH,
  }),
  f({
    key: 'calls.backgrounds',
    label: 'Face filters, backgrounds and effects',
    category: 'calls',
    description: 'Face filters, blur, photo backgrounds and camera looks in calls and Vibe Live',
    audiences: BOTH,
  }),
  f({
    key: 'calls.ringtones',
    label: 'Custom ringtones',
    category: 'calls',
    description: 'Choose ringtones and call sounds',
    audiences: BOTH,
  }),
  f({
    key: 'meetings.schedule',
    label: 'Meeting scheduling',
    category: 'calls',
    description: 'Schedule meetings on the calendar',
    audiences: WORK,
    units: USES,
  }),
  f({
    key: 'meetings.guests',
    label: 'Guest access and waiting rooms',
    category: 'calls',
    description: 'Invite outside guests with a lobby',
    audiences: WORK,
  }),
  f({
    key: 'meetings.booking_links',
    label: 'Booking links',
    category: 'calls',
    description: 'Public pages where clients book a slot',
    audiences: WORK,
    units: USES,
  }),
  f({
    key: 'meetings.calendar_sync',
    label: 'Calendar integration',
    category: 'calls',
    description: 'Two-way calendar sync with SampForce',
    audiences: WORK,
  }),

  // Social network
  f({
    key: 'social.posts',
    label: 'Posts',
    category: 'social',
    description: 'Publish posts to the feed',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'social.comments',
    label: 'Comments and replies',
    category: 'social',
    description: 'Comment on posts and statuses',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'social.reactions',
    label: 'Likes and reactions',
    category: 'social',
    description: 'React to posts and statuses',
    audiences: BOTH,
  }),
  f({
    key: 'social.reposts',
    label: 'Reposts and sharing',
    category: 'social',
    description: 'Repost, quote and share',
    audiences: BOTH,
  }),
  f({
    key: 'social.saved',
    label: 'Saved posts',
    category: 'social',
    description: 'Save posts for later',
    audiences: BOTH,
  }),
  f({
    key: 'social.status',
    label: 'Stories and status updates',
    category: 'social',
    description: 'Post photo, video and text statuses',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'social.connections',
    label: 'Connection requests',
    category: 'social',
    description: 'Send connection requests',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'social.follow',
    label: 'Follow and followers',
    category: 'social',
    description: 'Follow people, pages and communities',
    audiences: BOTH,
  }),
  f({
    key: 'social.communities',
    label: 'Create communities',
    category: 'social',
    description: 'Start communities with groups',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'social.invites',
    label: 'Invite people',
    category: 'social',
    description: 'Invite people who aren’t on SampConnect',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'social.hashtags',
    label: 'Hashtags and topics',
    category: 'social',
    description: 'Hashtag sets and topic discovery',
    audiences: BOTH,
  }),

  // Community Hub, the community hub (docs/community-hub.md)
  f({
    key: 'community.hub',
    label: 'Community Hub',
    category: 'workspace',
    description: 'Channel pages, followers, discovery and the company feed in Community Hub',
    audiences: ['workspace'],
  }),
  f({
    key: 'community.posts',
    label: 'Post in channels',
    category: 'workspace',
    description: 'Publish updates, questions and files in the company feed',
    audiences: ['workspace'],
    units: USES,
    dependsOn: ['community.hub'],
  }),
  f({
    key: 'community.polls',
    label: 'Polls in the company feed',
    category: 'workspace',
    description: 'Ask people to vote in a channel',
    audiences: ['workspace'],
    dependsOn: ['community.posts'],
  }),
  f({
    key: 'community.comments',
    label: 'Comments and reactions in the company feed',
    category: 'workspace',
    description: 'Comment on, react to and share channel posts',
    audiences: ['workspace'],
    dependsOn: ['community.hub'],
  }),
  f({
    key: 'community.insights',
    label: 'Channel analytics',
    category: 'workspace',
    description:
      'Follower growth, engagement and department participation, with Excel and PDF files',
    audiences: ['workspace'],
    dependsOn: ['community.hub'],
  }),
  f({
    key: 'community.recognition',
    label: 'Community leaderboard',
    category: 'workspace',
    description: 'Points and badges for taking part, and the highlights of the week',
    audiences: ['workspace'],
    dependsOn: ['community.hub'],
  }),
  f({
    key: 'community.campaigns',
    label: 'Community campaigns',
    category: 'workspace',
    description: 'Collect ideas, vote and follow the results across channels and social media',
    audiences: ['workspace'],
    dependsOn: ['community.posts'],
  }),
  f({
    key: 'community.library',
    label: 'Channel library',
    category: 'workspace',
    description:
      'Documents, policies, videos and recordings of each channel, in one searchable place',
    audiences: ['workspace'],
    dependsOn: ['community.hub'],
  }),
  f({
    key: 'community.social',
    label: 'Company social media',
    category: 'workspace',
    description:
      'Connect the company’s Instagram, LinkedIn, X and other accounts, publish with approval and plan in one calendar',
    audiences: ['workspace'],
    units: USES,
    dependsOn: ['community.hub'],
  }),

  // Professional network
  f({
    key: 'professional.profile',
    label: 'Professional profile',
    category: 'professional',
    description: 'Experience, education, skills, certifications',
    audiences: BOTH,
  }),
  f({
    key: 'professional.scan_profile',
    label: 'Scan Profile (QR business card)',
    category: 'professional',
    description: 'Custom QR card, templates and sharing',
    audiences: BOTH,
  }),
  f({
    key: 'professional.contacts',
    label: 'Contacts and number search',
    category: 'professional',
    description: 'Address book and find people by number',
    audiences: BOTH,
  }),
  f({
    key: 'professional.discovery',
    label: 'People discovery',
    category: 'professional',
    description: 'People you may know and industry search',
    audiences: BOTH,
  }),
  f({
    key: 'professional.insights',
    label: 'Personal analytics',
    category: 'professional',
    description: 'Profile, post and status insights',
    audiences: BOTH,
  }),

  // Enterprise collaboration
  f({
    key: 'workspace.projects',
    label: 'Projects',
    category: 'workspace',
    description: 'Projects with members and roles',
    audiences: WORK,
    units: USES,
  }),
  f({
    key: 'apps.hub',
    label: 'My Applications',
    category: 'workspace',
    description:
      'Open the workspace’s other apps (SampForce, SampCrew…) with one click and single sign-on',
    audiences: WORK,
    units: USES,
  }),
  f({
    key: 'apps.mobile',
    label: 'Phone app',
    category: 'workspace',
    description: 'Use SampConnect in the iPhone and Android app',
    audiences: BOTH,
  }),
  f({
    key: 'apps.desktop',
    label: 'Desktop app',
    category: 'workspace',
    description: 'Use SampConnect in the Windows, Mac and Linux app',
    audiences: BOTH,
  }),
  f({
    key: 'workspace.tasks',
    label: 'Tasks',
    category: 'workspace',
    description: 'Assign and track tasks',
    audiences: WORK,
    units: USES,
  }),
  f({
    key: 'knowledge.hub',
    label: 'Knowledge Hub',
    category: 'workspace',
    description:
      'Notebooks, notes and rich-text pages with version history (docs/knowledge-hub.md)',
    audiences: BOTH,
  }),
  f({
    key: 'knowledge.attachments',
    label: 'Files in notes',
    category: 'workspace',
    description: 'Add pictures and files to Knowledge Hub notes',
    audiences: BOTH,
    units: USES,
    dependsOn: ['knowledge.hub'],
  }),
  f({
    key: 'knowledge.sharing',
    label: 'Note sharing and co-editing',
    category: 'workspace',
    description: 'Share notes with people, groups or the workspace as viewer, commenter or editor',
    audiences: BOTH,
    units: USES,
    dependsOn: ['knowledge.hub'],
  }),
  f({
    key: 'knowledge.templates',
    label: 'Note templates',
    category: 'workspace',
    description: 'Ready-made and own templates for notes',
    audiences: BOTH,
    dependsOn: ['knowledge.hub'],
  }),
  f({
    key: 'knowledge.export',
    label: 'Note export',
    category: 'workspace',
    description: 'Download notes as PDF, Word, text, HTML or Markdown',
    audiences: BOTH,
    units: USES,
    dependsOn: ['knowledge.hub'],
  }),
  f({
    key: 'learning.hub',
    label: 'My Library: Knowledge Hub, Discovery Hub and Language Universe',
    category: 'social',
    description:
      'Daily news and free e-books; every country, space, subjects and facts; language courses',
    audiences: BOTH,
  }),
  f({
    key: 'learning.globe',
    label: 'World Explorer in 3D',
    category: 'social',
    description: 'The 3D globe in the Discovery Hub; without it people see the flat map',
    audiences: BOTH,
    dependsOn: ['learning.hub'],
  }),
  f({
    key: 'learning.quiz',
    label: 'Quizzes and learning paths',
    category: 'social',
    description: 'Quiz rounds, the daily challenge and learning journeys in the Discovery Hub',
    audiences: BOTH,
    dependsOn: ['learning.hub'],
  }),
  f({
    key: 'voice.hub',
    label: 'Your Voice',
    category: 'workspace',
    description: 'Feedback, questions, problem reports and ideas, with answers and tracking',
    audiences: BOTH,
  }),
  f({
    key: 'voice.ideas',
    label: 'IdeaSphere',
    category: 'workspace',
    description: 'Support, discuss and follow ideas other people made public',
    audiences: BOTH,
    dependsOn: ['voice.hub'],
  }),
  // VibeLive (docs/vibelive.md). A rule on somebody's workspace counts for them too.
  f({
    key: 'live.hub',
    label: 'Vibe Live',
    category: 'social',
    description: 'Watch live broadcasts on the Connect side',
    audiences: BOTH,
  }),
  f({
    key: 'live.broadcast',
    label: 'Go live',
    category: 'social',
    description: 'Start a live broadcast',
    audiences: BOTH,
    units: USES,
    dependsOn: ['live.hub'],
  }),
  f({
    key: 'live.public',
    label: 'Public broadcasts',
    category: 'social',
    description: 'Broadcast to anyone on SampConnect, not only to people you know',
    audiences: BOTH,
    dependsOn: ['live.broadcast'],
  }),
  f({
    key: 'live.comments',
    label: 'Live comments',
    category: 'social',
    description: 'Comment on live broadcasts',
    audiences: BOTH,
    dependsOn: ['live.hub'],
  }),
  f({
    key: 'live.reactions',
    label: 'Live reactions',
    category: 'social',
    description: 'Send floating reactions during a broadcast',
    audiences: BOTH,
    dependsOn: ['live.hub'],
  }),
  f({
    key: 'live.guests',
    label: 'Live guests',
    category: 'social',
    description: 'Bring guests on screen in your broadcasts',
    audiences: BOTH,
    dependsOn: ['live.broadcast'],
  }),
  f({
    key: 'live.activities',
    label: 'Live polls, quizzes and battles',
    category: 'social',
    description: 'Run polls, quizzes and battles in your broadcasts',
    audiences: BOTH,
    dependsOn: ['live.broadcast'],
  }),
  f({
    key: 'live.screen',
    label: 'Live screen sharing',
    category: 'social',
    description: 'Share your screen in a broadcast',
    audiences: BOTH,
    dependsOn: ['live.broadcast'],
  }),
  f({
    key: 'live.schedule',
    label: 'Planned broadcasts and rooms',
    category: 'social',
    description: 'Plan broadcasts ahead and open community rooms',
    audiences: BOTH,
    dependsOn: ['live.broadcast'],
  }),
  f({
    key: 'live.record',
    label: 'Live recordings',
    category: 'social',
    description: 'Record broadcasts and share replays',
    audiences: BOTH,
    dependsOn: ['live.broadcast'],
  }),
  // My Calendar, the personal calendar on the Connect side.
  f({
    key: 'calendar.personal',
    label: 'My Calendar',
    category: 'workspace',
    description: 'Personal calendar with events, categories and colours',
    audiences: BOTH,
  }),
  f({
    key: 'calendar.reminders',
    label: 'Event reminders',
    category: 'workspace',
    description: 'Reminders before events, birthdays and deadlines',
    audiences: BOTH,
    dependsOn: ['calendar.personal'],
  }),
  f({
    key: 'calendar.invites',
    label: 'Invite people to events',
    category: 'workspace',
    description: 'Invite others to personal calendar events',
    audiences: BOTH,
    dependsOn: ['calendar.personal'],
  }),
  f({
    key: 'calendar.special_days',
    label: 'Special days',
    category: 'workspace',
    description: 'Festivals, holidays and occasions on the calendar',
    audiences: BOTH,
    dependsOn: ['calendar.personal'],
  }),
  f({
    key: 'calendar.world',
    label: 'Global calendar',
    category: 'workspace',
    description: 'Discover public and company events, answer, comment, share and follow organizers',
    audiences: BOTH,
    dependsOn: ['calendar.personal'],
  }),
  f({
    key: 'calendar.publish',
    label: 'Publish events',
    category: 'workspace',
    description: 'Publish events to a team, the organization or everyone on SampConnect',
    audiences: BOTH,
    dependsOn: ['calendar.world'],
  }),
  f({
    key: 'vault.hub',
    label: 'Vault',
    category: 'workspace',
    description: 'Personal document storage with folders, favourites, tags, Trash and backups',
    audiences: BOTH,
  }),
  f({
    key: 'vault.collect',
    label: 'Collect received files',
    category: 'workspace',
    description: 'Files from chats appear in Vault by themselves',
    audiences: BOTH,
  }),
  f({
    key: 'vault.sharing',
    label: 'Share from Vault',
    category: 'workspace',
    description: 'Send a Vault file to a chat',
    audiences: BOTH,
  }),
  f({
    key: 'workspace.approvals',
    label: 'Approvals',
    category: 'workspace',
    description: 'Request and decide approvals',
    audiences: WORK,
    units: USES,
  }),
  f({
    key: 'workspace.reminders',
    label: 'Reminders',
    category: 'workspace',
    description: 'Personal reminders on messages',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'workspace.client_inbox',
    label: 'Client Inbox',
    category: 'workspace',
    description: 'WhatsApp, email and SMS client conversations',
    audiences: WORK,
  }),
  f({
    key: 'workspace.celebrations',
    label: 'Birthdays and achievements',
    category: 'workspace',
    description: 'Wishes wall, greeting studio, milestones',
    audiences: BOTH,
  }),
  f({
    key: 'workspace.branding',
    label: 'Workspace branding',
    category: 'workspace',
    description: 'Your logo and colours across the workspace',
    audiences: WORK,
  }),
  f({
    key: 'workspace.analytics',
    label: 'Workspace analytics',
    category: 'workspace',
    description: 'Organization-wide usage analytics',
    audiences: WORK,
  }),
  // Integrations in plans (docs/integration-hub.md → Plans): checked with each person's access.
  f({
    key: 'integrations.sampforce',
    label: 'SampForce connection',
    category: 'workspace',
    description: 'Connect SampForce: calendars, meetings and availability',
    audiences: WORK,
  }),
  f({
    key: 'integrations.calendars',
    label: 'Outside calendars',
    category: 'workspace',
    description: 'Link Google, Outlook, Apple and iCal calendars',
    audiences: WORK,
  }),

  // AI
  f({
    key: 'ai.assistant',
    label: 'AI assistant',
    category: 'ai',
    description: 'Ask, search, digest and suggested actions',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'ai.summaries',
    label: 'AI summaries',
    category: 'ai',
    description: 'Summaries of chats and meetings',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'ai.replies',
    label: 'AI reply suggestions',
    category: 'ai',
    description: 'Suggested replies in chats',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'ai.translate',
    label: 'AI translation',
    category: 'ai',
    description: 'Translate messages and transcripts',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'ai.transcription',
    label: 'AI transcription',
    category: 'ai',
    description: 'Transcribe recordings and voice notes',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'ai.meeting_notes',
    label: 'AI meeting notes and action points',
    category: 'ai',
    description: 'Minutes of meeting with action points',
    audiences: WORK,
    units: USES,
  }),

  // Avatar Studio (docs/avatar-studio.md → Admin controls)
  f({
    key: 'avatar.studio',
    label: '3D Avatar Studio',
    category: 'personalisation',
    description: 'Create and edit a personal avatar (looks, poses, profile picture)',
    audiences: BOTH,
  }),
  f({
    key: 'avatar.stickers',
    label: 'Avatar stickers and reactions',
    category: 'personalisation',
    description:
      'Send avatar stickers in chats and comments and react to messages with your avatar; packs can be narrowed',
    audiences: BOTH,
    choice: 'avatarPacks',
    dependsOn: ['avatar.studio'],
  }),
  f({
    key: 'avatar.animated',
    label: 'Animated avatars',
    category: 'personalisation',
    description: 'Avatars and avatar stickers move (people can still switch motion off)',
    audiences: BOTH,
    enforcement: 'app',
    dependsOn: ['avatar.studio'],
  }),

  // Personalisation
  f({
    key: 'personalisation.app_icons',
    label: 'App icon themes',
    category: 'personalisation',
    description: 'Choose the SampConnect app icon',
    audiences: BOTH,
    choice: 'appIconGroups',
  }),
  f({
    key: 'personalisation.app_themes',
    label: 'App colour themes',
    category: 'personalisation',
    description: 'Colour palettes, light and dark',
    audiences: BOTH,
    choice: 'palettes',
  }),
  f({
    key: 'personalisation.theme_studio',
    label: 'Trinity Theme Studio',
    category: 'personalisation',
    description: 'A theme for each panel, own colours and backgrounds, saved combinations',
    audiences: BOTH,
  }),
  f({
    key: 'personalisation.icon_studio',
    label: 'Iconverse Studio',
    category: 'personalisation',
    description:
      'Own icons for every section: packs, styles, colours, motion and uploaded SVG icons',
    audiences: BOTH,
  }),
  f({
    key: 'creative.studio',
    label: 'Text & Status Studio',
    category: 'personalisation',
    description: 'Animated text designs for statuses: layers, fonts, colours, templates',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'creative.fonts',
    label: 'Studio fonts',
    category: 'personalisation',
    description: 'Which fonts people can use in the Text & Status Studio',
    audiences: BOTH,
    choice: 'studioFonts',
    dependsOn: ['creative.studio'],
  }),
  f({
    key: 'creative.animations',
    label: 'Text animations and effects',
    category: 'personalisation',
    description: 'Entrance, continuous, exit and premium text animations',
    audiences: BOTH,
    choice: 'studioAnimations',
    dependsOn: ['creative.studio'],
  }),
  f({
    key: 'creative.export',
    label: 'Export designs',
    category: 'personalisation',
    description: 'Download studio designs as PNG, JPG, GIF or video',
    audiences: BOTH,
    enforcement: 'app',
    dependsOn: ['creative.studio'],
  }),
  f({
    key: 'personalisation.chat_themes',
    label: 'Chat themes',
    category: 'personalisation',
    description: 'Chat theme library and per-chat themes',
    audiences: BOTH,
  }),
  f({
    key: 'personalisation.custom_chat_themes',
    label: 'Custom chat themes',
    category: 'personalisation',
    description: 'Create your own chat themes',
    audiences: BOTH,
    dependsOn: ['personalisation.chat_themes'],
  }),
  f({
    key: 'personalisation.chat_backgrounds',
    label: 'Chat background pictures',
    category: 'personalisation',
    description: 'Your own photos as chat backgrounds',
    audiences: BOTH,
    units: USES,
  }),
  f({
    key: 'personalisation.occasion_themes',
    label: 'Occasion themes and animations',
    category: 'personalisation',
    description: 'Festival and season looks across the app',
    audiences: BOTH,
    enforcement: 'catalogue',
  }),
  f({
    key: 'personalisation.greeting',
    label: 'Opening greeting',
    category: 'personalisation',
    description: 'The animated greeting when the app opens',
    audiences: BOTH,
    enforcement: 'catalogue',
  }),
  f({
    key: 'personalisation.menu_order',
    label: 'Own menu order',
    category: 'personalisation',
    description: 'People arrange their own Work, Connect and Business sections',
    audiences: BOTH,
    enforcement: 'catalogue',
  }),
  f({
    key: 'personalisation.profile_banner',
    label: 'Profile cover banner',
    category: 'personalisation',
    description: 'Cover photo on your profile',
    audiences: BOTH,
  }),

  // Notifications & discovery
  f({
    key: 'notifications.push',
    label: 'Push notifications',
    category: 'notifications',
    description: 'Notifications when the app is closed',
    audiences: BOTH,
  }),
  f({
    key: 'notifications.custom_sounds',
    label: 'Custom notification sounds',
    category: 'notifications',
    description: 'Upload your own notification tones',
    audiences: BOTH,
  }),
  f({
    key: 'notifications.suggestions',
    label: 'Suggested people, communities and content',
    category: 'notifications',
    description: 'Personalised discovery',
    audiences: BOTH,
  }),

  // Files & storage
  f({
    key: 'storage.uploads',
    label: 'File and media uploads',
    category: 'storage',
    description: 'Photos, videos, documents in chats',
    audiences: BOTH,
    units: USES,
  }),

  // Business (docs/business.md): OFF unless a plan or the console turns them on.
  f({
    key: 'business.hub',
    label: 'Business side',
    category: 'business',
    description: 'The Business switch for the people the owner chooses',
    audiences: WORK,
    defaultAccess: 'off',
  }),
  ...BUSINESS_MODULES.map((m) =>
    f({
      key: m.feature,
      label: m.label,
      category: 'business',
      description: m.description,
      audiences: WORK,
      enforcement: m.built ? 'server' : 'catalogue',
      dependsOn: ['business.hub'],
      defaultAccess: 'off',
    }),
  ),
] as const;

export const BUILT_IN_FEATURE_KEYS = BUILT_IN_FEATURES.map((x) => x.key);

// ─── a plan's rule for one feature ──────────────────────────────────────────

/** `on`: available. `locked`: visible with an upgrade prompt. `off`: hidden. */
export const FEATURE_ACCESS = ['on', 'locked', 'off'] as const;
export type FeatureAccess = (typeof FEATURE_ACCESS)[number];
export const FEATURE_ACCESS_INFO: Record<FeatureAccess, { label: string; hint: string }> = {
  on: { label: 'Included', hint: 'Available on this plan' },
  locked: { label: 'Locked', hint: 'Shown with an upgrade prompt' },
  off: { label: 'Off', hint: 'Hidden on this plan' },
};

export const LIMIT_PERIODS = ['day', 'week', 'month', 'custom'] as const;
export type LimitPeriod = (typeof LIMIT_PERIODS)[number];
export const LIMIT_PERIOD_LABELS: Record<LimitPeriod, string> = {
  day: 'per day',
  week: 'per week',
  month: 'per month',
  custom: 'per custom days',
};

/** `member`: each person has their own allowance. `workspace`: one shared pool. */
export const LIMIT_SCOPES = ['member', 'workspace'] as const;
export type LimitScope = (typeof LIMIT_SCOPES)[number];

export const FeatureLimitSchema = z
  .object({
    unit: z.enum(LIMIT_UNITS).default('uses'),
    period: z.enum(LIMIT_PERIODS),
    /** For `custom`: the window length in days. */
    days: z.number().int().min(1).max(366).nullable().default(null),
    amount: z.number().int().min(0).max(100_000_000),
    scope: z.enum(LIMIT_SCOPES).default('member'),
  })
  .refine((l) => l.period !== 'custom' || !!l.days, {
    message: 'Custom periods need a number of days',
    path: ['days'],
  });
export type FeatureLimit = z.infer<typeof FeatureLimitSchema>;

export const FeatureRuleSchema = z.object({
  access: z.enum(FEATURE_ACCESS).default('on'),
  limits: z.array(FeatureLimitSchema).max(6).default([]),
  /** For features with a choice list: allowed ids (null = everything). */
  allow: z.array(z.string().min(1).max(64)).max(500).nullable().default(null),
});
export type FeatureRule = z.infer<typeof FeatureRuleSchema>;
export type FeatureRuleInput = z.input<typeof FeatureRuleSchema>;

const FeatureKeySchema = z
  .string()
  .min(3)
  .max(64)
  .regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/, 'like custom.my_feature');

export const FeatureRulesSchema = z.record(FeatureKeySchema, FeatureRuleSchema);
export type FeatureRules = z.infer<typeof FeatureRulesSchema>;

/** PUT /v1/platform/plans/:planId/entitlements */
export const PlanEntitlementsInputSchema = z.object({
  audience: z.enum(PLAN_AUDIENCES),
  /** The plan everyone of this audience without a plan gets. One per audience. */
  isDefault: z.boolean().default(false),
  /** Short line on plan cards ("Most popular"). */
  highlight: z.string().trim().max(40).nullable().default(null),
  /** Brand accent for the plan card. */
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  rules: FeatureRulesSchema,
});
export type PlanEntitlementsInput = z.input<typeof PlanEntitlementsInputSchema>;

export interface PlanEntitlements extends z.infer<typeof PlanEntitlementsInputSchema> {
  planId: string;
}

// ─── plan studio (Console Admin) ──────────────────────────────────────────────

/** GET /v1/platform/plans: a catalog plan with its features and who is on it. */
export interface StudioPlan extends BillingPlan {
  audience: PlanAudience;
  isDefault: boolean;
  highlight: string | null;
  color: string | null;
  rules: FeatureRules;
  /** Workspaces (workspace plans) or people (personal plans) on it now. */
  subscribers: number;
}

/** GET /v1/platform/orgs/:tenantId/entitlements and /v1/platform/people/:tenantId/:userId/entitlements */
export interface AccountEntitlements {
  audience: PlanAudience;
  plan: { planId: string; name: string } | null;
  source: MyEntitlements['source'];
  addOns: { addOnId: string; name: string; quantity: number }[];
  /** The Console Admin's override for this workspace or person. */
  override: EntitlementOverride | null;
  /** How the workspace shares its features (roles, groups, members). */
  restrictions: EntitlementOverride[];
  /** The result: what the workspace (as its owner) or person gets, with usage. */
  effective: Record<string, EffectiveFeature>;
  /** Groups & teams in the workspace (for naming group rules). */
  groups?: DistributionGroup[];
}

// ─── catalogue changes by Console Admins ──────────────────────────────────────

export const FEATURE_ROLLOUTS = ['live', 'beta', 'locked', 'off'] as const;
export type FeatureRollout = (typeof FEATURE_ROLLOUTS)[number];
export const FEATURE_ROLLOUT_INFO: Record<FeatureRollout, { label: string; hint: string }> = {
  live: { label: 'Live', hint: 'Available wherever plans allow it' },
  beta: { label: 'Beta', hint: 'Available wherever plans allow it, marked Beta' },
  locked: { label: 'Locked everywhere', hint: 'Visible with a lock for everyone, can’t be used' },
  off: { label: 'Off everywhere', hint: 'Switched off for everyone, whatever the plan' },
};

/** POST /v1/platform/features (custom) or PUT /v1/platform/features/:key (any). */
export const FeatureInputSchema = z.object({
  label: z.string().trim().min(1).max(80),
  category: z.enum(FEATURE_CATEGORIES),
  description: z.string().trim().max(240).default(''),
  audiences: z.array(z.enum(PLAN_AUDIENCES)).min(1).max(2),
  units: z.array(z.enum(LIMIT_UNITS)).max(2).default([]),
  rollout: z.enum(FEATURE_ROLLOUTS).default('live'),
  /** Price of this feature as an add-on, minor units per month (null = not sold alone). */
  addOnPrice: z.number().int().min(0).max(100_000_000).nullable().default(null),
  dependsOn: z.array(FeatureKeySchema).max(10).default([]),
  // Absent = keep what is set (docs/feature-control.md).
  /** What people get when their plan doesn't mention the feature; null = the built-in value. */
  defaultAccess: z.enum(FEATURE_ACCESS).nullable().optional(),
  /** Keeps working where it is already used, but its buttons and menu entries are gone. */
  hidden: z.boolean().optional(),
  /** Workspaces can't turn it off for their people. */
  mandatory: z.boolean().optional(),
  /** Place in its module (null = the built-in order). */
  order: z.number().int().min(0).max(9999).nullable().optional(),
});
export type FeatureInput = z.input<typeof FeatureInputSchema>;
export const CustomFeatureCreateSchema = FeatureInputSchema.extend({ key: FeatureKeySchema });

/** A feature as the console sees it: definition, Console Admin changes and adoption. */
export interface CatalogueFeature extends FeatureDefinition {
  rollout: FeatureRollout;
  addOnPrice: number | null;
  /** How many plans include it (on), lock it, or turn it off. */
  plans: { on: number; locked: number; off: number };
  /** People who used it in the last 30 days (server-counted features). */
  usersLast30Days: number;
  usesLast30Days: number;
  updatedAt: string | null;
  /** Custom features the console archived: off everywhere, restorable, then deletable. */
  archivedAt: string | null;
  /** Works, but has no buttons or menu entries. */
  hidden?: boolean;
  /** Place in its module (null = the built-in order). */
  order?: number | null;
}

// ─── add-ons ────────────────────────────────────────────────────────────────

export const AddOnInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(240).default(''),
  audience: z.enum(PLAN_AUDIENCES),
  currency: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{3}$/),
  /** Minor units per period. */
  price: z.number().int().min(0).max(100_000_000),
  interval: z.enum(['month', 'year', 'once']).default('month'),
  /** Unlocks features and adds to their limits (added on top of the plan). */
  rules: FeatureRulesSchema,
  active: z.boolean().default(true),
});
export type AddOnInput = z.input<typeof AddOnInputSchema>;
export interface AddOn extends z.infer<typeof AddOnInputSchema> {
  addOnId: string;
  updatedAt: string;
}

/** PUT /v1/platform/orgs/:tenantId/addons and /v1/platform/people/:tenantId/:userId/addons */
export const AssignAddOnsSchema = z.object({
  addOns: z
    .array(
      z.object({ addOnId: z.string().min(1).max(64), quantity: z.number().int().min(1).max(1000) }),
    )
    .max(50),
});

// ─── overrides ──────────────────────────────────────────────────────────────

/**
 * Rules for one workspace or one person on top of the plan. Console Admins can grant or take
 * away; workspace owners can only take away within their plan (a role or a member).
 */
export const OverrideInputSchema = z.object({
  rules: FeatureRulesSchema,
  note: z.string().trim().max(200).default(''),
});
export type OverrideInput = z.input<typeof OverrideInputSchema>;

export const OVERRIDE_SUBJECTS = ['workspace', 'role', 'member', 'group'] as const;
export type OverrideSubject = (typeof OVERRIDE_SUBJECTS)[number];

export interface EntitlementOverride {
  subject: OverrideSubject;
  /** Role name, user id or group id; null for the whole workspace. */
  subjectId: string | null;
  /** Person's or group's name when known (role names are shown by the apps). */
  subjectName?: string | null;
  by: 'platform' | 'workspace';
  rules: FeatureRules;
  note: string;
  updatedAt: string;
  updatedByName: string | null;
}

/** PUT /v1/platform/people/:tenantId/:userId/plan — a personal account's plan. */
export const AssignPersonalPlanSchema = z.object({
  planId: z.string().min(1).max(64).nullable(),
  /** null = no end. */
  until: z.string().datetime().nullable().default(null),
});

// ─── what the apps read ─────────────────────────────────────────────────────

export interface LimitUsage {
  unit: LimitUnit;
  period: LimitPeriod;
  days: number | null;
  scope: LimitScope;
  amount: number;
  used: number;
  remaining: number;
  /** When this window starts again. */
  resetsAt: string;
}

export interface EffectiveFeature {
  key: string;
  access: FeatureAccess;
  /** Why it isn't on: plan, switched off everywhere, a workspace rule or a dependency. */
  reason: 'plan' | 'rollout' | 'workspace' | 'dependency' | null;
  beta: boolean;
  limits: LimitUsage[];
  allow: string[] | null;
  /** 80% or more of a limit is used. */
  warning: boolean;
  /** A limit is used up. */
  exhausted: boolean;
  /** The console hid it: apps drop its buttons and menu entries (absent = shown). */
  hidden?: boolean;
}

/** GET /v1/me/entitlements */
export interface MyEntitlements {
  audience: PlanAudience;
  plan: { planId: string; name: string; color: string | null } | null;
  /** The plan comes from your workspace (enterprise) or is your own (personal). */
  source: 'workspace' | 'personal' | 'default' | 'none';
  /** Only features that are not plain on-and-unlimited, plus every limited one. */
  features: Record<string, EffectiveFeature>;
  /** Plans you (or your workspace owner) could move to. */
  upgrades: { planId: string; name: string; color: string | null; highlight: string | null }[];
  /** Who can upgrade: you (personal), the workspace owner, or nobody (no paid plans). */
  upgradeBy: 'me' | 'owner' | null;
  /** The console's menu settings (Sections & menus), only sections it changed. */
  sections: Record<string, SectionSetting>;
  /** Features the console renamed: key → the name to show. */
  labels?: Record<string, string>;
  computedAt: string;
}

/** `details` of a FORBIDDEN error when a plan blocks something. */
export interface PlanBlockDetails {
  reason: 'plan';
  feature: string;
  label: string;
  kind: 'locked' | 'limit';
  limit?: LimitUsage;
  upgradeBy: 'me' | 'owner' | null;
}

/**
 * Looks (icons, themes, backgrounds, avatars, text designs) are for everybody: no plan locks or limits
 * them (Kunal, 31 December 2026). The emergency switch, a rollout and a rule the console or a workspace
 * sets for its own people still count.
 */
export const inEveryPlan = (f: Pick<FeatureDefinition, 'category' | 'builtIn'>): boolean =>
  f.builtIn && f.category === 'personalisation';

export function isPlanBlock(details: unknown): details is PlanBlockDetails {
  return (
    !!details && typeof details === 'object' && (details as { reason?: unknown }).reason === 'plan'
  );
}

/**
 * A feature's button should be there and work: on, not used up and not hidden by the console.
 * Absent features are on and unlimited.
 */
export function featureUsable(e: MyEntitlements | null | undefined, key: string): boolean {
  const x = e?.features[key];
  return !x || (x.access === 'on' && !x.exhausted && !x.hidden);
}

/**
 * A feature's button should be shown at all: a locked or used-up feature still shows (tapping it
 * explains why), one that is off or hidden doesn't.
 */
export function featureShown(e: MyEntitlements | null | undefined, key: string): boolean {
  const x = e?.features[key];
  return !x || (x.access !== 'off' && !x.hidden);
}

/** A choice (app icon group, palette) is allowed. */
export function choiceAllowed(
  e: MyEntitlements | null | undefined,
  key: string,
  id: string,
): boolean {
  const x = e?.features[key];
  if (!x) return true;
  if (x.access !== 'on') return false;
  return !x.allow || x.allow.includes(id);
}

/**
 * An avatar sticker or reaction may be used: Avatar stickers is on and at least one of the
 * sticker's packs is allowed (a reaction can sit in several packs).
 */
export function avatarPacksAllowed(
  e: MyEntitlements | null | undefined,
  packs: readonly string[],
): boolean {
  const x = e?.features['avatar.stickers'];
  if (!x) return true;
  if (x.access !== 'on' || x.exhausted) return false;
  return !x.allow || packs.some((p) => x.allow!.includes(p));
}

/** "12 of 50 video calls left this month" style wording. */
export function describeLimit(l: Pick<LimitUsage, 'unit' | 'period' | 'days' | 'amount'>): string {
  const per =
    l.period === 'custom'
      ? `every ${l.days} day${l.days === 1 ? '' : 's'}`
      : LIMIT_PERIOD_LABELS[l.period];
  return `${l.amount.toLocaleString()} ${LIMIT_UNIT_LABELS[l.unit]} ${per}`;
}

// ─── platform dashboard ─────────────────────────────────────────────────────

/** GET /v1/platform/dashboard */
export interface PlatformDashboard {
  people: {
    total: number;
    work: number;
    personal: number;
    activeToday: number;
    active7Days: number;
    active30Days: number;
    newLast30Days: number;
  };
  workspaces: { total: number; active: number; suspended: number; newLast30Days: number };
  /** New people per day, last 30 days (oldest first). */
  signups: { day: string; work: number; personal: number }[];
  /** Sign-ins per method in the last 30 days. */
  signInMethods: { method: string; count: number }[];
  plans: {
    planId: string | null;
    name: string;
    audience: PlanAudience;
    subscribers: number;
    color: string | null;
  }[];
  monthlyRevenue: { currency: string; amount: number }[];
  /** Top features by people using them in the last 30 days. */
  adoption: {
    key: string;
    label: string;
    category: FeatureCategory;
    users: number;
    uses: number;
  }[];
  /** Largest workspaces. */
  topWorkspaces: {
    tenantId: string;
    name: string;
    members: number;
    planName: string | null;
    ownerName: string | null;
  }[];
}

/** GET /v1/admin/entitlements — what a workspace owner sees under Administration → Plan & features. */
export interface WorkspaceEntitlementsView {
  plan: { planId: string; name: string; color: string | null } | null;
  features: FeatureDefinition[];
  /** What SampConnect allocated to the workspace: the ceiling for everything shared below. */
  effective: Record<string, EffectiveFeature>;
  /** How the workspace shares it: rules for roles, groups and people (never above the ceiling). */
  restrictions: EntitlementOverride[];
  /** Groups & teams that features can be shared with. */
  groups: DistributionGroup[];
  /** Whether the person asking may change the sharing. */
  canEdit: boolean;
  /**
   * Features the person asking has themselves, when that is less than the whole allocation
   * (an admin with the Share features power): they can only share these. Null = the whole
   * allocation (the owner and full super admins).
   */
  yours: Record<string, FeatureAccess> | null;
  /** The person asking, so the app can mark their own row (nobody changes their own rules). */
  selfId: string;
}

export interface DistributionGroup {
  groupId: string;
  name: string;
  color: string;
  memberCount: number;
}

// ─── allocation history (docs/feature-allocation.md) ─────────────────────────

/** One feature that changed in one save. null = no rule (follows the level above). */
export interface AllocationChange {
  feature: string;
  label: string;
  before: FeatureRule | null;
  after: FeatureRule | null;
}

/** A setting (workspace limit, admin access) that changed, as plain values. */
export interface AllocationFieldChange {
  field: string;
  label: string;
  before: unknown;
  after: unknown;
}

export const ALLOCATION_ACTIONS = [
  'features.allocated_by_sampconnect',
  'features.shared_in_workspace',
  'tenant.limits_changed_by_platform',
  'admin.promoted',
  'admin.access_changed',
  'admin.demoted',
  'admin.primary_transferred',
] as const;

export interface AllocationHistoryEntry {
  id: string;
  at: string;
  action: string;
  /** SampConnect's console, or someone in the workspace. */
  by: 'sampconnect' | 'workspace';
  actorName: string;
  /** Who or what it applies to. */
  subject: { kind: OverrideSubject | 'limits' | 'admin'; id: string | null; name: string };
  changes: AllocationChange[];
  fields: AllocationFieldChange[];
  note: string;
  ip: string | null;
}

/** GET /v1/platform/orgs/:tenantId/allocation-history · GET /v1/admin/entitlements/history */
export interface AllocationHistoryPage {
  entries: AllocationHistoryEntry[];
  nextBefore: string | null;
}

/** Status of one feature for one workspace, as the console's allocation board shows it. */
export type AllocationStatus = 'enabled' | 'limited' | 'locked' | 'disabled';

export function allocationStatus(e: Pick<EffectiveFeature, 'access' | 'limits'>): AllocationStatus {
  if (e.access === 'off') return 'disabled';
  if (e.access === 'locked') return 'locked';
  return e.limits.length ? 'limited' : 'enabled';
}

export const ALLOCATION_STATUS_INFO: Record<AllocationStatus, { label: string; hint: string }> = {
  enabled: { label: 'Enabled', hint: 'Included with no limit' },
  limited: { label: 'Restricted', hint: 'Included with usage limits' },
  locked: { label: 'Locked', hint: 'Shown with an upgrade prompt, can’t be used or shared' },
  disabled: { label: 'Disabled', hint: 'Hidden: the workspace doesn’t see it at all' },
};

/**
 * The plan feature behind each integration people can be given (docs/integration-hub.md →
 * Plans): plans, the console's allocation and the workspace's sharing decide it like any other
 * feature, on top of the integration's own access rule.
 */
export function integrationFeatureOf(integrationId: string): string | null {
  if (integrationId === 'sampforce.calendar') return 'integrations.sampforce';
  if (integrationId.startsWith('calendar.')) return 'integrations.calendars';
  return null;
}
