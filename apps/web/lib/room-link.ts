import { cleanRoomCode, ROOM_CODE_LENGTH } from '@sampledge/contracts';

/** A link into a room with a code (docs/multiplayer.md): /app?s=games&room=ABC234. */
export const roomLink = (code: string) => `${window.location.origin}/app?s=games&room=${code}`;

/** What stands in a link, as a code; null when it can't be one. */
export function cleanCode(raw: string | null): string | null {
  const code = raw === null ? '' : cleanRoomCode(raw);
  return code.length === ROOM_CODE_LENGTH ? code : null;
}
