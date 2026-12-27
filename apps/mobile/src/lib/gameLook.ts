/**
 * 3D or 2D and how fine the picture is, for every game on this phone (docs/games-hub.md → 3D and
 * 2D). The boards in the WebView get it from here and tell us when it is changed on the board.
 */
import { getLook, onLook, setLook, type BoardLook } from '@sampledge/game-boards/look';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { secureStorage } from '../db/secureStorage';

const KEY = 'sc.games.look';
// In a browser the look keeps itself (localStorage); a phone keeps it here.
if (Platform.OS !== 'web') {
  void (async () => {
    const saved = await secureStorage.get(KEY).catch(() => null);
    if (saved) {
      try {
        setLook(JSON.parse(saved) as Partial<BoardLook>);
      } catch {
        // an unreadable setting: start from the usual one
      }
    } else if (await AccessibilityInfo.isReduceMotionEnabled().catch(() => false))
      setLook({ calm: true });
    onLook(() => void secureStorage.set(KEY, JSON.stringify(getLook())).catch(() => {}));
  })();
}
export { setLook, type BoardLook };
export const useGameLook = () => useSyncExternalStore(onLook, getLook, getLook);

/** With a screen reader on, games stay flat: every cell and answer is a button there. */
export function useDeep(): { deep: boolean; reader: boolean } {
  const look = useGameLook();
  const [reader, setReader] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void AccessibilityInfo.isScreenReaderEnabled().then(setReader, () => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => sub.remove();
  }, []);
  return { deep: look.view === '3d' && !reader, reader };
}
