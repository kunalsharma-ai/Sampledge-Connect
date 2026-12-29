import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { LiveMay, useBroadcast } from '../../calls/useLiveMedia';
import { StageButton, type StageTool } from './LiveBits';
import { LiveEffectsButton } from './LiveEffects';

export type Broadcast = ReturnType<typeof useBroadcast>;

/** Microphone, camera and, on Android, this phone's screen. */
export function deviceTools(
  host: Broadcast,
  may: LiveMay = { mic: true, cam: true, screen: false },
  onError?: (e: unknown) => void,
): StageTool[] {
  const mic = host.micOn && may.mic;
  const cam = host.camOn && may.cam;
  return [
    {
      icon: mic ? 'mic' : 'mic-off',
      caption: 'Mic',
      label: !may.mic ? 'The host muted you' : mic ? 'Turn microphone off' : 'Turn microphone on',
      off: !mic,
      onPress: () => may.mic && void host.setMic(!host.micOn),
    },
    {
      icon: cam ? 'videocam' : 'videocam-off',
      caption: 'Camera',
      label: !may.cam
        ? 'The host turned your camera off'
        : cam
          ? 'Turn camera off'
          : 'Turn camera on',
      off: !cam,
      onPress: () => may.cam && void host.setCam(!host.camOn),
    },
    {
      icon: 'camera-reverse-outline',
      caption: 'Flip',
      label: 'Switch camera',
      onPress: () => void host.flip().catch(() => undefined),
    },
    ...(may.screen && host.canShare
      ? [
          {
            icon: 'phone-portrait-outline' as const,
            caption: 'Screen',
            label: host.sharing ? 'Stop sharing your screen' : 'Share your screen',
            off: host.sharing,
            onPress: () => void host.share(!host.sharing).catch(onError),
          },
        ]
      : []),
  ];
}
/** The same in a row, while you look at yourself before going on. */
export function DeviceButtons({ host }: { host: Broadcast }) {
  return (
    <>
      {deviceTools(host).map((t) => (
        <StageButton key={t.caption} {...t} caption={undefined} />
      ))}
      <LiveEffectsButton where="setup" />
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
