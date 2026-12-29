export const LIVE_SAYS: Record<string, string> = {
  live_started: 'is live now',
  live_invite: 'invites you to watch',
  live_guest_invite: 'wants you on screen',
  live_watch_accepted: 'let you in',
};
/** Only while there is something to join. */
export const liveToJoin = (n: { kind: string; liveId?: string | null }): boolean =>
  !!n.liveId && n.kind in LIVE_SAYS;
