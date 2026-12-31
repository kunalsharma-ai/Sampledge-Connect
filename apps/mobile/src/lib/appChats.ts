import {
  appChatSide,
  appChatSides,
  chatSideColors,
  chatSideName,
  isAppChatSide,
  pickSideChat,
  type AppChatSide,
  type ChatSide,
  type PartnerProduct,
} from '@sampledge/contracts';
import Storage from 'expo-sqlite/kv-store';

/**
 * A separate chat for each Samp app (docs/app-chats.md): the same person can have one in SampConnect only and one in
 * each app you both have an account in. The list folds them into one row; the switch in the chat moves between them.
 */
export interface AppChat {
  conversationId: string;
  kind: string;
  memberIds: readonly string[];
  archivedAt?: string | null;
  lastMessageAt: string | null;
  unread: number;
  app?: PartnerProduct | null;
  sharedApps?: readonly PartnerProduct[];
}

/** The app fields of a chat kept on this phone. */
interface Kept extends Omit<AppChat, 'app' | 'sharedApps'> {
  group?: { app?: PartnerProduct | null; sharedApps?: PartnerProduct[] } | null;
}
export const appChatOf = (c: Kept): AppChat => ({
  conversationId: c.conversationId,
  kind: c.kind,
  memberIds: c.memberIds,
  archivedAt: c.archivedAt,
  lastMessageAt: c.lastMessageAt,
  unread: c.unread,
  app: c.group?.app ?? null,
  sharedApps: c.group?.sharedApps,
});

export const sideName = chatSideName;
export const sideColors = chatSideColors;
/** For the one-line message box: a long app name is cut, so the hint never runs into a second line. */
export const shortSideName = (side: ChatSide): string => {
  const name = sideName(side);
  return name.length > 14 ? `${name.slice(0, 12).trimEnd()}…` : name;
};

const between = (chats: readonly AppChat[], peer: string) =>
  chats.filter(
    (c) =>
      c.kind === 'dm' && c.memberIds.includes(peer) && c.memberIds.length === 2 && !c.archivedAt,
  );

export interface SideTab {
  id: ChatSide;
  conversationId: string | null;
  unread: number;
}
/** The tabs of the switch with one person (without Social); empty when you share none. */
export function sideTabs(chats: readonly AppChat[], peer: string): SideTab[] {
  const mine = between(chats, peer);
  const shared = [...new Set(mine.flatMap((c) => c.sharedApps ?? []))];
  const sides = appChatSides(
    shared,
    // An older chat of an app you no longer share stays to read; an empty one is not offered.
    mine.filter((c) => c.lastMessageAt).map((c) => c.app),
  );
  if (sides.length < 2) return [];
  return sides.map((id) => {
    const c = mine.find((x) => appChatSide(x) === id);
    return { id, conversationId: c?.conversationId ?? null, unread: c?.unread ?? 0 };
  });
}

/** The chat a tap on someone opens: something unread, else the side you left, else the newest. */
export const chatWith = (chats: readonly Kept[], peer: string): string | undefined =>
  pickSideChat(between(chats.map(appChatOf), peer), lastSideOf(peer))?.conversationId;

const KEY = 'sampconnect.chatSides';
let sides: Record<string, string> | null = null;
function read(): Record<string, string> {
  if (sides) return sides;
  try {
    const v: unknown = JSON.parse(Storage.getItemSync(KEY) ?? '{}');
    sides = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    sides = {};
  }
  return sides;
}
/** The side each person's chat was last left on, on this phone. */
export function lastSideOf(peer: string): AppChatSide | null {
  const v = read()[peer];
  return isAppChatSide(v) ? v : null;
}
export function rememberSide(peer: string, side: AppChatSide) {
  const { [peer]: _old, ...rest } = read();
  sides = Object.fromEntries([[peer, side], ...Object.entries(rest).slice(0, 199)]);
  void Storage.setItem(KEY, JSON.stringify(sides)).catch(() => undefined);
}
