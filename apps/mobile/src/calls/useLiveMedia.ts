import {
  LIVE_GUEST_VIDEO,
  LIVE_SCREEN_VIDEO,
  LIVE_VIDEO,
  LivePictureGuard,
  isLiveSaving,
  type LiveJoin,
  type LiveQuality,
  type LiveSaving,
  type LiveSummary,
} from '@sampledge/contracts';
import Storage from 'expo-sqlite/kv-store';
import {
  AudioPresets,
  ConnectionQuality,
  DisconnectReason,
  LocalAudioTrack,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPreset,
  VideoQuality,
  createLocalAudioTrack,
  createLocalVideoTrack,
  type Participant,
  type RemoteTrackPublication,
  type RemoteTrack,
  type TrackPublication,
} from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultOutput } from '../lib/audioRoute';
import { netErrorText } from '../components/NetworkBits';
import { useWorkspace } from '../state/AppProvider';
import { liveOutOfReach } from '../state/useLive';
import { TransportError } from '../sync/transport';
import {
  listAudioOutputs,
  playRemoteAudio,
  screenShareSupported,
  selectAudioOutput,
  setupCallMedia,
  startCallAudio,
  stopCallAudio,
  stopRemoteAudio,
} from './mediaSetup';
import { useLiveCameraEffects } from './useCameraEffects';

/** What CallVideo draws. */
export interface LivePicture {
  participant: Participant;
  publication: TrackPublication;
}
/** My own camera, also while it isn't sent to anyone. */
export const localPicture = (track: LocalVideoTrack) =>
  ({
    participant: {},
    publication: { track, source: Track.Source.Camera, trackSid: track.sid },
  }) as unknown as LivePicture;
/** What one person on screen sends. */
export interface LivePerson {
  camera?: LivePicture;
  screen?: LivePicture;
  /** Their microphone is on. */
  mic?: boolean;
}
export type LivePeople = Record<string, LivePerson>;
export type LiveLink = 'connecting' | 'on' | 'lost' | 'elsewhere';

/** The server said no, as opposed to being out of reach or busy. */
const refused = (e: unknown) =>
  e instanceof TransportError &&
  ['FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'VALIDATION_FAILED'].includes(e.code ?? '');
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Everybody else's pictures in this room, by user id; their sound plays by itself. */
function follow(room: Room, silent: { current: boolean }, onChange: (p: LivePeople) => void) {
  const look = () => {
    const out: LivePeople = {};
    for (const p of room.remoteParticipants.values()) {
      const of = (source: Track.Source) => {
        const pub = p.getTrackPublication(source);
        return pub?.track && !pub.isMuted ? { participant: p, publication: pub } : undefined;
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
        playRemoteAudio(t);
        (t as { setVolume?: (v: number) => void }).setVolume?.(silent.current ? 0 : 1);
      }
      look();
    })
    .on(RoomEvent.TrackUnsubscribed, (t: RemoteTrack) => {
      if (t.kind === Track.Kind.Audio) stopRemoteAudio(t);
      // The publication lets go of its track just after this.
      setTimeout(look);
    })
    .on(RoomEvent.TrackMuted, look)
    .on(RoomEvent.TrackUnmuted, look)
    .on(RoomEvent.ParticipantDisconnected, look)
    .on(RoomEvent.Reconnected, look);
}
function quiet(room: Room | null) {
  for (const p of room?.remoteParticipants.values() ?? [])
    for (const pub of p.audioTrackPublications.values()) if (pub.track) stopRemoteAudio(pub.track);
}

/**
 * Asks the media server for the full picture, a small one, or none at all: without a picture the
 * whole connection is left for the sound. Pictures that start later follow it too.
 */
function takePicture(room: Room | null, how: LiveSaving) {
  for (const p of room?.remoteParticipants.values() ?? [])
    for (const pub of p.videoTrackPublications.values() as Iterable<RemoteTrackPublication>) {
      pub.setSubscribed(how !== 'sound');
      if (how !== 'sound')
        pub.setVideoQuality(how === 'saver' ? VideoQuality.LOW : VideoQuality.HIGH);
    }
}
const SAVING_KEY = 'live.saving';
const isWeak = (q: ConnectionQuality) =>
  q === ConnectionQuality.Poor || q === ConnectionQuality.Lost;

/** Watching and being on screen overlap for a moment; the sound stops with the last of them. */
const listening = new Set<object>();
async function startSound(who: object) {
  listening.add(who);
  await startCallAudio();
}
function stopSound(who: object) {
  if (listening.delete(who) && !listening.size) void stopCallAudio();
}

async function onSpeaker(room: Room) {
  const first = defaultOutput(await listAudioOutputs().catch(() => []), true);
  if (first) await selectAudioOutput(room, first).catch(() => undefined);
}

/** Watching: everyone on screen, joined again by itself after a drop. */
export function useWatching(liveId: string, on: boolean) {
  const { engine } = useWorkspace();
  const [link, setLink] = useState<LiveLink>('connecting');
  const [people, setPeople] = useState<LivePeople>({});
  const [error, setError] = useState<string | null>(null);
  const weak = useRef(false);
  const guard = useRef(new LivePictureGuard());
  /** "Automatic" has put the picture away for now. */
  const [guarded, setGuarded] = useState(false);
  const [saving, setSaving] = useState<LiveSaving>('auto');
  useEffect(() => {
    void Storage.getItem(SAVING_KEY).then((v) => isLiveSaving(v) && setSaving(v));
  }, []);
  const how = saving === 'auto' && guarded ? 'sound' : saving;
  const howNow = useRef(how);
  howNow.current = how;
  const [silent, setSilentState] = useState(false);
  const silentNow = useRef(false);
  const [again, setAgain] = useState(0);
  const room = useRef<Room | null>(null);
  useEffect(() => takePicture(room.current, how), [how]);
  useEffect(() => {
    if (saving !== 'auto' || link !== 'on') return;
    const t = setInterval(() => setGuarded(guard.current.step(weak.current, Date.now())), 1_000);
    return () => clearInterval(t);
  }, [saving, link]);

  useEffect(() => {
    if (!on) return;
    let stop = false;
    let wait = 1_000;
    setupCallMedia();
    setLink('connecting');
    setError(null);
    const join = async (): Promise<void> => {
      const r = new Room({ adaptiveStream: { pixelDensity: 'screen' }, dynacast: true });
      room.current = r;
      follow(r, silentNow, (p) => room.current === r && setPeople(p));
      const retry = () => {
        if (stop || room.current !== r) return;
        setLink('lost');
        setPeople({});
        void later(wait).then(() => (stop ? undefined : join()));
        wait = Math.min(wait * 2, 15_000);
      };
      r.on(RoomEvent.ConnectionQualityChanged, (q, p) => {
        if (p === r.localParticipant) weak.current = isWeak(q);
      })
        .on(RoomEvent.TrackPublished, () => takePicture(r, howNow.current))
        .on(RoomEvent.TrackSubscribed, () => takePicture(r, howNow.current))
        .on(RoomEvent.Reconnecting, () => setLink('lost'))
        .on(RoomEvent.Reconnected, () => setLink('on'))
        .on(RoomEvent.Disconnected, (why) => {
          // Put out by the host, or over: the comments' connection says which.
          if (why !== DisconnectReason.PARTICIPANT_REMOVED && why !== DisconnectReason.ROOM_DELETED)
            retry();
        });
      try {
        const j = await engine.live<LiveJoin>('POST', `/${liveId}/join`);
        if (stop) return;
        await r.connect(j.join.url, j.join.token);
        if (stop) return void r.disconnect();
        wait = 1_000;
        weak.current = false;
        setLink('on');
        await onSpeaker(r);
      } catch (e) {
        if (stop) return;
        // Full, not allowed, over: said once, tried again only when asked.
        if (refused(e)) return setError(netErrorText(e));
        retry();
      }
    };
    const who = {};
    void startSound(who).then(() => (stop ? undefined : join()));
    return () => {
      stop = true;
      const r = room.current;
      room.current = null;
      quiet(r);
      void r?.disconnect();
      stopSound(who);
      setPeople({});
    };
  }, [engine, liveId, on, again]);

  return {
    link,
    people,
    saving,
    /** Also "show the picture again": Automatic starts over. */
    setSaving: (v: LiveSaving) => {
      void Storage.setItem(SAVING_KEY, v);
      guard.current = new LivePictureGuard();
      setGuarded(false);
      setSaving(v);
    },
    guarded: saving === 'auto' && guarded,
    error,
    retry: () => setAgain((n) => n + 1),
    silent,
    setSilent: (s: boolean) => {
      silentNow.current = s;
      setSilentState(s);
      for (const p of room.current?.remoteParticipants.values() ?? []) p.setVolume(s ? 0 : 1);
    },
  };
}

const layerOf = (l: { long: number; short: number; maxBitrate: number; fps: number }) =>
  new VideoPreset(l.long, l.short, l.maxBitrate, l.fps);

/** What the host lets a guest use. */
export type LiveMay = { mic: boolean; cam: boolean; screen: boolean };

/**
 * Sending from the phone, camera and microphone first, then the connection: your own broadcast,
 * or (`guest`) your place on screen in somebody else's.
 */
export function useBroadcast(quality: LiveQuality, guest = false) {
  const { engine } = useWorkspace();
  const [phase, setPhase] = useState<'setup' | 'connecting' | 'live' | 'ended'>('setup');
  const [liveId, setLiveId] = useState<string | null>(null);
  const [video, setVideo] = useState<LocalVideoTrack | null>(null);
  useLiveCameraEffects(video);
  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [link, setLink] = useState<LiveLink>('on');
  /** The connection is there but can't carry a good picture. */
  const [weak, setWeak] = useState(false);
  /** When the connection was lost; null while it is there. */
  const [lostAt, setLostAt] = useState<string | null>(null);
  const [front, setFront] = useState(true);
  const [summary, setSummary] = useState<LiveSummary | null>(null);
  const tracks = useRef<{ video: LocalVideoTrack | null; audio: LocalAudioTrack | null }>({
    video: null,
    audio: null,
  });
  const room = useRef<Room | null>(null);
  const id = useRef<string | null>(null);
  const over = useRef(false);
  const ending = useRef(false);
  const [people, setPeople] = useState<LivePeople>({});
  const [sharing, setSharing] = useState(false);
  const silent = useRef(false);
  const may = useRef<LiveMay>({ mic: true, cam: true, screen: true });
  const top = (guest ? LIVE_GUEST_VIDEO : LIVE_VIDEO[quality]).top;
  const resolution = { width: top.long, height: top.short, frameRate: top.fps };

  const open = useCallback(async () => {
    setupCallMedia();
    setMediaError(null);
    const [v, a] = await Promise.all([
      tracks.current.video ??
        createLocalVideoTrack({ facingMode: 'user', resolution }).catch(() => null),
      tracks.current.audio ??
        createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true }).catch(() => null),
    ]);
    if (over.current) {
      v?.stop();
      a?.stop();
      return;
    }
    tracks.current = { video: v, audio: a };
    setVideo(v);
    setCamOn(!!v && !v.isMuted);
    setMicOn(!!a && !a.isMuted);
    if (!v || !a)
      setMediaError(
        `Allow the ${!v && !a ? 'camera and microphone' : !v ? 'camera' : 'microphone'} for SampConnect in your phone’s settings, then try again.`,
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the picture size is set at the start
  }, []);

  // Another quality chosen while setting up: the camera starts again at that size.
  const size = useRef(quality);
  useEffect(() => {
    if (size.current === quality) return;
    size.current = quality;
    void tracks.current.video
      ?.restartTrack({ facingMode: front ? 'user' : 'environment', resolution })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the quality changes
  }, [quality]);

  const close = useCallback(() => {
    const r = room.current;
    room.current = null;
    quiet(r);
    void r?.disconnect();
    stopSound(tracks);
    setPeople({});
    setSharing(false);
    tracks.current.video?.stop();
    tracks.current.audio?.stop();
    tracks.current = { video: null, audio: null };
    setVideo(null);
  }, []);

  useEffect(() => {
    over.current = false;
    void open();
    return () => {
      over.current = true;
      close();
    };
  }, [open, close]);

  /** Ended by the server: time limit, a moderator, or away too long. */
  const ended = useCallback(
    async (s?: LiveSummary | null) => {
      if (over.current) return;
      over.current = true;
      close();
      if (!guest)
        setSummary(
          s ?? (await engine.live<LiveSummary>('GET', `/${id.current}/summary`).catch(() => null)),
        );
      setPhase('ended');
    },
    [engine, close, guest],
  );

  /** Sends the camera and microphone, as far as they aren't sent yet and may be. */
  const publish = useCallback(
    async (r: Room) => {
      const v = guest ? LIVE_GUEST_VIDEO : LIVE_VIDEO[size.current];
      const { video: cam, audio: mic } = tracks.current;
      const lp = r.localParticipant;
      if (cam && may.current.cam && !lp.getTrackPublication(Track.Source.Camera))
        await lp.publishTrack(cam, {
          source: Track.Source.Camera,
          simulcast: true,
          videoEncoding: { maxBitrate: v.top.maxBitrate, maxFramerate: v.top.fps },
          videoSimulcastLayers: v.lower.map(layerOf),
          degradationPreference: 'balanced',
        });
      if (mic && may.current.mic && !lp.getTrackPublication(Track.Source.Microphone))
        await lp.publishTrack(mic, {
          source: Track.Source.Microphone,
          dtx: true,
          red: true,
          // On a weak connection the voice goes first and the picture gets what is left.
          audioPreset: { ...AudioPresets.music, priority: 'high' },
        });
    },
    [guest],
  );

  const connect = useCallback(
    async (given?: LiveJoin): Promise<void> => {
      const j =
        given ??
        (await engine.live<LiveJoin>(
          'POST',
          guest ? `/${id.current}/stage/join` : `/${id.current}/join`,
          guest ? {} : undefined,
        ));
      size.current = j.live.quality;
      const r = new Room({
        adaptiveStream: { pixelDensity: 'screen' },
        dynacast: true,
        stopLocalTrackOnUnpublish: false,
      });
      let seen: LivePeople = {};
      follow(r, silent, (p) => {
        seen = p;
        if (room.current === r) setPeople(p);
      });
      r.on(RoomEvent.LocalTrackUnpublished, (pub) => {
        // Also when sharing is stopped from the phone's own notification.
        if (pub.source === Track.Source.ScreenShare) setSharing(false);
      });
      const lost = () => {
        setLink('lost');
        setLostAt((at) => at ?? new Date().toISOString());
      };
      r.on(RoomEvent.ConnectionQualityChanged, (q, p) => {
        if (p === r.localParticipant) setWeak(isWeak(q));
      })
        .on(RoomEvent.Reconnecting, lost)
        .on(RoomEvent.Reconnected, () => {
          setLink('on');
          setLostAt(null);
        })
        .on(RoomEvent.Disconnected, (why) => {
          if (room.current !== r || over.current || ending.current) return;
          room.current = null;
          setPeople({});
          setSharing(false);
          if (why === DisconnectReason.DUPLICATE_IDENTITY) return setLink('elsewhere');
          // Taken off the screen; the broadcast itself goes on.
          if (guest && why === DisconnectReason.PARTICIPANT_REMOVED) return void ended();
          void (async () => {
            lost();
            for (let wait = 1_000; !over.current; wait = Math.min(wait * 2, 10_000))
              try {
                return await connect();
              } catch (e) {
                if (refused(e)) return ended();
                await later(wait);
              }
          })();
        });
      await startSound(tracks);
      await r.connect(j.join.url, j.join.token);
      if (over.current) return void r.disconnect();
      room.current = r;
      may.current = { mic: true, cam: true, screen: true };
      setPeople(seen);
      await publish(r);
      void onSpeaker(r);
      setLink('on');
      setLostAt(null);
      setWeak(false);
    },
    [engine, ended, guest, publish],
  );

  return {
    phase,
    liveId,
    picture: video ? localPicture(video) : null,
    camOn,
    micOn,
    mediaError,
    link,
    weak,
    lostAt,
    front,
    summary,
    people,
    sharing,
    canShare: screenShareSupported,
    open,
    ended,
    /** After the preview: takes the place the host offered. */
    joinAsGuest: async (theirs: string, consent: boolean) => {
      id.current = theirs;
      setPhase('connecting');
      try {
        await connect(await engine.live<LiveJoin>('POST', `/${theirs}/stage/join`, { consent }));
        setLiveId(theirs);
        setPhase('live');
      } catch (e) {
        const r = room.current;
        room.current = null;
        void r?.disconnect();
        stopSound(tracks);
        setPhase('setup');
        throw e;
      }
    },
    leaveAsGuest: async () => {
      over.current = true;
      close();
      setPhase('ended');
      await engine.live('POST', `/${id.current}/stage/leave`).catch(() => undefined);
    },
    /** The host changed what you may use; the media server has cut the rest already. */
    allowed: async (m: LiveMay) => {
      may.current = m;
      const r = room.current;
      if (!r) return;
      if (!m.screen && r.localParticipant.isScreenShareEnabled)
        await r.localParticipant.setScreenShareEnabled(false).catch(() => undefined);
      await publish(r).catch(() => undefined);
    },
    /** This phone's screen (Android), or stop it. */
    share: async (yes: boolean) => {
      const lp = room.current?.localParticipant;
      if (!lp || !screenShareSupported) return;
      const { long, short, fps, maxBitrate } = LIVE_SCREEN_VIDEO;
      try {
        await lp.setScreenShareEnabled(
          yes,
          { audio: true, resolution: { width: long, height: short, frameRate: fps } },
          { simulcast: false, videoEncoding: { maxBitrate, maxFramerate: fps } },
        );
        setSharing(yes);
      } catch (e) {
        // Saying no to the phone's own question is not an error worth showing.
        const { name } = e as Error;
        if (name !== 'NotAllowedError' && name !== 'AbortError') throw e;
      }
    },
    /**
     * `fresh`: not on air yet. The camera is connected first and then `countdown` runs, so the
     * first viewers see a picture at once. Without it, one is continued from another device.
     */
    go: async (j: LiveJoin, countdown?: () => Promise<void>) => {
      const newId = j.live.liveId;
      const fresh = j.live.state === 'starting';
      id.current = newId;
      setPhase('connecting');
      try {
        await connect(j);
        await countdown?.();
        if (fresh) await engine.live('POST', `/${newId}/start`);
        setLiveId(newId);
        setPhase('live');
      } catch (e) {
        const r = room.current;
        room.current = null;
        void r?.disconnect();
        stopSound(tracks);
        // Give the place back; continuing one from another device leaves it running there.
        if (fresh) await engine.live('POST', `/${newId}/end`).catch(() => undefined);
        setPhase('setup');
        throw e;
      }
    },
    bringBack: () => connect(),
    end: async () => {
      ending.current = true;
      try {
        const r = await engine.live<{ summary: LiveSummary | null }>('POST', `/${id.current}/end`);
        await ended(r.summary);
      } catch (e) {
        if (!liveOutOfReach(e)) throw e;
        // Not reached: camera and microphone stop here and the broadcast ends by itself soon.
        await ended(null);
      } finally {
        ending.current = false;
      }
    },
    setCam: async (yes: boolean) => {
      const v = tracks.current.video;
      if (!v) return open();
      await (yes ? v.unmute() : v.mute());
      setCamOn(yes);
    },
    setMic: async (yes: boolean) => {
      const a = tracks.current.audio;
      if (!a) return open();
      await (yes ? a.unmute() : a.mute());
      setMicOn(yes);
    },
    flip: async () => {
      await tracks.current.video?.restartTrack({
        facingMode: front ? 'environment' : 'user',
        resolution,
      });
      setFront(!front);
    },
    /** Really off while paused: nothing is sent. */
    hold: async (paused: boolean) => {
      const { video: v, audio: a } = tracks.current;
      await engine.live('PATCH', `/${id.current}`, { paused });
      if (v && camOn) await (paused ? v.mute() : v.unmute());
      if (a && micOn) await (paused ? a.mute() : a.unmute());
    },
  };
}
