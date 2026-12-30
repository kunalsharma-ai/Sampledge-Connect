import { createHmac, randomBytes } from 'node:crypto';
import {
  isAccount,
  madeUpPlayer,
  type PlayerAvatar,
  type RoomMatchView,
  type RoomView,
} from '@sampledge/contracts';
import type { AppConfig } from '../config/config.js';
import type { GameRoomDoc } from '../database/documents.js';

/** Without a configured secret: one for this process, so every part of it makes the same ids. */
const RANDOM = randomBytes(32);
/** Where the ids made up for one viewer lead, for as long as they can be used. */
export const maskKey = (tenantId: string, userId: string) => `rankid:${tenantId}:${userId}`;
export const MASK_TTL_S = 2 * 86_400;
export const isMaskId = (id: string) => /^p[a-f0-9]{31}$/.test(id);

/**
 * Hides who people are from players who don't know them (docs/multiplayer.md → What strangers
 * see). Instead of the account's id a player gets an id that only means this person to them: it
 * opens no profile, and two players can't find out that they met the same person.
 */
export class PlayerMask {
  private readonly secret: Buffer;
  constructor(cfg: AppConfig) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('game-player-ids').digest()
      : RANDOM;
  }

  /** What `viewer` gets instead of `other`'s id. */
  id(viewer: string, other: string): string {
    return `p${createHmac('sha256', this.secret).update(`${viewer}|${other}`).digest('hex').slice(0, 31)}`;
  }

  /** The player name and avatar of somebody who chose none. */
  madeUp(userId: string): { name: string; avatar: PlayerAvatar } {
    const h = createHmac('sha256', this.secret).update(`name|${userId}`).digest();
    return madeUpPlayer(h.readUInt32BE(0));
  }

  /** The people in the room this viewer doesn't know. */
  strangers(doc: GameRoomDoc, viewer: string): string[] {
    if (!doc.match) return [];
    const known = new Set(
      doc.match.known.flatMap(([a, b]) => (a === viewer ? [b] : b === viewer ? [a] : [])),
    );
    return doc.members
      .filter((m) => isAccount(m) && m.userId !== viewer && !known.has(m.userId))
      .map((m) => m.userId);
  }

  /** The person behind an id from this viewer's view of the room, or null. */
  real(doc: GameRoomDoc, viewer: string, id: string): string | null {
    const strangers = this.strangers(doc, viewer);
    if (doc.members.some((m) => m.userId === id)) return strangers.includes(id) ? null : id;
    return strangers.find((u) => this.id(viewer, u) === id) ?? null;
  }

  view(doc: GameRoomDoc, viewer: string, v: RoomView): RoomView {
    const m = doc.match;
    if (!m) return v;
    const strangers = this.strangers(doc, viewer);
    const seated = doc.members.some((x) => x.userId === viewer && x.status === 'joined');
    const other = doc.seats.length === 2 ? doc.seats.find((u) => u !== viewer) : undefined;
    const match: RoomMatchView = {
      source: m.source,
      code: seated && doc.status === 'lobby' ? m.code : null,
      listed: m.listed,
      rated: m.rated,
      // Only who is in it: somebody who came too late for the last place left their name here.
      players: Object.fromEntries(
        Object.entries(m.players).filter(([u]) => doc.members.some((x) => x.userId === u)),
      ),
      chat: m.chat,
      again: m.again,
      // Never says that only the other one asked.
      connect:
        !seated || !other || m.source === 'invite'
          ? null
          : m.connect.includes(viewer) && m.connect.includes(other)
            ? 'both'
            : !strangers.includes(other)
              ? null
              : m.connect.includes(viewer)
                ? 'mine'
                : 'none',
      nextRoomId: m.nextRoomId,
      turnAt: doc.status === 'active' ? (doc.turnAt ?? null) : null,
    };
    const out: RoomView = {
      ...v,
      match,
      members: v.members.map((x) =>
        strangers.includes(x.userId)
          ? { ...x, kind: 'player', name: m.players[x.userId]?.name ?? 'Player' }
          : x,
      ),
    };
    if (!strangers.length) return out;
    let text = JSON.stringify(out);
    for (const u of strangers) text = text.replaceAll(u, this.id(viewer, u));
    return JSON.parse(text) as RoomView;
  }
}
