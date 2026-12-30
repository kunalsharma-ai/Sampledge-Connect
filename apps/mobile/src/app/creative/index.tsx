import { Ionicons } from '@expo/vector-icons';
import {
  CREATIVE_COLLECTIONS_MAX,
  EMOJI_EFFECTS,
  EMPTY_CREATIVE_PREFS,
  MAX_EMOJI_ART,
  emojiArtText,
  emojiOfRef,
  emojiRef,
  pushCreativeRecent,
  toggleCreativeFavourite,
  toggleInCollection,
  type CreativePrefs,
  featureShown,
  type EmojiArtItem,
  type EmojiArtStyle,
  type CreativeItem,
  type EmojiEffect,
  type StickerSpec,
  stickerArtText,
} from '@sampledge/contracts';
import {
  EMOJI_CATEGORIES,
  emojiInCategory,
  libraryEmoji,
  searchEmojiLibrary,
  withTone,
  type EmojiCategoryId,
} from '@sampledge/contracts/emoji-library';
import {
  STUDIO_STICKERS,
  STUDIO_STICKER_PACKS,
  searchStudioStickers,
  studioSticker,
} from '@sampledge/contracts/sticker-library';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { HtmlPanel } from '../../components/creative/HtmlPanel';
import { CardsPanel } from '../../components/creative/CardsPanel';
import { EmojiArt, Moving } from '../../components/creative/EmojiArt';
import { StudioSticker } from '../../components/creative/StudioSticker';
import { HeaderTitleWithHelp } from '../../components/FeatureHelp';
import { Screen } from '../../components/Screen';
import { useAvatarRights } from '../../lib/avatar';
import { useAddedLibrary } from '../../lib/creativeLibrary';
import { Text } from '../../components/Text';
import { useWorkspace } from '../../state/AppProvider';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { alpha, weights, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

type CardTab = 'cards' | 'cards3d' | 'mine';
type Tab = 'emoji' | '3d' | 'anim' | 'stickers' | CardTab | 'html' | 'favourites';
const CARD_TABS: readonly Tab[] = ['cards', 'cards3d', 'mine', 'html'];
type Tile = { ref: string; name: string; spec: StickerSpec; mine?: string };
type Pick = { e: string; s: EmojiArtStyle | null };
const TABS: { id: Tab; name: string }[] = [
  { id: '3d', name: '3D emojis' },
  { id: 'anim', name: 'Animated' },
  { id: 'emoji', name: 'Emojis' },
  { id: 'stickers', name: 'Stickers' },
  { id: 'cards', name: 'Greeting cards' },
  { id: 'cards3d', name: '3D cards' },
  { id: 'mine', name: 'My templates' },
  { id: 'html', name: 'HTML studio' },
  { id: 'favourites', name: 'Favourites' },
];
const TONES = ['#ffcc33', '#f7dece', '#f3d2a2', '#d5ab88', '#af7e57', '#7c533e'];
const TONE_NAMES = ['Yellow', 'Light', 'Medium light', 'Medium', 'Medium dark', 'Dark'];

/**
 * The Creative Studio on the phone (docs/creative-studio.md): the same library, favourites and
 * collections as on the web. Tapped emoji collect at the bottom, then go as one message
 * (queued, so it works offline). Press and hold for skin tones, favourites and collections.
 */
export default function CreativeStudio() {
  const {
    conversationId,
    replyTo,
    tab: openTab,
  } = useLocalSearchParams<{
    conversationId: string;
    tab?: Tab;
    replyTo?: string;
  }>();
  const { engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const { appearance, choose } = useAppearanceChoice();
  const prefs = appearance.creative ?? EMPTY_CREATIVE_PREFS;
  const live = useRef(prefs);
  live.current = prefs;
  const update = (fn: (p: CreativePrefs) => CreativePrefs) => {
    live.current = fn(live.current);
    choose({ creative: live.current });
  };
  const [tab, setTab] = useState<Tab>(openTab ?? '3d');
  const [category, setCategory] = useState<EmojiCategoryId>('smileys');
  const [collection, setCollection] = useState('favourites');
  const [query, setQuery] = useState('');
  const [tray, setTray] = useState<Pick[]>([]);
  const [words, setWords] = useState('');
  const [effect, setEffect] = useState<EmojiEffect>('none');
  const [card, setCard] = useState<Pick | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const cols = Math.max(5, Math.floor((width - space.lg * 2) / 66));
  const cell = Math.floor((width - space.lg * 2) / cols);
  const typed = useDeferredValue(query.trim());
  const style: EmojiArtStyle | null = tab === '3d' || tab === 'anim' ? tab : null;

  // Stickers: a pack, your own, recents or favourites; tapping one sends it.
  const rights = useAvatarRights();
  const stickersOn = featureShown(rights, 'messaging.stickers');
  const cardsOn = featureShown(rights, 'messaging.greetings');
  const onCards = CARD_TABS.includes(tab);
  const [pack, setPack] = useState('funny');
  const [own, setOwn] = useState<CreativeItem[]>([]);
  const [held, setHeld] = useState<Tile | null>(null);
  const added = useAddedLibrary();
  useEffect(() => {
    const load = () => void engine.creativeItems().then(setOwn);
    load();
    return engine.events.on('creative', (e) => (e.scope ? undefined : load()));
  }, [engine]);
  const tiles = useMemo((): Tile[] => {
    const mine = own.flatMap((x): Tile[] =>
      x.kind !== 'sticker'
        ? []
        : [
            {
              ref: `m:${x.id}`,
              name: x.name,
              spec: x.data,
              mine: x.id,
            },
          ],
    );
    const built = (x: (typeof STUDIO_STICKERS)[number]): Tile => ({
      ref: `s:${x.id}`,
      name: x.spec.caption,
      spec: x.spec,
    });
    if (typed)
      return [
        ...mine.filter((x) => x.name.toLowerCase().includes(typed.toLowerCase())),
        ...searchStudioStickers(typed).map(built),
      ];
    if (pack === 'mine') return mine;
    if (pack === 'recent' || pack === 'favourites')
      return (pack === 'recent' ? prefs.recent : prefs.favourites).flatMap((r) => {
        const x = r.startsWith('s:') ? studioSticker(r.slice(2)) : null;
        return x ? [built(x)] : mine.filter((t) => t.ref === r);
      });
    return STUDIO_STICKERS.filter((x) => x.pack === pack).map(built);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- new stickers with every `added`
  }, [own, typed, pack, prefs, added]);
  const sendSticker = async (t: Tile) => {
    update((x) => pushCreativeRecent(x, t.ref));
    try {
      await engine.send(conversationId, stickerArtText(t.spec), {
        creative: { kind: 'sticker', spec: t.spec },
        replyTo: replyTo || null,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const make = (t: Tile | null) => {
    setHeld(null);
    router.push({
      pathname: '/creative/sticker',
      params: {
        conversationId,
        ...(replyTo ? { replyTo } : {}),
        ...(t ? { start: JSON.stringify(t.spec) } : {}),
        ...(t?.mine ? { itemId: t.mine } : {}),
      },
    });
  };
  const stickerCols = Math.max(3, Math.floor((width - space.lg * 2) / 120));
  const stickerCell = Math.floor((width - space.lg * 2) / stickerCols);

  const picks = useMemo((): Pick[] => {
    if (tab === 'favourites') {
      const refs =
        collection === 'favourites'
          ? prefs.favourites
          : (prefs.collections.find((x) => x.id === collection)?.refs ?? []);
      const all = refs.map(emojiOfRef).filter((x): x is Pick => !!x);
      if (!typed) return all;
      const hits = new Set(searchEmojiLibrary(typed, 'all', 2000).map((x) => x.e));
      return all.filter((p) => hits.has(libraryEmoji(p.e)?.e ?? ''));
    }
    const kind = style ?? 'all';
    return (typed ? searchEmojiLibrary(typed, kind) : emojiInCategory(category, kind)).map((x) => ({
      e: style === 'anim' ? x.e : withTone(x, prefs.tone),
      s: style,
    }));
  }, [tab, style, category, collection, typed, prefs]);

  // One message is either plain emoji or art, so mixing starts a plain one as text.
  const art = tray.filter((x): x is EmojiArtItem => !!x.s);
  const add = (p: Pick) => {
    if (tray.length >= MAX_EMOJI_ART)
      return setError(`Up to ${MAX_EMOJI_ART} emoji in one message`);
    setError(null);
    setTray((t) => [...t, p]);
    update((x) => pushCreativeRecent(x, emojiRef(p.e, p.s)));
  };
  const send = async () => {
    if (!tray.length) return;
    setBusy(true);
    try {
      if (art.length) {
        // Plain emoji added next to art go as their 3D picture (or as text when it has none).
        const items: EmojiArtItem[] = tray.map((x) => ({ e: x.e, s: x.s ?? '3d' }));
        await engine.send(conversationId, emojiArtText(items, words), {
          creative: { kind: 'emoji', items, effect },
          replyTo: replyTo || null,
        });
      } else
        await engine.send(
          conversationId,
          [tray.map((x) => x.e).join(''), words.trim()].filter(Boolean).join(' '),
          { replyTo: replyTo || null },
        );
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const chip = (on: boolean) => [
    styles.chip,
    {
      backgroundColor: on ? c.accent : c.surfaceRaised,
      borderColor: on ? c.accent : c.border,
    },
  ];
  const chipText = (on: boolean) => ({ color: on ? c.onAccent : c.textMuted });
  const current = prefs.collections.find((x) => x.id === collection);

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          headerTitle: () => <HeaderTitleWithHelp title="Creative Studio" id="creative-studio" />,
        }}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={96}
      >
        <View style={styles.top}>
          <View
            style={[styles.search, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          >
            <Ionicons name="search" size={17} color={c.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search: laughing, chai, Diwali…"
              placeholderTextColor={c.textMuted}
              accessibilityLabel="Search the studio"
              testID="studio-search"
              style={[styles.input, { color: c.text }]}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search" hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={c.textMuted} />
              </Pressable>
            ) : null}
          </View>
          <Chips>
            {TABS.filter(
              (t) => (stickersOn || t.id !== 'stickers') && (cardsOn || !CARD_TABS.includes(t.id)),
            ).map((t) => (
              <Pressable
                key={t.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === t.id }}
                testID={`studio-tab-${t.id}`}
                onPress={() => setTab(t.id)}
                style={chip(tab === t.id)}
              >
                <Text variant="label" style={chipText(tab === t.id)}>
                  {t.name}
                </Text>
              </Pressable>
            ))}
          </Chips>
          {typed || onCards ? null : tab === 'stickers' ? (
            <Chips>
              <Pressable
                onPress={() => make(null)}
                accessibilityRole="button"
                testID="sticker-create"
                style={[chip(false), { flexDirection: 'row', gap: 6, borderColor: c.accent }]}
              >
                <Ionicons name="add" size={17} color={c.accent} />
                <Text variant="label" style={{ color: c.accent }}>
                  Make
                </Text>
              </Pressable>
              {[
                ...(prefs.recent.some((r) => /^[sm]:/.test(r))
                  ? [{ id: 'recent', name: 'Recent', icon: '🕘' }]
                  : []),
                { id: 'favourites', name: 'Favourites', icon: '⭐' },
                { id: 'mine', name: 'My stickers', icon: '🙂' },
                ...STUDIO_STICKER_PACKS,
              ].map((x) => (
                <Pressable
                  key={x.id}
                  onPress={() => setPack(x.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: pack === x.id }}
                  testID={`pack-${x.id}`}
                  style={chip(pack === x.id)}
                >
                  <Text variant="label" style={chipText(pack === x.id)}>
                    {x.icon} {x.name}
                  </Text>
                </Pressable>
              ))}
            </Chips>
          ) : tab === 'favourites' ? (
            <Chips>
              {[{ id: 'favourites', name: 'All favourites' }, ...prefs.collections].map((x) => (
                <Pressable
                  key={x.id}
                  onPress={() => setCollection(x.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: collection === x.id }}
                  style={chip(collection === x.id)}
                >
                  <Text variant="label" style={chipText(collection === x.id)}>
                    {x.name}
                  </Text>
                </Pressable>
              ))}
              {current ? (
                <Pressable
                  onPress={() => {
                    setCollection('favourites');
                    update((p) => ({
                      ...p,
                      collections: p.collections.filter((x) => x.id !== current.id),
                    }));
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${current.name}`}
                  style={chip(false)}
                >
                  <Ionicons name="trash-outline" size={16} color={c.danger} />
                </Pressable>
              ) : null}
            </Chips>
          ) : (
            <Chips>
              {EMOJI_CATEGORIES.filter((x) => emojiInCategory(x.id, style ?? 'all').length).map(
                (x) => (
                  <Pressable
                    key={x.id}
                    onPress={() => setCategory(x.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: category === x.id }}
                    style={chip(category === x.id)}
                  >
                    <Text variant="label" style={chipText(category === x.id)}>
                      {x.icon} {x.name}
                    </Text>
                  </Pressable>
                ),
              )}
            </Chips>
          )}
          {tab === 'emoji' || tab === '3d' ? (
            <View style={styles.tones} accessibilityLabel="Skin tone">
              {TONES.map((color, i) => (
                <Pressable
                  key={color}
                  onPress={() => update((p) => ({ ...p, tone: i }))}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: prefs.tone === i }}
                  accessibilityLabel={`${TONE_NAMES[i]} skin tone`}
                  hitSlop={6}
                  style={[
                    styles.tone,
                    { borderColor: prefs.tone === i ? c.accent : 'transparent' },
                  ]}
                >
                  <View style={[styles.toneDot, { backgroundColor: color }]} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        {tab === 'html' && cardsOn ? (
          <HtmlPanel
            typed={typed}
            width={width}
            prefs={prefs}
            update={update}
            params={{ conversationId, ...(replyTo ? { replyTo } : {}) }}
          />
        ) : onCards && cardsOn ? (
          <CardsPanel
            tab={tab as CardTab}
            typed={typed}
            width={width}
            own={own}
            prefs={prefs}
            update={update}
            params={{ conversationId, ...(replyTo ? { replyTo } : {}) }}
          />
        ) : tab === 'stickers' ? (
          <FlatList
            key={`stickers${stickerCols}`}
            data={tiles}
            numColumns={stickerCols}
            keyExtractor={(t) => t.ref}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={stickerCols * 5}
            windowSize={3}
            removeClippedSubviews
            getItemLayout={(_, i) => ({ length: stickerCell, offset: stickerCell * i, index: i })}
            contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.md }}
            ListEmptyComponent={
              <Text tone="muted" style={styles.empty}>
                {typed
                  ? `No stickers match “${typed}”.`
                  : pack === 'mine'
                    ? 'Stickers you make are kept here.'
                    : 'Press and hold a sticker to keep it here.'}
              </Text>
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => void sendSticker(item)}
                onLongPress={() => setHeld(item)}
                delayLongPress={350}
                accessibilityRole="button"
                accessibilityLabel={`Send sticker: ${item.name}`}
                accessibilityHint="Press and hold for favourites and making your own"
                testID={`sticker-${item.ref}`}
                style={({ pressed }) => [
                  styles.center,
                  { width: stickerCell, height: stickerCell, borderRadius: radius.md },
                  pressed && { backgroundColor: alpha(c.accent, 0.16) },
                ]}
              >
                <StudioSticker spec={item.spec} size={stickerCell - 10} />
              </Pressable>
            )}
          />
        ) : (
          <FlatList
            key={cols}
            data={picks}
            numColumns={cols}
            keyExtractor={(p) => `${p.s}${p.e}`}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={cols * 9}
            windowSize={5}
            removeClippedSubviews
            getItemLayout={(_, i) => ({ length: cell, offset: cell * i, index: i })}
            contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.md }}
            ListEmptyComponent={
              <Text tone="muted" style={styles.empty}>
                {typed
                  ? `Nothing matches “${typed}” here.`
                  : 'Press and hold an emoji to save it here.'}
              </Text>
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => add(item)}
                onLongPress={() => setCard(item)}
                delayLongPress={350}
                accessibilityRole="button"
                accessibilityLabel={libraryEmoji(item.e)?.name ?? item.e}
                accessibilityHint="Press and hold for skin tones and favourites"
                testID={`emoji-${item.e}`}
                style={({ pressed }) => [
                  styles.center,
                  { width: cell, height: cell, borderRadius: radius.md },
                  pressed && { backgroundColor: alpha(c.accent, 0.16) },
                ]}
              >
                <Glyph pick={item} size={cell - 18} />
              </Pressable>
            )}
          />
        )}
        {error ? (
          <Text variant="meta" style={{ color: c.danger, paddingHorizontal: space.lg }}>
            {error}
          </Text>
        ) : null}
        {tray.length && tab !== 'stickers' && !onCards ? (
          <View
            testID="studio-tray"
            style={[styles.tray, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
          >
            <Chips>
              {tray.map((x, i) => (
                <Pressable
                  key={i}
                  onPress={() => setTray((t) => t.filter((_, n) => n !== i))}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${x.e}`}
                >
                  <Moving effect={art.length ? effect : 'none'} delay={i * 180}>
                    <Glyph pick={x} size={42} />
                  </Moving>
                </Pressable>
              ))}
            </Chips>
            {art.length ? (
              <Chips>
                {EMOJI_EFFECTS.map((x) => (
                  <Pressable
                    key={x.id}
                    onPress={() => setEffect(x.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: effect === x.id }}
                    style={chip(effect === x.id)}
                  >
                    <Text variant="label" style={chipText(effect === x.id)}>
                      {x.name}
                    </Text>
                  </Pressable>
                ))}
              </Chips>
            ) : null}
            <View style={styles.sendRow}>
              <TextInput
                value={words}
                onChangeText={setWords}
                maxLength={500}
                placeholder="Add words (optional)"
                placeholderTextColor={c.textMuted}
                accessibilityLabel="Words under the emoji"
                style={[
                  styles.words,
                  { color: c.text, borderColor: c.border, backgroundColor: c.background },
                ]}
              />
              <Button title="Send" onPress={() => void send()} busy={busy} />
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
      {held ? (
        <Modal transparent animationType="slide" onRequestClose={() => setHeld(null)}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setHeld(null)}
            accessibilityLabel="Close"
          />
          <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={{ alignItems: 'center', paddingBottom: space.md }}>
              <StudioSticker spec={held.spec} size={170} />
            </View>
            <Row
              icon={prefs.favourites.includes(held.ref) ? 'star' : 'star-outline'}
              label={
                prefs.favourites.includes(held.ref) ? 'Remove from favourites' : 'Add to favourites'
              }
              onPress={() => {
                update((p) => toggleCreativeFavourite(p, held.ref));
                setHeld(null);
              }}
            />
            <Row
              icon="create-outline"
              label={held.mine ? 'Edit' : 'Make your own from this'}
              onPress={() => make(held)}
            />
            {held.mine ? (
              <Row
                icon="trash-outline"
                label="Delete from My stickers"
                onPress={() => {
                  const id = held.mine!;
                  setHeld(null);
                  engine.deleteCreativeItem(id).catch((e: Error) => setError(e.message));
                }}
              />
            ) : null}
          </View>
        </Modal>
      ) : null}
      {card ? (
        <EmojiSheet
          pick={card}
          prefs={prefs}
          update={update}
          onClose={() => setCard(null)}
          onPick={(p) => {
            setCard(null);
            add(p);
          }}
        />
      ) : null}
    </Screen>
  );
}

function Glyph({ pick, size }: { pick: Pick; size: number }) {
  return pick.s ? (
    <EmojiArt emoji={pick.e} style={pick.s} size={size} />
  ) : (
    <Text style={{ fontSize: size * 0.72, lineHeight: size }}>{pick.e}</Text>
  );
}

function Chips({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.chips}
      style={{ flexGrow: 0 }}
    >
      {children}
    </ScrollView>
  );
}

function EmojiSheet({
  pick,
  prefs,
  update,
  onClose,
  onPick,
}: {
  pick: Pick;
  prefs: CreativePrefs;
  update: (fn: (p: CreativePrefs) => CreativePrefs) => void;
  onClose: () => void;
  onPick: (p: Pick) => void;
}) {
  const c = useTheme().theme.colors;
  const info = libraryEmoji(pick.e);
  const ref = emojiRef(pick.e, pick.s);
  const fav = prefs.favourites.includes(ref);
  const [name, setName] = useState('');
  // The animated pictures exist in the usual yellow only.
  const tones = info && pick.s !== 'anim' ? [info.e, ...info.tones, ...info.mixedTones] : [];
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}>
        <View style={styles.sheetHead}>
          <Glyph pick={pick} size={48} />
          <Text variant="bodyStrong" style={{ flex: 1, textTransform: 'capitalize' }}>
            {info?.name ?? pick.e}
          </Text>
        </View>
        <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
          {tones.length > 1 ? (
            <View style={styles.toneGrid}>
              {tones.map((e) => (
                <Pressable
                  key={e}
                  onPress={() => onPick({ e, s: pick.s })}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${e}`}
                  style={styles.toneCell}
                >
                  <Glyph pick={{ e, s: pick.s }} size={38} />
                </Pressable>
              ))}
            </View>
          ) : null}
          <Row
            icon={fav ? 'star' : 'star-outline'}
            label={fav ? 'Remove from favourites' : 'Add to favourites'}
            onPress={() => update((p) => toggleCreativeFavourite(p, ref))}
          />
          {prefs.collections.map((x) => (
            <Row
              key={x.id}
              icon={x.refs.includes(ref) ? 'checkbox' : 'square-outline'}
              label={x.name}
              onPress={() => update((p) => toggleInCollection(p, x.id, ref))}
            />
          ))}
          {prefs.collections.length < CREATIVE_COLLECTIONS_MAX ? (
            <View style={styles.sendRow}>
              <TextInput
                value={name}
                onChangeText={setName}
                maxLength={32}
                placeholder="New collection"
                placeholderTextColor={c.textMuted}
                accessibilityLabel="New collection name"
                style={[
                  styles.words,
                  { color: c.text, borderColor: c.border, backgroundColor: c.surfaceRaised },
                ]}
              />
              <Button
                title="Create"
                disabled={!name.trim()}
                onPress={() => {
                  const id = Math.random().toString(36).slice(2, 12);
                  update((p) => ({
                    ...p,
                    collections: [...p.collections, { id, name: name.trim(), refs: [ref] }],
                  }));
                  setName('');
                }}
              />
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Row({
  icon,
  label,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.sheetRow}>
      <Ionicons name={icon} size={20} color={c.accent} />
      <Text>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { gap: space.sm, paddingTop: space.sm, paddingBottom: space.xs },
  search: {
    marginHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 44,
  },
  input: { flex: 1, minWidth: 0, fontWeight: weights.regular, fontSize: 15, height: 42 },
  chips: { gap: 8, paddingHorizontal: space.lg, alignItems: 'center' },
  chip: {
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tones: { flexDirection: 'row', gap: 10, paddingHorizontal: space.lg },
  tone: { borderWidth: 2, borderRadius: 16, padding: 2 },
  toneDot: { width: 22, height: 22, borderRadius: 11 },
  center: { alignItems: 'center', justifyContent: 'center' },
  empty: { textAlign: 'center', paddingVertical: 48 },
  tray: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: space.sm, gap: space.sm },
  sendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: space.lg,
    paddingVertical: 4,
  },
  words: {
    flex: 1,
    minWidth: 0,
    height: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontWeight: weights.regular,
    fontSize: 15,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: space.md,
    paddingBottom: space.xl,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: space.lg,
    minHeight: 48,
  },
  toneGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.md },
  toneCell: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
