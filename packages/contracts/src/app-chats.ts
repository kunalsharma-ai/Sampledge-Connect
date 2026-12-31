import type { PartnerProduct } from './partner.js';
import { isPartnerAppKey, partnerApp, partnerApps } from './partner-apps.js';

/**
 * A separate chat for each Samp app (docs/app-chats.md; Kunal, 2026-12-27). Two people of one company can have a
 * chat in SampForce, another in SampBidx and one that stays in SampConnect only. Each is its own conversation with its
 * own history; the apps fold them into one row with a switch.
 */
export interface AppChatRef {
  kind: string;
  /** The app this chat belongs to; absent = SampConnect only. */
  app?: PartnerProduct | null;
  /** Direct chats: the apps both people have an account in. */
  sharedApps?: readonly PartnerProduct[];
}

/**
 * Whether SampConnect opened inside `via` leaves this chat out. Inside an app its own chats show, never another app's.
 * A SampConnect-only chat stays out too when the two people share an app; when they share none it shows, because it is
 * the only way colleagues in different apps can write to each other (docs/company-chat.md).
 */
export function hiddenInApp(via: PartnerProduct, c: AppChatRef): boolean {
  if (c.app) return c.app !== via;
  return c.kind === 'dm' && !!c.sharedApps?.length;
}

/** An app's key, or `sc` = the SampConnect-only chat. */
export type AppChatSide = string;
export const appChatSide = (c: Pick<AppChatRef, 'app'>): AppChatSide => c.app ?? 'sc';

/**
 * The sides the switch of a direct chat offers, in a fixed order: SampConnect, then the apps both people use, then any
 * app that already has a chat between them (its history stays reachable after someone leaves the app).
 */
export function appChatSides(
  sharedApps: readonly PartnerProduct[],
  existing: readonly (PartnerProduct | null | undefined)[],
): AppChatSide[] {
  const apps = new Set<PartnerProduct>(sharedApps);
  for (const a of existing) if (a) apps.add(a);
  const order = partnerApps().map((a) => a.key);
  // An app this device has not heard of yet comes last.
  const known = order.filter((a) => apps.has(a));
  return ['sc', ...known, ...[...apps].filter((a) => !order.includes(a)).sort()];
}

/** Or `social`: the Social side of a chat, which lives in the linked Network account (docs/messaging.md). */
export type ChatSide = string;
export const isAppChatSide = (v: unknown): v is AppChatSide => v === 'sc' || isPartnerAppKey(v);

/**
 * The colours a chat takes for the side it is on (start and end of the gradient), the same on web and phone. White text
 * passes WCAG AA on both ends.
 */
export const chatSideColors = (side: ChatSide): readonly [string, string] =>
  side === 'sc'
    ? ['#0b7a5a', '#0a6249']
    : side === 'social'
      ? ['#7c3aed', '#db2777']
      : partnerApp(side).colors;
export const chatSideName = (side: ChatSide): string =>
  side === 'sc' ? 'SampConnect' : side === 'social' ? 'Social' : partnerApp(side).name;

/** Played when a person switches the chat to this side (switchSound in notification-prefs.ts says when it may). */
export const chatSideSound = (side: ChatSide): string =>
  side === 'sc' ? 'app-home' : side === 'social' ? 'switch-connect' : partnerApp(side).sound;

export interface SideChat {
  app?: PartnerProduct | null;
  sharedApps?: readonly PartnerProduct[];
  unread: number;
  lastMessageAt: string | null;
}

/**
 * Which of a person's chats a tap on their row opens: one with something unread (the newest), else the side it was left
 * on, else the newest. An empty chat of an app the two don't share is never opened: nobody can write there.
 */
export function pickSideChat<T extends SideChat>(
  all: readonly T[],
  left: AppChatSide | null,
): T | null {
  const chats = all.filter(
    (c) => !c.app || c.lastMessageAt || !c.sharedApps || c.sharedApps.includes(c.app),
  );
  const newest = (xs: readonly T[]) =>
    xs.reduce<T | null>(
      (best, x) => (!best || (x.lastMessageAt ?? '') > (best.lastMessageAt ?? '') ? x : best),
      null,
    );
  return (
    newest(chats.filter((c) => c.unread > 0)) ??
    chats.find((c) => left !== null && appChatSide(c) === left) ??
    newest(chats)
  );
}
