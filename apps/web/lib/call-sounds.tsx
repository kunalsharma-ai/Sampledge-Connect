'use client';
import { vibrate as vibrateDevice } from './vibrate';
import * as React from 'react';
import { embedQuiet } from './embed';
import {
  CallSoundPrefsSchema,
  DEFAULT_CALL_SOUND_PREFS,
  RING_VIBRATION_PATTERN,
  type CallCueId,
  type CallSoundPrefs,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/**
 * Call sounds on the web: SampConnect's own ringtones (public/sounds, made by
 * scripts/make-ringtones.mjs), the person's choices (saved to their account, so every device
 * rings the same way), and the browser rules around audio.
 *
 * Browsers only play sound after the person has interacted with the page. We "unlock" audio
 * on the first click or key press of the session; until then an incoming call still shows
 * (and the tab title flashes) and the screen offers a button to turn the sound on.
 */
export const soundUrl = (id: string) => `/sounds/${id}.mp3`;

const PREFS_KEY = 'calls.sounds';
const PENDING_KEY = 'calls.sounds.pending';

interface CallSoundsValue {
  prefs: CallSoundPrefs;
  save(patch: Partial<CallSoundPrefs>): void;
  reset(): void;
  /** Whether this tab may play sound yet (the person has clicked or typed). */
  unlocked: boolean;
  unlock(): void;
}

const Ctx = React.createContext<CallSoundsValue | null>(null);

let audioUnlocked = false;
const unlockListeners = new Set<() => void>();
function markUnlocked() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  for (const fn of unlockListeners) fn();
}

export function CallSoundsProvider({ children }: { children: React.ReactNode }) {
  const { getAccessToken } = useAuth();
  const { db, state } = useEngine();
  const [prefs, setPrefs] = React.useState<CallSoundPrefs>(DEFAULT_CALL_SOUND_PREFS);
  const [version, setVersion] = React.useState(0);
  const [unlocked, setUnlocked] = React.useState(audioUnlocked);
  const online = state.online;

  // First click or key press anywhere unlocks audio for the rest of the session.
  React.useEffect(() => {
    const done = () => setUnlocked(true);
    unlockListeners.add(done);
    const onGesture = () => {
      // A silent play() inside the gesture is what browsers count as permission.
      const a = new Audio(soundUrl('connected'));
      a.volume = 0;
      void a
        .play()
        .then(() => {
          a.pause();
          markUnlocked();
        })
        .catch(() => undefined);
    };
    window.addEventListener('pointerdown', onGesture, { capture: true });
    window.addEventListener('keydown', onGesture, { capture: true });
    return () => {
      unlockListeners.delete(done);
      window.removeEventListener('pointerdown', onGesture, { capture: true });
      window.removeEventListener('keydown', onGesture, { capture: true });
    };
  }, []);

  React.useEffect(() => {
    void db.meta.get(PREFS_KEY).then((row) => {
      const ok = row ? CallSoundPrefsSchema.safeParse(row.value) : null;
      if (ok?.success) setPrefs(ok.data);
    });
  }, [db]);

  // Changed on another of my devices.
  useEngineChange(['meetings'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'meetings' && e.area === 'call_sounds'))
      setVersion((v) => v + 1);
  });

  React.useEffect(() => {
    if (!online) return;
    let cancelled = false;
    void (async () => {
      try {
        const token = await getAccessToken();
        const pending = await db.meta.get(PENDING_KEY);
        if (pending) {
          await apiRequest('PUT', '/v1/me/call-sounds', { token, body: pending.value });
          await db.meta.delete(PENDING_KEY);
        }
        const p = await apiRequest<CallSoundPrefs>('GET', '/v1/me/call-sounds', { token });
        if (cancelled) return;
        setPrefs(p);
        void db.meta.put({ key: PREFS_KEY, value: p });
      } catch {
        /* offline: keep the cached choice */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [online, version, db, getAccessToken]);

  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const push = React.useCallback(
    (next: CallSoundPrefs) => {
      setPrefs(next);
      void db.meta.put({ key: PREFS_KEY, value: next });
      void db.meta.put({ key: PENDING_KEY, value: next });
      // Sliders send many changes; save the last one.
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void (async () => {
          try {
            await apiRequest('PUT', '/v1/me/call-sounds', {
              token: await getAccessToken(),
              body: next,
            });
            await db.meta.delete(PENDING_KEY);
          } catch {
            /* stays pending; sent on reconnect */
          }
        })();
      }, 400);
    },
    [db, getAccessToken],
  );

  const value = React.useMemo<CallSoundsValue>(
    () => ({
      prefs,
      save: (patch) => push({ ...prefs, ...patch }),
      reset: () => push(DEFAULT_CALL_SOUND_PREFS),
      unlocked,
      unlock: markUnlocked,
    }),
    [prefs, push, unlocked],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCallSounds(): CallSoundsValue {
  const v = React.useContext(Ctx);
  if (!v) throw new Error('useCallSounds outside CallSoundsProvider');
  return v;
}

/**
 * Loops a ringtone while `id` is set: at the chosen volume, with vibration on phones and
 * tablets that support it. Stops the moment `id` becomes null (answered, declined, ended).
 * Returns whether the browser refused to play (no interaction with the page yet).
 */
export function useLoopingSound(
  id: string | null,
  opts: { volume: number; vibrate?: boolean },
): { blocked: boolean; retry(): void } {
  const [blocked, setBlocked] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const volume = opts.volume;
  const vibrate = !!opts.vibrate;
  React.useEffect(() => {
    // Hidden inside SampForce: no ring there (lib/embed.ts).
    if (!id || embedQuiet()) {
      setBlocked(false);
      return;
    }
    const audio = new Audio(id.includes('/') ? id : soundUrl(id));
    audio.loop = true;
    audio.volume = Math.max(0, Math.min(1, volume / 100));
    let stopped = false;
    void audio.play().then(
      () => setBlocked(false),
      () => {
        if (!stopped) setBlocked(true);
      },
    );
    let buzz: ReturnType<typeof setInterval> | null = null;
    if (vibrate && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      const pattern: number[] = [...RING_VIBRATION_PATTERN].slice(1);
      const run = () => vibrateDevice(pattern);
      run();
      buzz = setInterval(
        run,
        pattern.reduce((a: number, b: number) => a + b, 0),
      );
    }
    return () => {
      stopped = true;
      audio.pause();
      audio.src = '';
      if (buzz) clearInterval(buzz);
      if (vibrate && 'vibrate' in navigator) navigator.vibrate(0);
    };
  }, [id, volume, vibrate, attempt]);
  return { blocked, retry: () => setAttempt((a) => a + 1) };
}

/** Plays a short sound once (missed call, connected, hung up). Silently skipped if blocked. */
export function playOnce(id: CallCueId | string, volume = 70) {
  if (typeof window === 'undefined') return;
  const a = new Audio(soundUrl(id));
  a.volume = Math.max(0, Math.min(1, volume / 100));
  void a.play().catch(() => undefined);
}

/** Preview player for the settings screen: one sound at a time. */
export function usePreview() {
  const [playing, setPlaying] = React.useState<string | null>(null);
  const ref = React.useRef<HTMLAudioElement | null>(null);
  const stop = React.useCallback(() => {
    ref.current?.pause();
    ref.current = null;
    setPlaying(null);
  }, []);
  const play = React.useCallback(
    (id: string, volume: number) => {
      stop();
      if (id === 'none' || id === 'same') return;
      const a = new Audio(soundUrl(id));
      a.volume = Math.max(0.05, volume / 100);
      a.onended = () => setPlaying((p) => (p === id ? null : p));
      ref.current = a;
      setPlaying(id);
      markUnlocked();
      void a.play().catch(() => setPlaying(null));
    },
    [stop],
  );
  React.useEffect(() => stop, [stop]);
  return { playing, play, stop };
}
