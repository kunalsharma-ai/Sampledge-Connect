'use client';
import * as React from 'react';
import { CalendarDays, FileText, Search, SlidersHorizontal } from 'lucide-react';
import {
  HUB_CHANNEL_CATEGORIES,
  HUB_SEARCH_TYPES,
  hubSearchTypes,
  type HubPost,
  type HubSearchQuery,
  type HubSearchResult,
  type HubSearchType,
} from '@sampledge/contracts';
import { Button, Input, PersonLink, StateView, cn } from '@sampledge/ui';
import { useHubSearch } from '@/lib/community-hub';
import { toApiUrl } from '@/lib/config';
import { useEngine } from '@/lib/engine';
import { shortAgo } from '@/lib/posts';
import { formatBytes } from '@/lib/uploads';
import { PlatformMark } from '../publishing/platform-ui';
import { selectClass } from '../workspace/work-ui';
import { ChannelCard } from './hub-channels';
import { EventLine } from './hub-events';
import type { HubFrame } from './hub-feed';
import { LibraryRow } from './hub-library';
import { HubPostCard } from './hub-post-card';
import { CARD, HubEmpty, PersonFace, PostSkeleton, count } from './hub-ui';

const NONE = { channelId: '', category: '', authorId: '', from: '', to: '' };
/** The first or last moment of a day on this device. */
const edge = (day: string, end: boolean) =>
  day ? new Date(`${day}T${end ? '23:59:59.999' : '00:00:00'}`).toISOString() : undefined;

/** Search across everything in Teams & Channels the person may open. */
export function HubSearchPage({ frame, start }: { frame: HubFrame; start: string }) {
  const { home, go } = frame;
  const { directory } = useEngine();
  const [q, setQ] = React.useState(start);
  const [type, setType] = React.useState<HubSearchType | null>(null);
  const [f, setF] = React.useState(NONE);
  const [open, setOpen] = React.useState(false);
  const words = React.useDeferredValue(q.trim());
  React.useEffect(() => setQ(start), [start]);
  const used = Object.values(f).filter(Boolean).length;
  const query: HubSearchQuery = {
    q: words,
    channelId: f.channelId || undefined,
    category: (f.category || undefined) as HubSearchQuery['category'],
    authorId: f.authorId || undefined,
    after: edge(f.from, false),
    before: edge(f.to, true),
  };
  const types = hubSearchTypes(query);
  // A filter can leave nothing to find of the chosen kind: back to everything.
  const kind = type && types.includes(type) ? type : null;
  const asks = !!words || used > 0;
  const found = useHubSearch(asks ? { ...query, type: kind ?? undefined } : null);
  const people = React.useMemo(
    () => [...directory.values()].sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [directory],
  );
  const d = found.data;
  const some = d && HUB_SEARCH_TYPES.some((t) => d[t.id]?.items.length);
  const set = (p: Partial<typeof NONE>) => setF({ ...f, ...p });
  return (
    <section className="space-y-4" data-testid="hub-search">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          go({ view: 'search', q: q.trim() });
        }}
      >
        <Input
          type="search"
          value={q}
          maxLength={200}
          autoFocus
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search Teams & Channels"
          placeholder="Search posts, channels, people, files and more"
        />
        <Button
          type="button"
          variant={used ? 'secondary' : 'outline'}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <SlidersHorizontal /> Filters{used ? ` (${used})` : ''}
        </Button>
      </form>
      {open ? (
        <div className={cn(CARD, 'grid gap-3 p-4 sm:grid-cols-2')}>
          <label className="block text-label text-text">
            Channel
            <select
              className={cn(selectClass, 'mt-1')}
              value={f.channelId}
              onChange={(e) => set({ channelId: e.target.value })}
            >
              <option value="">Any channel</option>
              {home.channels.map((c) => (
                <option key={c.channelId} value={c.channelId}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-label text-text">
            Category
            <select
              className={cn(selectClass, 'mt-1')}
              value={f.category}
              onChange={(e) => set({ category: e.target.value })}
            >
              <option value="">Any category</option>
              {HUB_CHANNEL_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-label text-text">
            Written by
            <select
              className={cn(selectClass, 'mt-1')}
              value={f.authorId}
              onChange={(e) => set({ authorId: e.target.value })}
            >
              <option value="">Anyone</option>
              {people.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-label text-text">
              From
              <Input
                type="date"
                className="mt-1"
                value={f.from}
                max={f.to || undefined}
                onChange={(e) => set({ from: e.target.value })}
              />
            </label>
            <label className="block text-label text-text">
              To
              <Input
                type="date"
                className="mt-1"
                value={f.to}
                min={f.from || undefined}
                onChange={(e) => set({ to: e.target.value })}
              />
            </label>
          </div>
          {used ? (
            <div className="sm:col-span-2">
              <Button size="sm" variant="ghost" onClick={() => setF(NONE)}>
                Clear the filters
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {asks ? (
        <div
          role="tablist"
          aria-label="Kind"
          className="scroll-fade-x flex gap-1.5 overflow-x-auto"
        >
          {[
            { id: null, label: 'Everything' },
            ...HUB_SEARCH_TYPES.filter((t) => types.includes(t.id)),
          ].map((t) => (
            <button
              key={t.label}
              type="button"
              role="tab"
              aria-selected={kind === t.id}
              onClick={() => setType(t.id)}
              className={cn(
                'h-9 shrink-0 rounded-full border px-3.5 text-label',
                kind === t.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text-muted hover:text-text',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      ) : null}
      {!asks ? (
        <HubEmpty
          icon={Search}
          title="Find anything in your channels"
          text="Type a word, a name or a #topic, or choose a filter. You only see what you may open."
        />
      ) : found.error ? (
        <StateView
          state="error"
          title="The search didn’t work"
          description={found.error.message}
          action={<Button onClick={() => void found.again()}>Try again</Button>}
        />
      ) : !d ? (
        <div className="space-y-4" role="status" aria-label="Searching">
          <PostSkeleton />
          <PostSkeleton />
        </div>
      ) : !some ? (
        <HubEmpty
          icon={Search}
          title={d.partial ? 'The search took too long' : 'Nothing found'}
          text={
            d.partial ? 'Try a more exact word, or a filter.' : 'Try another word or fewer filters.'
          }
        />
      ) : (
        <>
          {d.partial ? (
            <p role="status" className="text-label font-normal text-warning">
              Some of it took too long, so there may be more. Try a more exact word.
            </p>
          ) : null}
          {HUB_SEARCH_TYPES.map((t) => {
            const part = d[t.id];
            if (!part?.items.length) return null;
            return (
              <section key={t.id} aria-label={t.label} className="space-y-2">
                {kind ? null : (
                  <div className="flex items-center justify-between">
                    <h3 className="text-h3 text-text">{t.label}</h3>
                    {part.next !== null ? (
                      <button
                        type="button"
                        className="text-label text-accent hover:underline"
                        aria-label={`See all: ${t.label}`}
                        onClick={() => setType(t.id)}
                      >
                        See all
                      </button>
                    ) : null}
                  </div>
                )}
                <Results kind={t.id} d={d} frame={frame} />
                {kind && part.next !== null ? (
                  <Button
                    variant="ghost"
                    className="w-full"
                    loading={found.loadingMore}
                    onClick={() => void found.loadMore()}
                  >
                    Show more
                  </Button>
                ) : null}
              </section>
            );
          })}
        </>
      )}
    </section>
  );
}

const ROW =
  'flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-surface-raised';

function Results({ kind, d, frame }: { kind: HubSearchType; d: HubSearchResult; frame: HubFrame }) {
  const { go } = frame;
  /** Newer copies of posts someone reacted to here; null = gone. */
  const [fresh, setFresh] = React.useState<Record<string, HubPost | null>>({});
  React.useEffect(() => setFresh({}), [d]);
  if (kind === 'channels')
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        {d.channels!.items.map((c) => (
          <ChannelCard key={c.channelId} channel={c} frame={frame} />
        ))}
      </div>
    );
  if (kind === 'posts' || kind === 'announcements')
    return (
      <div className="space-y-4">
        {d[kind]!.items.map((p) =>
          fresh[p.postId] === null ? null : (
            <HubPostCard
              key={p.postId}
              post={fresh[p.postId] ?? p}
              handlers={{
                go,
                onChange: (id, next) => setFresh((m) => ({ ...m, [id]: next })),
                onEdit: (edit) => frame.compose({ edit }),
                onRepost: (repost) => frame.compose({ repost }),
              }}
            />
          ),
        )}
      </div>
    );
  if (kind === 'topics')
    return (
      <div className="flex flex-wrap gap-2">
        {d.topics!.items.map((t) => (
          <button
            key={t.tag}
            type="button"
            onClick={() => go({ view: 'tag', tag: t.tag })}
            className="rounded-full bg-accent-soft px-3 py-1.5 text-label text-text"
          >
            #{t.tag} <span className="font-normal">· {count(t.posts, 'post')}</span>
          </button>
        ))}
      </div>
    );
  if (kind === 'library')
    return (
      <ul className={cn(CARD, 'divide-y divide-border')}>
        {d.library!.items.map((x) => (
          <LibraryRow key={x.itemId} item={x} frame={frame} placed />
        ))}
      </ul>
    );
  return (
    <div className={cn(CARD, 'p-2')}>
      {kind === 'comments'
        ? d.comments!.items.map(({ comment: c, post }) => (
            <button
              key={c.commentId}
              type="button"
              className={ROW}
              onClick={() => go({ view: 'post', postId: post.postId, commentId: c.commentId })}
            >
              <PersonFace person={{ ...c.author, userId: '' }} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-label font-normal text-text">{c.text}</span>
                <span className="block truncate text-meta text-text-subtle">
                  {c.author.name} in {post.channel.name}, {shortAgo(c.createdAt)}
                  {post.text ? ` · on “${post.text}”` : ''}
                </span>
              </span>
            </button>
          ))
        : kind === 'people'
          ? d.people!.items.map((p) => (
              <div key={p.userId} className={ROW}>
                <PersonFace person={p} size="sm" />
                <span className="min-w-0">
                  <PersonLink
                    userId={p.userId}
                    name={p.name}
                    className="block truncate text-label text-text"
                  />
                  <span className="block truncate text-meta text-text-subtle">{p.title}</span>
                </span>
              </div>
            ))
          : kind === 'events'
            ? d.events!.items.map((e) => <EventLine key={e.eventId} event={e} />)
            : kind === 'files'
              ? d.files!.items.map((x) => (
                  <div key={x.postId + x.attachmentId} className={ROW}>
                    <FileText className="size-5 shrink-0 text-accent" aria-hidden />
                    <span className="min-w-0 flex-1">
                      {x.url ? (
                        <a
                          href={toApiUrl(x.url)}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate text-label text-text hover:underline"
                        >
                          {x.fileName}
                        </a>
                      ) : (
                        <span className="block truncate text-label text-text">{x.fileName}</span>
                      )}
                      <span className="block truncate text-meta text-text-subtle">
                        {formatBytes(x.sizeBytes)} · {x.author.name} in {x.channel.name},{' '}
                        {shortAgo(x.at)}
                      </span>
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Open the post with ${x.fileName}`}
                      onClick={() => go({ view: 'post', postId: x.postId })}
                    >
                      Open post
                    </Button>
                  </div>
                ))
              : d.social!.items.map((s, i) => (
                  <button
                    key={s.socialPostId ?? s.postId ?? i}
                    type="button"
                    className={ROW}
                    onClick={() =>
                      s.postId
                        ? go({ view: 'post', postId: s.postId })
                        : go({ view: 'social', postId: s.socialPostId })
                    }
                  >
                    {s.platforms.length ? (
                      <span className="flex shrink-0 -space-x-1.5">
                        {s.platforms.slice(0, 3).map((p) => (
                          <PlatformMark key={p} platform={p} size="sm" />
                        ))}
                      </span>
                    ) : (
                      <CalendarDays className="size-5 text-text-subtle" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-label font-normal text-text">
                        {s.text || 'A post without words'}
                      </span>
                      <span className="block text-meta text-text-subtle">
                        {new Date(s.at).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                      </span>
                    </span>
                  </button>
                ))}
    </div>
  );
}
