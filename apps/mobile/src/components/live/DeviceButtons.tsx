import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { LiveMay, useBroadcast } from '../../calls/useLiveMedia';
import { StageButton } from './LiveBits';

export type Broadcast = ReturnType<typeof useBroadcast>;

/** Microphone, camera and, on Android, this phone's screen. */
export function DeviceButtons({
  host,
  may = { mic: true, cam: true, screen: false },
  onError,
}: {
  host: Broadcast;
  may?: LiveMay;
  onError?: (e: unknown) => void;
}) {
  const mic = host.micOn && may.mic;
  const cam = host.camOn && may.cam;
  return (
    <>
      <StageButton
        icon={mic ? 'mic' : 'mic-off'}
        label={!may.mic ? 'The host muted you' : mic ? 'Turn microphone off' : 'Turn microphone on'}
        off={!mic}
        onPress={() => may.mic && void host.setMic(!host.micOn)}
      />
      <StageButton
        icon={cam ? 'videocam' : 'videocam-off'}
        label={
          !may.cam ? 'The host turned your camera off' : cam ? 'Turn camera off' : 'Turn camera on'
        }
        off={!cam}
        onPress={() => may.cam && void host.setCam(!host.camOn)}
      />
      <StageButton
        icon="camera-reverse-outline"
        label="Switch camera"
        onPress={() => void host.flip().catch(() => undefined)}
      />
      {may.screen && host.canShare ? (
        <StageButton
          icon="phone-portrait-outline"
          label={host.sharing ? 'Stop sharing your screen' : 'Share your screen'}
          off={host.sharing}
          onPress={() => void host.share(!host.sharing).catch(onError)}
        />
      ) : null}
    </>
  );
}

/**
 * Phones stop the camera of an app that isn't on screen. `onAway` says so to viewers; without it,
 * or while the screen is shared, only the camera goes off until the app is back.
 */
export function useAway(host: Broadcast, onAway?: () => void) {
  const now = useRef({ host, onAway });
  now.current = { host, onAway };
  useEffect(() => {
    let back = false;
    const s = AppState.addEventListener('change', (state) => {
      const { host: h, onAway: away } = now.current;
      if (state === 'background') {
        if (away && !h.sharing) away();
        else if (h.camOn) {
          back = true;
          void h.setCam(false);
        }
      } else if (state === 'active' && back) {
        back = false;
        void h.setCam(true);
      }
    });
    return () => s.remove();
  }, []);
}
