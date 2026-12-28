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
  type CreativeHtmlItem,
  type CreativeItem,
  type CreativePrefs,
  type GreetingPolicy,
} from '@sampledge/contracts';
import {
  CARD_TEMPLATES,
  searchCardTemplates,
  templateCard,
  type CardTemplate,
} from '@sampledge/contracts/card-studio';
import { router } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useLibraryVersion } from '../../lib/creativeLibrary';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { Button } from '../Button';
import { Text } from '../Text';
import { CardStill } from './CardStill';
import { ChipRow } from './fields';
import { HtmlFrame } from './HtmlFrame';
import { SentCards, SharedCards } from './SharedCards';

type Kept = CreativeCardItem | CreativeHtmlItem;
type Tile = { template: CardTemplate } | { mine: Kept };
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
  const [policy, setPolicy] = useState<GreetingPolicy>(DEFAULT_GREETING_POLICY);
  const [view, setView] = useState('soon');
  const [style, setStyle] = useState<CardStyleId | ''>('');
  const [shelf, setShelf] = useState('saved');
  useEffect(() => {
    void engine.getGreetingPolicy().then(setPolicy);
    return engine.events.on('greetingPolicy', setPolicy);
  }, [engine]);

  const added = useLibraryVersion();
  const tiles = useMemo((): Tile[] => {
    if (tab === 'mine')
      return own
        .filter((x): x is Kept => x.kind !== 'sticker')
        .filter((x) => !!x.draft === (shelf === 'drafts'))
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- new cards with every `added`
  }, [tab, typed, own, shelf, policy, view, style, prefs.favourites, added]);

  const cols = width > 640 ? 4 : 2;
  const cell = Math.floor((width - space.lg * 2 - 12 * (cols - 1)) / cols);
  const open = (t: Tile) =>
    router.push({
      pathname: 'mine' in t && t.mine.kind === 'html' ? '/creative/html' : '/creative/card',
      params: { ...params, ...('mine' in t ? { itemId: t.mine.id } : { template: t.template.id }) },
    });
  const hold = (t: Tile) => {
    if ('mine' in t)
      Alert.alert(t.mine.name, undefined, [
        {
          text: 'Edit the design',
          onPress: () =>
            t.mine.kind === 'html'
              ? open(t)
              : router.push({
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
  const drafts = own.filter((x) => x.kind !== 'sticker' && x.draft).length;
  const shelves = (
    <ChipRow
      list={[
        { id: 'saved', name: 'Saved' },
        { id: 'drafts', name: drafts ? `Drafts (${drafts})` : 'Drafts' },
        { id: 'sent', name: 'Sent' },
        { id: 'shared', name: 'Shared' },
      ]}
      value={shelf}
      onChange={setShelf}
    />
  );
  if (tab === 'mine' && (shelf === 'sent' || shelf === 'shared'))
    return (
      <View style={{ flex: 1, gap: 8 }}>
        <View>{shelves}</View>
        {shelf === 'sent' ? (
          <SentCards conversationId={params.conversationId} cell={cell} cols={cols} />
        ) : (
          <SharedCards />
        )}
      </View>
    );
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
            <>
              {shelves}
              <View style={{ paddingHorizontal: space.lg }}>
                <Button
                  kind="quiet"
                  title="Create a card"
                  onPress={() => router.push({ pathname: '/creative/design', params })}
                />
              </View>
            </>
          ) : (
            <>
              {typed ? null : (
                <ChipRow
                  list={[
                    { id: 'soon', name: 'Coming up' },
                    { id: 'favourites', name: 'Favourites' },
                    { id: 'all', name: 'All' },
                    ...GREETING_CATEGORIES.filter((x) => !policy.hiddenCategories.includes(x.id)),
                  ]}
                  value={view}
                  onChange={setView}
                />
              )}
              <ChipRow
                list={[{ id: '', name: 'Every style' }, ...CARD_STYLES]}
                value={style}
                onChange={(x) => setStyle(x as CardStyleId | '')}
              />
            </>
          )}
        </View>
      }
      ListEmptyComponent={
        <Text tone="muted" style={{ textAlign: 'center', padding: 40 }}>
          {typed
            ? `No cards match “${typed}”.`
            : tab === 'mine'
              ? shelf === 'drafts'
                ? 'Cards you started and kept for later. A draft goes away once you send it.'
                : 'Cards you design or save are kept here, on all your devices.'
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
      () => ('mine' in tile ? tile.mine.data : templateCard(tile.template)),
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
        {'html' in card ? (
          <HtmlFrame card={{ ...card, shape: 'card' }} still />
        ) : (
          <CardStill card={card} width={width} />
        )}
        {fav ? (
          <View style={styles.star}>
            <Ionicons name="star" size={15} color="#f59e0b" />
          </View>
        ) : null}
        <Text variant="label" numberOfLines={1}>
          {name}
        </Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {'html' in card
            ? 'HTML card'
            : card.opening === 'none'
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
