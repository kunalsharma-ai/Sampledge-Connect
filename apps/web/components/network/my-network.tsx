'use client';
import * as React from 'react';
import { isConnect } from '@/lib/connect-mode';
import { Check, UserPlus, X } from 'lucide-react';
import type {
  Circle,
  Connection,
  ConnectionRequest,
  NetworkPerson,
  PersonWithRelationship,
  Relationship,
  RequestHistory,
} from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { useNet } from '@/lib/network';
import { MainAction, WithdrawDialog, useAct, useAnswerRequest } from './connect';
import { MoreActions, PeopleBox, PeopleSkeleton, PersonItem } from './person-card';
import { QueuedBadge } from './ui';

/** My Network (docs/network.md → My Network): requests both ways, connections, follows, blocks. */

export type Requests = { incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] };
type OnMessage = ((id: string) => void) | null;

/** Small tabs inside a page. */
export function Pills<T extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { id: T; label: string; count?: number }[];
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1.5 overflow-x-auto pb-0.5">
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta transition-colors',
            value === t.id
              ? 'border-accent bg-accent-soft text-text'
              : 'border-border bg-surface text-text-muted hover:text-text',
          )}
        >
          {t.label}
          {t.count !== undefined ? (
            <span className="tabular-nums text-text-subtle">{t.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-label font-normal text-text-muted">
    {children}
  </p>
);

/** "Today", "3 days ago", "12 March". */
export function agoText(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
}

const NONE = {
  connection: 'none',
  requestId: null,
  circle: null,
  following: false,
  followsYou: false,
  blocked: false,
  canRequest: false,
  canFollow: false,
  canMessage: false,
} satisfies Relationship;
export const CONNECTED: Relationship = { ...NONE, connection: 'connected', canMessage: true };

function RequestMessage({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p
      className="mt-1.5 max-w-prose whitespace-pre-wrap break-words rounded-2xl rounded-ss-md border border-border bg-surface-raised px-3 py-2 text-label font-normal text-text"
      data-testid="request-message"
    >
      {text}
    </p>
  );
}

function FollowRequests() {
  const act = useAct();
  const { data } = useNet<{ incoming: PersonWithRelationship[] }>('/v1/network/follow-requests', [
    'follows',
  ]);
  if (!data?.incoming.length) return null;
  const answer = (p: NetworkPerson, accept: boolean) =>
    void act(
      accept ? 'POST' : 'DELETE',
      `follow-requests/${p.userId}${accept ? '/accept' : ''}`,
      `${accept ? 'Approve' : 'Decline'} ${p.displayName}`,
      ['follows'],
      undefined,
      accept ? `${p.displayName} now follows you` : 'Request declined',
    );
  return (
    <section aria-label="Follow requests" className="flex flex-col gap-2">
      <h2 className="px-1 text-label text-text">Want to follow you</h2>
      <PeopleBox>
        {data.incoming.map(({ person }) => (
          <PersonItem key={person.userId} person={person} testId="follow-request">
            <Button
              size="sm"
              variant="ghost"
              className="rounded-full"
              onClick={() => answer(person, false)}
            >
              Decline
            </Button>
            <Button size="sm" className="rounded-full" onClick={() => answer(person, true)}>
              <Check /> Approve
            </Button>
          </PersonItem>
        ))}
      </PeopleBox>
    </section>
  );
}

type RequestTab = 'received' | 'sent' | 'declined' | 'withdrawn';
/** Received, sent, declined and withdrawn requests. */
export function RequestsView({
  data,
  follows = true,
}: {
  data: Requests | undefined;
  /** Follow requests too (not in the panels). */
  follows?: boolean;
}) {
  const answerRequest = useAnswerRequest();
  const [tab, setTab] = React.useState<RequestTab>('received');
  const [withdraw, setWithdraw] = React.useState<ConnectionRequest | null>(null);
  const history = useNet<RequestHistory>(
    tab === 'declined' || tab === 'withdrawn' ? '/v1/network/requests/history' : null,
    ['requests'],
  );
  const [answering, setAnswering] = React.useState<string | null>(null);
  const answer = async (r: ConnectionRequest, accept: boolean) => {
    setAnswering(r.requestId);
    await answerRequest(
      { requestId: r.requestId, name: r.person.displayName, circle: r.circle },
      accept,
    );
    setAnswering(null);
  };
  const past = tab === 'declined' ? history.data?.declined : history.data?.cancelled;
  React.useEffect(() => {
    window.dispatchEvent(new CustomEvent('samp:requests-open'));
  }, []);
  return (
    <div className="flex flex-col gap-4" data-testid="requests-view">
      {follows ? <FollowRequests /> : null}
      <Pills
        label="Requests"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'received', label: 'Received', count: data?.incoming.length },
          { id: 'sent', label: 'Sent', count: data?.outgoing.length },
          { id: 'declined', label: 'Declined' },
          { id: 'withdrawn', label: 'Withdrawn' },
        ]}
      />
      {tab === 'received' ? (
        !data ? (
          <PeopleSkeleton />
        ) : data.incoming.length ? (
          <PeopleBox label="Received requests">
            {data.incoming.map((r) => (
              <PersonItem
                key={r.requestId}
                person={r.person}
                testId="incoming-request"
                detail={
                  <>
                    <p className="text-[12px] text-text-subtle">
                      Wants to connect · {agoText(r.createdAt)}
                    </p>
                    <RequestMessage text={r.message} />
                    <QueuedBadge match={(p) => p.includes(r.requestId)} />
                  </>
                }
              >
                <Button
                  size="sm"
                  variant="ghost"
                  className="rounded-full"
                  disabled={answering === r.requestId}
                  onClick={() => void answer(r, false)}
                >
                  Decline
                </Button>
                <Button
                  size="sm"
                  className="rounded-full"
                  loading={answering === r.requestId}
                  onClick={() => void answer(r, true)}
                >
                  <Check /> Accept
                </Button>
              </PersonItem>
            ))}
          </PeopleBox>
        ) : (
          <Empty>No requests are waiting for you.</Empty>
        )
      ) : tab === 'sent' ? (
        !data ? (
          <PeopleSkeleton />
        ) : data.outgoing.length ? (
          <PeopleBox label="Sent requests">
            {data.outgoing.map((r) => (
              <PersonItem
                key={r.requestId}
                person={r.person}
                testId="sent-request"
                detail={
                  <>
                    <p className="text-[12px] text-text-subtle">Sent · {agoText(r.createdAt)}</p>
                    <RequestMessage text={r.message} />
                  </>
                }
              >
                <Button
                  size="sm"
                  variant="secondary"
                  className="rounded-full"
                  onClick={() => setWithdraw(r)}
                >
                  <X /> Withdraw
                </Button>
              </PersonItem>
            ))}
          </PeopleBox>
        ) : (
          <Empty>Nothing is waiting for an answer.</Empty>
        )
      ) : !past ? (
        history.loading ? (
          <PeopleSkeleton />
        ) : (
          <Empty>This could not load. Check your connection.</Empty>
        )
      ) : past.length ? (
        <PeopleBox label={tab === 'declined' ? 'Declined requests' : 'Withdrawn requests'}>
          {past.map((r) => (
            <PersonItem
              key={r.requestId}
              person={r.person}
              testId={`${tab}-request`}
              detail={
                <>
                  <p className="text-[12px] text-text-subtle">
                    {tab === 'declined' ? 'You declined' : 'You withdrew'} ·{' '}
                    {agoText(r.respondedAt ?? r.createdAt)}
                  </p>
                  <RequestMessage text={r.message} />
                </>
              }
            />
          ))}
        </PeopleBox>
      ) : (
        <Empty>
          {tab === 'declined'
            ? 'Requests you decline are listed here. The sender is not told.'
            : 'Requests you take back are listed here.'}
        </Empty>
      )}
      {withdraw ? (
        <WithdrawDialog
          person={withdraw.person}
          requestId={withdraw.requestId}
          onClose={() => setWithdraw(null)}
        />
      ) : null}
    </div>
  );
}

const CIRCLES: { id: 'all' | Circle; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'business', label: 'Business' },
  { id: 'friends', label: 'Friends' },
];

export function ConnectionsView({
  onMessage,
  onDiscover,
}: {
  onMessage: OnMessage;
  onDiscover: () => void;
}) {
  const { data, loading } = useNet<Connection[]>('/v1/network/connections', ['connections']);
  const act = useAct();
  const panel = isConnect();
  const [circle, setCircle] = React.useState<'all' | Circle>('all');
  const [q, setQ] = React.useState('');
  const [sort, setSort] = React.useState<'recent' | 'name'>('recent');
  const [shown, setShown] = React.useState(40);
  if (!data)
    return loading ? <PeopleSkeleton /> : <StateView state="error" title="This could not load" />;
  if (!data.length)
    return (
      <StateView
        state="empty"
        title="No connections yet"
        description={
          panel
            ? 'Once somebody accepts, you can write to each other.'
            : 'Once somebody accepts, you can write to and call each other.'
        }
        action={<Button onClick={onDiscover}>Find people</Button>}
      />
    );
  const words = q.trim().toLowerCase();
  const list = data
    .filter(
      (c) =>
        (circle === 'all' || c.circle === circle) &&
        `${c.person.displayName} ${c.person.handle} ${c.person.headline}`
          .toLowerCase()
          .includes(words),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.person.displayName.localeCompare(b.person.displayName)
        : b.connectedAt.localeCompare(a.connectedAt),
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {/* A member of a panel has one personal account: nothing to sort by business. */}
        {panel ? null : (
          <Pills
            label="Kind of connection"
            value={circle}
            onChange={setCircle}
            items={CIRCLES.map((c) => ({
              ...c,
              count: c.id === 'all' ? data.length : data.filter((x) => x.circle === c.id).length,
            }))}
          />
        )}
        <div className="ms-auto flex min-w-0 flex-1 items-center gap-2 sm:max-w-sm">
          <Input
            type="search"
            aria-label="Search your connections"
            placeholder="Search your connections"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 rounded-full"
          />
          <select
            aria-label="Sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="h-9 rounded-full border border-border bg-surface px-3 text-meta text-text"
          >
            <option value="recent">Newest</option>
            <option value="name">A to Z</option>
          </select>
        </div>
      </div>
      {list.length ? (
        <PeopleBox label="Connections">
          {list.slice(0, shown).map((c) => (
            <PersonItem
              key={c.person.userId}
              person={c.person}
              testId="connection"
              detail={
                <p className="text-[12px] text-text-subtle">
                  Connected {agoText(c.connectedAt).toLowerCase()}
                  {panel ? null : (
                    <>
                      {' · '}
                      <button
                        type="button"
                        title={`Move to ${c.circle === 'business' ? 'Friends' : 'Business'}`}
                        className="hover:text-accent hover:underline"
                        onClick={() =>
                          void act(
                            'PUT',
                            `connections/${c.person.userId}/circle`,
                            `Move ${c.person.displayName}`,
                            ['connections'],
                            { circle: c.circle === 'business' ? 'friends' : 'business' },
                            `Moved to ${c.circle === 'business' ? 'Friends' : 'Business'}`,
                          )
                        }
                      >
                        {c.circle === 'business' ? 'Business' : 'Friends'}
                      </button>
                    </>
                  )}
                </p>
              }
            >
              <MainAction
                person={c.person}
                relation={CONNECTED}
                onMessage={onMessage}
                className="rounded-full"
              />
              <MoreActions person={c.person} relation={CONNECTED} lookUp />
            </PersonItem>
          ))}
        </PeopleBox>
      ) : (
        <Empty>None of your connections match.</Empty>
      )}
      {list.length > shown ? (
        <Button variant="ghost" className="self-center" onClick={() => setShown(shown + 40)}>
          Show more
        </Button>
      ) : null}
    </div>
  );
}

export function FollowsView({
  onMessage,
  initial,
}: {
  onMessage: OnMessage;
  initial: 'followers' | 'following';
}) {
  const [show, setShow] = React.useState(initial);
  const { data } = useNet<{
    followers: PersonWithRelationship[];
    following: PersonWithRelationship[];
  }>('/v1/network/follows', ['follows', 'connections', 'requests']);
  const act = useAct();
  const list = data?.[show];
  return (
    <div className="flex flex-col gap-3">
      <Pills
        label="Follows"
        value={show}
        onChange={setShow}
        items={[
          { id: 'followers', label: 'Followers', count: data?.followers.length },
          { id: 'following', label: 'Following', count: data?.following.length },
        ]}
      />
      {!list ? (
        <PeopleSkeleton />
      ) : list.length ? (
        <PeopleBox label={show === 'followers' ? 'Followers' : 'Following'}>
          {list.map(({ person, relationship: r }) => (
            <PersonItem key={person.userId} person={person} relation={r} testId="follow">
              {show === 'following' ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="rounded-full"
                  onClick={() =>
                    void act(
                      'DELETE',
                      `follows/user/${person.userId}`,
                      `Unfollow ${person.displayName}`,
                      ['follows'],
                      undefined,
                      'Unfollowed',
                    )
                  }
                >
                  Unfollow
                </Button>
              ) : r.canFollow && !r.following && !r.followRequested ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="rounded-full"
                  onClick={() =>
                    void act(
                      'PUT',
                      `follows/user/${person.userId}`,
                      `Follow ${person.displayName}`,
                      ['follows'],
                      undefined,
                      'Following',
                    )
                  }
                >
                  <UserPlus /> Follow back
                </Button>
              ) : null}
              <MainAction
                person={person}
                relation={r}
                onMessage={onMessage}
                className="rounded-full"
              />
              <MoreActions person={person} relation={r} />
            </PersonItem>
          ))}
        </PeopleBox>
      ) : (
        <Empty>
          {show === 'followers'
            ? 'Nobody follows you yet.'
            : 'You are not following anyone. Follow people to see what they share.'}
        </Empty>
      )}
    </div>
  );
}

export function Blocked() {
  const { data } = useNet<NetworkPerson[]>('/v1/network/blocks', ['blocks']);
  const act = useAct();
  if (!data) return <PeopleSkeleton />;
  if (!data.length) return <Empty>You haven’t blocked anyone.</Empty>;
  return (
    <PeopleBox label="Blocked people">
      {data.map((p) => (
        <PersonItem key={p.userId} person={p} testId="blocked-person">
          <Button
            size="sm"
            variant="secondary"
            className="rounded-full"
            onClick={() =>
              void act(
                'DELETE',
                `blocks/${p.userId}`,
                `Unblock ${p.displayName}`,
                ['blocks', 'connections'],
                undefined,
                `${p.displayName} is unblocked`,
              )
            }
          >
            Unblock
          </Button>
        </PersonItem>
      ))}
    </PeopleBox>
  );
}
