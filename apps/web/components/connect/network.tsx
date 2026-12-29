'use client';
import * as React from 'react';
import { Check, MessageSquare, UserRoundPlus } from 'lucide-react';
import type {
  Connection,
  ConnectionRequest,
  NetworkPerson,
  Relationship,
} from '@sampledge/contracts';
import { Avatar, Button, Input, StateView, cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { useNet } from '@/lib/network';
import { Everyone, MoreActions, useAct } from '../network/everyone';
import { Blocked } from '../network/people';
import { useProfileViewer } from '../profile/profile-viewer';
import { ConnectScreen } from './screens';

export type ConnectNetworkTab = 'discover' | 'requests' | 'connections' | 'blocked';
type Requests = { incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] };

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
      {tab === 'discover' ? <Everyone onMessage={onMessage} /> : null}
      {tab === 'requests' ? <RequestList data={requests.data} /> : null}
      {tab === 'connections' ? (
        <ConnectionList onMessage={onMessage} onDiscover={() => setTab('discover')} />
      ) : null}
      {tab === 'blocked' ? <Blocked /> : null}
    </ConnectScreen>
  );
}
