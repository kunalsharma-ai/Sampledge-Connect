'use client';
import * as React from 'react';
import { BellRing, CheckCheck, ChevronRight, Clock, Megaphone, UsersRound } from 'lucide-react';
import {
  HUB_ANNOUNCEMENTS,
  hubAnnouncement,
  type HubAnnouncementCategory,
  type HubListPage,
  type HubPerson,
  type HubPost,
  type HubReaderList,
  type HubReaders,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, PersonLink, StateView, cn } from '@sampledge/ui';
import { useHubActions, useHubRead } from '@/lib/community-hub';
import { HubFeed, type HubFrame } from './hub-feed';
import { CARD, PersonFace, count, useRun } from './hub-ui';

export const dayTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

const STATES = [
  ['current', 'Current'],
  ['waiting', 'To confirm'],
  ['past', 'Past'],
] as const;
const EMPTY = {
  current: ['No announcements right now', 'News from the people who run your channels shows here.'],
  waiting: ['Nothing to confirm', 'You have confirmed everything that asked for it.'],
  past: ['Nothing here yet', 'Announcements move here when they end.'],
} as const;

/** The announcement centre: by kind, what waits for me, and what is over. */
export function AnnouncementsSection({ frame, title }: { frame: HubFrame; title: string }) {
  const { home } = frame;
  const [state, setState] = React.useState<(typeof STATES)[number][0]>('current');
  const [category, setCategory] = React.useState<HubAnnouncementCategory | null>(null);
  const canWrite = home.channels.some((c) => c.can.manage && c.can.post && !c.archived);
  return (
    <section className="space-y-4" data-testid="hub-announcements">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-h2 text-text">{title}</h2>
          <p className="text-label font-normal text-text-muted">
            Official news, in one place. Nothing gets lost between other posts.
          </p>
        </div>
        {canWrite ? (
          <Button onClick={() => frame.compose({ kind: 'notice' })}>
            <Megaphone /> New announcement
          </Button>
        ) : null}
      </div>
      <div role="tablist" aria-label="Announcements" className="flex gap-1.5">
        {STATES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={state === id}
            onClick={() => setState(id)}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-label',
              state === id
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface text-text-muted hover:text-text',
            )}
          >
            {label}
            {id === 'waiting' && home.waiting ? (
              <span className="min-w-5 rounded-full bg-danger px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
                {home.waiting}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      <div
        role="group"
        aria-label="Kind of announcement"
        className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-1"
      >
        {[null, ...HUB_ANNOUNCEMENTS].map((c) => (
          <button
            key={c?.id ?? 'all'}
            type="button"
            aria-pressed={category === (c?.id ?? null)}
            onClick={() => setCategory(c?.id ?? null)}
            className={cn(
              'h-8 shrink-0 rounded-full px-3 text-meta font-medium',
              category === (c?.id ?? null)
                ? 'bg-accent-soft text-accent'
                : 'text-text-muted hover:bg-surface hover:text-text',
            )}
          >
            {c ? `${c.emoji} ${c.label}` : 'All kinds'}
          </button>
        ))}
      </div>
      <HubFeed
        key={`${state}|${category}`}
        frame={frame}
        query={{ view: 'announcements', state, ...(category ? { category } : {}) }}
        empty={{ title: EMPTY[state][0], text: EMPTY[state][1] }}
      />
    </section>
  );
}

/** On the home feed: a quiet line while something waits to be confirmed. */
export function WaitingBanner({ frame }: { frame: HubFrame }) {
  const n = frame.home.waiting;
  if (!n || !frame.home.menu.some((m) => m.id === 'announcements')) return null;
  return (
    <button
      type="button"
      onClick={() => frame.go({ view: 'announcements' })}
      className={cn(CARD, 'flex w-full items-center gap-3 px-4 py-3 text-left hover:shadow-md')}
      data-testid="hub-waiting"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning">
        <Megaphone className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-label text-text">
        {n === 1
          ? 'One announcement asks you to confirm that you read it'
          : `${n} announcements ask you to confirm that you read them`}
      </span>
      <ChevronRight className="size-4 text-text-subtle" aria-hidden />
    </button>
  );
}

/** What kind of announcement it is, who it is for and until when. */
export function AnnouncementLine({ post }: { post: HubPost }) {
  const a = post.announcement;
  if (!a) return null;
  const c = hubAnnouncement(a.category);
  const target = a.target;
  const people = target?.people ? count(target.people, 'person', 'people') : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-meta text-text-subtle">
      <span
        className={cn(
          'rounded-full px-2.5 py-1 font-semibold',
          c.tone === 'urgent'
            ? 'bg-[#B91C1C] text-white'
            : c.tone === 'strong'
              ? 'bg-warning/15 text-warning'
              : 'bg-accent-soft text-accent',
        )}
      >
        {c.emoji} {c.label}
      </span>
      {target ? (
        <span className="inline-flex items-center gap-1">
          <UsersRound className="size-3.5" aria-hidden /> Only for{' '}
          {[...target.names, people].filter(Boolean).join(', ')}
        </span>
      ) : null}
      {a.expiresAt ? (
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" aria-hidden />
          {a.expired ? 'Ended' : 'Until'} {dayTime(a.expiresAt)}
        </span>
      ) : null}
    </div>
  );
}

/** "I have read this", and for its author who did. */
export function AnnouncementFoot({
  post,
  onAck,
  onReaders,
}: {
  post: HubPost;
  onAck: () => Promise<void>;
  onReaders: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const a = post.announcement;
  if (!a || post.status !== 'published') return null;
  const ask = a.ack === 'waiting' && !a.expired;
  if (!ask && a.ack !== 'done' && !post.can.readers) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-raised p-3">
      {ask ? (
        <>
          <p className="min-w-40 flex-1 text-label font-normal text-text">
            Please confirm that you have read this.
          </p>
          <Button
            size="sm"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onAck();
              setBusy(false);
            }}
          >
            <CheckCheck /> I have read this
          </Button>
        </>
      ) : a.ack === 'done' ? (
        <p className="flex flex-1 items-center gap-1.5 text-label text-success">
          <CheckCheck className="size-4" aria-hidden /> You confirmed it
        </p>
      ) : (
        <p className="flex-1 text-label font-normal text-text-muted">
          {a.mustAck ? 'People are asked to confirm this.' : 'See who has read it so far.'}
        </p>
      )}
      {post.can.readers ? (
        <Button size="sm" variant="outline" onClick={onReaders}>
          <UsersRound /> Who has read it
        </Button>
      ) : null}
    </div>
  );
}

const LISTS: Record<HubReaderList, string> = {
  waiting: 'Not confirmed',
  confirmed: 'Confirmed',
  unread: 'Not read',
  read: 'Read',
};

/** Who has read or confirmed an announcement, and a reminder for the others. */
export function ReadersDialog({ post, onClose }: { post: HubPost; onClose: () => void }) {
  const act = useHubActions();
  const run = useRun();
  const mustAck = !!post.announcement?.mustAck;
  const [list, setList] = React.useState<HubReaderList>(mustAck ? 'waiting' : 'unread');
  const [q, setQ] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const path = (cursor?: string) =>
    `/posts/${post.postId}/readers?${new URLSearchParams({ list, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}) })}`;
  const { data, error, refresh } = useHubRead<HubReaders>(path(), ['post']);
  const [more, setMore] = React.useState<HubListPage<HubPerson & { at: string | null }>>();
  React.useEffect(() => setMore(undefined), [data]);
  const items = [...(data?.items ?? []), ...(more?.items ?? [])];
  const next = more ? more.next : data?.next;
  const c = data?.counts;
  const left = c ? c.asked - (mustAck ? c.confirmed : c.read) : 0;
  const share = c?.asked ? Math.round(((mustAck ? c.confirmed : c.read) / c.asked) * 100) : 0;
  const numbers: Record<HubReaderList, number> = {
    waiting: c ? c.asked - c.confirmed : 0,
    confirmed: c?.confirmed ?? 0,
    unread: c ? c.asked - c.read : 0,
    read: c?.read ?? 0,
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Who has read it"
        className="w-[min(520px,calc(100vw-1rem))]"
        data-testid="hub-readers"
      >
        {!data ? (
          <StateView state={error ? 'error' : 'loading'} description={error?.message} />
        ) : (
          <div className="space-y-4">
            <div>
              <p className="flex items-baseline justify-between text-label text-text">
                <span>
                  {mustAck ? data.counts.confirmed : data.counts.read} of {data.counts.asked}{' '}
                  {mustAck ? 'confirmed' : 'have read it'}
                </span>
                <span className="text-text-muted">{share}%</span>
              </p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-raised">
                <div
                  className="h-full rounded-full bg-success transition-[width] duration-500"
                  style={{ width: `${share}%` }}
                />
              </div>
            </div>
            <div role="tablist" aria-label="Readers" className="flex flex-wrap gap-1.5">
              {(mustAck
                ? (['waiting', 'confirmed', 'unread', 'read'] as const)
                : (['unread', 'read'] as const)
              ).map((l) => (
                <button
                  key={l}
                  type="button"
                  role="tab"
                  aria-selected={list === l}
                  onClick={() => setList(l)}
                  className={cn(
                    'h-8 rounded-full px-3 text-meta font-medium',
                    list === l ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text-muted',
                  )}
                >
                  {LISTS[l]} {numbers[l]}
                </button>
              ))}
            </div>
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Find a person"
              placeholder="Find a person"
            />
            <ul className="max-h-72 space-y-1 overflow-y-auto">
              {items.map((p) => (
                <li key={p.userId} className="flex items-center gap-3 py-1.5">
                  <PersonFace person={p} size="sm" />
                  <span className="min-w-0 flex-1">
                    <PersonLink
                      userId={p.userId}
                      name={p.name}
                      className="block truncate text-label text-text"
                    />
                    <span className="block truncate text-meta text-text-subtle">{p.title}</span>
                  </span>
                  {p.at ? (
                    <span className="shrink-0 text-meta text-text-subtle">{dayTime(p.at)}</span>
                  ) : null}
                </li>
              ))}
              {items.length ? null : (
                <li className="py-4 text-center text-label font-normal text-text-subtle">
                  Nobody here.
                </li>
              )}
            </ul>
            {next ? (
              <Button
                variant="ghost"
                className="w-full"
                onClick={() =>
                  void run(
                    act.get<HubReaders>(path(next)).then((p) =>
                      setMore((m) => ({
                        items: [...(m?.items ?? []), ...p.items],
                        next: p.next,
                      })),
                    ),
                    'Couldn’t load more',
                  )
                }
              >
                Show more
              </Button>
            ) : null}
            {left > 0 && !post.announcement?.expired ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <p className="min-w-40 flex-1 text-meta text-text-subtle">
                  {data.remindAgainAt
                    ? `You can send another reminder from ${new Date(data.remindAgainAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.`
                    : 'Everyone who is left gets one notification.'}
                </p>
                <Button
                  disabled={!!data.remindAgainAt}
                  loading={busy}
                  onClick={async () => {
                    setBusy(true);
                    await run(
                      act.remind(post.postId),
                      'Couldn’t send the reminder',
                      'Reminder sent',
                    );
                    setBusy(false);
                    void refresh();
                  }}
                >
                  <BellRing /> Remind {count(left, 'person', 'people')}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
