'use client';
import * as React from 'react';
import {
  colleagueKey,
  type ChatMode,
  type Conversation,
  type SocialSideStatus,
} from '@sampledge/contracts';
import { useAccountEntry, type AccountEntry } from './accounts';

/**
 * Work and Social mode of a chat (docs/messaging.md). The Work side is a chat of the work
 * account, the Social side one of the linked SampConnect Network account; this finds the pair.
 */
export interface ChatSides {
  mode: ChatMode;
  /** Both sides can be opened: show the toggle. False = a Social-only chat (just say so). */
  canSwitch: boolean;
  work: Conversation | null;
  social: Conversation | null;
  /** The colleague's work user id (direct chats). */
  workUserId: string | null;
  /** Unread messages waiting on each side. */
  unread: Record<ChatMode, number>;
}

/** Group answers (GET /v1/network/social-side/:id), kept for a few minutes per group. */
const STATUS_TTL = 5 * 60_000;
const statuses = new Map<string, { at: number; value: SocialSideStatus }>();
/** Your connections changed: ask again. */
export const forgetSocialStatuses = () => statuses.clear();

function useGroupStatus(id: string | null, network: AccountEntry | null) {
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  const call = network?.call;
  React.useEffect(() => {
    if (!id || !call) return;
    const known = statuses.get(id);
    if (known && Date.now() - known.at < STATUS_TTL) return;
    let gone = false;
    void call<SocialSideStatus>('GET', `/v1/network/social-side/${encodeURIComponent(id)}`)
      .then((value) => {
        statuses.set(id, { at: Date.now(), value });
        if (!gone) bump();
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [id, call]);
  return id ? (statuses.get(id)?.value ?? null) : null;
}

export function useChatSides(
  c: Conversation | null | undefined,
  space: 'work' | 'network',
  me: string,
  dual: boolean,
): ChatSides | null {
  const network = useAccountEntry(dual ? 'network' : null);
  const work = useAccountEntry(dual ? 'work' : null);
  const group = c?.kind === 'group' && !c.gameRoomId;
  const direct = c?.kind === 'dm';
  const socialGroup =
    space === 'work' && group && c
      ? (network?.conversations.find((x) => x.socialOf?.conversationId === c.conversationId) ??
        null)
      : null;
  const status = useGroupStatus(
    space === 'work' && group && c && !socialGroup ? c.conversationId : null,
    network,
  );

  return React.useMemo(() => {
    if (!c || (!group && !direct)) return null;
    const countOf = (e: AccountEntry | null, x: Conversation | null) =>
      x ? (e?.unread.get(x.conversationId) ?? 0) : 0;
    const socialDmWith = (workUserId: string) =>
      network?.conversations.find(
        (x) =>
          colleagueKey(
            {
              space: 'network',
              conversationId: x.conversationId,
              kind: x.kind,
              memberIds: x.memberIds,
              me: network.me,
            },
            network.colleagues,
          ) === workUserId,
      ) ?? null;

    if (space === 'work') {
      if (!network) return null;
      const workUserId = direct ? (c.memberIds.find((id) => id !== me) ?? null) : null;
      const social = direct ? (workUserId ? socialDmWith(workUserId) : null) : socialGroup;
      const open = direct
        ? (!!workUserId && network.connected.has(workUserId)) || !!social?.lastMessageAt
        : !!social || !!status?.available;
      if (!open) return null;
      return {
        mode: 'work',
        canSwitch: true,
        work: c,
        social,
        workUserId,
        unread: { work: 0, social: countOf(network, social) },
      };
    }

    const peer = direct ? c.memberIds.find((id) => id !== me) : undefined;
    const workUserId = peer ? (network?.colleagues.get(peer) ?? null) : null;
    const workChat = direct
      ? workUserId
        ? (work?.conversations.find(
            (x) => x.kind === 'dm' && x.memberIds.includes(workUserId) && !x.archivedAt,
          ) ?? null)
        : null
      : c.socialOf
        ? (work?.conversations.find((x) => x.conversationId === c.socialOf!.conversationId) ?? null)
        : null;
    return {
      mode: 'social',
      canSwitch: !!work && (direct ? !!workUserId : !!workChat),
      work: workChat,
      social: c,
      workUserId,
      unread: { work: countOf(work, workChat), social: 0 },
    };
  }, [c, group, direct, space, me, network, work, socialGroup, status]);
}

/**
 * The side a chat was last left on, on this device: its row in the list opens there again.
 * Keyed by the work chat; only Social is remembered (Work is the default).
 */
const MODE_KEY = 'sampconnect.chatModes';
function readModes(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(MODE_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
export const lastModeOf = (workConversationId: string): ChatMode =>
  readModes().includes(workConversationId) ? 'social' : 'work';
export function rememberMode(workConversationId: string, mode: ChatMode) {
  const rest = readModes().filter((id) => id !== workConversationId);
  try {
    localStorage.setItem(
      MODE_KEY,
      JSON.stringify(mode === 'social' ? [workConversationId, ...rest].slice(0, 200) : rest),
    );
  } catch {
    /* storage blocked: rows open on Work */
  }
}
