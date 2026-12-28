'use client';
import * as React from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Hash,
  Link2,
  LogOut,
  MessageSquare,
  Search,
  Send,
  Settings,
  Star,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  HUB_CHANNEL_CATEGORIES,
  HUB_CHANNEL_SORTS,
  HUB_CHANNEL_TYPE_INFO,
  HUB_WHO_LABEL,
  findHubChannels,
  notificationLink,
  type HubChannel,
  type HubChannelPage,
  type HubChannelPerson,
  type HubChannelSort,
  type HubChannelType,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Input, PersonLink, StateView, cn } from '@sampledge/ui';
import { useHubActions, useHubPeople, useHubRead } from '@/lib/community-hub';
import { useEngine } from '@/lib/engine';
import { ConfirmDialog } from '../games/confirm-dialog';
import { MenuItem, PopMenu } from '../posts/bits';
import { PeoplePicker, selectClass } from '../workspace/work-ui';
import { ChannelSettings } from './hub-channel-form';
import { HubFeed, StartPost, type HubFrame } from './hub-feed';
import { HubLibrary } from './hub-library';
import { LimitNotice } from './hub-moderate';
import {
  CARD,
  ChannelIcon,
  Cover,
  FollowButton,
  HubEmpty,
  PersonFace,
  TypeBadge,
  count,
  useRun,
} from './hub-ui';

export function ChannelCard({ channel: c, frame }: { channel: HubChannel; frame: HubFrame }) {
  return (
    <article
      className={cn(
        CARD,
        'sc-hub-lift sc-hub-in relative flex flex-col overflow-hidden hover:shadow-md',
      )}
      data-testid="hub-channel-card"
    >
      <Cover channel={c} className="h-20" />
      <div className="flex flex-1 flex-col px-4 pb-4">
        <ChannelIcon channel={c} size={52} className="relative -mt-7 ring-4 ring-surface" />
        <h3 className="mt-2 flex items-center gap-1.5 text-label font-semibold text-text">
          {/* The whole card opens the channel; Follow sits above it. */}
          <button
            type="button"
            className="min-w-0 truncate text-left after:absolute after:inset-0 hover:underline"
            onClick={() => frame.go({ view: 'channel', channelId: c.channelId })}
          >
            {c.name}
          </button>
          {c.featured ? (
            <Star
              className="size-3.5 shrink-0 fill-warning text-warning"
              aria-label="Put forward"
            />
          ) : null}
        </h3>
        <p className="mt-1 line-clamp-2 min-h-10 text-meta text-text-muted">
          {c.about || HUB_CHANNEL_TYPE_INFO[c.type].hint}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <TypeBadge type={c.type} />
          {c.archived ? <span className="text-meta text-text-subtle">Archived</span> : null}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="text-meta text-text-subtle">
            {count(c.followers, 'follower')} · {count(c.posts, 'post')}
          </span>
          <span className="relative z-10">
            <FollowButton channel={c} />
          </span>
        </div>
      </div>
    </article>
  );
}

const SORT_LABEL: Record<HubChannelSort, string> = {
  recommended: 'Recommended',
  active: 'Newest activity',
  followed: 'Most followed',
  name: 'Name',
};

/** Discover, My channels and the channels of one kind: the same list, narrowed. */
export function ChannelList({
  frame,
  title,
  text,
  type,
  mine,
  create,
}: {
  frame: HubFrame;
  title: string;
  text: string;
  type?: HubChannelType;
  mine?: boolean;
  create?: React.ReactNode;
}) {
  const [q, setQ] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [sort, setSort] = React.useState<HubChannelSort>(mine ? 'active' : 'recommended');
  const [archived, setArchived] = React.useState(false);
  const all = frame.home.channels.filter((c) => !mine || c.me.role || c.me.following);
  const base = all.filter((c) => c.archived === archived);
  const hasArchived = all.some((c) => c.archived && (!type || c.type === type));
  const found = findHubChannels(base, { q, category: category || null, type: type ?? null, sort });
  return (
    <section className="space-y-4" aria-labelledby="hub-list-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="hub-list-title" className="text-h2 text-text">
            {title}
          </h2>
          <p className="text-label font-normal text-text-muted">{text}</p>
        </div>
        {create}
      </div>
      <div className="flex flex-wrap gap-2">
        <span className="relative min-w-52 flex-1">
          <Search
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
            aria-hidden
          />
          <Input
            type="search"
            className="pl-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search channels"
            placeholder="Search by name, topic or tag"
          />
        </span>
        <select
          className={cn(selectClass, 'w-auto')}
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {HUB_CHANNEL_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <select
          className={cn(selectClass, 'w-auto')}
          aria-label="Sort"
          value={sort}
          onChange={(e) => setSort(e.target.value as HubChannelSort)}
        >
          {HUB_CHANNEL_SORTS.map((s) => (
            <option key={s} value={s}>
              {SORT_LABEL[s]}
            </option>
          ))}
        </select>
        {hasArchived || archived ? (
          <Button variant="outline" aria-pressed={archived} onClick={() => setArchived(!archived)}>
            {archived ? 'Hide archived' : 'Archived'}
          </Button>
        ) : null}
      </div>
      {found.length ? (
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">
          {found.map((c) => (
            <ChannelCard key={c.channelId} channel={c} frame={frame} />
          ))}
        </div>
      ) : (
        <HubEmpty
          icon={Hash}
          title={q || category ? 'Nothing found' : 'No channels here yet'}
          text={
            q || category
              ? 'Try another word or category.'
              : 'Channels you can see show here as soon as there are some.'
          }
        />
      )}
    </section>
  );
}

type Tab = 'posts' | 'library' | 'about' | 'members' | 'followers';

/** One channel: cover, follow, chat, and its posts, details and people. */
export function ChannelPage({ id, frame }: { id: string; frame: HubFrame }) {
  const act = useHubActions();
  const run = useRun();
  const { directory } = useEngine();
  const {
    data: c,
    error,
    refresh,
    set,
  } = useHubRead<HubChannelPage>(`/channels/${id}`, ['channel', 'list']);
  const [tab, setTab] = React.useState<Tab>('posts');
  const [open, setOpen] = React.useState<'settings' | 'suggest' | 'leave' | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [to, setTo] = React.useState<string[]>([]);
  const [note, setNote] = React.useState('');
  React.useEffect(() => {
    setTab('posts');
    void act.opened(id);
  }, [id, act]);
  if (!c)
    return error ? (
      <StateView
        state="error"
        title="This channel isn’t available"
        description="It was removed, or it is private and you aren’t in it."
        action={<Button onClick={() => frame.go({ view: 'discover' })}>See other channels</Button>}
      />
    ) : (
      <StateView state="loading" title="Loading the channel" />
    );
  const member = async (join: boolean) => {
    setBusy(true);
    const ok = await run(
      act.member(id, join).then((r) => (r.channel ? set(r.channel) : frame.go({ view: 'home' }))),
      join ? 'Couldn’t join' : 'Couldn’t leave',
      join ? `You joined ${c.name}` : `You left ${c.name}`,
    );
    setBusy(false);
    return ok;
  };
  const tabs: [Tab, string][] = [
    ['posts', 'Posts'],
    ...(frame.home.menu.some((m) => m.id === 'library')
      ? [['library', 'Library'] as [Tab, string]]
      : []),
    ['about', 'About'],
    ['members', `Members ${c.members}`],
    ['followers', `Followers ${c.followers}`],
  ];
  return (
    <div className="space-y-4" data-testid="hub-channel">
      <section className={cn(CARD, 'overflow-visible')}>
        <Cover channel={c} className="h-32 rounded-t-2xl sm:h-44">
          <button
            type="button"
            aria-label="Back"
            onClick={() => frame.go({ view: 'home' })}
            className="absolute left-3 top-3 rounded-full bg-black/35 p-2 text-white backdrop-blur hover:bg-black/55"
          >
            <ArrowLeft className="size-4" />
          </button>
          {c.can.manage ? (
            <button
              type="button"
              aria-label="Channel settings"
              onClick={() => setOpen('settings')}
              className="absolute right-3 top-3 rounded-full bg-black/35 p-2 text-white backdrop-blur hover:bg-black/55"
            >
              <Settings className="size-4" />
            </button>
          ) : null}
        </Cover>
        <div className="px-4 sm:px-6">
          <ChannelIcon channel={c} size={80} className="relative -mt-10 ring-4 ring-surface" />
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words text-h1 text-text">{c.name}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-meta text-text-muted">
                <TypeBadge type={c.type} />
                <span>{count(c.followers, 'follower')}</span>
                <span aria-hidden>·</span>
                <span>{count(c.members, 'member')}</span>
                {c.archived ? <span className="font-medium text-warning">Archived</span> : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {c.can.join ? (
                <Button size="sm" loading={busy} onClick={() => void member(true)}>
                  <UserPlus /> Join
                </Button>
              ) : null}
              {c.me.role ? (
                <Button size="sm" onClick={() => frame.openChat(id)}>
                  <MessageSquare /> Open chat
                </Button>
              ) : null}
              <FollowButton channel={c} />
              <PopMenu
                trigger={({ open: o, toggle }) => (
                  <Button
                    size="sm"
                    variant="outline"
                    aria-haspopup="menu"
                    aria-expanded={o}
                    onClick={toggle}
                  >
                    <Send /> Share
                  </Button>
                )}
              >
                {(close) => (
                  <>
                    <MenuItem
                      icon={Link2}
                      onClick={() => {
                        close();
                        void run(
                          navigator.clipboard.writeText(
                            window.location.origin +
                              notificationLink({ type: 'work', hubChannelId: id }),
                          ),
                          'Couldn’t copy the link',
                          'Link copied',
                        );
                      }}
                    >
                      Copy link
                    </MenuItem>
                    {c.visibility === 'open' && !c.archived ? (
                      <MenuItem
                        icon={Users}
                        onClick={() => {
                          close();
                          setOpen('suggest');
                        }}
                      >
                        Suggest to colleagues
                      </MenuItem>
                    ) : null}
                    {c.can.leave ? (
                      <MenuItem
                        icon={LogOut}
                        danger
                        onClick={() => {
                          close();
                          setOpen('leave');
                        }}
                      >
                        Leave the channel
                      </MenuItem>
                    ) : null}
                  </>
                )}
              </PopMenu>
            </div>
          </div>
          {c.about ? <p className="mt-3 text-body text-text">{c.about}</p> : null}
          <div role="tablist" aria-label="Channel" className="mt-4 flex gap-4 overflow-x-auto">
            {tabs.map(([t, label]) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  'shrink-0 border-b-2 px-1 pb-3 pt-1 text-label',
                  tab === t
                    ? 'border-accent text-text'
                    : 'border-transparent text-text-muted hover:text-text',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {tab === 'posts' ? (
        <>
          {c.me.limited ? <LimitNotice limited={c.me.limited} where="in this channel" /> : null}
          {c.can.post ? <StartPost frame={frame} channelId={id} /> : null}
          <HubFeed
            frame={frame}
            query={{ view: 'latest', channelId: id }}
            inChannel
            empty={{
              title: 'No posts yet',
              text: c.can.post
                ? 'Be the first to share something here.'
                : 'Follow it, and you hear about the first one.',
            }}
          />
        </>
      ) : tab === 'library' ? (
        <HubLibrary frame={frame} channelId={id} />
      ) : tab === 'about' ? (
        <About channel={c} frame={frame} />
      ) : (
        <People key={tab} channel={c} list={tab} />
      )}

      {open === 'settings' ? (
        <ChannelSettings
          channel={c}
          home={frame.home}
          onChange={set}
          onClose={() => {
            setOpen(null);
            void refresh();
          }}
        />
      ) : null}
      <Dialog open={open === 'suggest'} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent
          title={`Suggest ${c.name}`}
          description="They get a notification that opens the channel."
        >
          <PeoplePicker
            candidates={[...directory.keys()].filter((x) => x !== frame.home.me.userId)}
            picked={to}
            onChange={(ids) => setTo(ids.slice(0, 50))}
            directory={directory}
            label="Who to suggest it to"
          />
          <Input
            className="mt-3"
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Note"
            placeholder="Add a note (optional)"
          />
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(null)}>
              Cancel
            </Button>
            <Button
              disabled={!to.length}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                const ok = await run(act.recommend(id, to, note), 'Couldn’t send it', 'Sent');
                setBusy(false);
                if (!ok) return;
                setTo([]);
                setNote('');
                setOpen(null);
              }}
            >
              Send
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={open === 'leave'}
        title={`Leave ${c.name}?`}
        description={
          c.visibility === 'open'
            ? 'Its chat leaves your list. You can join again any time.'
            : 'You no longer see it. Someone in it has to add you again.'
        }
        confirm="Leave"
        onClose={() => setOpen(null)}
        onConfirm={async () => {
          await member(false);
          setOpen(null);
        }}
      />
    </div>
  );
}

function About({ channel: c, frame }: { channel: HubChannelPage; frame: HubFrame }) {
  const rows: [string, React.ReactNode][] = [
    ['Kind', HUB_CHANNEL_TYPE_INFO[c.type].label],
    ['Who can see it', c.visibility === 'open' ? 'Everyone at work' : 'Only invited people'],
    ['Category', HUB_CHANNEL_CATEGORIES.find((x) => x.id === c.category)?.label],
    ...(c.departmentName ? ([['Department', c.departmentName]] as [string, string][]) : []),
    ['Who can post', HUB_WHO_LABEL[c.rules.post]],
    ['Who can comment', HUB_WHO_LABEL[c.rules.comment]],
    [
      'Created',
      <span key="d" className="inline-flex items-center gap-1.5">
        <CalendarDays className="size-4 text-text-subtle" aria-hidden />
        {new Date(c.createdAt).toLocaleDateString(undefined, { dateStyle: 'long' })}
      </span>,
    ],
  ];
  const people = [...(c.owner ? [{ p: c.owner, as: 'Owner' }] : [])].concat(
    c.admins.filter((a) => a.userId !== c.owner?.userId).map((p) => ({ p, as: 'Admin' })),
  );
  return (
    <section className={cn(CARD, 'space-y-6 p-4 sm:p-6')}>
      <dl className="grid gap-x-6 gap-y-3 text-label font-normal sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-meta text-text-subtle">{k}</dt>
            <dd className="text-text">{v}</dd>
          </div>
        ))}
      </dl>
      {c.tags.length ? (
        <div className="flex flex-wrap gap-2">
          {c.tags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => frame.go({ view: 'tag', tag: t })}
              className="rounded-full bg-accent-soft px-2.5 py-1 text-meta text-text"
            >
              #{t}
            </button>
          ))}
        </div>
      ) : null}
      {people.length ? (
        <div>
          <h3 className="mb-2 text-label text-text">Who runs it</h3>
          <ul className="grid gap-3 sm:grid-cols-2">
            {people.map(({ p, as }) => (
              <li key={p.userId} className="flex items-center gap-3">
                <PersonFace person={p} />
                <span className="min-w-0">
                  <PersonLink
                    userId={p.userId}
                    name={p.name}
                    className="block truncate text-label text-text"
                  />
                  <span className="block truncate text-meta text-text-subtle">
                    {as}
                    {p.title ? ` · ${p.title}` : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {frame.home.settings.guidelines ? (
        <div>
          <h3 className="mb-1 text-label text-text">Community guidelines</h3>
          <p className="whitespace-pre-wrap text-label font-normal text-text-muted">
            {frame.home.settings.guidelines}
          </p>
        </div>
      ) : null}
    </section>
  );
}

function People({ channel: c, list }: { channel: HubChannelPage; list: 'members' | 'followers' }) {
  const act = useHubActions();
  const run = useRun();
  const { directory } = useEngine();
  const [typed, setTyped] = React.useState('');
  const q = React.useDeferredValue(typed.trim());
  const people = useHubPeople(c.channelId, list, q);
  const [adding, setAdding] = React.useState(false);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [remove, setRemove] = React.useState<HubChannelPerson | null>(null);
  const manage = list === 'members' && c.can.manage && !!c.me.role && !c.archived;
  const change = (work: Promise<unknown>, fail: string, ok: string) =>
    run(
      work.then(() => people.refresh()),
      fail,
      ok,
    );
  return (
    <section className={cn(CARD, 'p-4 sm:p-6')}>
      <div className="mb-4 flex gap-2">
        <Input
          type="search"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          aria-label="Search people"
          placeholder="Search people"
        />
        {manage ? (
          <Button onClick={() => setAdding(true)}>
            <UserPlus /> Add
          </Button>
        ) : null}
      </div>
      {!people.items && people.error ? (
        <StateView state="error" description={people.error.message} />
      ) : people.items && !people.items.length ? (
        <p className="py-8 text-center text-label font-normal text-text-muted">Nobody found.</p>
      ) : (
        <ul className="divide-y divide-border">
          {people.items?.map((p) => (
            <li key={p.userId} className="flex items-center gap-3 py-2.5">
              <PersonFace person={p} />
              <span className="min-w-0 flex-1">
                <PersonLink
                  userId={p.userId}
                  name={p.name}
                  className="block truncate text-label text-text"
                />
                <span className="block truncate text-meta text-text-subtle">{p.title}</span>
              </span>
              {p.role && p.role !== 'member' ? (
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-meta text-text">
                  {p.role === 'owner' ? 'Owner' : 'Admin'}
                </span>
              ) : null}
              {manage && p.role && p.role !== 'owner' ? (
                <PopMenu
                  trigger={({ open, toggle }) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Manage ${p.name}`}
                      aria-expanded={open}
                      onClick={toggle}
                    >
                      Manage
                    </Button>
                  )}
                >
                  {(close) => (
                    <>
                      <MenuItem
                        onClick={() => {
                          close();
                          const admin = p.role === 'member';
                          void change(
                            act.setAdmin(c.channelId, p.userId, admin),
                            'Couldn’t change that',
                            admin ? `${p.name} is an admin now` : `${p.name} is a member now`,
                          );
                        }}
                      >
                        {p.role === 'member' ? 'Make admin' : 'Take away admin'}
                      </MenuItem>
                      <MenuItem
                        danger
                        onClick={() => {
                          close();
                          setRemove(p);
                        }}
                      >
                        Remove from the channel
                      </MenuItem>
                    </>
                  )}
                </PopMenu>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {people.next ? (
        <Button
          variant="ghost"
          className="mt-2 w-full"
          loading={people.loadingMore}
          onClick={() => void people.loadMore()}
        >
          Show more
        </Button>
      ) : null}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title="Add people" description={`They join ${c.name} and its chat.`}>
          <PeoplePicker
            candidates={[...directory.keys()].filter(
              (id) => !people.items?.some((p) => p.userId === id),
            )}
            picked={picked}
            onChange={setPicked}
            directory={directory}
            label="People to add"
          />
          <div className="mt-5 flex justify-end">
            <Button
              disabled={!picked.length}
              onClick={async () => {
                if (
                  await change(act.addPeople(c.channelId, picked), 'Couldn’t add them', 'Added')
                ) {
                  setPicked([]);
                  setAdding(false);
                }
              }}
            >
              Add{picked.length ? ` ${picked.length}` : ''}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!remove}
        title={`Remove ${remove?.name ?? ''}?`}
        description="They leave the channel and its chat."
        confirm="Remove"
        tone="danger"
        onClose={() => setRemove(null)}
        onConfirm={async () => {
          await change(
            act.removePerson(c.channelId, remove!.userId),
            'Couldn’t remove them',
            'Removed',
          );
          setRemove(null);
        }}
      />
    </section>
  );
}
