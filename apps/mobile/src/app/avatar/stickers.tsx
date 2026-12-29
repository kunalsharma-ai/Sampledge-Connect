import {
  AVATAR_REACTION_CATEGORIES,
  AVATAR_STICKERS,
  AVATAR_STICKER_PACKS,
  STICKERS,
  STICKER_PACKS,
  MAX_STICKER_WORDS,
  avatarSticker,
  avatarStickerText,
  avatarPacksAllowed,
  avatarReactionKey,
  featureUsable,
  mostUsedStickers,
  pushRecentSticker,
  pushStickerSearch,
  searchAvatarStickers,
  searchStickers,
  sentSticker,
  stickerAnimation,
  stickerById,
  stickerText,
  toggleFavouriteSticker,
  type AvatarStickerInfo,
  type StickerPrefs,
} from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { StickerArt } from '../../components/StickerArt';
import { Text } from '../../components/Text';
import { AvatarArt, useAvatarApi, useAvatarMotion, useAvatarStudio } from '../../lib/avatar';
import { useWorkspace } from '../../state/AppProvider';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const AVATAR_PREFIX = 'avatar:';
const EMPTY: StickerPrefs = { recent: [], favourites: [] };
const isAvatarRef = (ref: string) => ref.startsWith(AVATAR_PREFIX);
const avatarIdOf = (ref: string) => ref.slice(AVATAR_PREFIX.length);
type LibTab = 'recent' | 'favourites' | string;
/** Avatar views: fixed tabs, `cat:<id>` or `pack:<id>`. */
type AvatarView = string;

let trendingCache: string[] | null = null;

/**
 * The one sticker picker on the phone (docs/avatar-studio.md, docs/messaging.md → Stickers).
 * `mode=avatar` (composer → Avatar button) opens your avatar reactions: Recent, Favourites,
 * Most used, Trending, All, Animated, 7 categories, 12 packs and search with recent searches.
 * The default opens the word-sticker library with a My avatar switch. Tap sends (queued,
 * works offline); long-press stars a favourite. Recents, favourites, use counts and searches
 * live in your appearance, so every device shares them. Without `conversationId` it browses.
 */
export default function StickerPicker() {
  const params = useLocalSearchParams<{
    conversationId?: string;
    mode?: string;
    replyTo?: string;
    /** React to this message (local client id) with an avatar reaction instead of sending one. */
    reactTo?: string;
  }>();
  const reactTo = params.reactTo || null;
  const { conversationId } = params;
  const { engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const api = useAvatarApi();
  const motion = useAvatarMotion();
  const { data, error } = useAvatarStudio();
  const { e } = useMyEntitlements();
  // Reactions on a message come only from the avatar library.
  const library = !reactTo && (!e || featureUsable(e, 'messaging.stickers'));
  // The workspace may switch avatar stickers off or narrow them to some packs.
  const avatarOn = !e || featureUsable(e, 'avatar.stickers');
  const avatarOk = (id: string) => {
    const x = avatarSticker(id);
    return !!x && avatarOn && avatarPacksAllowed(e, x.packs);
  };
  const { appearance, choose } = useAppearanceChoice();
  const prefs = appearance.stickers ?? EMPTY;
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [words, setWords] = useState('');
  const [mode, setMode] = useState<'library' | 'avatar'>(
    params.mode === 'avatar' || reactTo ? 'avatar' : 'library',
  );
  const [libTab, setLibTab] = useState<LibTab | null>(null);
  const [view, setView] = useState<AvatarView | null>(null);
  const [trending, setTrending] = useState<string[] | null>(trendingCache);
  const look = data?.avatar ?? null;
  const { width } = useWindowDimensions();
  const cols = width >= 700 ? 6 : 4;
  const tile = Math.floor((width - space.lg * 2 - (cols - 1) * 8) / cols);

  useEffect(() => {
    if (mode !== 'avatar' || trendingCache) return;
    api
      .trending()
      .then((r) => setTrending((trendingCache = r.stickers)))
      .catch(() => setTrending([]));
  }, [api, mode]);

  const avatarRecent = prefs.recent.filter((r) => isAvatarRef(r) && avatarSticker(avatarIdOf(r)));
  const avatarFavs = prefs.favourites.filter((r) => isAvatarRef(r) && avatarSticker(avatarIdOf(r)));
  const currentView = view ?? (avatarRecent.length ? 'recent' : 'all');
  const libCurrent: LibTab =
    libTab ?? (prefs.recent.length ? 'recent' : library ? 'office' : 'recent');
  const q = query.trim();

  const usable = (ref: string) =>
    isAvatarRef(ref) ? !!look && !!avatarSticker(avatarIdOf(ref)) : library && !!stickerById(ref);
  const ofAvatar = (list: readonly AvatarStickerInfo[]) => list.map((x) => AVATAR_PREFIX + x.id);

  const noLook = !look || !avatarOn;
  const allRefs = useMemo(() => {
    if (mode === 'avatar') {
      if (noLook) return [];
      if (q) return ofAvatar(searchAvatarStickers(q));
      if (currentView === 'recent') return avatarRecent;
      if (currentView === 'favourites') return avatarFavs;
      if (currentView === 'trending')
        return (trending ?? []).filter((id) => avatarSticker(id)).map((id) => AVATAR_PREFIX + id);
      if (currentView === 'animated') return ofAvatar(AVATAR_STICKERS.filter((x) => x.motion));
      if (currentView.startsWith('cat:'))
        return ofAvatar(AVATAR_STICKERS.filter((x) => x.category === currentView.slice(4)));
      if (currentView.startsWith('pack:'))
        return ofAvatar(
          AVATAR_STICKERS.filter((x) =>
            (x.packs as readonly string[]).includes(currentView.slice(5)),
          ),
        );
      return ofAvatar(AVATAR_STICKERS);
    }
    if (q)
      return [
        ...(library ? searchStickers(q).map((x) => x.id) : []),
        ...(look ? ofAvatar(searchAvatarStickers(q)) : []),
      ];
    if (libCurrent === 'recent') return prefs.recent.filter(usable);
    if (libCurrent === 'favourites') return prefs.favourites.filter(usable);
    return STICKERS.filter((x) => x.pack === libCurrent).map((x) => x.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, look, noLook, q, currentView, trending, libCurrent, library, prefs]);
  const refs = allRefs.filter((r) => !isAvatarRef(r) || avatarOk(avatarIdOf(r)));
  const mostUsed =
    mode === 'avatar' && !q && currentView === 'recent'
      ? mostUsedStickers(prefs).filter((r) => isAvatarRef(r) && avatarOk(avatarIdOf(r)))
      : [];
  const animateAll = mode === 'avatar' && currentView === 'animated' && !q;

  // Your own words in place of the captions (not for reactions).
  const own = (!reactTo && words.trim()) || undefined;

  const send = async (ref: string) => {
    if (!conversationId && !reactTo) return;
    setBusy(true);
    try {
      let next = pushRecentSticker(prefs, ref);
      if (q) next = pushStickerSearch(next, q);
      choose({ stickers: next });
      if (reactTo) {
        // Queued like every reaction: works offline and reaches your other devices.
        if (isAvatarRef(ref))
          await engine.toggleReaction(reactTo, avatarReactionKey(avatarIdOf(ref)));
        router.back();
        return;
      }
      if (!conversationId) return;
      const replyTo = params.replyTo || null;
      if (isAvatarRef(ref)) {
        const id = avatarIdOf(ref);
        if (look)
          await engine.send(conversationId, avatarStickerText(id, own), {
            avatarSticker: { sticker: id, look, ...(own ? { words: own } : {}) },
            replyTo,
          });
      } else await engine.send(conversationId, stickerText(ref), { sticker: { id: ref }, replyTo });
      router.back();
    } finally {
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
  const chipText = (on: boolean) => ({ color: on ? c.onAccent : c.text });

  const renderTile = (ref: string) => {
    const info = isAvatarRef(ref) ? sentSticker({ sticker: avatarIdOf(ref), words: own }) : null;
    const def = info ? null : stickerById(ref);
    const caption = info?.caption ?? def?.caption ?? '';
    const fav = prefs.favourites.includes(ref);
    return (
      <Pressable
        key={ref}
        accessibilityRole="button"
        accessibilityLabel={`${reactTo ? 'React with' : 'Send sticker'}: ${caption}`}
        accessibilityHint={fav ? 'Long-press to unstar' : 'Long-press to star'}
        disabled={busy || (!conversationId && !reactTo)}
        onPress={() => void send(ref)}
        onLongPress={() => choose({ stickers: toggleFavouriteSticker(prefs, ref) })}
        style={[
          styles.tile,
          { width: tile, borderColor: c.border, backgroundColor: c.surfaceRaised },
        ]}
      >
        {info && look ? (
          <AvatarArt
            spec={look}
            sticker={info}
            size={tile - 10}
            idPrefix={`st${info.id}`}
            animate={motion && animateAll ? stickerAnimation(info.id) : 'none'}
          />
        ) : def ? (
          <StickerArt sticker={def} size={tile - 10} />
        ) : null}
        {fav ? (
          <View style={[styles.badge, { right: 4, backgroundColor: c.surface }]}>
            <Ionicons name="star" size={12} color={c.warning} />
          </View>
        ) : null}
        {info?.motion && !animateAll ? (
          <View
            style={[
              styles.badge,
              { left: 4, top: undefined, bottom: 4, backgroundColor: c.surface },
            ]}
            accessibilityLabel="Animated"
          >
            <Ionicons name="play" size={10} color={c.accent} />
          </View>
        ) : null}
      </Pressable>
    );
  };

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.sm }}>
      {library ? (
        <View
          style={[styles.segment, { backgroundColor: c.surfaceRaised }]}
          accessibilityRole="tablist"
        >
          {(['library', 'avatar'] as const).map((m) => (
            <Pressable
              key={m}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === m }}
              onPress={() => setMode(m)}
              testID={`picker-mode-${m}`}
              style={[styles.segBtn, mode === m && { backgroundColor: c.surface }]}
            >
              <Text variant="label" style={{ color: mode === m ? c.text : c.textMuted }}>
                {m === 'avatar' ? '🙂 My avatar' : '🏷️ Stickers'}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={[styles.search, { borderColor: c.border }]}>
        <Ionicons name="search-outline" size={16} color={c.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => q && choose({ stickers: pushStickerSearch(prefs, q) })}
          placeholder={mode === 'avatar' ? 'Search: laughing, busy, thank you…' : 'Search stickers'}
          placeholderTextColor={c.textSubtle}
          accessibilityLabel={mode === 'avatar' ? 'Search avatar reactions' : 'Search stickers'}
          returnKeyType="search"
          style={{ flex: 1, color: c.text, paddingVertical: 8 }}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search" hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {mode === 'avatar' && look && !noLook && !reactTo ? (
        <View style={[styles.search, { borderColor: c.border }]}>
          <Ionicons name="text-outline" size={16} color={c.textMuted} />
          <TextInput
            value={words}
            onChangeText={setWords}
            maxLength={MAX_STICKER_WORDS}
            placeholder="Your own words, like “Welcome, Meera!”"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Your own words"
            style={{ flex: 1, color: c.text, paddingVertical: 8 }}
          />
        </View>
      ) : null}
      {!q && mode === 'avatar' && look && prefs.searches?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <Ionicons name="time-outline" size={14} color={c.textMuted} />
          {prefs.searches.map((x) => (
            <Pressable
              key={x}
              onPress={() => setQuery(x)}
              style={[styles.recentSearch, { backgroundColor: c.surfaceRaised }]}
            >
              <Text variant="meta" tone="muted">
                {x}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {q || (mode === 'avatar' && noLook) ? null : mode === 'avatar' ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  ['recent', 'Recent', 'time-outline'],
                  ['favourites', 'Favourites', 'star-outline'],
                  ['trending', 'Trending', 'trending-up'],
                  ['all', 'All', 'grid-outline'],
                  ['animated', 'Animated', 'play-outline'],
                ] as const
              ).map(([id, label, icon]) => (
                <Pressable
                  key={id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: currentView === id }}
                  testID={`avatar-tab-${id}`}
                  onPress={() => setView(id)}
                  style={chip(currentView === id)}
                >
                  <Ionicons name={icon} size={14} color={chipText(currentView === id).color} />
                  <Text variant="label" style={chipText(currentView === id)}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[
                ...AVATAR_REACTION_CATEGORIES.map((x) => [`cat:${x.id}`, x.icon, x.name] as const),
                ...AVATAR_STICKER_PACKS.filter((x) => avatarPacksAllowed(e, [x.id])).map(
                  (x) => [`pack:${x.id}`, x.icon, x.name] as const,
                ),
              ].map(([id, icon, name]) => (
                <Pressable
                  key={id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: currentView === id }}
                  onPress={() => setView(id)}
                  style={chip(currentView === id)}
                >
                  <Text variant="label" style={chipText(currentView === id)}>
                    {icon} {name}
                  </Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        </>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: space.xs }}>
            {(
              [
                ['recent', 'Recent', 'time-outline'],
                ['favourites', 'Favourites', 'star-outline'],
              ] as const
            ).map(([id, label, icon]) => (
              <Pressable
                key={id}
                onPress={() => setLibTab(id)}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: libCurrent === id }}
                style={[
                  styles.tab,
                  {
                    backgroundColor:
                      libCurrent === id ? alpha(c.accent, 0.18) : alpha(c.accent, 0.06),
                  },
                  libCurrent === id && { borderColor: c.accent, borderWidth: 1 },
                ]}
              >
                <Ionicons name={icon} size={18} color={c.text} />
              </Pressable>
            ))}
            {library
              ? STICKER_PACKS.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => setLibTab(p.id)}
                    accessibilityRole="tab"
                    accessibilityLabel={p.name}
                    accessibilityState={{ selected: libCurrent === p.id }}
                    style={[
                      styles.tab,
                      {
                        backgroundColor:
                          libCurrent === p.id ? alpha(c.accent, 0.18) : alpha(c.accent, 0.06),
                      },
                      libCurrent === p.id && { borderColor: c.accent, borderWidth: 1 },
                    ]}
                  >
                    <Text>{p.icon}</Text>
                  </Pressable>
                ))
              : null}
          </View>
        </ScrollView>
      )}
      {mostUsed.length ? (
        <View style={{ gap: space.sm }}>
          <Text variant="label" tone="muted">
            🔥 Most used
          </Text>
          <View style={styles.grid}>{mostUsed.map(renderTile)}</View>
          <Text variant="label" tone="muted">
            🕘 Recently used
          </Text>
        </View>
      ) : null}
    </View>
  );

  const emptyText = q
    ? 'No stickers match that search. Try “love”, “busy” or “good morning”.'
    : (mode === 'avatar' ? currentView : libCurrent) === 'recent'
      ? 'Stickers you send show up here.'
      : (mode === 'avatar' ? currentView : libCurrent) === 'favourites'
        ? 'Long-press a sticker to keep it here.'
        : 'Loading…';

  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          title: reactTo
            ? 'React with your avatar'
            : mode === 'avatar'
              ? 'Avatar reactions'
              : 'Stickers',
        }}
      />
      <FlatList
        testID="sticker-picker"
        data={mode === 'avatar' && noLook ? [] : refs}
        key={cols}
        numColumns={cols}
        keyExtractor={(r) => r}
        renderItem={({ item }) => renderTile(item)}
        columnWrapperStyle={{ gap: 8 }}
        contentContainerStyle={{ padding: space.lg, gap: 8 }}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={16}
        windowSize={5}
        removeClippedSubviews
        ListHeaderComponent={header}
        ListEmptyComponent={
          mode === 'avatar' && noLook ? (
            <View style={{ gap: space.md, alignItems: 'center', paddingVertical: space.xl }}>
              {error && !data ? <Text tone="danger">{error}</Text> : null}
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {!avatarOn
                  ? 'Avatar stickers are switched off in this workspace.'
                  : data
                    ? 'Make your avatar first, then send it as stickers in any chat.'
                    : 'Loading your avatar…'}
              </Text>
              {data && avatarOn ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.replace('/avatar')}
                  style={[styles.btn, { backgroundColor: c.accent }]}
                >
                  <Text variant="bodyStrong" style={{ color: c.onAccent }}>
                    Create my avatar
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <Text tone="muted" style={{ textAlign: 'center', paddingVertical: space.xl }}>
              {emptyText}
            </Text>
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { borderWidth: 1, borderRadius: radius.md, padding: 4, alignItems: 'center' },
  btn: { borderRadius: radius.md, paddingHorizontal: 20, paddingVertical: 12 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 10,
  },
  segment: { flexDirection: 'row', borderRadius: 999, padding: 4, gap: 4 },
  segBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  recentSearch: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tab: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
