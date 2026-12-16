import { Ionicons } from '@expo/vector-icons';
import {
  MYSPACE_COLORS,
  MYSPACE_FEED_TABS,
  MYSPACE_PINNED_MAX,
  MYSPACE_WIDGETS,
  moveMySpaceWidget,
  mySpaceOrder,
  type MySpacePrefs,
  type MySpaceWidgetId,
} from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Chips } from '../../components/Chips';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useHomeLook } from '../../components/home/MoodHome';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';

/**
 * Customise MySpace: order, hide and pin sections, compact or expanded cards, animations and
 * the feed tab it opens on. Saved in Appearance (synced to the web and your other devices).
 */
export default function CustomiseMySpace() {
  const { theme } = useTheme();
  const c = theme.colors;
  const look = useHomeLook();
  const prefs: MySpacePrefs = look.prefs.myspace ?? {};
  const save = (patch: Partial<MySpacePrefs>) => look.setPrefs({ myspace: { ...prefs, ...patch } });
  const hidden = new Set(prefs.hidden ?? []);
  const pinned = prefs.pinned ?? [];
  const order = mySpaceOrder(prefs);
  const info = (id: MySpaceWidgetId) => MYSPACE_WIDGETS.find((w) => w.id === id)!;

  const toggleHidden = (id: MySpaceWidgetId) =>
    save({
      hidden: hidden.has(id) ? [...hidden].filter((x) => x !== id) : [...hidden, id],
      pinned: pinned.filter((x) => x !== id),
    });
  const togglePin = (id: MySpaceWidgetId) => {
    if (pinned.includes(id)) return save({ pinned: pinned.filter((x) => x !== id) });
    if (pinned.length >= MYSPACE_PINNED_MAX)
      return Alert.alert(`Pin up to ${MYSPACE_PINNED_MAX} sections`, 'Unpin one first.');
    save({ pinned: [...pinned, id], hidden: [...hidden].filter((x) => x !== id) });
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Customise MySpace' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="subtle">
            Cards
          </Text>
          <Chips
            label="Card size"
            options={[
              { key: 'expanded', label: 'Expanded' },
              { key: 'compact', label: 'Compact' },
            ]}
            selected={[prefs.density ?? 'expanded']}
            onToggle={(density) => save({ density })}
          />
          <View style={[styles.line, { borderColor: c.border }]}>
            <View style={{ flex: 1 }}>
              <Text variant="label">Animations</Text>
              <Text variant="meta" tone="subtle">
                Cards rise in as you scroll. Reduce motion on your phone also stops them.
              </Text>
            </View>
            <Switch
              value={prefs.animations !== false}
              onValueChange={(animations) => save({ animations })}
              accessibilityLabel="Animations"
            />
          </View>
        </View>

        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="subtle">
            Feed opens on
          </Text>
          <Chips
            label="Feed opens on"
            options={MYSPACE_FEED_TABS.map((t) => ({ key: t.id, label: t.label }))}
            selected={[prefs.feedTab ?? 'for-you']}
            onToggle={(feedTab) => save({ feedTab })}
          />
        </View>

        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="subtle">
            Sections · pinned ones come first (up to {MYSPACE_PINNED_MAX})
          </Text>
          {order.map((id, i) => {
            const w = info(id);
            const off = hidden.has(id);
            const pin = pinned.includes(id);
            return (
              <View
                key={id}
                testID={`myspace-section-${id}`}
                style={[
                  styles.row,
                  {
                    borderColor: pin ? MYSPACE_COLORS[id][0] : c.border,
                    backgroundColor: off ? c.surfaceSunken : c.surface,
                  },
                ]}
              >
                <View
                  style={[styles.emoji, { backgroundColor: alpha(MYSPACE_COLORS[id][0], 0.14) }]}
                >
                  <Text style={{ fontSize: 18 }}>{w.emoji}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0, opacity: off ? 0.55 : 1 }}>
                  <Text variant="label" numberOfLines={1}>
                    {w.title}
                  </Text>
                  <Text variant="meta" tone="subtle" numberOfLines={1}>
                    {off ? 'Hidden' : w.hint}
                  </Text>
                </View>
                <IconButton
                  icon="arrow-up"
                  label={`Move ${w.title} up`}
                  disabled={i === 0}
                  onPress={() => save({ order: moveMySpaceWidget(prefs, id, -1) })}
                />
                <IconButton
                  icon="arrow-down"
                  label={`Move ${w.title} down`}
                  disabled={i === order.length - 1}
                  onPress={() => save({ order: moveMySpaceWidget(prefs, id, 1) })}
                />
                <IconButton
                  icon={pin ? 'pin' : 'pin-outline'}
                  label={pin ? `Unpin ${w.title}` : `Pin ${w.title}`}
                  active={pin}
                  onPress={() => togglePin(id)}
                />
                <IconButton
                  icon={off ? 'eye-off-outline' : 'eye-outline'}
                  label={off ? `Show ${w.title}` : `Hide ${w.title}`}
                  onPress={() => toggleHidden(id)}
                />
              </View>
            );
          })}
        </View>

        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="subtle">
            Colours and alerts
          </Text>
          <LinkRow
            icon="color-palette-outline"
            title="Colour theme"
            detail="Light, dark and palettes for the whole app"
            onPress={() => router.push('/settings/appearance')}
          />
          <LinkRow
            icon="notifications-outline"
            title="Notification preferences"
            detail="Pop-ups, tones and quiet hours"
            onPress={() => router.push('/settings/notification-studio')}
          />
        </View>

        <PressableScale
          onPress={() =>
            Alert.alert(
              'Reset MySpace?',
              'Order, pins, hidden sections and card size go back to the default.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Reset',
                  style: 'destructive',
                  onPress: () => look.setPrefs({ myspace: {} }),
                },
              ],
            )
          }
          accessibilityRole="button"
          style={[styles.reset, { borderColor: c.border }]}
        >
          <Text variant="label" tone="danger">
            Reset to default
          </Text>
        </PressableScale>
      </ScrollView>
    </Screen>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  disabled,
  active,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={[styles.icon, { opacity: disabled ? 0.3 : 1 }]}
    >
      <Ionicons
        name={icon}
        size={18}
        color={active ? theme.colors.accent : theme.colors.textMuted}
      />
    </PressableScale>
  );
}

function LinkRow({
  icon,
  title,
  detail,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.line, { borderColor: c.border }]}
    >
      <Ionicons name={icon} size={20} color={c.accent} />
      <View style={{ flex: 1 }}>
        <Text variant="label">{title}</Text>
        <Text variant="meta" tone="subtle">
          {detail}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: space.sm,
    paddingLeft: space.sm,
    paddingRight: 4,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  emoji: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  icon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  reset: { alignItems: 'center', padding: space.md, borderRadius: radius.md, borderWidth: 1 },
});
