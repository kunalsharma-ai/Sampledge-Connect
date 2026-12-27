import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import { router, useIsFocused, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { netErrorText } from '../../components/NetworkBits';
import { Screen } from '../../components/Screen';
import { SideSwitch } from '../../components/SideSwitch';
import { Text } from '../../components/Text';
import { groupTiles, MAX_SHORTCUTS, searchTiles, toggleShortcut } from '../../lib/connectHub';
import { IconsLiveContext } from '../../state/icons';
import { useMenuSide } from '../../state/menuSide';
import type { MenuTile } from '../../state/menuTiles';
import { useHub } from '../../state/useHub';
import { radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { AppHeader, HeaderButton } from '../../ui/AppHeader';
import { EmptyState } from '../../ui/EmptyState';
import { PressableScale } from '../../ui/PressableScale';
import { HubGrid } from '../../ui/Shortcuts';

/** Tiles shown before "Show all": one row, so the page stays a map and not a wall of icons. */
const ROW = 4;

/**
 * Connect: the way to every conversation and section (docs/navigation.md → "Phone"). Your
 * shortcuts, then Work | Connect | Business, then that side's sections in named categories, with
 * a search over all of them. It lists only what this person may open (useMenuTiles).
 */
export default function ConnectTab() {
  const { theme } = useTheme();
  const c = theme.colors;
  const t = useT();
  const side = useMenuSide();
  const focused = useIsFocused();
  const { all, sides, shortcuts, canArrange, open: openTile, choose } = useHub();
  const groups = groupTiles(side, sides[side]);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hits = searchTiles(all, query);

  const press = async (tile: MenuTile) => {
    if (editing)
      return choose(
        toggleShortcut(
          shortcuts.map((x) => x.key),
          tile.key,
        ),
      );
    setError(null);
    try {
      await openTile(tile);
    } catch (e) {
      setError(netErrorText(e));
    }
  };
  const toggle = (id: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const chosen = new Set(shortcuts.map((x) => x.key));
  const grid = (tiles: MenuTile[]) => (
    <HubGrid tiles={tiles} marks={editing ? chosen : null} onPress={(tile) => void press(tile)} />
  );

  return (
    <Screen>
      <AppHeader
        title={t('Connect')}
        right={
          <>
            <HeaderButton
              icon="search"
              label={t('Search people, messages and files')}
              onPress={() => router.push('/search')}
            />
            <HeaderButton
              icon="create-outline"
              label={t('New chat')}
              onPress={() => router.push('/new-conversation')}
            />
          </>
        }
      />
      <IconsLiveContext value={focused}>
        <ScrollView
          testID="connect-hub"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.page}
        >
          <View style={[styles.search, { backgroundColor: c.surfaceSunken }]}>
            <Ionicons name="grid-outline" size={17} color={c.textSubtle} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('Find a feature')}
              placeholderTextColor={c.textSubtle}
              accessibilityLabel={t('Find a feature')}
              autoCorrect={false}
              returnKeyType="search"
              testID="hub-search"
              style={[styles.input, { color: c.text }]}
            />
            {query ? (
              <PressableScale
                onPress={() => setQuery('')}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={t('Clear')}
              >
                <Ionicons name="close-circle" size={18} color={c.textSubtle} />
              </PressableScale>
            ) : null}
          </View>

          {error ? (
            <Text variant="label" tone="danger" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}

          {query.trim() ? (
            hits.length ? (
              grid(hits)
            ) : (
              <EmptyState
                icon="search-outline"
                title={t('No feature with that name')}
                body={t('Search people, messages and files instead with the search button above.')}
              />
            )
          ) : (
            <>
              <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
                <Head
                  title={t('Shortcuts')}
                  hint={
                    editing
                      ? t('Tap sections to add or remove them, up to {n}.', { n: MAX_SHORTCUTS })
                      : null
                  }
                  action={canArrange ? (editing ? t('Done') : t('Edit')) : null}
                  onAction={() => setEditing((v) => !v)}
                  testID="hub-edit"
                />
                {grid(shortcuts)}
              </View>

              <SideSwitch />

              {groups.map(({ category, tiles }) => {
                const full = open.has(category.id) || editing || tiles.length <= ROW;
                return (
                  <View
                    key={category.id}
                    testID={`hub-${category.id}`}
                    style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
                  >
                    <Head
                      title={t(category.title)}
                      hint={t(category.hint)}
                      action={
                        tiles.length > ROW && !editing
                          ? full
                            ? t('Show less')
                            : t('Show all {n}', { n: tiles.length })
                          : null
                      }
                      onAction={() => toggle(category.id)}
                      testID={`hub-more-${category.id}`}
                    />
                    {grid(full ? tiles : tiles.slice(0, ROW))}
                  </View>
                );
              })}

              {canArrange ? (
                <PressableScale
                  onPress={() => router.push('/arrange-menu' as Href)}
                  accessibilityRole="button"
                  testID="arrange-menu"
                  style={styles.arrange}
                >
                  <Ionicons name="swap-vertical" size={16} color={c.accent} />
                  <Text variant="label" tone="accent">
                    {t('Arrange menu')}
                  </Text>
                </PressableScale>
              ) : null}
            </>
          )}
        </ScrollView>
      </IconsLiveContext>
    </Screen>
  );
}

function Head({
  title,
  hint,
  action,
  onAction,
  testID,
}: {
  title: string;
  hint: string | null;
  action: string | null;
  onAction: () => void;
  testID: string;
}) {
  return (
    <View style={styles.head}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        {hint ? (
          <Text variant="meta" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      {action ? (
        <PressableScale
          onPress={onAction}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={`${action}: ${title}`}
          testID={testID}
          style={styles.action}
        >
          <Text variant="label" tone="accent">
            {action}
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.lg, paddingBottom: 120, gap: space.md },
  search: {
    minHeight: 44,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, minWidth: 0, fontSize: 15, paddingVertical: 10 },
  card: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    gap: space.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingHorizontal: space.sm,
  },
  action: { paddingVertical: 3 },
  arrange: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
  },
});
