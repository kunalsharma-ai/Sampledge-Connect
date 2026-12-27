import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import { router } from 'expo-router';
import { Alert, StyleSheet, useWindowDimensions, View } from 'react-native';
import { netErrorText } from '../components/NetworkBits';
import { Text } from '../components/Text';
import { customizeTileIcon } from '../state/customizeIcon';
import { useConversations } from '../state/hooks';
import { TILE_LOOK, tileIconEntry, type MenuTile } from '../state/menuTiles';
import { useMissedCalls } from '../state/useCallLog';
import { useHub } from '../state/useHub';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { GradientIcon } from './GradientIcon';
import { PressableScale } from './PressableScale';

/** The search box that opens Find: people, messages, files and the rest. */
export function SearchPill() {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = useT();
  return (
    <PressableScale
      onPress={() => router.push('/search')}
      scaleTo={0.98}
      accessibilityRole="search"
      accessibilityLabel={t('Search people, messages and files')}
      style={[styles.pill, { backgroundColor: c.surfaceSunken }]}
    >
      <Ionicons name="search" size={18} color={c.textSubtle} />
      <Text tone="subtle" numberOfLines={1} style={{ flex: 1 }}>
        {t('Search people, messages and files')}
      </Text>
    </PressableScale>
  );
}

/** Your shortcuts from the Connect tab, on Home. */
export function Shortcuts() {
  const { theme } = useTheme();
  const c = theme.colors;
  const { shortcuts, open } = useHub();
  return (
    <View
      testID="home-shortcuts"
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <HubGrid
        tiles={shortcuts}
        marks={null}
        onPress={(tile) => void open(tile).catch((e) => Alert.alert(tile.title, netErrorText(e)))}
      />
    </View>
  );
}

/** Section tiles, four in a row, with what is waiting in Messages and Calls. */
export function HubGrid({
  tiles,
  marks,
  onPress,
}: {
  tiles: MenuTile[];
  /** While choosing shortcuts: the keys chosen. */
  marks: ReadonlySet<string> | null;
  onPress: (tile: MenuTile) => void;
}) {
  const { conversations } = useConversations();
  const counts: Record<string, number> = {
    messages: conversations.reduce((n, x) => (x.group?.gameRoomId ? n : n + x.unread), 0),
    calls: useMissedCalls(),
  };
  return (
    <View style={styles.grid}>
      {tiles.map((tile) => (
        <Tile
          key={tile.key}
          tile={tile}
          count={counts[tile.key] ?? 0}
          mark={marks ? (marks.has(tile.key) ? 'on' : 'off') : null}
          onPress={() => onPress(tile)}
        />
      ))}
    </View>
  );
}

function Tile({
  tile,
  count,
  mark,
  onPress,
}: {
  tile: MenuTile;
  count: number;
  /** While choosing shortcuts: whether this one is chosen. */
  mark: 'on' | 'off' | null;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = useT();
  const title = t(tile.title);
  const { width, fontScale } = useWindowDimensions();
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={() => customizeTileIcon(tile)}
      haptic
      accessibilityRole="button"
      accessibilityLabel={`${title}${count ? `, ${count} new` : ''}`}
      accessibilityState={mark ? { selected: mark === 'on' } : undefined}
      testID={`hub-tile-${tile.key}`}
      style={[styles.tile, mark === 'on' && { backgroundColor: alpha(c.accent, 0.12) }]}
    >
      <View>
        <GradientIcon
          sectionKey={TILE_LOOK[tile.key] ?? tile.section}
          entry={tileIconEntry(tile)}
          icon={tile.icon}
          size={46}
        />
        {count && !mark ? (
          <View style={[styles.badge, { backgroundColor: c.danger, borderColor: c.surface }]}>
            <Text style={styles.badgeText} maxFontSizeMultiplier={1.1}>
              {count > 99 ? '99+' : count}
            </Text>
          </View>
        ) : null}
        {mark ? (
          <View
            style={[
              styles.badge,
              { backgroundColor: mark === 'on' ? c.danger : c.accent, borderColor: c.surface },
            ]}
          >
            <Ionicons name={mark === 'on' ? 'remove' : 'add'} size={13} color="#fff" />
          </View>
        ) : null}
        {tile.locked && !mark ? (
          <View style={[styles.badge, { backgroundColor: c.surface, borderColor: c.surface }]}>
            <Ionicons
              name="lock-closed"
              size={12}
              color={c.warning}
              accessibilityLabel={t('Locked: not in your plan')}
            />
          </View>
        ) : null}
      </View>
      {/* Two lines, so a translated or enlarged name is never cut to nothing. */}
      <Text
        variant="meta"
        numberOfLines={2}
        maxFontSizeMultiplier={1.3}
        style={[styles.name, { fontSize: nameSize(title, width, fontScale) }]}
      >
        {title}
      </Text>
    </PressableScale>
  );
}

/**
 * A name's size: the usual one, smaller only when its longest word would otherwise be broken
 * in the middle (four tiles in a row on a small phone, or enlarged text).
 */
function nameSize(name: string, width: number, fontScale: number): number {
  const cell = (Math.min(width, 640) - 2 * space.lg - 2 * space.sm) / 4;
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length));
  return Math.max(9, Math.min(12, cell / (longest * 0.58 * Math.min(fontScale, 1.3))));
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
  },
  card: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.sm,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: {
    width: '25%',
    alignItems: 'center',
    gap: 6,
    paddingVertical: space.sm,
    borderRadius: radius.md,
  },
  name: { textAlign: 'center', maxWidth: '100%' },
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 10, lineHeight: 13, fontWeight: '700' },
});
