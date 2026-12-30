import { z } from 'zod';

/** Two accounts of one person in the Network become one (docs/network.md → One e-mail, one account). */
export interface AccountMergeCounts {
  chats: number;
  messages: number;
  connections: number;
  posts: number;
  follows: number;
  games: number;
  points: number;
}
/**
 * Why two accounts are not joined: `work` and `mfa` only the person can do, signed in; `teen`,
 * `suspended` and `legal_hold` nobody.
 */
export type AccountMergeBlock = 'work' | 'mfa' | 'teen' | 'suspended' | 'legal_hold';
export interface AccountMergeSide {
  userId: string;
  displayName: string;
  /** `signup`: their own e-mail and password. `panel`: opened from a panel. `work`: a company login. */
  kind: 'signup' | 'work' | 'panel';
  createdAt: string;
  counts: AccountMergeCounts;
}
export interface AccountMergePreview {
  keep: AccountMergeSide;
  from: AccountMergeSide;
  blocks: AccountMergeBlock[];
  undoDays: number;
}
/** For MADP: the persons of its own behind the two, so it can make them one as well. */
export interface AccountPairPreview extends AccountMergePreview {
  keepPersonIds: string[];
  fromPersonIds: string[];
}
export interface AccountMergeRecord {
  id: string;
  keepUserId: string;
  fromUserId: string;
  displayName: string;
  by: 'admin' | 'member';
  byId: string;
  reason: string;
  state: 'running' | 'done' | 'undone';
  at: string;
  undoUntil: string;
  undoneAt: string | null;
  counts: AccountMergeCounts;
  /** After an undo: how many things had changed since and stayed as they were. */
  leftAsIs: number;
}
/** Two accounts with the same mailbox. The address itself is only shown masked. */
export interface AccountTwin {
  id: string;
  userIds: [string, string];
  names: [string, string];
  kinds: [AccountMergeSide['kind'], AccountMergeSide['kind']];
  /** MADP's ids of the persons behind them, where MADP made the account. */
  personIds: [string | null, string | null];
  email: string | null;
  at: string;
}
export interface AccountTwinPage {
  total: number;
  page: number;
  pageSize: number;
  twins: AccountTwin[];
}
export interface AccountMergePage {
  total: number;
  page: number;
  pageSize: number;
  merges: AccountMergeRecord[];
}
export const AccountPageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export const AccountPairSchema = z.object({
  a: z.string().min(1).max(64),
  b: z.string().min(1).max(64),
});
export const MergeAccountsSchema = AccountPairSchema.extend({
  reason: z.string().trim().min(3).max(300),
});
export const UndoMergeSchema = z.object({ reason: z.string().trim().min(3).max(300) });
/** The code sent to the e-mail of their other account. */
export const SamePersonCodeSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
export interface SamePersonSent {
  /** Where the code went: enough to recognise the own address. */
  email: string;
  minutes: number;
}
