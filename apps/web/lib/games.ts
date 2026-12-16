'use client';
import {
  uuidv7,
  type GameActionRequest,
  type GameKind,
  type GameStanding,
  type Message,
} from '@sampledge/contracts';
import { apiRequest } from './api';

type Token = () => Promise<string | null>;

/** Games in chats (docs/games.md). */
export const gamesApi = {
  create: async (
    t: Token,
    conversationId: string,
    kind: GameKind,
    opts: { opponents?: string[]; rematchOf?: string | null } = {},
  ) =>
    apiRequest<Message>('POST', `/v1/conversations/${conversationId}/games`, {
      token: await t(),
      body: { clientMessageId: uuidv7(), kind, ...opts },
    }),
  act: async (t: Token, messageId: string, body: GameActionRequest) =>
    apiRequest<Message>('POST', `/v1/messages/${messageId}/game`, { token: await t(), body }),
  list: async (t: Token, conversationId: string) =>
    apiRequest<{ games: Message[]; standings: GameStanding[] }>(
      'GET',
      `/v1/conversations/${conversationId}/games`,
      { token: await t() },
    ),
};

/** Seat colours: seat 0, 1, 2… */
export const SEAT_COLORS = [
  '#3B82F6',
  '#EF4444',
  '#22C55E',
  '#F59E0B',
  '#A855F7',
  '#EC4899',
  '#14B8A6',
  '#F97316',
];
