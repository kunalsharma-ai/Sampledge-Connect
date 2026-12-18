'use client';
import {
  ANNOUNCEMENT_TEXT,
  announcementFor,
  announcementLanguage,
  announcementSoundId,
  type CallOutcome,
  type CallSoundPrefs,
} from '@sampledge/contracts';
import * as React from 'react';
import { soundUrl } from './call-sounds';

/** "Ringback tone off" on the calling screen: for this tab, until it is turned back on. */
let ringbackMuted = false;
const muteListeners = new Set<() => void>();
export function useRingbackMuted(): [boolean, (v: boolean) => void] {
  const v = React.useSyncExternalStore(
    (fn) => {
      muteListeners.add(fn);
      return () => muteListeners.delete(fn);
    },
    () => ringbackMuted,
    () => false,
  );
  return [
    v,
    (next) => {
      ringbackMuted = next;
      for (const fn of muteListeners) fn();
    },
  ];
}

/**
 * Plays the voice announcement for a call that wasn't picked up (docs/call-status.md): the
 * busy tone first for "busy", then the recorded voice in the person's language, voice and
 * speed. Recorded clips only (public/sounds/announcements): no speech service is called.
 *
 * One announcement at a time, once per call: a second call for the same key is ignored, and
 * starting another sound (a new call, a preview) stops it.
 */
let current: { stop(): void } | null = null;
const played = new Set<string>();

export function stopAnnouncement() {
  current?.stop();
  current = null;
}

export function announcementText(outcome: CallOutcome, prefs: CallSoundPrefs, appLanguage: string) {
  const id = announcementFor(outcome);
  if (!id) return null;
  return ANNOUNCEMENT_TEXT[announcementLanguage(prefs.announceLanguage, appLanguage)][id];
}

export function playAnnouncement(opts: {
  /** Same key twice plays once (the call id). Null always plays (Replay, previews). */
  key: string | null;
  outcome: CallOutcome;
  prefs: CallSoundPrefs;
  appLanguage: string;
  onDone?: () => void;
}): boolean {
  const { key, outcome, prefs } = opts;
  const id = announcementFor(outcome);
  if (key) {
    if (played.has(key)) return false;
    played.add(key);
  }
  stopAnnouncement();
  const steps: string[] = [];
  if (outcome === 'busy' && prefs.busyTone !== 'none') steps.push(soundUrl(prefs.busyTone));
  if (id && prefs.announce) {
    const lang = announcementLanguage(prefs.announceLanguage, opts.appLanguage);
    steps.push(
      `/sounds/announcements/${announcementSoundId(lang, prefs.announceVoice, prefs.announceSpeed, id)}.mp3`,
    );
  }
  if (!steps.length) {
    opts.onDone?.();
    return false;
  }
  let stopped = false;
  let audio: HTMLAudioElement | null = null;
  const volume = Math.max(0, Math.min(1, prefs.announceVolume / 100));
  const run = (i: number) => {
    if (stopped) return;
    if (i >= steps.length) {
      current = null;
      opts.onDone?.();
      return;
    }
    audio = new Audio(steps[i]);
    audio.volume = volume;
    audio.onended = () => run(i + 1);
    audio.onerror = () => run(i + 1);
    // Blocked autoplay (no click yet on this page): the text is on screen instead.
    void audio.play().catch(() => run(i + 1));
  };
  current = {
    stop: () => {
      stopped = true;
      audio?.pause();
      if (audio) audio.src = '';
    },
  };
  run(0);
  return true;
}
