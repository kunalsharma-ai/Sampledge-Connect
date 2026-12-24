'use client';
import * as React from 'react';
import { needsNoiseReducer, voiceDsp } from '@sampledge/contracts';
import {
  VOICE_OFF,
  useCallNoise,
  voiceEffectActive,
  type VoiceControl,
  type VoiceEffectState,
} from './voice-changer';

/**
 * Voice effects and High noise cancellation on a Jitsi call. The microphone is inside Jitsi's own
 * page, so SampConnect tells the script it ships with its Jitsi server
 * (deploy/jitsi/sampconnect-voice.js) what to do; that page runs the same audio engine as our
 * own calls. A Jitsi server without the script never says it is ready: `ready` stays false.
 */
export function useJitsiVoice(
  frame: React.RefObject<HTMLIFrameElement | null>,
  url: string | null,
): { ready: boolean; error: string | null; control: VoiceControl } {
  const [ready, setReady] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [state, setState] = React.useState<VoiceEffectState>(VOICE_OFF);
  const [hold, setHold] = React.useState(false);
  const denoise = needsNoiseReducer(useCallNoise().level);

  React.useEffect(() => {
    setReady(false);
    setError(null);
    setHold(false);
    // Every call starts with the normal voice.
    setState(VOICE_OFF);
    if (!url) return;
    const origin = new URL(url).origin;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as { sampconnect?: string; error?: string | null } | null;
      if (m?.sampconnect === 'voice-ready') setReady(true);
      else if (m?.sampconnect === 'voice-state') {
        setError(m.error ?? null);
        if (m.error)
          setState((s) => ({
            ...s,
            on: false,
            error: s.on
              ? 'The voice changer couldn’t start in this call. Your normal voice is being sent.'
              : null,
          }));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [url, frame]);

  const params = React.useMemo(
    () => (voiceEffectActive(state) ? voiceDsp(state.settings) : null),
    [state],
  );
  React.useEffect(() => {
    if (!ready || !url) return;
    frame.current?.contentWindow?.postMessage(
      { sampconnect: 'voice', params, denoise, hold },
      new URL(url).origin,
    );
  }, [ready, url, frame, params, denoise, hold]);

  const control = React.useMemo<VoiceControl>(
    () => ({
      state,
      set: (patch) => setState((s) => ({ ...s, ...patch, error: null })),
      room: null,
      openMic: async () => {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        return {
          track: stream.getAudioTracks()[0]!,
          close: () => stream.getTracks().forEach((t) => t.stop()),
        };
      },
      holdMic: async () => {
        setHold(true);
        return () => setHold(false);
      },
    }),
    [state],
  );
  return { ready, error, control };
}
