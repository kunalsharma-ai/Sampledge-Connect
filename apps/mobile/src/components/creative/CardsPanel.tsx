import { Ionicons } from '@expo/vector-icons';
import {
  CARD_OPENINGS,
  CARD_STYLES,
  DEFAULT_GREETING_POLICY,
  GREETING_CATEGORIES,
  greetingAllowed,
  toggleCreativeFavourite,
  upcomingOccasions,
  type CardStyleId,
  type CreativeCardItem,
  type CreativeItem,
  type CreativePrefs,
  type GreetingPolicy,
} from '@sampledge/contracts';
import {
  CARD_TEMPLATES,
  buildCard,
  searchCardTemplates,
  type CardTemplate,
} from '@sampledge/contracts/card-studio';
import { router } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { CardStill } from './CardStill';

type Tile = { template: CardTemplate } | { mine: CreativeCardItem };
const keyOf = (t: Tile) => ('mine' in t ? `c:${t.mine.id}` : `t:${t.template.id}`);

/** Greeting cards, 3D cards and My templates on the phone: the same library as on the web. */
export function CardsPanel({
  tab,
  typed,
  width,
  own,
  prefs,
  update,
  params,
}: {
  tab: 'cards' | 'cards3d' | 'mine';
  typed: string;
  width: number;
  own: CreativeItem[];
  prefs: CreativePrefs;
  update: (fn: (p: CreativePrefs) => CreativePrefs) => void;
  /** The chat it goes to, handed on to the next screens. */
  params: { conversationId: string; replyTo?: string };
}) {
  const { engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const [policy, setPolicy] = useState<GreetingPolicy>(DEFAULT_GREETING_POLICY);
  const [view, setView] = useState('soon');
  const [style, setStyle] = useState<CardStyleId | ''>('');
  useEffect(() => {
    void engine.getGreetingPolicy().then(setPolicy);
    return engine.events.on('greetingPolicy', setPolicy);
  }, [engine]);

  const tiles = useMemo((): Tile[] => {
    if (tab === 'mine')
      return own
        .filter((x): x is CreativeCardItem => x.kind === 'card')
        .filter((x) => x.name.toLowerCase().includes(typed.toLowerCase()))
        .map((mine) => ({ mine }));
    let l = CARD_TEMPLATES.filter(
      (t) => greetingAllowed(policy, t.occasion.id) && (tab === 'cards' || t.animated),
    );
    if (typed) l = searchCardTemplates(l, typed);
    else if (view === 'favourites') l = l.filter((t) => prefs.favourites.includes(`t:${t.id}`));
    else if (view === 'soon') {
      const soon = upcomingOccasions([...new Set(l.map((t) => t.occasion))]).map((o) => o.id);
      l = l
        .filter((t) => soon.includes(t.occasion.id))
        .sort((a, b) => soon.indexOf(a.occasion.id) - soon.indexOf(b.occasion.id));
    } else if (view !== 'all') l = l.filter((t) => t.occasion.category === view);
    if (style) l = l.filter((t) => t.style === style);
    return l.map((template) => ({ template }));
  }, [tab, typed, own, policy, view, style, prefs.favourites]);

  const chip = (on: boolean, name: string, press: () => void, id: string) => (
    <Pressable
      key={id}
      onPress={press}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      testID={`card-view-${id}`}
      style={[
        styles.chip,
        { backgroundColor: on ? c.accent : c.surfaceRaised, borderColor: on ? c.accent : c.border },
      ]}
    >
      <Text variant="label" style={{ color: on ? c.onAccent : c.textMuted }}>
        {name}
      </Text>
    </Pressable>
  );
  const cols = width > 640 ? 4 : 2;
  const cell = Math.floor((width - space.lg * 2 - 12 * (cols - 1)) / cols);
  const open = (t: Tile) =>
    router.push({
      pathname: '/creative/card',
      params: { ...params, ...('mine' in t ? { itemId: t.mine.id } : { template: t.template.id }) },
    });
  const hold = (t: Tile) => {
    if ('mine' in t)
      Alert.alert(t.mine.name, undefined, [
        {
          text: 'Edit the design',
          onPress: () =>
            router.push({
              pathname: '/creative/design',
              params: { ...params, itemId: t.mine.id, start: JSON.stringify(t.mine.data) },
            }),
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void engine.deleteCreativeItem(t.mine.id).catch(() => undefined),
        },
        { text: 'Cancel', style: 'cancel' },
      ]);
    else update((p) => toggleCreativeFavourite(p, keyOf(t)));
  };
  return (
    <FlatList
      key={cols}
      data={tiles}
      numColumns={cols}
      keyExtractor={keyOf}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={cols * 3}
      maxToRenderPerBatch={cols * 2}
      windowSize={3}
      removeClippedSubviews
      columnWrapperStyle={{ gap: 12, paddingHorizontal: space.lg }}
      contentContainerStyle={{ gap: 14, paddingBottom: space.xl }}
      ListHeaderComponent={
        <View style={{ gap: 8 }}>
          {tab === 'mine' ? (
            <ScrollView horizontal contentContainerStyle={styles.chips}>
              {chip(
                false,
                '＋ Create a card',
                () => router.push({ pathname: '/creative/design', params }),
                'create',
              )}
            </ScrollView>
          ) : (
            <>
              {typed ? null : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chips}
                >
                  {[
                    { id: 'soon', name: 'Coming up' },
                    { id: 'favourites', name: 'Favourites' },
                    { id: 'all', name: 'All' },
                    ...GREETING_CATEGORIES.filter((x) => !policy.hiddenCategories.includes(x.id)),
                  ].map((x) => chip(view === x.id, x.name, () => setView(x.id), x.id))}
                </ScrollView>
              )}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
              >
                {[{ id: '' as const, name: 'Every style' }, ...CARD_STYLES].map((x) =>
                  chip(style === x.id, x.name, () => setStyle(x.id), `style-${x.id}`),
                )}
              </ScrollView>
            </>
          )}
        </View>
      }
      ListEmptyComponent={
        <Text tone="muted" style={{ textAlign: 'center', padding: 40 }}>
          {typed
            ? `No cards match “${typed}”.`
            : tab === 'mine'
              ? 'Cards you design or save are kept here, on all your devices.'
              : 'Nothing here yet. Press and hold a card to add it to your favourites.'}
        </Text>
      }
      renderItem={({ item }) => (
        <CardTile
          tile={item}
          width={cell}
          fav={prefs.favourites.includes(keyOf(item))}
          onPress={() => open(item)}
          onHold={() => hold(item)}
        />
      )}
    />
  );
}

const CardTile = memo(
  function CardTile({
    tile,
    width,
    fav,
    onPress,
    onHold,
  }: {
    tile: Tile;
    width: number;
    fav: boolean;
    onPress: () => void;
    onHold: () => void;
  }) {
    const card = useMemo(
      () =>
        'mine' in tile ? tile.mine.data : buildCard(tile.template.occasion.id, tile.template.style),
      [tile],
    );
    const name = 'mine' in tile ? tile.mine.name : tile.template.occasion.name;
    return (
      <Pressable
        onPress={onPress}
        onLongPress={onHold}
        accessibilityRole="button"
        accessibilityLabel={'mine' in tile ? name : tile.template.name}
        accessibilityHint="Press and hold for more"
        testID={`card-${keyOf(tile)}`}
        style={{ width, gap: 4 }}
      >
        <CardStill card={card} width={width} />
        {fav ? (
          <View style={styles.star}>
            <Ionicons name="star" size={15} color="#f59e0b" />
          </View>
        ) : null}
        <Text variant="label" numberOfLines={1}>
          {name}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {card.opening === 'none'
            ? CARD_STYLES.find((s) => s.id === card.style)!.name
            : `✨ ${CARD_OPENINGS.find((o) => o.id === card.opening)!.name}`}
        </Text>
      </Pressable>
    );
  },
  (a, b) =>
    a.width === b.width && a.fav === b.fav && keyOf(a.tile) === keyOf(b.tile) && a.tile === b.tile,
);

const styles = StyleSheet.create({
  chips: { gap: 8, paddingHorizontal: space.lg, alignItems: 'center' },
  chip: {
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  star: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
});
