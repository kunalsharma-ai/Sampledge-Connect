'use client';
import * as React from 'react';
import {
  PRESENCE_COLOR,
  PRESENCE_LABEL,
  type PresenceStatus,
  type PresenceView,
} from '@sampledge/contracts';
import { cn } from '../cn.js';

/**
 * Where avatars read live presence from. The app provides it (web: lib/presence.tsx), so any
 * <Avatar userId=…> anywhere shows the right badge and updates live without prop drilling.
 */
export interface PresenceSource {
  get(userId: string): PresenceView | undefined;
  subscribe(fn: () => void): () => void;
  /** Ask for someone's presence when it isn't known yet (batched by the app). */
  want?(userId: string): void;
}

const PresenceContext = React.createContext<PresenceSource | null>(null);
export const PresenceProvider = PresenceContext.Provider;

const noop = () => () => {};

/** Someone's presence as you may see it, live. undefined = unknown / no provider. */
export function usePresence(userId: string | null | undefined): PresenceView | undefined {
  const src = React.useContext(PresenceContext);
  React.useEffect(() => {
    if (userId && src?.want && !src.get(userId)) src.want(userId);
  }, [src, userId]);
  return React.useSyncExternalStore(
    src?.subscribe ?? noop,
    () => (userId ? src?.get(userId) : undefined),
    () => undefined,
  );
}

/**
 * Live presence of many people at once (Team status counts). Re-renders when any of them
 * changes; people not known yet are asked for through the app's batched lookup.
 */
export function usePresenceMany(userIds: readonly string[]): Map<string, PresenceView> {
  const src = React.useContext(PresenceContext);
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    if (!src) return;
    if (src.want) for (const id of userIds) if (!src.get(id)) src.want(id);
    return src.subscribe(() => setVersion((v) => v + 1));
  }, [src, userIds]);
  return React.useMemo(() => {
    const m = new Map<string, PresenceView>();
    if (src)
      for (const id of userIds) {
        const v = src.get(id);
        if (v) m.set(id, v);
      }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, userIds, version]);
}

/** The label a badge reads out ("In a call" while Busy in a call). */
export function presenceLabelOf(v: Pick<PresenceView, 'status' | 'inCall'>): string | null {
  if (!v.status) return null;
  return v.inCall && (v.status === 'busy' || v.status === 'available')
    ? 'In a call'
    : PRESENCE_LABEL[v.status];
}

function Glyph({ status }: { status: PresenceStatus }) {
  const stroke = {
    fill: 'none',
    stroke: '#fff',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  switch (status) {
    case 'available':
      return <path d="M4.6 8.3l2.2 2.2 4.6-4.8" {...stroke} />;
    case 'busy':
      return null;
    case 'dnd':
      return <rect x="4" y="7" width="8" height="2" rx="1" fill="#fff" />;
    case 'away':
      return <path d="M8 4.6V8l2.4 1.5" {...stroke} />;
    case 'brb':
      return (
        <path d="M7 4.6L4.8 6.8 7 9 M5 6.8h4.2a2.3 2.3 0 010 4.6H8" {...stroke} strokeWidth={1.7} />
      );
    case 'offline':
      return (
        <path
          d="M5.9 5.9l4.2 4.2 M10.1 5.9l-4.2 4.2"
          {...stroke}
          stroke="currentColor"
          strokeWidth={1.6}
        />
      );
  }
}

const badgeSizes = {
  xs: 'size-2.5',
  sm: 'size-3',
  md: 'size-3.5',
  lg: 'size-4',
  xl: 'size-5',
} as const;

/**
 * The Teams-style presence badge: a small circle with an icon (check, bar, clock, arrow, hollow
 * ring), colour plus shape plus a tooltip, so it never relies on colour alone.
 */
export function PresenceBadge({
  status,
  label,
  size = 'sm',
  className,
}: {
  status: PresenceStatus;
  label?: string | null;
  size?: keyof typeof badgeSizes;
  className?: string;
}) {
  const color = PRESENCE_COLOR[status];
  const text = label ?? PRESENCE_LABEL[status];
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      data-presence={status}
      className={cn('inline-flex shrink-0 rounded-full bg-surface', badgeSizes[size], className)}
    >
      <svg
        viewBox="0 0 16 16"
        className="size-full"
        style={{ color, transition: 'color 300ms ease' }}
      >
        {status === 'offline' ? (
          <circle
            cx="8"
            cy="8"
            r="6.6"
            fill="var(--color-surface, #fff)"
            stroke="currentColor"
            strokeWidth="1.8"
          />
        ) : (
          <circle
            cx="8"
            cy="8"
            r="8"
            fill="currentColor"
            style={{ transition: 'fill 300ms ease' }}
          />
        )}
        <Glyph status={status} />
      </svg>
    </span>
  );
}
