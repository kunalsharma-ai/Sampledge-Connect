import { z } from 'zod';
import {
  insightChange,
  InsightsQuerySchema,
  addDays,
  type InsightContent,
  type InsightContentDetail,
  type InsightCount,
  type InsightGranularity,
  type ResolvedPeriod,
} from './insights.js';
import { POST_FORMAT_LABEL, type PostFormat } from './posts.js';

/**
 * Analytics & Insights hub (docs/insights.md): one catalogue of sections and metrics shared by
 * the server, the web, the phone and the reports, so a number always has the same name, unit
 * and definition wherever it is shown.
 *
 * Every value is counted from real activity. A metric that can't be known is null (shown as
 * "–" with its reason), never a guess.
 */

// ─── sections ────────────────────────────────────────────────────────────────

export const HUB_GROUPS = [
  { id: 'summary', label: 'Summary' },
  { id: 'social', label: 'Social' },
  { id: 'connect', label: 'Communication' },
  { id: 'progress', label: 'Progress' },
  { id: 'tools', label: 'Tools' },
] as const;
export type HubGroup = (typeof HUB_GROUPS)[number]['id'];

export interface HubSectionInfo {
  id: string;
  label: string;
  /** For the phone's chips and narrow menus. */
  short: string;
  group: HubGroup;
  blurb: string;
}

export const HUB_SECTIONS = [
  {
    id: 'overview',
    label: 'Overview',
    short: 'Overview',
    group: 'summary',
    blurb: 'Everything you do on SampConnect, in one place',
  },
  {
    id: 'insights',
    label: 'Smart insights',
    short: 'Insights',
    group: 'summary',
    blurb: 'Patterns found in your own numbers, with the evidence behind each one',
  },
  {
    id: 'social',
    label: 'Social analytics',
    short: 'Social',
    group: 'social',
    blurb: 'Your posts: reach, impressions, reactions and what they led to',
  },
  {
    id: 'audience',
    label: 'Audience insights',
    short: 'Audience',
    group: 'social',
    blurb: 'Who follows you, how that grows and when they are active',
  },
  {
    id: 'content',
    label: 'Content performance',
    short: 'Content',
    group: 'social',
    blurb: 'Every post and status ranked, by format, topic and publishing time',
  },
  {
    id: 'engagement',
    label: 'Engagement analytics',
    short: 'Engagement',
    group: 'social',
    blurb: 'How people interact with you, broken down by type and audience',
  },
  {
    id: 'stories',
    label: 'Stories & status',
    short: 'Stories',
    group: 'social',
    blurb: 'Views, completion and retention of your statuses',
  },
  {
    id: 'networking',
    label: 'Networking analytics',
    short: 'Networking',
    group: 'social',
    blurb: 'Profile visits, search appearances and connections',
  },
  {
    id: 'communication',
    label: 'Communication analytics',
    short: 'Chats',
    group: 'connect',
    blurb: 'Your messaging habits, counted without reading any message',
  },
  {
    id: 'calls',
    label: 'Calling & meetings',
    short: 'Calls',
    group: 'connect',
    blurb: 'Voice and video calls, meetings and attendance',
  },
  {
    id: 'groups',
    label: 'Groups & communities',
    short: 'Groups',
    group: 'connect',
    blurb: 'Activity in your groups, channels and communities',
  },
  {
    id: 'productivity',
    label: 'Productivity',
    short: 'Productivity',
    group: 'progress',
    blurb: 'What you completed. Screen time is never counted',
  },
  {
    id: 'streaks',
    label: 'Gamification & streaks',
    short: 'Streaks',
    group: 'progress',
    blurb: 'Streaks, challenges and your place on the leaderboard',
  },
  {
    id: 'rewards',
    label: 'Rewards & achievements',
    short: 'Rewards',
    group: 'progress',
    blurb: 'SampCoins, badges and milestones you earned',
  },
  {
    id: 'goals',
    label: 'Goals & performance',
    short: 'Goals',
    group: 'tools',
    blurb: 'Set a target and watch real activity move you towards it',
  },
  {
    id: 'reports',
    label: 'Reports & exports',
    short: 'Reports',
    group: 'tools',
    blurb: 'Build, save, download and print your own reports',
  },
] as const satisfies readonly HubSectionInfo[];
export type HubSectionId = (typeof HUB_SECTIONS)[number]['id'];

/** Sections that show numbers for a period (Goals and Reports are tools with their own data). */
export const HUB_DATA_SECTIONS = HUB_SECTIONS.map((s) => s.id).filter(
  (id) => id !== 'goals' && id !== 'reports',
) as Exclude<HubSectionId, 'goals' | 'reports'>[];
export type HubDataSectionId = (typeof HUB_DATA_SECTIONS)[number];
export const hubSection = (id: string): HubSectionInfo | undefined =>
  HUB_SECTIONS.find((s) => s.id === id);

// ─── metrics ─────────────────────────────────────────────────────────────────

/**
 * count: a number of things. percent: 0–100. duration: seconds. days: a number of days.
 * points: reward points.
 */
export type HubUnit = 'count' | 'percent' | 'duration' | 'days' | 'points';

export interface HubMetricInfo {
  label: string;
  unit: HubUnit;
  /** The section a click on it opens. */
  section: HubDataSectionId;
  /** How it is counted, in plain words ("How we count"). */
  how: string;
  /** Going up is good (default), bad (missed calls) or neither. */
  up?: 'good' | 'bad' | 'neutral';
  /** A running total or a state now, not a sum of the period's days. */
  level?: true;
  /** Can be a goal: a count that adds up from the goal's first day. */
  goal?: string;
}

const m = (
  label: string,
  section: HubDataSectionId,
  how: string,
  more: Partial<Omit<HubMetricInfo, 'label' | 'section' | 'how'>> = {},
): HubMetricInfo => ({ label, section, how, unit: 'count', ...more });

const NAMELESS = 'People are counted, never named.';

export const HUB_METRICS = {
  // Audience and networking
  followers: m('Followers', 'audience', 'People following you at the end of the period.', {
    level: true,
  }),
  followersGained: m('New followers', 'audience', 'People who started following you.', {
    goal: 'Gain new followers',
  }),
  followersLost: m('Unfollows', 'audience', `People who stopped following you. ${NAMELESS}`, {
    up: 'bad',
  }),
  netFollowers: m('Net follower growth', 'audience', 'New followers minus unfollows.'),
  audienceGrowth: m(
    'Audience growth',
    'audience',
    'Net new followers ÷ followers at the start of the period × 100. Empty when you started with none.',
    { unit: 'percent' },
  ),
  audienceRetention: m(
    'Audience retention',
    'audience',
    'Followers you had at the start who still followed at the end ÷ followers at the start × 100.',
    { unit: 'percent' },
  ),
  audienceEngaged: m(
    'Engaged people',
    'audience',
    `Different people who reacted, commented, replied, shared, saved or clicked. ${NAMELESS}`,
  ),
  connections: m('Connections', 'networking', 'Your connections at the end of the period.', {
    level: true,
  }),
  connectionsGained: m('New connections', 'networking', 'Connections made in the period.', {
    goal: 'Make new connections',
  }),
  connectionsLost: m('Connections removed', 'networking', 'Connections that ended.', {
    up: 'bad',
  }),
  requestsReceived: m('Requests received', 'networking', 'Connection requests sent to you.'),
  requestsSent: m('Requests sent', 'networking', 'Connection requests you sent.', {
    up: 'neutral',
  }),
  requestsPending: m('Pending requests', 'networking', 'Requests waiting for your answer now.', {
    level: true,
    up: 'neutral',
  }),
  requestAcceptRate: m(
    'Request acceptance',
    'networking',
    'Of the requests you sent in the period, the share accepted so far.',
    { unit: 'percent' },
  ),
  profileVisits: m(
    'Profile visits',
    'networking',
    `Times someone else opened your profile. The same person within 30 minutes counts once. ${NAMELESS}`,
    { goal: 'Get profile visits' },
  ),
  profileVisitors: m('Unique visitors', 'audience', `Different people who visited. ${NAMELESS}`),
  returningVisitors: m(
    'Returning visitors',
    'audience',
    `Visitors in the period who had also visited on an earlier day. ${NAMELESS}`,
  ),
  searchAppearances: m(
    'Search appearances',
    'networking',
    'Times you appeared in someone’s search results, once per person per day.',
  ),
  profileClicks: m(
    'Profile interactions',
    'networking',
    'Clicks on the links and buttons of your profile, such as website, message or connect.',
  ),
  visitConversion: m('Visit to follow', 'networking', 'New followers ÷ profile visits × 100.', {
    unit: 'percent',
  }),

  // Posts and content
  postsPublished: m('Posts published', 'social', 'Posts that went live in the period.', {
    goal: 'Publish posts',
  }),
  postsScheduled: m('Scheduled posts', 'social', 'Posts waiting for their publishing time now.', {
    level: true,
    up: 'neutral',
  }),
  postsDraft: m('Draft posts', 'social', 'Unfinished posts you have now.', {
    level: true,
    up: 'neutral',
  }),
  postImpressions: m(
    'Post impressions',
    'social',
    'Times your posts were shown on someone’s screen. The same person within 30 minutes counts once.',
    { goal: 'Get post impressions' },
  ),
  postReach: m('Post reach', 'social', `Different people who saw a post of yours. ${NAMELESS}`),
  reach: m(
    'Total reach',
    'engagement',
    `Different people who saw at least one of your posts or statuses. ${NAMELESS}`,
  ),
  impressions: m('Impressions', 'engagement', 'Post impressions plus status views.'),
  engagements: m(
    'Content interactions',
    'engagement',
    'Reactions, comments, replies, shares, reposts, saves and link clicks on your posts and statuses. Undoing one takes it off again.',
    { goal: 'Get content interactions' },
  ),
  engagementRate: m(
    'Engagement rate',
    'engagement',
    'Content interactions ÷ impressions × 100. Empty when nothing was shown.',
    { unit: 'percent' },
  ),
  reachEngagementRate: m(
    'Interactions per person reached',
    'engagement',
    'Content interactions ÷ total reach × 100. It can pass 100% when people interact more than once.',
    { unit: 'percent' },
  ),
  engagementPerPost: m(
    'Average per post',
    'social',
    'Interactions with posts that had any activity in the period ÷ how many those are.',
  ),
  reactions: m(
    'Likes & reactions',
    'engagement',
    'Likes and reactions on your posts and statuses.',
  ),
  comments: m('Comments', 'engagement', 'Comments on your posts and statuses.'),
  replies: m('Replies', 'engagement', 'Replies to comments and private replies to your statuses.'),
  shares: m('Shares & reposts', 'engagement', 'Shares, reposts and quote posts of your content.'),
  reposts: m('Reposts', 'engagement', 'Reposts and quote posts of your posts.'),
  saves: m('Saves', 'engagement', 'Times people saved your posts.'),
  linkClicks: m('Link clicks', 'social', 'Clicks on links in your posts.'),
  mentions: m(
    'Mentions & tags',
    'engagement',
    'Posts by other people that mention your Connect ID.',
  ),
  videoWatch: m('Video watch time', 'social', 'Time people spent playing your videos.', {
    unit: 'duration',
  }),
  visitsFromPosts: m(
    'Profile visits from posts',
    'social',
    'Profile visits by someone who saw one of your posts in the 30 minutes before.',
  ),
  followsFromPosts: m(
    'Follows after a post',
    'content',
    'New followers who saw one of your posts in the 24 hours before following.',
  ),

  // Stories
  storiesPublished: m('Stories published', 'stories', 'Statuses you posted.', {
    goal: 'Publish stories',
  }),
  storyViews: m('Story views', 'stories', 'Views of your statuses, never counting your own.'),
  storyViewers: m('Unique viewers', 'stories', `Different people who watched. ${NAMELESS}`),
  storyCompletion: m(
    'Completion rate',
    'stories',
    'Viewers who watched a status to its end ÷ all its viewers × 100, for statuses where that was measured.',
    { unit: 'percent' },
  ),
  storyReplies: m('Story replies', 'stories', 'Private replies and comments on your statuses.'),
  storyReactions: m('Story reactions', 'stories', 'Likes and emoji reactions on your statuses.'),
  storyShares: m('Story shares', 'stories', 'People your statuses were shared with.'),
  storyInteractions: m(
    'Story interactions',
    'stories',
    'Reactions, comments, replies and shares together.',
  ),
  storyEngagementRate: m(
    'Story engagement rate',
    'stories',
    'Story interactions ÷ story views × 100.',
    { unit: 'percent' },
  ),
  storiesLive: m('Live now', 'stories', 'Your statuses that have not expired yet.', {
    level: true,
    up: 'neutral',
  }),

  // Communication
  messagesSent: m(
    'Messages sent',
    'communication',
    'Messages you sent in chats you are part of, counted when sent. Contents are never read.',
    { goal: 'Send messages' },
  ),
  messagesReceived: m(
    'Messages received',
    'communication',
    'Messages other people sent in your chats, groups and channels.',
    { up: 'neutral' },
  ),
  conversationsActive: m(
    'Active conversations',
    'communication',
    'Chats with at least one message in the period.',
  ),
  conversationsDirect: m(
    'Individual chats',
    'communication',
    'Active one-to-one chats in the period.',
  ),
  conversationsGroup: m(
    'Group chats',
    'communication',
    'Active groups and channels in the period.',
  ),
  conversationsNew: m('New conversations', 'communication', 'Chats you joined or started.'),
  conversationsUnread: m(
    'Unread conversations',
    'communication',
    'Chats with unread messages now.',
    {
      level: true,
      up: 'bad',
    },
  ),
  meaningfulConversations: m(
    'Meaningful conversations',
    'communication',
    'Chats with at least 5 messages in the period where you and someone else each sent 2 or more.',
    { goal: 'Take part in conversations' },
  ),
  voiceMessages: m('Voice messages', 'communication', 'Voice messages you sent.'),
  mediaMessages: m('Photos & videos', 'communication', 'Messages you sent with a photo or video.'),
  documentsShared: m('Documents shared', 'communication', 'Messages you sent with another file.'),
  linksShared: m(
    'Links shared',
    'communication',
    'Text messages you sent that contain a web link. Which link is not kept.',
  ),
  messageReactions: m(
    'Reactions received',
    'communication',
    'Reactions other people put on messages you sent in the period.',
  ),
  messageReplies: m('Replies sent', 'communication', 'Messages you sent as a reply to another.'),
  deliveredRate: m(
    'Delivered',
    'communication',
    'Your one-to-one messages of the period that reached the other person’s device ÷ all of them × 100.',
    { unit: 'percent' },
  ),
  readRate: m(
    'Read',
    'communication',
    'Your one-to-one messages that were read ÷ those sent to people who share read receipts × 100.',
    { unit: 'percent' },
  ),
  responseTime: m(
    'Average response time',
    'communication',
    'In one-to-one chats, the average time from the first message you had not answered to your reply. Replies after more than 24 hours are left out.',
    { unit: 'duration', up: 'bad' },
  ),

  // Calls
  callsVoice: m('Voice calls', 'calls', 'Voice calls you made, took or missed.'),
  callsVideo: m('Video calls', 'calls', 'Video calls you made, took or missed.'),
  callsIncoming: m('Incoming calls', 'calls', 'Calls someone else started.', { up: 'neutral' }),
  callsOutgoing: m('Outgoing calls', 'calls', 'Calls you started.', { up: 'neutral' }),
  callsAnswered: m('Answered', 'calls', 'Incoming calls you joined.'),
  callsMissed: m('Missed', 'calls', 'Incoming calls that ended without you answering.', {
    up: 'bad',
  }),
  callsDeclined: m('Declined', 'calls', 'Incoming calls you declined.', { up: 'neutral' }),
  callsFailed: m(
    'Failed',
    'calls',
    'Calls you started that could not reach the other person (offline or unreachable).',
    { up: 'bad' },
  ),
  callSeconds: m('Time in calls', 'calls', 'Time between joining and leaving each call.', {
    unit: 'duration',
  }),
  callAverage: m('Average call', 'calls', 'Time in calls ÷ calls you were connected on.', {
    unit: 'duration',
    up: 'neutral',
  }),
  callsGroup: m('Group calls', 'calls', 'Calls with three or more people.'),
  callsScreen: m('Screen shares', 'calls', 'Times you shared your screen in a call.'),
  callSuccessRate: m(
    'Connection success',
    'calls',
    'Calls you started that someone joined ÷ calls you started × 100.',
    { unit: 'percent' },
  ),
  callDrops: m(
    'Dropped connections',
    'calls',
    'Times your connection to a call was lost without you hanging up.',
    { up: 'bad' },
  ),

  // Meetings
  meetingsCreated: m(
    'Meetings scheduled',
    'calls',
    'Meetings you organized that start in the period.',
  ),
  meetingsCompleted: m('Meetings held', 'calls', 'Your meetings that took place: someone joined.'),
  meetingsCancelled: m('Meetings cancelled', 'calls', 'Your meetings that were cancelled.', {
    up: 'bad',
  }),
  meetingsAttended: m(
    'Meetings attended',
    'calls',
    'Meetings whose call you joined, started from 30 minutes before the meeting until its end.',
    { goal: 'Attend meetings' },
  ),
  meetingsMissed: m(
    'Meetings missed',
    'calls',
    'Meetings that took place without you and that you had not declined.',
    { up: 'bad' },
  ),
  meetingAttendance: m(
    'Average attendance',
    'calls',
    'Of the people invited to your meetings that took place, the share who joined.',
    { unit: 'percent' },
  ),
  meetingSeconds: m('Time in meetings', 'calls', 'Your time on the calls of those meetings.', {
    unit: 'duration',
    up: 'neutral',
  }),
  meetingAverage: m('Average meeting', 'calls', 'Time in meetings ÷ meetings attended.', {
    unit: 'duration',
    up: 'neutral',
  }),
  meetingFiles: m(
    'Files in meeting chats',
    'calls',
    'Files anyone shared in a meeting’s chat while it took place.',
  ),

  // Groups
  groupsActive: m('Active groups', 'groups', 'Groups and channels with a message in the period.'),
  groupsJoined: m('Groups joined', 'groups', 'Groups, channels and communities you joined.'),
  groupsCreated: m('Groups created', 'groups', 'Groups, channels and communities you started.'),
  groupsTotal: m('Groups you are in', 'groups', 'Groups, channels and communities now.', {
    level: true,
  }),
  groupMessages: m('Group messages', 'groups', 'Messages by everyone in your groups and channels.'),
  groupParticipation: m(
    'Your group messages',
    'groups',
    'Messages you sent in groups and channels.',
    {
      goal: 'Take part in groups',
    },
  ),
  groupReactions: m(
    'Group reactions',
    'groups',
    'Reactions on messages in your groups and channels.',
  ),
  groupMembersNew: m('New members', 'groups', 'People who joined your groups and channels.'),
  groupCalls: m('Calls in groups', 'groups', 'Calls started in your groups and channels.'),

  // Productivity
  activeDays: m(
    'Active days',
    'productivity',
    'Days with at least one completed action: a message sent, a call joined, a task finished, or a post or status published.',
    { unit: 'days', goal: 'Be active on days' },
  ),
  activeHours: m(
    'Active hours a day',
    'productivity',
    'On active days, the average number of different hours in which you sent a message or joined a call. This is not screen time.',
  ),
  consistency: m('Consistency', 'productivity', 'Active days ÷ days in the period × 100.', {
    unit: 'percent',
  }),
  actionsCompleted: m(
    'Completed actions',
    'productivity',
    'Messages sent, calls joined, tasks finished, approvals decided, and posts and statuses published.',
  ),
  tasksCompleted: m(
    'Tasks completed',
    'productivity',
    'Tasks assigned to you that were finished.',
    {
      goal: 'Complete tasks',
    },
  ),
  tasksCreated: m('Tasks created', 'productivity', 'Tasks you created.', { up: 'neutral' }),
  tasksOnTime: m(
    'Finished on time',
    'productivity',
    'Of your finished tasks with a due date, the share finished by it.',
    { unit: 'percent' },
  ),
  approvalsDecided: m(
    'Approvals decided',
    'productivity',
    'Approvals you were an approver of that were decided.',
  ),

  // Streaks
  streakCurrent: m('Current streak', 'streaks', 'Your best running streak of any kind.', {
    unit: 'days',
    level: true,
    goal: 'Reach a streak',
  }),
  streakLongest: m('Longest streak', 'streaks', 'The longest streak you ever had.', {
    unit: 'days',
    level: true,
  }),
  streakActiveDays: m(
    'Days counted',
    'streaks',
    'Days in the period that counted for any streak.',
    {
      unit: 'days',
    },
  ),
  streaksBroken: m(
    'Streaks ended',
    'streaks',
    'Streaks of 2 or more days that ended in the period.',
    {
      up: 'bad',
    },
  ),
  streaksRecovered: m(
    'Streaks recovered',
    'streaks',
    'Lost streaks you brought back in the period.',
  ),
  freezesUsed: m('Freezes used', 'streaks', 'Days in the period a streak freeze protected.', {
    up: 'neutral',
  }),
  leaderboardRank: m(
    'Rank this week',
    'streaks',
    'Your place by SampCoins this week among your connections. Empty when you have no SampCoins yet or hide yourself.',
    { level: true, up: 'neutral' },
  ),
  challengesToday: m('Challenges done today', 'streaks', 'Today’s missions you finished.', {
    level: true,
  }),

  // Rewards
  pointsEarned: m('SampCoins earned', 'rewards', 'Activity SampCoins credited in the period.', {
    unit: 'points',
    goal: 'Earn SampCoins',
  }),
  pointsTotal: m('Total SampCoins', 'rewards', 'All SampCoins you ever earned.', {
    unit: 'points',
    level: true,
  }),
  pointsAvailable: m('SampCoins to spend', 'rewards', 'SampCoins you can redeem now.', {
    unit: 'points',
    level: true,
  }),
  pointsRedeemed: m('SampCoins redeemed', 'rewards', 'SampCoins spent on rewards, ever.', {
    unit: 'points',
    level: true,
    up: 'neutral',
  }),
  badgesTotal: m('Achievement badges', 'rewards', 'Badges you have.', { level: true }),
  badgesEarned: m('New badges', 'rewards', 'Badges earned in the period.', {
    goal: 'Earn badges',
  }),
  level: m('Level', 'rewards', 'Your level, from your total SampCoins.', { level: true }),
} as const satisfies Record<string, HubMetricInfo>;
export type HubMetricId = keyof typeof HUB_METRICS;
export const HUB_METRIC_IDS = Object.keys(HUB_METRICS) as HubMetricId[];
export const hubMetric = (id: HubMetricId): HubMetricInfo => HUB_METRICS[id];

/** Metrics that can be a personal goal, with the sentence the goal form shows. */
export const GOAL_METRICS = HUB_METRIC_IDS.filter((id) => hubMetric(id).goal);

/** What each section shows first (KPI cards, in order). */
export const HUB_SECTION_METRICS: Record<HubDataSectionId, readonly HubMetricId[]> = {
  overview: [
    'followers',
    'connections',
    'connectionsGained',
    'profileVisits',
    'searchAppearances',
    'postsPublished',
    'postImpressions',
    'reach',
    'engagements',
    'reactions',
    'comments',
    'shares',
    'messagesSent',
    'meaningfulConversations',
    'callsVoice',
    'callsVideo',
    'callSeconds',
    'meetingsAttended',
    'storiesPublished',
    'storyViews',
    'groupParticipation',
    'streakCurrent',
    'badgesTotal',
    'pointsTotal',
  ],
  insights: [],
  social: [
    'postsPublished',
    'postImpressions',
    'postReach',
    'engagementRate',
    'engagementPerPost',
    'linkClicks',
    'saves',
    'reposts',
    'visitsFromPosts',
    'videoWatch',
    'postsScheduled',
    'postsDraft',
  ],
  audience: [
    'followers',
    'followersGained',
    'followersLost',
    'audienceGrowth',
    'audienceRetention',
    'profileVisitors',
    'returningVisitors',
    'audienceEngaged',
  ],
  content: [
    'postsPublished',
    'storiesPublished',
    'impressions',
    'engagements',
    'engagementPerPost',
    'followsFromPosts',
  ],
  engagement: [
    'engagements',
    'engagementRate',
    'reach',
    'reactions',
    'comments',
    'replies',
    'shares',
    'saves',
    'mentions',
    'profileClicks',
    'storyInteractions',
    'reachEngagementRate',
  ],
  stories: [
    'storiesPublished',
    'storyViews',
    'storyViewers',
    'storyCompletion',
    'storyReplies',
    'storyReactions',
    'storyShares',
    'storyEngagementRate',
    'storiesLive',
  ],
  networking: [
    'connections',
    'connectionsGained',
    'profileVisits',
    'searchAppearances',
    'requestsReceived',
    'requestsSent',
    'requestAcceptRate',
    'requestsPending',
    'profileClicks',
    'visitConversion',
  ],
  communication: [
    'messagesSent',
    'messagesReceived',
    'conversationsActive',
    'meaningfulConversations',
    'conversationsNew',
    'conversationsUnread',
    'responseTime',
    'readRate',
    'deliveredRate',
    'voiceMessages',
    'mediaMessages',
    'documentsShared',
    'linksShared',
    'messageReactions',
    'messageReplies',
  ],
  calls: [
    'callsVoice',
    'callsVideo',
    'callSeconds',
    'callAverage',
    'callsAnswered',
    'callsMissed',
    'callSuccessRate',
    'callsGroup',
    'callsScreen',
    'callDrops',
    'meetingsAttended',
    'meetingsMissed',
    'meetingsCreated',
    'meetingsCancelled',
    'meetingAttendance',
    'meetingSeconds',
  ],
  groups: [
    'groupsTotal',
    'groupsActive',
    'groupsJoined',
    'groupsCreated',
    'groupMessages',
    'groupParticipation',
    'groupMembersNew',
    'groupReactions',
    'groupCalls',
  ],
  productivity: [
    'activeDays',
    'consistency',
    'actionsCompleted',
    'activeHours',
    'tasksCompleted',
    'tasksOnTime',
    'approvalsDecided',
    'meetingsAttended',
    'postsPublished',
    'messagesSent',
  ],
  streaks: [
    'streakCurrent',
    'streakLongest',
    'streakActiveDays',
    'streaksBroken',
    'streaksRecovered',
    'freezesUsed',
    'leaderboardRank',
    'challengesToday',
  ],
  rewards: [
    'pointsEarned',
    'pointsTotal',
    'pointsAvailable',
    'pointsRedeemed',
    'badgesTotal',
    'badgesEarned',
    'level',
  ],
};

// ─── how a section is drawn (web and phone) ─────────────────────────────────

/** Which figures each section charts over time, and which it stacks. */
export const HUB_TRENDS: Partial<Record<HubDataSectionId, HubMetricId[]>> = {
  overview: ['engagements', 'postImpressions', 'followers', 'messagesSent', 'callSeconds'],
  social: [
    'postImpressions',
    'engagements',
    'linkClicks',
    'saves',
    'videoWatch',
    'visitsFromPosts',
  ],
  audience: ['followers', 'followersGained', 'netFollowers'],
  content: ['impressions', 'engagements', 'followsFromPosts'],
  engagement: ['engagements', 'reactions', 'comments', 'shares', 'mentions', 'profileClicks'],
  stories: ['storyViews', 'storyInteractions', 'storiesPublished'],
  networking: ['profileVisits', 'connections', 'connectionsGained', 'searchAppearances'],
  communication: ['messagesSent', 'messagesReceived', 'messageReactions', 'conversationsNew'],
  calls: ['callSeconds', 'meetingSeconds', 'callsMissed'],
  groups: ['groupMessages', 'groupParticipation', 'groupMembersNew', 'groupReactions'],
  productivity: ['actionsCompleted', 'tasksCompleted', 'approvalsDecided'],
  streaks: ['streakActiveDays', 'streaksBroken'],
  rewards: ['pointsEarned', 'badgesEarned'],
};
export const HUB_STACKS: Partial<
  Record<HubDataSectionId, { title: string; metrics: HubMetricId[]; side?: true }>
> = {
  audience: {
    title: 'Followers gained and lost',
    metrics: ['followersGained', 'followersLost'],
    side: true,
  },
  engagement: {
    title: 'Interactions over time',
    metrics: ['reactions', 'comments', 'replies', 'shares', 'saves', 'linkClicks'],
  },
  content: { title: 'What you published', metrics: ['postsPublished', 'storiesPublished'] },
  stories: {
    title: 'How people respond to your stories',
    metrics: ['storyReactions', 'storyReplies', 'storyShares'],
  },
  networking: {
    title: 'Connection requests',
    metrics: ['requestsReceived', 'requestsSent', 'connectionsGained'],
    side: true,
  },
  communication: {
    title: 'What you send',
    metrics: ['voiceMessages', 'mediaMessages', 'documentsShared', 'linksShared'],
    side: true,
  },
  calls: { title: 'Voice and video calls', metrics: ['callsVoice', 'callsVideo'] },
  groups: {
    title: 'New members and calls',
    metrics: ['groupMembersNew', 'groupCalls'],
    side: true,
  },
  productivity: {
    title: 'Day by day',
    metrics: ['messagesSent', 'tasksCompleted', 'approvalsDecided', 'postsPublished'],
  },
};

/** Breakdowns that are parts of one whole, with few parts. */
export const HUB_DONUTS = new Set([
  'engagementMix',
  'messageTypes',
  'chatKinds',
  'callOutcomes',
  'segments',
  'circles',
  'pointsByCategory',
  'engagementByFormat',
  'actions',
]);

// ─── Work and Connect ────────────────────────────────────────────────────────

/**
 * The two sides of the menu switch, each with its own insights (docs/insights.md → "Work and
 * Connect"). work: the workspace account only. social: the personal account only. A figure of
 * one side is never shown on, or added to, the other.
 */
export const HUB_SIDES = ['work', 'social'] as const;
export type HubSide = (typeof HUB_SIDES)[number];

const SIDE_SECTIONS: Record<HubSide, readonly HubSectionId[]> = {
  work: [
    'overview',
    'insights',
    'communication',
    'calls',
    'groups',
    'productivity',
    'goals',
    'reports',
  ],
  social: HUB_SECTIONS.map((s) => s.id).filter((id) => id !== 'productivity'),
};
/** What a section is called on one side, where that differs. */
const SIDE_INFO: Record<HubSide, Partial<Record<HubSectionId, Partial<HubSectionInfo>>>> = {
  work: {
    overview: { blurb: 'Your own work at a glance' },
    groups: {
      label: 'Groups & channels',
      blurb: 'Activity in the groups and channels you work in',
    },
  },
  social: {
    overview: { blurb: 'Your personal and social activity at a glance' },
    calls: { label: 'Calls', blurb: 'Voice and video calls with your connections' },
  },
};

export const hubSections = (side: HubSide): HubSectionInfo[] =>
  HUB_SECTIONS.filter((s) => SIDE_SECTIONS[side].includes(s.id)).map((s) => ({
    ...s,
    ...SIDE_INFO[side][s.id],
  }));
export const hubDataSections = (side: HubSide): HubDataSectionId[] =>
  HUB_DATA_SECTIONS.filter((id) => SIDE_SECTIONS[side].includes(id));
export const sectionOnSide = (id: HubSectionId, side: HubSide) => SIDE_SECTIONS[side].includes(id);

/** Meetings are booked in a workspace; an active day is counted on either side by itself. */
export const metricOnSide = (id: HubMetricId, side: HubSide): boolean =>
  id === 'activeDays'
    ? true
    : id.startsWith('meeting')
      ? side === 'work'
      : sectionOnSide(hubMetric(id).section, side);

const SIDE_OVERVIEW: Record<HubSide, readonly HubMetricId[]> = {
  work: [
    'messagesSent',
    'tasksCompleted',
    'meetingsAttended',
    'callSeconds',
    'activeDays',
    'actionsCompleted',
    'tasksCreated',
    'tasksOnTime',
    'approvalsDecided',
    'meaningfulConversations',
    'documentsShared',
    'responseTime',
    'groupParticipation',
    'callsVoice',
    'callsVideo',
    'meetingSeconds',
  ],
  social: HUB_SECTION_METRICS.overview.filter((id) => metricOnSide(id, 'social')),
};
/** What a section shows first on one side. */
export const sideMetrics = (section: HubDataSectionId, side: HubSide): readonly HubMetricId[] =>
  section === 'overview'
    ? SIDE_OVERVIEW[side]
    : HUB_SECTION_METRICS[section].filter((id) => metricOnSide(id, side));

export const sideTrends = (section: HubDataSectionId, side: HubSide): HubMetricId[] =>
  section === 'overview' && side === 'work'
    ? ['actionsCompleted', 'messagesSent', 'tasksCompleted', 'callSeconds', 'meetingSeconds']
    : (HUB_TRENDS[section] ?? []).filter((id) => metricOnSide(id, side));

export const sideStack = (section: HubDataSectionId, side: HubSide) => {
  const s = HUB_STACKS[section];
  return s && { ...s, metrics: s.metrics.filter((id) => metricOnSide(id, side)) };
};

/** The four figures an overview opens with. */
export const SIDE_LEAD: Record<HubSide, HubMetricId[]> = {
  work: ['messagesSent', 'tasksCompleted', 'meetingsAttended', 'callSeconds'],
  social: ['followers', 'engagements', 'messagesSent', 'streakCurrent'],
};

/** An overview's cards: every section that shows numbers, with the overview's figures about it. */
export const sideSectionFigures = (
  side: HubSide,
): { section: HubDataSectionId; ids: HubMetricId[] }[] =>
  hubDataSections(side)
    .filter((id) => id !== 'overview' && id !== 'insights')
    .map((section) => ({
      section,
      ids: SIDE_OVERVIEW[side].filter((id) => hubMetric(id).section === section),
    }));

/** The side of a goal made before goals had one: work figures belong to Work. */
export const goalSide = (g: { metric: HubMetricId; side?: HubSide }): HubSide =>
  g.side ?? (metricOnSide(g.metric, 'work') ? 'work' : 'social');
/** The side of a report saved before reports had one. */
export const reportSide = (c: { side?: HubSide; sections: HubDataSectionId[] }): HubSide =>
  c.side ?? (c.sections.every((id) => sectionOnSide(id, 'work')) ? 'work' : 'social');

// ─── a section's data ────────────────────────────────────────────────────────

export interface HubMetricValue {
  value: number | null;
  /** The comparison period; null when unknown. */
  previous: number | null;
  /** One number per day of the period (absent for figures that only exist as a whole). */
  series?: number[];
  previousSeries?: number[];
}

export interface HubBreakdown {
  title: string;
  unit?: HubUnit;
  items: InsightCount[];
  /** Said under the chart: what it covers or leaves out. */
  note?: string;
}

/** Weekday (0 = Sunday) × hour in the person's time zone. */
export interface HubHeatmap {
  title: string;
  /** What one count is, e.g. "messages". */
  noun: string;
  grid: number[][];
}

export interface HubGroupRow {
  conversationId: string;
  /** Which of your accounts it lives in. */
  account: 'work' | 'network';
  name: string;
  kind: 'group' | 'channel' | 'community';
  members: number;
  newMembers: number;
  messages: number;
  mine: number;
  reactions: number;
  /** You are its owner, admin or moderator: its detailed report opens. */
  admin: boolean;
}

export interface HubStoryRow extends InsightContent {
  completionRate: number | null;
  /** Position among the statuses of the same day, for the retention curve. */
  frame: number;
  expiresAt: string | null;
}

/** One day's statuses in order: how many of the first one's viewers were still there. */
export interface HubStoryRun {
  day: string;
  frames: { subjectId: string; viewers: number; retained: number | null }[];
}

export interface HubBadge {
  id: string;
  title: string;
  description: string;
  emoji: string;
  earnedAt: string | null;
}

export interface HubStreakRow {
  kind: string;
  title: string;
  emoji: string;
  color: string;
  current: number;
  longest: number;
  totalDays: number;
  status: string;
  nextMilestone: number | null;
}

export interface HubMission {
  id: string;
  title: string;
  emoji: string;
  done: boolean;
  progress: number;
  goal: number;
}

export interface HubMeetingRow {
  meetingId: string;
  title: string;
  startsAt: string;
  invited: number;
  joined: number;
  seconds: number;
  attended: boolean;
  organizer: boolean;
}

export interface HubTopic {
  tag: string;
  posts: number;
  engagements: number;
  avgEngagements: number;
}

export type HubFindingTone = 'up' | 'down' | 'record' | 'pattern' | 'idea';

/** One thing worth knowing, with the numbers it is based on. */
export interface HubFinding {
  id: string;
  tone: HubFindingTone;
  section: HubSectionId;
  area: 'growth' | 'engagement' | 'content' | 'networking' | 'activity';
  title: string;
  detail: string;
  /** The real figures behind it. */
  evidence: { label: string; value: string }[];
}

/** An insight there is not enough data for yet, and what would make it possible. */
export interface HubGap {
  id: string;
  section: HubSectionId;
  title: string;
  /** What to do for it. */
  need: string;
  have: number;
  target: number;
}

export interface HubSectionData {
  section: HubDataSectionId;
  /** The side it was counted for; absent when both accounts were asked for together. */
  side?: HubSide;
  tz: string;
  range: ResolvedPeriod;
  generatedAt: string;
  /**
   * linked: the numbers include a SampConnect Network profile. not_linked: a work account that
   * hasn't joined; its social figures are absent (not zero).
   */
  social: 'linked' | 'not_linked';
  metrics: Partial<Record<HubMetricId, HubMetricValue>>;
  breakdowns: Record<string, HubBreakdown>;
  heatmaps: Record<string, HubHeatmap>;
  /** Value per day for activity calendars (up to a year, whatever the period). */
  calendar?: { title: string; noun: string; days: { day: string; value: number }[] };
  stories?: HubStoryRow[];
  storyRuns?: HubStoryRun[];
  groups?: HubGroupRow[];
  meetings?: HubMeetingRow[];
  topics?: HubTopic[];
  badges?: HubBadge[];
  streaks?: HubStreakRow[];
  missions?: HubMission[];
  findings?: HubFinding[];
  gaps?: HubGap[];
  /** Plain sentences about limits of these numbers (retention, privacy, not measured). */
  notes: string[];
}

export const HubQuerySchema = InsightsQuerySchema.extend({
  /** 1: skip the short cache (the Refresh button). */
  fresh: z.enum(['0', '1']).optional(),
  /** Only this side's account. Absent (older apps): both together. */
  side: z.enum(HUB_SIDES).optional(),
});

/** "Photos", "Reel", "Voice"… for a post's or status's format. */
export function insightFormatLabel(format: string): string {
  const post = POST_FORMAT_LABEL[format as PostFormat];
  if (post) return post.one;
  const status: Record<string, string> = { image: 'Photo', voice: 'Voice' };
  return status[format] ?? format.charAt(0).toUpperCase() + format.slice(1);
}

// ─── content list ────────────────────────────────────────────────────────────

export const CONTENT_SORTS = [
  { id: 'best', label: 'Best performing' },
  { id: 'lowest', label: 'Lowest performing' },
  { id: 'reach', label: 'Highest reach' },
  { id: 'rate', label: 'Highest engagement rate' },
  { id: 'shares', label: 'Most shared' },
  { id: 'comments', label: 'Most commented' },
  { id: 'follows', label: 'Brought followers' },
  { id: 'newest', label: 'Newest' },
] as const;
export type ContentSort = (typeof CONTENT_SORTS)[number]['id'];

export const HubContentQuerySchema = HubQuerySchema.extend({
  sort: z.enum(CONTENT_SORTS.map((s) => s.id) as [ContentSort, ...ContentSort[]]).default('best'),
  type: z.enum(['all', 'post', 'status']).default('all'),
  format: z.string().max(24).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export const HUB_CONTENT_PAGE = 20;

export interface HubContentRow extends InsightContent {
  /** New followers who saw it in the 24 hours before following. */
  follows: number;
}
export interface HubContentPage {
  items: HubContentRow[];
  total: number;
  page: number;
  pages: number;
  /** Formats present in the period, for the filter. */
  formats: InsightCount[];
}

export interface HubContentDetail extends InsightContentDetail {
  follows: number;
  profileVisits: number;
  /** Statuses: viewers who watched to the end ÷ viewers × 100. */
  completionRate: number | null;
}

// ─── one group's report (its admins only) ─────────────────────────────────────

export interface HubGroupReport {
  conversationId: string;
  name: string;
  kind: 'group' | 'channel';
  range: ResolvedPeriod;
  tz: string;
  generatedAt: string;
  members: number;
  newMembers: number;
  previousNewMembers: number;
  messages: number;
  previousMessages: number;
  /** Members who posted at least once. */
  posters: number;
  previousPosters: number;
  reactions: number;
  calls: number;
  /** Members whose read mark reached the newest message ÷ members who share read receipts. */
  readLatestPct: number | null;
  daily: number[];
  heat: number[][];
  /** How messages spread over members: posted 0, 1–5, 6–20, more. Never names. */
  spread: InsightCount[];
}

// ─── goals ───────────────────────────────────────────────────────────────────

export const MAX_GOALS = 30;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a date as YYYY-MM-DD');

export const GoalInputSchema = z
  .object({
    metric: z.enum(HUB_METRIC_IDS as [HubMetricId, ...HubMetricId[]]),
    target: z.number().int().min(1).max(10_000_000),
    /** First day that counts. */
    startDay: day,
    /** The deadline, inclusive. */
    endDay: day,
    title: z.string().trim().max(80).default(''),
    /** Where it counts and shows: work or personal activity. */
    side: z.enum(HUB_SIDES).optional(),
  })
  .strict()
  .refine((g) => !g.side || metricOnSide(g.metric, g.side), {
    message: 'This metric isn’t counted on this side',
  })
  .refine((g) => !!hubMetric(g.metric).goal, { message: 'This metric can’t be a goal' })
  .refine((g) => g.endDay >= g.startDay, { message: 'The deadline is before the first day' })
  .refine((g) => Date.parse(g.endDay) - Date.parse(g.startDay) <= 732 * 86_400_000, {
    message: 'A goal can run for up to two years',
  });
export type GoalInput = z.input<typeof GoalInputSchema>;

export type GoalStatus = 'active' | 'paused' | 'achieved' | 'missed' | 'upcoming';
export interface InsightGoal {
  goalId: string;
  side: HubSide;
  metric: HubMetricId;
  title: string;
  target: number;
  startDay: string;
  endDay: string;
  pausedAt: string | null;
  achievedAt: string | null;
  createdAt: string;
  /** Real progress; null when its figure isn't available to this account. */
  current: number | null;
  /** 0–100. */
  percent: number;
  remaining: number;
  /** Days left including today; 0 after the deadline. */
  daysLeft: number;
  status: GoalStatus;
  /** Running goals: where an even pace would be today, as a value. */
  expected: number | null;
}

export function goalTitle(g: { metric: HubMetricId; target: number; title?: string }): string {
  if (g.title) return g.title;
  const info = hubMetric(g.metric);
  return `${info.goal ?? info.label}: ${g.target.toLocaleString('en')}${info.unit === 'days' ? (g.target === 1 ? ' day' : ' days') : ''}`;
}

/** Everything about a goal that follows from its dates and its current value. */
export function goalProgress(
  g: {
    metric: HubMetricId;
    target: number;
    startDay: string;
    endDay: string;
    pausedAt: string | null;
    achievedAt: string | null;
  },
  current: number | null,
  today: string,
): Pick<InsightGoal, 'percent' | 'remaining' | 'daysLeft' | 'status' | 'expected'> {
  const value = current ?? 0;
  const total = Math.round((Date.parse(g.endDay) - Date.parse(g.startDay)) / 86_400_000) + 1;
  const left = Math.max(0, Math.round((Date.parse(g.endDay) - Date.parse(today)) / 86_400_000) + 1);
  const reached = !!g.achievedAt || value >= g.target;
  const status: GoalStatus = reached
    ? 'achieved'
    : g.pausedAt
      ? 'paused'
      : today < g.startDay
        ? 'upcoming'
        : today > g.endDay
          ? 'missed'
          : 'active';
  const elapsed = Math.min(total, Math.max(0, total - left + 1));
  return {
    percent: Math.min(100, Math.floor((value / g.target) * 100)),
    remaining: Math.max(0, g.target - value),
    daysLeft: left,
    status,
    expected:
      status === 'active' && !hubMetric(g.metric).level
        ? Math.round((g.target * elapsed) / total)
        : null,
  };
}

// ─── reports ─────────────────────────────────────────────────────────────────

export const REPORT_FORMATS = ['pdf', 'xlsx', 'csv'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];
export const MAX_SAVED_REPORTS = 20;

export const ReportConfigSchema = InsightsQuerySchema.extend({
  sections: z
    .array(z.enum(HUB_DATA_SECTIONS as [HubDataSectionId, ...HubDataSectionId[]]))
    .min(1)
    .max(HUB_DATA_SECTIONS.length),
  /** Only these figures; absent or empty = everything in the chosen sections. */
  metrics: z
    .array(z.enum(HUB_METRIC_IDS as [HubMetricId, ...HubMetricId[]]))
    .max(200)
    .default([]),
  compare: z.boolean().default(true),
  /** Whose figures: the workspace account's or the personal one's. Absent (older apps): both. */
  side: z.enum(HUB_SIDES).optional(),
});
export type ReportConfig = z.infer<typeof ReportConfigSchema>;
export type ReportConfigInput = z.input<typeof ReportConfigSchema>;

export const SaveReportSchema = z
  .object({ name: z.string().trim().min(1).max(60), config: ReportConfigSchema })
  .strict();

export interface SavedReport {
  reportId: string;
  name: string;
  config: ReportConfig;
  createdAt: string;
  updatedAt: string;
}

export const RunReportSchema = z
  .object({
    config: ReportConfigSchema,
    format: z.enum(REPORT_FORMATS),
    title: z.string().trim().max(60).default(''),
  })
  .strict();

/** A report is made in the background; the app asks until it is ready. */
export interface ReportRun {
  runId: string;
  status: 'working' | 'ready' | 'failed';
  fileName: string | null;
  error: string | null;
}

/** A report's numbers, for the on-screen preview and printing. */
export interface ReportPreview {
  title: string;
  person: string;
  sections: HubSectionData[];
}

// ─── workspace rules ─────────────────────────────────────────────────────────

/** Months of daily summaries a workspace keeps; null = as long as the messages exist. */
export const RETENTION_CHOICES = [6, 12, 24, 36] as const;
export const InsightPolicySchema = z
  .object({
    /** Who may download reports that include this workspace's activity. */
    exports: z.enum(['everyone', 'admins', 'nobody']).default('everyone'),
    /** Group and channel admins may open their group's report. */
    groupReports: z.boolean().default(true),
    retentionMonths: z
      .union([z.literal(6), z.literal(12), z.literal(24), z.literal(36), z.null()])
      .default(null),
  })
  .strict();
export type InsightPolicy = z.infer<typeof InsightPolicySchema>;
export const DEFAULT_INSIGHT_POLICY: InsightPolicy = InsightPolicySchema.parse({});

export interface HubAccess {
  social: 'linked' | 'not_linked';
  /** Null in a personal account: no workspace rules apply. */
  policy: InsightPolicy | null;
  canExport: boolean;
  /** Why not, for the disabled buttons. */
  exportReason: string | null;
  canEditPolicy: boolean;
  /** Whole-workspace analytics (owners and admins). */
  canSeeWorkspace: boolean;
}

// ─── helpers ─────────────────────────────────────────────────────────────────

export interface SeriesBucket {
  /** First day of the bucket that is inside the period. */
  date: string;
  value: number;
}

/** Groups a daily series; `level` metrics take the last day, others add up. */
export function rollupSeries(
  from: string,
  values: readonly number[],
  g: InsightGranularity,
  level = false,
  weekStartsOn = 1,
): SeriesBucket[] {
  const out: (SeriesBucket & { key: string })[] = [];
  let date = from;
  for (const v of values) {
    const key = bucketKey(date, g, weekStartsOn);
    const last = out.at(-1);
    if (last?.key === key) last.value = level ? v : last.value + v;
    else out.push({ key, date, value: v });
    date = addDays(date, 1);
  }
  return out.map(({ date, value }) => ({ date, value }));
}

function bucketKey(d: string, g: InsightGranularity, ws: number): string {
  if (g === 'day') return d;
  if (g === 'month') return d.slice(0, 7);
  if (g === 'quarter') return `${d.slice(0, 4)}q${Math.floor((Number(d.slice(5, 7)) - 1) / 3)}`;
  const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
  return addDays(d, -((dow - ws + 7) % 7));
}

/** "1 h 24 min", "3 min", "45 s". */
/**
 * A smooth line through the points that never rises above or dips below them (monotone cubic),
 * so a curve shows no peak that was not there.
 */
export function smoothPath(pts: [number, number][]): string {
  if (!pts.length) return '';
  const slope = pts.slice(1).map(([x, y], i) => (y - pts[i]![1]) / (x - pts[i]![0] || 1));
  const at = pts.map((_, i) => {
    const a = slope[i - 1];
    const b = slope[i];
    if (a === undefined || b === undefined) return a ?? b ?? 0;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return pts.reduce((d, [x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = pts[i - 1]!;
    const third = (x - px) / 3;
    return `${d} C${px + third},${py + at[i - 1]! * third} ${x - third},${y - at[i]! * third} ${x},${y}`;
  }, '');
}

export function durationText(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

/** A metric's value as people read it; null is "–". */
export function hubValueText(v: number | null | undefined, unit: HubUnit): string {
  if (v === null || v === undefined) return '–';
  if (unit === 'duration') return durationText(v);
  const n = (Math.round(v * 10) / 10).toLocaleString('en');
  return unit === 'percent' ? `${n}%` : n;
}

/**
 * The change since the period before, in words, and whether it is good news. Null when there is
 * nothing to compare with: no percentage is ever shown against zero.
 */
export function hubChange(
  id: HubMetricId,
  v: Pick<HubMetricValue, 'value' | 'previous'>,
): { text: string; direction: -1 | 0 | 1; good: boolean | null } | null {
  if (v.value === null || v.previous === null) return null;
  const { unit, up = 'good' } = hubMetric(id);
  // Percentages move in points: "40% → 50%" is +10 points, not +25%.
  const c =
    unit === 'percent'
      ? Math.round((v.value - v.previous) * 10) / 10
      : insightChange(v.value, v.previous);
  if (c === null) return v.value ? { text: 'New', direction: 1, good: null } : null;
  return {
    text: `${c > 0 ? '+' : ''}${c.toLocaleString('en')}${unit === 'percent' ? ' pts' : '%'}`,
    direction: c > 0 ? 1 : c < 0 ? -1 : 0,
    good: up === 'neutral' || c === 0 ? null : c > 0 === (up === 'good'),
  };
}

// ─── what changed ────────────────────────────────────────────────────────────

export type HubUpdateKind = 'up' | 'down' | 'new' | 'same';
export const HUB_UPDATE_LABEL: Record<HubUpdateKind, string> = {
  up: 'Up',
  down: 'Down',
  new: 'New',
  same: 'No change',
};

/** One figure against the period before, labelled. */
export interface HubUpdate {
  id: HubMetricId;
  kind: HubUpdateKind;
  /** Whether that is good news; null when it is neither. */
  good: boolean | null;
  /** The change in words: "+12%", "+3 pts", "New". */
  change: string;
  value: number;
  previous: number;
}

/**
 * How much a change stands out: a big move of a big number before a big percentage of a tiny one
 * (1 → 3 is +200%, and hardly news).
 */
function changeWeight(id: HubMetricId, v: number, before: number): number {
  const scale = hubMetric(id).unit === 'duration' ? 60 : 1;
  return Math.abs(v - before) / Math.sqrt((Math.abs(v) + Math.abs(before)) * scale || 1);
}

/**
 * Every figure that can be compared with the period before, the clearest change first. Figures
 * with nothing in either period, or with nothing to compare with, are left out.
 */
export function hubUpdates(
  metrics: HubSectionData['metrics'],
  ids: readonly HubMetricId[] = Object.keys(metrics) as HubMetricId[],
): HubUpdate[] {
  return ids
    .flatMap((id): HubUpdate[] => {
      const v = metrics[id];
      const c = v && hubChange(id, v);
      if (!c || (!v.value && !v.previous)) return [];
      const kind =
        c.text === 'New' ? 'new' : c.direction > 0 ? 'up' : c.direction < 0 ? 'down' : 'same';
      return [{ id, kind, good: c.good, change: c.text, value: v.value!, previous: v.previous! }];
    })
    .sort(
      (a, b) => changeWeight(b.id, b.value, b.previous) - changeWeight(a.id, a.value, a.previous),
    );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The sentences a section opens with, made only of its own figures. */
export function hubHeadline(
  updates: readonly HubUpdate[],
  findings: readonly HubFinding[] = [],
): { title: string; detail: string } {
  const count = (k: HubUpdateKind) => updates.filter((u) => u.kind === k).length;
  if (!updates.length && findings.length)
    return {
      title: plural(findings.length, 'thing worth knowing', 'things worth knowing'),
      detail: `First: ${findings[0]!.title}.`,
    };
  if (!updates.length)
    return {
      title: 'Ready when you are',
      detail: 'Nothing to compare yet. New activity shows here as it happens.',
    };
  const parts = (
    [
      [count('up'), 'up'],
      [count('new'), 'new'],
      [count('down'), 'down'],
      [count('same'), 'unchanged'],
    ] as const
  ).filter(([n]) => n);
  const best = updates.find((u) => u.good === true) ?? updates.find((u) => u.kind === 'new');
  return {
    title: parts
      .map(([n, word], i) => (i ? `${n} ${word}` : `${plural(n, 'figure', 'figures')} ${word}`))
      .join(', '),
    detail: best
      ? `Standing out: ${hubMetric(best.id).label}, ${hubValueText(best.value, hubMetric(best.id).unit)}${
          best.kind === 'new' ? ' and none before' : ` (${best.change})`
        }.`
      : 'Compared with the period before.',
  };
}

/** A figure that moved between two counts of the same section. */
export interface HubLiveChange {
  id: HubMetricId;
  delta: number;
  text: string;
}

/** What moved since the last count. Empty unless both count the same section, side and days. */
export function hubLiveChanges(
  before: HubSectionData | null | undefined,
  now: HubSectionData | null | undefined,
): HubLiveChange[] {
  if (
    !before ||
    !now ||
    before.section !== now.section ||
    before.side !== now.side ||
    before.social !== now.social ||
    before.range.from !== now.range.from ||
    before.range.to !== now.range.to
  )
    return [];
  return (Object.keys(now.metrics) as HubMetricId[]).flatMap((id) => {
    const a = before.metrics[id]?.value;
    const b = now.metrics[id]!.value;
    if (a === undefined || a === null || b === null || a === b) return [];
    const delta = Math.round((b - a) * 10) / 10;
    if (!delta) return [];
    const { label, unit } = hubMetric(id);
    const size = hubValueText(Math.abs(delta), unit);
    return [{ id, delta, text: `${label} ${delta > 0 ? '+' : '-'}${size}` }];
  });
}
