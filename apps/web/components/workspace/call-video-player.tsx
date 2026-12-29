'use client';
import * as React from 'react';
import { AppWindow, Film, Volume2 } from 'lucide-react';
import { CALL_SHARE_VIDEO_ACCEPT } from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { Wordmark } from '@/components/brand';

/**
 * Video player page (/play) for calls on Jitsi Meet: the video plays in this tab, and the
 * presenter shares the tab with "Also share tab audio" so everyone sees and hears it. On
 * SampConnect's own call engine "Play a video file" in the Share menu does this in one step.
 */
export function CallVideoPlayer() {
  const [file, setFile] = React.useState<{ name: string; url: string } | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => () => (file ? URL.revokeObjectURL(file.url) : undefined), [file]);
  React.useEffect(() => {
    document.title = file
      ? `▶ ${file.name} · SampConnect`
      : 'Play a video in your call · SampConnect';
  }, [file]);
  return (
    <main
      className="flex min-h-dvh flex-col bg-[#070b14] text-white"
      data-testid="call-video-player"
    >
      <header className="flex flex-wrap items-center gap-3 px-5 py-4">
        <span className="[&_*]:!text-white">
          <Wordmark animated />
        </span>
        <span className="text-meta text-white/60">Video player for calls</span>
        <span className="flex-1" />
        <Button variant="secondary" onClick={() => input.current?.click()}>
          <Film className="size-4" /> {file ? 'Pick another video' : 'Pick a video'}
        </Button>
        <input
          ref={input}
          type="file"
          accept={CALL_SHARE_VIDEO_ACCEPT}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) setFile({ name: f.name, url: URL.createObjectURL(f) });
          }}
        />
      </header>
      {file ? (
        <video
          key={file.url}
          src={file.url}
          controls
          autoPlay
          playsInline
          className="min-h-0 w-full flex-1 bg-black object-contain"
        />
      ) : (
        <div className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-white/10">
            <Film className="size-8 text-accent" />
          </div>
          <h1 className="font-display text-h2">Play a video for everyone in your call</h1>
          <ol className="space-y-3 text-left text-body text-white/80">
            <li className="flex gap-3">
              <Film className="mt-0.5 size-5 shrink-0 text-accent" />
              Pick a video from this device. It plays here and is never uploaded.
            </li>
            <li className="flex gap-3">
              <AppWindow className="mt-0.5 size-5 shrink-0 text-accent" />
              In the call, press Share screen and choose the tab named after your video.
            </li>
            <li className="flex gap-3">
              <Volume2 className="mt-0.5 size-5 shrink-0 text-accent" />
              Keep “Also share tab audio” switched on so everyone hears it.
            </li>
          </ol>
          <Button onClick={() => input.current?.click()}>Pick a video</Button>
        </div>
      )}
    </main>
  );
}
