import { Ionicons } from '@expo/vector-icons';
import {
  MENU_ORDER_SIDES,
  moveItem,
  nextMenuOrder,
  type MenuOrderSide,
} from '@sampledge/contracts';
import { useT } from '@sampledge/i18n/react';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Chips } from '../components/Chips';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useMenuSide } from '../state/menuSide';
import { customizeTileIcon } from '../state/customizeIcon';
import {
  TILE_LOOK,
  tileIconEntry,
  tileOrderId,
  useMenuTiles,
  type MenuTile,
} from '../state/menuTiles';
import { useAppearanceChoice } from '../state/useAppearanceChoice';
import { useBusinessMe } from '../state/useBusiness';
import { radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { GradientIcon } from '../ui/GradientIcon';
import { PressableScale } from '../ui/PressableScale';

/** Row height with its gap: a drag of this many points moves a section by one place. */
const ROW = 60;
const GAP = 6;

/**
 * Arrange your menu on the phone (docs/navigation.md → "Your menu order"): drag the handle or use
 * the arrows. Saved to your account at once (works offline), the same order as on the web.
 */
export default function ArrangeMenu() {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = useT();
  const open = useMenuSide();
  const business = useBusinessMe();
  const [side, setSide] = useState<MenuOrderSide>(open);
  const { tiles, canArrange } = useMenuTiles(side);
  const { appearance, choose } = useAppearanceChoice();
  const saved = appearance.menuOrder;
  const [scroll, setScroll] = useState(true);
  // The row being dragged and the place it is over, shared by every row so they make room.
  const from = useSharedValue(-1);
  const over = useSharedValue(-1);
  const drag = useSharedValue(0);

  const move = (at: number, to: number) => {
    const next = moveItem(tiles, at, to);
    if (next === tiles) return;
    choose({
      menuOrder: { ...saved, [side]: nextMenuOrder(next.map(tileOrderId), saved?.[side]) },
    });
    AccessibilityInfo.announceForAccessibility(
      t('{name} is now number {n}', { name: tiles[at]!.title, n: to + 1 }),
    );
  };
  const restore = () => {
    const { [side]: _gone, ...rest } = saved ?? {};
    choose({ menuOrder: rest });
  };
  const labels = { work: t('Work'), social: t('Connect'), business: t('Business') };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: t('Arrange menu') }} />
      <ScrollView
        scrollEnabled={scroll}
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
      >
        <Text tone="muted">
          {t('Put the sections you use most at the top. Only your own menu changes.')}{' '}
          {t('Tap an icon to change how it looks.')}
        </Text>
        <Chips
          label={t('Menu')}
          options={MENU_ORDER_SIDES.filter(
            (s) => s !== 'business' || (business.seat && business.modules.length > 0),
          ).map((key) => ({ key, label: labels[key] }))}
          selected={[side]}
          onToggle={(key) => setSide(key)}
        />
        {canArrange ? (
          <View key={side}>
            {tiles.map((tile, i) => (
              <Row
                key={tile.key}
                tile={tile}
                at={i}
                count={tiles.length}
                from={from}
                over={over}
                drag={drag}
                onDragging={(on) => setScroll(!on)}
                onMove={(to) => move(i, to)}
              />
            ))}
          </View>
        ) : (
          <Text tone="muted">{t('Your organization turned off arranging the menu.')}</Text>
        )}
        {canArrange ? (
          <PressableScale
            onPress={restore}
            disabled={!saved?.[side]?.length}
            accessibilityRole="button"
            testID="menu-order-restore"
            style={[
              styles.restore,
              { borderColor: c.border, opacity: saved?.[side]?.length ? 1 : 0.4 },
            ]}
          >
            <Text variant="label">{t('Restore default order')}</Text>
          </PressableScale>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function Row({
  tile,
  at,
  count,
  from,
  over,
  drag,
  onDragging,
  onMove,
}: {
  tile: MenuTile;
  at: number;
  count: number;
  from: SharedValue<number>;
  over: SharedValue<number>;
  drag: SharedValue<number>;
  onDragging: (on: boolean) => void;
  onMove: (to: number) => void;
}) {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const t = useT();
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(2)
    .onStart(() => {
      onDragging(true);
      from.value = at;
      over.value = at;
      drag.value = 0;
    })
    .onUpdate((e) => {
      drag.value = e.translationY;
      over.value = Math.max(0, Math.min(count - 1, at + Math.round(e.translationY / ROW)));
    })
    .onFinalize((_e, ok) => {
      const to = over.value;
      const dragged = from.value === at;
      from.value = -1;
      over.value = -1;
      drag.value = 0;
      onDragging(false);
      if (ok && dragged && to >= 0 && to !== at) onMove(to);
    });
  const style = useAnimatedStyle(() => {
    if (from.value < 0) return { transform: [{ translateY: 0 }], zIndex: 0 };
    if (from.value === at) return { transform: [{ translateY: drag.value }], zIndex: 2 };
    const shift =
      at > from.value && at <= over.value ? -ROW : at < from.value && at >= over.value ? ROW : 0;
    return {
      transform: [{ translateY: reducedMotion ? shift : withTiming(shift, { duration: 140 }) }],
      zIndex: 0,
    };
  });
  const arrow = (icon: 'arrow-up' | 'arrow-down', label: string, to: number, off: boolean) => (
    <PressableScale
      onPress={() => onMove(to)}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${tile.title}`}
      hitSlop={4}
      style={[styles.icon, { opacity: off ? 0.3 : 1 }]}
    >
      <Ionicons name={icon} size={18} color={c.textMuted} />
    </PressableScale>
  );
  return (
    <Animated.View style={[styles.slot, style]} testID={`menu-row-${tileOrderId(tile)}`}>
      <View style={[styles.row, { backgroundColor: c.surface, borderColor: c.border }]}>
        <GestureDetector gesture={pan}>
          <View style={styles.handle} testID={`drag-${tileOrderId(tile)}`}>
            <Ionicons name="reorder-three" size={22} color={c.textSubtle} />
          </View>
        </GestureDetector>
        <PressableScale
          onPress={() => customizeTileIcon(tile)}
          accessibilityRole="button"
          accessibilityLabel={`${t('Customize icon')}: ${t(tile.title)}`}
          testID={`customize-${tileOrderId(tile)}`}
        >
          <GradientIcon
            sectionKey={TILE_LOOK[tile.key] ?? tile.section}
            entry={tileIconEntry(tile)}
            icon={tile.icon}
            size={32}
          />
        </PressableScale>
        <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
          {t(tile.title)}
        </Text>
        {arrow('arrow-up', t('Move up'), at - 1, at === 0)}
        {arrow('arrow-down', t('Move down'), at + 1, at === count - 1)}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: { height: ROW, paddingBottom: GAP },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingRight: space.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  handle: { width: 40, height: '100%', alignItems: 'center', justifyContent: 'center' },
  icon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  restore: {
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
