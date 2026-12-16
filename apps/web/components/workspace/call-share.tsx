'use client';
import * as React from 'react';
import {
  AppWindow,
  Film,
  Monitor,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  ScreenShareOff,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CALL_SHARE_VIDEO_ACCEPT, formatShareTime } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useCalls, type CurrentCall } from '@/lib/calls';
import { canShareVideoFile, type VideoFileShare, type VideoShareState } from '@/lib/call-share';

const item =
  'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40';

/**
 * The Share menu of a video call: screen or window, a tab with its sound, or a video file
 * played for everyone. Only one person shares at a time.
 */
export function SharePanel({
  cur,
  otherSharer,
  close,
}: {
  cur: CurrentCall;
  /** Someone else is sharing right now (their name). */
  otherSharer: string | null;
  close: () => void;
}) {
  const calls = useCalls();
  const lp = cur.room.localParticipant;
  const mine = lp.isScreenShareEnabled || !!cur.videoShare;
  const fileRef = React.useRef<HTMLInputElement>(null);
  const canFile = canShareVideoFile();
  const canScreen =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  const busy = !!otherSharer;
  return (
    <div className="space-y-1" data-testid="share-panel">
      <p className="px-1 pb-1 text-label">Share</p>
      {busy ? (
        <p className="mx-1 mb-1 rounded-lg bg-white/10 px-3 py-2 text-[12px] text-white/75">
          {otherSharer} is sharing. You can share when they stop.
        </p>
      ) : null}
      {mine ? (
        <button
          className={item}
          onClick={() => {
            void calls.stopSharing();
            close();
          }}
          data-testid="share-stop"
        >
          <ScreenShareOff className="mt-0.5 size-5 text-[#ff6b6b]" />
          <span>
            <span className="block text-label">
              {cur.videoShare ? 'Stop playing the video' : 'Stop presenting'}
            </span>
            <span className="block text-[11px] text-white/55">Everyone goes back to the call.</span>
          </span>
        </button>
      ) : null}
      <button
        className={item}
        disabled={busy || !canScreen}
        onClick={() => {
          close();
          void calls.shareScreen('screen');
        }}
        data-testid="share-screen"
      >
        <Monitor className="mt-0.5 size-5 text-accent" />
        <span>
          <span className="block text-label">
            {mine && !cur.videoShare ? 'Share something else' : 'Share your screen or a window'}
          </span>
          <span className="block text-[11px] text-white/55">
            Slides, documents, apps. On Windows and ChromeOS tick “Share system audio” to send sound
            too.
          </span>
        </span>
      </button>
      <button
        className={item}
        disabled={busy || !canScreen}
        onClick={() => {
          close();
          void calls.shareScreen('tab');
        }}
        data-testid="share-tab"
      >
        <AppWindow className="mt-0.5 size-5 text-accent" />
        <span>
          <span className="block text-label">Share a tab with sound</span>
          <span className="block text-[11px] text-white/55">
            Best for YouTube or any video playing in a browser tab. Keep “Also share tab audio”
            switched on.
          </span>
        </span>
      </button>
      <button
        className={item}
        disabled={busy || !canFile}
        onClick={() => fileRef.current?.click()}
        data-testid="share-video"
      >
        <Film className="mt-0.5 size-5 text-accent" />
        <span>
          <span className="block text-label">
            {cur.videoShare ? 'Play a different video' : 'Play a video file'}
          </span>
          <span className="block text-[11px] text-white/55">
            {canFile
              ? 'Pick an MP4, WebM or MOV. Everyone sees and hears it in full quality; you control play, pause and seek. The file stays on your device.'
              : 'Not available in this browser. Use Chrome, Edge or Firefox.'}
          </span>
        </span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept={CALL_SHARE_VIDEO_ACCEPT}
        className="hidden"
        data-testid="share-video-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          close();
          void calls.shareVideoFile(f);
        }}
      />
    </div>
  );
}

export function useVideoShareState(share: VideoFileShare | null): VideoShareState | null {
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => (share ? share.subscribe(force) : undefined), [share]);
  return share ? share.state : null;
}

/** The presenter's player controls, over the shared picture. */
export function VideoShareControls({ share }: { share: VideoFileShare }) {
  const s = useVideoShareState(share);
  const calls = useCalls();
  const [scrub, setScrub] = React.useState<number | null>(null);
  if (!s) return null;
  const pos = scrub ?? s.current;
  const btn = 'flex size-9 items-center justify-center rounded-full hover:bg-white/15';
  return (
    <div
      className="absolute inset-x-3 bottom-3 rounded-xl border border-white/10 bg-black/70 px-3 py-2 backdrop-blur"
      data-testid="video-share-controls"
    >
      <div className="flex items-center gap-2 text-[11px] tabular-nums text-white/75">
        <span>{formatShareTime(pos)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(1, s.duration)}
          step={0.1}
          value={Math.min(pos, s.duration || pos)}
          aria-label="Seek"
          className="h-1 flex-1 cursor-pointer accent-[var(--accent,#3B82F6)]"
          onChange={(e) => setScrub(Number(e.target.value))}
          onPointerUp={() => {
            if (scrub !== null) share.seek(scrub);
            setScrub(null);
          }}
          onKeyUp={() => {
            if (scrub !== null) share.seek(scrub);
            setScrub(null);
          }}
        />
        <span>{formatShareTime(s.duration)}</span>
      </div>
      <div className="mt-1 flex items-center gap-1">
        <button className={btn} aria-label="Back 10 seconds" onClick={() => share.skip(-10)}>
          <RotateCcw className="size-4" />
        </button>
        <button
          className="flex size-10 items-center justify-center rounded-full bg-white text-[#0b1220] hover:opacity-90"
          aria-label={
            s.playing ? 'Pause for everyone' : s.ended ? 'Play again' : 'Play for everyone'
          }
          onClick={() => void share.togglePlay()}
          data-testid="video-share-play"
        >
          {s.playing ? <Pause className="size-5" /> : <Play className="size-5 translate-x-px" />}
        </button>
        <button className={btn} aria-label="Forward 10 seconds" onClick={() => share.skip(10)}>
          <RotateCw className="size-4" />
        </button>
        <button
          className={cn(btn, s.loop && 'text-accent')}
          aria-label={s.loop ? 'Stop repeating' : 'Repeat'}
          aria-pressed={s.loop}
          onClick={() => share.setLoop(!s.loop)}
        >
          <Repeat className="size-4" />
        </button>
        <p className="mx-2 min-w-0 flex-1 truncate text-meta text-white/80" title={s.title}>
          {s.title}
        </p>
        <button
          className={btn}
          aria-label={s.muted ? 'Unmute for me' : 'Mute for me'}
          title="Only changes what you hear. Everyone else hears the full soundtrack."
          onClick={() => share.toggleMute()}
        >
          {s.muted || s.volume === 0 ? (
            <VolumeX className="size-4" />
          ) : s.volume < 0.5 ? (
            <Volume1 className="size-4" />
          ) : (
            <Volume2 className="size-4" />
          )}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.muted ? 0 : s.volume}
          aria-label="My volume"
          className="hidden h-1 w-20 cursor-pointer sm:block"
          onChange={(e) => share.setVolume(Number(e.target.value))}
        />
        <button
          className="ml-1 flex items-center gap-1.5 rounded-full bg-[#ff6b6b] px-3 py-1.5 text-meta font-semibold text-white hover:opacity-90"
          onClick={() => void calls.stopSharing()}
          data-testid="video-share-stop"
        >
          <X className="size-3.5" /> Stop
        </button>
      </div>
    </div>
  );
}

/** A one-line hint after sharing starts (no sound shared, no sound track...). */
export function ShareNotice({ text }: { text: string | null }) {
  const calls = useCalls();
  if (!text) return null;
  return (
    <div
      role="status"
      data-testid="share-notice"
      className="mx-4 mb-2 flex items-start gap-2 rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-meta text-white/85 sm:mx-6"
    >
      <Volume2 className="mt-0.5 size-4 shrink-0 text-accent" />
      <span className="flex-1">{text}</span>
      <button aria-label="Dismiss" onClick={calls.clearShareNotice} className="text-white/70">
        <X className="size-4" />
      </button>
    </div>
  );
}
