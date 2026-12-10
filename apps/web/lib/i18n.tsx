'use client';
import * as React from 'react';
import { I18nProvider, useI18n } from '@sampledge/i18n/react';
import { isLanguageCode, type ActiveLanguage, type LanguageCode } from '@sampledge/i18n';
import { LANGUAGE_KEY } from './language-init';

const load = (): LanguageCode | null => {
  try {
    const v = localStorage.getItem(LANGUAGE_KEY);
    return isLanguageCode(v) ? v : null;
  } catch {
    return null;
  }
};
const persist = (c: LanguageCode | null) => {
  try {
    if (c) localStorage.setItem(LANGUAGE_KEY, c);
    else localStorage.removeItem(LANGUAGE_KEY);
  } catch {
    /* private mode: this tab only */
  }
};
const deviceLocales = () =>
  typeof navigator === 'undefined' ? ['en'] : (navigator.languages ?? [navigator.language]);
const onApplied = (a: ActiveLanguage) => {
  document.documentElement.lang = a.language;
  document.documentElement.dir = a.dir;
};

/** The language for the whole web app, sign-in included. */
export function WebI18nProvider({ children }: { children: React.ReactNode }) {
  return (
    <I18nProvider load={load} persist={persist} deviceLocales={deviceLocales} onApplied={onApplied}>
      <CrossTab />
      {children}
    </I18nProvider>
  );
}

/** Other tabs follow a pick made in one of them. */
function CrossTab() {
  const { setLanguage } = useI18n();
  React.useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== LANGUAGE_KEY) return;
      setLanguage(isLanguageCode(e.newValue) ? e.newValue : null, 'sync');
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, [setLanguage]);
  return null;
}
