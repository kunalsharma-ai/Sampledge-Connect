'use client';
import * as React from 'react';
import { cn } from '@sampledge/ui';
import { useLiveHost } from '@/lib/live-host';

/** Your own picture, straight from the camera. */
export function SelfView({ className }: { className?: string }) {
  const host = useLiveHost();
  const el = React.useRef<HTMLVideoElement>(null);
  const { video, camOn, blur } = host;
  React.useEffect(() => {
    const v = el.current;
    if (!v || !video || !camOn) return;
    video.attach(v);
    return () => void video.detach(v);
  }, [video, camOn, blur]);
  const front = video?.mediaStreamTrack.getSettings().facingMode !== 'environment';
  return (
    <video
      ref={el}
      autoPlay
      playsInline
      muted
      className={cn(className, front && '-scale-x-100', (!video || !camOn) && 'opacity-0')}
      data-testid="live-self"
    />
  );
}
