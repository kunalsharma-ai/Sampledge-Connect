import { creativeLibrary, onCreativeLibrary } from '@sampledge/contracts';
import { useEffect, useSyncExternalStore } from 'react';
import { useWorkspace } from '../state/AppProvider';

/** Changes when the Console adds to the library: make lists of cards and stickers again. */
export const useLibraryVersion = (): string =>
  useSyncExternalStore(onCreativeLibrary, () => creativeLibrary().version);

/** Fetches what the Console added to the studio, and keeps it live while the screen is open. */
export function useAddedLibrary(): string {
  const { engine } = useWorkspace();
  useEffect(() => {
    void engine.loadCreativeLibrary();
    return engine.events.on('creative', (e) => {
      if (e.scope === 'library') void engine.loadCreativeLibrary();
    });
  }, [engine]);
  return useLibraryVersion();
}
