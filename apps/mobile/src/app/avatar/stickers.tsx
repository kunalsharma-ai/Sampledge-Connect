import {
  AVATAR_STICKERS,
  STICKERS,
  STICKER_PACKS,
  avatarSticker,
  avatarStickerText,
  featureUsable,
  pushRecentSticker,
  searchStickers,
  stickerById,
  stickerText,
  toggleFavouriteSticker,
  type StickerPrefs,
} from '@sampledge/contracts';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useMyEntitlements } from '../../components/PlanBits';
import { Screen } from '../../components/Screen';
import { StickerArt } from '../../components/StickerArt';
import { Text } from '../../components/Text';
import { AvatarArt, useAvatarStudio } from '../../lib/avatar';
import { useWorkspace } from '../../state/AppProvider';
import { useAppearanceChoice } from '../../state/useAppearanceChoice';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';

const AVATAR_PREFIX = 'avatar:';
const EMPTY: StickerPrefs = { recent: [], favourites: [] };
type Tab = 'recent' | 'favourites' | 'avatar' | string;

/**
 * The sticker picker (composer → Stickers; docs/messaging.md → Stickers): Recent, Favourites,
 * the built-in packs, your avatar, and search. Tap sends (queued, works offline); long-press
 * stars a favourite. Recents and favourites live in your appearance, so every device shares
 * them. Without `conversationId` (opened from My Space) it only browses.
 */
export default function StickerPicker() {
  const { conversationId } = useLocalSearchParams<{ conversationId?: string }>();
  const { engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const { data, error } = useAvatarStudio();
  const { e } = useMyEntitlements();
  const library = !e || featureUsable(e, 'messaging.stickers');
  const { appearance, choose } = useAppearanceChoice();
  const prefs = appearance.stickers ?? EMPTY;
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab | null>(null);
  const look = data?.avatar ?? null;
  const current: Tab = tab ?? (prefs.recent.length ? 'recent' : library ? 'office' : 'avatar');

  const usable = (ref: string) =>
    ref.startsWith(AVATAR_PREFIX)
      ? !!look && !!avatarSticker(ref.slice(AVATAR_PREFIX.length))
      : library && !!stickerById(ref);
  const q = query.trim().toLowerCase();
  const refs: string[] = q
    ? [
        ...(library ? searchStickers(q).map((x) => x.id) : []),
        ...(look
          ? AVATAR_STICKERS.filter((x) => x.caption.toLowerCase().includes(q)).map(
              (x) => AVATAR_PREFIX + x.id,
            )
          : []),
      ]
    : current === 'recent'
      ? prefs.recent.filter(usable)
      : current === 'favourites'
        ? prefs.favourites.filter(usable)
        : current === 'avatar'
          ? look
            ? AVATAR_STICKERS.map((x) => AVATAR_PREFIX + x.id)
            : []
          : STICKERS.filter((x) => x.pack === current).map((x) => x.id);

  const send = async (ref: string) => {
    if (!conversationId) return;
    setBusy(true);
    try {
      choose({ stickers: pushRecentSticker(prefs, ref) });
      if (ref.startsWith(AVATAR_PREFIX)) {
        const id = ref.slice(AVATAR_PREFIX.length);
        if (look)
          await engine.send(conversationId, avatarStickerText(id), {
            avatarSticker: { sticker: id, look },
          });
      } else await engine.send(conversationId, stickerText(ref), { sticker: { id: ref } });
      router.back();
    } finally {
      setBusy(false);
    }
  };

  const tabs: [Tab, string, React.ReactNode][] = [
    ['recent', 'Recent', <Ionicons key="r" name="time-outline" size={18} color={c.text} />],
    ['favourites', 'Favourites', <Ionicons key="f" name="star-outline" size={18} color={c.text} />],
    ...(library
      ? STICKER_PACKS.map((p): [Tab, string, React.ReactNode] => [
          p.id,
          p.name,
          <Text key={p.id}>{p.icon}</Text>,
        ])
      : []),
    ['avatar', 'My avatar', <Ionicons key="a" name="person-outline" size={18} color={c.text} />],
  ];

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Stickers' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.md }}
        keyboardShouldPersistTaps="handled"
        testID="sticker-picker"
      >
        <View style={[styles.search, { borderColor: c.border }]}>
          <Ionicons name="search-outline" size={16} color={c.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search stickers"
            placeholderTextColor={c.textSubtle}
            accessibilityLabel="Search stickers"
            style={{ flex: 1, color: c.text, paddingVertical: 8 }}
          />
        </View>
        {q ? null : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: space.xs }}>
              {tabs.map(([id, label, icon]) => {
                const on = current === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => setTab(id)}
                    accessibilityRole="tab"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: on }}
                    style={[
                      styles.tab,
                      { backgroundColor: on ? alpha(c.accent, 0.18) : alpha(c.accent, 0.06) },
                      on && { borderColor: c.accent, borderWidth: 1 },
                    ]}
                  >
                    {icon}
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        )}
        {current === 'avatar' && !q && !look ? (
          <View style={{ gap: space.md, alignItems: 'center', paddingVertical: space.xl }}>
            {error && !data ? <Text tone="danger">{error}</Text> : null}
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {data
                ? 'Make your avatar first, then send it as stickers in any chat.'
                : 'Loading your avatar…'}
            </Text>
            {data ? (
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
        ) : refs.length === 0 ? (
          <Text tone="muted" style={{ textAlign: 'center', paddingVertical: space.xl }}>
            {q
              ? 'No stickers match that search.'
              : current === 'recent'
                ? 'Stickers you send show up here.'
                : 'Long-press a sticker to keep it here.'}
          </Text>
        ) : (
          <View style={styles.grid}>
            {refs.map((ref) => {
              const avatarId = ref.startsWith(AVATAR_PREFIX)
                ? ref.slice(AVATAR_PREFIX.length)
                : null;
              const info = avatarId ? avatarSticker(avatarId) : null;
              const def = avatarId ? null : stickerById(ref);
              const caption = info?.caption ?? def?.caption ?? '';
              const fav = prefs.favourites.includes(ref);
              return (
                <Pressable
                  key={ref}
                  accessibilityRole="button"
                  accessibilityLabel={`Send sticker: ${caption}`}
                  accessibilityHint={fav ? 'Long-press to unstar' : 'Long-press to star'}
                  disabled={busy || !conversationId}
                  onPress={() => void send(ref)}
                  onLongPress={() => choose({ stickers: toggleFavouriteSticker(prefs, ref) })}
                  style={[styles.tile, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
                >
                  {info && look ? (
                    <AvatarArt spec={look} sticker={info} size={96} idPrefix={`st${info.id}`} />
                  ) : def ? (
                    <StickerArt sticker={def} size={96} />
                  ) : null}
                  {fav ? (
                    <View style={[styles.star, { backgroundColor: c.surface }]}>
                      <Ionicons name="star" size={12} color={c.warning} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  tile: { borderWidth: 1, borderRadius: radius.md, padding: 4 },
  btn: { borderRadius: radius.md, paddingHorizontal: 20, paddingVertical: 12 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 10,
  },
  tab: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  star: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
