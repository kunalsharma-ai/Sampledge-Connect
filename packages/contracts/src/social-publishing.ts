import { z } from 'zod';

/**
 * Social publishing (docs/social-publishing.md): connect your own Instagram, Facebook, X,
 * LinkedIn, YouTube, TikTok… accounts and publish one piece of content to many of them at once.
 *
 * Honesty rules (Kunal's brief, section 7):
 * - SampConnect never asks for or stores a social network password. Accounts connect with the
 *   platform's official sign-in (OAuth) or a credential the platform itself issues for apps
 *   (Telegram bot token, Bluesky app password, Discord webhook). Tokens are encrypted at rest.
 * - Every platform carries a support level that says exactly what its official API allows.
 *   Nothing is promised that the platform does not let apps do; where an API can't post, the
 *   post is prepared and the person finishes it in the app ("Finish in app").
 * - The OAuth apps (client id / secret) are set in the database from Settings → Integrations
 *   (one provider per platform, `social.<platform>`), never in env.
 *
 * This file is shared by the server, web and phone: the platform registry, the formats, the
 * per-platform limits and the compatibility check that runs before anything is published.
 */

// ─── formats ────────────────────────────────────────────────────────────────

export const SOCIAL_FORMATS = [
  'text',
  'link',
  'image',
  'carousel',
  'short_video',
  'long_video',
  'story',
  'live',
  'community',
] as const;
export type SocialFormat = (typeof SOCIAL_FORMATS)[number];
export const SocialFormatSchema = z.enum(SOCIAL_FORMATS);

export const SOCIAL_FORMAT_INFO: Record<
  SocialFormat,
  { label: string; hint: string; media: 'none' | 'optional' | 'image' | 'images' | 'video' | 'any' }
> = {
  text: {
    label: 'Text / professional update',
    hint: 'Words only, or a status, thought or professional update',
    media: 'none',
  },
  link: { label: 'Link', hint: 'Share an article or page with a comment', media: 'none' },
  image: { label: 'Photo', hint: 'One photo with a caption', media: 'image' },
  carousel: { label: 'Carousel', hint: 'Several photos (or videos) in one post', media: 'images' },
  short_video: {
    label: 'Reel / Short / short video',
    hint: 'Vertical video, usually under 90 seconds',
    media: 'video',
  },
  long_video: {
    label: 'Long video',
    hint: 'Landscape video, titles and thumbnails',
    media: 'video',
  },
  story: { label: 'Story', hint: 'Disappears after 24 hours', media: 'any' },
  live: {
    label: 'Live-stream announcement',
    hint: 'Tell followers you are going live, with the link',
    media: 'optional',
  },
  community: {
    label: 'Community post',
    hint: 'A post to a channel, server, subreddit or group',
    media: 'optional',
  },
};

// ─── platforms ──────────────────────────────────────────────────────────────

export const SOCIAL_PLATFORM_IDS = [
  'instagram',
  'facebook',
  'x',
  'linkedin',
  'youtube',
  'tiktok',
  'snapchat',
  'pinterest',
  'threads',
  'reddit',
  'telegram',
  'whatsapp_channel',
  'discord',
  'tumblr',
  'twitch',
  'mastodon',
  'bluesky',
  'webhook',
] as const;
export type SocialPlatformId = (typeof SOCIAL_PLATFORM_IDS)[number];
export const SocialPlatformIdSchema = z.enum(SOCIAL_PLATFORM_IDS);

/**
 * What the platform's official API lets an app do.
 * - direct: publishes straight away once the app keys are set.
 * - review: publishes directly, but the platform must approve the app first (until then it
 *   works only for the app's own admins/testers, or posts stay private).
 * - partner: only approved partners get the publishing API; until then, finish in the app.
 * - limited: the API can only do part of it (Twitch: announcements, not video uploads).
 * - assisted: no publishing API at all; SampConnect prepares everything, you post in the app.
 */
export const SOCIAL_SUPPORT_LEVELS = [
  'direct',
  'review',
  'partner',
  'limited',
  'assisted',
] as const;
export type SocialSupportLevel = (typeof SOCIAL_SUPPORT_LEVELS)[number];
export const SOCIAL_SUPPORT_INFO: Record<
  SocialSupportLevel,
  { label: string; short: string; tone: 'success' | 'info' | 'warning' | 'neutral' }
> = {
  direct: { label: 'Publishes directly', short: 'Direct', tone: 'success' },
  review: {
    label: 'Direct after the platform approves the app',
    short: 'Needs app review',
    tone: 'info',
  },
  partner: {
    label: 'Partner access only: you finish in the app until approved',
    short: 'Partner only',
    tone: 'warning',
  },
  limited: { label: 'Announcements only', short: 'Limited', tone: 'warning' },
  assisted: {
    label: 'No posting API: you finish in the app',
    short: 'Finish in app',
    tone: 'neutral',
  },
};

/** How an account connects. None of them is the person's password. */
export type SocialAuthKind =
  /** The platform's own sign-in page (OAuth 2.0, PKCE where offered). */
  | 'oauth'
  /** Mastodon: OAuth on the person's own server; SampConnect registers itself there. */
  | 'instance_oauth'
  /** Bluesky: an app password made in Bluesky settings (revocable, not your password). */
  | 'app_password'
  /** Telegram: a bot token from @BotFather; the bot is an admin of your channel. */
  | 'bot_token'
  /** Your own webhook (Zapier, Make, n8n, your server): SampConnect sends signed JSON. */
  | 'webhook'
  /** Nothing to connect: a named target you post to by hand (WhatsApp Channels). */
  | 'manual';

export interface SocialLimits {
  /** Main text (caption, post body, description). */
  textMax: number;
  titleMax?: number;
  hashtagsMax?: number;
  /** Photos/videos in one post. */
  mediaMax: number;
  imageMaxMB?: number;
  videoMaxMB?: number;
  videoMinSec?: number;
  videoMaxSec?: number;
  /** Per-format overrides of the video length (e.g. Reels vs long video). */
  videoSecByFormat?: Partial<Record<SocialFormat, [number, number]>>;
  /** Preferred aspect ratios as w/h, first = best. */
  ratios?: Partial<Record<SocialFormat, number[]>>;
  /** Accepted ratio range for images (inclusive). */
  imageRatioRange?: [number, number];
  imageTypes?: string[];
  videoTypes?: string[];
  /** Where the caption is cut in the feed ("… more"), for previews. */
  foldAt?: number;
}

export interface SocialPlatformDef {
  id: SocialPlatformId;
  name: string;
  /** Brand colour and a short mark for chips (no trademarked logos shipped). */
  color: string;
  mark: string;
  support: SocialSupportLevel;
  auth: SocialAuthKind;
  /** Accounts one sign-in can add. */
  accountKinds: string;
  /** Formats it can take, and what each becomes there. */
  formats: Partial<Record<SocialFormat, string>>;
  limits: SocialLimits;
  /** Per-post options shown in the composer for this platform. */
  fields: SocialFieldDef[];
  /** Plain-language truth about this platform's API, shown on its card. */
  notes: string[];
  /** Analytics the API returns. */
  metrics: (keyof SocialMetrics)[];
  /** Where the admin creates the app keys. */
  developerUrl: string | null;
  /** True when the app keys go in Settings → Integrations (OAuth platforms). */
  needsApp: boolean;
  /** Media must be fetched by the platform from a public https link to this server. */
  pullsMedia?: boolean;
}

export interface SocialFieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'boolean' | 'tags';
  help?: string;
  required?: boolean;
  /** Static options; `dynamic` ones come from GET accounts/:id/options. */
  options?: { value: string; label: string }[];
  dynamic?: boolean;
  /** Only for these formats. */
  formats?: SocialFormat[];
  max?: number;
}

const IMG = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const JPEG = ['image/jpeg'];
const MP4 = ['video/mp4', 'video/quicktime'];
const PRIVACY_YT = [
  { value: 'public', label: 'Public' },
  { value: 'unlisted', label: 'Unlisted' },
  { value: 'private', label: 'Private' },
];

export const SOCIAL_PLATFORMS: SocialPlatformDef[] = [
  {
    id: 'instagram',
    name: 'Instagram',
    color: '#E1306C',
    mark: 'IG',
    support: 'review',
    auth: 'oauth',
    accountKinds: 'Professional (Business or Creator) accounts',
    formats: {
      image: 'Feed post',
      carousel: 'Carousel (up to 10)',
      short_video: 'Reel',
      long_video: 'Reel (up to 15 minutes)',
      story: 'Story',
    },
    limits: {
      textMax: 2200,
      hashtagsMax: 30,
      mediaMax: 10,
      imageMaxMB: 8,
      videoMaxMB: 1000,
      videoMinSec: 3,
      videoMaxSec: 900,
      videoSecByFormat: { story: [3, 60] },
      ratios: {
        image: [4 / 5, 1, 1.91],
        carousel: [1, 4 / 5],
        short_video: [9 / 16],
        long_video: [9 / 16],
        story: [9 / 16],
      },
      imageRatioRange: [4 / 5, 1.91],
      imageTypes: JPEG,
      videoTypes: MP4,
      foldAt: 125,
    },
    fields: [
      {
        key: 'firstComment',
        label: 'First comment',
        type: 'textarea',
        help: 'Posted as a comment right after publishing',
      },
      {
        key: 'shareToFeed',
        label: 'Also show the Reel in the feed',
        type: 'boolean',
        formats: ['short_video', 'long_video'],
      },
    ],
    notes: [
      'Uses the official Instagram API with Instagram Login. Only Business and Creator accounts can publish through it; personal accounts cannot (Instagram Basic Display ended in December 2024).',
      'Meta must approve the app (instagram_business_content_publish) before people outside your app’s testers can connect.',
      'Instagram fetches photos and videos from a public https link to your SampConnect server, so the server must be reachable from the internet.',
      'Instagram allows 50 posts per account per 24 hours through the API. Text-only posts are not possible on Instagram.',
    ],
    metrics: ['reach', 'views', 'likes', 'comments', 'shares', 'saves'],
    developerUrl: 'https://developers.facebook.com/apps/',
    needsApp: true,
    pullsMedia: true,
  },
  {
    id: 'facebook',
    name: 'Facebook',
    color: '#1877F2',
    mark: 'f',
    support: 'review',
    auth: 'oauth',
    accountKinds: 'Facebook Pages you manage (each Page is its own account)',
    formats: {
      text: 'Page post',
      link: 'Link post',
      image: 'Photo post',
      carousel: 'Multi-photo post',
      short_video: 'Reel',
      long_video: 'Video',
      live: 'Page post announcing your live stream',
      community: 'Page post',
    },
    limits: {
      textMax: 63206,
      titleMax: 255,
      mediaMax: 10,
      imageMaxMB: 10,
      videoMaxMB: 1000,
      videoMinSec: 1,
      videoMaxSec: 14400,
      videoSecByFormat: { short_video: [3, 90] },
      ratios: { short_video: [9 / 16], long_video: [16 / 9, 1], image: [1, 4 / 5, 1.91] },
      imageTypes: IMG,
      videoTypes: MP4,
      foldAt: 480,
    },
    fields: [
      { key: 'title', label: 'Video title', type: 'text', formats: ['long_video'], max: 255 },
    ],
    notes: [
      'Publishes to Facebook Pages through the Graph API. Posting to a personal profile or to groups is not allowed for apps.',
      'Meta must approve the app (pages_manage_posts) before Pages outside your app’s testers can connect.',
      'Facebook Stories are not offered here: the Stories API is limited to some Pages.',
    ],
    metrics: ['likes', 'comments', 'shares'],
    developerUrl: 'https://developers.facebook.com/apps/',
    needsApp: true,
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    color: '#0F1419',
    mark: 'X',
    support: 'direct',
    auth: 'oauth',
    accountKinds: 'X accounts',
    formats: {
      text: 'Post',
      link: 'Post with link',
      image: 'Post with photo',
      carousel: 'Post with up to 4 photos',
      short_video: 'Post with video',
      long_video: 'Post with video',
      live: 'Post announcing your live stream',
      community: 'Post',
    },
    limits: {
      textMax: 280,
      mediaMax: 4,
      imageMaxMB: 5,
      videoMaxMB: 512,
      videoMinSec: 1,
      videoMaxSec: 140,
      imageTypes: IMG,
      videoTypes: ['video/mp4'],
      ratios: { short_video: [16 / 9, 1, 9 / 16], long_video: [16 / 9] },
      foldAt: 280,
    },
    fields: [
      {
        key: 'replySettings',
        label: 'Who can reply',
        type: 'select',
        options: [
          { value: '', label: 'Everyone' },
          { value: 'following', label: 'People you follow' },
          { value: 'mentionedUsers', label: 'Only people you mention' },
        ],
      },
    ],
    notes: [
      'Uses the official X API v2 with OAuth 2.0. X charges the app owner per request (pay-per-use credits), so publishing works once your X developer account has credits.',
      'Posts are limited to 280 characters (longer posts need X Premium on the account) and videos to 2 minutes 20 seconds.',
    ],
    metrics: ['impressions', 'views', 'likes', 'comments', 'shares'],
    developerUrl: 'https://developer.x.com/en/portal/dashboard',
    needsApp: true,
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    color: '#0A66C2',
    mark: 'in',
    support: 'review',
    auth: 'oauth',
    accountKinds: 'Your LinkedIn profile, and Company Pages you administer',
    formats: {
      text: 'Post / professional update',
      link: 'Article share',
      image: 'Image post',
      carousel: 'Multi-image post',
      short_video: 'Video post',
      long_video: 'Video post',
      live: 'Post announcing your live event',
      community: 'Post',
    },
    limits: {
      textMax: 3000,
      titleMax: 200,
      mediaMax: 20,
      imageMaxMB: 36,
      videoMaxMB: 5000,
      videoMinSec: 3,
      videoMaxSec: 1800,
      imageTypes: ['image/jpeg', 'image/png', 'image/gif'],
      videoTypes: ['video/mp4'],
      ratios: { image: [1.91, 1, 4 / 5], short_video: [1, 9 / 16, 16 / 9] },
      foldAt: 210,
    },
    fields: [
      {
        key: 'visibility',
        label: 'Visibility',
        type: 'select',
        options: [
          { value: 'PUBLIC', label: 'Anyone' },
          { value: 'CONNECTIONS', label: 'Connections only (profiles)' },
        ],
      },
    ],
    notes: [
      'Posting to your own profile uses “Share on LinkedIn” (w_member_social), available to any LinkedIn app.',
      'Posting to Company Pages needs LinkedIn’s Community Management API, which LinkedIn must approve. Until then only your profile appears.',
      'LinkedIn does not give apps post analytics without that approval.',
    ],
    metrics: [],
    developerUrl: 'https://www.linkedin.com/developers/apps',
    needsApp: true,
  },
  {
    id: 'youtube',
    name: 'YouTube',
    color: '#FF0000',
    mark: 'YT',
    support: 'review',
    auth: 'oauth',
    accountKinds: 'YouTube channels on your Google account',
    formats: { short_video: 'YouTube Short', long_video: 'Video' },
    limits: {
      textMax: 5000,
      titleMax: 100,
      mediaMax: 1,
      videoMaxMB: 256000,
      videoMinSec: 1,
      videoMaxSec: 43200,
      videoSecByFormat: { short_video: [1, 180] },
      ratios: { short_video: [9 / 16, 1], long_video: [16 / 9] },
      videoTypes: ['video/mp4', 'video/quicktime', 'video/webm'],
      foldAt: 120,
    },
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true, max: 100 },
      { key: 'tags', label: 'Tags', type: 'tags', help: 'Up to 500 characters in total' },
      { key: 'privacy', label: 'Privacy', type: 'select', options: PRIVACY_YT },
      { key: 'madeForKids', label: 'Made for kids', type: 'boolean' },
    ],
    notes: [
      'Uses the YouTube Data API (videos.insert). Until Google audits the app, every video uploaded through it is locked to Private.',
      'Each upload costs 1,600 of the app’s 10,000 daily quota units (about 6 uploads a day before asking Google for more).',
      'Community posts cannot be made through the API. Custom thumbnails need a verified channel.',
      'A vertical video of 3 minutes or less becomes a Short automatically.',
    ],
    metrics: ['views', 'likes', 'comments'],
    developerUrl: 'https://console.cloud.google.com/apis/credentials',
    needsApp: true,
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    color: '#010101',
    mark: 'TT',
    support: 'review',
    auth: 'oauth',
    accountKinds: 'TikTok accounts',
    formats: {
      short_video: 'Video',
      long_video: 'Video (up to 10 minutes)',
      carousel: 'Photo post (up to 35)',
      image: 'Photo post',
    },
    limits: {
      textMax: 2200,
      mediaMax: 35,
      imageMaxMB: 20,
      videoMaxMB: 4000,
      videoMinSec: 3,
      videoMaxSec: 600,
      ratios: { short_video: [9 / 16], long_video: [9 / 16], image: [9 / 16], carousel: [9 / 16] },
      imageTypes: ['image/jpeg', 'image/webp'],
      videoTypes: ['video/mp4', 'video/quicktime', 'video/webm'],
      foldAt: 90,
    },
    fields: [
      {
        key: 'privacy',
        label: 'Who can view',
        type: 'select',
        dynamic: true,
        required: true,
        help: 'Pick one: TikTok does not allow a default',
      },
      { key: 'allowComments', label: 'Allow comments', type: 'boolean' },
      {
        key: 'allowDuet',
        label: 'Allow Duet',
        type: 'boolean',
        formats: ['short_video', 'long_video'],
      },
      {
        key: 'allowStitch',
        label: 'Allow Stitch',
        type: 'boolean',
        formats: ['short_video', 'long_video'],
      },
      { key: 'brandContent', label: 'Paid partnership (branded content)', type: 'boolean' },
      { key: 'yourBrand', label: 'Promoting your own business', type: 'boolean' },
    ],
    notes: [
      'Uses the TikTok Content Posting API (Direct Post). Until TikTok audits the app, posts can only go to private accounts and are visible only to their owner.',
      'TikTok decides who can view from the account’s own settings; SampConnect shows the choices TikTok returns.',
      'Accounts can post a limited number of times a day through apps (TikTok sets the cap).',
    ],
    metrics: ['views', 'likes', 'comments', 'shares'],
    developerUrl: 'https://developers.tiktok.com/apps',
    needsApp: true,
  },
  {
    id: 'snapchat',
    name: 'Snapchat',
    color: '#FFFC00',
    mark: 'SC',
    support: 'partner',
    auth: 'manual',
    accountKinds: 'Public Profiles',
    formats: { story: 'Story', short_video: 'Spotlight', image: 'Story' },
    limits: {
      textMax: 160,
      mediaMax: 1,
      videoMinSec: 5,
      videoMaxSec: 60,
      videoMaxMB: 300,
      ratios: { story: [9 / 16], short_video: [9 / 16], image: [9 / 16] },
      foldAt: 160,
    },
    fields: [],
    notes: [
      'Snap’s Public Profile API (Stories and Spotlight) is open only to approved Snap partners, so SampConnect can’t post to Snapchat directly.',
      'SampConnect prepares the post (vertical media and caption) and reminds you; you post it from the Snapchat app.',
    ],
    metrics: [],
    developerUrl: 'https://developers.snap.com/api/marketing-api/Public-Profile-API/Introduction',
    needsApp: false,
  },
  {
    id: 'pinterest',
    name: 'Pinterest',
    color: '#E60023',
    mark: 'P',
    support: 'review',
    auth: 'oauth',
    accountKinds: 'Pinterest accounts (pins go to a board you choose)',
    formats: {
      image: 'Pin',
      carousel: 'Carousel Pin (2 to 5)',
      short_video: 'Video Pin',
      long_video: 'Video Pin',
    },
    limits: {
      textMax: 500,
      titleMax: 100,
      mediaMax: 5,
      imageMaxMB: 20,
      videoMaxMB: 2000,
      videoMinSec: 4,
      videoMaxSec: 900,
      ratios: { image: [2 / 3, 1], short_video: [9 / 16, 2 / 3, 1] },
      imageTypes: ['image/jpeg', 'image/png', 'image/webp'],
      videoTypes: MP4,
      foldAt: 60,
    },
    fields: [
      { key: 'board', label: 'Board', type: 'select', dynamic: true, required: true },
      { key: 'title', label: 'Pin title', type: 'text', max: 100 },
      { key: 'link', label: 'Destination link', type: 'text' },
    ],
    notes: [
      'Uses the Pinterest API v5. New apps get Trial access, where pins are only visible to you; Pinterest must grant Standard access for public pins.',
    ],
    metrics: ['impressions', 'views', 'saves'],
    developerUrl: 'https://developers.pinterest.com/apps/',
    needsApp: true,
  },
  {
    id: 'threads',
    name: 'Threads',
    color: '#101010',
    mark: '@',
    support: 'review',
    auth: 'oauth',
    accountKinds: 'Threads profiles',
    formats: {
      text: 'Thread',
      link: 'Thread with link',
      image: 'Thread with photo',
      carousel: 'Carousel (up to 20)',
      short_video: 'Thread with video',
      long_video: 'Thread with video (up to 5 minutes)',
      live: 'Thread announcing your live stream',
      community: 'Thread',
    },
    limits: {
      textMax: 500,
      mediaMax: 20,
      imageMaxMB: 8,
      videoMaxMB: 1000,
      videoMaxSec: 300,
      imageTypes: ['image/jpeg', 'image/png'],
      videoTypes: MP4,
      foldAt: 500,
    },
    fields: [
      {
        key: 'replyControl',
        label: 'Who can reply',
        type: 'select',
        options: [
          { value: 'everyone', label: 'Everyone' },
          { value: 'accounts_you_follow', label: 'Profiles you follow' },
          { value: 'mentioned_only', label: 'Only people you mention' },
        ],
      },
    ],
    notes: [
      'Uses the official Threads API. Meta must approve the app (threads_content_publish) before people outside your testers can connect.',
      'Threads fetches media from a public https link to your SampConnect server. Up to 250 posts per profile per 24 hours.',
    ],
    metrics: ['views', 'likes', 'comments', 'shares'],
    developerUrl: 'https://developers.facebook.com/apps/',
    needsApp: true,
    pullsMedia: true,
  },
  {
    id: 'reddit',
    name: 'Reddit',
    color: '#FF4500',
    mark: 'r/',
    support: 'review',
    auth: 'oauth',
    accountKinds: 'Reddit accounts (posts go to a community you choose)',
    formats: { text: 'Text post', link: 'Link post', community: 'Text post', live: 'Text post' },
    limits: { textMax: 40000, titleMax: 300, mediaMax: 0, foldAt: 300 },
    fields: [
      {
        key: 'subreddit',
        label: 'Community (r/…)',
        type: 'text',
        required: true,
        help: 'Without r/, e.g. marketing',
      },
      { key: 'title', label: 'Post title', type: 'text', required: true, max: 300 },
      { key: 'nsfw', label: 'Mark as NSFW', type: 'boolean' },
    ],
    notes: [
      'Uses the official Reddit API (OAuth). Reddit requires approval for new API apps under its Responsible Builder Policy, and each community’s own rules apply.',
      'Text and link posts only: Reddit has no supported API for uploading photos or videos.',
    ],
    metrics: ['likes', 'comments'],
    developerUrl: 'https://www.reddit.com/prefs/apps',
    needsApp: true,
  },
  {
    id: 'telegram',
    name: 'Telegram',
    color: '#26A5E4',
    mark: 'TG',
    support: 'direct',
    auth: 'bot_token',
    accountKinds: 'Channels and groups where your bot is an admin',
    formats: {
      text: 'Message',
      link: 'Message with link preview',
      image: 'Photo',
      carousel: 'Album (2 to 10)',
      short_video: 'Video',
      long_video: 'Video',
      live: 'Announcement',
      community: 'Channel post',
    },
    limits: {
      textMax: 4096,
      mediaMax: 10,
      imageMaxMB: 10,
      videoMaxMB: 50,
      imageTypes: IMG,
      videoTypes: MP4,
      foldAt: 300,
    },
    fields: [{ key: 'silent', label: 'Send without sound', type: 'boolean' }],
    notes: [
      'Uses the Telegram Bot API. Create a bot with @BotFather, add it as an admin of your channel, then paste the bot token and the channel’s @name. The bot token is not your Telegram password.',
      'Bots can upload files up to 50 MB; captions on photos and videos are limited to 1,024 characters.',
    ],
    metrics: [],
    developerUrl: 'https://t.me/BotFather',
    needsApp: false,
  },
  {
    id: 'whatsapp_channel',
    name: 'WhatsApp Channels',
    color: '#25D366',
    mark: 'WA',
    support: 'assisted',
    auth: 'manual',
    accountKinds: 'Channels you own (added by name)',
    formats: {
      text: 'Channel update',
      link: 'Channel update',
      image: 'Photo update',
      short_video: 'Video update',
      long_video: 'Video update',
      live: 'Channel update',
      community: 'Channel update',
    },
    limits: { textMax: 4096, mediaMax: 1, videoMaxMB: 100, imageMaxMB: 16, foldAt: 300 },
    fields: [],
    notes: [
      'WhatsApp has no API for posting to Channels (the WhatsApp Business API sends messages to people, not Channel updates).',
      'SampConnect prepares the update and puts it in your list; open it, copy the caption, save the media and post it in WhatsApp, then mark it done.',
    ],
    metrics: [],
    developerUrl: null,
    needsApp: false,
  },
  {
    id: 'discord',
    name: 'Discord',
    color: '#5865F2',
    mark: 'DC',
    support: 'direct',
    auth: 'oauth',
    accountKinds: 'Server channels (you pick the channel when connecting)',
    formats: {
      text: 'Message',
      link: 'Message with link',
      image: 'Message with photo',
      carousel: 'Message with photos (up to 10)',
      short_video: 'Message with video',
      long_video: 'Message with video',
      live: 'Announcement',
      community: 'Channel message',
    },
    limits: { textMax: 2000, mediaMax: 10, imageMaxMB: 10, videoMaxMB: 10, foldAt: 2000 },
    fields: [{ key: 'username', label: 'Post as name', type: 'text', max: 80 }],
    notes: [
      'Connects with Discord’s official “Add a webhook” sign-in: you choose a server and channel, and Discord gives SampConnect a webhook for that channel only.',
      'Files are limited to 10 MB each on servers without boosts.',
    ],
    metrics: [],
    developerUrl: 'https://discord.com/developers/applications',
    needsApp: true,
  },
  {
    id: 'tumblr',
    name: 'Tumblr',
    color: '#001935',
    mark: 't',
    support: 'direct',
    auth: 'oauth',
    accountKinds: 'Every blog on your Tumblr account',
    formats: {
      text: 'Text post',
      link: 'Link post',
      image: 'Photo post',
      carousel: 'Photo set (up to 10)',
      short_video: 'Video post',
      long_video: 'Video post',
      live: 'Text post',
      community: 'Text post',
    },
    limits: {
      textMax: 4096,
      titleMax: 200,
      mediaMax: 10,
      imageMaxMB: 20,
      videoMaxMB: 500,
      videoMaxSec: 600,
      imageTypes: IMG,
      videoTypes: MP4,
      foldAt: 400,
    },
    fields: [
      { key: 'tags', label: 'Tags', type: 'tags' },
      { key: 'title', label: 'Heading', type: 'text', max: 200 },
    ],
    notes: ['Uses the official Tumblr API (OAuth 2.0, Neue Post Format).'],
    metrics: ['likes'],
    developerUrl: 'https://www.tumblr.com/oauth/apps',
    needsApp: true,
  },
  {
    id: 'twitch',
    name: 'Twitch',
    color: '#9146FF',
    mark: 'TV',
    support: 'limited',
    auth: 'oauth',
    accountKinds: 'Your Twitch channel',
    formats: { live: 'Stream title + chat announcement' },
    limits: { textMax: 500, titleMax: 140, mediaMax: 0, foldAt: 500 },
    fields: [
      {
        key: 'title',
        label: 'Stream title',
        type: 'text',
        max: 140,
        help: 'Changes your channel’s stream title',
      },
      {
        key: 'color',
        label: 'Announcement colour',
        type: 'select',
        options: [
          { value: 'primary', label: 'Channel colour' },
          { value: 'purple', label: 'Purple' },
          { value: 'blue', label: 'Blue' },
          { value: 'green', label: 'Green' },
          { value: 'orange', label: 'Orange' },
        ],
      },
    ],
    notes: [
      'Twitch has no API for uploading videos or making feed posts. SampConnect can update your stream title and send an announcement in your chat: use it for live-stream announcements.',
    ],
    metrics: [],
    developerUrl: 'https://dev.twitch.tv/console/apps',
    needsApp: true,
  },
  {
    id: 'mastodon',
    name: 'Mastodon',
    color: '#6364FF',
    mark: 'M',
    support: 'direct',
    auth: 'instance_oauth',
    accountKinds: 'Accounts on any Mastodon server',
    formats: {
      text: 'Post',
      link: 'Post with link',
      image: 'Post with photo',
      carousel: 'Post with up to 4 photos',
      short_video: 'Post with video',
      long_video: 'Post with video',
      live: 'Post',
      community: 'Post',
    },
    limits: {
      textMax: 500,
      mediaMax: 4,
      imageMaxMB: 16,
      videoMaxMB: 99,
      imageTypes: IMG,
      videoTypes: ['video/mp4', 'video/quicktime', 'video/webm'],
      foldAt: 500,
    },
    fields: [
      {
        key: 'visibility',
        label: 'Visibility',
        type: 'select',
        options: [
          { value: 'public', label: 'Public' },
          { value: 'unlisted', label: 'Quiet public' },
          { value: 'private', label: 'Followers only' },
        ],
      },
      { key: 'spoiler', label: 'Content warning', type: 'text', max: 200 },
    ],
    notes: [
      'Works with any Mastodon server: enter your server’s address and sign in there. No app keys are needed; SampConnect registers itself on your server.',
      'Most servers allow 500 characters and 4 photos; some allow more.',
    ],
    metrics: ['likes', 'comments', 'shares'],
    developerUrl: null,
    needsApp: false,
  },
  {
    id: 'bluesky',
    name: 'Bluesky',
    color: '#0085FF',
    mark: 'bsky',
    support: 'direct',
    auth: 'app_password',
    accountKinds: 'Bluesky accounts',
    formats: {
      text: 'Post',
      link: 'Post with link card',
      image: 'Post with photo',
      carousel: 'Post with up to 4 photos',
      live: 'Post',
      community: 'Post',
    },
    limits: {
      textMax: 300,
      mediaMax: 4,
      imageMaxMB: 1,
      imageTypes: ['image/jpeg', 'image/png', 'image/webp'],
      foldAt: 300,
    },
    fields: [],
    notes: [
      'Connects with a Bluesky app password (Settings → Privacy and security → App passwords). It is not your account password and you can revoke it any time.',
      'Photos must be under 1 MB each. Videos are not offered here yet.',
    ],
    metrics: ['likes', 'comments', 'shares'],
    developerUrl: 'https://bsky.app/settings/app-passwords',
    needsApp: false,
  },
  {
    id: 'webhook',
    name: 'Webhook (Zapier, Make, n8n…)',
    color: '#334155',
    mark: '{}',
    support: 'direct',
    auth: 'webhook',
    accountKinds: 'Any address that accepts a signed JSON POST',
    formats: {
      text: 'JSON',
      link: 'JSON',
      image: 'JSON + media links',
      carousel: 'JSON + media links',
      short_video: 'JSON + media links',
      long_video: 'JSON + media links',
      story: 'JSON + media links',
      live: 'JSON',
      community: 'JSON',
    },
    limits: { textMax: 100000, mediaMax: 35, foldAt: 400 },
    fields: [],
    notes: [
      'Sends each post as JSON (caption, title, hashtags and signed links to the media, valid 24 hours) with an HMAC signature. Use it to reach any platform not listed here through Zapier, Make, n8n or your own code.',
    ],
    metrics: [],
    developerUrl: null,
    needsApp: false,
  },
];

export const SOCIAL_PLATFORM_BY_ID: Record<SocialPlatformId, SocialPlatformDef> =
  Object.fromEntries(SOCIAL_PLATFORMS.map((p) => [p.id, p])) as Record<
    SocialPlatformId,
    SocialPlatformDef
  >;

export const socialPlatform = (id: string): SocialPlatformDef | null =>
  (SOCIAL_PLATFORM_BY_ID as Record<string, SocialPlatformDef | undefined>)[id] ?? null;

/** Integration provider id for a platform's app keys (Settings → Integrations). */
export const socialProviderId = (p: SocialPlatformId) => `social.${p}`;

// ─── connection ─────────────────────────────────────────────────────────────

export const SOCIAL_ACCOUNT_STATUSES = ['connected', 'needs_reconnect', 'disconnected'] as const;
export type SocialAccountStatus = (typeof SOCIAL_ACCOUNT_STATUSES)[number];

export interface ConnectedSocialAccount {
  id: string;
  platform: SocialPlatformId;
  /** profile, page, business, channel, board, blog, server-channel, manual… */
  kind: string;
  name: string;
  handle: string | null;
  avatarUrl: string | null;
  /** The profile on the platform, when it has a web address. */
  profileUrl: string | null;
  /** A brand or client label, to group accounts ("Manage multiple brands"). */
  brand: string | null;
  /** As the platform last reported it; null = it doesn't say. */
  followers: number | null;
  status: SocialAccountStatus;
  /** Why it needs reconnecting (expired, revoked on the platform, permission removed). */
  statusReason: string | null;
  /** Permissions granted on the platform. */
  scopes: string[];
  connectedAt: string;
  lastPublishedAt: string | null;
  /** Mastodon / Bluesky server. */
  server: string | null;
  /** Company accounts (docs/company-social.md). */
  company?: {
    /** Who connected it. */
    owner: string | null;
    /** As the platform reports it; null = it doesn't say. */
    followers: number | null;
    /** When the platform last answered. */
    syncedAt: string | null;
    activity: import('./company-social.js').SocialAccountActivity;
  };
}

export interface SocialPlatformStatus {
  platform: SocialPlatformId;
  /** The workspace (or SampConnect) has set this platform's app keys and switched it on. */
  ready: boolean;
  /** Your workspace owner has given you access (Integrations → Access). */
  allowed: boolean;
  /** Why it can't be connected yet, in plain words. */
  reason: string | null;
}

export interface SocialOverview {
  platforms: SocialPlatformStatus[];
  accounts: ConnectedSocialAccount[];
  /** The address to register as the OAuth redirect on every platform. */
  redirectUri: string;
  /** Media for Instagram/Threads must be reachable on this public https address. */
  publicMediaOk: boolean;
  counts: {
    scheduled: number;
    publishing: number;
    failed: number;
    drafts: number;
    needsAction: number;
    /** My posts that wait for approval, and posts others asked me to look at. */
    review: number;
    toReview: number;
  };
  canManageApps: boolean;
  /** Only for the company's accounts (docs/company-social.md). */
  company?: import('./company-social.js').CompanySocialInfo;
}

export const StartConnectSchema = z.object({
  platform: SocialPlatformIdSchema,
  /** Where to land afterwards: the web app, or the phone app's scheme. */
  returnTo: z.string().max(500).optional(),
  /** Mastodon server, e.g. mastodon.social. */
  server: z.string().max(200).optional(),
  brand: z.string().max(60).optional(),
});
export type StartConnectRequest = z.infer<typeof StartConnectSchema>;

/** Accounts that connect without a sign-in page (Telegram, Bluesky, webhook, WhatsApp). */
export const ConnectDirectSchema = z.object({
  platform: SocialPlatformIdSchema,
  brand: z.string().max(60).optional(),
  /** Telegram: bot token. Bluesky: app password (xxxx-xxxx-xxxx-xxxx). */
  secret: z.string().max(512).optional(),
  /** Telegram: @channel or chat id. Bluesky: handle. WhatsApp: channel name. Webhook: URL. */
  target: z.string().max(500).optional(),
  /** Bluesky server (default bsky.social). */
  server: z.string().max(200).optional(),
});
export type ConnectDirectRequest = z.infer<typeof ConnectDirectSchema>;

export const UpdateAccountSchema = z.object({
  brand: z.string().max(60).nullable().optional(),
  name: z.string().min(1).max(100).optional(),
});

export interface ConnectStartResponse {
  /** Open this in the browser (the platform's own sign-in page). */
  authorizeUrl: string;
}

/** Choices that come from the platform (TikTok privacy, Pinterest boards…). */
export interface SocialAccountOptions {
  fields: Record<string, { value: string; label: string }[]>;
  /** TikTok creator info: max video length and switched-off interactions. */
  info?: Record<string, string | number | boolean | null>;
}

// ─── composing ──────────────────────────────────────────────────────────────

export interface SocialMediaMeta {
  attachmentId: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  fileName?: string;
}

export const SocialMediaMetaSchema = z.object({
  attachmentId: z.string().min(1).max(64),
  mimeType: z.string().max(120),
  sizeBytes: z.number().int().nonnegative(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  fileName: z.string().max(255).optional(),
});

const OptionValue = z.union([
  z.string().max(5000),
  z.boolean(),
  z.array(z.string().max(100)).max(60),
]);

/** Changes for one platform/account: anything left out uses the main version. */
export const SocialVariantSchema = z.object({
  caption: z.string().max(100000).optional(),
  hashtags: z.array(z.string().max(100)).max(60).optional(),
  title: z.string().max(300).optional(),
  /** Different media for this target (e.g. the 9:16 crop made for it). */
  media: z.array(SocialMediaMetaSchema).max(35).optional(),
  thumbnailId: z.string().max(64).nullable().optional(),
  /** Platform options (SocialPlatformDef.fields). */
  options: z.record(z.string(), OptionValue).optional(),
});
export type SocialVariant = z.infer<typeof SocialVariantSchema>;

export const SocialTargetSchema = z.object({
  accountId: z.string().min(1).max(64),
  variant: SocialVariantSchema.optional(),
});
export type SocialTarget = z.infer<typeof SocialTargetSchema>;

export const ComposeSocialPostSchema = z.object({
  clientId: z.string().min(8).max(64),
  format: SocialFormatSchema,
  caption: z.string().max(100000).default(''),
  hashtags: z.array(z.string().max(100)).max(60).default([]),
  title: z.string().max(300).default(''),
  link: z.string().url().max(2000).nullable().default(null),
  media: z.array(SocialMediaMetaSchema).max(35).default([]),
  thumbnailId: z.string().max(64).nullable().default(null),
  targets: z.array(SocialTargetSchema).max(60).default([]),
  /** ISO time to publish; null = now. */
  scheduledAt: z.string().datetime().nullable().default(null),
  /** Save as a draft: nothing is published. */
  draft: z.boolean().default(false),
  /** Publish even with warnings (errors always block that target). */
  acceptWarnings: z.boolean().default(true),
  /** A SampConnect post this was made from (Content Studio → Publish elsewhere). */
  fromPostId: z.string().max(64).nullable().default(null),
  /** Company posts: also show it in this channel once it is published. */
  hubChannelId: z.string().max(64).nullable().default(null),
  /** To find it again: one of SOCIAL_CATEGORIES (social-studio.ts) or the person's own word. */
  category: z.string().trim().max(30).nullable().default(null),
  /** Personal posts: people who look at it first. It waits until one of them approves it. */
  reviewerIds: z.array(z.string().min(1).max(64)).max(5).default([]),
});
export type ComposeSocialPostRequest = z.input<typeof ComposeSocialPostSchema>;
export type ComposeSocialPost = z.infer<typeof ComposeSocialPostSchema>;

// ─── status ─────────────────────────────────────────────────────────────────

export const SOCIAL_DELIVERY_STATUSES = [
  'draft',
  'scheduled',
  'queued',
  'publishing',
  'processing',
  'published',
  'failed',
  'needs_action',
  'canceled',
] as const;
export type SocialDeliveryStatus = (typeof SOCIAL_DELIVERY_STATUSES)[number];

export const SOCIAL_DELIVERY_LABELS: Record<SocialDeliveryStatus, string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  queued: 'Waiting to publish',
  publishing: 'Publishing',
  processing: 'Processing on the platform',
  published: 'Published',
  failed: 'Failed',
  needs_action: 'Finish in the app',
  canceled: 'Cancelled',
};

export const SOCIAL_POST_STATUSES = [
  'draft',
  /** Waits for approval: a hub manager's (company posts) or the people its author asked. */
  'review',
  'scheduled',
  'publishing',
  'published',
  'partial',
  'failed',
  'needs_action',
  'canceled',
] as const;
export type SocialPostStatus = (typeof SOCIAL_POST_STATUSES)[number];

export interface SocialMetrics {
  /** Different accounts that saw it, and times it was shown; only a few platforms tell. */
  reach?: number | null;
  impressions?: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
}

export interface SocialDeliveryView {
  id: string;
  accountId: string;
  platform: SocialPlatformId;
  accountName: string;
  accountHandle: string | null;
  status: SocialDeliveryStatus;
  /** Plain-language error and whether a retry can help. */
  error: { code: string; message: string; retryable: boolean } | null;
  attempts: number;
  dueAt: string | null;
  publishedAt: string | null;
  remoteUrl: string | null;
  metrics: SocialMetrics | null;
  metricsAt: string | null;
  /** What this target publishes (main version merged with its own changes). */
  caption: string;
  title: string;
  mediaCount: number;
  /** For "Finish in app" targets: the steps. */
  manualSteps: string[] | null;
}

export interface SocialPostView {
  id: string;
  status: SocialPostStatus;
  format: SocialFormat;
  caption: string;
  hashtags: string[];
  title: string;
  link: string | null;
  media: (SocialMediaMeta & { url: string | null })[];
  thumbnailId: string | null;
  targets: SocialTarget[];
  deliveries: SocialDeliveryView[];
  scheduledAt: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  fromPostId: string | null;
  category: string | null;
  totals: SocialMetrics;
  /** Personal posts somebody was asked to look at (social-studio.ts). */
  approval?: import('./social-studio.js').SocialApproval;
  /** Company posts only (docs/company-social.md). */
  company?: {
    author: { userId: string; name: string; avatarUrl: string | null };
    /** The last decision about it; `waiting` while a manager hasn't answered. */
    review: {
      state: 'waiting' | 'approved' | 'changes';
      note: string;
      suggestion: string;
      byName: string | null;
      at: string;
    } | null;
    hubChannelId: string | null;
    /** The post in that channel, once it is there. */
    hubPostId: string | null;
    can: { edit: boolean; review: boolean };
  };
}

export interface SocialPostPage {
  items: SocialPostView[];
  nextCursor: string | null;
}

export const SOCIAL_LIST_TABS = [
  'all',
  'review',
  'scheduled',
  'published',
  'failed',
  'drafts',
  'needs_action',
] as const;
export type SocialListTab = (typeof SOCIAL_LIST_TABS)[number];

export interface SocialAnalytics {
  days: number;
  totals: SocialMetrics & { posts: number; published: number; failed: number };
  byPlatform: (SocialMetrics & { platform: SocialPlatformId; posts: number })[];
  byAccount: (SocialMetrics & {
    accountId: string;
    name: string;
    platform: SocialPlatformId;
    posts: number;
  })[];
  top: {
    postId: string;
    caption: string;
    platform: SocialPlatformId;
    remoteUrl: string | null;
    metrics: SocialMetrics;
  }[];
  /** One entry per day of the chosen time, without gaps. */
  trend: import('./social-studio.js').SocialTrendDay[];
  followers: import('./social-studio.js').SocialFollowerTrend[];
}

export interface SocialChangedEvent {
  scope: 'accounts' | 'posts' | 'library';
  postId?: string;
  /** The company's accounts and posts, not the person's own. */
  company?: boolean;
}

// ─── compatibility check (runs on web, phone and server) ────────────────────

export interface SocialIssue {
  level: 'error' | 'warning' | 'info';
  /** Which part to fix: caption, title, media, hashtags, option:<key>, format. */
  field: string;
  message: string;
}

export interface SocialCheckInput {
  format: SocialFormat;
  caption: string;
  hashtags: string[];
  title: string;
  link: string | null;
  media: SocialMediaMeta[];
  options?: Record<string, unknown>;
}

const RATIO_TOLERANCE = 0.06;
const ratioLabel = (r: number) => {
  const known: [number, string][] = [
    [9 / 16, '9:16'],
    [4 / 5, '4:5'],
    [2 / 3, '2:3'],
    [1, '1:1'],
    [16 / 9, '16:9'],
    [1.91, '1.91:1'],
  ];
  const k = known.find(([v]) => Math.abs(v - r) < 0.02);
  return k ? k[1] : r.toFixed(2);
};
export const socialRatioLabel = ratioLabel;

/** Characters as the platform counts them (hashtags appended on a new line). */
export function socialFullText(
  i: Pick<SocialCheckInput, 'caption' | 'hashtags' | 'link'>,
  platform?: SocialPlatformId,
): string {
  const tags = i.hashtags
    .map((t) => t.trim().replace(/^#*/, ''))
    .filter(Boolean)
    .map((t) => `#${t.replace(/\s+/g, '')}`);
  const parts = [i.caption.trim()];
  if (tags.length) parts.push(tags.join(' '));
  // Platforms with link cards get the link separately; others carry it in the text.
  if (
    i.link &&
    !['facebook', 'linkedin', 'reddit', 'pinterest', 'tumblr', 'webhook'].includes(platform ?? '')
  )
    if (!i.caption.includes(i.link)) parts.push(i.link);
  return parts.filter(Boolean).join('\n\n');
}

/** Grapheme-ish length: emoji count as one, like most platforms. */
export function socialLength(text: string, platform?: SocialPlatformId): number {
  if (platform === 'x') {
    // X counts every link as 23 characters.
    text = text.replace(/https?:\/\/\S+/g, 'x'.repeat(23));
  }
  return [...text].length;
}

/**
 * Checks one target before publishing. Errors stop that target; warnings are shown and the
 * person can go ahead. Nothing here guesses: it uses the platform's published limits.
 */
export function checkSocialTarget(
  platformId: SocialPlatformId,
  input: SocialCheckInput,
): SocialIssue[] {
  const p = SOCIAL_PLATFORM_BY_ID[platformId];
  const out: SocialIssue[] = [];
  const L = p.limits;
  const as = p.formats[input.format];
  if (!as) {
    const can = (Object.keys(p.formats) as SocialFormat[]).map((f) => SOCIAL_FORMAT_INFO[f].label);
    out.push({
      level: 'error',
      field: 'format',
      message: `${p.name} can’t take a ${SOCIAL_FORMAT_INFO[input.format].label.toLowerCase()}${can.length ? `. It can take: ${can.join(', ')}` : ''}.`,
    });
    return out;
  }
  const text = socialFullText(input, platformId);
  const len = socialLength(text, platformId);
  const textMax = platformId === 'telegram' && input.media.length ? 1024 : L.textMax;
  if (len > textMax)
    out.push({
      level: 'error',
      field: 'caption',
      message: `${p.name} allows ${textMax.toLocaleString('en')} characters; this is ${len.toLocaleString('en')}. Shorten it for ${p.name}.`,
    });
  if (L.hashtagsMax && input.hashtags.length > L.hashtagsMax)
    out.push({
      level: 'error',
      field: 'hashtags',
      message: `${p.name} allows up to ${L.hashtagsMax} hashtags.`,
    });
  if (L.titleMax && input.title.length > L.titleMax)
    out.push({
      level: 'error',
      field: 'title',
      message: `${p.name} titles can be ${L.titleMax} characters at most.`,
    });
  for (const f of p.fields) {
    if (f.formats && !f.formats.includes(input.format)) continue;
    const v = f.key === 'title' ? input.title || input.options?.title : input.options?.[f.key];
    if (f.required && (v === undefined || v === null || v === ''))
      out.push({
        level: 'error',
        field: f.key === 'title' ? 'title' : `option:${f.key}`,
        message: `${p.name} needs: ${f.label}.`,
      });
  }
  if (input.format === 'link' && !input.link)
    out.push({ level: 'error', field: 'link', message: 'Add the link to share.' });

  const media = input.media;
  const needs = SOCIAL_FORMAT_INFO[input.format].media;
  const images = media.filter((m) => m.mimeType.startsWith('image/'));
  const videos = media.filter((m) => m.mimeType.startsWith('video/'));
  if ((needs === 'image' || needs === 'images') && !images.length)
    out.push({ level: 'error', field: 'media', message: 'Add a photo.' });
  if (needs === 'video' && !videos.length)
    out.push({ level: 'error', field: 'media', message: 'Add a video.' });
  if (needs === 'any' && !media.length)
    out.push({ level: 'error', field: 'media', message: 'Add a photo or video.' });
  if (media.length && L.mediaMax === 0)
    out.push({
      level: platformId === 'reddit' ? 'warning' : 'error',
      field: 'media',
      message: `${p.name} posts made by apps can’t carry photos or videos${platformId === 'reddit' ? '; only the text and link are posted' : ''}.`,
    });
  else if (media.length > L.mediaMax)
    out.push({
      level: 'error',
      field: 'media',
      message: `${p.name} takes up to ${L.mediaMax} item${L.mediaMax === 1 ? '' : 's'} in one post.`,
    });
  if (input.format === 'carousel' && media.length < 2)
    out.push({ level: 'error', field: 'media', message: 'A carousel needs at least 2 items.' });
  if (platformId === 'pinterest' && input.format === 'carousel' && media.length > 5)
    out.push({
      level: 'error',
      field: 'media',
      message: 'Pinterest carousels take 2 to 5 photos.',
    });
  if (platformId === 'tiktok' && videos.length && images.length)
    out.push({
      level: 'error',
      field: 'media',
      message: 'TikTok posts are either one video or photos, not both.',
    });
  if (['x', 'mastodon', 'bluesky'].includes(platformId) && videos.length && media.length > 1)
    out.push({
      level: 'error',
      field: 'media',
      message: `${p.name} takes one video, or up to 4 photos, per post.`,
    });

  for (const m of images) {
    if (L.imageTypes && !L.imageTypes.includes(m.mimeType))
      out.push({
        level: 'error',
        field: 'media',
        message: `${p.name} doesn’t accept ${m.mimeType.replace('image/', '').toUpperCase()} photos${L.imageTypes.length ? ` (use ${L.imageTypes.map((t) => t.replace('image/', '').toUpperCase()).join(' or ')})` : ''}.`,
      });
    if (L.imageMaxMB && m.sizeBytes > L.imageMaxMB * 1024 * 1024)
      out.push({
        level: 'error',
        field: 'media',
        message: `${p.name} photos must be under ${L.imageMaxMB} MB.`,
      });
    if (m.width && m.height && L.imageRatioRange) {
      const r = m.width / m.height;
      if (r < L.imageRatioRange[0] - 0.01 || r > L.imageRatioRange[1] + 0.01)
        out.push({
          level: 'error',
          field: 'media',
          message: `${p.name} photos must be between ${ratioLabel(L.imageRatioRange[0])} and ${ratioLabel(L.imageRatioRange[1])}; this one is ${ratioLabel(r)}. “Adapt” crops it.`,
        });
    }
  }
  for (const m of videos) {
    if (L.videoTypes && !L.videoTypes.includes(m.mimeType))
      out.push({
        level: 'warning',
        field: 'media',
        message: `${p.name} prefers MP4 videos; this is ${m.mimeType}.`,
      });
    if (L.videoMaxMB && m.sizeBytes > L.videoMaxMB * 1024 * 1024)
      out.push({
        level: 'error',
        field: 'media',
        message: `${p.name} videos must be under ${L.videoMaxMB >= 1000 ? `${Math.round(L.videoMaxMB / 1000)} GB` : `${L.videoMaxMB} MB`}.`,
      });
    const range = L.videoSecByFormat?.[input.format] ?? [
      L.videoMinSec ?? 0,
      L.videoMaxSec ?? Infinity,
    ];
    if (m.durationMs != null) {
      const s = m.durationMs / 1000;
      if (s < range[0])
        out.push({
          level: 'error',
          field: 'media',
          message: `${p.name} videos must be at least ${range[0]} seconds.`,
        });
      if (s > range[1])
        out.push({
          level: 'error',
          field: 'media',
          message: `${p.name} takes videos up to ${range[1] >= 120 ? `${Math.round(range[1] / 60)} minutes` : `${range[1]} seconds`} here; this one is ${s >= 120 ? `${Math.round(s / 60)} minutes` : `${Math.round(s)} seconds`}.`,
        });
    } else if (range[1] !== Infinity) {
      out.push({
        level: 'info',
        field: 'media',
        message: `Couldn’t read the video length; ${p.name} takes up to ${range[1]} seconds.`,
      });
    }
    if (
      platformId === 'youtube' &&
      input.format === 'short_video' &&
      m.width &&
      m.height &&
      m.width > m.height
    )
      out.push({
        level: 'warning',
        field: 'media',
        message:
          'YouTube makes vertical or square videos of 3 minutes or less into Shorts; this one is landscape, so it will be a normal video.',
      });
  }
  const want = L.ratios?.[input.format];
  const first = media[0];
  if (want?.length && first?.width && first.height) {
    const r = first.width / first.height;
    if (!want.some((w) => Math.abs(w - r) / w <= RATIO_TOLERANCE))
      out.push({
        level: 'warning',
        field: 'media',
        message: `${p.name} ${as.toLowerCase()} looks best at ${want.map(ratioLabel).join(' or ')}; this is ${ratioLabel(r)}${first.mimeType.startsWith('image/') ? `. “Adapt” crops it` : '. It may be cropped or shown with bars'}.`,
      });
  }
  if (p.pullsMedia && media.length)
    out.push({
      level: 'info',
      field: 'media',
      message: `${p.name} downloads the media from your SampConnect server, which must be reachable on a public https address.`,
    });
  if (p.support === 'assisted' || p.support === 'partner')
    out.push({
      level: 'info',
      field: 'format',
      message: `${p.name}: SampConnect prepares it and you post it in the app.`,
    });
  if (platformId === 'x' && len > 280 && len <= 25000)
    out.push({
      level: 'info',
      field: 'caption',
      message: 'Longer posts work only if the X account has Premium.',
    });
  return out;
}

/** The text a target will publish (variant merged over the main version). */
export function mergeSocialVariant(
  base: SocialCheckInput,
  v: SocialVariant | undefined,
): SocialCheckInput {
  return {
    format: base.format,
    caption: v?.caption ?? base.caption,
    hashtags: v?.hashtags ?? base.hashtags,
    title: v?.title ?? base.title,
    link: base.link,
    media: v?.media ?? base.media,
    options: { ...base.options, ...v?.options },
  };
}

/**
 * Centre crop box for fitting an image to a ratio ("Fit for Instagram"): the largest
 * rectangle of that ratio inside the picture.
 */
export function cropToRatio(width: number, height: number, ratio: number) {
  const r = width / height;
  if (r > ratio) {
    const w = Math.round(height * ratio);
    return { x: Math.round((width - w) / 2), y: 0, width: w, height };
  }
  const h = Math.round(width / ratio);
  return { x: 0, y: Math.round((height - h) / 2), width, height: h };
}

/** The ratio "Fit for <platform>" crops photos to for this format (null: leave as is). */
export function fitRatioFor(platformId: SocialPlatformId, format: SocialFormat): number | null {
  return SOCIAL_PLATFORM_BY_ID[platformId].limits.ratios?.[format]?.[0] ?? null;
}

/** Steps for "Finish in app" targets. */
export function manualStepsFor(platformId: SocialPlatformId, format: SocialFormat): string[] {
  const p = SOCIAL_PLATFORM_BY_ID[platformId];
  const what = p.formats[format] ?? 'post';
  return [
    'Copy the caption (button below).',
    'Save the photo or video to your phone.',
    `Open ${p.name} and create a ${what.toLowerCase()}, pick the saved media and paste the caption.`,
    'Come back and press “Mark as posted”.',
  ];
}
