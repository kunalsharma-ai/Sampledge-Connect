/**
 * Everything a running call needs and nobody else does: LiveKit and the sound, share and
 * recording helpers. `lib/calls.tsx` loads it when a call connects (docs/navigation.md →
 * Loading sections), so the app opens without it.
 */
export { ConnectionState, DisconnectReason, Room, RoomEvent, Track } from 'livekit-client';
export { hdRoomOptions } from './call-quality';
export { playDtmf, startLocalRecording } from './call-extras';
export { setShareAttr, startScreenShare, VideoFileShare } from './call-share';
export { micProcessingDefaults } from './voice-changer';
