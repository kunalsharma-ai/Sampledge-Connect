import { useEffect, useRef } from 'react';
import { isLanguageCode } from '@sampledge/i18n';
import { useI18n } from '@sampledge/i18n/react';
import { useApp } from '../state/AppProvider';

/**
 * Keeps the app language in step with the account (work and personal accounts): picks made
 * here are queued for the server (works offline); the account's language applies at sign-in,
 * on reconnect and live from your other devices (`language:changed`). A pick made before
 * the account had one (on the sign-in screen) is saved to it. Renders nothing.
 */
export function LanguageSync() {
  const { sessionState, workspace } = useApp();
  const { choice, setLanguage, onUserChoice } = useI18n();
  const engine = workspace?.engine;
  const choiceRef = useRef(choice);
  choiceRef.current = choice;

  useEffect(() => {
    if (!engine || sessionState !== 'active') return;
    let alive = true;
    const offPick = onUserChoice((c) => void engine.setLanguage(c).catch(() => undefined));
    const apply = (raw: unknown, fromAccount: boolean) => {
      if (!alive) return;
      if (isLanguageCode(raw)) {
        if (raw !== choiceRef.current) setLanguage(raw, 'sync');
      } else if (raw === null && !fromAccount) setLanguage(null, 'sync');
      else if (choiceRef.current) void engine.setLanguage(choiceRef.current).catch(() => undefined);
    };
    void engine.getLanguage().then(
      (l) => apply(l ?? undefined, true),
      () => undefined,
    );
    const off = engine.events.on('language', (e) => apply(e.language, !e.live));
    return () => {
      alive = false;
      offPick();
      off();
    };
  }, [engine, sessionState, setLanguage, onUserChoice]);

  return null;
}
