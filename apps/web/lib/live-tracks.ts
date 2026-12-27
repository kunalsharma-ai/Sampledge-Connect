import {
  RoomEvent,
  Track,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Room,
} from 'livekit-client';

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
      tell();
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

/** Turns the sound of the broadcast off and on for this screen. */
export function muteLiveSound(off: boolean) {
  silent = off;
  for (const el of document.querySelectorAll<HTMLAudioElement>('[data-live-sound]')) el.muted = off;
}
