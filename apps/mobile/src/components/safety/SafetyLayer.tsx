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
import { HazardSign, HazardTape, Pulse, type HazardTone } from './art';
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

const days = (h: number) => (h % 24 === 0 && h >= 48 ? `${h / 24} days` : `${h} hours`);

const CHATS: SafetyBlock['surface'][] = ['chat_direct', 'chat_group', 'channel', 'community'];

function BlockWarning({ block: b }: { block: SafetyBlock }) {
  const t = useT();
  const { motion } = useTheme();
  const soft = b.kind === 'reword' || b.kind === 'held';
  // Amber, orange, red: louder with every warning (docs/safety.md → Warnings).
  const w = b.warning;
  const tone: HazardTone =
    soft || (w && w.number === 1 && w.of > 1) ? 'amber' : w && w.number < w.of ? 'orange' : 'red';
  const hue = { amber: '#ffb02e', orange: '#ff7a28', red: '#ff4858' }[tone];
  const loud = !soft && b.style !== 'calm';
  const { workspace } = useApp();
  const close = () => {
    // The warning closes at once; if saving fails, Account standing still offers it.
    if (w)
      void workspace?.engine
        .safety('POST', `/v1/safety/warnings/${encodeURIComponent(w.id)}/acknowledge`)
        .catch(() => undefined);
    safetyStore.dismiss();
  };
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
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => (w?.mustAcknowledge ? undefined : safetyStore.dismiss())}
    >
      <View style={styles.shade}>
        <Animated.View
          testID="safety-warning"
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[
            styles.card,
            {
              borderColor: `${hue}88`,
              backgroundColor: { amber: '#21180c', orange: '#25130a', red: '#240b13' }[tone],
              shadowColor: hue,
              opacity: rise,
              transform: [
                { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) },
                { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
              ],
            },
          ]}
        >
          {loud ? <HazardTape color={hue} /> : null}
          <ScrollView contentContainerStyle={styles.content} bounces={false}>
            <Pulse color={hue} size={140}>
              <HazardSign tone={tone} />
            </Pulse>
            <Text variant="label" style={{ color: hue, letterSpacing: 2 }}>
              {t('Content Safety Warning!').toUpperCase()}
            </Text>
            <Text variant="label" style={{ color: hue }}>
              {(soft
                ? t('Not sent')
                : w
                  ? t('Warning {n} of {total}', { n: w.number, total: w.of })
                  : t('Blocked')
              ).toUpperCase()}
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
                {w ? (
                  <View style={styles.lamps}>
                    {Array.from({ length: Math.min(w.of, 6) }, (_, i) => (
                      <View
                        key={i}
                        style={[
                          styles.lamp,
                          i < w.number && { backgroundColor: hue, borderColor: '#fff' },
                        ]}
                      >
                        <Text
                          variant="bodyStrong"
                          style={{ color: i < w.number ? '#1c0d05' : '#cbb0b4' }}
                        >
                          {i + 1}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Text variant="label" style={[ss.white, styles.middle]}>
                  {b.warningsLeft > 0
                    ? `${t('Warnings left before a suspension: {n}', { n: b.warningsLeft })}. ${t('After the final warning, the next violation suspends your account.')}`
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
            {CHATS.includes(b.surface) ? (
              <Text variant="meta" style={[ss.soft, styles.middle]}>
                {t('Your message is still in the chat, only for you. Edit it there or remove it.')}
              </Text>
            ) : null}
            <SafetyButton
              title={soft ? t('OK') : w ? t('I acknowledge this warning') : t('I understand')}
              amber={tone === 'amber'}
              orange={tone === 'orange'}
              onPress={close}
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
    overflow: 'hidden',
    shadowOpacity: 0.7,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 0 },
    elevation: 24,
  },
  content: { padding: 24, gap: 12, alignItems: 'center' },
  middle: { textAlign: 'center' },
  lamps: { flexDirection: 'row', gap: 12 },
  lamp: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
