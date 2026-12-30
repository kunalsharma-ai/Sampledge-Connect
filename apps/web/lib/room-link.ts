import { cleanRoomCode, ROOM_CODE_LENGTH } from '@sampledge/contracts';

/** A link into a room with a code (docs/multiplayer.md): /app?s=games&room=ABC234. */
export const roomLink = (code: string) => `${window.location.origin}/app?s=games&room=${code}`;

/** The code of the link this page was opened with, once: a reload doesn't join again. */
export function takeRoomCode(): string | null {
  const url = new URL(window.location.href);
  const raw = url.searchParams.get('room');
  if (raw === null) return null;
  url.searchParams.delete('room');
  window.history.replaceState(window.history.state, '', url);
  const code = cleanRoomCode(raw);
  return code.length === ROOM_CODE_LENGTH ? code : null;
}
