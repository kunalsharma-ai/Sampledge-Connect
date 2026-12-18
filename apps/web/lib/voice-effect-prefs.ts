'use client';
import * as React from 'react';
import {
  DEFAULT_VOICE_EFFECT_PREFS,
  VoiceEffectPrefsSchema,
  type NoiseLevel,
  type VoiceEffectPrefs,
} from '@sampledge/contracts';
import { callNoiseLevel, setCallNoiseLevel } from './voice-changer';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

const PREFS_KEY = 'calls.voiceEffects';
const PENDING_KEY = 'calls.voiceEffects.pending';

/**
 * My own voice presets, favourite effects and recently used effects. Saved on my account
 * (GET/PUT /v1/me/voice-effects) so every device has them; cached on this device and queued
 * while offline, then sent on reconnect. Only settings: no audio is ever stored.
 *
 * Also holds my noise cancellation level (Off / Standard / Strong): whenever it loads or changes
 * here or on another device, the call in progress follows (lib/voice-changer.ts).
 */
export function useVoiceEffectPrefs() {
  const { getAccessToken } = useAuth();
  const { db, state } = useEngine();
  const [prefs, setPrefs] = React.useState<VoiceEffectPrefs>(() => ({
    ...DEFAULT_VOICE_EFFECT_PREFS,
    // Before anything is loaded, show the level this device already uses.
    noise: callNoiseLevel(),
  }));
  const [version, setVersion] = React.useState(0);
  const online = state.online;

  React.useEffect(() => {
    void db.meta.get(PREFS_KEY).then((row) => {
      const ok = row ? VoiceEffectPrefsSchema.safeParse(row.value) : null;
      if (ok?.success) setPrefs(ok.data);
    });
  }, [db]);

  useEngineChange(['meetings'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'meetings' && e.area === 'voice_effects'))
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
          await apiRequest('PUT', '/v1/me/voice-effects', { token, body: pending.value });
          await db.meta.delete(PENDING_KEY);
        }
        const p = await apiRequest<VoiceEffectPrefs>('GET', '/v1/me/voice-effects', { token });
        if (cancelled) return;
        setPrefs(p);
        if (p.noise !== callNoiseLevel()) void setCallNoiseLevel(p.noise);
        void db.meta.put({ key: PREFS_KEY, value: p });
      } catch {
        /* offline: keep the cached ones */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [online, version, db, getAccessToken]);

  const latest = React.useRef(prefs);
  latest.current = prefs;
  const save = React.useCallback(
    (update: (p: VoiceEffectPrefs) => VoiceEffectPrefs) => {
      const parsed = VoiceEffectPrefsSchema.safeParse(update(latest.current));
      if (!parsed.success) return;
      const next = parsed.data;
      latest.current = next;
      setPrefs(next);
      if (next.noise !== callNoiseLevel()) void setCallNoiseLevel(next.noise);
      void (async () => {
        await db.meta.put({ key: PREFS_KEY, value: next });
        await db.meta.put({ key: PENDING_KEY, value: next });
        try {
          await apiRequest('PUT', '/v1/me/voice-effects', {
            token: await getAccessToken(),
            body: next,
          });
          await db.meta.delete(PENDING_KEY);
        } catch {
          /* stays pending; sent on reconnect */
        }
      })();
    },
    [db, getAccessToken],
  );

  const setNoise = React.useCallback((noise: NoiseLevel) => save((p) => ({ ...p, noise })), [save]);

  return { prefs, save, setNoise };
}
