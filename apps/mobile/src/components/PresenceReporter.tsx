import { useEffect, useRef, type ReactNode } from 'react';
import { AppState, View } from 'react-native';
import { useApp } from '../state/AppProvider';
import { usePresenceSettings } from '../state/hooks';

/**
 * Tells the server whether you are using SampConnect on this phone (docs/presence.md):
 * touches inside the app count as active; no touch for your Away delay counts as idle; the app
 * in the background counts as background. Nothing outside SampConnect is observed, and once the
 * OS suspends the app its connection drops and you go offline after a short grace period.
 */
export function PresenceReporter({ children }: { children: ReactNode }) {
  const engine = useApp().workspace?.engine ?? null;
  const { awayAfterMinutes } = usePresenceSettings();
  const last = useRef(Date.now());
  const throttle = useRef(0);

  useEffect(() => {
    if (!engine) return;
    const awayMs = awayAfterMinutes * 60_000;
    const evaluate = () => {
      if (AppState.currentState !== 'active') engine.setActivity('background');
      else engine.setActivity(Date.now() - last.current >= awayMs ? 'idle' : 'active');
    };
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') last.current = Date.now();
      evaluate();
    });
    const t = setInterval(evaluate, 15_000);
    evaluate();
    return () => {
      sub.remove();
      clearInterval(t);
    };
  }, [engine, awayAfterMinutes]);

  const touched = () => {
    const now = Date.now();
    last.current = now;
    if (now - throttle.current < 1000 || !engine) return;
    throttle.current = now;
    if (AppState.currentState === 'active') engine.setActivity('active');
  };

  return (
    <View style={{ flex: 1 }} onTouchStartCapture={touched}>
      {children}
    </View>
  );
}
