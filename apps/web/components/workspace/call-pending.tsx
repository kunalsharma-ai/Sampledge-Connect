'use client';
import * as React from 'react';
import { PhoneOff } from 'lucide-react';
import type { Conversation } from '@sampledge/contracts';
import { Avatar } from '@sampledge/ui';
import { useCalls } from '@/lib/calls';
import { useAnnounceCallScreen } from '@/lib/call-screen';
import type { DirectoryEntry } from '@/lib/engine';
import { avatarOf, conversationTitle, nameOf } from './helpers';

/**
 * The moment between pressing Call or Accept and the call screen opening: shown at once, so
 * the press visibly did something, with a hang-up button that works straight away.
 */
export function PendingCallScreen({
  conversations,
  me,
  directory,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
}) {
  const calls = useCalls();
  const p = calls.inCall ? null : calls.pending;
  useAnnounceCallScreen(!!p);
  if (!p) return null;
  const conv = conversations.find((c) => c.conversationId === p.conversationId);
  const peer =
    p.callerId ?? (conv?.kind === 'dm' ? conv.memberIds.find((id) => id !== me) : undefined);
  const name =
    peer && directory.has(peer)
      ? nameOf(peer, directory)
      : (p.callerName ?? (conv ? conversationTitle(conv, me, directory) : 'Call'));
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${p.kind === 'start' ? 'Calling' : 'Answering'} ${name}`}
      data-call-surface
      data-no-profile
      data-account-overlay="interactive"
      data-testid="call-pending"
      className="pointer-events-auto fixed inset-0 z-[90] flex flex-col items-center justify-center gap-5 bg-[radial-gradient(ellipse_at_top,#0b3b35,#070b14_70%)] px-6 text-white"
    >
      <div className="grid size-40 place-items-center rounded-full ring-4 ring-white/15">
        <Avatar
          name={name}
          src={peer ? avatarOf(peer, directory) : null}
          size="lg"
          className="scale-[2.8]"
        />
      </div>
      <p className="mt-4 max-w-[90vw] truncate font-display text-h1">{name}</p>
      <p className="text-body text-white/75" role="status">
        {p.kind === 'start' ? 'Calling…' : 'Connecting…'}
      </p>
      <button
        type="button"
        onClick={calls.cancelPending}
        aria-label={p.kind === 'start' ? 'Cancel call' : 'Hang up'}
        data-shortcut="call.leave"
        className="mt-8 grid size-[72px] place-items-center rounded-full bg-[#EF4444] shadow-[0_10px_40px_rgba(239,68,68,0.45)] outline-none ring-white/60 transition-colors hover:bg-[#DC2626] focus-visible:ring-4"
      >
        <PhoneOff className="size-7" />
      </button>
    </div>
  );
}
