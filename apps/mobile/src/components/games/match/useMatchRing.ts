import { useEffect, useRef } from 'react';
import { Platform, Vibration } from 'react-native';
import { planInAppNotification } from '@sampledge/contracts';
import { useNotificationPrefs } from '../../../state/useNotificationPrefs';
import { playOnce } from '../../../lib/ringtone';
import { useWorkspace } from '../../../state/AppProvider';

const RINGS = 3;
const EVERY_MS = 3500;

/** Somebody is there: rings up to three times while the card waits (web: components/games/match/ring.ts). */
export function useMatchRing(id: string, waiting = true) {
  const { engine } = useWorkspace();
  const [prefs] = useNotificationPrefs();
  const now = useRef(prefs);
  now.current = prefs;
  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    const ring = () => {
      const p = now.current;
      const plan = planInAppNotification(p, { category: 'games', title: '', body: '' });
      if (plan.sound) {
        const own = 'url' in plan.sound ? engine.serverUrl(plan.sound.url) : plan.sound.tone;
        playOnce(own === 'tone-chime' ? 'tone-fanfare' : own, p.volume);
      }
      if (plan.vibrate && Platform.OS !== 'web') Vibration.vibrate([0, 80, 60, 80]);
      n++;
    };
    ring();
    const t = setInterval(() => (n < RINGS ? ring() : clearInterval(t)), EVERY_MS);
    return () => clearInterval(t);
  }, [id, waiting, engine]);
}
