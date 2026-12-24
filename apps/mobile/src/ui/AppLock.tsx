import { Ionicons } from '@expo/vector-icons';
import { BRAND_GRADIENTS } from '@sampledge/design-tokens';
import * as LocalAuthentication from 'expo-local-authentication';
import { LinearGradient } from 'expo-linear-gradient';
import Storage from 'expo-sqlite/kv-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { AnimatedLogo } from '../components/AnimatedLogo';
import { Text } from '../components/Text';
import { APP_LOCK_KEY, parseAppLock, shouldLock, type AppLockPrefs } from '../lib/appLock';
import { space } from '../theme/themes';
import { PressableScale } from './PressableScale';

interface Biometrics {
  /** The phone can unlock with a face or fingerprint and one is enrolled. */
  available: boolean;
  /** "Face ID", "Touch ID", "fingerprint" or "face unlock", for labels. */
  label: string;
}

interface AppLockValue {
  prefs: AppLockPrefs;
  setPrefs: (p: AppLockPrefs) => Promise<boolean>;
  biometrics: Biometrics;
  /** The lock screen is up: nothing may show over it. */
  locked: boolean;
}

const Ctx = createContext<AppLockValue | null>(null);

export function useAppLock(): AppLockValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAppLock outside AppLockProvider');
  return v;
}

async function detect(): Promise<Biometrics> {
  if (Platform.OS === 'web') return { available: false, label: 'biometrics' };
  try {
    const [hw, enrolled, types] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    const face = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
    const label =
      Platform.OS === 'ios'
        ? face
          ? 'Face ID'
          : 'Touch ID'
        : face
          ? 'face unlock'
          : 'fingerprint';
    return { available: hw && enrolled, label };
  } catch {
    return { available: false, label: 'biometrics' };
  }
}

/**
 * Asks for Face ID / fingerprint when the app opens or comes back after the chosen time, if
 * the person turned App lock on (Profile → Privacy and security). The phone passcode is
 * offered as a fallback by the system prompt.
 */
export function AppLockProvider({ children, active }: { children: ReactNode; active: boolean }) {
  const [prefs, setPrefsState] = useState<AppLockPrefs>(() => {
    try {
      return parseAppLock(Storage.getItemSync(APP_LOCK_KEY));
    } catch {
      return parseAppLock(null);
    }
  });
  const [biometrics, setBio] = useState<Biometrics>({ available: false, label: 'biometrics' });
  const [locked, setLocked] = useState(() => shouldLock(prefs, null, Date.now()));
  const away = useRef<number | null>(Date.now());

  useEffect(() => {
    void detect().then(setBio);
  }, []);

  const unlock = useCallback(async () => {
    try {
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock SampConnect',
        fallbackLabel: 'Use passcode',
      });
      if (r.success) setLocked(false);
    } catch {
      // Stay locked; the button can be tapped again.
    }
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') away.current = Date.now();
      if (s === 'active') {
        if (shouldLock(prefs, away.current, Date.now())) setLocked(true);
        away.current = null;
      }
    });
    return () => sub.remove();
  }, [prefs]);

  const show = locked && active && prefs.enabled && biometrics.available;
  useEffect(() => {
    if (show) void unlock();
  }, [show, unlock]);

  const setPrefs = useCallback(
    async (p: AppLockPrefs) => {
      // Turning it on needs one successful check, so nobody locks themselves out.
      if (p.enabled && !prefs.enabled) {
        const r = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Turn on App lock',
        }).catch(() => ({ success: false }));
        if (!r.success) return false;
      }
      setPrefsState(p);
      Storage.setItemSync(APP_LOCK_KEY, JSON.stringify(p));
      return true;
    },
    [prefs.enabled],
  );

  return (
    <Ctx.Provider value={{ prefs, setPrefs, biometrics, locked: show }}>
      {children}
      {show ? (
        <Animated.View entering={FadeIn} exiting={FadeOut} style={StyleSheet.absoluteFill}>
          <LinearGradient
            colors={BRAND_GRADIENTS.aurora as unknown as [string, string, string]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.lock}
          >
            <AnimatedLogo size={84} mode="loading" />
            <Text variant="title" style={{ color: '#fff' }}>
              SampConnect is locked
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)', textAlign: 'center' }}>
              Unlock with {biometrics.label} to continue.
            </Text>
            <PressableScale
              onPress={() => void unlock()}
              haptic
              accessibilityRole="button"
              accessibilityLabel={`Unlock with ${biometrics.label}`}
              style={styles.btn}
            >
              <Ionicons name="finger-print" size={20} color="#1A35A8" />
              <Text variant="bodyStrong" style={{ color: '#1A35A8' }}>
                Unlock
              </Text>
            </PressableScale>
          </LinearGradient>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}

const styles = StyleSheet.create({
  lock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    padding: space.xl,
  },
  btn: {
    marginTop: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: '#fff',
    paddingHorizontal: 28,
    height: 50,
    borderRadius: 25,
  },
});
