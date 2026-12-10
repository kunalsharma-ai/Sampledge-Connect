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
import { useMyCard, useScanned } from '../../components/scan/useScan';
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
          headerRight: () => (
            <Pressable
              onPress={() => router.push('/scan-profile/scan')}
              accessibilityRole="button"
              accessibilityLabel="Scan a QR code"
              hitSlop={10}
            >
              <Ionicons name="scan" size={22} color={c.accent} />
            </Pressable>
          ),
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
  const { theme } = useTheme();
  const c = theme.colors;
  const { run, busy } = useShareActions(card, svg, source);
  const check = checkScannability(card.settings.design);
  const glow = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(rise, { toValue: 1, useNativeDriver: true, friction: 7 }).start();
    const loop = Animated.loop(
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
    );
    loop.start();
    return () => loop.stop();
  }, [glow, rise]);
  const cardW = Math.min(width - space.lg * 2 - 24, 340);
  const [preview, setPreview] = useState(false);

  return (
    <>
      <View style={{ alignItems: 'center', paddingTop: space.sm }}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.glow,
            {
              width: cardW * 0.9,
              height: cardW * 0.9,
              opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.75] }),
              transform: [
                { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.08] }) },
              ],
            },
          ]}
        >
          <LinearGradient
            colors={[card.settings.design.canvas.colors[0], card.settings.design.canvas.colors[1]]}
            style={[StyleSheet.absoluteFill, { borderRadius: 999 }]}
          />
        </Animated.View>
        <Animated.View
          style={{
            opacity: rise,
            transform: [
              { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            ],
          }}
        >
          <QrCardView ref={source} card={svg} width={cardW} />
        </Animated.View>
      </View>

      <Glass style={{ padding: space.md, gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View
            style={[styles.dot, { backgroundColor: card.settings.active ? c.success : c.danger }]}
          />
          <Text variant="label" style={{ flex: 1 }}>
            {!card.settings.active
              ? 'Turned off: nobody can open your card'
              : card.settings.access === 'everyone'
                ? 'Live for everyone with the link'
                : 'Live for signed-in people'}
          </Text>
        </View>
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
      </Glass>

      <View style={styles.quick}>
        <Quick
          icon="share-social"
          label="Share"
          color="#5B8CFF"
          busy={busy === 'native'}
          onPress={() => void run('native', card.settings.message)}
        />
        <Quick
          icon="logo-whatsapp"
          label="WhatsApp"
          color="#25D366"
          busy={busy === 'whatsapp'}
          onPress={() => void run('whatsapp', card.settings.message)}
        />
        <Quick
          icon="download"
          label="Save"
          color="#10B981"
          busy={busy === 'download'}
          onPress={() => onTab('share')}
        />
        <Quick
          icon="scan"
          label="Scan"
          color="#F59E0B"
          onPress={() => router.push('/scan-profile/scan')}
        />
      </View>

      <Pressable
        onPress={() => setPreview((p) => !p)}
        accessibilityRole="button"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
      >
        <Ionicons name={preview ? 'eye-off-outline' : 'eye-outline'} size={16} color={c.accent} />
        <Text variant="label" tone="accent">
          {preview ? 'Hide preview' : 'Preview: how others see your card'}
        </Text>
      </Pressable>
      {preview ? (
        <>
          <CardProfile card={card.preview} />
          <Text variant="meta" tone="subtle">
            Visitors also get Save contact, Share, Connect and Message buttons.
          </Text>
        </>
      ) : null}
    </>
  );
}

function Quick({
  icon,
  label,
  color,
  onPress,
  busy,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
  busy?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.quickItem, { opacity: pressed || busy ? 0.6 : 1 }]}
    >
      <View
        style={[
          styles.quickIcon,
          { backgroundColor: alpha(color, 0.16), borderColor: alpha(color, 0.35) },
        ]}
      >
        {busy ? (
          <ActivityIndicator color={color} />
        ) : (
          <Ionicons name={icon} size={22} color={color} />
        )}
      </View>
      <Text variant="meta" style={{ color: theme.colors.text }}>
        {label}
      </Text>
    </Pressable>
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
  glow: { position: 'absolute', top: '10%', borderRadius: 999, overflow: 'hidden' },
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
  quick: { flexDirection: 'row', justifyContent: 'space-between' },
  quickItem: { alignItems: 'center', gap: 6, flex: 1 },
  quickIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
