import type { RemoteTrack, Room } from 'livekit-client';
import type { AudioOutput } from '../lib/audioRoute';

/** Web preview: browsers have WebRTC built in, so there is nothing to set up. */
export function setupCallMedia(): void {}
export async function startCallAudio(): Promise<void> {}
export async function stopCallAudio(): Promise<void> {}

/** A browser plays someone's voice only through an audio element; phones play it themselves. */
export function playRemoteAudio(track: RemoteTrack): void {
  const el = track.attach();
  el.style.display = 'none';
  document.body.appendChild(el);
}
export function stopRemoteAudio(track: RemoteTrack): void {
  for (const el of track.detach()) el.remove();
}

/** Speakers and headsets the browser can play the call through. */
export async function listAudioOutputs(): Promise<AudioOutput[]> {
  const devices = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []);
  return (devices ?? [])
    .filter((d) => d.kind === 'audiooutput')
    .map((d, i) => ({
      id: d.deviceId,
      label: d.label || (i === 0 ? 'Default' : `Speaker ${i + 1}`),
    }));
}

export async function selectAudioOutput(room: Room | null, id: string): Promise<void> {
  await room?.switchActiveDevice('audiooutput', id);
}

/** The system route picker (AirPlay, Bluetooth...) exists on iPhone only. */
export const hasRoutePicker = false;
export async function showRoutePicker(): Promise<void> {}

/**
 * Sharing this screen into a call. The web preview uses the browser's picker; see
 * mediaSetup.native.ts for phones.
 */
export const screenShareSupported =
  typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
