import Storage from 'expo-sqlite/kv-store';
import { useEffect, type ReactNode } from 'react';
import { Alert, I18nManager, Platform } from 'react-native';
import { isLanguageCode, t, type ActiveLanguage, type LanguageCode } from '@sampledge/i18n';
import { I18nProvider } from '@sampledge/i18n/react';

/** This device's language choice (null: follow the phone). The account copy syncs on top. */
const KEY = 'sampconnect.language';

const load = (): LanguageCode | null => {
  try {
    const v = Storage.getItemSync(KEY);
    return isLanguageCode(v) ? v : null;
  } catch {
    return null;
  }
};
const persist = (c: LanguageCode | null) => {
  try {
    if (c) Storage.setItemSync(KEY, c);
    else Storage.removeItemSync(KEY);
  } catch {
    // The web preview's store may not be ready when the app starts; the account has a copy too.
  }
};

/** The phone's languages, best first (Hermes reports the device locale through Intl). */
const deviceLocales = (): readonly string[] => {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined')
    return navigator.languages ?? [navigator.language];
  try {
    return [Intl.DateTimeFormat().resolvedOptions().locale];
  } catch {
    return ['en'];
  }
};

let warnedRestart = false;
/**
 * Right-to-left languages (Arabic, Urdu, Hebrew, Persian) mirror the layout. On a phone the
 * mirror takes effect the next time the app starts, so say so once; on the web preview it
 * is immediate.
 */
function applyDirection(a: ActiveLanguage) {
  const rtl = a.dir === 'rtl';
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = a.language;
      document.documentElement.dir = a.dir;
    }
    return;
  }
  if (I18nManager.isRTL === rtl) return;
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  if (warnedRestart) return;
  warnedRestart = true;
  Alert.alert(
    t('Restart SampConnect'),
    rtl
      ? t('Close and reopen the app to switch to a right-to-left layout.')
      : t('Close and reopen the app to switch to a left-to-right layout.'),
  );
}

export function MobileI18nProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    // Let right-to-left languages mirror the layout once they're chosen.
    if (Platform.OS !== 'web') I18nManager.allowRTL(true);
  }, []);
  return (
    <I18nProvider
      load={load}
      persist={persist}
      deviceLocales={deviceLocales}
      onApplied={applyDirection}
    >
      {children}
    </I18nProvider>
  );
}
