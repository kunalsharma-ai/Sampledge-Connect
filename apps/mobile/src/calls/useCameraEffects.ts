import type { CallBackgroundState } from '@sampledge/contracts';
import {
  LocalVideoTrack,
  RoomEvent,
  Track,
  TrackEvent,
  type LocalTrackPublication,
  type Room,
} from 'livekit-client';
import { useEffect, useMemo, useState } from 'react';
import {
  CAMERA_EFFECTS_PROCESSOR,
  cameraEffectsAvailable,
  setNativeCameraEffects,
} from '../../modules/camera-effects';
import { useWorn, useWornWhile } from '../filters/worn';
import { useCallBackground } from '../state/useCallBackground';
import { effectPictures } from './cameraEffectPictures';
import { nativeEffectsOff, nativeEffectsOptions, type NativeEffectsOptions } from './cameraEffects';

/** The native camera track (@livekit/react-native-webrtc) has a frame-processor hook. */
type EffectTrack = { _setVideoEffects?: (names: string[]) => void };

/** Calls `fn` with my camera now and whenever it is opened again; the answer stops that. */
type CameraWatch = (fn: (track: LocalVideoTrack) => void) => () => void;

/** The camera's frames go through the native processor, or (`on` false) out as they are. */
export function setCameraProcessor(track: LocalVideoTrack, on: boolean) {
  const mst = track.mediaStreamTrack as unknown as EffectTrack | undefined;
  try {
    mst?._setVideoEffects?.(on ? [CAMERA_EFFECTS_PROCESSOR] : []);
  } catch {
    // The camera is between tracks; the next event attaches again.
  }
}

/** Turning the camera back on or flipping it opens a new track inside the same one. */
const trackCamera =
  (track: LocalVideoTrack): CameraWatch =>
  (fn) => {
    const attach = () => fn(track);
    attach();
    track.on(TrackEvent.Restarted, attach);
    return () => void track.off(TrackEvent.Restarted, attach);
  };

const roomCamera =
  (room: Room): CameraWatch =>
  (fn) => {
    let watched: LocalVideoTrack | null = null;
    let stop: (() => void) | null = null;
    const watch = () => {
      const t = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      if (!(t instanceof LocalVideoTrack)) return;
      if (t === watched) return fn(t);
      stop?.();
      watched = t;
      stop = trackCamera(t)(fn);
    };
    const onPublished = (pub: LocalTrackPublication) => {
      if (pub.source === Track.Source.Camera) watch();
    };
    watch();
    room.on(RoomEvent.LocalTrackPublished, onPublished);
    room.on(RoomEvent.TrackUnmuted, watch);
    return () => {
      room.off(RoomEvent.LocalTrackPublished, onPublished);
      room.off(RoomEvent.TrackUnmuted, watch);
      stop?.();
    };
  };

/**
 * Puts my look, background and face filters on this phone's camera. The settings come from my
 * synced call background (offline copy first, changes from my other devices arrive live), so
 * changing them anywhere updates the picture I'm sending within a moment.
 *
 * `svgLogoPng` is the organization's vector logo drawn to a PNG (see SvgLogoSnapshot).
 */
function useEffectsOn(
  camera: CameraWatch | null,
  state: CallBackgroundState | null,
  svgLogoPng: string | null,
) {
  const [options, setOptions] = useState<NativeEffectsOptions | null>(null);
  const { worn, saver } = useWorn();
  useWornWhile();

  // Turn the settings into camera options (fetching pictures as needed).
  useEffect(() => {
    if (!state || !cameraEffectsAvailable()) return;
    let live = true;
    void effectPictures(state, svgLogoPng, worn).then((pictures) => {
      if (live) setOptions(nativeEffectsOptions(state, pictures, { worn, saver }));
    });
    return () => {
      live = false;
    };
  }, [state, svgLogoPng, worn, saver]);

  useEffect(() => {
    if (!options) return;
    setNativeCameraEffects(options);
    const on = !nativeEffectsOff(options);
    return camera?.((track) => setCameraProcessor(track, on));
  }, [camera, options]);
}

/** For the call in `room`. */
export function useCameraEffects(
  room: Room | null,
  state: CallBackgroundState | null,
  svgLogoPng: string | null,
) {
  const camera = useMemo(() => (room ? roomCamera(room) : null), [room]);
  useEffectsOn(camera, state, svgLogoPng);
}

/**
 * For my own camera in Vibe Live, from the setup screen on. The look is the one from my calls;
 * the background is for this broadcast only.
 */
export function useLiveCameraEffects(track: LocalVideoTrack | null) {
  const mine = useCallBackground();
  const { liveBackground } = useWorn();
  const state = useMemo(
    () => (mine ? { ...mine, effective: liveBackground } : null),
    [mine, liveBackground],
  );
  const camera = useMemo(() => (track ? trackCamera(track) : null), [track]);
  useEffectsOn(camera, state, null);
}
