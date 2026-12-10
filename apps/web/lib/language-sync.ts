'use client';
import * as React from 'react';
import { isLanguageCode, type LanguageCode } from '@sampledge/i18n';
import { useI18n } from '@sampledge/i18n/react';
import type { LanguageState } from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

const ACTION_KEY = 'my-language';

/**
 * Keeps the language in step with the account once signed in (work and personal accounts):
 * a pick here is queued for the server (works offline) and reaches every other device live
 * (`language:changed`); the account's saved language applies at sign-in and on reconnect.
 * A pick made on the sign-in page before any account had one is saved to the account.
 */
export function useLanguageSync() {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const { choice, setLanguage, onUserChoice } = useI18n();
  const online = state.connectivity === 'online';
  const choiceRef = React.useRef(choice);
  choiceRef.current = choice;

  const queue = React.useCallback(
    (language: LanguageCode | null) =>
      void engine.queueAction({
        key: ACTION_KEY,
        method: 'PUT',
        path: '/v1/me/language',
        body: { language },
        label: 'Change language',
      }),
    [engine],
  );

  React.useEffect(() => onUserChoice(queue), [onUserChoice, queue]);

  const refresh = React.useCallback(async () => {
    try {
      // A change still waiting in the queue wins over the server's older copy.
      if (await db.actions.get(ACTION_KEY)) return;
      const r = await apiRequest<LanguageState>('GET', '/v1/me/language', {
        token: await getAccessToken(),
      });
      if (isLanguageCode(r.language)) {
        if (r.language !== choiceRef.current) setLanguage(r.language, 'sync');
      } else if (choiceRef.current) queue(choiceRef.current);
    } catch {
      /* offline: keep this device's choice */
    }
  }, [db, getAccessToken, queue, setLanguage]);

  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['language'], (e) => {
    if (e.type === 'language') setLanguage(isLanguageCode(e.language) ? e.language : null, 'sync');
    else void refresh();
  });
}

/** Mount once inside the signed-in app. Renders nothing. */
export function LanguageSync() {
  useLanguageSync();
  return null;
}
