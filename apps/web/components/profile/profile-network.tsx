'use client';
import * as React from 'react';
import { Check, Lock, UserCheck, UserPlus } from 'lucide-react';
import type { NetworkProfile, NetworkStatus, Relationship, StatusFeed } from '@sampledge/contracts';
import { Button, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { newActionId, useNet, useNetwork, useNetworkOptional } from '@/lib/network';
import { ConnectDialog } from '../network/people';
import { errorText } from '../network/ui';

/** What the profile adds in SampConnect Network: status ring, relationship and its buttons. */
export interface NetworkInfo {
  statuses: Pick<NetworkStatus, 'kind' | 'private' | 'viewedByMe'>[];
  followsYou: boolean;
  /** Connect / Accept / Follow buttons (null on your own profile). */
  actions: React.ReactNode;
}

/**
 * Gives the profile its Network extras when it is shown inside SampConnect Network (and the
 * person has a Connect ID); in a workspace it renders with `null`.
 */
export function NetworkBits({
  userId,
  enabled,
  children,
}: {
  userId: string;
  enabled: boolean;
  children: (net: NetworkInfo | null) => React.ReactNode;
}) {
  const net = useNetworkOptional();
  if (!net || !enabled) return <>{children(null)}</>;
  return <Loaded userId={userId}>{children}</Loaded>;
}

function Loaded({
  userId,
  children,
}: {
  userId: string;
  children: (net: NetworkInfo | null) => React.ReactNode;
}) {
  const { session } = useAuth();
  const self = userId === session!.user.userId;
  const feed = useNet<StatusFeed>('/v1/network/statuses', ['statuses', 'connections', 'follows']);
  const person = useNet<{ profile: NetworkProfile; relationship: Relationship }>(
    self ? null : `/v1/network/people/${userId}`,
    ['profile', 'requests', 'connections', 'follows', 'blocks'],
  );
  const statuses = self
    ? (feed.data?.mine ?? [])
    : (feed.data?.people.find((x) => x.person.userId === userId)?.statuses ?? []);
  const info: NetworkInfo = {
    statuses,
    followsYou: !!person.data?.relationship.followsYou,
    actions:
      !self && person.data ? (
        <RelationshipButtons profile={person.data.profile} r={person.data.relationship} />
      ) : null,
  };
  return <>{children(info)}</>;
}

function RelationshipButtons({ profile, r }: { profile: NetworkProfile; r: Relationship }) {
  const net = useNetwork();
  const { toast } = useToast();
  const [connectOpen, setConnectOpen] = React.useState(false);
  const act = async (label: string, run: () => Promise<unknown>) => {
    try {
      const res = await run();
      if (res === null)
        toast({
          title: `${label} queued`,
          description: 'It will be sent when you’re back online.',
        });
    } catch (e) {
      toast({
        title: `Couldn’t ${label.toLowerCase()}`,
        description: errorText(e),
        tone: 'danger',
      });
    }
  };
  const follow = (on: boolean) =>
    act(on ? 'Follow' : 'Unfollow', () =>
      net.act({
        method: on ? 'PUT' : 'DELETE',
        path: `/v1/network/follows/user/${profile.userId}`,
        label: `${on ? 'Follow' : 'Unfollow'} ${profile.displayName}`,
        scopes: ['follows'],
      }),
    );
  return (
    <>
      {r.connection === 'connected' ? (
        <Button variant="secondary" disabled data-testid="profile-connected">
          <UserCheck /> Connected
        </Button>
      ) : r.connection === 'outgoing' ? (
        <Button variant="secondary" disabled>
          Request sent
        </Button>
      ) : r.connection === 'incoming' && r.requestId ? (
        <Button
          onClick={() =>
            void act('Accept', () =>
              net.act({
                method: 'POST',
                path: `/v1/network/requests/${r.requestId}/respond`,
                body: { clientActionId: newActionId(), accept: true, circle: 'business' },
                label: `Accept ${profile.displayName}`,
                scopes: ['requests', 'connections'],
              }),
            )
          }
        >
          <Check /> Accept request
        </Button>
      ) : r.canRequest ? (
        <Button onClick={() => setConnectOpen(true)} data-testid="profile-connect">
          <UserPlus /> Connect
        </Button>
      ) : null}
      {r.canFollow || r.following || r.followRequested ? (
        <Button
          variant={r.following || r.followRequested ? 'secondary' : 'primary'}
          onClick={() => void follow(!(r.following || r.followRequested))}
          title={r.followRequested ? 'Tap to cancel your request' : undefined}
          data-testid="profile-follow"
        >
          {r.privateAccount && !r.following ? <Lock /> : null}
          {r.following
            ? 'Following'
            : r.followRequested
              ? 'Requested'
              : r.followsYou
                ? 'Follow back'
                : 'Follow'}
        </Button>
      ) : null}
      <ConnectDialog person={profile} open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}
