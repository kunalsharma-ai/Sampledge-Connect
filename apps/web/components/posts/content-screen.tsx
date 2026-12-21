'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  CalendarClock,
  CalendarDays,
  CheckSquare,
  FileEdit,
  Heart,
  LayoutGrid,
  List,
  MessageCircle,
  MessageCircleOff,
  PenSquare,
  Repeat2,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  POST_FORMATS,
  POST_FORMAT_LABEL,
  compactCount,
  type BulkPostsAction,
  type ContentPage,
  type Post,
  type PostContentTab,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, StateView, cn, useToast } from '@sampledge/ui';
import { POSTS, usePostActions, usePostPages } from '@/lib/posts';
import { errorText, ScreenHeader } from '../network/ui';
import { FORMAT_ICON } from './composer';
import { CalendarView } from './calendar-view';
import {
  PostByIdDialog,
  PostsGate,
  PostDialog,
  usePostsUi,
  type OpenPostProps,
} from './feed-screen';
import { PostThumb } from './media';
import { PostCard } from './post-card';

const STATUS_TABS: { id: PostContentTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'published', label: 'Published' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'archived', label: 'Archived' },
  { id: 'private', label: 'Private' },
];
const OTHER_TABS: {
  id: PostContentTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'reposts', label: 'Reposts', icon: Repeat2 },
  { id: 'saved', label: 'Saved', icon: Bookmark },
  { id: 'mentions', label: 'Mentions', icon: MessageCircle },
];

export function ContentScreen({
  workSpace = false,
  ...open
}: { workSpace?: boolean } & OpenPostProps) {
  return (
    <PostsGate workSpace={workSpace} title="My content">
      <Content {...open} />
    </PostsGate>
  );
}

function Content(openProps: OpenPostProps) {
  const ui = usePostsUi(openProps);
  const actions = usePostActions();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<PostContentTab>('all');
  const [sort, setSort] = React.useState<'newest' | 'oldest' | 'top'>('newest');
  const [q, setQ] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [view, setView] = React.useState<'grid' | 'list' | 'calendar'>('grid');
  const [calendarOpen, setCalendarOpen] = React.useState<string | null>(null);
  const [selecting, setSelecting] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [open, setOpen] = React.useState<Post | null>(null);
  const [confirm, setConfirm] = React.useState(false);
  React.useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const params = new URLSearchParams({ tab, sort, ...(query ? { q: query } : {}) });
  const list = usePostPages<ContentPage>(`${POSTS}/content?${params}`, (p) => p.items);
  const counts = list.page?.counts;
  const totals = list.page?.totals;
  const own = !['reposts', 'saved', 'mentions'].includes(tab);
  React.useEffect(() => {
    setSelected(new Set());
    setSelecting(false);
  }, [tab]);

  const bulk = async (action: BulkPostsAction) => {
    const ids = [...selected];
    if (!ids.length) return;
    try {
      const r = await actions.bulk(ids, action);
      toast({
        title: `${r?.done ?? ids.length} post${ids.length === 1 ? '' : 's'} updated`,
        tone: 'success',
      });
      setSelected(new Set());
      setSelecting(false);
    } catch (e) {
      toast({ title: 'Couldn’t update the posts', description: errorText(e), tone: 'danger' });
    }
  };
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const publishNow = async (p: Post) => {
    try {
      await actions.edit(p.postId, { publish: { mode: 'now' } }, 'Publish post');
      toast({ title: 'Posted', tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t publish', description: errorText(e), tone: 'danger' });
    }
  };

  const stats: {
    label: string;
    value: number;
    icon: React.ComponentType<{ className?: string }>;
    tab?: PostContentTab;
  }[] = [
    { label: 'Posts', value: counts?.published ?? 0, icon: Send, tab: 'published' },
    { label: 'Scheduled', value: counts?.scheduled ?? 0, icon: CalendarClock, tab: 'scheduled' },
    { label: 'Drafts', value: counts?.drafts ?? 0, icon: FileEdit, tab: 'drafts' },
    { label: 'Reactions', value: totals?.reactions ?? 0, icon: Heart },
    { label: 'Comments', value: totals?.comments ?? 0, icon: MessageCircle },
    { label: 'Reposts', value: totals?.reposts ?? 0, icon: Repeat2 },
    { label: 'Saves', value: totals?.saves ?? 0, icon: Bookmark },
  ];

  return (
    <main
      className="relative flex min-w-0 flex-1 flex-col overflow-hidden"
      data-testid="content-screen"
    >
      <ScreenHeader
        section="feed"
        icon={LayoutGrid}
        title="My content"
        subtitle="Everything you’ve posted, planned and saved, sorted by type"
      >
        <Button onClick={() => ui.setStudio({})}>
          <PenSquare className="size-4" /> Create
        </Button>
      </ScreenHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-3 py-4 sm:px-6">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {stats.map((s, i) => (
              <motion.button
                key={s.label}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }}
                disabled={!s.tab}
                onClick={() => s.tab && setTab(s.tab)}
                className="flex flex-col items-start gap-1 rounded-xl border border-border bg-surface p-3 text-left shadow-sm transition-shadow enabled:hover:shadow-md"
              >
                <s.icon className="size-4 text-accent" />
                <span className="font-display text-h2 text-text">{compactCount(s.value)}</span>
                <span className="text-meta text-text-subtle">{s.label}</span>
              </motion.button>
            ))}
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3 shadow-sm">
            <div className="flex flex-wrap gap-1">
              {STATUS_TABS.map((t) => (
                <TabChip
                  key={t.id}
                  active={tab === t.id}
                  onClick={() => setTab(t.id)}
                  count={counts?.[t.id]}
                >
                  {t.label}
                </TabChip>
              ))}
              <span className="mx-1 w-px self-stretch bg-border" />
              {OTHER_TABS.map((t) => (
                <TabChip
                  key={t.id}
                  active={tab === t.id}
                  onClick={() => setTab(t.id)}
                  count={counts?.[t.id]}
                >
                  <t.icon className="size-3.5" /> {t.label}
                </TabChip>
              ))}
            </div>
            <div className="flex gap-1 overflow-x-auto scroll-fade-x">
              {POST_FORMATS.map((f) => {
                const Icon = FORMAT_ICON[f];
                return (
                  <TabChip
                    key={f}
                    active={tab === f}
                    onClick={() => setTab(f)}
                    count={counts?.[f]}
                    muted={!counts?.[f]}
                  >
                    <Icon className="size-3.5" /> {POST_FORMAT_LABEL[f].many}
                  </TabChip>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search your posts, hashtags…"
                data-shortcut="app.findHere"
                className="pl-9"
              />
            </div>
            <select
              aria-label="Sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-label text-text"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="top">Most engagement</option>
            </select>
            <div className="flex rounded-md border border-border p-0.5">
              <button
                aria-label="Grid"
                onClick={() => setView('grid')}
                className={cn(
                  'rounded-sm p-1.5',
                  view === 'grid' ? 'bg-accent-soft text-text' : 'text-text-muted',
                )}
              >
                <LayoutGrid className="size-4" />
              </button>
              <button
                aria-label="List"
                onClick={() => setView('list')}
                className={cn(
                  'rounded-sm p-1.5',
                  view === 'list' ? 'bg-accent-soft text-text' : 'text-text-muted',
                )}
              >
                <List className="size-4" />
              </button>
              <button
                aria-label="Calendar"
                onClick={() => setView('calendar')}
                className={cn(
                  'rounded-sm p-1.5',
                  view === 'calendar' ? 'bg-accent-soft text-text' : 'text-text-muted',
                )}
              >
                <CalendarDays className="size-4" />
              </button>
            </div>
            {own ? (
              <Button
                variant={selecting ? 'secondary' : 'outline'}
                onClick={() => {
                  setSelecting(!selecting);
                  setSelected(new Set());
                }}
              >
                <CheckSquare className="size-4" /> {selecting ? 'Done' : 'Select'}
              </Button>
            ) : null}
          </div>

          {view === 'calendar' ? (
            <>
              <CalendarView
                onOpen={setCalendarOpen}
                onCreate={(at) => ui.setStudio({ at: at.toISOString() })}
              />
              {calendarOpen ? (
                <PostByIdDialog
                  postId={calendarOpen}
                  onClose={() => setCalendarOpen(null)}
                  handlers={ui.handlers}
                />
              ) : null}
            </>
          ) : list.loading && !list.items.length ? (
            <StateView state="loading" title="Loading your content" />
          ) : !list.items.length ? (
            <StateView
              state="empty"
              title={
                query
                  ? 'Nothing matches your search'
                  : tab === 'drafts'
                    ? 'No drafts'
                    : tab === 'scheduled'
                      ? 'Nothing scheduled'
                      : tab === 'saved'
                        ? 'Nothing saved yet'
                        : 'Nothing here yet'
              }
              description={
                own && !query
                  ? 'Create a post, reel, carousel or article and it shows here.'
                  : undefined
              }
              action={
                own ? (
                  <Button
                    onClick={() =>
                      ui.setStudio(tab in POST_FORMAT_LABEL ? { format: tab as never } : {})
                    }
                  >
                    Create
                  </Button>
                ) : undefined
              }
            />
          ) : view === 'grid' ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {list.items.map((it) => {
                const p = it.post;
                const on = selected.has(p.postId);
                return (
                  <motion.div
                    layout
                    key={it.key}
                    className={cn(
                      'group relative overflow-hidden rounded-xl border bg-surface shadow-sm',
                      on ? 'border-accent ring-2 ring-accent/40' : 'border-border',
                    )}
                  >
                    <button
                      className="block w-full text-left"
                      onClick={() => (selecting && p.mine ? toggle(p.postId) : setOpen(p))}
                    >
                      <PostThumb post={p} className="aspect-square" />
                      <div className="flex flex-col gap-0.5 p-2.5">
                        <div className="flex items-center gap-1.5 text-meta text-text-subtle">
                          {React.createElement(FORMAT_ICON[p.format], { className: 'size-3.5' })}
                          {POST_FORMAT_LABEL[p.format].one}
                          <StatusPill post={p} />
                        </div>
                        <p className="line-clamp-1 text-label text-text">
                          {p.title || p.text || '—'}
                        </p>
                        <div className="flex gap-3 text-meta text-text-subtle">
                          <span className="flex items-center gap-0.5">
                            <Heart className="size-3" /> {compactCount(p.counts.reactions ?? 0)}
                          </span>
                          <span className="flex items-center gap-0.5">
                            <MessageCircle className="size-3" /> {compactCount(p.counts.comments)}
                          </span>
                          <span className="flex items-center gap-0.5">
                            <Repeat2 className="size-3" />{' '}
                            {compactCount(p.counts.reposts + p.counts.quotes)}
                          </span>
                        </div>
                      </div>
                    </button>
                    {selecting && p.mine ? (
                      <span
                        className={cn(
                          'absolute left-2 top-2 flex size-6 items-center justify-center rounded-full border-2 border-white shadow',
                          on ? 'bg-accent' : 'bg-black/30',
                        )}
                      >
                        {on ? <span className="text-xs text-white">✓</span> : null}
                      </span>
                    ) : null}
                    {p.mine &&
                    (p.status === 'draft' || p.status === 'scheduled' || p.status === 'failed') &&
                    !selecting ? (
                      <div className="absolute inset-x-2 top-2 flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => ui.setStudio({ edit: p })}
                        >
                          Edit
                        </Button>
                        <Button size="sm" onClick={() => void publishNow(p)}>
                          Post now
                        </Button>
                      </div>
                    ) : null}
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
              {list.items.map((it) => (
                <div key={it.key} className="relative">
                  {selecting && it.post.mine ? (
                    <label className="mb-1 flex items-center gap-2 text-meta text-text-muted">
                      <input
                        type="checkbox"
                        checked={selected.has(it.post.postId)}
                        onChange={() => toggle(it.post.postId)}
                      />{' '}
                      Select
                    </label>
                  ) : null}
                  <PostCard item={it} handlers={ui.handlers} />
                </div>
              ))}
            </div>
          )}
          {list.hasMore ? (
            <Button
              variant="secondary"
              className="mx-auto"
              disabled={list.loadingMore}
              onClick={() => void list.loadMore()}
            >
              {list.loadingMore ? 'Loading…' : 'Show more'}
            </Button>
          ) : null}
        </div>
      </div>

      <AnimatePresence>
        {selecting && selected.size ? (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 flex-wrap items-center gap-1 rounded-2xl border border-border bg-surface p-2 shadow-lg"
          >
            <span className="px-2 text-label text-text">{selected.size} selected</span>
            <Button size="sm" variant="ghost" onClick={() => void bulk('archive')}>
              <Archive className="size-4" /> Archive
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void bulk('unarchive')}>
              <ArchiveRestore className="size-4" /> Unarchive
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void bulk('comments_off')}>
              <MessageCircleOff className="size-4" /> Comments off
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void bulk('comments_on')}>
              <MessageCircle className="size-4" /> Comments on
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void bulk('reactions_off')}>
              Likes off
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void bulk('reactions_on')}>
              Likes on
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void bulk('reposts_off')}>
              Reposts off
            </Button>
            <Button size="sm" variant="danger" onClick={() => setConfirm(true)}>
              <Trash2 className="size-4" /> Delete
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Clear selection"
              onClick={() => setSelected(new Set())}
            >
              <X className="size-4" />
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent
          title={`Delete ${selected.size} post${selected.size === 1 ? '' : 's'}?`}
          description="They’re removed for everyone, with their comments, reactions and reposts. This can’t be undone."
        >
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm(false);
                void bulk('delete');
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {open ? (
        <PostDialog
          post={open}
          onClose={() => setOpen(null)}
          handlers={{
            ...ui.handlers,
            onEdit: (p) => {
              setOpen(null);
              ui.setStudio({ edit: p });
            },
          }}
        />
      ) : null}
      {ui.dialogs}
    </main>
  );
}

function TabChip({
  active,
  onClick,
  count,
  children,
  muted,
}: {
  active: boolean;
  onClick: () => void;
  count?: number;
  children: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-meta transition-colors',
        active
          ? 'bg-accent text-accent-fg'
          : muted
            ? 'text-text-subtle hover:bg-surface-raised'
            : 'text-text-muted hover:bg-surface-raised hover:text-text',
      )}
    >
      {children}
      {count !== undefined ? (
        <span
          className={cn(
            'rounded-full px-1.5 text-[10px] font-semibold',
            active ? 'bg-white/25' : 'bg-surface-raised',
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

function StatusPill({ post }: { post: Post }) {
  if (post.status === 'scheduled')
    return (
      <span className="ml-auto rounded-full bg-warning/15 px-1.5 text-[10px] text-warning">
        {post.publishAt
          ? new Date(post.publishAt).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            })
          : 'Scheduled'}
      </span>
    );
  if (post.status === 'draft')
    return <span className="ml-auto rounded-full bg-surface-raised px-1.5 text-[10px]">Draft</span>;
  if (post.status === 'failed')
    return (
      <span className="ml-auto rounded-full bg-danger/15 px-1.5 text-[10px] text-danger">
        Failed
      </span>
    );
  if (post.archived)
    return (
      <span className="ml-auto rounded-full bg-surface-raised px-1.5 text-[10px]">Archived</span>
    );
  if (post.audience === 'only_me')
    return (
      <span className="ml-auto rounded-full bg-surface-raised px-1.5 text-[10px]">Only me</span>
    );
  return null;
}
