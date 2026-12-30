'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import { motion, useReducedMotion } from 'motion/react';
import { BellOff, Clock, Play, X } from 'lucide-react';
import type { NotificationLook } from '@sampledge/contracts';
import { Avatar, Button, useToast } from '@sampledge/ui';
import { liveError, useLiveApi } from '@/lib/live';
import { LiveBadge } from '../live/live-ui';
import { lookScale } from './popup';

/** What a pop-up needs to become the "somebody is live" card. */
export interface LiveAlertData {
  kind: string;
  liveId: string;
  hostId: string | null;
  name: string;
  title: string;
}
/** Only while there is something to join. */
export const LIVE_JOIN_KINDS = new Set([
  'live_started',
  'live_invite',
  'live_guest_invite',
  'live_watch_accepted',
]);

export function liveAlertOf(
  target: Record<string, unknown>,
  name: string,
  title: string,
): LiveAlertData | undefined {
  const { kind, liveId, actorId } = target;
  if (typeof kind !== 'string' || typeof liveId !== 'string' || !LIVE_JOIN_KINDS.has(kind)) return;
  return { kind, liveId, hostId: typeof actorId === 'string' ? actorId : null, name, title };
}

const SAYS: Record<string, string> = {
  live_started: 'is live now',
  live_invite: 'invites you to watch',
  live_guest_invite: 'wants you on screen',
  live_watch_accepted: 'let you in',
};

/** Somebody went live: their face, what it is about, and one button to be there. */
export function LiveAlert({
  live,
  avatar,
  look,
  durationMs,
  paused,
  mayQuiet,
  onPause,
  onOpen,
  onClose,
}: {
  live: LiveAlertData;
  avatar: string | null;
  look: NotificationLook;
  durationMs: number | null;
  paused: boolean;
  /** This account can switch the alerts of one broadcaster off. */
  mayQuiet: boolean;
  onPause: (v: boolean) => void;
  onOpen: () => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const api = useLiveApi();
  const { toast } = useToast();
  const scale = lookScale(look) / 100;
  const quiet = () => {
    onClose();
    void api
      .req('PUT', `/creators/${live.hostId}/bell`, { bell: 'off' })
      .then(() =>
        toast({
          title: `You won’t hear when ${live.name} goes live`,
          description: inConnect('Change it on their page in Vibe Live.'),
          tone: 'success',
        }),
      )
      .catch((e) => toast({ title: liveError(e), tone: 'danger' }));
  };
  return (
    <motion.div
      layout={!reduce}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      onMouseEnter={() => onPause(true)}
      onMouseLeave={() => onPause(false)}
      style={{ zoom: scale, width: `${100 / scale}%` }}
      className="pointer-events-auto relative overflow-hidden rounded-3xl bg-[linear-gradient(135deg,#3b0d63,#8d1552_60%,#a83a12)] text-white shadow-2xl ring-1 ring-white/20"
      data-testid="live-alert"
      data-kind={live.kind}
    >
      <span
        aria-hidden
        className="absolute -end-10 -top-16 size-44 rounded-full bg-white/10 blur-2xl"
      />
      <button
        type="button"
        onClick={onOpen}
        className="relative flex w-full items-center gap-4 p-4 pe-10 text-start focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
      >
        <span className="relative shrink-0">
          <span className="sc-live-ring absolute inset-0 rounded-full border-2 border-white/80" />
          <span className="block rounded-full bg-gradient-to-br from-[#FFC371] to-[#FF5F6D] p-[3px]">
            <Avatar name={live.name} who={live.hostId} src={avatar} size="lg" profile={false} />
          </span>
          <LiveBadge className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 text-[10px] ring-2 ring-[#5a1160]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] leading-snug">
            <b>{live.name}</b> {SAYS[live.kind]}
          </span>
          {live.title ? (
            <span className="mt-0.5 line-clamp-2 block text-[13px] text-white/90">
              {live.title}
            </span>
          ) : null}
        </span>
      </button>
      <div className="relative flex items-center gap-2 px-4 pb-4">
        <Button
          size="sm"
          onClick={onOpen}
          className="flex-1 bg-white text-[#7a1145] hover:bg-white/90"
          data-testid="live-alert-join"
        >
          <Play className="fill-current" /> Join live
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={onClose}
          className="text-white hover:bg-white/15 hover:text-white"
        >
          <Clock /> Later
        </Button>
        {mayQuiet && live.hostId && live.kind === 'live_started' ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={quiet}
            aria-label={`Don’t tell me when ${live.name} goes live`}
            title={`Don’t tell me when ${live.name} goes live`}
            className="text-white hover:bg-white/15 hover:text-white"
          >
            <BellOff />
          </Button>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onClose}
        className="absolute end-2.5 top-2.5 rounded-full p-1.5 text-white/85 hover:bg-white/15 hover:text-white"
      >
        <X className="size-4" aria-hidden />
      </button>
      {durationMs ? (
        <span
          aria-hidden
          className="absolute bottom-0 left-0 h-[3px] w-full origin-left bg-white/80"
          style={{
            animation: `sc-popup-progress ${durationMs}ms linear forwards`,
            animationPlayState: paused ? 'paused' : 'running',
          }}
        />
      ) : null}
    </motion.div>
  );
}
