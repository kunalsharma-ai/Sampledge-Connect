import {
  RoomEvent,
  Track,
  VideoQuality,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Room,
} from 'livekit-client';
import type { LiveSaving } from '@sampledge/contracts';

/** What each person on screen sends, by user id (docs/vibelive.md → On screen together). */
export interface LivePersonTracks {
  camera?: Track;
  screen?: Track;
  /** Their microphone is on. */
  mic?: boolean;
}
export type LiveTracks = Record<string, LivePersonTracks>;

let silent = false;

/** Everybody else's pictures in this room. Their sound plays by itself, apart from the screens. */
export function followTracks(room: Room, onChange: (tracks: LiveTracks) => void): void {
  const sound = new Map<RemoteTrack, HTMLMediaElement>();
  const quiet = (t: RemoteTrack) => {
    sound.delete(t);
    for (const el of t.detach()) el.remove();
  };
  const tell = () => {
    const out: LiveTracks = {};
    for (const p of room.remoteParticipants.values()) {
      const of = (s: Track.Source) => {
        const pub = p.getTrackPublication(s) as RemoteTrackPublication | undefined;
        return pub?.track && !pub.isMuted ? pub.track : undefined;
      };
      const camera = of(Track.Source.Camera);
      const screen = of(Track.Source.ScreenShare);
      const mic = !!of(Track.Source.Microphone);
      if (camera || screen || mic) out[p.identity] = { camera, screen, mic };
    }
    onChange(out);
  };
  room
    .on(RoomEvent.TrackSubscribed, (t: RemoteTrack) => {
      if (t.kind === Track.Kind.Audio) {
        const el = t.attach();
        el.dataset.liveSound = '';
        el.style.display = 'none';
        el.muted = silent;
        document.body.append(el);
        sound.set(t, el);
      }
      tell();
    })
    .on(RoomEvent.TrackUnsubscribed, (t: RemoteTrack) => {
      quiet(t);
      // The publication lets go of its track just after this.
      setTimeout(tell);
    })
    .on(RoomEvent.TrackMuted, tell)
    .on(RoomEvent.TrackUnmuted, tell)
    .on(RoomEvent.ParticipantDisconnected, tell)
    .on(RoomEvent.Reconnected, tell)
    .on(RoomEvent.Disconnected, () => {
      for (const t of [...sound.keys()]) quiet(t);
      onChange({});
    });
}

/**
 * Asks the media server for the full picture, a small one, or none at all: without a picture the
 * whole connection is left for the sound. Pictures that start later follow it too.
 */
export function takePicture(room: Room, how: LiveSaving) {
  for (const p of room.remoteParticipants.values())
    for (const pub of p.videoTrackPublications.values() as Iterable<RemoteTrackPublication>) {
      pub.setSubscribed(how !== 'sound');
      if (how !== 'sound')
        pub.setVideoQuality(how === 'saver' ? VideoQuality.LOW : VideoQuality.HIGH);
    }
}

/** Waits before trying a lost connection again, but not longer than the network is away. */
export const beforeRetry = (ms: number) =>
  new Promise<void>((done) => {
    const go = () => {
      clearTimeout(t);
      window.removeEventListener('online', go);
      done();
    };
    const t = setTimeout(go, ms);
    window.addEventListener('online', go);
  });

/** Turns the sound of the broadcast off and on for this screen. */
export function muteLiveSound(off: boolean) {
  silent = off;
  for (const el of document.querySelectorAll<HTMLAudioElement>('[data-live-sound]')) el.muted = off;
}
