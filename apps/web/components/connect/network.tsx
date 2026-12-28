'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Ban,
  Check,
  Clock,
  EllipsisVertical,
  Flag,
  MessageSquare,
  Search,
  SlidersHorizontal,
  UserMinus,
  UserPlus,
  UserRoundCheck,
  UserRoundPlus,
  X,
} from 'lucide-react';
import type {
  Connection,
  ConnectionRequest,
  ConnectPeoplePage,
  DiscoverCard,
  NetworkPerson,
  Relationship,
  SuggestedPerson,
} from '@sampledge/contracts';
import { Avatar, Button, Input, StateView, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useConnectPages } from '@/lib/connect';
import { newActionId, useNet, useNetwork } from '@/lib/network';
import { errorText } from '../network/ui';
import { Blocked, ReportDialog } from '../network/people';
import { useProfileViewer } from '../profile/profile-viewer';
import { ConfirmDialog } from '../games/confirm-dialog';
import { LoadMore } from './posts';
import { ConnectScreen } from './screens';

export type ConnectNetworkTab = 'discover' | 'requests' | 'connections' | 'blocked';
type Requests = { incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] };

/** Sends one change, says so when it had to wait for the network, and shows a refusal. */
function useAct() {
  const net = useNetwork();
  const { toast } = useToast();
  return async (
    method: 'POST' | 'PUT' | 'DELETE',
    path: string,
    label: string,
    scopes: Parameters<typeof net.act>[0]['scopes'],
    body?: object,
    done?: string,
  ): Promise<boolean> => {
    try {
      const r = await net.act({
        method,
        path: `/v1/network/${path}`,
        label,
        scopes,
        ...(body ? { body: { ...body, clientActionId: newActionId() } } : {}),
      });
      if (r === null)
        toast({ title: 'Saved', description: 'It goes when you are back online.', tone: 'info' });
      else if (done) toast({ title: done, tone: 'success' });
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
      return false;
    }
  };
}

/** Connect, Requested, Accept or Message: always the one step that fits. */
function MainAction({
  person,
  relation,
  onMessage,
  onChanged,
}: {
  person: NetworkPerson;
  relation: Relationship;
  onMessage: ((id: string) => void) | null;
  onChanged: () => void;
}) {
  const act = useAct();
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const run = async (go: () => Promise<boolean>) => {
    setBusy(true);
    const ok = await go();
    setBusy(false);
    if (ok) onChanged();
    return ok;
  };
  if (relation.connection === 'connected')
    return onMessage ? (
      <Button size="sm" className="w-full" onClick={() => onMessage(person.userId)}>
        <MessageSquare /> Message
      </Button>
    ) : (
      <Button size="sm" className="w-full" variant="secondary" disabled>
        <UserRoundCheck /> Connected
      </Button>
    );
  if (relation.connection === 'incoming' && relation.requestId)
    return (
      <Button
        size="sm"
        className="w-full"
        disabled={busy}
        onClick={() =>
          void run(() =>
            act(
              'POST',
              `requests/${relation.requestId}/respond`,
              `Accept ${person.displayName}`,
              ['requests', 'connections'],
              { accept: true, circle: 'friends' },
              `You and ${person.displayName} are connected`,
            ),
          )
        }
      >
        <Check /> Accept
      </Button>
    );
  if (sent || relation.connection === 'outgoing')
    return (
      <Button size="sm" className="w-full" variant="secondary" disabled>
        <Clock /> Requested
      </Button>
    );
  return (
    <Button
      size="sm"
      className="w-full"
      disabled={busy || !relation.canRequest}
      onClick={() =>
        void run(async () => {
          const ok = await act(
            'POST',
            'requests',
            `Connection request to ${person.displayName}`,
            ['requests', 'connections'],
            { toUserId: person.userId, circle: 'friends', message: '' },
            'Request sent',
          );
          if (ok) setSent(true);
          return ok;
        })
      }
    >
      <UserPlus /> Connect
    </Button>
  );
}

/** Follow, remove, report and block, away from the main button. */
function MoreActions({
  person,
  relation,
  onChanged,
}: {
  person: NetworkPerson;
  relation: Relationship;
  onChanged: () => void;
}) {
  const act = useAct();
  const [open, setOpen] = React.useState(false);
  const [report, setReport] = React.useState(false);
  const [ask, setAsk] = React.useState<'block' | 'remove' | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const follow = relation.following || relation.followRequested;
  const items = [
    ...(relation.canFollow || follow
      ? [
          {
            label: follow ? 'Unfollow' : 'Follow',
            icon: UserRoundPlus,
            run: () =>
              void act(
                follow ? 'DELETE' : 'PUT',
                `follows/user/${person.userId}`,
                `${follow ? 'Unfollow' : 'Follow'} ${person.displayName}`,
                ['follows'],
                undefined,
                follow ? 'Unfollowed' : 'Following',
              ).then(onChanged),
          },
        ]
      : []),
    ...(relation.connection === 'connected'
      ? [{ label: 'Remove connection', icon: UserMinus, run: () => setAsk('remove') }]
      : []),
    { label: 'Report', icon: Flag, run: () => setReport(true) },
    { label: 'Block', icon: Ban, run: () => setAsk('block') },
  ];
  return (
    <div ref={ref} className="relative">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More for ${person.displayName}`}
        onClick={() => setOpen(!open)}
      >
        <EllipsisVertical />
      </Button>
      {open ? (
        <div
          role="menu"
          className="absolute end-0 top-full z-20 mt-1 min-w-48 rounded-xl border border-border bg-surface p-1 shadow-lg"
        >
          {items.map((i) => (
            <button
              key={i.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                i.run();
              }}
              className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-start text-label text-text hover:bg-surface-raised"
            >
              <i.icon className="size-4 text-text-muted" aria-hidden /> {i.label}
            </button>
          ))}
        </div>
      ) : null}
      <ReportDialog
        targetType="user"
        targetId={person.userId}
        name={person.displayName}
        blockName={person.displayName}
        open={report}
        onOpenChange={setReport}
        onSent={onChanged}
      />
      <ConfirmDialog
        open={!!ask}
        title={ask === 'block' ? `Block ${person.displayName}?` : `Remove ${person.displayName}?`}
        description={
          ask === 'block'
            ? 'You will not see each other in Connect, and nobody is told.'
            : 'You can no longer write to each other until one of you connects again.'
        }
        confirm={ask === 'block' ? 'Block' : 'Remove'}
        cancel="Cancel"
        tone="danger"
        onConfirm={async () => {
          await (ask === 'block'
            ? act('PUT', `blocks/${person.userId}`, `Block ${person.displayName}`, [
                'blocks',
                'connections',
              ])
            : act('DELETE', `connections/${person.userId}`, `Remove ${person.displayName}`, [
                'connections',
              ]));
          setAsk(null);
          onChanged();
        }}
        onClose={() => setAsk(null)}
      />
    </div>
  );
}

function PersonCard({
  person,
  relation,
  card,
  note,
  onMessage,
  onChanged,
}: {
  person: NetworkPerson;
  relation: Relationship;
  card?: DiscoverCard;
  note?: string | null;
  onMessage: ((id: string) => void) | null;
  onChanged: () => void;
}) {
  const { openProfile } = useProfileViewer();
  const job = [card?.title, card?.company].filter(Boolean).join(' · ');
  return (
    <article
      aria-label={person.displayName}
      data-testid="connect-person"
      className="flex h-full flex-col rounded-3xl border border-border bg-surface transition-shadow hover:shadow-md"
    >
      <div className="relative">
        <div
          aria-hidden
          className="h-16 rounded-t-3xl"
          style={{
            background: `linear-gradient(120deg, ${person.avatarColor ?? '#6366F1'}, color-mix(in srgb, ${person.avatarColor ?? '#6366F1'} 45%, #F472B6))`,
          }}
        />
        <div className="absolute end-1.5 top-1.5 rounded-full bg-surface">
          <MoreActions person={person} relation={relation} onChanged={onChanged} />
        </div>
      </div>
      <button
        type="button"
        onClick={() => openProfile(person.userId)}
        className="-mt-9 flex min-w-0 flex-1 flex-col items-center rounded-2xl px-3 text-center"
      >
        <span className="rounded-full bg-surface p-1">
          <Avatar
            name={person.displayName}
            src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
            size="lg"
          />
        </span>
        <span className="mt-1 line-clamp-2 break-words text-label font-semibold text-text">
          {person.displayName}
        </span>
        <span className="max-w-full truncate text-[12px] text-text-subtle">@{person.handle}</span>
        <span className="mt-1 line-clamp-2 break-words text-[12.5px] leading-tight text-text-muted">
          {job || person.headline || card?.location || ''}
        </span>
        {card?.skills.length ? (
          <span className="mt-1.5 flex max-w-full flex-wrap justify-center gap-1">
            {card.skills.slice(0, 2).map((s) => (
              <span
                key={s}
                className="max-w-full truncate rounded-full bg-surface-raised px-2 py-0.5 text-[11px] text-text-muted"
              >
                {s}
              </span>
            ))}
          </span>
        ) : null}
        {note ? <span className="mt-1.5 text-[12px] text-text-muted">{note}</span> : null}
      </button>
      <div className="p-3">
        <MainAction
          person={person}
          relation={relation}
          onMessage={onMessage}
          onChanged={onChanged}
        />
      </div>
    </article>
  );
}

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4';
const mutualNote = (n: number | undefined) =>
  n ? `${n} mutual connection${n === 1 ? '' : 's'}` : null;

const FILTERS = [
  ['title', 'Designation'],
  ['company', 'Organisation or team'],
  ['interest', 'Interest or skill'],
  ['city', 'City'],
] as const;
type Filters = Partial<Record<(typeof FILTERS)[number][0], string>>;

function Discover({ onMessage }: { onMessage: ((id: string) => void) | null }) {
  const [typed, setTyped] = React.useState('');
  const [filters, setFilters] = React.useState<Filters>({});
  const [showFilters, setShowFilters] = React.useState(false);
  const [sort, setSort] = React.useState<'newest' | 'name'>('newest');
  const [query, setQuery] = React.useState('');
  const reduce = useReducedMotion();
  // One question when the typing pauses, not one per letter.
  React.useEffect(() => {
    const id = setTimeout(() => {
      const q = new URLSearchParams();
      if (typed.trim()) q.set('q', typed.trim());
      for (const [k] of FILTERS) if (filters[k]?.trim()) q.set(k, filters[k]!.trim());
      setQuery(q.toString());
    }, 250);
    return () => clearTimeout(id);
  }, [typed, filters]);
  const { items, first, error, busy, more, reload } = useConnectPages<
    ConnectPeoplePage['items'][number],
    ConnectPeoplePage
  >(`people?sort=${sort}${query ? `&${query}` : ''}`);
  const suggestions = useNet<SuggestedPerson[]>('/v1/network/suggestions', [
    'connections',
    'profile',
  ]);
  const used = FILTERS.filter(([k]) => filters[k]?.trim()).length;
  const changed = () => {
    void suggestions.reload();
  };
  // Somebody accepted, removed or blocked: the page shows it without a new search.
  const net = useNetwork();
  React.useEffect(
    () => net.subscribe(['connections', 'requests', 'blocks'], () => void reload()),
    [net, reload],
  );
  return (
    <>
      <div className="rounded-3xl border border-border bg-gradient-to-br from-accent-soft to-surface p-3 sm:p-4">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-text-subtle"
              aria-hidden
            />
            <input
              type="search"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Search name or @username"
              aria-label="Search people"
              data-testid="connect-search"
              maxLength={80}
              className="h-12 w-full rounded-2xl border border-border bg-surface pe-3 ps-11 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </div>
          <Button
            variant="secondary"
            aria-expanded={showFilters}
            aria-label={used ? `Filters, ${used} in use` : 'Filters'}
            onClick={() => setShowFilters(!showFilters)}
            className="h-12 shrink-0 rounded-2xl"
          >
            <SlidersHorizontal /> <span className="hidden sm:inline">Filters</span>
            {used ? (
              <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-fg">
                {used}
              </span>
            ) : null}
          </Button>
        </div>
        {showFilters ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {FILTERS.map(([k, label]) => (
              <label key={k} className="flex flex-col gap-1 text-meta text-text-muted">
                {label}
                <Input
                  value={filters[k] ?? ''}
                  maxLength={60}
                  onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}
                />
              </label>
            ))}
            {used ? (
              <Button
                size="sm"
                variant="ghost"
                className="justify-self-start"
                onClick={() => setFilters({})}
              >
                <X /> Clear filters
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {!query && suggestions.data?.length ? (
        <section aria-label="People you may know">
          <h2 className="mb-2 px-1 text-label font-semibold text-text">People you may know</h2>
          <ul className="flex snap-x gap-3 overflow-x-auto pb-2">
            {suggestions.data.slice(0, 12).map((s) => (
              <li key={s.person.userId} className="w-44 shrink-0 snap-start">
                <PersonCard
                  person={s.person}
                  relation={s.relationship}
                  card={s.card}
                  note={s.reason}
                  onMessage={onMessage}
                  onChanged={changed}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-label="People">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 aria-live="polite" className="text-label font-semibold text-text">
            {query ? 'Results' : 'Everyone'}
            {typeof first?.total === 'number' ? (
              <span className="ms-1.5 font-normal text-text-subtle">
                {first.total.toLocaleString()}
              </span>
            ) : null}
          </h2>
          <label className="flex items-center gap-2 text-meta text-text-muted">
            Sort
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="h-9 rounded-lg border border-border bg-surface px-2 text-text"
            >
              <option value="newest">Recently joined</option>
              <option value="name">Name</option>
            </select>
          </label>
        </div>
        {error && !items ? (
          <StateView
            state="error"
            title="This could not load"
            description={error}
            action={<Button onClick={() => void reload()}>Try again</Button>}
          />
        ) : !items ? (
          <div role="status" aria-label="Loading people" className={GRID}>
            {Array.from({ length: 8 }, (_, i) => (
              <div
                key={i}
                className="h-60 animate-pulse rounded-3xl bg-surface-raised motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : items.length ? (
          <>
            <ul className={GRID}>
              {items.map((p, i) => (
                <motion.li
                  key={p.person.userId}
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: Math.min(i % 24, 8) * 0.025 }}
                >
                  <PersonCard
                    person={p.person}
                    relation={p.relationship}
                    card={p.card}
                    note={mutualNote(p.mutual)}
                    onMessage={onMessage}
                    onChanged={changed}
                  />
                </motion.li>
              ))}
            </ul>
            <LoadMore more={more} busy={busy} error={error} />
          </>
        ) : (
          <StateView
            state="empty"
            title={query ? 'Nobody found' : 'Nobody here yet'}
            description={
              query
                ? 'Check the spelling, or clear a filter.'
                : 'New members appear here as they join.'
            }
          />
        )}
      </section>
    </>
  );
}

function PersonLine({
  person,
  detail,
  children,
}: {
  person: NetworkPerson;
  detail: string;
  children: React.ReactNode;
}) {
  const { openProfile } = useProfileViewer();
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-3">
      <button
        type="button"
        onClick={() => openProfile(person.userId)}
        className="flex min-w-0 flex-1 basis-48 items-center gap-3 text-start"
      >
        <Avatar
          name={person.displayName}
          src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
          size="md"
        />
        <span className="min-w-0">
          <span className="block truncate text-label text-text">{person.displayName}</span>
          <span className="block truncate text-meta text-text-muted">{detail}</span>
        </span>
      </button>
      <span className="ms-auto flex items-center gap-2">{children}</span>
    </li>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-2xl border border-dashed border-border p-5 text-center text-label font-normal text-text-muted">
    {children}
  </p>
);

function RequestList({ data }: { data: Requests | undefined }) {
  const act = useAct();
  const answer = (r: ConnectionRequest, accept: boolean) =>
    void act(
      'POST',
      `requests/${r.requestId}/respond`,
      `${accept ? 'Accept' : 'Decline'} ${r.person.displayName}`,
      ['requests', 'connections'],
      { accept, circle: 'friends' },
      accept ? `You and ${r.person.displayName} are connected` : 'Request declined',
    );
  if (!data) return <StateView state="loading" title="Loading requests" />;
  return (
    <>
      <section aria-label="Received">
        <h2 className="mb-2 px-1 text-label font-semibold text-text">
          Received · {data.incoming.length}
        </h2>
        {data.incoming.length ? (
          <ul className="flex flex-col gap-2">
            {data.incoming.map((r) => (
              <PersonLine key={r.requestId} person={r.person} detail="Wants to connect with you">
                <Button size="sm" onClick={() => answer(r, true)}>
                  <Check /> Accept
                </Button>
                <Button size="sm" variant="ghost" onClick={() => answer(r, false)}>
                  Decline
                </Button>
              </PersonLine>
            ))}
          </ul>
        ) : (
          <Empty>No requests are waiting for you.</Empty>
        )}
      </section>
      <section aria-label="Sent">
        <h2 className="mb-2 px-1 text-label font-semibold text-text">
          Sent · {data.outgoing.length}
        </h2>
        {data.outgoing.length ? (
          <ul className="flex flex-col gap-2">
            {data.outgoing.map((r) => (
              <PersonLine key={r.requestId} person={r.person} detail="Waiting for their answer">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void act(
                      'DELETE',
                      `requests/${r.requestId}`,
                      `Take back the request to ${r.person.displayName}`,
                      ['requests', 'connections'],
                      undefined,
                      'Request taken back',
                    )
                  }
                >
                  Take back
                </Button>
              </PersonLine>
            ))}
          </ul>
        ) : (
          <Empty>You have no open requests.</Empty>
        )}
      </section>
    </>
  );
}

const CONNECTED: Relationship = {
  connection: 'connected',
  requestId: null,
  circle: 'friends',
  following: false,
  followsYou: false,
  canRequest: false,
  canFollow: false,
} as Relationship;

function ConnectionList({
  onMessage,
  onDiscover,
}: {
  onMessage: ((id: string) => void) | null;
  onDiscover: () => void;
}) {
  const { data, loading } = useNet<Connection[]>('/v1/network/connections', ['connections']);
  const [q, setQ] = React.useState('');
  if (!data)
    return loading ? (
      <StateView state="loading" title="Loading connections" />
    ) : (
      <StateView state="error" title="This could not load" />
    );
  if (!data.length)
    return (
      <StateView
        state="empty"
        title="No connections yet"
        description="Once somebody accepts, you can write to each other."
        action={<Button onClick={onDiscover}>Find people</Button>}
      />
    );
  const shown = data.filter((c) =>
    `${c.person.displayName} ${c.person.handle}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <>
      {data.length > 8 ? (
        <Input
          type="search"
          aria-label="Search your connections"
          placeholder="Search your connections"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      ) : null}
      {shown.length ? (
        <ul className="flex flex-col gap-2">
          {shown.map((c) => (
            <PersonLine key={c.person.userId} person={c.person} detail={`@${c.person.handle}`}>
              {onMessage ? (
                <Button size="sm" onClick={() => onMessage(c.person.userId)}>
                  <MessageSquare /> Message
                </Button>
              ) : null}
              <MoreActions person={c.person} relation={CONNECTED} onChanged={() => undefined} />
            </PersonLine>
          ))}
        </ul>
      ) : (
        <Empty>None of your connections match.</Empty>
      )}
    </>
  );
}

/** Network: find people, connect, and manage who you know. */
export function ConnectNetworkScreen({
  onMessage,
  initialTab = 'discover',
}: {
  /** Null while messages are switched off. */
  onMessage: ((id: string) => void) | null;
  initialTab?: ConnectNetworkTab;
}) {
  const [tab, setTab] = React.useState<ConnectNetworkTab>(initialTab);
  const requests = useNet<Requests>('/v1/network/requests', ['requests']);
  const waiting = requests.data?.incoming.length ?? 0;
  const tabs: [ConnectNetworkTab, string, number?][] = [
    ['discover', 'Discover'],
    ['requests', 'Requests', waiting],
    ['connections', 'Connections'],
    ['blocked', 'Blocked'],
  ];
  return (
    <ConnectScreen
      section="people"
      icon={UserRoundPlus}
      title="Network"
      subtitle="Discover & connect"
      wide={tab === 'discover'}
    >
      <div role="tablist" aria-label="Network" className="flex overflow-x-auto sm:gap-1">
        {tabs.map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              'flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-label transition-colors sm:px-4',
              tab === id
                ? 'bg-accent text-accent-fg'
                : 'text-text-muted hover:bg-surface-raised hover:text-text',
            )}
          >
            {label}
            {count ? (
              <span
                className={cn(
                  'rounded-full px-1.5 text-[11px] font-semibold',
                  tab === id ? 'bg-accent-fg text-accent' : 'bg-badge text-badge-fg',
                )}
              >
                {count}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {tab === 'discover' ? <Discover onMessage={onMessage} /> : null}
      {tab === 'requests' ? <RequestList data={requests.data} /> : null}
      {tab === 'connections' ? (
        <ConnectionList onMessage={onMessage} onDiscover={() => setTab('discover')} />
      ) : null}
      {tab === 'blocked' ? <Blocked /> : null}
    </ConnectScreen>
  );
}
