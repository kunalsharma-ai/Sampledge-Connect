import type { PartnerProduct } from './partner.js';

/**
 * A separate chat for each Samp app (docs/app-chats.md; Kunal, 2026-12-27). Two people of one company can have a
 * chat in SampForce, another in SampBidx and one that stays in SampConnect only. Each is its own conversation with its
 * own history; the apps fold them into one row with a switch.
 */
export interface AppChatRef {
  kind: string;
  /** The app this chat belongs to; absent = SampConnect only. */
  app?: PartnerProduct | null;
  /** Direct chats: the apps both people use. */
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

/** `sc` = the SampConnect-only chat. */
export type AppChatSide = PartnerProduct | 'sc';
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
  const order: readonly PartnerProduct[] = ['sampforce', 'sampcrew', 'sampbidx', 'samptrek'];
  return ['sc', ...order.filter((a) => apps.has(a))];
}

/** The switch also has the Social side of a chat, which lives in the linked Network account (docs/messaging.md). */
export type ChatSide = AppChatSide | 'social';

/**
 * The colours a chat takes for the side it is on (start and end of the gradient), the same on web and phone. White text
 * passes WCAG AA on both ends.
 */
export const CHAT_SIDE_COLORS: Record<ChatSide, readonly [string, string]> = {
  sc: ['#0b7a5a', '#0a6249'],
  sampforce: ['#d92d20', '#a3180f'],
  sampcrew: ['#7e22ce', '#5b21b6'],
  sampbidx: ['#c2500a', '#96390a'],
  samptrek: ['#b026c9', '#7e1b9c'],
  social: ['#7c3aed', '#db2777'],
};

export interface SideChat {
  app?: PartnerProduct | null;
  unread: number;
  lastMessageAt: string | null;
}

/**
 * Which of a person's chats a tap on their row opens: one with something unread (the newest), else the side it was left
 * on, else the newest.
 */
export function pickSideChat<T extends SideChat>(
  chats: readonly T[],
  left: AppChatSide | null,
): T | null {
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
