import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Animated, Linking, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SECURITY_LEVEL_INFO, type LinkVerdict, type SecurityNotice } from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { securityGate } from '../../lib/securityGate';
import { useApp } from '../../state/AppProvider';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { Pulse, WarnShield } from '../safety/art';
import { Fact, SafetyButton, safetyStyles as ss } from '../safety/bits';

type Tone = 'red' | 'amber' | 'blue';
const HUE: Record<Tone, string> = { red: '#ff4858', amber: '#ffb02e', blue: '#60a5fa' };
const BACK: Record<Tone, string> = { red: '#240b13', amber: '#21180c', blue: '#0b1728' };
const toneOf = (level: string): Tone =>
  level === 'critical' || level === 'high'
    ? 'red'
    : level === 'pending' || level === 'safe'
      ? 'blue'
      : 'amber';

/**
 * Over the whole phone app (docs/security.md): the gate's warnings about files and links, and
 * "where does this link go?" before a website opens.
 */
export function SecurityLayer() {
  const { shown, leaving } = useSyncExternalStore(securityGate.subscribe, securityGate.get);
  if (shown) return <Notice notice={shown.notice} asks={!!shown.answer} />;
  return leaving ? <Leaving key={leaving} url={leaving} /> : null;
}

function Card({
  tone,
  sign,
  testID,
  onClose,
  actions,
  children,
}: {
  tone: Tone;
  sign: 'warning' | 'bug' | 'scan';
  testID: string;
  onClose: () => void;
  /** Stay in view while a long explanation scrolls. */
  actions: ReactNode;
  children: ReactNode;
}) {
  const { motion } = useTheme();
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
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.shade}>
        <Animated.View
          testID={testID}
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[
            styles.card,
            {
              borderColor: `${HUE[tone]}88`,
              backgroundColor: BACK[tone],
              shadowColor: HUE[tone],
              opacity: rise,
              transform: [
                { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) },
              ],
            },
          ]}
        >
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} bounces={false}>
            <Pulse color={HUE[tone]} size={132}>
              <WarnShield tone={tone} sign={sign} />
            </Pulse>
            {children}
          </ScrollView>
          <View style={styles.actions}>{actions}</View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const Label = ({ tone, text }: { tone: Tone; text: string }) => (
  <Text variant="label" style={{ color: HUE[tone], letterSpacing: 2 }}>
    {text.toUpperCase()}
  </Text>
);
const Reasons = ({ items }: { items: string[] }) => {
  const t = useT();
  return (
    <View style={styles.reasons}>
      {items.map((r) => (
        <Text key={r} variant="body" style={ss.white}>
          • {t(r)}
        </Text>
      ))}
    </View>
  );
};

function Notice({ notice: n, asks }: { notice: SecurityNotice; asks: boolean }) {
  const t = useT();
  const tone = toneOf(n.level);
  return (
    <Card
      tone={tone}
      sign={n.level === 'critical' ? 'bug' : n.level === 'pending' ? 'scan' : 'warning'}
      testID="security-notice"
      onClose={securityGate.close}
      actions={
        <>
          {' '}
          <SafetyButton
            title={
              asks
                ? t(
                    n.subject === 'link'
                      ? 'Don’t send, remove the link'
                      : 'Don’t send, remove the file',
                  )
                : n.level === 'pending'
                  ? t('Keep waiting')
                  : t('I understand')
            }
            amber={tone === 'amber'}
            blue={tone === 'blue'}
            onPress={securityGate.close}
          />
          {asks ? (
            <SafetyButton
              title={t('I know it, send anyway')}
              quiet
              onPress={() => securityGate.answer(true)}
            />
          ) : null}
        </>
      }
    >
      <Label
        tone={tone}
        text={n.rule === 'members' ? t('Kept safe') : t(SECURITY_LEVEL_INFO[n.level].label)}
      />
      <Text variant="title" style={[ss.white, styles.middle]}>
        {t(n.title)}
      </Text>
      <Text style={[styles.soft, styles.middle]}>{t(n.text)}</Text>
      <View style={styles.item}>
        <Text variant="label" style={[ss.white, styles.middle]} numberOfLines={3}>
          {n.item}
        </Text>
        {n.destination ? (
          <Text variant="meta" style={[styles.soft, styles.middle]}>
            {t('Really opens:')} {n.destination}
          </Text>
        ) : null}
      </View>
      {n.level !== 'pending' && n.reasons.length ? <Reasons items={n.reasons} /> : null}
      {n.rule === 'members' ? null : (
        <View style={ss.facts}>
          <Fact
            label={t('Status')}
            value={t(
              n.level === 'pending'
                ? 'Scan running'
                : n.level === 'unverified'
                  ? 'Scan incomplete'
                  : 'Scan finished',
            )}
          />
          {n.ref ? <Fact label={t('Reference')} value={n.ref} /> : null}
        </View>
      )}
      <Text variant="label" style={[ss.white, styles.middle]}>
        {t(n.advice)}
      </Text>
    </Card>
  );
}

function Leaving({ url }: { url: string }) {
  const t = useT();
  const engine = useApp().workspace?.engine;
  const [verdict, setVerdict] = useState<LinkVerdict | 'unknown' | null>(null);
  const host = /^https?:\/\/(?:[^/?#]*@)?([^/?#:]+)/i.exec(url)?.[1] ?? url;
  useEffect(() => {
    let stale = false;
    const ask = engine
      ? engine.security<LinkVerdict>('POST', '/v1/security/links/check', { url })
      : Promise.reject(new Error('signed out'));
    ask.then(
      (v) => !stale && setVerdict(v),
      () => !stale && setVerdict('unknown'),
    );
    return () => {
      stale = true;
    };
  }, [engine, url]);
  const close = () => securityGate.leave(null);
  const known = verdict && verdict !== 'unknown' ? verdict : null;
  const danger = known?.level === 'high' || known?.level === 'critical';
  const tone = toneOf(known?.level ?? (verdict ? 'low' : 'pending'));
  return (
    <Card
      tone={tone}
      sign={verdict ? 'warning' : 'scan'}
      testID="link-question"
      onClose={close}
      actions={
        <>
          {' '}
          <SafetyButton
            title={t('Stay here')}
            amber={tone === 'amber'}
            blue={tone === 'blue'}
            onPress={close}
          />
          {danger ? null : (
            <SafetyButton
              title={t('Open the website')}
              quiet
              disabled={!verdict}
              onPress={() => {
                close();
                void Linking.openURL(url).catch(() => undefined);
              }}
            />
          )}
        </>
      }
    >
      <Label tone={tone} text={danger ? t('Dangerous link') : t('You are leaving SampConnect')} />
      <Text variant="title" style={[ss.white, styles.middle]}>
        {danger ? t('This link was not opened') : t('This link goes to')}
      </Text>
      <Text variant="title" testID="link-host" style={[styles.middle, { color: HUE[tone] }]}>
        {known?.destination ?? host}
      </Text>
      <View style={styles.item}>
        <Text variant="meta" style={[ss.white, styles.middle]} numberOfLines={4}>
          {url}
        </Text>
        {known?.destination && known.destination !== host ? (
          <Text variant="meta" style={[styles.soft, styles.middle]}>
            {t('The link says {host}, but it opens another website.', { host })}
          </Text>
        ) : null}
      </View>
      {known?.reasons.length ? (
        <Reasons items={known.reasons} />
      ) : (
        <Text style={[styles.soft, styles.middle]}>
          {verdict === null
            ? t('Checking the website…')
            : verdict === 'unknown'
              ? t('The website could not be checked right now. Open it only if you know it.')
              : t(
                  'No known threat was found. Still, never type a password unless you know the website.',
                )}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  shade: {
    flex: 1,
    backgroundColor: 'rgba(4,8,16,0.84)',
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
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { padding: 24, paddingBottom: 10, gap: 12, alignItems: 'center' },
  actions: { paddingHorizontal: 24, paddingBottom: 20, gap: 4 },
  middle: { textAlign: 'center' },
  soft: { color: '#d8dfea' },
  item: {
    alignSelf: 'stretch',
    borderRadius: 14,
    padding: 12,
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  reasons: { alignSelf: 'stretch', gap: 6 },
});
