import { isNeutralAppearance, wearsFilters } from '@sampledge/contracts';
import { File } from 'expo-file-system';
import { useEffect } from 'react';
import { useWorn, useWornWhile } from '../filters/worn';
import { useCallBackground } from '../state/useCallBackground';
import { imageFor } from './cameraEffectPictures';

/**
 * My look, background and face filters on a Jitsi call. The camera is inside Jitsi's page, so the
 * script SampConnect ships with its Jitsi server (deploy/jitsi/sampconnect-camera.js) is told
 * what to put on it, and that page runs the web app's effects.
 */
export function useJitsiCamera(ready: boolean, post: (message: object) => void) {
  const state = useCallBackground();
  const { worn, saver } = useWorn();
  useWornWhile();
  useEffect(() => {
    if (!ready || !state) return;
    let live = true;
    void (async () => {
      const { effective: c, appearance } = state;
      const file = await imageFor(c, state);
      const image = file ? `data:image/jpeg;base64,${await new File(file).base64()}` : null;
      if (!live) return;
      // Without its picture (or for the drawn company background) the room is blurred instead.
      const mode = image ? 'image' : c.kind === 'none' ? 'off' : 'blur';
      const any = mode !== 'off' || wearsFilters(worn) || !isNeutralAppearance(appearance);
      post({
        sampconnect: 'camera',
        effects: any ? { worn, saver, appearance, background: { mode, image } } : null,
      });
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [ready, state, worn, saver, post]);
}
