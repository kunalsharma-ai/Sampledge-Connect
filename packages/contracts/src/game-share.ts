/**
 * Sharing scores and achievements outside SampConnect (docs/game-sharing.md). The person picks
 * something from their own verified record, the server builds the card, and the link shows that
 * card and nothing else: a player name if they want one, never a workspace, email, photo or
 * who they played.
 */
import { z } from 'zod';

export const GAME_SHARE_KINDS = [
  'result',
  'achievement',
  'streak',
  'rank',
  'record',
  'certificate',
  'player',
] as const;
export type GameShareKind = (typeof GAME_SHARE_KINDS)[number];

export const CreateGameShareRequestSchema = z.object({
  kind: z.enum(GAME_SHARE_KINDS),
  /**
   * result: a finished game (its history, solo session or room id). achievement: its id.
   * certificate: a game you have won. The others are about you and need nothing.
   */
  ref: z.string().trim().min(1).max(80).nullish(),
  /** Show your player name (gaming name, or first name). Off = "A SampConnect player". */
  showName: z.boolean().default(true),
});
export type CreateGameShareRequest = z.input<typeof CreateGameShareRequestSchema>;

/** What anyone with the link sees. */
export interface GameShareCard {
  kind: GameShareKind;
  /** null = shared without a name. */
  name: string | null;
  emoji: string;
  title: string;
  /** The big line: "Won with 1,240 points", "7 days in a row". */
  headline: string;
  detail: string;
  facts: { label: string; value: string }[];
  colors: [string, string];
  /** When it was earned (ISO day). */
  on: string;
}
export interface GameShare {
  code: string;
  url: string;
  /** The picture of the card (PNG, 1200 × 630). */
  picture: string;
  /** Ready to post. */
  text: string;
  card: GameShareCard;
  createdAt: string;
}

export const ANON_PLAYER = 'A SampConnect player';
export const GAME_SHARE_CODE = /^[A-Za-z0-9_-]{16}$/;
/** Links kept per person; older ones make room. */
export const GAME_SHARES_MAX = 100;

const lead: Record<GameShareKind, (c: GameShareCard) => string> = {
  result: (c) => `${c.emoji} ${c.title}: ${c.headline}!`,
  achievement: (c) => `${c.emoji} I earned the “${c.title}” badge!`,
  streak: (c) => `${c.emoji} ${c.headline} on SampConnect Games!`,
  rank: (c) => `${c.emoji} ${c.headline} on this week’s games leaderboard!`,
  record: (c) => `${c.emoji} My games record: ${c.headline}.`,
  player: (c) => `${c.emoji} My player card on SampConnect: ${c.headline}.`,
  certificate: (c) => `${c.emoji} I earned a ${c.title} certificate: ${c.headline}!`,
};
/** The words that go with the link. */
export const gameShareText = (c: GameShareCard): string => `${lead[c.kind](c)} Can you beat it?`;
