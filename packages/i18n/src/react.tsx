import * as React from 'react';
import { matchLanguage, type LanguageCode } from '@sampledge/contracts';
import { activate, getActive, onLanguageChange, type ActiveLanguage } from './runtime.js';
import { onRegionChange } from './region.js';
import type { TFunction } from './translate.js';

export type ChoiceSource = 'user' | 'sync';

export interface I18nContextValue extends ActiveLanguage {
  /** What the person picked; null follows the device's language. */
  choice: LanguageCode | null;
  /** The device's own language, used when `choice` is null. */
  deviceLanguage: LanguageCode;
  /**
   * Switches language. 'user' (the default) is a pick on this device and is reported to
   * `onUserChoice` listeners so it can be saved to the account; 'sync' is a change that came
   * from the account (another device) and is only applied.
   */
  setLanguage: (choice: LanguageCode | null, source?: ChoiceSource) => void;
  /** Hears picks made on this device (the account sync uses it). */
  onUserChoice: (l: (choice: LanguageCode | null) => void) => () => void;
}

const Ctx = React.createContext<I18nContextValue | null>(null);

export interface I18nProviderProps {
  /** Reads the choice saved on this device (null: none). */
  load: () => LanguageCode | null | Promise<LanguageCode | null>;
  /** Saves the choice on this device. */
  persist: (choice: LanguageCode | null) => void | Promise<void>;
  /** The device's preferred locales, best first (navigator.languages, the phone's locales). */
  deviceLocales: () => readonly string[];
  /** Called after each switch, e.g. to set <html lang dir> or the phone's RTL layout. */
  onApplied?: (a: ActiveLanguage) => void;
  children: React.ReactNode;
}

export function I18nProvider({
  load,
  persist,
  deviceLocales,
  onApplied,
  children,
}: I18nProviderProps) {
  const [active, setActive] = React.useState<ActiveLanguage>(getActive);
  const [choice, setChoice] = React.useState<LanguageCode | null>(null);
  const deviceLanguage = React.useMemo(() => matchLanguage(deviceLocales()), [deviceLocales]);
  // Times, dates and numbers changed: what is on screen is written again.
  const [region, regionChanged] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => onRegionChange(regionChanged), []);
  const userListeners = React.useRef(new Set<(c: LanguageCode | null) => void>());
  const applied = React.useRef(onApplied);
  applied.current = onApplied;

  React.useEffect(
    () =>
      onLanguageChange((a) => {
        setActive(a);
        applied.current?.(a);
      }),
    [],
  );

  const apply = React.useCallback(
    (c: LanguageCode | null) => void activate(c ?? deviceLanguage, deviceLocales()),
    [deviceLanguage, deviceLocales],
  );

  React.useEffect(() => {
    let alive = true;
    void Promise.resolve(load()).then(
      (saved) => {
        if (!alive) return;
        setChoice(saved);
        apply(saved);
      },
      () => apply(null),
    );
    return () => {
      alive = false;
    };
    // Load once; later changes go through setLanguage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLanguage = React.useCallback(
    (c: LanguageCode | null, source: ChoiceSource = 'user') => {
      setChoice(c);
      void persist(c);
      apply(c);
      if (source === 'user') userListeners.current.forEach((l) => l(c));
    },
    [apply, persist],
  );

  const onUserChoice = React.useCallback((l: (c: LanguageCode | null) => void) => {
    userListeners.current.add(l);
    return () => void userListeners.current.delete(l);
  }, []);

  const value = React.useMemo<I18nContextValue>(
    () => ({ ...active, choice, deviceLanguage, setLanguage, onUserChoice }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `region` is read by the formatters
    [region, active, choice, deviceLanguage, setLanguage, onUserChoice],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The language in use, its formatters, and the switch. */
export function useI18n(): I18nContextValue {
  const v = React.useContext(Ctx);
  if (v) return v;
  // Outside a provider (tests, isolated previews): English, no switching.
  const a = getActive();
  return {
    ...a,
    choice: null,
    deviceLanguage: a.language,
    setLanguage: () => undefined,
    onUserChoice: () => () => undefined,
  };
}

/** `const t = useT(); t('Send')` – re-renders when the language changes. */
export function useT(): TFunction {
  return useI18n().t;
}

/** Translates a string in JSX: <T>Send</T>, <T vars={{ name }}>Hello {'{name}'}</T>. */
export function T({
  children,
  vars,
}: {
  children: string;
  vars?: Record<string, string | number>;
}) {
  const t = useT();
  return <>{t(children, vars)}</>;
}

/**
 * Puts React elements (links, bold text…) into a translated sentence, so the whole sentence
 * is one string for translators: `rich(t('I agree to the {terms}.'), { terms: <Link…/> })`.
 * Call t() without vars so the `{name}` markers stay in the text.
 */
export function rich(text: string, parts: Record<string, React.ReactNode>): React.ReactNode {
  const pieces = text.split(/\{(\w+)\}/);
  return pieces.map((p, i) =>
    i % 2 === 1 ? <React.Fragment key={i}>{p in parts ? parts[p] : `{${p}}`}</React.Fragment> : p,
  );
}
