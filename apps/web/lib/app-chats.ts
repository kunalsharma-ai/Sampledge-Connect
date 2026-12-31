'use client';
import * as React from 'react';
import {
  appChatSide,
  appChatSides,
  chatSideColors,
  chatSideName,
  isAppChatSide,
  partnerAppName,
  type AppChatSide,
  type ChatSide,
  type Conversation,
  type PartnerProduct,
} from '@sampledge/contracts';
import { useAccountEntry } from './accounts';
import { useViaApp } from './company-apps';
import { embedded } from './embed';
import { usePartnerApps } from './partner-apps';
import type { ChatSides } from './social-side';

/**
 * The app switch of a direct chat (docs/app-chats.md): one person, a separate chat in SampConnect, in each Samp app you
 * both have an account in, and on the Social side.
 */
export interface DockTab {
  id: ChatSide;
  /** The chat of that side; null until it is first opened. */
  conversation: Conversation | null;
  unread: number;
}
export interface AppDock {
  /** Stays the same while you switch between the sides. */
  personKey: string;
  current: ChatSide;
  tabs: DockTab[];
  /** The apps you both have an account in. */
  shared: readonly PartnerProduct[];
  /** The colleague's work user id. */
  peer: string;
}

export const sideName = chatSideName;

/** "Meera Shah · SampForce": who, and which app's chat it is. */
export const withApp = (name: string, app: PartnerProduct | null | undefined): string =>
  app ? `${name} · ${partnerAppName(app)}` : name;

/** The two colours of a side as CSS variables (`.sc-side` in globals.css reads them). */
export const sideVars = (side: ChatSide): React.CSSProperties =>
  ({
    '--sc-side': chatSideColors(side)[0],
    '--sc-side-2': chatSideColors(side)[1],
  }) as React.CSSProperties;

export function useAppDock(
  active: Conversation | null | undefined,
  sides: ChatSides | null,
  space: 'work' | 'network',
  me: string,
  conversations: Conversation[] | undefined,
  unread: Map<string, number>,
): AppDock | null {
  const work = useAccountEntry(space === 'network' ? 'work' : null);
  const via = useViaApp();
  // A new app, or a new order of them, changes the switch at once.
  const samps = usePartnerApps();
  return React.useMemo(() => {
    // Opened inside an app, SampConnect shows that app's chats only: there is nothing to switch.
    if (!active || active.kind !== 'dm' || via || embedded()) return null;
    const peer =
      space === 'work' ? active.memberIds.find((id) => id !== me) : (sides?.workUserId ?? null);
    if (!peer) return null;
    const chats = ((space === 'work' ? conversations : work?.conversations) ?? []).filter(
      (c) => c.kind === 'dm' && c.memberIds.includes(peer) && !c.archivedAt,
    );
    const counts = space === 'work' ? unread : (work?.unread ?? new Map<string, number>());
    const shared = [...new Set(chats.flatMap((c) => c.sharedApps ?? []))];
    const apps = appChatSides(
      shared,
      // An older chat of an app you no longer share stays to read; an empty one is not offered.
      chats.filter((c) => c.lastMessageAt || c === active).map((c) => c.app),
    );
    if (apps.length < 2) return null;
    const tabs: DockTab[] = apps.map((id) => {
      const c = chats.find((x) => appChatSide(x) === id) ?? null;
      return {
        id,
        conversation: c,
        unread: c ? (counts.get(c.conversationId) ?? 0) : 0,
      };
    });
    if (sides?.canSwitch)
      tabs.push({ id: 'social', conversation: sides.social, unread: sides.unread.social });
    const current: ChatSide = space === 'network' ? 'social' : appChatSide(active);
    for (const t of tabs) if (t.id === current) t.unread = 0;
    return { personKey: `person:${peer}`, current, tabs, shared, peer };
  }, [active, sides, space, me, conversations, unread, work, via, samps]);
}

/** The side each person's chat was last left on, on this device. */
const SIDE_KEY = 'sampconnect.chatSides';
function readSides(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SIDE_KEY) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
export const lastSideOf = (peer: string): AppChatSide | null => {
  const v = readSides()[peer];
  return isAppChatSide(v) ? v : null;
};
export function rememberSide(peer: string, side: AppChatSide) {
  const { [peer]: _old, ...rest } = readSides();
  try {
    localStorage.setItem(
      SIDE_KEY,
      JSON.stringify(Object.fromEntries([[peer, side], ...Object.entries(rest).slice(0, 199)])),
    );
  } catch {
    /* storage blocked: rows open on their newest chat */
  }
}
