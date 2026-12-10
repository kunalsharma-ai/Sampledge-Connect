import { Ionicons } from '@expo/vector-icons';
import {
  APP_ICON_ANIMATED_GROUPS,
  APP_ICON_GROUP_LABELS,
  APP_ICON_GROUPS,
  APP_ICONS,
  DEFAULT_APP_ICON,
  appIconById,
  isAppIconId,
  type AppIconId,
} from '@sampledge/contracts';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppIconImage } from '../../components/AppIconImage';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useAppIcon } from '../../lib/appIcon';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * App icon: SampConnect icon variations (all from the official logo). On iPhone and Android the
 * home-screen icon changes; the choice is saved to your account too, so your other phones can
 * use it with one tap.
 */
export default function AppIconScreen() {
  const { theme } = useTheme();
  const c = theme.colors;
  const icon = useAppIcon();
  const { appearance, choose } = useAppearanceChoice();
  const account = isAppIconId(appearance.appIcon) ? appearance.appIcon : DEFAULT_APP_ICON;
  const active = icon.supported ? icon.current : account;
  const [sel, setSel] = useState<AppIconId>(active);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const shown = appIconById(sel)!;

  const use = async (id: AppIconId) => {
    setBusy(true);
    setNote(null);
    try {
      if (icon.supported) await icon.apply(id);
      choose({ appIcon: id });
      setSel(id);
      setNote({
        ok: true,
        text: icon.supported
          ? Platform.OS === 'ios'
            ? 'Icon changed. iPhone shows a short message to confirm it.'
            : 'Icon changed. Some launchers take a moment to show it.'
          : 'Saved to your account. Pick it in the SampConnect app on your phone to change the icon there.',
      });
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        <Glass style={{ padding: space.lg, gap: space.md }}>
          <View style={styles.hero}>
            <View
              style={[
                styles.phone,
                { backgroundColor: alpha(c.accent, 0.15), borderColor: c.border },
              ]}
            >
              <View style={styles.homeGrid}>
                {['#34D399', '#60A5FA', '#FBBF24', '#F87171'].map((col) => (
                  <View key={col} style={[styles.fakeApp, { backgroundColor: col }]} />
                ))}
                <View style={{ alignItems: 'center', gap: 2 }}>
                  <AppIconImage id={sel} size={40} />
                </View>
                <View style={[styles.fakeApp, { backgroundColor: '#A78BFA' }]} />
              </View>
              <Text variant="meta" style={{ textAlign: 'center', marginTop: 4 }}>
                SampConnect
              </Text>
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <AppIconImage id={sel} size={64} />
              <Text variant="bodyStrong">{shown.name}</Text>
              <Text variant="meta" tone="muted">
                {shown.description}
              </Text>
              {sel === active ? (
                <Text variant="meta" tone="accent">
                  ✓ In use
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.row}>
            <Button
              title={sel === active ? 'In use' : 'Use this icon'}
              onPress={() => void use(sel)}
              busy={busy}
              disabled={sel === active}
              style={{ flex: 1 }}
            />
            <Button
              title="Restore original"
              kind="quiet"
              icon="refresh"
              onPress={() => void use(DEFAULT_APP_ICON)}
              disabled={active === DEFAULT_APP_ICON}
            />
          </View>
          {icon.supported && account !== icon.current ? (
            <Pressable
              onPress={() => void use(account)}
              accessibilityRole="button"
              style={styles.syncRow}
            >
              <AppIconImage id={account} size={28} />
              <Text variant="meta" tone="accent" style={{ flex: 1 }}>
                Your account uses “{appIconById(account)?.name}”. Use it on this phone too
              </Text>
            </Pressable>
          ) : null}
          {note ? (
            <Text
              variant="meta"
              tone={note.ok ? 'muted' : 'danger'}
              accessibilityLiveRegion="polite"
            >
              {note.text}
            </Text>
          ) : null}
          <View style={[styles.info, { backgroundColor: c.surfaceSunken }]}>
            <Ionicons name="information-circle-outline" size={16} color={c.textMuted} />
            <Text variant="meta" tone="muted" style={{ flex: 1 }}>
              {icon.supported
                ? 'The icon changes on this phone. Your choice is saved to your account, and each of your other phones changes its icon when you pick it there.'
                : Platform.OS === 'web'
                  ? 'In a browser only the tab icon can change. Pick an icon in the SampConnect phone app to change the home-screen icon.'
                  : 'This phone does not let apps change their icon. Your choice is still saved to your account.'}
            </Text>
          </View>
        </Glass>

        {APP_ICON_GROUPS.map((g) => (
          <View key={g} style={{ gap: space.sm }}>
            <Text variant="overline" tone="subtle">
              {APP_ICON_GROUP_LABELS[g]}
            </Text>
            {APP_ICON_ANIMATED_GROUPS.includes(g) ? (
              <Text variant="meta" tone="muted">
                These colours move inside SampConnect. Phones only allow still home-screen icons, so
                there it shows its first colours.
              </Text>
            ) : null}
            <View style={styles.grid}>
              {APP_ICONS.filter((i) => i.group === g).map((i) => {
                const on = sel === i.id;
                return (
                  <Pressable
                    key={i.id}
                    onPress={() => setSel(i.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    aria-checked={on}
                    accessibilityLabel={`${i.name}${active === i.id ? ', in use' : ''}`}
                    accessibilityHint={i.description}
                    testID={`icon-${i.id}`}
                    style={[
                      styles.cell,
                      {
                        borderColor: on ? c.accent : 'transparent',
                        backgroundColor: on ? alpha(c.accent, 0.1) : 'transparent',
                      },
                    ]}
                  >
                    <AppIconImage id={i.id} size={56} />
                    <Text variant="meta" numberOfLines={1}>
                      {i.name}
                    </Text>
                    {active === i.id ? (
                      <View style={[styles.badge, { backgroundColor: c.accent }]}>
                        <Ionicons name="checkmark" size={11} color={c.onAccent} />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', gap: space.lg, alignItems: 'center' },
  phone: { width: 120, borderRadius: 22, borderWidth: 2, padding: 10 },
  homeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  fakeApp: { width: 40, height: 40, borderRadius: 10, opacity: 0.85 },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  syncRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  info: { flexDirection: 'row', gap: 6, padding: space.sm, borderRadius: radius.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  cell: {
    width: '22.5%',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 2,
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 6,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
