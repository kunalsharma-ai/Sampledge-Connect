'use client';
import * as React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  Crop,
  ImagePlus,
  Info,
  Link2,
  Loader2,
  Save,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  SOCIAL_FORMATS,
  SOCIAL_FORMAT_INFO,
  SOCIAL_PLATFORM_BY_ID,
  checkSocialTarget,
  cropToRatio,
  fitRatioFor,
  mergeSocialVariant,
  socialFullText,
  socialLength,
  socialRatioLabel,
  type CompanySocialInfo,
  type ConnectedSocialAccount,
  type SocialAccountOptions,
  type SocialFormat,
  type SocialIssue,
  type SocialMediaMeta,
  type SocialPostView,
  type SocialVariant,
} from '@sampledge/contracts';
import { Badge, Button, Input, Textarea, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { cropImage, useSocialApi } from '@/lib/social-publishing';
import { selectClass } from '../workspace/work-ui';
import { PlatformMark } from './platform-ui';

interface MediaItem extends SocialMediaMeta {
  /** Local preview while composing. */
  preview: string | null;
  file?: Blob;
}

interface Uploading {
  id: string;
  name: string;
  progress: number;
}

type Variants = Record<string, SocialVariant & { mediaItems?: MediaItem[] }>;

const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** An existing post to change, or to start a new one from. */
export interface ComposerStart {
  post: SocialPostView;
  copy?: boolean;
}

/**
 * Create once, publish everywhere (docs/social-publishing.md → Composer). The main version is
 * shared; each account can change the caption, hashtags, title, media crop and its platform's
 * options. Every account is checked against its platform's rules as you type.
 */
export function Composer({
  accounts,
  start = null,
  company,
  scheduleFor,
  onDone,
  onConnectMore,
}: {
  accounts: ConnectedSocialAccount[];
  start?: ComposerStart | null;
  /** Writing for the company: its channels, its hashtags, and whether a manager reads it first. */
  company?: CompanySocialInfo;
  /** A new post for this moment (from the calendar). */
  scheduleFor?: string | null;
  onDone: (post: SocialPostView) => void;
  /** Null when this person can't connect accounts. */
  onConnectMore: (() => void) | null;
}) {
  const from = start?.post ?? null;
  const editing = start && !start.copy ? start.post : null;
  const api = useSocialApi();
  const { toast } = useToast();
  const [format, setFormat] = React.useState<SocialFormat>(from?.format ?? 'image');
  const [caption, setCaption] = React.useState(from?.caption ?? '');
  const [hashtags, setHashtags] = React.useState<string[]>(from?.hashtags ?? []);
  const [tagDraft, setTagDraft] = React.useState('');
  const [title, setTitle] = React.useState(from?.title ?? '');
  const [link, setLink] = React.useState(from?.link ?? '');
  const [media, setMedia] = React.useState<MediaItem[]>(
    from?.media.map((m) => ({ ...m, preview: m.url })) ?? [],
  );
  const [uploading, setUploading] = React.useState<Uploading[]>([]);
  const [selected, setSelected] = React.useState<string[]>(
    from?.targets.map((t) => t.accountId) ?? [],
  );
  const [variants, setVariants] = React.useState<Variants>(
    Object.fromEntries(from?.targets.map((t) => [t.accountId, t.variant ?? {}]) ?? []),
  );
  const [open, setOpen] = React.useState<string | null>(null);
  const [options, setOptions] = React.useState<Record<string, SocialAccountOptions>>({});
  const [scheduleAt, setScheduleAt] = React.useState(
    toLocalInput(editing?.scheduledAt ?? scheduleFor ?? null),
  );
  const [showSchedule, setShowSchedule] = React.useState(!!editing?.scheduledAt || !!scheduleFor);
  const [channel, setChannel] = React.useState(
    from ? (from.company?.hubChannelId ?? null) : (company?.channelId ?? null),
  );
  const [busy, setBusy] = React.useState<null | 'draft' | 'publish'>(null);
  const [serverIssues, setServerIssues] = React.useState<Record<string, SocialIssue[]>>({});
  const fileRef = React.useRef<HTMLInputElement>(null);

  const live = accounts.filter((a) => a.status === 'connected');
  const brands = [...new Set(live.map((a) => a.brand ?? ''))];
  const chosen = live.filter((a) => selected.includes(a.id));

  // Load platform choices (TikTok privacy, Pinterest boards) for chosen accounts.
  React.useEffect(() => {
    for (const a of chosen) {
      const needs = SOCIAL_PLATFORM_BY_ID[a.platform].fields.some((f) => f.dynamic);
      if (!needs || options[a.id]) continue;
      setOptions((o) => ({ ...o, [a.id]: { fields: {} } }));
      api
        .options(a.id)
        .then((r) => setOptions((o) => ({ ...o, [a.id]: r })))
        .catch((e: Error) => toast({ title: `${a.name}: ${e.message}`, tone: 'danger' }));
    }
  }, [chosen.map((a) => a.id).join(','), api]); // eslint-disable-line react-hooks/exhaustive-deps

  const base = { format, caption, hashtags, title, link: link.trim() || null, media };
  const targetInput = (id: string) => {
    const v = variants[id];
    return mergeSocialVariant(base, v ? { ...v, media: v.mediaItems ?? v.media } : undefined);
  };
  const issuesFor = (a: ConnectedSocialAccount): SocialIssue[] => [
    ...checkSocialTarget(a.platform, targetInput(a.id)),
    ...(serverIssues[a.id] ?? []).filter((i) => i.field === 'account'),
  ];
  const errorCount = chosen.reduce(
    (n, a) => n + issuesFor(a).filter((i) => i.level === 'error').length,
    0,
  );

  const addFiles = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      if (!/^(image|video)\//.test(file.type)) {
        toast({ title: `${file.name}: only photos and videos`, tone: 'danger' });
        continue;
      }
      const id = Math.random().toString(36).slice(2);
      setUploading((u) => [...u, { id, name: file.name, progress: 0 }]);
      try {
        const meta = await api.upload(
          file,
          file.name,
          (p) => setUploading((u) => u.map((x) => (x.id === id ? { ...x, progress: p } : x))),
          new AbortController().signal,
        );
        setMedia((m) => [...m, { ...meta, preview: URL.createObjectURL(file), file }]);
        if (format === 'text' || format === 'link')
          setFormat(file.type.startsWith('video/') ? 'short_video' : 'image');
      } catch (e) {
        toast({
          title: `${file.name} didn’t upload`,
          description: (e as Error).message,
          tone: 'danger',
        });
      } finally {
        setUploading((u) => u.filter((x) => x.id !== id));
      }
    }
  };

  // Media count picks a sensible format.
  React.useEffect(() => {
    if (format === 'image' && media.length > 1) setFormat('carousel');
    if (format === 'carousel' && media.length === 1)
      setFormat(media[0]!.mimeType.startsWith('video/') ? 'short_video' : 'image');
  }, [media.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const setVariant = (id: string, patch: Partial<SocialVariant & { mediaItems?: MediaItem[] }>) =>
    setVariants((v) => ({ ...v, [id]: { ...v[id], ...patch } }));
  const setOption = (id: string, key: string, value: string | boolean | string[]) =>
    setVariants((v) => ({
      ...v,
      [id]: { ...v[id], options: { ...v[id]?.options, [key]: value } },
    }));

  /** "Fit for <platform>": crop each photo to the platform's best ratio and use it for that account. */
  const fitFor = async (a: ConnectedSocialAccount) => {
    const ratio = fitRatioFor(a.platform, format);
    if (!ratio) return;
    const out: MediaItem[] = [];
    try {
      for (const m of media) {
        if (!m.mimeType.startsWith('image/') || !m.width || !m.height) {
          out.push(m);
          continue;
        }
        const src = m.file ?? (m.preview ? await (await fetch(m.preview)).blob() : null);
        if (!src) {
          out.push(m);
          continue;
        }
        const blob = await cropImage(src, cropToRatio(m.width, m.height, ratio));
        const name = `${(m.fileName ?? 'photo').replace(/\.[^.]+$/, '')}-${SOCIAL_PLATFORM_BY_ID[a.platform].name.toLowerCase().replace(/\W+/g, '')}.jpg`;
        const meta = await api.upload(blob, name, () => undefined, new AbortController().signal);
        out.push({ ...meta, preview: URL.createObjectURL(blob), file: blob });
      }
      setVariant(a.id, { mediaItems: out, media: out });
      toast({ title: `Cropped to ${socialRatioLabel(ratio)} for ${a.name}`, tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t crop', description: (e as Error).message, tone: 'danger' });
    }
  };

  const payload = (draft: boolean) => ({
    format,
    caption,
    hashtags,
    title,
    link: link.trim() || null,
    media: media.map(({ preview: _p, file: _f, ...m }) => m),
    thumbnailId: null,
    targets: selected
      .filter((id) => live.some((a) => a.id === id))
      .map((accountId) => {
        const v = variants[accountId];
        if (!v) return { accountId };
        const { mediaItems, ...rest } = v;
        return {
          accountId,
          variant: {
            ...rest,
            ...(mediaItems
              ? { media: mediaItems.map(({ preview: _p, file: _f, ...m }) => m) }
              : {}),
          },
        };
      }),
    scheduledAt: !draft && showSchedule && scheduleAt ? new Date(scheduleAt).toISOString() : null,
    draft,
    hubChannelId: company ? channel : null,
  });

  const submit = async (draft: boolean) => {
    setBusy(draft ? 'draft' : 'publish');
    try {
      const body = payload(draft);
      const post = editing ? await api.update(editing.id, body) : await api.compose(body);
      toast({
        title: draft
          ? 'Draft saved'
          : post.status === 'review'
            ? 'Sent for approval'
            : body.scheduledAt
              ? `Scheduled for ${new Date(body.scheduledAt).toLocaleString()}`
              : `Publishing to ${body.targets.length} account${body.targets.length === 1 ? '' : 's'}`,
        tone: 'success',
      });
      onDone(post);
    } catch (e) {
      const details =
        e instanceof ApiFailure
          ? (e.error as { details?: { targets?: { accountId: string; issues: SocialIssue[] }[] } })
              .details
          : undefined;
      if (details?.targets)
        setServerIssues(Object.fromEntries(details.targets.map((t) => [t.accountId, t.issues])));
      toast({ title: 'Not published', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const typed = tagDraft.trim().replace(/^#+/, '').toLowerCase();
  const suggested = (company?.hashtags ?? [])
    .filter((t) => !hashtags.includes(t) && t.toLowerCase().includes(typed))
    .slice(0, 8);
  const mediaKind = SOCIAL_FORMAT_INFO[format].media;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]" data-testid="social-composer">
      <div className="flex min-w-0 flex-col gap-4">
        {/* Format */}
        <Section title="1. What are you posting?">
          <div className="flex flex-wrap gap-2">
            {SOCIAL_FORMATS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                title={SOCIAL_FORMAT_INFO[f].hint}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-label transition',
                  f === format
                    ? 'border-transparent bg-gradient-to-r from-[#F43F5E] to-[#8B5CF6] font-semibold text-white shadow'
                    : 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text',
                )}
              >
                {SOCIAL_FORMAT_INFO[f].label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-meta text-text-subtle">{SOCIAL_FORMAT_INFO[format].hint}</p>
        </Section>

        {/* Media */}
        {mediaKind !== 'none' ? (
          <Section title="2. Photos and videos">
            <div
              className="grid grid-cols-3 gap-2 sm:grid-cols-5"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void addFiles(e.dataTransfer.files);
              }}
            >
              {media.map((m, i) => (
                <div
                  key={m.attachmentId}
                  className="group relative aspect-square overflow-hidden rounded-xl border border-border bg-surface-raised"
                >
                  {m.preview ? (
                    m.mimeType.startsWith('video/') ? (
                      <video src={m.preview} className="size-full object-cover" muted />
                    ) : (
                      <img src={m.preview} alt="" className="size-full object-cover" />
                    )
                  ) : null}
                  <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[10px] font-semibold text-white">
                    {m.mimeType.startsWith('video/')
                      ? `${m.durationMs ? `${Math.round(m.durationMs / 1000)}s` : 'Video'}`
                      : m.width && m.height
                        ? socialRatioLabel(m.width / m.height)
                        : 'Photo'}
                  </span>
                  <button
                    type="button"
                    aria-label="Remove"
                    onClick={() => setMedia((x) => x.filter((_, j) => j !== i))}
                    className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition group-hover:opacity-100"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
              {uploading.map((u) => (
                <div
                  key={u.id}
                  className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-raised text-meta text-text-muted"
                >
                  <Loader2 className="size-5 animate-spin" />
                  {Math.round(u.progress * 100)}%
                </div>
              ))}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-border text-meta text-text-muted transition hover:border-accent hover:text-accent"
              >
                <ImagePlus className="size-6" />
                Add
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              hidden
              multiple
              accept="image/*,video/*"
              onChange={(e) => {
                if (e.target.files) void addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <p className="mt-2 text-meta text-text-subtle">
              Drag files here. Videos are sent as they are (the server doesn’t re-encode them);
              photos can be cropped for each platform with “Fit for”.
            </p>
          </Section>
        ) : null}

        {/* Text */}
        <Section title={`${mediaKind !== 'none' ? '3' : '2'}. Caption`}>
          <div className="flex flex-col gap-3">
            {format === 'long_video' ||
            format === 'live' ||
            chosen.some((a) =>
              ['youtube', 'reddit', 'pinterest', 'twitch'].includes(a.platform),
            ) ? (
              <Input
                placeholder="Title (YouTube, Reddit, Pinterest, Twitch stream title…)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={300}
              />
            ) : null}
            <Textarea
              rows={5}
              placeholder="Write your caption once. You can change it for any platform below."
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              data-testid="social-caption"
            />
            <div className="flex flex-wrap items-center gap-2">
              {hashtags.map((t) => (
                <Badge key={t} tone="accent" className="gap-1">
                  #{t}
                  <button
                    type="button"
                    aria-label={`Remove ${t}`}
                    onClick={() => setHashtags((h) => h.filter((x) => x !== t))}
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
              <input
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ',' || e.key === ' ') && tagDraft.trim()) {
                    e.preventDefault();
                    const t = tagDraft.trim().replace(/^#+/, '').replace(/\s+/g, '');
                    if (t && !hashtags.includes(t)) setHashtags((h) => [...h, t]);
                    setTagDraft('');
                  }
                }}
                placeholder="#hashtag, Enter"
                className="min-w-32 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
              />
            </div>
            {suggested.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-meta text-text-subtle">Used before:</span>
                {suggested.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="rounded-full bg-surface-raised px-2.5 py-1 text-meta text-text hover:bg-accent-soft"
                    onClick={() => {
                      setHashtags((h) => [...h, t]);
                      setTagDraft('');
                    }}
                  >
                    #{t}
                  </button>
                ))}
              </div>
            ) : null}
            {format === 'link' || format === 'live' || link ? (
              <div className="flex items-center gap-2">
                <Link2 className="size-4 text-text-subtle" />
                <Input
                  placeholder="https://… (the page to share, or your live stream link)"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                />
              </div>
            ) : (
              <button
                type="button"
                className="self-start text-meta text-accent hover:underline"
                onClick={() => setLink('https://')}
              >
                + Add a link
              </button>
            )}
          </div>
        </Section>

        {/* Targets */}
        <Section
          title={`${mediaKind !== 'none' ? '4' : '3'}. Where to publish`}
          right={
            live.length ? (
              <button
                type="button"
                className="text-meta font-semibold text-accent hover:underline"
                onClick={() =>
                  setSelected(selected.length === live.length ? [] : live.map((a) => a.id))
                }
              >
                {selected.length === live.length ? 'Clear' : 'Select all'}
              </button>
            ) : null
          }
        >
          {!live.length ? (
            <div className="rounded-xl border border-dashed border-border p-5 text-center text-label text-text-muted">
              No accounts connected yet.{' '}
              {onConnectMore ? (
                <button
                  type="button"
                  className="font-semibold text-accent hover:underline"
                  onClick={onConnectMore}
                >
                  {company ? 'Connect the company’s accounts' : 'Connect your accounts'}
                </button>
              ) : (
                'Ask the people who run this hub to connect them.'
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {brands.map((brand) => (
                <div key={brand || '-'} className="flex flex-col gap-2">
                  {brands.length > 1 ? (
                    <div className="text-meta font-semibold uppercase tracking-wider text-text-subtle">
                      {brand || 'No brand'}
                    </div>
                  ) : null}
                  {live
                    .filter((a) => (a.brand ?? '') === brand)
                    .map((a) => {
                      const on = selected.includes(a.id);
                      const issues = on ? issuesFor(a) : [];
                      const errs = issues.filter((i) => i.level === 'error');
                      const p = SOCIAL_PLATFORM_BY_ID[a.platform];
                      const v = variants[a.id];
                      const tInput = targetInput(a.id);
                      const len = socialLength(socialFullText(tInput, a.platform), a.platform);
                      return (
                        <div
                          key={a.id}
                          className={cn(
                            'rounded-2xl border bg-surface transition',
                            on ? 'border-accent/50 shadow-sm' : 'border-border',
                          )}
                          data-testid={`target-${a.platform}`}
                        >
                          <div className="flex items-center gap-3 p-3">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() =>
                                setSelected((s) =>
                                  on ? s.filter((x) => x !== a.id) : [...s, a.id],
                                )
                              }
                              className="size-4 accent-[var(--sc-color-accent,#6366f1)]"
                              aria-label={`Publish to ${a.name}`}
                            />
                            <PlatformMark platform={a.platform} />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-label font-semibold text-text">
                                {a.name}
                              </div>
                              <div className="truncate text-meta text-text-subtle">
                                {p.name}
                                {a.handle ? ` · ${a.handle}` : ''}
                                {p.formats[format] ? ` · as ${p.formats[format]}` : ''}
                              </div>
                            </div>
                            {on ? (
                              <>
                                <span
                                  className={cn(
                                    'text-meta tabular-nums',
                                    len > p.limits.textMax
                                      ? 'font-semibold text-danger'
                                      : 'text-text-subtle',
                                  )}
                                >
                                  {len}/{p.limits.textMax}
                                </span>
                                {errs.length ? (
                                  <Badge tone="danger">
                                    <AlertTriangle className="size-3" /> {errs.length}
                                  </Badge>
                                ) : (
                                  <Badge tone="success">
                                    <Check className="size-3" /> Ready
                                  </Badge>
                                )}
                                <button
                                  type="button"
                                  className="rounded-md px-2 py-1 text-meta font-semibold text-accent hover:bg-accent-soft"
                                  onClick={() => setOpen(open === a.id ? null : a.id)}
                                >
                                  Customise{' '}
                                  <ChevronDown
                                    className={cn(
                                      'inline size-3 transition',
                                      open === a.id && 'rotate-180',
                                    )}
                                  />
                                </button>
                              </>
                            ) : null}
                          </div>
                          {on && issues.length ? (
                            <ul className="flex flex-col gap-1 border-t border-border px-4 py-2">
                              {issues.map((i, k) => (
                                <li
                                  key={k}
                                  className={cn(
                                    'flex gap-2 text-meta',
                                    i.level === 'error'
                                      ? 'text-danger'
                                      : i.level === 'warning'
                                        ? 'text-warning'
                                        : 'text-text-subtle',
                                  )}
                                >
                                  {i.level === 'info' ? (
                                    <Info className="mt-0.5 size-3.5 shrink-0" />
                                  ) : (
                                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                                  )}
                                  {i.message}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {on && open === a.id ? (
                            <div className="flex flex-col gap-3 border-t border-border bg-surface-raised/50 p-4">
                              <Textarea
                                rows={3}
                                placeholder={`Caption for ${p.name} (empty = main caption)`}
                                value={v?.caption ?? ''}
                                onChange={(e) =>
                                  setVariant(a.id, { caption: e.target.value || undefined })
                                }
                              />
                              <Input
                                placeholder={`Hashtags for ${p.name}, separated by spaces (empty = main)`}
                                value={v?.hashtags?.join(' ') ?? ''}
                                onChange={(e) =>
                                  setVariant(a.id, {
                                    hashtags: e.target.value.trim()
                                      ? e.target.value
                                          .split(/[\s,]+/)
                                          .map((t) => t.replace(/^#/, ''))
                                          .filter(Boolean)
                                      : undefined,
                                  })
                                }
                              />
                              {p.fields.map((f) => {
                                if (f.formats && !f.formats.includes(format)) return null;
                                const val = v?.options?.[f.key];
                                const opts = f.dynamic
                                  ? (options[a.id]?.fields[f.key] ?? [])
                                  : (f.options ?? []);
                                if (f.key === 'title')
                                  return (
                                    <Input
                                      key={f.key}
                                      placeholder={`${f.label}${f.required ? ' (required)' : ''}`}
                                      value={v?.title ?? ''}
                                      maxLength={f.max}
                                      onChange={(e) =>
                                        setVariant(a.id, { title: e.target.value || undefined })
                                      }
                                    />
                                  );
                                if (f.type === 'boolean')
                                  return (
                                    <label
                                      key={f.key}
                                      className="flex items-center gap-2 text-label text-text"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={val === true}
                                        onChange={(e) => setOption(a.id, f.key, e.target.checked)}
                                      />
                                      {f.label}
                                    </label>
                                  );
                                if (f.type === 'select')
                                  return (
                                    <label
                                      key={f.key}
                                      className="flex flex-col gap-1 text-meta text-text-muted"
                                    >
                                      {f.label}
                                      {f.required ? ' (required)' : ''}
                                      <select
                                        className="h-10 rounded-md border border-border bg-surface px-3 text-label text-text"
                                        value={typeof val === 'string' ? val : ''}
                                        onChange={(e) => setOption(a.id, f.key, e.target.value)}
                                      >
                                        <option value="">
                                          {f.dynamic && !opts.length
                                            ? 'Loading choices…'
                                            : 'Choose…'}
                                        </option>
                                        {opts.map((o) => (
                                          <option key={o.value} value={o.value}>
                                            {o.label}
                                          </option>
                                        ))}
                                      </select>
                                      {f.help ? (
                                        <span className="text-text-subtle">{f.help}</span>
                                      ) : null}
                                    </label>
                                  );
                                if (f.type === 'tags')
                                  return (
                                    <Input
                                      key={f.key}
                                      placeholder={`${f.label}, separated by commas`}
                                      value={Array.isArray(val) ? val.join(', ') : ''}
                                      onChange={(e) =>
                                        setOption(
                                          a.id,
                                          f.key,
                                          e.target.value
                                            .split(',')
                                            .map((x) => x.trim())
                                            .filter(Boolean),
                                        )
                                      }
                                    />
                                  );
                                return (
                                  <Input
                                    key={f.key}
                                    placeholder={`${f.label}${f.required ? ' (required)' : ''}`}
                                    value={typeof val === 'string' ? val : ''}
                                    maxLength={f.max}
                                    onChange={(e) => setOption(a.id, f.key, e.target.value)}
                                  />
                                );
                              })}
                              {a.platform === 'tiktok' && options[a.id]?.info?.creatorNickname ? (
                                <p className="text-meta text-text-subtle">
                                  Posting to TikTok as{' '}
                                  <b>{String(options[a.id]!.info!.creatorNickname)}</b>. By posting,
                                  you agree to TikTok’s Music Usage Confirmation
                                  {variants[a.id]?.options?.brandContent
                                    ? ' and Branded Content Policy'
                                    : ''}
                                  .
                                </p>
                              ) : null}
                              {fitRatioFor(a.platform, format) &&
                              media.some((m) => m.mimeType.startsWith('image/')) ? (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  className="self-start"
                                  onClick={() => void fitFor(a)}
                                >
                                  <Crop /> Fit for {p.name} (
                                  {socialRatioLabel(fitRatioFor(a.platform, format)!)})
                                </Button>
                              ) : null}
                              {v?.mediaItems ? (
                                <div className="flex items-center gap-2 text-meta text-text-muted">
                                  <Sparkles className="size-3.5 text-accent" /> Uses its own cropped
                                  photos.
                                  <button
                                    type="button"
                                    className="text-accent hover:underline"
                                    onClick={() =>
                                      setVariant(a.id, { mediaItems: undefined, media: undefined })
                                    }
                                  >
                                    Use the originals
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                </div>
              ))}
              {onConnectMore ? (
                <button
                  type="button"
                  className="self-start text-meta font-semibold text-accent hover:underline"
                  onClick={onConnectMore}
                >
                  + Connect more accounts
                </button>
              ) : null}
            </div>
          )}
        </Section>
      </div>

      {/* Previews + actions */}
      <div className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
        <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
          {company?.channels.length ? (
            <label className="mb-3 block">
              <span className="mb-1 block text-label text-text">Also show it in a channel</span>
              <select
                className={cn(selectClass, 'w-full')}
                value={channel ?? ''}
                onChange={(e) => setChannel(e.target.value || null)}
              >
                <option value="">Don’t show it</option>
                {company.channels.map((c) => (
                  <option key={c.channelId} value={c.channelId}>
                    {c.name}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-meta text-text-subtle">
                Everyone who follows the channel sees it in SampConnect once it is published.
              </span>
            </label>
          ) : null}
          <div className="flex items-center gap-2">
            <Button
              variant={showSchedule ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setShowSchedule((s) => !s)}
            >
              <CalendarClock /> Schedule
            </Button>
            {showSchedule ? (
              <input
                type="datetime-local"
                value={scheduleAt}
                min={toLocalInput(new Date().toISOString())}
                onChange={(e) => setScheduleAt(e.target.value)}
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-label text-text"
              />
            ) : null}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              loading={busy === 'draft'}
              disabled={!!busy || !!uploading.length}
              onClick={() => void submit(true)}
            >
              <Save /> Save draft
            </Button>
            <Button
              loading={busy === 'publish'}
              disabled={
                !!busy ||
                !!uploading.length ||
                !chosen.length ||
                errorCount > 0 ||
                (showSchedule && !scheduleAt)
              }
              onClick={() => void submit(false)}
              className="bg-gradient-to-r from-[#F43F5E] via-[#D946EF] to-[#8B5CF6] text-white"
              data-testid="social-publish"
            >
              <Send />{' '}
              {company?.approval
                ? 'Send for approval'
                : showSchedule
                  ? 'Schedule'
                  : `Publish${chosen.length ? ` to ${chosen.length}` : ''}`}
            </Button>
          </div>
          <p className="mt-2 text-meta text-text-subtle">
            {errorCount
              ? `Fix ${errorCount} problem${errorCount === 1 ? '' : 's'} above first.`
              : chosen.length
                ? company?.approval
                  ? 'A manager reads it first. It goes out once it is approved.'
                  : 'Each account is published separately; one failing never stops the others.'
                : 'Choose where to publish.'}
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <div className="text-meta font-semibold uppercase tracking-wider text-text-subtle">
            Preview
          </div>
          {chosen.length ? (
            chosen.map((a) => <Preview key={a.id} account={a} input={targetInput(a.id)} />)
          ) : (
            <div className="rounded-2xl border border-dashed border-border p-6 text-center text-label text-text-muted">
              Pick accounts to see how the post looks on each.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Section({
  title,
  right,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-label font-bold text-text">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

/** How the post looks on one platform: its frame, the caption cut where the platform cuts it. */
function Preview({
  account,
  input,
}: {
  account: ConnectedSocialAccount;
  input: ReturnType<typeof mergeSocialVariant>;
}) {
  const p = SOCIAL_PLATFORM_BY_ID[account.platform];
  const [more, setMore] = React.useState(false);
  const text = socialFullText(input, account.platform);
  const fold = p.limits.foldAt ?? 300;
  const shown = more || text.length <= fold ? text : `${text.slice(0, fold).trimEnd()}… `;
  const m0 = (input.media as MediaItem[])[0];
  const vertical =
    ['short_video', 'story'].includes(input.format) &&
    ['instagram', 'tiktok', 'youtube', 'snapchat', 'facebook'].includes(account.platform);
  const ratio = vertical
    ? 9 / 16
    : (p.limits.ratios?.[input.format]?.[0] ?? (m0?.width && m0.height ? m0.width / m0.height : 1));
  const dark = ['tiktok', 'x', 'threads', 'snapchat'].includes(account.platform);
  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl border shadow-sm',
        dark ? 'border-zinc-800 bg-zinc-950 text-zinc-100' : 'border-border bg-white text-zinc-900',
      )}
      data-testid={`preview-${account.platform}`}
    >
      <div className="flex items-center gap-2 px-3 py-2">
        {account.avatarUrl ? (
          <img src={account.avatarUrl} alt="" className="size-8 rounded-full object-cover" />
        ) : (
          <PlatformMark platform={account.platform} size="sm" className="size-8 rounded-full" />
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-semibold">{account.name}</div>
          <div className={cn('truncate text-[11px]', dark ? 'text-zinc-400' : 'text-zinc-500')}>
            {account.handle ?? p.name} · {p.formats[input.format] ?? 'Post'}
          </div>
        </div>
        <PlatformMark platform={account.platform} size="sm" />
      </div>
      {input.title &&
      ['youtube', 'reddit', 'pinterest', 'linkedin', 'tumblr', 'twitch'].includes(
        account.platform,
      ) ? (
        <div className="px-3 pb-1 text-[14px] font-bold">{input.title}</div>
      ) : null}
      {m0?.preview ? (
        <div
          className="relative mx-auto w-full overflow-hidden bg-black"
          style={{ aspectRatio: String(Math.max(0.5, Math.min(2, ratio))), maxHeight: 360 }}
        >
          {m0.mimeType.startsWith('video/') ? (
            <video src={m0.preview} className="size-full object-cover" muted />
          ) : (
            <img src={m0.preview} alt="" className="size-full object-cover" />
          )}
          {input.media.length > 1 ? (
            <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 text-[11px] font-semibold text-white">
              1/{input.media.length}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="whitespace-pre-wrap break-words px-3 py-2 text-[13px] leading-snug">
        {shown || <span className="opacity-50">Your caption appears here</span>}
        {!more && text.length > fold ? (
          <button
            type="button"
            className={cn('font-semibold', dark ? 'text-zinc-400' : 'text-zinc-500')}
            onClick={() => setMore(true)}
          >
            more
          </button>
        ) : null}
      </div>
      {input.link &&
      ['facebook', 'linkedin', 'bluesky', 'threads', 'telegram', 'discord', 'mastodon'].includes(
        account.platform,
      ) ? (
        <div
          className={cn(
            'mx-3 mb-3 rounded-lg border px-3 py-2 text-[12px]',
            dark ? 'border-zinc-800' : 'border-zinc-200',
          )}
        >
          <div className="truncate font-semibold">
            {(() => {
              try {
                return new URL(input.link).hostname;
              } catch {
                return input.link;
              }
            })()}
          </div>
          <div className="truncate opacity-60">{input.link}</div>
        </div>
      ) : null}
    </div>
  );
}
