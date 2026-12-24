import { z } from 'zod';
import {
  MAX_ARTICLE_TEXT,
  MAX_POST_HASHTAGS,
  MAX_POST_MEDIA,
  MAX_POST_TEXT,
  MAX_REEL_SECONDS,
  MAX_SCHEDULE_DAYS,
  MAX_SCHEDULED_POSTS,
  POST_CAPS,
  POST_FORMATS,
  POST_FORMAT_LABEL,
  POST_MEDIA_COUNT,
  cleanHashtag,
  hashtagsOf,
  type PostFormat,
} from './posts.js';

/**
 * Content Studio admin controls (docs/posts.md → Admin controls). Console Admins set them in
 * the SampConnect Console; they're stored in the database (platform_settings `content`) and
 * enforced by the API. The studio on web and phone reads the same policy to guide people.
 */

// ─── file types ────────────────────────────────────────────────────────────

export const POST_FILE_KINDS = ['image', 'video', 'audio', 'document'] as const;
export type PostFileKind = (typeof POST_FILE_KINDS)[number];

export const POST_FILE_KIND_LABEL: Record<PostFileKind, string> = {
  image: 'Pictures',
  video: 'Videos',
  audio: 'Audio',
  document: 'Documents',
};

/** Every file type a post can hold, by kind. `mime` is a regular expression source. */
export const POST_FILE_TYPES: Record<PostFileKind, { id: string; label: string; mime: string }[]> =
  {
    image: [
      { id: 'jpeg', label: 'JPEG', mime: 'image\\/jpe?g' },
      { id: 'png', label: 'PNG', mime: 'image\\/png' },
      { id: 'webp', label: 'WebP', mime: 'image\\/webp' },
      { id: 'gif', label: 'GIF', mime: 'image\\/gif' },
    ],
    video: [
      { id: 'mp4', label: 'MP4', mime: 'video\\/mp4|video\\/x-m4v' },
      { id: 'mov', label: 'MOV (QuickTime)', mime: 'video\\/quicktime' },
      { id: 'webm', label: 'WebM', mime: 'video\\/webm' },
    ],
    audio: [
      { id: 'mp3', label: 'MP3', mime: 'audio\\/mpeg' },
      { id: 'm4a', label: 'M4A / AAC', mime: 'audio\\/(mp4|aac|x-m4a|m4a)' },
      { id: 'wav', label: 'WAV', mime: 'audio\\/(wav|x-wav)' },
      { id: 'ogg', label: 'OGG / WebM', mime: 'audio\\/(ogg|webm)' },
    ],
    document: [
      { id: 'pdf', label: 'PDF', mime: 'application\\/pdf' },
      {
        id: 'word',
        label: 'Word',
        mime: 'application\\/(msword|vnd\\.openxmlformats-officedocument\\.wordprocessingml\\.[a-z.]+)',
      },
      {
        id: 'excel',
        label: 'Excel',
        mime: 'application\\/(vnd\\.ms-excel|vnd\\.openxmlformats-officedocument\\.spreadsheetml\\.[a-z.]+)',
      },
      {
        id: 'powerpoint',
        label: 'PowerPoint',
        mime: 'application\\/(vnd\\.ms-powerpoint|vnd\\.openxmlformats-officedocument\\.presentationml\\.[a-z.]+)',
      },
      { id: 'text', label: 'Text and CSV', mime: 'text\\/(plain|csv)' },
    ],
  };

/** The kind and type id of a mime type, or null when posts never take it. */
export function postFileTypeOf(mime: string): { kind: PostFileKind; id: string } | null {
  for (const kind of POST_FILE_KINDS)
    for (const t of POST_FILE_TYPES[kind])
      if (new RegExp(`^(${t.mime})$`, 'i').test(mime)) return { kind, id: t.id };
  return null;
}

// ─── the policy ────────────────────────────────────────────────────────────

const Days = (max: number) => z.number().int().min(1).max(max).nullable();

export const ContentPolicySchema = z.object({
  /** Formats people may post. Turning one off keeps existing posts; only new ones are refused. */
  formats: z.array(z.enum(POST_FORMATS)).min(1),
  limits: z.object({
    /** Characters in a post's caption (articles have their own limit). */
    text: z.number().int().min(100).max(POST_CAPS.text),
    articleText: z.number().int().min(1000).max(POST_CAPS.articleText),
    /** Files in a photo post or carousel. */
    media: z.number().int().min(2).max(POST_CAPS.media),
    hashtags: z.number().int().min(0).max(POST_CAPS.hashtags),
  }),
  /** Largest file in MB, by kind. */
  fileMb: z.object({
    image: z.number().int().min(1).max(POST_CAPS.fileMb.image),
    video: z.number().int().min(1).max(POST_CAPS.fileMb.video),
    audio: z.number().int().min(1).max(POST_CAPS.fileMb.audio),
    document: z.number().int().min(1).max(POST_CAPS.fileMb.document),
  }),
  /** Allowed file type ids (POST_FILE_TYPES), by kind. Empty = none of that kind. */
  fileTypes: z.object({
    image: z.array(z.string()).max(20),
    video: z.array(z.string()).max(20),
    audio: z.array(z.string()).max(20),
    document: z.array(z.string()).max(20),
  }),
  /** Longest played length in seconds (null = no limit). */
  durations: z.object({
    video: z
      .number()
      .int()
      .min(10)
      .max(6 * 3600)
      .nullable(),
    reel: z.number().int().min(15).max(180),
    audio: z
      .number()
      .int()
      .min(10)
      .max(6 * 3600)
      .nullable(),
  }),
  scheduling: z.object({
    enabled: z.boolean(),
    maxDaysAhead: z.number().int().min(1).max(POST_CAPS.scheduleDays),
    maxScheduled: z.number().int().min(1).max(POST_CAPS.scheduled),
  }),
  /** People may share posts to their story from the studio. */
  storiesFromPosts: z.boolean(),
  /** Remove automatically after this many days (null = keep). */
  retention: z.object({
    /** Drafts not edited for this long. */
    drafts: Days(3650),
    /** Archived posts, counted from when they were archived. */
    archived: Days(3650),
  }),
});
export type ContentPolicy = z.infer<typeof ContentPolicySchema>;

export const DEFAULT_CONTENT_POLICY: ContentPolicy = {
  formats: [...POST_FORMATS],
  limits: {
    text: MAX_POST_TEXT,
    articleText: MAX_ARTICLE_TEXT,
    media: MAX_POST_MEDIA,
    hashtags: MAX_POST_HASHTAGS,
  },
  fileMb: { image: 25, video: 500, audio: 100, document: 50 },
  fileTypes: {
    image: POST_FILE_TYPES.image.map((t) => t.id),
    video: POST_FILE_TYPES.video.map((t) => t.id),
    audio: POST_FILE_TYPES.audio.map((t) => t.id),
    document: POST_FILE_TYPES.document.map((t) => t.id),
  },
  durations: { video: null, reel: MAX_REEL_SECONDS, audio: null },
  scheduling: {
    enabled: true,
    maxDaysAhead: MAX_SCHEDULE_DAYS,
    maxScheduled: MAX_SCHEDULED_POSTS,
  },
  storiesFromPosts: true,
  retention: { drafts: null, archived: null },
};

/** A stored (possibly older, partial) policy merged over the defaults. */
export function withContentDefaults(stored: unknown): ContentPolicy {
  const s = (stored ?? {}) as Partial<ContentPolicy>;
  const d = DEFAULT_CONTENT_POLICY;
  const merged = {
    formats: s.formats ?? d.formats,
    limits: { ...d.limits, ...s.limits },
    fileMb: { ...d.fileMb, ...s.fileMb },
    fileTypes: { ...d.fileTypes, ...s.fileTypes },
    durations: { ...d.durations, ...s.durations },
    scheduling: { ...d.scheduling, ...s.scheduling },
    storiesFromPosts: s.storiesFromPosts ?? d.storiesFromPosts,
    retention: { ...d.retention, ...s.retention },
  };
  const ok = ContentPolicySchema.safeParse(merged);
  return ok.success ? ok.data : d;
}

/** What GET /v1/network/posts/policy answers: the rules that apply to you right now. */
export interface PostingRules {
  policy: ContentPolicy;
  /** False when your organization turned posting off (or the network is off for you). */
  canPost: boolean;
  /** Why not, in words, when canPost is false. */
  reason: string | null;
}

/** Console Admin view: the policy plus who last changed it. */
export interface ContentPolicyView {
  policy: ContentPolicy;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** Whether a file can go in a post under the policy; the problem in words when not. */
export function checkPostFile(
  policy: ContentPolicy,
  file: { mimeType: string; sizeBytes: number; fileName?: string },
): string | null {
  const t = postFileTypeOf(file.mimeType);
  const name = file.fileName ?? 'This file';
  if (!t) return `${name}: that kind of file can’t be posted`;
  if (!policy.fileTypes[t.kind].includes(t.id)) {
    const ok = POST_FILE_TYPES[t.kind]
      .filter((x) => policy.fileTypes[t.kind].includes(x.id))
      .map((x) => x.label);
    return ok.length
      ? `${name}: ${POST_FILE_KIND_LABEL[t.kind].toLowerCase()} must be ${ok.join(', ')}`
      : `${name}: ${POST_FILE_KIND_LABEL[t.kind].toLowerCase()} can’t be posted right now`;
  }
  const mb = policy.fileMb[t.kind];
  if (file.sizeBytes > mb * 1024 * 1024) return `${name} is over the ${mb} MB limit`;
  return null;
}

/** Longest played length in ms for a format's media (null = no limit). */
export function maxPlayedMs(policy: ContentPolicy, format: PostFormat, mime: string) {
  if (format === 'reel') return policy.durations.reel * 1000;
  const s = /^video\//i.test(mime)
    ? policy.durations.video
    : /^audio\//i.test(mime)
      ? policy.durations.audio
      : null;
  return s === null ? null : s * 1000;
}

/** "90 seconds", "10 min", "1 h 30 min". */
export function durationLabel(seconds: number): string {
  if (seconds < 60 || (seconds < 600 && seconds % 60)) return `${seconds} seconds`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

/** Body checks that depend on the policy (the schema only checks the hard ceilings). */
export function checkPostPolicy(
  policy: ContentPolicy,
  p: {
    format: PostFormat;
    title?: string;
    text: string;
    media: unknown[];
    hashtags: string[];
    story: boolean;
    publish?: { mode: string };
  },
  add: (path: string, message: string) => void,
) {
  if (!policy.formats.includes(p.format))
    add('format', `${POST_FORMAT_LABEL[p.format].many} are turned off by your administrator`);
  const max = Math.min(POST_MEDIA_COUNT[p.format][1], policy.limits.media);
  if (POST_MEDIA_COUNT[p.format][1] > 1 && p.media.length > max) add('media', `Up to ${max} files`);
  const limit = p.format === 'article' ? policy.limits.articleText : policy.limits.text;
  if (p.text.length > limit)
    add(
      'text',
      p.format === 'article'
        ? `Articles are up to ${limit.toLocaleString('en')} characters`
        : `Up to ${limit.toLocaleString('en')} characters (write an article for longer pieces)`,
    );
  const tags = new Set([
    ...hashtagsOf(`${p.title ?? ''}\n${p.text}`),
    ...p.hashtags.map(cleanHashtag).filter((t): t is string => !!t),
  ]);
  if (tags.size > policy.limits.hashtags)
    add('hashtags', `Up to ${policy.limits.hashtags} hashtags`);
  if (p.story && !policy.storiesFromPosts)
    add('story', 'Sharing posts to your story is turned off by your administrator');
  if (p.publish?.mode === 'schedule' && !policy.scheduling.enabled)
    add('publish', 'Scheduling is turned off by your administrator');
}

/** The `accept` list for a file picker under the policy. */
export function acceptedMimes(policy: ContentPolicy, kinds: readonly PostFileKind[]): string[] {
  const out: string[] = [];
  for (const k of kinds)
    for (const t of POST_FILE_TYPES[k])
      if (policy.fileTypes[k].includes(t.id))
        out.push(
          ...{
            jpeg: ['image/jpeg'],
            png: ['image/png'],
            webp: ['image/webp'],
            gif: ['image/gif'],
            mp4: ['video/mp4', 'video/x-m4v'],
            mov: ['video/quicktime'],
            webm: ['video/webm'],
            mp3: ['audio/mpeg'],
            m4a: ['audio/mp4', 'audio/aac', 'audio/x-m4a'],
            wav: ['audio/wav', 'audio/x-wav'],
            ogg: ['audio/ogg', 'audio/webm'],
            pdf: ['application/pdf'],
            word: ['.doc', '.docx'],
            excel: ['.xls', '.xlsx'],
            powerpoint: ['.ppt', '.pptx'],
            text: ['text/plain', 'text/csv'],
          }[t.id]!,
        );
  return out;
}

/** A format's hint, with the admin's limits where they show (reel length, photo count). */
export function postFormatHint(policy: ContentPolicy, f: PostFormat): string {
  if (f === 'reel') return `Short vertical video, up to ${durationLabel(policy.durations.reel)}`;
  if (f === 'photo') return `One photo or a grid of up to ${policy.limits.media}`;
  return POST_FORMAT_LABEL[f].hint;
}
