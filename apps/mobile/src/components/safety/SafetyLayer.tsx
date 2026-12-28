import { router } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SAFETY_CATEGORY_INFO, SAFETY_SURFACE_LABELS } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { secureStorage } from '../../db/secureStorage';
import { safetyStore, type SafetyBlock, type SafetyLock } from '../../lib/safetyLock';
import { useApp } from '../../state/AppProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { HazardSign, Pulse } from './art';
import { Fact, SafetyButton, safetyStyles as ss } from './bits';
import { SuspensionScreen } from './SuspensionScreen';

const KEY = 'safety_lock';

/**
 * One layer over the whole phone app, also when signed out (docs/safety.md): the warning when
 * something you wrote was blocked, and the suspension screen while the account is locked.
 */
export function SafetyLayer() {
  const { block, lock } = useSyncExternalStore(safetyStore.subscribe, safetyStore.get);
  const { signOut } = useApp();
  // The screen is still there after closing the app.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    void secureStorage
      .get(KEY)
      .then((v) => v && !safetyStore.get().lock && safetyStore.setLock(JSON.parse(v) as SafetyLock))
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (!loaded) return;
    void (lock ? secureStorage.set(KEY, JSON.stringify(lock)) : secureStorage.delete(KEY)).catch(
      () => undefined,
    );
  }, [lock, loaded]);
  if (lock)
    return (
      <Modal visible animationType="fade" onRequestClose={() => undefined} statusBarTranslucent>
        <SuspensionScreen
          key={lock.token}
          lock={lock}
          onSignIn={() => {
            void signOut()
              .catch(() => undefined)
              .then(() => {
                safetyStore.setLock(null);
                router.replace('/sign-in');
              });
          }}
        />
      </Modal>
    );
  return block ? <BlockWarning block={block} /> : null;
}

const days = (h: number) => (h % 24 === 0 && h >= 72 ? `${h / 24} days` : `${h} hours`);

function BlockWarning({ block: b }: { block: SafetyBlock }) {
  const t = useT();
  const { motion } = useTheme();
  const soft = b.kind === 'reword' || b.kind === 'held';
  const hue = soft ? '#ffb02e' : '#ff4858';
  const total = Math.min(12, b.strikes + b.warningsLeft + 1);
  const rise = useRef(new Animated.Value(motion.base ? 0 : 1)).current;
  useEffect(() => {
    Animated.spring(rise, {
      toValue: 1,
      damping: 14,
      stiffness: 170,
      useNativeDriver: true,
    }).start();
  }, [rise]);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={safetyStore.dismiss}>
      <View style={styles.shade}>
        <Animated.View
          testID="safety-warning"
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[
            styles.card,
            {
              borderColor: `${hue}88`,
              backgroundColor: soft ? '#21180c' : '#240b13',
              shadowColor: hue,
              opacity: rise,
              transform: [
                { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) },
                { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
              ],
            },
          ]}
        >
          <ScrollView contentContainerStyle={styles.content} bounces={false}>
            <Pulse color={hue} size={140}>
              <HazardSign amber={soft} />
            </Pulse>
            <Text variant="label" style={{ color: hue, letterSpacing: 2 }}>
              {(soft ? t('Not sent') : t('Blocked')).toUpperCase()}
            </Text>
            <Text variant="title" style={[ss.white, styles.middle]}>
              {soft ? t(b.title) : t(b.title).toUpperCase()}
            </Text>
            <Text style={[ss.soft, styles.middle]}>{t(b.text)}</Text>
            <View style={ss.facts}>
              <Fact label={t('Reason')} value={t(SAFETY_CATEGORY_INFO[b.category].label)} />
              <Fact label={t('Where')} value={t(SAFETY_SURFACE_LABELS[b.surface])} />
              {b.caseNo ? <Fact label={t('Case number')} value={b.caseNo} /> : null}
            </View>
            {b.kind === 'strike' ? (
              <>
                <View style={styles.steps}>
                  {Array.from({ length: total }, (_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.step,
                        { backgroundColor: i < b.strikes ? hue : 'rgba(255,255,255,0.18)' },
                      ]}
                    />
                  ))}
                </View>
                <Text variant="label" style={[ss.white, styles.middle]}>
                  {b.warningsLeft > 0
                    ? t('Warnings left before a suspension: {n}', { n: b.warningsLeft })
                    : b.nextSuspendHours === null
                      ? t(
                          'The next violation locks your account until a Console Admin has reviewed it.',
                        )
                      : t('The next violation suspends your account for {time} on every device.', {
                          time: days(b.nextSuspendHours),
                        })}
                </Text>
              </>
            ) : b.kind === 'mild' ? (
              <Text variant="label" style={[ss.white, styles.middle]}>
                {t('This one doesn’t count against you, but repeating it does.')}
              </Text>
            ) : null}
            <SafetyButton
              title={soft ? t('OK') : t('I understand')}
              amber={soft}
              onPress={safetyStore.dismiss}
            />
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: {
    flex: 1,
    backgroundColor: 'rgba(8,4,10,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '94%',
    borderRadius: 28,
    borderWidth: 1,
    shadowOpacity: 0.7,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 0 },
    elevation: 24,
  },
  content: { padding: 24, gap: 12, alignItems: 'center' },
  middle: { textAlign: 'center' },
  steps: { flexDirection: 'row', gap: 6, alignSelf: 'stretch' },
  step: { flex: 1, height: 7, borderRadius: 7 },
});
