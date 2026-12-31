'use client';
import * as React from 'react';
import { motion } from 'motion/react';
import { Phone, Video } from 'lucide-react';
import { type Call, type Conversation } from '@sampledge/contracts';
import { Avatar, Button, Tooltip } from '@sampledge/ui';
import { useCalls } from '@/lib/calls';
import type { DirectoryEntry } from '@/lib/engine';
import { avatarOf, nameOf } from './helpers';
import { ShortcutHint } from '../shortcuts/keys';
import { useCallChoices } from '@/lib/features';

const iconBtn =
  'rounded-sm p-1.5 text-text-muted transition-colors hover:bg-surface-raised hover:text-text disabled:pointer-events-none disabled:opacity-40';

/** Voice and video buttons for the conversation header. */
export function CallButtons({
  conversation,
  offline,
  readOnly,
}: {
  conversation: Conversation;
  offline: boolean;
  readOnly: boolean;
}) {
  const calls = useCalls();
  const can = useCallChoices(conversation.memberIds.length > 2);
  const enabled = calls.config?.enabled ?? false;
  const inThis = calls.inCall?.conversationId === conversation.conversationId;
  const reason = !calls.config
    ? 'Checking call setup…'
    : !enabled
      ? 'Calls aren’t set up on this server yet. An admin needs to configure the media server.'
      : offline
        ? 'Calls need a connection'
        : readOnly
          ? 'Join this conversation to call'
          : null;
  const disabled = !!reason || inThis;
  return (
    <div className="flex items-center gap-0.5">
      {can.voice ? (
        <Tooltip
          content={reason ?? <ShortcutHint label="Start a voice call" id="chat.voice" />}
          side="bottom"
        >
          <span>
            <button
              className={iconBtn}
              aria-label="Start a voice call"
              data-shortcut="chat.voice"
              disabled={disabled}
              onClick={() => void calls.start(conversation.conversationId, 'audio')}
            >
              <Phone className="size-4" />
            </button>
          </span>
        </Tooltip>
      ) : null}
      {can.video ? (
        <Tooltip
          content={reason ?? <ShortcutHint label="Start a video call" id="chat.video" />}
          side="bottom"
        >
          <span>
            <button
              className={iconBtn}
              aria-label="Start a video call"
              data-shortcut="chat.video"
              disabled={disabled}
              onClick={() => void calls.start(conversation.conversationId, 'video')}
            >
              <Video className="size-4" />
            </button>
          </span>
        </Tooltip>
      ) : null}
    </div>
  );
}

export function joinedOf(call: Call) {
  return call.participants.filter((p) => p.state === 'joined');
}

/** "Call in progress" strip under the header when you're not in the conversation's live call. */
export function LiveCallBanner({
  conversation,
  directory,
  offline,
}: {
  conversation: Conversation;
  directory: Map<string, DirectoryEntry>;
  offline: boolean;
}) {
  const calls = useCalls();
  const call = calls.live.get(conversation.conversationId);
  if (!call || calls.inCall?.callId === call.callId) return null;
  const joined = joinedOf(call);
  return (
    <div className="flex items-center gap-3 border-b border-success/25 bg-success/10 px-4 py-2 sm:px-6">
      <span className="relative flex size-2.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex size-2.5 rounded-full bg-success" />
      </span>
      <div className="flex -space-x-2">
        {joined.slice(0, 4).map((p) => (
          <Avatar
            key={p.userId}
            name={nameOf(p.userId, directory)}
            src={avatarOf(p.userId, directory)}
            size="xs"
            className="ring-2 ring-bg rounded-full"
            userId={p.userId}
          />
        ))}
      </div>
      <p className="min-w-0 flex-1 truncate text-label text-text">
        {call.media === 'video' ? 'Video' : 'Voice'} call in progress
        <span className="font-normal text-text-muted">
          {' '}
          · {joined.length} {joined.length === 1 ? 'person' : 'people'}
        </span>
      </p>
      <Button
        size="sm"
        onClick={() => void calls.join(call.callId)}
        disabled={offline}
        className="bg-success text-bg hover:bg-success/90"
      >
        {call.media === 'video' ? <Video /> : <Phone />} Join
      </Button>
    </div>
  );
}
