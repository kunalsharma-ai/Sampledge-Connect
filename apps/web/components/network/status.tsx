'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus } from 'lucide-react';
import {
  STATUS_BACKGROUNDS,
  STATUS_PHOTO_SECONDS,
  type NetworkProfile,
  type NetworkStatus,
  type StatusAudience,
} from '@sampledge/contracts';
import { STATUS_FONT_FACES, statusBackgroundCss } from '@sampledge/design-tokens';
import { Avatar, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { toApiUrl } from '@/lib/config';
import { useNet, useStatusFeed } from '@/lib/network';
import { isConnect } from '@/lib/connect-mode';
import { PublicStatuses } from './public-statuses';
import { RingChip, StatusRing, ringLabel } from './status-ring';
import { StatusTimer } from './status-duration';
import { onDemand } from '@/lib/on-demand';

/** Text-status backgrounds as CSS (kept for the public page). */
export const BACKGROUNDS: Record<(typeof STATUS_BACKGROUNDS)[number], string> = Object.fromEntries(
  STATUS_BACKGROUNDS.map((b) => [b, statusBackgroundCss(b)]),
) as Record<(typeof STATUS_BACKGROUNDS)[number], string>;

export const AUDIENCE_LABEL: Record<StatusAudience, string> = {
  public: 'Public',
  connections: 'My connections',
  followers: 'Connections and followers',
  selected: 'Only people I choose',
  lists: 'My groups (e.g. Close friends)',
  except: 'My connections except…',
};
export const AUDIENCE_HINT: Record<StatusAudience, string> = {
  public: 'Everyone on SampConnect, and your public page',
  connections: 'People you’re connected with',
  followers: 'Connections and people who follow you',
  selected: 'Private: only the people you pick',
  lists: 'Private: only members of your groups',
  except: 'Your connections, minus the people you pick',
};

export const fontCss = (f: NetworkStatus['font']) => STATUS_FONT_FACES[f] ?? STATUS_FONT_FACES.sans;
export const fmtTime = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** How long a photo or text status stays up: longer text gets a little longer. */
export const timedMs = (s: NetworkStatus) =>
  s.design
    ? s.design.duration
    : s.kind === 'text'
      ? Math.min(12_000, Math.max(5_000, s.text.length * 60))
      : STATUS_PHOTO_SECONDS * 1000;

/**
 * Text status size: short words big, long ones smaller so they fit without scrolling. Scales
 * down on narrow phones (vw) so nothing runs under the header or the reply bar.
 */
export function statusTextSize(text: string): string {
  const n = text.length;
  if (n <= 40) return 'clamp(24px, 8vw, 34px)';
  if (n <= 100) return 'clamp(20px, 6.4vw, 28px)';
  if (n <= 220) return 'clamp(18px, 5.4vw, 23px)';
  return 'clamp(16px, 4.6vw, 19px)';
}
/** Crisp shadow for words on a picture or gradient (a CSS filter blurs text when drawn). */
export const TEXT_SHADOW = '0 1px 2px rgba(0,0,0,0.45), 0 0 12px rgba(0,0,0,0.18)';
/** How long a video or photo may take to show before we say it couldn't load. */
export const LOAD_TIMEOUT_MS = 30_000;

/** Said before it goes up, so nobody is surprised by who sees it. */
export function audienceSentence(a: StatusAudience, privateAccount: boolean): string {
  if (a === 'public')
    return privateAccount
      ? 'Your account is private, so only your connections and followers will see this status.'
      : 'Your status will be visible to everyone on SampConnect.';
  if (a === 'connections') return 'Your status will only be visible to your accepted connections.';
  if (a === 'followers') return 'Your connections and followers will see this status.';
  if (a === 'except') return 'Your connections will see it, except the people you left out.';
  return 'Only the people you chose will see this status.';
}

export function audienceWords(s: NetworkStatus) {
  // In a panel there are two: everybody, or your connections.
  if (isConnect()) return s.audience === 'public' ? 'Public' : 'Private';
  const d = s.audienceDetail;
  // Someone else's: say what it means for you, never who else is in the audience.
  if (!d)
    return s.private
      ? 'Shared with you privately'
      : s.audience === 'public'
        ? 'Public'
        : 'Connections';
  if (s.audience === 'lists' && d?.listNames.length) return d.listNames.join(', ');
  if (s.audience === 'selected' && d)
    return `${d.userCount} ${d.userCount === 1 ? 'person' : 'people'}`;
  if (s.audience === 'except' && d) return `Connections except ${d.exceptCount}`;
  return AUDIENCE_LABEL[s.audience];
}

/**
 * Open a person's statuses from anywhere (a notification, a chat avatar): the Network home
 * listens and opens its viewer. Pass your own id for "My status".
 */
export interface OpenStatusTarget {
  authorId: string;
  /** When known: open the person who posted this status (falls back to authorId). */
  statusId?: string | null;
  /** Open My status (durations, reminders) instead of the viewer. */
  manage?: boolean;
}
export function openStatus(target: OpenStatusTarget) {
  pendingOpen = target;
  window.dispatchEvent(new CustomEvent('sc:open-status', { detail: target }));
}
let pendingOpen: OpenStatusTarget | null = null;
export function onOpenStatus(fn: (target: OpenStatusTarget) => void): () => void {
  if (pendingOpen) {
    fn(pendingOpen);
    pendingOpen = null;
  }
  const h = (e: Event) => {
    pendingOpen = null;
    fn((e as CustomEvent<OpenStatusTarget>).detail);
  };
  window.addEventListener('sc:open-status', h);
  return () => window.removeEventListener('sc:open-status', h);
}

// ─── Rail ────────────────────────────────────────────────────────────────────

/** The row of status rings: yours first, then people with new statuses, then seen ones. */
export function StatusRail({
  onOpen,
  onCompose,
}: {
  onOpen: (author: string) => void;
  onCompose: () => void;
}) {
  const { data } = useStatusFeed(['statuses', 'connections', 'follows']);
  const { data: me } = useNet<NetworkProfile>('/v1/network/me', ['profile']);
  const { session } = useAuth();
  const mine = data?.mine ?? [];
  const soonest = mine.reduce<NetworkStatus | null>(
    (a, x) => (!a || x.expiresAt < a.expiresAt ? x : a),
    null,
  );
  const myPhoto = me?.avatarUrl ?? session!.user.avatarUrl;
  return (
    <>
      <div className="flex gap-3 overflow-x-auto px-0.5 pb-1 pt-1 scroll-fade-x">
        <div className="flex w-[76px] shrink-0 flex-col items-center gap-1.5">
          <span className="relative">
            <button
              onClick={mine.length ? () => onOpen(session!.user.userId) : onCompose}
              data-ring={
                mine.length ? (mine.some((s) => !s.viewedByMe) ? 'unseen' : 'seen') : 'none'
              }
              className="rounded-full transition-transform hover:scale-105 active:scale-95"
            >
              {/* The name is in words (not aria-label): the avatar initials are decoration. */}
              <span className="sr-only">
                {mine.length ? `My status, ${ringLabel(mine)}` : 'Add a status'}
              </span>
              <span aria-hidden className="contents">
                {mine.length ? (
                  <StatusRing statuses={mine}>
                    <Avatar
                      name={me?.displayName ?? session!.user.displayName}
                      who={me?.userId ?? session!.user.userId}
                      src={myPhoto ? toApiUrl(myPhoto) : null}
                      size="lg"
                    />
                  </StatusRing>
                ) : (
                  <span className="flex rounded-full border-2 border-dashed border-border-strong p-[3px]">
                    <Avatar
                      name={me?.displayName ?? session!.user.displayName}
                      who={me?.userId ?? session!.user.userId}
                      src={myPhoto ? toApiUrl(myPhoto) : null}
                      size="lg"
                    />
                  </span>
                )}
              </span>
            </button>
            <button
              onClick={onCompose}
              aria-label="New status"
              title="New status"
              className="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border-2 border-bg bg-accent text-accent-fg shadow transition-transform hover:scale-110"
            >
              <Plus className="size-3.5" />
            </button>
          </span>
          <span className="w-full truncate text-center text-meta text-text">My status</span>
          {soonest ? (
            // The first of your statuses to disappear: tap to extend, shorten or delete.
            <button
              type="button"
              // In a panel every status stays 24 hours: there is nothing to manage but the status itself.
              onClick={() =>
                isConnect()
                  ? onOpen(session!.user.userId)
                  : openStatus({ authorId: session!.user.userId, manage: true })
              }
              className="-mt-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title={isConnect() ? 'See my status' : 'Manage my statuses'}
            >
              <StatusTimer status={soonest} variant="card" />
            </button>
          ) : null}
        </div>
        <AnimatePresence initial={false}>
          {(data?.people ?? []).map((p) => (
            <motion.button
              layout
              key={p.person.userId}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              onClick={() => onOpen(p.person.userId)}
              aria-label={`${p.person.displayName}, ${ringLabel(p.statuses)}`}
              data-ring={p.unseen ? 'unseen' : 'seen'}
              data-ring-kind={p.ring}
              className="flex w-[76px] shrink-0 flex-col items-center gap-1.5"
            >
              <span className="rounded-full transition-transform hover:scale-105 active:scale-95">
                <StatusRing statuses={p.statuses}>
                  <Avatar
                    name={p.person.displayName}
                    who={p.person.userId}
                    src={p.person.avatarUrl ? toApiUrl(p.person.avatarUrl) : null}
                    size="lg"
                  />
                </StatusRing>
              </span>
              <span
                className={cn(
                  'w-full truncate text-center text-meta',
                  p.unseen ? 'font-semibold text-text' : 'text-text-subtle',
                )}
              >
                {p.person.displayName.split(' ')[0]}
              </span>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
      <PublicStatuses onOpen={onOpen} />
    </>
  );
}

/** Colour key for the rings, so the colours are never the only cue. */
export function StatusRingLegend() {
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Status ring colours">
      {(['image', 'video', 'text', 'audio', 'mixed', 'private'] as const).map((t) => (
        <RingChip key={t} tone={t} />
      ))}
    </div>
  );
}

// ─── Viewer ──────────────────────────────────────────────────────────────────

/** The viewer and the editor bring their code with the first status somebody opens or writes. */
export const StatusViewer = onDemand(
  () => import('./status-view').then((m) => m.StatusViewer),
  (p) => !!p.authorId,
);
export const StatusComposer = onDemand(
  () => import('./status-view').then((m) => m.StatusComposer),
  (p) => p.open,
);
