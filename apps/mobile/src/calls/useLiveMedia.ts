import {
  LIVE_VIDEO,
  type LiveJoin,
  type LiveQuality,
  type LiveSummary,
} from '@sampledge/contracts';
import {
  ConnectionQuality,
  DisconnectReason,
  LocalAudioTrack,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPreset,
  createLocalAudioTrack,
  createLocalVideoTrack,
  type Participant,
  type TrackPublication,
} from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultOutput } from '../lib/audioRoute';
import { netErrorText } from '../components/NetworkBits';
import { useWorkspace } from '../state/AppProvider';
import { TransportError } from '../sync/transport';
import {
  listAudioOutputs,
  playRemoteAudio,
  selectAudioOutput,
  setupCallMedia,
  startCallAudio,
  stopCallAudio,
  stopRemoteAudio,
} from './mediaSetup';

/** What CallVideo draws. */
export interface LivePicture {
  participant: Participant;
  publication: TrackPublication;
}
export type LiveLink = 'connecting' | 'on' | 'lost' | 'elsewhere';

/** The server said no, as opposed to being out of reach or busy. */
const refused = (e: unknown) =>
  e instanceof TransportError &&
  ['FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'VALIDATION_FAILED'].includes(e.code ?? '');
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function onSpeaker(room: Room) {
  const first = defaultOutput(await listAudioOutputs().catch(() => []), true);
  if (first) await selectAudioOutput(room, first).catch(() => undefined);
}

/** Watching: the host's picture and sound, joined again by itself after a drop. */
export function useWatching(liveId: string, on: boolean) {
  const { engine } = useWorkspace();
  const [link, setLink] = useState<LiveLink>('connecting');
  const [picture, setPicture] = useState<LivePicture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [weak, setWeak] = useState(false);
  const [silent, setSilentState] = useState(false);
  const silentNow = useRef(false);
  const [again, setAgain] = useState(0);
  const room = useRef<Room | null>(null);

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
      const look = () => {
        const host = [...r.remoteParticipants.values()][0];
        const pub = host?.getTrackPublication(Track.Source.Camera);
        setPicture(
          host && pub?.track && !pub.isMuted ? { participant: host, publication: pub } : null,
        );
      };
      const retry = () => {
        if (stop || room.current !== r) return;
        setLink('lost');
        setPicture(null);
        void later(wait).then(() => (stop ? undefined : join()));
        wait = Math.min(wait * 2, 15_000);
      };
      r.on(RoomEvent.TrackSubscribed, (t) => {
        if (t.kind === Track.Kind.Audio) {
          playRemoteAudio(t);
          (t as { setVolume?: (v: number) => void }).setVolume?.(silentNow.current ? 0 : 1);
        }
        look();
      })
        .on(RoomEvent.TrackUnsubscribed, (t) => {
          if (t.kind === Track.Kind.Audio) stopRemoteAudio(t);
          look();
        })
        .on(RoomEvent.TrackMuted, look)
        .on(RoomEvent.TrackUnmuted, look)
        .on(RoomEvent.ConnectionQualityChanged, (q, p) => {
          if (p === r.localParticipant)
            setWeak(q === ConnectionQuality.Poor || q === ConnectionQuality.Lost);
        })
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
        setLink('on');
        look();
        await onSpeaker(r);
      } catch (e) {
        if (stop) return;
        // Full, not allowed, over: said once, tried again only when asked.
        if (refused(e)) return setError(netErrorText(e));
        retry();
      }
    };
    void startCallAudio().then(() => (stop ? undefined : join()));
    return () => {
      stop = true;
      const r = room.current;
      room.current = null;
      for (const p of r?.remoteParticipants.values() ?? [])
        for (const pub of p.audioTrackPublications.values())
          if (pub.track) stopRemoteAudio(pub.track);
      void r?.disconnect();
      void stopCallAudio();
      setPicture(null);
    };
  }, [engine, liveId, on, again]);

  return {
    link,
    picture,
    weak,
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

/** Going live from the phone: camera and microphone first, then the connection. */
export function useBroadcast(quality: LiveQuality) {
  const { engine } = useWorkspace();
  const [phase, setPhase] = useState<'setup' | 'connecting' | 'live' | 'ended'>('setup');
  const [liveId, setLiveId] = useState<string | null>(null);
  const [video, setVideo] = useState<LocalVideoTrack | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [link, setLink] = useState<LiveLink>('on');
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
  const top = LIVE_VIDEO[quality].top;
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
    void r?.disconnect();
    void stopCallAudio();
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
      setSummary(
        s ?? (await engine.live<LiveSummary>('GET', `/${id.current}/summary`).catch(() => null)),
      );
      setPhase('ended');
    },
    [engine, close],
  );

  const connect = useCallback(
    async (given?: LiveJoin): Promise<void> => {
      const j = given ?? (await engine.live<LiveJoin>('POST', `/${id.current}/join`));
      const r = new Room({ dynacast: true, stopLocalTrackOnUnpublish: false });
      r.on(RoomEvent.Reconnecting, () => setLink('lost'))
        .on(RoomEvent.Reconnected, () => setLink('on'))
        .on(RoomEvent.Disconnected, (why) => {
          if (room.current !== r || over.current || ending.current) return;
          room.current = null;
          if (why === DisconnectReason.DUPLICATE_IDENTITY) return setLink('elsewhere');
          void (async () => {
            setLink('lost');
            for (let wait = 1_000; !over.current; wait = Math.min(wait * 2, 10_000))
              try {
                return await connect();
              } catch (e) {
                if (refused(e)) return ended();
                await later(wait);
              }
          })();
        });
      await startCallAudio();
      await r.connect(j.join.url, j.join.token, { autoSubscribe: false });
      if (over.current) return void r.disconnect();
      room.current = r;
      const q = LIVE_VIDEO[j.live.quality];
      const { video: v, audio: a } = tracks.current;
      if (v)
        await r.localParticipant.publishTrack(v, {
          source: Track.Source.Camera,
          simulcast: true,
          videoEncoding: { maxBitrate: q.top.maxBitrate, maxFramerate: q.top.fps },
          videoSimulcastLayers: q.lower.map(layerOf),
          degradationPreference: 'balanced',
        });
      if (a)
        await r.localParticipant.publishTrack(a, {
          source: Track.Source.Microphone,
          dtx: true,
          red: true,
        });
      setLink('on');
    },
    [engine, ended],
  );

  return {
    phase,
    liveId,
    picture: video
      ? ({
          participant: {},
          publication: { track: video, source: Track.Source.Camera, trackSid: video.sid },
        } as unknown as LivePicture)
      : null,
    camOn,
    micOn,
    mediaError,
    link,
    front,
    summary,
    open,
    ended,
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
        void stopCallAudio();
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
