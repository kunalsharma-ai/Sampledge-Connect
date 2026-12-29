'use client';
import * as React from 'react';
import { Lock, UserCheck } from 'lucide-react';
import type { NetworkProfile, NetworkStatus, Relationship } from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useNet, useNetworkConfig, useNetworkOptional, useStatusFeed } from '@/lib/network';
import { MainAction, connectBlockedText, useAct } from '../network/connect';
import { MoreActions } from '../network/person-card';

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
  const feed = useStatusFeed(['statuses', 'connections', 'follows']);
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
  const act = useAct();
  const following = r.following || r.followRequested;
  return (
    <>
      {r.connection === 'connected' ? (
        <span
          data-testid="profile-connected"
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-accent-soft px-3.5 text-label text-text [&>svg]:size-4 [&>svg]:text-accent"
        >
          <UserCheck aria-hidden /> Connected
        </span>
      ) : (
        <span data-testid="profile-connect" className="contents">
          {/* The message button of the page itself covers writing to them. */}
          <MainAction
            person={profile}
            relation={{ ...r, colleague: false }}
            onMessage={null}
            ask
            size="md"
            className=""
          />
        </span>
      )}
      {r.canFollow || following ? (
        <Button
          variant="secondary"
          onClick={() =>
            void act(
              following ? 'DELETE' : 'PUT',
              `follows/user/${profile.userId}`,
              `${following ? 'Unfollow' : 'Follow'} ${profile.displayName}`,
              ['follows'],
            )
          }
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
      <MoreActions person={profile} relation={r} size="icon" variant="secondary" follow={false} />
      <ConnectNote relation={r} />
    </>
  );
}

/** Why Connect is off, in words, right under the buttons. */
export function ConnectNote({ relation }: { relation: Relationship }) {
  const config = useNetworkConfig();
  if (relation.connection !== 'none') return null;
  const why = connectBlockedText(relation, config);
  const says = why ?? (relation.canRequest && relation.needsMessage ? 'Asks for a message' : null);
  return says ? (
    <p
      className="order-last w-full text-end text-[12px] text-text-muted"
      data-testid="connect-note"
    >
      {says}
    </p>
  ) : null;
}
