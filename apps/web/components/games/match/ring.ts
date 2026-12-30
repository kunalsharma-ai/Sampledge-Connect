'use client';
import * as React from 'react';
import { inAppToneFor, planInAppNotification } from '@sampledge/contracts';
import { toApiUrl } from '@/lib/config';
import { useNotificationPrefs } from '@/lib/notification-prefs';
import { playTone } from '@/lib/notification-sounds';
import { useMyStatus } from '@/lib/status';
import { vibrate } from '@/lib/vibrate';

const RINGS = 3;
const EVERY_MS = 3500;

/**
 * Somebody is there: an opponent, a challenge, an invitation. It rings up to three times while the card waits for an
 * answer, in the tone the person chose for Games, or a fanfare. `id` is the one the push carries, so both together ring
 * once. Silent when games, sounds or everything is switched off or muted.
 */
export function useMatchRing(id: string, waiting = true) {
  const { prefs } = useNotificationPrefs();
  const { dnd } = useMyStatus();
  const now = React.useRef({ prefs, dnd });
  now.current = { prefs, dnd };
  React.useEffect(() => {
    if (!waiting) return;
    let n = 0;
    const ring = () => {
      const { prefs: p, dnd: quiet } = now.current;
      const plan = planInAppNotification(
        p,
        { category: 'games', title: '', body: '' },
        { dnd: quiet },
      );
      if (plan.sound && inAppToneFor(p, 'games')) {
        const own = 'url' in plan.sound ? toApiUrl(plan.sound.url) : plan.sound.tone;
        void playTone(n ? `${id}#${n}` : id, own === 'tone-chime' ? 'tone-fanfare' : own, p.volume);
      }
      if (plan.vibrate) vibrate([80, 60, 80]);
      n++;
    };
    ring();
    const t = setInterval(() => (n < RINGS ? ring() : clearInterval(t)), EVERY_MS);
    return () => clearInterval(t);
  }, [id, waiting]);
}
