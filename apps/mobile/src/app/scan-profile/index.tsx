import { Ionicons } from '@expo/vector-icons';
import { checkScannability, type ScannedCard } from '@sampledge/contracts';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { withVoiceShortcut } from '../../components/voice/VoiceShortcut';
import { Avatar } from '../../components/Avatar';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { CardProfile } from '../../components/scan/CardProfile';
import { InsightsPanel } from '../../components/scan/InsightsPanel';
import { PrivacyPanel } from '../../components/scan/PrivacyPanel';
import { QrCardView } from '../../components/scan/QrCardView';
import { SharePanel, useShareActions } from '../../components/scan/SharePanel';
import { ScanMeter, Studio } from '../../components/scan/Studio';
import { useInsights, useMyCard, useScanned } from '../../components/scan/useScan';
import { CountUp } from '../../components/home/Dashboard';
import { cardSvg, type PngSource } from '../../lib/scanCard';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const TABS = [
  { key: 'code', label: 'My code', icon: 'qr-code-outline' },
  { key: 'design', label: 'Design', icon: 'color-palette-outline' },
  { key: 'share', label: 'Share', icon: 'share-social-outline' },
  { key: 'scanned', label: 'Scanned', icon: 'albums-outline' },
  { key: 'insights', label: 'Insights', icon: 'stats-chart-outline' },
  { key: 'privacy', label: 'Privacy', icon: 'shield-checkmark-outline' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** Your QR card: show it, design it, share it, see who scanned it, and scan other people's. */
export default function ScanProfile() {
  const { theme } = useTheme();
  const c = theme.colors;
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'code');
  const { card, loading, error, update, reload } = useMyCard();
  const { width } = useWindowDimensions();
  const ref = useRef<PngSource>(null);
  const svg = useMemo(() => (card ? cardSvg(card) : null), [card]);

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Scan Profile',
          headerRight: withVoiceShortcut(() => (
            <Pressable
              onPress={() => router.push('/scan-profile/scan')}
              accessibilityRole="button"
              accessibilityLabel="Scan a QR code"
              hitSlop={10}
            >
              <Ionicons name="scan" size={22} color={c.accent} />
            </Pressable>
          )),
        }}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 0 }}
        contentContainerStyle={styles.tabs}
        accessibilityRole="tablist"
      >
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              aria-selected={on}
              style={[
                styles.tab,
                on
                  ? { backgroundColor: c.accent }
                  : { backgroundColor: alpha(c.text, 0.06), borderColor: c.border, borderWidth: 1 },
              ]}
            >
              <Ionicons name={t.icon} size={15} color={on ? c.onAccent : c.textMuted} />
              <Text variant="label" tone={on ? 'onAccent' : 'muted'}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!card || !svg ? (
        <View style={styles.center}>
          {loading ? (
            <ActivityIndicator color={c.accent} />
          ) : (
            <>
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {error ?? 'Could not load your card.'}
              </Text>
              <Pressable onPress={() => void reload()} accessibilityRole="button">
                <Text tone="accent">Try again</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: space.lg, paddingBottom: 120, gap: space.lg }}
          keyboardShouldPersistTaps="handled"
        >
          {tab === 'code' ? (
            <MyCode card={card} svg={svg} source={ref} width={width} onTab={setTab} />
          ) : tab === 'design' ? (
            <Studio card={card} onSave={(design) => update({ design })} />
          ) : tab === 'share' ? (
            <>
              <View style={{ alignItems: 'center' }}>
                <QrCardView ref={ref} card={svg} width={Math.min(width - 64, 240)} />
              </View>
              <SharePanel
                card={card}
                svg={svg}
                source={ref}
                onSaveMessage={(message) => update({ message })}
              />
            </>
          ) : tab === 'scanned' ? (
            <ScannedList />
          ) : tab === 'insights' ? (
            <InsightsPanel />
          ) : (
            <PrivacyPanel card={card} update={update} />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function MyCode({
  card,
  svg,
  source,
  width,
  onTab,
}: {
  card: NonNullable<ReturnType<typeof useMyCard>['card']>;
  svg: ReturnType<typeof cardSvg>;
  source: React.RefObject<PngSource | null>;
  width: number;
  onTab: (t: Tab) => void;
}) {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const { run, busy } = useShareActions(card, svg, source);
  const check = checkScannability(card.settings.design);
  const insights = useInsights('30d');
  const totals = insights.data?.totals;
  const glow = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(0)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const flip = useRef(new Animated.Value(0)).current;
  const [flipped, setFlipped] = useState(false);
  useEffect(() => {
    Animated.spring(rise, { toValue: 1, useNativeDriver: true, friction: 7 }).start();
    if (reducedMotion) return;
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(glow, {
            toValue: 1,
            duration: 2200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(glow, {
            toValue: 0,
            duration: 2200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(sweep, {
            toValue: 1,
            duration: 2600,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(sweep, { toValue: 0, duration: 0, useNativeDriver: true }),
          Animated.delay(1800),
        ]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [glow, rise, sweep, reducedMotion]);
  const turn = () => {
    const to = flipped ? 0 : 1;
    setFlipped(!flipped);
    Animated.spring(flip, { toValue: to, useNativeDriver: true, friction: 8, tension: 40 }).start();
  };
  const cardW = Math.min(width - space.lg * 4, 320);
  const first = card.preview.displayName.split(' ')[0];
  const [a, b] = card.settings.design.canvas.colors;
  const live = card.settings.active;
  const front = flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const back = flip.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  // backfaceVisibility is not honoured everywhere (web): swap the faces at the half-turn too.
  const frontOpacity = flip.interpolate({
    inputRange: [0, 0.5, 0.501, 1],
    outputRange: [1, 1, 0, 0],
    extrapolate: 'clamp',
  });
  const backOpacity = flip.interpolate({
    inputRange: [0, 0.5, 0.501, 1],
    outputRange: [0, 0, 1, 1],
    extrapolate: 'clamp',
  });

  const tiles: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    hint: string;
    colors: [string, string];
    onPress: () => void;
    busy?: boolean;
  }[] = [
    {
      icon: 'share-social',
      label: 'Share',
      hint: 'Any app',
      colors: ['#2952E3', '#7C5CFF'],
      busy: busy === 'native',
      onPress: () => void run('native', card.settings.message),
    },
    {
      icon: 'logo-whatsapp',
      label: 'WhatsApp',
      hint: 'Send the card',
      colors: ['#128C4A', '#25D366'],
      busy: busy === 'whatsapp',
      onPress: () => void run('whatsapp', card.settings.message),
    },
    {
      icon: 'color-palette',
      label: 'Customize',
      hint: 'Colours, logo',
      colors: ['#E5487A', '#F59E0B'],
      onPress: () => onTab('design'),
    },
    {
      icon: 'scan',
      label: 'Scan a code',
      hint: 'Camera',
      colors: ['#0EA5A0', '#12825C'],
      onPress: () => router.push('/scan-profile/scan'),
    },
    {
      icon: 'stats-chart',
      label: 'Insights',
      hint: 'Scans, visits',
      colors: ['#6D28D9', '#2952E3'],
      onPress: () => onTab('insights'),
    },
    {
      icon: 'shield-checkmark',
      label: 'Privacy',
      hint: 'Who sees what',
      colors: ['#334155', '#64748B'],
      onPress: () => onTab('privacy'),
    },
  ];

  return (
    <>
      {/* Stage: greeting, live pill, the card that flips to your profile */}
      <View style={styles.stage} testID="scan-stage">
        <LinearGradient
          colors={['#0B1530', '#111C3D', '#0B1220']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.orb,
            {
              top: -60,
              right: -50,
              opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.7] }),
              transform: [
                { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.15] }) },
              ],
            },
          ]}
        >
          <LinearGradient
            colors={[a, b]}
            style={[StyleSheet.absoluteFill, { borderRadius: 999 }]}
          />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.orb,
            {
              bottom: -80,
              left: -60,
              width: 200,
              height: 200,
              opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.2] }),
            },
          ]}
        >
          <LinearGradient
            colors={['#12825C', '#F5B83D']}
            style={[StyleSheet.absoluteFill, { borderRadius: 999 }]}
          />
        </Animated.View>

        <View style={{ gap: 6, alignSelf: 'stretch' }}>
          <View style={{ flexDirection: 'row' }}>
            <View
              style={[styles.pill, { backgroundColor: alpha(live ? '#22C55E' : '#EF4444', 0.18) }]}
            >
              <Animated.View
                style={[
                  styles.dot,
                  {
                    backgroundColor: live ? '#22C55E' : '#EF4444',
                    opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }),
                  },
                ]}
              />
              <Text variant="meta" style={{ color: '#fff' }}>
                {!live
                  ? 'Turned off: nobody can open your card'
                  : card.settings.access === 'everyone'
                    ? 'Live for everyone with the link'
                    : 'Live for signed-in people'}
              </Text>
            </View>
          </View>
          <Text variant="title" style={{ color: '#fff' }}>
            Hi {first}, here’s your code
          </Text>
          <Text variant="meta" style={{ color: alpha('#ffffff', 0.7) }}>
            Anyone who scans it gets your profile in one tap, even without SampConnect.
          </Text>
        </View>

        <Animated.View
          style={{
            marginTop: space.lg,
            width: cardW,
            opacity: rise,
            transform: [
              { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            ],
          }}
        >
          <Animated.View
            style={[
              styles.face,
              { opacity: frontOpacity, transform: [{ perspective: 1000 }, { rotateY: front }] },
            ]}
            pointerEvents={flipped ? 'none' : 'auto'}
          >
            <View style={{ overflow: 'hidden', borderRadius: 20 }}>
              <QrCardView ref={source} card={svg} width={cardW} />
              {!reducedMotion ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.scanLine,
                    {
                      transform: [
                        {
                          translateY: sweep.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, cardW * 1.4],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <LinearGradient
                    colors={['transparent', alpha(b, 0.5), 'transparent']}
                    style={StyleSheet.absoluteFill}
                  />
                </Animated.View>
              ) : null}
            </View>
          </Animated.View>
          <Animated.View
            style={[
              styles.face,
              StyleSheet.absoluteFill,
              { opacity: backOpacity, transform: [{ perspective: 1000 }, { rotateY: back }] },
            ]}
            pointerEvents={flipped ? 'auto' : 'none'}
          >
            <ScrollView style={{ borderRadius: 20 }} nestedScrollEnabled>
              <CardProfile card={card.preview} />
            </ScrollView>
          </Animated.View>
        </Animated.View>

        <Pressable
          onPress={turn}
          accessibilityRole="button"
          accessibilityLabel={flipped ? 'Show my QR code' : 'Flip: how others see your card'}
          testID="scan-flip"
          style={({ pressed }) => [styles.flipBtn, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="sync" size={16} color="#fff" />
          <Text variant="label" style={{ color: '#fff' }}>
            {flipped ? 'Show my QR code' : 'Flip: how others see it'}
          </Text>
        </Pressable>
      </View>

      {/* Last 30 days */}
      <View style={styles.statRow}>
        {(
          [
            ['Scans', totals?.scans, 'scan-outline'],
            ['Profile views', totals?.visits, 'eye-outline'],
            ['Unique visitors', totals?.uniqueVisitors, 'person-outline'],
          ] as const
        ).map(([label, v, icon]) => (
          <Pressable
            key={label}
            onPress={() => onTab('insights')}
            accessibilityRole="button"
            accessibilityLabel={`${v ?? 0} ${label} in the last 30 days`}
            style={[styles.stat, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          >
            <Ionicons name={icon} size={16} color={c.accent} />
            {v === undefined ? (
              <Text variant="title">–</Text>
            ) : (
              <CountUp value={v} variant="heading" />
            )}
            <Text variant="meta" tone="muted" numberOfLines={1} style={{ fontSize: 11 }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.tiles}>
        {tiles.map((t) => (
          <Pressable
            key={t.label}
            onPress={t.onPress}
            disabled={t.busy}
            accessibilityRole="button"
            accessibilityLabel={t.label}
            style={({ pressed }) => [
              styles.tile,
              { transform: [{ scale: pressed ? 0.96 : 1 }], opacity: t.busy ? 0.6 : 1 },
            ]}
          >
            <LinearGradient
              colors={t.colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            {t.busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Ionicons name={t.icon} size={24} color="#fff" />
            )}
            <Text variant="label" style={{ color: '#fff' }} numberOfLines={1}>
              {t.label}
            </Text>
            <Text variant="meta" style={{ color: alpha('#ffffff', 0.75), fontSize: 11 }}>
              {t.hint}
            </Text>
          </Pressable>
        ))}
      </View>

      <Glass style={{ padding: space.md, gap: space.sm }}>
        <Pressable
          onPress={() =>
            void Clipboard.setStringAsync(card.url).then(() => Alert.alert('Link copied', card.url))
          }
          accessibilityRole="button"
          accessibilityLabel={`Copy link ${card.url}`}
          style={[styles.link, { borderColor: c.border, backgroundColor: alpha(c.text, 0.04) }]}
        >
          <Ionicons name="link" size={16} color={c.accent} />
          <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
            {card.url.replace(/^https?:\/\//, '')}
          </Text>
          <Ionicons name="copy-outline" size={16} color={c.textMuted} />
        </Pressable>
        <ScanMeter score={check.score} ok={check.ok} />
        <Pressable
          onPress={() => onTab('share')}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
        >
          <Ionicons name="download-outline" size={16} color={c.accent} />
          <Text variant="label" tone="accent">
            Save as picture, PDF or contact card
          </Text>
        </Pressable>
      </Glass>
    </>
  );
}

function ScannedList() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { items } = useScanned();
  if (!items) return <ActivityIndicator color={c.accent} />;
  return (
    <View style={{ gap: space.md }}>
      <Pressable
        onPress={() => router.push('/scan-profile/scan')}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.scanCta,
          { backgroundColor: c.accent, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Ionicons name="scan" size={20} color={c.onAccent} />
        <Text variant="bodyStrong" tone="onAccent">
          Scan a QR code
        </Text>
      </Pressable>
      <Text variant="meta" tone="muted">
        Cards you scanned, on all your devices. Bookmark the ones to keep at the top.
      </Text>
      {items.length === 0 ? (
        <Text tone="subtle">Nothing scanned yet.</Text>
      ) : (
        <Glass>
          {items.map((s: ScannedCard, i) => (
            <Pressable
              key={s.code}
              onPress={() =>
                router.push({ pathname: '/scan-profile/card/[code]', params: { code: s.code } })
              }
              onLongPress={() =>
                Alert.alert(s.displayName, 'Remove from your scanned list?', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: () => void engine.forgetScanned(s.code),
                  },
                ])
              }
              accessibilityRole="button"
              accessibilityLabel={s.displayName}
              style={[
                styles.scannedRow,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
              ]}
            >
              <Avatar name={s.displayName} size={42} uri={s.avatarUrl} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {s.displayName}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {[s.headline, s.organizationName].filter(Boolean).join(' · ') ||
                    `Scanned ${new Date(s.scannedAt).toLocaleDateString()}`}
                </Text>
              </View>
              <Pressable
                onPress={() => void engine.setScannedSaved(s.code, !s.saved)}
                accessibilityRole="button"
                accessibilityLabel={s.saved ? 'Remove bookmark' : 'Bookmark'}
                hitSlop={10}
              >
                <Ionicons
                  name={s.saved ? 'bookmark' : 'bookmark-outline'}
                  size={20}
                  color={s.saved ? c.accent : c.textSubtle}
                />
              </Pressable>
            </Pressable>
          ))}
        </Glass>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    padding: space.xl,
  },
  stage: {
    borderRadius: 28,
    overflow: 'hidden',
    padding: space.lg,
    alignItems: 'center',
  },
  orb: { position: 'absolute', width: 240, height: 240, borderRadius: 999, overflow: 'hidden' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  face: { backfaceVisibility: 'hidden' },
  scanLine: { position: 'absolute', left: 0, right: 0, top: -40, height: 40 },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: space.md,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  statRow: { flexDirection: 'row', gap: space.sm },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: space.md,
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    width: '31%',
    flexGrow: 1,
    minHeight: 104,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  scanCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderRadius: radius.lg,
    paddingVertical: 14,
  },
  scannedRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
});
