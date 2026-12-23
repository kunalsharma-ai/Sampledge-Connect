import { AudioSession, registerGlobals } from '@livekit/react-native';
import type { RemoteTrack, Room } from 'livekit-client';
import { Platform } from 'react-native';
import { outputLabel, type AudioOutput } from '../lib/audioRoute';

let registered = false;

/** Installs the WebRTC globals livekit-client needs on iOS and Android (needs a dev build). */
export function setupCallMedia(): void {
  if (registered) return;
  registered = true;
  registerGlobals();
}

/** The native audio module plays everyone's voice by itself. */
export function playRemoteAudio(_track: RemoteTrack): void {}
export function stopRemoteAudio(_track: RemoteTrack): void {}

export async function startCallAudio(): Promise<void> {
  await AudioSession.startAudioSession();
}

export async function stopCallAudio(): Promise<void> {
  await AudioSession.stopAudioSession();
}

/**
 * Where the call can play. Android lists speaker, earpiece, headset and Bluetooth as they are
 * connected; iOS offers the phone (or a connected headset) and the speaker, plus the system
 * route picker for AirPlay and Bluetooth.
 */
export async function listAudioOutputs(): Promise<AudioOutput[]> {
  const ids = await AudioSession.getAudioOutputs().catch(() => [] as string[]);
  return ids.map((id) => ({ id, label: outputLabel(id) }));
}

export async function selectAudioOutput(_room: Room | null, id: string): Promise<void> {
  await AudioSession.selectAudioOutput(id);
}

export const hasRoutePicker = Platform.OS === 'ios';
export async function showRoutePicker(): Promise<void> {
  await AudioSession.showAudioRoutePicker();
}

/**
 * Sharing this phone's screen into a call: Android (a foreground service shows the "SampConnect
 * is sharing your screen" notification). iPhone needs a ReplayKit broadcast extension, which the
 * app does not ship yet, so iPhones watch shares but don't start them.
 */
export const screenShareSupported = Platform.OS === 'android';
