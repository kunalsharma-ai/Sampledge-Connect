import type { Metadata } from 'next';
import { CallVideoPlayer } from '@/components/workspace/call-video-player';

export const metadata: Metadata = { title: 'Play a video in your call' };

/**
 * A plain player for Jitsi Meet calls (and any call app): pick a video on this device, then
 * share this tab in the call with its sound. Nothing is uploaded.
 */
export default function PlayPage() {
  return <CallVideoPlayer />;
}
