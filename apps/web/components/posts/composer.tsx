'use client';
import * as React from 'react';
import { AnimatePresence, Reorder, motion } from 'motion/react';
import {
  AlignLeft,
  ArrowLeft,
  AudioLines,
  BarChart3,
  CalendarDays,
  CalendarClock,
  Camera,
  Clapperboard,
  FileText,
  GalleryHorizontal,
  Globe,
  Hash,
  Image as ImageIcon,
  Link2,
  Lock,
  MapPin,
  MousePointerClick,
  Newspaper,
  PartyPopper,
  Plus,
  Save,
  Send,
  Settings2,
  Square,
  Trash2,
  UploadCloud,
  Users,
  UserCheck,
  Video,
  Wand2,
  X,
  CircleDashed,
  ShieldAlert,
} from 'lucide-react';
import {
  CELEBRATION_KINDS,
  CELEBRATION_META,
  DEFAULT_POST_CONTROLS,
  ENGAGE_WHO,
  ENGAGE_WHO_LABEL,
  checkPostFile,
  postFormatHint,
  checkPostPolicy,
  durationLabel,
  maxPlayedMs,
  type ContentPolicy,
  POST_AUDIENCES,
  POST_AUDIENCE_LABEL,
  POST_FORMATS,
  POST_FORMAT_LABEL,
  POST_MEDIA_COUNT,
  POST_MEDIA_TYPES,
  POST_FILE_TYPES,
  STORY_FORMATS,
  cleanHashtag,
  hashtagsOf,
  playedMs,
  type CelebrationKind,
  type EngageWho,
  type HashtagSet,
  type NetworkPerson,
  type Post,
  type PostAudience,
  type PostControls,
  type PostFormat,
  type PostMedia,
  type MediaLook,
  type MediaTrim,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Input,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useNet, useNetwork } from '@/lib/network';
import { POSTS, uploadPostFile, usePostActions, usePostingRules } from '@/lib/posts';
import { formatBytes } from '@/lib/uploads';
import { localZone } from '@/lib/insights';
import { errorText } from '../network/ui';
import { Switch } from '../network/profile';
import { RichText } from './bits';
import { PostBody } from './media';
import { MediaEditor, type MediaEdit } from './media-editor';

export const FORMAT_ICON: Record<PostFormat, React.ComponentType<{ className?: string }>> = {
  text: AlignLeft,
  photo: ImageIcon,
  carousel: GalleryHorizontal,
  video: Video,
  reel: Clapperboard,
  audio: AudioLines,
  document: FileText,
  link: Link2,
  article: Newspaper,
  poll: BarChart3,
  event: CalendarDays,
  celebration: PartyPopper,
};

const FORMAT_TINT: Record<PostFormat, string> = {
  text: 'from-slate-500 to-slate-700',
  photo: 'from-rose-500 to-rose-600',
  carousel: 'from-orange-500 to-amber-700',
  video: 'from-red-500 to-orange-500',
  reel: 'from-rose-500 to-orange-500',
  audio: 'from-emerald-500 to-teal-600',
  document: 'from-amber-500 to-orange-600',
  link: 'from-teal-500 to-emerald-700',
  article: 'from-emerald-600 to-green-800',
  poll: 'from-lime-600 to-emerald-700',
  event: 'from-lime-500 to-green-600',
  celebration: 'from-yellow-400 to-orange-500',
};

const AUDIENCE_ICON = {
  public: Globe,
  followers: Users,
  connections: UserCheck,
  selected: Users,
  only_me: Lock,
} as const;

interface Item {
  key: string;
  file?: File;
  attachmentId: string | null;
  url: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  durationMs: number | null;
  progress: number;
  error: string | null;
  alt: string;
  caption: string;
  look: MediaLook | null;
  trim: MediaTrim | null;
}

type Mode = 'now' | 'schedule' | 'draft';

/** What the studio opens with. */
export interface StudioSeed {
  format?: PostFormat;
  /** Edit this post (drafts and scheduled: anything; published: words and settings). */
  edit?: Post;
  /** Quote this post. */
  quote?: Post;
  /** Start a new post scheduled for this time (from the publishing calendar). */
  at?: string;
  /** Words and files to start a new post with (a live achievement). */
  text?: string;
  files?: File[];
}

const itemFromMedia = (m: PostMedia): Item => ({
  key: m.attachmentId,
  attachmentId: m.attachmentId,
  url: toApiUrl(m.url),
  mimeType: m.mimeType,
  fileName: m.fileName,
  sizeBytes: m.sizeBytes,
  durationMs: m.durationMs,
  progress: 1,
  error: null,
  alt: m.alt,
  caption: m.caption,
  look: m.look,
  trim: m.trim,
});

const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** The Create Post studio: format, editor, media, settings and a live preview. */
export function PostStudio({
  open,
  seed,
  onClose,
  me,
}: {
  open: boolean;
  seed: StudioSeed | null;
  onClose: () => void;
  me: NetworkPerson | null;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={seed?.edit ? 'Edit post' : seed?.quote ? 'Quote post' : 'Create'}
        description={
          seed?.edit?.status === 'published'
            ? 'You can change the words, title, link button, place, audience and controls. Files stay as posted.'
            : 'Pick a format, write, add media and choose who sees it.'
        }
        className="w-[min(1100px,calc(100vw-1.5rem))] p-5"
      >
        {open ? (
          <Studio
            key={seed?.edit?.postId ?? seed?.quote?.postId ?? seed?.format ?? 'new'}
            seed={seed}
            onClose={onClose}
            me={me}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Studio({
  seed,
  onClose,
  me,
}: {
  seed: StudioSeed | null;
  onClose: () => void;
  me: NetworkPerson | null;
}) {
  const edit = seed?.edit ?? null;
  const locked = edit?.status === 'published';
  const actions = usePostActions();
  const net = useNetwork();
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const rules = usePostingRules();
  const policy = rules.policy;
  const [format, setFormat] = React.useState<PostFormat | null>(
    edit?.format ?? (seed?.quote ? 'text' : (seed?.format ?? null)),
  );
  const [title, setTitle] = React.useState(edit?.title ?? '');
  const [text, setText] = React.useState(edit?.text ?? seed?.text ?? '');
  const [items, setItems] = React.useState<Item[]>(() => edit?.media.map(itemFromMedia) ?? []);
  const [cover, setCover] = React.useState<Item | null>(() =>
    edit?.cover ? itemFromMedia(edit.cover) : null,
  );
  const [link, setLink] = React.useState(edit?.link?.url ?? '');
  const [cta, setCta] = React.useState(edit?.cta ?? { label: '', url: '' });
  const [location, setLocation] = React.useState(edit?.location ?? '');
  const [tags, setTags] = React.useState<string[]>(() =>
    edit ? edit.hashtags.filter((t) => !hashtagsOf(edit.text).includes(t)) : [],
  );
  const [poll, setPoll] = React.useState(() => ({
    options: edit?.poll?.options.map((o) => o.text) ?? ['', ''],
    durationHours: 72,
    multiple: edit?.poll?.multiple ?? false,
  }));
  const [event, setEvent] = React.useState(() => ({
    startsAt: edit?.event ? toLocalInput(new Date(edit.event.startsAt)) : '',
    endsAt: edit?.event?.endsAt ? toLocalInput(new Date(edit.event.endsAt)) : '',
    where: edit?.event?.where ?? '',
    url: edit?.event?.url ?? '',
  }));
  const [celebration, setCelebration] = React.useState<CelebrationKind | null>(
    edit?.celebration ?? null,
  );
  const [audience, setAudience] = React.useState<PostAudience>(edit?.audience ?? 'followers');
  const [userIds, setUserIds] = React.useState<string[]>(edit?.userIds ?? []);
  const [controls, setControls] = React.useState<PostControls>(
    edit?.controls ?? DEFAULT_POST_CONTROLS,
  );
  const [mode, setMode] = React.useState<Mode>(
    edit?.status === 'scheduled' || seed?.at
      ? 'schedule'
      : edit?.status === 'draft'
        ? 'draft'
        : 'now',
  );
  const [when, setWhen] = React.useState(() =>
    toLocalInput(
      edit?.publishAt && edit.status === 'scheduled'
        ? new Date(edit.publishAt)
        : seed?.at
          ? new Date(seed.at)
          : new Date(Date.now() + 3600_000),
    ),
  );
  const [zone] = React.useState(() => edit?.publishTimeZone ?? localZone());
  const [panel, setPanel] = React.useState<'content' | 'settings'>('content');
  const [story, setStory] = React.useState(edit?.story ?? false);
  const [editingKey, setEditingKey] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const aborts = React.useRef(new Map<string, AbortController>());
  React.useEffect(() => {
    const a = aborts.current;
    return () => a.forEach((c) => c.abort());
  }, []);

  if (!format)
    return (
      <FormatPicker
        policy={policy}
        onPick={(f) => {
          setFormat(f);
          if (f === 'reel') setControls((c) => c);
        }}
      />
    );

  const minMedia = POST_MEDIA_COUNT[format][0];
  const maxMedia = Math.min(
    POST_MEDIA_COUNT[format][1],
    POST_MEDIA_COUNT[format][1] > 1 ? policy.limits.media : Infinity,
  );
  const accept = POST_MEDIA_TYPES[format];
  const textMax = format === 'article' ? policy.limits.articleText : policy.limits.text;
  // Longest played length for this format's video (reels or videos), in seconds.
  const maxVideoMs = maxPlayedMs(policy, format, 'video/mp4');
  const canSchedule = policy.scheduling.enabled;
  const storyOk = policy.storiesFromPosts && STORY_FORMATS.includes(format);
  const formatOff = !policy.formats.includes(format);

  const upload = (it: Item, setter: (fn: (x: Item) => Item) => void) => {
    const ac = new AbortController();
    aborts.current.set(it.key, ac);
    void uploadPostFile(
      it.file!,
      getAccessToken,
      (p) => setter((x) => ({ ...x, progress: p })),
      ac.signal,
    ).then(
      (a) => setter((x) => ({ ...x, attachmentId: a.attachmentId, progress: 1 })),
      (e) => {
        if ((e as Error).name !== 'AbortError') setter((x) => ({ ...x, error: errorText(e) }));
      },
    );
  };

  const addFiles = async (files: File[]) => {
    const room = maxMedia - items.length;
    if (room <= 0) return toast({ title: `Up to ${maxMedia} files`, tone: 'info' });
    for (const f of files.slice(0, room)) {
      const type = (f.type || '').split(';')[0]!;
      if (accept && !accept.test(type)) {
        toast({
          title: `${f.name} can’t go in a ${POST_FORMAT_LABEL[format].one.toLowerCase()}`,
          tone: 'danger',
        });
        continue;
      }
      const bad = checkPostFile(policy, { mimeType: type, sizeBytes: f.size, fileName: f.name });
      if (bad) {
        toast({ title: bad, tone: 'danger' });
        continue;
      }
      const it: Item = {
        key: crypto.randomUUID(),
        file: f,
        attachmentId: null,
        url: URL.createObjectURL(f),
        mimeType: type,
        fileName: f.name,
        sizeBytes: f.size,
        durationMs: null,
        progress: 0,
        error: null,
        alt: '',
        caption: '',
        look: null,
        trim: null,
      };
      let tooLong = false;
      if (type.startsWith('video/')) {
        const { mediaDuration } = await import('@/lib/posts');
        const d = await mediaDuration(f);
        it.durationMs = d ?? null;
        if (maxVideoMs && d && d > maxVideoMs + 1000) {
          // Keep it, starting from the beginning; the editor opens to pick the part.
          it.trim = { startMs: 0, endMs: maxVideoMs };
          tooLong = true;
        }
      }
      setItems((xs) => [...xs, it]);
      upload(it, (fn) => setItems((xs) => xs.map((x) => (x.key === it.key ? fn(x) : x))));
      if (tooLong) {
        toast({
          title: `${format === 'reel' ? 'Reels' : 'Videos'} are up to ${durationLabel(maxVideoMs! / 1000)}`,
          description: 'Pick the part to keep.',
          tone: 'info',
        });
        setEditingKey(it.key);
      }
    }
  };

  const given = React.useRef(seed?.files);
  React.useEffect(() => {
    const files = given.current;
    given.current = undefined;
    if (files?.length) void addFiles(files);
    // Only what the post was opened with, once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setCoverFile = (f: File) => {
    if (!f.type.startsWith('image/'))
      return toast({ title: 'The cover must be a photo', tone: 'danger' });
    const it: Item = {
      key: crypto.randomUUID(),
      file: f,
      attachmentId: null,
      url: URL.createObjectURL(f),
      mimeType: f.type,
      fileName: f.name,
      sizeBytes: f.size,
      durationMs: null,
      progress: 0,
      error: null,
      alt: '',
      caption: '',
      look: null,
      trim: null,
    };
    setCover(it);
    upload(it, (fn) => setCover((x) => (x && x.key === it.key ? fn(x) : x)));
  };

  const applyEdit = (key: string, e: MediaEdit) => {
    setEditingKey(null);
    if (e.cover) setCoverFile(e.cover);
    const f = e.file;
    if (!f) {
      setItems((xs) => xs.map((x) => (x.key === key ? { ...x, look: e.look, trim: e.trim } : x)));
      return;
    }
    // A new cropped picture: upload it in place of the old one.
    aborts.current.get(key)?.abort();
    const it: Item = {
      ...items.find((x) => x.key === key)!,
      key: crypto.randomUUID(),
      file: f,
      attachmentId: null,
      url: URL.createObjectURL(f),
      mimeType: f.type,
      fileName: f.name,
      sizeBytes: f.size,
      progress: 0,
      error: null,
      look: e.look,
      trim: null,
    };
    setItems((xs) => xs.map((x) => (x.key === key ? it : x)));
    upload(it, (fn) => setItems((xs) => xs.map((x) => (x.key === it.key ? fn(x) : x))));
  };
  const editing = items.find((x) => x.key === editingKey) ?? null;

  const removeItem = (key: string) => {
    aborts.current.get(key)?.abort();
    setItems((xs) => xs.filter((x) => x.key !== key));
  };

  const uploading =
    items.some((i) => !i.attachmentId && !i.error) ||
    (cover && !cover.attachmentId && !cover.error);
  const failed = items.some((i) => i.error);

  const body = () => {
    const b: Record<string, unknown> = {
      title: title.trim(),
      text: text.trim(),
      location: location.trim(),
      hashtags: tags,
      cta:
        cta.label.trim() && cta.url.trim()
          ? { label: cta.label.trim(), url: cta.url.trim() }
          : null,
      audience,
      userIds: audience === 'selected' ? userIds : [],
      controls,
      event:
        format === 'event' && event.startsAt
          ? {
              startsAt: new Date(event.startsAt).toISOString(),
              endsAt: event.endsAt ? new Date(event.endsAt).toISOString() : null,
              where: event.where.trim(),
              url: event.url.trim() || null,
            }
          : null,
      celebration: format === 'celebration' ? celebration : null,
      link: format === 'link' || (link.trim() && format === 'text') ? link.trim() || null : null,
    };
    if (!locked) {
      b.format = format;
      b.media = items
        .filter((i) => i.attachmentId)
        .map((i) => ({
          attachmentId: i.attachmentId,
          alt: i.alt.trim(),
          caption: i.caption.trim(),
          look: i.look,
          trim: i.trim,
        }));
      b.story = storyOk && audience !== 'only_me' && !seed?.quote && story;
      b.coverId = cover?.attachmentId ?? null;
      b.poll =
        format === 'poll'
          ? {
              options: poll.options.map((o) => o.trim()).filter(Boolean),
              durationHours: poll.durationHours,
              multiple: poll.multiple,
            }
          : null;
      if (seed?.quote) b.quoteOf = seed.quote.postId;
    }
    return b;
  };

  const submit = async (m: Mode) => {
    if (uploading) return toast({ title: 'Wait for the uploads to finish', tone: 'info' });
    const errs: Record<string, string> = {};
    if (m !== 'draft') {
      if (items.filter((i) => i.attachmentId).length < minMedia)
        errs.media = format === 'carousel' ? 'A carousel needs at least 2 slides' : 'Add a file';
      if (format === 'text' && !text.trim() && !seed?.quote) errs.text = 'Write something';
      if ((format === 'article' || format === 'event') && !title.trim()) errs.title = 'Add a title';
      if (format === 'poll' && poll.options.filter((o) => o.trim()).length < 2)
        errs.poll = 'Add at least 2 choices';
      if (format === 'poll' && !text.trim()) errs.text = 'Ask your question';
      if (format === 'link' && !/^https?:\/\//i.test(link.trim()))
        errs.link = 'Add a link starting with https://';
      if (format === 'event' && !event.startsAt) errs.event = 'Add a date and time';
      if (format === 'celebration' && !celebration)
        errs.celebration = 'Choose what you’re celebrating';
      if (audience === 'selected' && !userIds.length) errs.audience = 'Choose who can see it';
      if (
        maxVideoMs &&
        items.some(
          (i) =>
            i.mimeType.startsWith('video/') &&
            (playedMs(i.durationMs, i.trim) ?? 0) > maxVideoMs + 1000,
        )
      )
        errs.media = `${format === 'reel' ? 'Reels' : 'Videos'} are up to ${durationLabel(maxVideoMs / 1000)}. Trim it to fit.`;
      if (m === 'schedule' && new Date(when).getTime() < Date.now() + 60_000)
        errs.when = 'Pick a time at least a minute from now';
    }
    if (!locked)
      checkPostPolicy(
        policy,
        {
          format,
          title,
          text,
          media: items,
          hashtags: tags,
          story: storyOk && story,
          publish: { mode: m },
        },
        (path, msg) => {
          const k = path === 'publish' ? 'when' : path === 'hashtags' ? 'text' : path;
          errs[k] ??= msg;
        },
      );
    if (m !== 'draft' && !rules.canPost) errs.when ??= rules.reason ?? 'You can’t post right now';
    const unseen = errs.format ?? errs.story ?? (m !== 'schedule' ? errs.when : undefined);
    if (unseen) toast({ title: unseen, tone: 'danger' });
    setErrors(errs);
    if (Object.keys(errs).length) {
      if (errs.audience || errs.when) setPanel('settings');
      return;
    }
    const publish =
      m === 'now'
        ? { mode: 'now' }
        : m === 'draft'
          ? { mode: 'draft' }
          : { mode: 'schedule', at: new Date(when).toISOString(), timeZone: zone };
    setBusy(true);
    try {
      if (edit) {
        const b = body();
        if (!locked) b.publish = publish;
        await actions.edit(edit.postId, b, 'Save post');
      } else await actions.create({ ...body(), publish });
      toast({
        title:
          m === 'now'
            ? edit && locked
              ? 'Post updated'
              : 'Posted'
            : m === 'draft'
              ? 'Saved to Drafts'
              : `Scheduled for ${new Date(when).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`,
        description: net.online ? undefined : 'It goes when you are back online.',
        tone: 'success',
      });
      onClose();
    } catch (e) {
      toast({ title: 'Couldn’t save the post', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const previewPost: Post | null = me
    ? {
        postId: 'preview',
        clientPostId: 'preview',
        author: me,
        format,
        status: 'published',
        title,
        text,
        media: items.map((i) => ({
          attachmentId: i.key,
          mimeType: i.mimeType,
          fileName: i.fileName,
          sizeBytes: i.sizeBytes,
          width: null,
          height: null,
          durationMs: i.durationMs,
          alt: i.alt,
          caption: i.caption,
          look: i.look,
          trim: i.trim,
          url: i.url,
          expiresAt: '',
        })),
        cover: cover
          ? {
              attachmentId: cover.key,
              mimeType: cover.mimeType,
              fileName: cover.fileName,
              sizeBytes: cover.sizeBytes,
              width: null,
              height: null,
              durationMs: null,
              alt: '',
              caption: '',
              look: null,
              trim: null,
              url: cover.url,
              expiresAt: '',
            }
          : null,
        link: link.trim()
          ? {
              url: link.trim(),
              domain: link
                .trim()
                .replace(/^https?:\/\//, '')
                .split('/')[0]!,
            }
          : null,
        cta: cta.label && cta.url ? cta : null,
        location,
        hashtags: tags,
        mentions: [],
        poll:
          format === 'poll'
            ? {
                options: poll.options
                  .filter((o) => o.trim())
                  .map((t) => ({ text: t, votes: null })),
                multiple: poll.multiple,
                closesAt: new Date(Date.now() + poll.durationHours * 3600_000).toISOString(),
                closed: false,
                totalVotes: null,
                myVotes: [],
              }
            : null,
        event:
          format === 'event' && event.startsAt
            ? {
                startsAt: new Date(event.startsAt).toISOString(),
                endsAt: event.endsAt ? new Date(event.endsAt).toISOString() : null,
                where: event.where,
                url: event.url || null,
              }
            : null,
        celebration: format === 'celebration' ? celebration : null,
        audience,
        userIds,
        controls,
        can: {
          comment: false,
          react: false,
          repost: false,
          share: false,
          download: false,
          embed: false,
        },
        pinned: false,
        archived: false,
        pinnedCommentId: null,
        publishAt: null,
        publishTimeZone: null,
        failure: null,
        createdAt: new Date().toISOString(),
        editedAt: null,
        counts: { reactions: 0, byReaction: {}, comments: 0, reposts: 0, quotes: 0, saves: 0 },
        myReaction: null,
        savedByMe: false,
        repostedByMe: false,
        quote: seed?.quote ?? null,
        quoteUnavailable: false,
        mine: true,
        story,
        storyStatusId: null,
      }
    : null;

  const FIcon = FORMAT_ICON[format];
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center gap-2">
          {!edit && !seed?.quote ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Change format"
              onClick={() => setFormat(null)}
            >
              <ArrowLeft className="size-4" />
            </Button>
          ) : null}
          <span
            className={cn(
              'flex size-8 items-center justify-center rounded-lg bg-gradient-to-br text-white',
              FORMAT_TINT[format],
            )}
          >
            <FIcon className="size-4" />
          </span>
          <p className="text-label text-text">{POST_FORMAT_LABEL[format].one}</p>
          <div className="ml-auto flex rounded-md border border-border p-0.5">
            {(['content', 'settings'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPanel(p)}
                className={cn(
                  'flex items-center gap-1.5 rounded-sm px-3 py-1 text-meta',
                  panel === p ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
                )}
              >
                {p === 'content' ? (
                  <AlignLeft className="size-3.5" />
                ) : (
                  <Settings2 className="size-3.5" />
                )}
                {p === 'content' ? 'Content' : 'Audience & controls'}
              </button>
            ))}
          </div>
        </div>

        {panel === 'content' ? (
          <div className="flex flex-col gap-4">
            {['article', 'video', 'event', 'celebration', 'audio', 'document', 'link'].includes(
              format,
            ) ? (
              <Labeled
                label={
                  format === 'event'
                    ? 'Event name'
                    : format === 'article'
                      ? 'Headline'
                      : 'Title (optional)'
                }
                error={errors.title}
              >
                <Input
                  value={title}
                  maxLength={200}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={format === 'article' ? 'A headline that makes people read on' : ''}
                />
              </Labeled>
            ) : null}
            {format === 'celebration' ? (
              <Labeled label="What are you celebrating?" error={errors.celebration}>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {CELEBRATION_KINDS.map((k) => (
                    <button
                      key={k}
                      onClick={() => setCelebration(k)}
                      className={cn(
                        'flex flex-col items-center gap-1 rounded-lg border p-2 text-meta transition-all',
                        celebration === k
                          ? 'scale-[1.03] border-accent bg-accent-soft text-text'
                          : 'border-border text-text-muted hover:border-border-strong',
                      )}
                    >
                      <span className="text-xl">{CELEBRATION_META[k].emoji}</span>
                      {CELEBRATION_META[k].label}
                    </button>
                  ))}
                </div>
              </Labeled>
            ) : null}
            <Labeled
              label={
                format === 'poll' ? 'Your question' : format === 'article' ? 'Article' : 'Caption'
              }
              error={errors.text}
              hint={`${text.length}/${textMax}`}
            >
              <MentionTextarea
                value={text}
                onChange={setText}
                max={textMax}
                rows={format === 'article' ? 12 : 5}
                placeholder={
                  seed?.quote
                    ? 'Add your thoughts…'
                    : format === 'poll'
                      ? 'What do you want to ask?'
                      : 'What do you want to talk about? Use #hashtags and @mentions'
                }
              />
            </Labeled>

            {maxMedia > 0 && !locked ? (
              <MediaDrop
                format={format}
                items={items}
                setItems={setItems}
                onFiles={addFiles}
                onRemove={removeItem}
                onEdit={setEditingKey}
                error={errors.media}
                max={maxMedia}
                policy={policy}
              />
            ) : null}
            <MediaEditor
              format={format}
              maxSeconds={maxVideoMs ? maxVideoMs / 1000 : null}
              media={
                editing
                  ? {
                      url: editing.url,
                      mimeType: editing.mimeType,
                      fileName: editing.fileName,
                      durationMs: editing.durationMs,
                      look: editing.look,
                      trim: editing.trim,
                      canReplace: !!editing.file || !locked,
                    }
                  : null
              }
              onClose={() => setEditingKey(null)}
              onApply={(e) => editing && applyEdit(editing.key, e)}
            />
            {locked && items.length ? (
              <p className="text-meta text-text-subtle">
                {items.length} file{items.length === 1 ? '' : 's'} attached (they can’t change after
                posting).
              </p>
            ) : null}
            {(format === 'video' || format === 'reel' || format === 'audio') && !locked ? (
              <Labeled label="Cover picture (optional)">
                <div className="flex items-center gap-3">
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cover.url} alt="" className="size-16 rounded-md object-cover" />
                  ) : null}
                  <FileButton
                    accept="image/*"
                    onFile={setCoverFile}
                    label={cover ? 'Change cover' : 'Choose a cover'}
                  />
                  {cover ? (
                    <Button variant="ghost" size="sm" onClick={() => setCover(null)}>
                      Remove
                    </Button>
                  ) : null}
                </div>
              </Labeled>
            ) : null}
            {format === 'poll' && !locked ? (
              <PollEditor poll={poll} setPoll={setPoll} error={errors.poll} />
            ) : null}
            {format === 'event' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Labeled label="Starts" error={errors.event}>
                  <Input
                    type="datetime-local"
                    value={event.startsAt}
                    onChange={(e) => setEvent({ ...event, startsAt: e.target.value })}
                  />
                </Labeled>
                <Labeled label="Ends (optional)">
                  <Input
                    type="datetime-local"
                    value={event.endsAt}
                    onChange={(e) => setEvent({ ...event, endsAt: e.target.value })}
                  />
                </Labeled>
                <Labeled label="Where">
                  <Input
                    value={event.where}
                    placeholder="Venue or Online"
                    onChange={(e) => setEvent({ ...event, where: e.target.value })}
                  />
                </Labeled>
                <Labeled label="Joining or ticket link">
                  <Input
                    value={event.url}
                    placeholder="https://"
                    onChange={(e) => setEvent({ ...event, url: e.target.value })}
                  />
                </Labeled>
              </div>
            ) : null}
            {format === 'link' ? (
              <Labeled label="Link" error={errors.link}>
                <Input
                  value={link}
                  placeholder="https://example.com/article"
                  onChange={(e) => setLink(e.target.value)}
                />
              </Labeled>
            ) : null}
            <HashtagEditor text={text} tags={tags} setTags={setTags} max={policy.limits.hashtags} />
            {storyOk && !seed?.quote && !locked ? (
              <div
                className={cn(
                  'flex items-center gap-3 rounded-lg border p-3 transition-colors',
                  story ? 'border-accent bg-accent-soft' : 'border-border',
                )}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#f97316] via-[#ec4899] to-[#189060] p-[2px]">
                  <span className="flex size-full items-center justify-center rounded-full bg-surface">
                    <CircleDashed className="size-4 text-accent" />
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-label text-text">Also share to your story</p>
                  <p className="text-meta text-text-subtle">
                    {audience === 'only_me'
                      ? 'Posts only you can see stay off your story.'
                      : `For 24 hours when it goes live, ${
                          format === 'text'
                            ? 'as a text story'
                            : format === 'carousel'
                              ? 'with the first slide'
                              : 'with the same picture or video'
                        }. Same audience as the post.`}
                  </p>
                </div>
                <Switch
                  checked={story && audience !== 'only_me'}
                  onChange={setStory}
                  label="Also share to your story"
                />
              </div>
            ) : null}
            <details className="group rounded-lg border border-border">
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-label text-text-muted">
                <MapPin className="size-4" /> Place and button
                <span className="ml-auto text-meta text-text-subtle">
                  {location || cta.label ? 'Added' : 'Optional'}
                </span>
              </summary>
              <div className="grid gap-3 border-t border-border p-3 sm:grid-cols-2">
                <Labeled label="Location">
                  <Input
                    value={location}
                    maxLength={120}
                    placeholder="City, venue or place"
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </Labeled>
                <div />
                <Labeled label="Button text">
                  <Input
                    value={cta.label}
                    maxLength={30}
                    placeholder="Register, Shop now, Learn more…"
                    onChange={(e) => setCta({ ...cta, label: e.target.value })}
                  />
                </Labeled>
                <Labeled label="Button link">
                  <Input
                    value={cta.url}
                    placeholder="https://"
                    onChange={(e) => setCta({ ...cta, url: e.target.value })}
                  />
                </Labeled>
              </div>
            </details>
          </div>
        ) : (
          <SettingsPanel
            audience={audience}
            setAudience={setAudience}
            userIds={userIds}
            setUserIds={setUserIds}
            controls={controls}
            setControls={setControls}
            error={errors.audience}
          />
        )}

        {!locked && (!rules.canPost || formatOff) ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-meta text-text"
          >
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
            <span>
              {formatOff
                ? `${POST_FORMAT_LABEL[format].many} are turned off by your administrator. You can keep this as a draft.`
                : `${rules.reason ?? 'Posting is turned off'}. You can still save drafts.`}
            </span>
          </div>
        ) : null}
        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center gap-2 border-t border-border bg-surface px-5 py-3">
          {!locked ? (
            <div className="flex rounded-md border border-border p-0.5">
              {(['now', 'schedule', 'draft'] as const)
                .filter((m) => m !== 'schedule' || canSchedule || mode === 'schedule')
                .map((m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={cn(
                      'rounded-sm px-3 py-1 text-meta',
                      mode === m ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
                    )}
                  >
                    {m === 'now' ? 'Post now' : m === 'schedule' ? 'Schedule' : 'Draft'}
                  </button>
                ))}
            </div>
          ) : null}
          {mode === 'schedule' && !locked ? (
            <div className="flex flex-col">
              <Input
                type="datetime-local"
                value={when}
                min={toLocalInput(new Date())}
                onChange={(e) => setWhen(e.target.value)}
                className="h-9"
                aria-label="Publish at"
              />
              <span className={cn('text-[11px]', errors.when ? 'text-danger' : 'text-text-subtle')}>
                {errors.when ?? `Your time (${zone})`}
              </span>
            </div>
          ) : null}
          <div className="ml-auto flex gap-2">
            {failed ? (
              <span className="self-center text-meta text-danger">A file didn’t upload</span>
            ) : null}
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            {!locked && mode !== 'draft' ? (
              <Button variant="secondary" disabled={busy} onClick={() => submit('draft')}>
                <Save className="size-4" /> Save draft
              </Button>
            ) : null}
            <Button disabled={busy || !!uploading} onClick={() => submit(locked ? 'now' : mode)}>
              {mode === 'schedule' && !locked ? (
                <CalendarClock className="size-4" />
              ) : mode === 'draft' && !locked ? (
                <Save className="size-4" />
              ) : (
                <Send className="size-4" />
              )}
              {locked
                ? 'Save'
                : mode === 'now'
                  ? edit?.status === 'published'
                    ? 'Save'
                    : 'Post'
                  : mode === 'schedule'
                    ? 'Schedule'
                    : 'Save draft'}
            </Button>
          </div>
        </div>
      </div>

      <aside className="hidden min-w-0 lg:block">
        <p className="mb-2 text-overline uppercase text-text-subtle">Live preview</p>
        <div className="max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-bg p-3">
          {previewPost ? <Preview post={previewPost} /> : null}
          <p className="mt-2 flex items-center gap-1 text-meta text-text-subtle">
            {React.createElement(AUDIENCE_ICON[audience], { className: 'size-3.5' })}
            {POST_AUDIENCE_LABEL[audience].label}: {POST_AUDIENCE_LABEL[audience].detail}
          </p>
        </div>
      </aside>
    </div>
  );
}

function Preview({ post }: { post: Post }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <Avatar
          name={post.author.displayName}
          who={post.author.userId}
          src={post.author.avatarUrl ? toApiUrl(post.author.avatarUrl) : null}
          size="sm"
        />
        <div className="min-w-0">
          <p className="truncate text-label text-text">{post.author.displayName}</p>
          <p className="text-meta text-text-subtle">now</p>
        </div>
      </div>
      {post.format === 'article' && post.title ? (
        <h3 className="mb-1 font-display text-h3 text-text">{post.title}</h3>
      ) : null}
      {post.text ? (
        <RichText text={post.text} className="text-label font-normal text-text" />
      ) : null}
      {post.hashtags.length ? (
        <p className="mt-1 flex flex-wrap gap-x-1.5 text-meta text-accent">
          {post.hashtags.map((t) => (
            <span key={t}>#{t}</span>
          ))}
        </p>
      ) : null}
      <div className="mt-2">
        <PostBody post={post} onDownload={() => undefined} onVote={() => undefined} compact />
      </div>
      {post.quote ? (
        <div className="mt-2 rounded-lg border border-border p-2 text-meta text-text-muted">
          <span className="font-medium text-text">{post.quote.author.displayName}</span>:{' '}
          {post.quote.text.slice(0, 140)}
        </div>
      ) : null}
    </div>
  );
}

function Labeled({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-label text-text">{label}</span>
        {hint ? <span className="text-meta text-text-subtle">{hint}</span> : null}
      </div>
      {children}
      {error ? <span className="text-meta text-danger">{error}</span> : null}
    </div>
  );
}

function FormatPicker({
  onPick,
  policy,
}: {
  onPick: (f: PostFormat) => void;
  policy: ContentPolicy;
}) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
      {POST_FORMATS.filter((f) => policy.formats.includes(f)).map((f, i) => {
        const Icon = FORMAT_ICON[f];
        return (
          <motion.button
            key={f}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { delay: i * 0.025 } }}
            whileHover={{ y: -3 }}
            onClick={() => onPick(f)}
            className="group flex flex-col items-start gap-2 rounded-xl border border-border bg-surface p-3 text-left shadow-sm transition-shadow hover:border-accent hover:shadow-md"
          >
            <span
              className={cn(
                'flex size-10 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow',
                FORMAT_TINT[f],
              )}
            >
              <Icon className="size-5" />
            </span>
            <span className="text-label text-text">{POST_FORMAT_LABEL[f].one}</span>
            <span className="text-meta text-text-subtle">{postFormatHint(policy, f)}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

function FileButton({
  accept,
  onFile,
  label,
}: {
  accept: string;
  onFile: (f: File) => void;
  label: string;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
      <Button variant="outline" size="sm" onClick={() => ref.current?.click()}>
        <UploadCloud className="size-4" /> {label}
      </Button>
    </>
  );
}

const ACCEPT_ATTR: Partial<Record<PostFormat, string>> = {
  photo: 'image/*',
  carousel: 'image/*,video/*',
  video: 'video/*',
  reel: 'video/*',
  audio: 'audio/*',
  document: '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv',
  article: 'image/*',
  event: 'image/*',
  celebration: 'image/*',
  text: 'image/*',
  link: 'image/*',
};

function MediaDrop({
  format,
  items,
  setItems,
  onFiles,
  onRemove,
  onEdit,
  error,
  max,
  policy,
}: {
  format: PostFormat;
  policy: ContentPolicy;
  items: Item[];
  setItems: React.Dispatch<React.SetStateAction<Item[]>>;
  onFiles: (f: File[]) => void;
  onRemove: (key: string) => void;
  onEdit: (key: string) => void;
  error?: string;
  max: number;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);
  const [recording, setRecording] = React.useState(false);
  const [editing, setEditing] = React.useState<string | null>(null);
  const editItem = items.find((i) => i.key === editing);
  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        hidden
        multiple={max > 1}
        accept={ACCEPT_ATTR[format]}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      {items.length < max ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            onFiles([...e.dataTransfer.files]);
          }}
          className={cn(
            'flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors',
            over ? 'border-accent bg-accent-soft' : 'border-border hover:border-border-strong',
          )}
        >
          <motion.span
            animate={over ? { y: -4, scale: 1.1 } : { y: 0, scale: 1 }}
            className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent"
          >
            <UploadCloud className="size-6" />
          </motion.span>
          <p className="text-label text-text">
            Drag and drop{' '}
            {format === 'document' ? 'a file' : max > 1 ? `up to ${max} files` : 'a file'} here
          </p>
          <p className="text-meta text-text-subtle">
            {format === 'reel'
              ? `Vertical video, up to ${durationLabel(policy.durations.reel)}`
              : fileHint(policy, format)}
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => input.current?.click()}>
              <Plus className="size-4" /> Choose {max > 1 ? 'files' : 'a file'}
            </Button>
            {(format === 'reel' || format === 'video') &&
            typeof navigator !== 'undefined' &&
            navigator.mediaDevices ? (
              <Button size="sm" variant="secondary" onClick={() => setRecording(true)}>
                <Camera className="size-4" /> Record
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {error ? <span className="text-meta text-danger">{error}</span> : null}
      {items.length ? (
        <Reorder.Group
          axis="x"
          values={items}
          onReorder={setItems}
          className="flex gap-2 overflow-x-auto pb-1 scroll-fade-x"
        >
          {items.map((it, i) => (
            <Reorder.Item
              key={it.key}
              value={it}
              className="relative size-24 shrink-0 cursor-grab overflow-hidden rounded-lg border border-border bg-surface-raised active:cursor-grabbing"
            >
              {it.mimeType.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={it.url}
                  alt={it.alt}
                  className="pointer-events-none h-full w-full object-cover"
                />
              ) : it.mimeType.startsWith('video/') ? (
                <video
                  src={it.url}
                  muted
                  className="pointer-events-none h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-1 p-1 text-center">
                  <FileText className="size-6 text-text-muted" />
                  <span className="line-clamp-2 text-[10px] text-text-muted">{it.fileName}</span>
                  <span className="text-[10px] text-text-subtle">{formatBytes(it.sizeBytes)}</span>
                </div>
              )}
              {max > 1 ? (
                <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] text-white">
                  {i + 1}
                </span>
              ) : null}
              <button
                aria-label="Remove"
                onClick={() => onRemove(it.key)}
                className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
              >
                <X className="size-3" />
              </button>
              {it.mimeType.startsWith('image/') || it.mimeType.startsWith('video/') ? (
                <span className="absolute inset-x-1 bottom-1 flex justify-between gap-1">
                  <button
                    onClick={() => onEdit(it.key)}
                    className="inline-flex items-center gap-0.5 rounded bg-black/60 px-1 text-[10px] text-white hover:bg-black/80"
                  >
                    <Wand2 className="size-2.5" /> Edit
                  </button>
                  <button
                    onClick={() => setEditing(it.key)}
                    className="rounded bg-black/60 px-1 text-[10px] text-white hover:bg-black/80"
                  >
                    {it.alt || it.caption ? 'Alt ✓' : 'Alt'}
                  </button>
                </span>
              ) : null}
              {it.look || it.trim ? (
                <span className="absolute left-1 bottom-6 rounded bg-accent px-1 text-[9px] text-accent-fg">
                  {it.trim ? 'Trimmed' : 'Edited'}
                </span>
              ) : null}
              {!it.attachmentId && !it.error ? (
                <div className="absolute inset-x-0 bottom-0 h-1 bg-black/30">
                  <div
                    className="h-full bg-accent transition-[width]"
                    style={{ width: `${Math.round(it.progress * 100)}%` }}
                  />
                </div>
              ) : null}
              {it.error ? (
                <div className="absolute inset-0 flex items-center justify-center bg-danger/80 p-1 text-center text-[10px] text-white">
                  {it.error}
                </div>
              ) : null}
            </Reorder.Item>
          ))}
        </Reorder.Group>
      ) : null}
      {items.length > 1 ? <p className="text-meta text-text-subtle">Drag to reorder.</p> : null}
      {editItem ? (
        <div className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-2">
          <Labeled label="Alt text (for screen readers)">
            <Input
              value={editItem.alt}
              maxLength={300}
              onChange={(e) =>
                setItems((xs) =>
                  xs.map((x) => (x.key === editing ? { ...x, alt: e.target.value } : x)),
                )
              }
            />
          </Labeled>
          <Labeled label="Caption for this slide">
            <Input
              value={editItem.caption}
              maxLength={500}
              onChange={(e) =>
                setItems((xs) =>
                  xs.map((x) => (x.key === editing ? { ...x, caption: e.target.value } : x)),
                )
              }
            />
          </Labeled>
          <div className="sm:col-span-2">
            <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
              Done
            </Button>
          </div>
        </div>
      ) : null}
      {recording ? (
        <Recorder
          vertical={format === 'reel'}
          maxSeconds={(maxPlayedMs(policy, format, 'video/mp4') ?? 600_000) / 1000}
          onClose={() => setRecording(false)}
          onDone={(f) => {
            setRecording(false);
            onFiles([f]);
          }}
        />
      ) : null}
    </div>
  );
}

/** Records a clip with the camera (a reel, or a video). */
function Recorder({
  vertical,
  maxSeconds,
  onClose,
  onDone,
}: {
  vertical: boolean;
  maxSeconds: number;
  onClose: () => void;
  onDone: (f: File) => void;
}) {
  const video = React.useRef<HTMLVideoElement>(null);
  const stream = React.useRef<MediaStream | null>(null);
  const rec = React.useRef<MediaRecorder | null>(null);
  const [secs, setSecs] = React.useState(0);
  const [state, setState] = React.useState<'starting' | 'ready' | 'recording' | 'error'>(
    'starting',
  );
  React.useEffect(() => {
    let live = true;
    navigator.mediaDevices
      .getUserMedia({ video: vertical ? { aspectRatio: 9 / 16, height: 1280 } : true, audio: true })
      .then((s) => {
        if (!live) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) video.current.srcObject = s;
        setState('ready');
      })
      .catch(() => setState('error'));
    return () => {
      live = false;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [vertical]);
  React.useEffect(() => {
    if (state !== 'recording') return;
    const t = setInterval(
      () =>
        setSecs((s) => {
          if (s + 1 >= maxSeconds) rec.current?.stop();
          return s + 1;
        }),
      1000,
    );
    return () => clearInterval(t);
  }, [state, maxSeconds]);
  const start = () => {
    const s = stream.current;
    if (!s) return;
    const type =
      ['video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      ) ?? '';
    const r = new MediaRecorder(s, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      const mime = (r.mimeType || 'video/webm').split(';')[0]!;
      const blob = new Blob(chunks, { type: mime });
      onDone(
        new File(
          [blob],
          `${vertical ? 'reel' : 'video'}-${Date.now()}.${mime.includes('mp4') ? 'mp4' : 'webm'}`,
          { type: mime },
        ),
      );
    };
    rec.current = r;
    r.start(1000);
    setSecs(0);
    setState('recording');
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={vertical ? 'Record a reel' : 'Record a video'}
        description={`Up to ${maxSeconds} seconds.`}
      >
        <div className="flex flex-col items-center gap-3">
          <div
            className={cn(
              'relative overflow-hidden rounded-xl bg-black',
              vertical ? 'aspect-[9/16] h-[56vh]' : 'aspect-video w-full',
            )}
          >
            <video
              ref={video}
              autoPlay
              muted
              playsInline
              className="h-full w-full -scale-x-100 object-cover"
            />
            {state === 'recording' ? (
              <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-danger px-2 py-0.5 text-meta text-white">
                <span className="size-2 animate-pulse rounded-full bg-white" />
                {secs}s / {maxSeconds}s
              </span>
            ) : null}
            {state === 'error' ? (
              <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-label text-white">
                Camera or microphone not available. Allow access in your browser and try again.
              </p>
            ) : null}
          </div>
          {state === 'recording' ? (
            <Button variant="danger" onClick={() => rec.current?.stop()}>
              <Square className="size-4" /> Stop and use
            </Button>
          ) : (
            <Button disabled={state !== 'ready'} onClick={start}>
              <span className="size-3 rounded-full bg-danger" /> Start recording
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PollEditor({
  poll,
  setPoll,
  error,
}: {
  poll: { options: string[]; durationHours: number; multiple: boolean };
  setPoll: (p: { options: string[]; durationHours: number; multiple: boolean }) => void;
  error?: string;
}) {
  return (
    <Labeled label="Choices" error={error}>
      <div className="flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {poll.options.map((o, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="flex gap-1.5"
            >
              <Input
                value={o}
                maxLength={80}
                placeholder={`Choice ${i + 1}`}
                onChange={(e) =>
                  setPoll({
                    ...poll,
                    options: poll.options.map((x, k) => (k === i ? e.target.value : x)),
                  })
                }
              />
              {poll.options.length > 2 ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Remove choice"
                  onClick={() =>
                    setPoll({ ...poll, options: poll.options.filter((_, k) => k !== i) })
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </motion.div>
          ))}
        </AnimatePresence>
        <div className="flex flex-wrap items-center gap-3">
          {poll.options.length < 6 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPoll({ ...poll, options: [...poll.options, ''] })}
            >
              <Plus className="size-4" /> Add choice
            </Button>
          ) : null}
          <label className="flex items-center gap-2 text-meta text-text-muted">
            Open for
            <select
              className="rounded-md border border-border bg-surface px-2 py-1 text-meta text-text"
              value={poll.durationHours}
              onChange={(e) => setPoll({ ...poll, durationHours: Number(e.target.value) })}
            >
              {[
                [24, '1 day'],
                [72, '3 days'],
                [168, '1 week'],
                [336, '2 weeks'],
              ].map(([h, l]) => (
                <option key={h} value={h}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-meta text-text-muted">
            <Switch
              checked={poll.multiple}
              onChange={(v) => setPoll({ ...poll, multiple: v })}
              label="Allow several choices"
            />{' '}
            Several choices
          </label>
        </div>
      </div>
    </Labeled>
  );
}

/** Textarea with @mention suggestions from your connections and followers. */
function MentionTextarea({
  value,
  onChange,
  max,
  rows,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  max: number;
  rows: number;
  placeholder: string;
}) {
  const { data: people } = useNet<(NetworkPerson & { connected: boolean })[]>(`${POSTS}/people`, [
    'posts',
    'connections',
    'follows',
  ]);
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const [q, setQ] = React.useState<string | null>(null);
  const check = (v: string, caret: number) => {
    const m = /(^|\s)@([a-z0-9._]{0,30})$/i.exec(v.slice(0, caret));
    setQ(m ? m[2]!.toLowerCase() : null);
  };
  const matches =
    q === null
      ? []
      : (people ?? [])
          .filter((p) => p.handle.includes(q) || p.displayName.toLowerCase().includes(q))
          .slice(0, 6);
  const pick = (p: NetworkPerson) => {
    const el = ref.current!;
    const caret = el.selectionStart;
    const before = value.slice(0, caret).replace(/@([a-z0-9._]{0,30})$/i, `@${p.handle} `);
    const next = before + value.slice(caret);
    onChange(next);
    setQ(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length, before.length);
    });
  };
  return (
    <div className="relative">
      <Textarea
        ref={ref}
        rows={rows}
        value={value}
        maxLength={max}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          check(e.target.value, e.target.selectionStart);
        }}
        onBlur={() => setTimeout(() => setQ(null), 150)}
        className="resize-y text-body"
      />
      {matches.length ? (
        <div className="absolute left-2 top-full z-30 mt-1 w-72 rounded-lg border border-border bg-surface p-1 shadow-lg">
          {matches.map((p) => (
            <button
              key={p.userId}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-raised"
            >
              <Avatar
                name={p.displayName}
                who={p.userId}
                src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
                size="xs"
              />
              <span className="min-w-0 truncate text-label text-text">{p.displayName}</span>
              <span className="truncate text-meta text-text-subtle">@{p.handle}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function HashtagEditor({
  text,
  tags,
  setTags,
  max,
}: {
  max: number;
  text: string;
  tags: string[];
  setTags: (t: string[]) => void;
}) {
  const net = useNetwork();
  const { toast } = useToast();
  const { data: sets } = useNet<HashtagSet[]>(`${POSTS}/hashtag-sets`, ['posts']);
  const { data: mine } = useNet<string[]>(`${POSTS}/hashtags/mine`, ['posts']);
  const { data: trending } = useNet<{ tag: string; posts: number }[]>(`${POSTS}/trending`, [
    'posts',
  ]);
  const [draft, setDraft] = React.useState('');
  const [saveName, setSaveName] = React.useState<string | null>(null);
  const inText = hashtagsOf(text);
  const all = [...new Set([...inText, ...tags])];
  const add = (raw: string) => {
    const out = raw
      .split(/[\s,]+/)
      .map(cleanHashtag)
      .filter((t): t is string => !!t);
    const next = [...new Set([...tags, ...out])]
      .filter((t) => !inText.includes(t))
      .slice(0, Math.max(0, max - inText.length));
    setTags(next);
  };
  const suggestions = [...new Set([...(mine ?? []), ...(trending ?? []).map((t) => t.tag)])]
    .filter((t) => !all.includes(t))
    .slice(0, 10);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex items-center gap-2">
        <Hash className="size-4 text-text-muted" />
        <span className="text-label text-text">Hashtags</span>
        <span className="ml-auto text-meta text-text-subtle">
          {all.length}/{max}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {inText.map((t) => (
          <span
            key={t}
            className="rounded-full bg-accent-soft px-2.5 py-0.5 text-meta text-accent"
            title="In your caption"
          >
            #{t}
          </span>
        ))}
        {tags.map((t) => (
          <span
            key={t}
            className="flex items-center gap-1 rounded-full border border-accent/40 px-2.5 py-0.5 text-meta text-accent"
          >
            #{t}
            <button
              aria-label={`Remove #${t}`}
              onClick={() => setTags(tags.filter((x) => x !== t))}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
              e.preventDefault();
              add(draft);
              setDraft('');
            }
          }}
          onBlur={() => {
            if (draft) add(draft);
            setDraft('');
          }}
          placeholder="Add a hashtag"
          className="min-w-28 flex-1 bg-transparent text-meta text-text outline-none placeholder:text-text-subtle"
        />
      </div>
      {sets?.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-meta text-text-subtle">Saved sets:</span>
          {sets.map((s) => (
            <button
              key={s.setId}
              onClick={() => add(s.tags.join(' '))}
              className="rounded-md border border-border px-2 py-0.5 text-meta text-text hover:border-accent"
              title={s.tags.map((t) => `#${t}`).join(' ')}
            >
              {s.name} <span className="text-text-subtle">({s.tags.length})</span>
            </button>
          ))}
        </div>
      ) : null}
      {suggestions.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-meta text-text-subtle">Suggested:</span>
          {suggestions.map((t) => (
            <button
              key={t}
              onClick={() => add(t)}
              className="rounded-full px-2 py-0.5 text-meta text-text-muted hover:bg-surface-raised hover:text-accent"
            >
              #{t}
            </button>
          ))}
        </div>
      ) : null}
      {all.length ? (
        saveName === null ? (
          <button
            className="w-fit text-meta text-accent hover:underline"
            onClick={() => setSaveName('')}
          >
            Save these as a hashtag set
          </button>
        ) : (
          <div className="flex gap-2">
            <Input
              value={saveName}
              placeholder="Set name, e.g. Market research"
              maxLength={40}
              onChange={(e) => setSaveName(e.target.value)}
              className="h-8"
            />
            <Button
              size="sm"
              disabled={!saveName.trim()}
              onClick={async () => {
                try {
                  await net.act({
                    method: 'POST',
                    path: `${POSTS}/hashtag-sets`,
                    body: { name: saveName.trim(), tags: all },
                    label: 'Save hashtag set',
                    scopes: ['posts'],
                  });
                  toast({ title: 'Hashtag set saved', tone: 'success' });
                  setSaveName(null);
                } catch (e) {
                  toast({
                    title: 'Couldn’t save the set',
                    description: errorText(e),
                    tone: 'danger',
                  });
                }
              }}
            >
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSaveName(null)}>
              Cancel
            </Button>
          </div>
        )
      ) : null}
    </div>
  );
}

const WHO_FOR_REACTIONS: EngageWho[] = ['everyone', 'followers', 'connections', 'off'];

function SettingsPanel({
  audience,
  setAudience,
  userIds,
  setUserIds,
  controls,
  setControls,
  error,
}: {
  audience: PostAudience;
  setAudience: (a: PostAudience) => void;
  userIds: string[];
  setUserIds: (u: string[]) => void;
  controls: PostControls;
  setControls: (c: PostControls) => void;
  error?: string;
}) {
  const set = <K extends keyof PostControls>(k: K, v: PostControls[K]) =>
    setControls({ ...controls, [k]: v });
  return (
    <div className="flex flex-col gap-4">
      <Labeled label="Who can see it" error={error}>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {POST_AUDIENCES.map((a) => {
            const Icon = AUDIENCE_ICON[a];
            return (
              <button
                key={a}
                onClick={() => setAudience(a)}
                className={cn(
                  'flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors',
                  audience === a
                    ? 'border-accent bg-accent-soft'
                    : 'border-border hover:border-border-strong',
                )}
              >
                <Icon className="mt-0.5 size-4 shrink-0 text-accent" />
                <span>
                  <span className="block text-label text-text">{POST_AUDIENCE_LABEL[a].label}</span>
                  <span className="block text-meta text-text-subtle">
                    {POST_AUDIENCE_LABEL[a].detail}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </Labeled>
      {audience === 'selected' ? <PeoplePicker value={userIds} onChange={setUserIds} /> : null}
      <Labeled label="Who can comment">
        <select
          className="h-10 rounded-md border border-border bg-surface px-3 text-label text-text"
          value={controls.comments}
          onChange={(e) => set('comments', e.target.value as EngageWho)}
        >
          {ENGAGE_WHO.map((w) => (
            <option key={w} value={w}>
              {ENGAGE_WHO_LABEL[w]}
            </option>
          ))}
        </select>
      </Labeled>
      {controls.comments === 'selected' ? (
        <PeoplePicker value={controls.commentUserIds} onChange={(v) => set('commentUserIds', v)} />
      ) : null}
      <Labeled label="Who can like and react">
        <select
          className="h-10 rounded-md border border-border bg-surface px-3 text-label text-text"
          value={controls.reactions === 'selected' ? 'everyone' : controls.reactions}
          onChange={(e) => set('reactions', e.target.value as EngageWho)}
        >
          {WHO_FOR_REACTIONS.map((w) => (
            <option key={w} value={w}>
              {ENGAGE_WHO_LABEL[w]}
            </option>
          ))}
        </select>
      </Labeled>
      <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {(
          [
            ['hideCounts', 'Hide like and reaction counts', 'Only you see the numbers'],
            ['reposts', 'Allow reposts and quotes', 'People can share it to their followers'],
            ['sharing', 'Allow sharing', 'Copy link and share to chats'],
            ['downloads', 'Allow downloads', 'Save the photos, videos and files'],
            ['embedding', 'Allow embedding', 'Show it on other websites (public posts only)'],
          ] as const
        ).map(([k, label, hint]) => (
          <div key={k} className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-label text-text">{label}</p>
              <p className="text-meta text-text-subtle">{hint}</p>
            </div>
            <Switch checked={controls[k]} onChange={(v) => set(k, v)} label={label} />
          </div>
        ))}
      </div>
    </div>
  );
}

function PeoplePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { data } = useNet<(NetworkPerson & { connected: boolean })[]>(`${POSTS}/people`, [
    'posts',
    'connections',
    'follows',
  ]);
  const [q, setQ] = React.useState('');
  const list = (data ?? []).filter(
    (p) =>
      !q ||
      p.displayName.toLowerCase().includes(q.toLowerCase()) ||
      p.handle.includes(q.toLowerCase()),
  );
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex items-center gap-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search your connections and followers"
          className="h-9"
        />
        <span className="shrink-0 text-meta text-text-subtle">{value.length} chosen</span>
      </div>
      <div className="flex max-h-56 flex-col overflow-y-auto">
        {list.map((p) => {
          const on = value.includes(p.userId);
          return (
            <label
              key={p.userId}
              className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-surface-raised"
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() =>
                  onChange(on ? value.filter((x) => x !== p.userId) : [...value, p.userId])
                }
                className="accent-[var(--sc-accent)]"
              />
              <Avatar
                name={p.displayName}
                who={p.userId}
                src={p.avatarUrl ? toApiUrl(p.avatarUrl) : null}
                size="xs"
              />
              <span className="min-w-0 flex-1 truncate text-label text-text">{p.displayName}</span>
              <span className="text-meta text-text-subtle">
                {p.connected ? 'Connection' : 'Follower'}
              </span>
            </label>
          );
        })}
        {data && !list.length ? (
          <p className="p-2 text-meta text-text-subtle">No one found. Connect with people first.</p>
        ) : null}
      </div>
    </div>
  );
}

/** "JPEG, PNG · up to 25 MB" for the drop area, from the admin rules. */
function fileHint(policy: ContentPolicy, format: PostFormat): string {
  const kinds = (
    format === 'document'
      ? ['document']
      : format === 'audio'
        ? ['audio']
        : format === 'video'
          ? ['video']
          : format === 'carousel'
            ? ['image', 'video']
            : ['image']
  ) as (keyof ContentPolicy['fileTypes'])[];
  return kinds
    .map((k) => {
      const types = POST_FILE_TYPES[k]
        .filter((t) => policy.fileTypes[k].includes(t.id))
        .map((t) => t.label);
      return `${types.join(', ')} · up to ${policy.fileMb[k]} MB`;
    })
    .join(' · ');
}
