'use client';
import * as React from 'react';
import type { StatusFeed } from '@sampledge/contracts';
import { Avatar } from '@sampledge/ui';
import { useNet, useNetworkOptional } from '@/lib/network';
import { StatusRing } from '../network/status-ring';

/**
 * A person's photo in chat with their status ring in the personal space (WhatsApp style):
 * coloured while they have something new, grey once seen.
 */
export function ChatPersonAvatar({
  userId,
  name,
  src,
  size = 'md',
}: {
  userId: string | null | undefined;
  name: string;
  src: string | null;
  size?: 'sm' | 'md';
}) {
  const net = useNetworkOptional();
  const avatar = <Avatar name={name} src={src} size={size} userId={userId ?? undefined} />;
  if (!net || !userId) return avatar;
  return (
    <Ringed userId={userId} size={size}>
      {avatar}
    </Ringed>
  );
}

function Ringed({
  userId,
  size,
  children,
}: {
  userId: string;
  size: 'sm' | 'md';
  children: React.ReactNode;
}) {
  const { data } = useNet<StatusFeed>('/v1/network/statuses', ['statuses']);
  const statuses = data?.people.find((p) => p.person.userId === userId)?.statuses ?? [];
  if (!statuses.length) return <>{children}</>;
  return (
    <StatusRing statuses={statuses} size="sm" badge={size === 'md'}>
      {children}
    </StatusRing>
  );
}
