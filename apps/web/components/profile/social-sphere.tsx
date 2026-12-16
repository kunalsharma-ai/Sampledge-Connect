'use client';

import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Heart,
  ImagePlus,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_KINDS,
  HIGHLIGHT_KIND_INFO,
  SOCIAL_ACTIVITY_INFO,
  SOCIAL_ACTIVITY_KINDS,
  SOCIAL_AUDIENCES,
  SOCIAL_AUDIENCE_LABELS,
  SOCIAL_SECTIONS,
  SOCIAL_SECTION_INFO,
  type Highlight,
  type HighlightInput,
  type HighlightKind,
  type ProfilePeopleKind,
  type RichProfile,
  type SocialActivityKind,
  type SocialAudience,
  type SocialPerson,
  type SocialSection,
  type SocialSphere,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Input,
  Skeleton,
  cn,
  useToast,
} from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useSocialActivity, useSocialSphereApi, type useSocialSphere } from '@/lib/social-sphere';
import type { PublicStreaks } from '@sampledge/contracts';
import { ProfileStreaks } from '../streaks/profile-streaks';
import { useProfileViewer } from './profile-viewer';

export type SocialTab = 'overview' | 'highlights' | 'activity' | 'friends' | 'streaks';
export const SOCIAL_TABS = ['highlights', 'activity', 'friends', 'streaks'] as const;

const media = (u: string | null) => (u ? toApiUrl(u) : null);
const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** A bubbly card in the side's own colours (SocialSphere never borrows CareerSpace's cards). */
function Bubble({
  title,
  emoji,
  children,
  action,
  testId,
  locked,
}: {
  title: string;
  emoji: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  testId?: string;
  /** Owner hint: who sees this section. */
  locked?: SocialAudience | null;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ type: 'spring', stiffness: 180, damping: 20 }}
      className="sc-look-card relative overflow-hidden rounded-[26px] border border-border bg-surface/90 p-5 shadow-sm backdrop-blur"
      data-testid={testId}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-12 size-36 rounded-full opacity-20 blur-2xl"
        style={{ background: 'var(--sc-look-b, var(--sc-color-accent))' }}
      />
      <h3 className="relative flex items-center gap-2 text-h3 text-text">
        <span className="text-[22px] leading-none" aria-hidden>
          {emoji}
        </span>
        {title}
        {locked && locked !== 'everyone' ? (
          <span
            className="flex items-center gap-1 rounded-full bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-text-muted"
            title="Who sees this"
          >
            <Lock className="size-3" aria-hidden /> {SOCIAL_AUDIENCE_LABELS[locked]}
          </span>
        ) : null}
        {action ? <span className="ml-auto">{action}</span> : null}
      </h3>
      <div className="relative mt-4">{children}</div>
    </motion.section>
  );
}

function Hidden({ first, what }: { first: string; what: string }) {
  return (
    <p className="flex items-center gap-2 text-label font-normal text-text-subtle">
      <Lock className="size-4" aria-hidden /> {first} keeps {what} private.
    </p>
  );
}

/**
 * SocialSphere (docs/identity.md → SocialSphere): friends, highlights, activity, interests,
 * communities, streaks and social achievements. No job, education or skills ever show here.
 */
export function SocialSphereView({
  p,
  tab,
  onTab,
  onOpenList,
  preview,
  sphere,
  streaks,
}: {
  p: RichProfile;
  tab: SocialTab;
  onTab: (t: SocialTab) => void;
  onOpenList?: (kind: ProfilePeopleKind) => void;
  /** Owner's "preview as visitor". */
  preview?: boolean;
  /** From useSocialSphere (the header uses the same data for its counts). */
  sphere: ReturnType<typeof useSocialSphere>;
  /** Public streaks the profile header already loaded (frame + flair); saves a second fetch. */
  streaks?: PublicStreaks | null;
}) {
  const { data, error, reload, setData } = sphere;
  const first = p.displayName.split(' ')[0] ?? p.displayName;
  if (!data)
    return error ? (
      <p className="rounded-2xl border border-border p-4 text-label text-text-muted">{error}</p>
    ) : (
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-40 rounded-[26px]" />
        <Skeleton className="h-40 rounded-[26px]" />
      </div>
    );
  if (!data.linked)
    return (
      <Bubble title="SocialSphere" emoji="🌈" testId="social-not-linked">
        <p className="text-label font-normal text-text-muted">
          {data.isSelf
            ? 'Set up your SampConnect Network profile (Social side) to share highlights, friends and activity here.'
            : `${first} hasn’t set up their social side yet.`}
        </p>
      </Bubble>
    );
  const own = data.isSelf;
  const aud = (s: SocialSection) => (own ? (data.privacy?.[s] ?? null) : null);
  return (
    <div data-testid={`social-tab-${tab}`}>
      {tab === 'overview' ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-4">
            <HighlightsStrip
              s={data}
              first={first}
              own={own}
              audience={aud('highlights')}
              onAll={() => onTab('highlights')}
              onChanged={reload}
            />
            <InterestsCard s={data} first={first} own={own} onSaved={setData} />
            <CommunitiesCard s={data} first={first} audience={aud('communities')} />
            {own ? <InsightsCard s={data} /> : null}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <FriendsCard
              s={data}
              first={first}
              audience={aud('connections')}
              onAll={() => onTab('friends')}
            />
            <ProfileStreaks userId={p.userId} isSelf={own} data={streaks} />
            <AchievementsCard s={data} />
            {own ? <PrivacyCard s={data} onSaved={setData} /> : null}
          </div>
        </div>
      ) : tab === 'highlights' ? (
        <HighlightsGrid s={data} first={first} own={own} onChanged={reload} />
      ) : tab === 'activity' ? (
        <ActivityFeed
          userId={p.userId}
          first={first}
          own={own}
          preview={!!preview}
          audience={aud('activity')}
        />
      ) : tab === 'friends' ? (
        <FriendsTab s={data} first={first} onOpenList={onOpenList} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <ProfileStreaks userId={p.userId} isSelf={own} data={streaks} />
          <AchievementsCard s={data} all />
        </div>
      )}
    </div>
  );
}

// ─── Highlights ───────────────────────────────────────────────────────────────

function Ring({ h, onOpen, size = 76 }: { h: Highlight; onOpen: () => void; size?: number }) {
  const cover = h.items[h.coverIndex] ?? h.items[0];
  const url = media(cover?.url ?? null);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-[88px] shrink-0 flex-col items-center gap-1.5"
      data-testid="highlight-ring"
      aria-label={`Open highlight ${h.title}`}
    >
      <motion.span
        whileHover={{ scale: 1.06, rotate: -3 }}
        className="grid place-items-center rounded-full p-[3px]"
        style={{
          width: size,
          height: size,
          background: `conic-gradient(from 200deg, ${h.color}, var(--sc-look-b, ${h.color}), ${h.color})`,
        }}
      >
        <span className="grid size-full place-items-center overflow-hidden rounded-full border-[3px] border-surface bg-surface-raised text-2xl">
          {url && cover?.kind === 'image' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="" className="size-full object-cover" />
          ) : (
            <span aria-hidden>{h.emoji}</span>
          )}
        </span>
      </motion.span>
      <span className="w-full truncate text-center text-meta font-medium text-text">
        {h.emoji} {h.title}
      </span>
    </button>
  );
}

function HighlightsStrip({
  s,
  first,
  own,
  audience,
  onAll,
  onChanged,
}: {
  s: SocialSphere;
  first: string;
  own: boolean;
  audience: SocialAudience | null;
  onAll: () => void;
  onChanged: () => void;
}) {
  const [open, setOpen] = React.useState<Highlight | null>(null);
  const [editing, setEditing] = React.useState<Highlight | 'new' | null>(null);
  if (s.hidden.includes('highlights'))
    return (
      <Bubble title="Highlights" emoji="✨" testId="social-highlights">
        <Hidden first={first} what="their highlights" />
      </Bubble>
    );
  if (!s.highlights.length && !own) return null;
  return (
    <Bubble
      title="Highlights"
      emoji="✨"
      testId="social-highlights"
      locked={audience}
      action={
        s.highlights.length ? (
          <Button variant="ghost" size="sm" onClick={onAll}>
            See all
          </Button>
        ) : null
      }
    >
      <div className="flex gap-3 overflow-x-auto pb-1 scroll-fade-x">
        {own ? (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="flex w-[88px] shrink-0 flex-col items-center gap-1.5"
            data-testid="highlight-new"
          >
            <span className="grid size-[76px] place-items-center rounded-full border-2 border-dashed border-border text-text-muted transition hover:border-accent hover:text-accent">
              <Plus className="size-6" aria-hidden />
            </span>
            <span className="text-meta font-medium text-text-muted">New</span>
          </button>
        ) : null}
        {s.highlights.map((h) => (
          <Ring key={h.id} h={h} onOpen={() => setOpen(h)} />
        ))}
      </div>
      {own && !s.highlights.length ? (
        <p className="mt-2 text-meta text-text-muted">
          Keep your favourite moments here: trips, occasions, friends and family.
        </p>
      ) : null}
      <HighlightViewer h={open} onClose={() => setOpen(null)} />
      <HighlightEditor
        value={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          onChanged();
        }}
      />
    </Bubble>
  );
}

function HighlightsGrid({
  s,
  first,
  own,
  onChanged,
}: {
  s: SocialSphere;
  first: string;
  own: boolean;
  onChanged: () => void;
}) {
  const api = useSocialSphereApi();
  const { toast } = useToast();
  const [open, setOpen] = React.useState<Highlight | null>(null);
  const [editing, setEditing] = React.useState<Highlight | 'new' | null>(null);
  if (s.hidden.includes('highlights')) return <Hidden first={first} what="their highlights" />;
  const move = async (i: number, by: number) => {
    const ids = s.highlights.map((h) => h.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    await api.order(ids).catch(() => toast({ title: 'Couldn’t reorder', tone: 'danger' }));
    onChanged();
  };
  const remove = async (h: Highlight) => {
    if (!window.confirm(`Delete the highlight “${h.title}”? Its pictures are removed too.`)) return;
    await api.remove(h.id).catch(() => toast({ title: 'Couldn’t delete', tone: 'danger' }));
    onChanged();
  };
  return (
    <div className="space-y-3">
      {own ? (
        <Button onClick={() => setEditing('new')} data-testid="highlight-new">
          <Plus /> New highlight
        </Button>
      ) : null}
      {!s.highlights.length ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-label text-text-muted">
          {own ? 'No highlights yet.' : `${first} has no highlights yet.`}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {s.highlights.map((h, i) => (
            <li
              key={h.id}
              className="sc-look-card flex items-center gap-3 rounded-[22px] border border-border bg-surface p-3"
              data-testid="highlight-card"
            >
              <Ring h={h} onOpen={() => setOpen(h)} size={60} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-label font-semibold text-text">{h.title}</p>
                <p className="text-meta text-text-muted">
                  {HIGHLIGHT_KIND_INFO[h.kind].label} · {h.items.length} item
                  {h.items.length === 1 ? '' : 's'}
                  {own ? ` · ${SOCIAL_AUDIENCE_LABELS[h.audience]}` : ''}
                </p>
              </div>
              {own ? (
                <div className="flex flex-col gap-0.5">
                  <div className="flex">
                    <IconBtn label="Move left" onClick={() => move(i, -1)} disabled={i === 0}>
                      <ArrowLeft />
                    </IconBtn>
                    <IconBtn
                      label="Move right"
                      onClick={() => move(i, 1)}
                      disabled={i === s.highlights.length - 1}
                    >
                      <ArrowRight />
                    </IconBtn>
                  </div>
                  <div className="flex">
                    <IconBtn label={`Edit ${h.title}`} onClick={() => setEditing(h)}>
                      <Pencil />
                    </IconBtn>
                    <IconBtn label={`Delete ${h.title}`} onClick={() => remove(h)} danger>
                      <Trash2 />
                    </IconBtn>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <HighlightViewer h={open} onClose={() => setOpen(null)} />
      <HighlightEditor
        value={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          onChanged();
        }}
      />
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'rounded-md p-1 text-text-muted hover:bg-surface-sunken hover:text-text disabled:opacity-30 [&>svg]:size-3.5',
        danger && 'hover:bg-danger/10 hover:text-danger',
      )}
    >
      {children}
    </button>
  );
}

function HighlightViewer({ h, onClose }: { h: Highlight | null; onClose: () => void }) {
  const [i, setI] = React.useState(0);
  React.useEffect(() => setI(0), [h]);
  const item = h?.items[i];
  const url = media(item?.url ?? null);
  return (
    <Dialog open={!!h} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={h ? `${h.emoji} ${h.title}` : 'Highlight'}
        className="w-[min(560px,calc(100vw-2rem))]"
      >
        {h && item ? (
          <div className="space-y-3" data-testid="highlight-viewer">
            <div className="flex gap-1">
              {h.items.map((_, k) => (
                <span
                  key={k}
                  className="h-1 flex-1 rounded-full"
                  style={{ background: k <= i ? h.color : 'var(--sc-color-border)' }}
                />
              ))}
            </div>
            <div className="relative grid aspect-[4/5] place-items-center overflow-hidden rounded-2xl bg-black">
              {url ? (
                item.kind === 'video' ? (
                  <video src={url} controls autoPlay className="max-h-full max-w-full" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={url}
                    alt={item.caption ?? h.title}
                    className="max-h-full max-w-full object-contain"
                  />
                )
              ) : (
                <p className="text-label text-white/70">This picture is no longer available.</p>
              )}
              {i > 0 ? (
                <button
                  type="button"
                  aria-label="Previous"
                  onClick={() => setI(i - 1)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white"
                >
                  <ChevronLeft className="size-5" />
                </button>
              ) : null}
              {i < h.items.length - 1 ? (
                <button
                  type="button"
                  aria-label="Next"
                  onClick={() => setI(i + 1)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white"
                >
                  <ChevronRight className="size-5" />
                </button>
              ) : null}
            </div>
            {item.caption ? <p className="text-label text-text">{item.caption}</p> : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

type DraftItem = {
  attachmentId: string | null;
  kind: 'image' | 'video';
  caption: string;
  url: string | null;
  file?: File;
};

function HighlightEditor({
  value,
  onClose,
  onSaved,
}: {
  value: Highlight | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useSocialSphereApi();
  const { toast } = useToast();
  const [title, setTitle] = React.useState('');
  const [kind, setKind] = React.useState<HighlightKind>('travel');
  const [emoji, setEmoji] = React.useState('✈️');
  const [color, setColor] = React.useState<(typeof HIGHLIGHT_COLORS)[number]>(HIGHLIGHT_COLORS[0]);
  const [audience, setAudience] = React.useState<SocialAudience>('everyone');
  const [items, setItems] = React.useState<DraftItem[]>([]);
  const [cover, setCover] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (!value) return;
    if (value === 'new') {
      setTitle('');
      setKind('travel');
      setEmoji('✈️');
      setColor(HIGHLIGHT_COLORS[0]);
      setAudience('everyone');
      setItems([]);
      setCover(0);
    } else {
      setTitle(value.title);
      setKind(value.kind);
      setEmoji(value.emoji);
      setColor(value.color);
      setAudience(value.audience);
      setItems(
        value.items.map((x) => ({
          attachmentId: x.attachmentId,
          kind: x.kind,
          caption: x.caption ?? '',
          url: media(x.url),
        })),
      );
      setCover(value.coverIndex);
    }
  }, [value]);
  const addFiles = (files: FileList | null) => {
    const next = [...(files ?? [])]
      .filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'))
      .slice(0, 30 - items.length)
      .map<DraftItem>((f) => ({
        attachmentId: null,
        kind: f.type.startsWith('video/') ? 'video' : 'image',
        caption: '',
        url: URL.createObjectURL(f),
        file: f,
      }));
    setItems((x) => [...x, ...next]);
  };
  const save = async () => {
    if (!title.trim() || !items.length) return;
    setBusy(true);
    try {
      const uploaded = await Promise.all(
        items.map(async (x) => ({
          attachmentId: x.attachmentId ?? (await api.upload(x.file!)),
          kind: x.kind,
          caption: x.caption.trim() || null,
        })),
      );
      const body: HighlightInput = {
        title: title.trim(),
        kind,
        emoji,
        color,
        audience,
        coverIndex: Math.min(cover, uploaded.length - 1),
        items: uploaded,
      };
      if (value === 'new') await api.create(body);
      else if (value) await api.edit(value.id, body);
      toast({ title: 'Highlight saved', tone: 'success' });
      onSaved();
    } catch (e) {
      toast({
        title: 'Couldn’t save the highlight',
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent
        title={value === 'new' ? 'New highlight' : 'Edit highlight'}
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <div className="space-y-4" data-testid="highlight-editor">
          <div className="flex gap-2">
            <Input
              aria-label="Emoji"
              value={emoji}
              maxLength={8}
              onChange={(e) => setEmoji(e.target.value)}
              className="w-16 text-center text-xl"
            />
            <Input
              aria-label="Title"
              placeholder="Title, e.g. Goa trip"
              value={title}
              maxLength={40}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="highlight-title"
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind">
            {HIGHLIGHT_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  if (value === 'new') setEmoji(HIGHLIGHT_KIND_INFO[k].emoji);
                }}
                className={cn(
                  'rounded-full border px-3 py-1 text-meta transition',
                  kind === k
                    ? 'border-accent bg-accent/10 font-semibold text-text'
                    : 'border-border text-text-muted hover:text-text',
                )}
                aria-pressed={kind === k}
              >
                {HIGHLIGHT_KIND_INFO[k].emoji} {HIGHLIGHT_KIND_INFO[k].label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-meta text-text-muted">Ring colour</span>
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colour ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={cn(
                  'size-7 rounded-full ring-offset-2 ring-offset-surface transition',
                  color === c && 'ring-2 ring-text',
                )}
                style={{ background: c }}
              />
            ))}
          </div>
          <label className="flex items-center gap-2 text-meta text-text-muted">
            Who sees it
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as SocialAudience)}
              className="h-8 rounded-lg border border-border bg-surface px-2 text-meta text-text"
            >
              {SOCIAL_AUDIENCES.map((a) => (
                <option key={a} value={a}>
                  {SOCIAL_AUDIENCE_LABELS[a]}
                </option>
              ))}
            </select>
          </label>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-label font-semibold text-text">
                Photos & videos ({items.length}/30)
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => fileRef.current?.click()}
                disabled={items.length >= 30}
              >
                <ImagePlus /> Add
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,video/*"
                multiple
                hidden
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
                data-testid="highlight-files"
              />
            </div>
            {items.length ? (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {items.map((x, k) => (
                  <li key={k} className="space-y-1">
                    <div
                      className={cn(
                        'relative aspect-square overflow-hidden rounded-xl border-2',
                        cover === k ? 'border-accent' : 'border-transparent',
                      )}
                    >
                      {x.url ? (
                        x.kind === 'video' ? (
                          <video src={x.url} muted className="size-full object-cover" />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={x.url} alt="" className="size-full object-cover" />
                        )
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setCover(k)}
                        className="absolute bottom-1 left-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-white"
                      >
                        {cover === k ? 'Cover' : 'Make cover'}
                      </button>
                      <button
                        type="button"
                        aria-label="Remove"
                        onClick={() => {
                          setItems((a) => a.filter((_, n) => n !== k));
                          setCover((c) => (c >= k && c > 0 ? c - 1 : c));
                        }}
                        className="absolute right-1 top-1 rounded-full bg-black/55 p-1 text-white"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                    <Input
                      aria-label="Caption"
                      placeholder="Caption"
                      value={x.caption}
                      maxLength={200}
                      className="h-7 text-meta"
                      onChange={(e) =>
                        setItems((a) =>
                          a.map((y, n) => (n === k ? { ...y, caption: e.target.value } : y)),
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-meta text-text-muted">
                Add at least one photo or video.
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={save}
              disabled={busy || !title.trim() || !items.length}
              data-testid="highlight-save"
            >
              {busy ? 'Saving…' : 'Save highlight'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Friends, interests, communities ─────────────────────────────────────────

function People({ people }: { people: SocialPerson[] }) {
  const viewer = useProfileViewer();
  return (
    <ul className="flex flex-wrap gap-3">
      {people.map((f) => (
        <li key={f.userId}>
          <button
            type="button"
            disabled={!f.openId}
            onClick={() => f.openId && viewer.openProfile(f.openId)}
            className="flex w-16 flex-col items-center gap-1 text-center"
          >
            <Avatar
              name={f.displayName}
              src={media(f.avatarUrl)}
              size="lg"
              userId={f.openId ?? undefined}
            />
            <span className="w-full truncate text-[11px] font-medium text-text">
              {f.displayName.split(' ')[0]}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function FriendsCard({
  s,
  first,
  audience,
  onAll,
}: {
  s: SocialSphere;
  first: string;
  audience: SocialAudience | null;
  onAll: () => void;
}) {
  return (
    <Bubble
      title="Friends"
      emoji="🫶"
      testId="social-friends"
      locked={audience}
      action={
        s.friends.count ? (
          <Button variant="ghost" size="sm" onClick={onAll}>
            See all
          </Button>
        ) : null
      }
    >
      {s.hidden.includes('connections') ? (
        <Hidden first={first} what="their friends" />
      ) : s.friends.count ? (
        <>
          <p className="mb-3 text-meta text-text-muted">
            {s.friends.count} friend{s.friends.count === 1 ? '' : 's'}
            {s.mutual.count ? ` · ${s.mutual.count} mutual` : ''}
          </p>
          <People people={s.friends.people.slice(0, 8)} />
        </>
      ) : (
        <p className="text-label font-normal text-text-subtle">
          {s.isSelf
            ? 'Friends are people you’re connected with or follow each other.'
            : 'No friends to show yet.'}
        </p>
      )}
    </Bubble>
  );
}

function FriendsTab({
  s,
  first,
  onOpenList,
}: {
  s: SocialSphere;
  first: string;
  onOpenList?: (kind: ProfilePeopleKind) => void;
}) {
  if (s.hidden.includes('connections')) return <Hidden first={first} what="their friends" />;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Bubble title={`Friends · ${s.friends.count}`} emoji="🫶" testId="social-friends-all">
        {s.friends.people.length ? (
          <People people={s.friends.people} />
        ) : (
          <p className="text-label text-text-subtle">No friends yet.</p>
        )}
      </Bubble>
      <div className="flex flex-col gap-4">
        {!s.isSelf ? (
          <Bubble title={`Mutual friends · ${s.mutual.count}`} emoji="🤝" testId="social-mutual">
            {s.mutual.people.length ? (
              <People people={s.mutual.people} />
            ) : (
              <p className="text-label text-text-subtle">No friends in common yet.</p>
            )}
          </Bubble>
        ) : null}
        <Bubble title="Followers & following" emoji="👥">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['followers', s.followers, 'Followers'],
                ['following', s.following, 'Following'],
              ] as const
            ).map(([k, n, label]) => (
              <button
                key={k}
                type="button"
                disabled={!onOpenList}
                onClick={() => onOpenList?.(k)}
                className="rounded-2xl border border-border bg-surface-raised p-3 text-center transition enabled:hover:border-accent"
              >
                <span className="block font-display text-h2 font-bold text-text">{n}</span>
                <span className="text-meta text-text-muted">{label}</span>
              </button>
            ))}
          </div>
        </Bubble>
      </div>
    </div>
  );
}

function TagEditor({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [text, setText] = React.useState('');
  const add = () => {
    const t = text.trim();
    if (t && !value.some((v) => v.toLowerCase() === t.toLowerCase()) && value.length < 20)
      onChange([...value, t]);
    setText('');
  };
  return (
    <div>
      <p className="mb-1 text-meta font-semibold text-text-muted">{label}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((v) => (
          <span
            key={v}
            className="flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 text-meta text-text"
          >
            {v}
            <button
              type="button"
              aria-label={`Remove ${v}`}
              onClick={() => onChange(value.filter((x) => x !== v))}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <Input
          aria-label={`Add to ${label}`}
          placeholder="Add…"
          value={text}
          maxLength={40}
          className="h-7 w-32 text-meta"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
        />
      </div>
    </div>
  );
}

function InterestsCard({
  s,
  first,
  own,
  onSaved,
}: {
  s: SocialSphere;
  first: string;
  own: boolean;
  onSaved: (s: SocialSphere) => void;
}) {
  const api = useSocialSphereApi();
  const { toast } = useToast();
  const [edit, setEdit] = React.useState(false);
  const [draft, setDraft] = React.useState({
    interests: s.interests,
    hobbies: s.hobbies,
    topics: s.topics,
  });
  React.useEffect(
    () => setDraft({ interests: s.interests, hobbies: s.hobbies, topics: s.topics }),
    [s.interests, s.hobbies, s.topics],
  );
  const empty = !s.interests.length && !s.hobbies.length && !s.topics.length;
  if (s.hidden.includes('interests'))
    return (
      <Bubble title="Interests & hobbies" emoji="🎨" testId="social-interests">
        <Hidden first={first} what="their interests" />
      </Bubble>
    );
  if (empty && !own) return null;
  const groups: [string, string[]][] = [
    ['Interests', s.interests],
    ['Hobbies', s.hobbies],
    ['Topics I love', s.topics],
  ];
  return (
    <Bubble
      title="Interests & hobbies"
      emoji="🎨"
      testId="social-interests"
      locked={own ? (s.privacy?.interests ?? null) : null}
      action={
        own && !edit ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEdit(true)}
            data-testid="social-interests-edit"
          >
            <Pencil /> Edit
          </Button>
        ) : null
      }
    >
      {edit ? (
        <div className="space-y-3">
          <TagEditor
            label="Interests"
            value={draft.interests}
            onChange={(interests) => setDraft((d) => ({ ...d, interests }))}
          />
          <TagEditor
            label="Hobbies"
            value={draft.hobbies}
            onChange={(hobbies) => setDraft((d) => ({ ...d, hobbies }))}
          />
          <TagEditor
            label="Topics I love"
            value={draft.topics}
            onChange={(topics) => setDraft((d) => ({ ...d, topics }))}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setEdit(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                try {
                  onSaved(await api.update(draft));
                  setEdit(false);
                } catch (e) {
                  toast({
                    title: 'Couldn’t save',
                    description: (e as Error).message,
                    tone: 'danger',
                  });
                }
              }}
            >
              Save
            </Button>
          </div>
        </div>
      ) : empty ? (
        <p className="text-label font-normal text-text-subtle">
          Add what you love doing so friends can find things in common.
        </p>
      ) : (
        <div className="space-y-3">
          {groups
            .filter(([, list]) => list.length)
            .map(([label, list]) => (
              <div key={label}>
                <p className="mb-1.5 text-meta font-semibold text-text-muted">{label}</p>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((t, i) => (
                    <motion.span
                      key={t}
                      initial={{ opacity: 0, scale: 0.6 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: i * 0.03, type: 'spring', stiffness: 300, damping: 18 }}
                      className="rounded-full px-3 py-1 text-meta font-medium text-text"
                      style={{
                        background:
                          'color-mix(in oklab, var(--sc-look-b, var(--sc-color-accent)) 16%, transparent)',
                      }}
                    >
                      {t}
                    </motion.span>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </Bubble>
  );
}

function CommunitiesCard({
  s,
  first,
  audience,
}: {
  s: SocialSphere;
  first: string;
  audience: SocialAudience | null;
}) {
  if (s.hidden.includes('communities'))
    return (
      <Bubble title="Communities" emoji="🏘️" testId="social-communities">
        <Hidden first={first} what="their communities" />
      </Bubble>
    );
  if (!s.communities.length) return null;
  return (
    <Bubble title="Communities" emoji="🏘️" testId="social-communities" locked={audience}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {s.communities.map((c) => (
          <li key={c.id} className="flex items-center gap-3 rounded-2xl bg-surface-raised p-2.5">
            <span
              className="grid size-10 place-items-center rounded-xl font-bold text-white"
              style={{ background: c.avatarColor }}
              aria-hidden
            >
              {c.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-label text-text">{c.name}</span>
              <span className="text-meta text-text-muted">
                {c.members} member{c.members === 1 ? '' : 's'}
                {c.role !== 'member' ? ` · ${c.role}` : ''}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Bubble>
  );
}

// ─── Achievements, insights, privacy ─────────────────────────────────────────

function AchievementsCard({ s, all }: { s: SocialSphere; all?: boolean }) {
  const list = all ? s.achievements : s.achievements.slice(0, 6);
  if (!list.length && !s.isSelf) return null;
  return (
    <Bubble title="Social achievements" emoji="🏆" testId="social-achievements">
      {list.length ? (
        <ul className="grid grid-cols-2 gap-2">
          {list.map((a, i) => (
            <motion.li
              key={a.id}
              initial={{ opacity: 0, rotateY: -60 }}
              animate={{ opacity: 1, rotateY: 0 }}
              transition={{ delay: i * 0.05 }}
              className="rounded-2xl bg-surface-raised p-3"
              title={a.description}
            >
              <span className="text-2xl" aria-hidden>
                {a.emoji}
              </span>
              <p className="mt-1 text-label font-semibold text-text">{a.title}</p>
              <p className="text-[11px] text-text-muted">{a.description}</p>
            </motion.li>
          ))}
        </ul>
      ) : (
        <p className="text-label font-normal text-text-subtle">
          Post, share stories, join communities and play games to earn social badges.
        </p>
      )}
    </Bubble>
  );
}

function InsightsCard({ s }: { s: SocialSphere }) {
  const st = s.stats;
  if (!st) return null;
  const rows: [string, number][] = [
    ['Posts', st.posts],
    ['Photos', st.photos],
    ['Videos', st.videos],
    ['Stories', st.stories],
    ['Comments', st.comments],
    ['Reactions given', st.reactions],
    ['Reactions received', st.reactionsReceived],
    ['Comments received', st.commentsReceived],
    ['Communities', st.communities],
    ['Games played', st.gamesPlayed],
    ['Games won', st.gamesWon],
  ];
  return (
    <Bubble
      title="Social insights"
      emoji="📈"
      testId="social-insights"
      locked={s.privacy?.stats ?? null}
    >
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {rows.map(([k, v]) => (
          <li key={k} className="rounded-2xl bg-surface-raised p-2.5 text-center">
            <span className="block font-display text-h3 font-bold text-text">{v}</span>
            <span className="text-[11px] text-text-muted">{k}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex items-center gap-1 text-[11px] text-text-subtle">
        <BarChart3 className="size-3" aria-hidden /> Counted from what you actually did on
        SampConnect.
      </p>
    </Bubble>
  );
}

function PrivacyCard({ s, onSaved }: { s: SocialSphere; onSaved: (s: SocialSphere) => void }) {
  const api = useSocialSphereApi();
  const { toast } = useToast();
  if (!s.privacy) return null;
  const set = async (k: SocialSection, a: SocialAudience) => {
    try {
      onSaved(await api.update({ privacy: { [k]: a } }));
    } catch (e) {
      toast({ title: 'Couldn’t save', description: (e as Error).message, tone: 'danger' });
    }
  };
  return (
    <Bubble title="Who sees what" emoji="🔒" testId="social-privacy">
      <ul className="space-y-2">
        {SOCIAL_SECTIONS.map((k) => (
          <li key={k} className="flex items-center justify-between gap-2">
            <span className="min-w-0">
              <span className="block text-label text-text">{SOCIAL_SECTION_INFO[k].label}</span>
              <span className="block truncate text-[11px] text-text-muted">
                {SOCIAL_SECTION_INFO[k].hint}
              </span>
            </span>
            <select
              aria-label={`Who sees ${SOCIAL_SECTION_INFO[k].label}`}
              value={s.privacy![k]}
              onChange={(e) => void set(k, e.target.value as SocialAudience)}
              className="h-8 shrink-0 rounded-lg border border-border bg-surface px-2 text-meta text-text"
              data-testid={`social-privacy-${k}`}
            >
              {SOCIAL_AUDIENCES.map((a) => (
                <option key={a} value={a}>
                  {SOCIAL_AUDIENCE_LABELS[a]}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-center gap-1 text-[11px] text-text-subtle">
        <Eye className="size-3" aria-hidden /> Use “Preview as visitor” above to check.
      </p>
    </Bubble>
  );
}

// ─── Activity ─────────────────────────────────────────────────────────────────

function ActivityFeed({
  userId,
  first,
  own,
  preview,
  audience,
}: {
  userId: string;
  first: string;
  own: boolean;
  preview: boolean;
  audience: SocialAudience | null;
}) {
  const [kind, setKind] = React.useState<SocialActivityKind | null>(null);
  const [since, setSince] = React.useState<string | null>(null);
  const { items, next, state, more } = useSocialActivity(userId, { kind, since }, preview);
  const kinds = SOCIAL_ACTIVITY_KINDS.filter((k) => own || k !== 'story');
  return (
    <div className="space-y-3" data-testid="social-activity">
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip on={!kind} onClick={() => setKind(null)}>
          All
        </Chip>
        {kinds.map((k) => (
          <Chip key={k} on={kind === k} onClick={() => setKind(k)}>
            {SOCIAL_ACTIVITY_INFO[k].emoji} {SOCIAL_ACTIVITY_INFO[k].label}
          </Chip>
        ))}
        <label className="ml-auto flex items-center gap-1.5 text-meta text-text-muted">
          Since
          <input
            type="date"
            value={since ?? ''}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setSince(e.target.value || null)}
            className="h-8 rounded-lg border border-border bg-surface px-2 text-meta text-text"
          />
        </label>
      </div>
      {own && audience ? (
        <p className="flex items-center gap-1 text-meta text-text-muted">
          <Lock className="size-3" aria-hidden /> Your activity is visible to:{' '}
          {SOCIAL_AUDIENCE_LABELS[audience]}
        </p>
      ) : null}
      {state === 'loading' ? (
        <Skeleton className="h-40 rounded-[22px]" />
      ) : state === 'private' ? (
        <Hidden first={first} what="their activity" />
      ) : state === 'error' ? (
        <p className="text-label text-danger">Couldn’t load activity.</p>
      ) : items.length ? (
        <ol className="relative space-y-2 border-l-2 border-border pl-5">
          <AnimatePresence initial={false}>
            {items.map((a) => (
              <motion.li
                key={a.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                className="relative rounded-2xl border border-border bg-surface p-3"
              >
                <span
                  className="absolute -left-[31px] top-3 grid size-6 place-items-center rounded-full bg-surface text-sm shadow"
                  aria-hidden
                >
                  {SOCIAL_ACTIVITY_INFO[a.kind].emoji}
                </span>
                <p className="text-label text-text">{a.text}</p>
                {a.detail ? (
                  <p className="line-clamp-2 text-meta text-text-muted">{a.detail}</p>
                ) : null}
                <p className="mt-1 text-[11px] text-text-subtle">{when(a.at)}</p>
              </motion.li>
            ))}
          </AnimatePresence>
          {next ? (
            <li>
              <Button variant="secondary" size="sm" onClick={() => void more()}>
                Show older
              </Button>
            </li>
          ) : null}
        </ol>
      ) : (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-label text-text-muted">
          Nothing here yet.
        </p>
      )}
    </div>
  );
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'rounded-full border px-3 py-1 text-meta transition',
        on ? 'border-accent bg-accent text-white' : 'border-border text-text-muted hover:text-text',
      )}
    >
      {children}
    </button>
  );
}

export const SOCIAL_TAB_META: Record<
  Exclude<SocialTab, 'overview'>,
  { label: string; icon: React.ReactNode }
> = {
  highlights: { label: 'Highlights', icon: <Sparkles /> },
  activity: { label: 'My activity', icon: <Heart /> },
  friends: { label: 'Friends', icon: <Users /> },
  streaks: { label: 'Streaks & badges', icon: <Flame /> },
};
