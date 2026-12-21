import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import {
  EMPTY_GIF_PREFS,
  GIF_CATEGORIES,
  frequentGifs,
  gifItemOf,
  searchGifFavorites,
  suggestGifSearches,
  type GifCategory,
  type GifConfig,
  type GifItem,
  type GifMessage,
  type GifPage,
  type GifPrefs,
  type GifPrefsChange,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LocalAttachment, PendingFileInput } from '../db/store';
import { keepPickedFile } from '../lib/localFiles';
import { useWorkspace } from '../state/AppProvider';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { useSignedUrl } from './Attachments';
import { Text } from './Text';

/**
 * GIFs on the phone (docs/gifs.md): the same API, lists and rules as the web. Search goes
 * through the server (keys never reach the app) and GIF pictures through its privacy proxy.
 */

let configCache: GifConfig | null = null;

/** What the GIF button can do here; follows the workspace's GIF settings live. */
export function useGifConfig(): GifConfig | null {
  const { engine } = useWorkspace();
  const [config, setConfig] = useState<GifConfig | null>(configCache);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void engine
        .gifs<GifConfig>('GET', '/v1/gifs/config')
        .then((c) => {
          configCache = c;
          if (alive) setConfig(c);
        })
        .catch(() => undefined);
    load();
    const off = engine.events.on('tenant', (e) => {
      if (e.area === 'gifs') load();
    });
    return () => {
      alive = false;
      off();
    };
  }, [engine]);
  return config;
}

/** Your favourites, recents and searches (synced; changes show at once and queue offline). */
export function useGifPrefs(refresh = false) {
  const { engine } = useWorkspace();
  const [prefs, setPrefs] = useState<GifPrefs>(EMPTY_GIF_PREFS);
  useEffect(() => {
    void engine.gifPrefs().then(setPrefs);
    if (refresh) void engine.refreshGifPrefs().then(setPrefs, () => undefined);
    return engine.events.on('gifPrefs', setPrefs);
  }, [engine, refresh]);
  const change = useCallback(
    (...changes: GifPrefsChange[]) => void engine.changeGifs(changes).catch(() => undefined),
    [engine],
  );
  return { prefs, change };
}

type Tab = 'trending' | 'favorites' | 'recent' | 'categories';

/** One page-by-page GIF list (trending, a search or a category). */
function useGifFeed(query: string | null, active: boolean) {
  const { engine } = useWorkspace();
  const [items, setItems] = useState<GifItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gen = useRef(0);
  const load = useCallback(
    async (cursor: string | null, reset: boolean) => {
      if (query === null) return;
      const mine = ++gen.current;
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (cursor) params.set('cursor', cursor);
      const path = `/v1/gifs/${query ? 'search' : 'trending'}${params.size ? `?${params}` : ''}`;
      try {
        const page = await engine.gifs<GifPage>('GET', path);
        if (mine !== gen.current) return;
        setItems((old) => {
          const seen = new Set(reset ? [] : old.map((g) => g.id));
          return [...(reset ? [] : old), ...page.items.filter((g) => !seen.has(g.id))];
        });
        setNext(page.next);
      } catch (e) {
        if (mine === gen.current) setError(e instanceof Error ? e.message : 'Could not load GIFs');
      } finally {
        if (mine === gen.current) setLoading(false);
      }
    },
    [engine, query],
  );
  useEffect(() => {
    if (!active) return;
    setItems([]);
    setNext(null);
    const t = setTimeout(() => void load(null, true), query ? 300 : 0);
    return () => clearTimeout(t);
  }, [active, load, query]);
  return {
    items,
    loading,
    error,
    more: () => (next && !loading ? void load(next, false) : undefined),
    retry: () => void load(null, true),
  };
}

/**
 * The GIF bottom sheet: search with suggestions, Trending / Favourites / Recent / Categories,
 * a preview with a caption before sending, and Upload GIF.
 */
export function GifSheet({
  visible,
  config,
  onClose,
  onSend,
  onUpload,
}: {
  visible: boolean;
  config: GifConfig | null;
  onClose: () => void;
  onSend: (item: GifItem, caption: string) => void;
  /** Send a GIF file from the phone as a native GIF. */
  onUpload: (file: PendingFileInput, size: { width: number; height: number }) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { prefs, change } = useGifPrefs(visible);
  const [tab, setTab] = useState<Tab>('trending');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<GifCategory | null>(null);
  const [focused, setFocused] = useState(false);
  const [picked, setPicked] = useState<GifItem | null>(null);
  const [caption, setCaption] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const term = q.trim() || category?.query || '';
  const feedOn = visible && (!!term || tab === 'trending');
  const feed = useGifFeed(feedOn ? term : null, feedOn);

  useEffect(() => {
    if (!visible) {
      setPicked(null);
      setCaption('');
      setNote(null);
    }
  }, [visible]);
  // Remember a finished search (on every device) after a pause in typing.
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return;
    const t = setTimeout(() => change({ op: 'searched', q: s }), 1500);
    return () => clearTimeout(t);
  }, [q, change]);

  const favIds = useMemo(() => new Set(prefs.favorites.map((f) => f.id)), [prefs.favorites]);
  const toggleFav = (g: GifItem) =>
    change(favIds.has(g.id) ? { op: 'unfavorite', id: g.id } : { op: 'favorite', item: g });

  const list: GifItem[] = term
    ? tab === 'favorites'
      ? searchGifFavorites(prefs.favorites, term)
      : feed.items
    : tab === 'favorites'
      ? prefs.favorites
      : tab === 'recent'
        ? prefs.recents
        : feed.items;
  const showingFeed = term ? tab !== 'favorites' : tab === 'trending';
  const suggestions = focused && !category ? suggestGifSearches(q, prefs.searches) : [];

  const upload = async () => {
    setNote(null);
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: false,
      // Keep the original file so the animation isn't flattened into a still picture.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (r.canceled) return;
    const a = r.assets[0]!;
    const name = a.fileName ?? `gif-${Date.now()}.gif`;
    if (a.mimeType !== 'image/gif' && !/\.gif$/i.test(name))
      return setNote('Pick a GIF file. Other pictures go in Photos.');
    if (config && a.fileSize && a.fileSize > config.maxUploadBytes)
      return setNote(`GIFs can be up to ${Math.round(config.maxUploadBytes / 1048576)} MB here.`);
    const localUri = await keepPickedFile(a.uri, name);
    onUpload(
      {
        localUri,
        fileName: name,
        mimeType: 'image/gif',
        sizeBytes: a.fileSize ?? 0,
        width: a.width,
        height: a.height,
      },
      { width: a.width || 1, height: a.height || 1 },
    );
    onClose();
  };

  if (!visible) return null;
  const off = config && !config.enabled;
  const noCatalogue = config && config.enabled && !config.provider && !config.library;

  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: alpha('#000000', 0.35) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View
          testID="gif-sheet"
          style={[
            styles.sheet,
            {
              height: Math.round(height * 0.78),
              backgroundColor: c.surfaceRaised,
              borderColor: c.border,
              paddingBottom: insets.bottom + space.sm,
            },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: alpha(c.text, 0.2) }]} />
          {picked ? (
            <GifPreviewPane
              item={picked}
              caption={caption}
              onCaption={setCaption}
              onCancel={() => setPicked(null)}
              onSend={() => {
                onSend(picked, caption.trim());
                onClose();
              }}
            />
          ) : (
            <>
              <View style={styles.head}>
                {category ? (
                  <Pressable
                    onPress={() => setCategory(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Back to categories"
                    hitSlop={8}
                  >
                    <Ionicons name="chevron-back" size={22} color={c.text} />
                  </Pressable>
                ) : null}
                <View
                  style={[
                    styles.search,
                    { backgroundColor: alpha(c.text, 0.06), borderColor: c.border },
                  ]}
                >
                  <Ionicons name="search" size={16} color={c.textMuted} />
                  <TextInput
                    value={category && !q ? category.label : q}
                    onChangeText={(t) => {
                      setCategory(null);
                      setQ(t);
                    }}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setTimeout(() => setFocused(false), 150)}
                    placeholder={tab === 'favorites' ? 'Search your favourites' : 'Search GIFs'}
                    placeholderTextColor={c.textSubtle}
                    style={[styles.searchInput, { color: c.text }]}
                    returnKeyType="search"
                    accessibilityLabel="Search GIFs"
                    testID="gif-search"
                  />
                  {q ? (
                    <Pressable onPress={() => setQ('')} accessibilityLabel="Clear search">
                      <Ionicons name="close-circle" size={16} color={c.textMuted} />
                    </Pressable>
                  ) : null}
                </View>
                <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
                  <Ionicons name="close" size={22} color={c.textMuted} />
                </Pressable>
              </View>
              {suggestions.length || (focused && !q && prefs.searches.length) ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chips}
                  keyboardShouldPersistTaps="handled"
                >
                  {suggestions.map((s) => (
                    <Pressable
                      key={s}
                      onPress={() => setQ(s)}
                      style={[styles.chip, { borderColor: c.border }]}
                    >
                      <Text variant="meta">
                        {prefs.searches.includes(s) ? '🕘 ' : ''}
                        {s}
                      </Text>
                    </Pressable>
                  ))}
                  {!q && prefs.searches.length ? (
                    <Pressable
                      onPress={() => change({ op: 'clear-searches' })}
                      style={[styles.chip, { borderColor: c.border }]}
                    >
                      <Text variant="meta" tone="muted">
                        Clear recent searches
                      </Text>
                    </Pressable>
                  ) : null}
                </ScrollView>
              ) : null}
              <View style={styles.tabs}>
                {(
                  [
                    ['trending', 'Trending', 'flame-outline'],
                    ['favorites', 'Favourites', 'star-outline'],
                    ['recent', 'Recent', 'time-outline'],
                    ['categories', 'Categories', 'grid-outline'],
                  ] as const
                ).map(([id, label, icon]) => {
                  const on = tab === id && !(id === 'categories' && category);
                  return (
                    <Pressable
                      key={id}
                      onPress={() => {
                        setTab(id);
                        setCategory(null);
                        if (id !== 'favorites') setQ('');
                      }}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                      style={[
                        styles.tab,
                        { backgroundColor: on ? alpha(c.accent, 0.14) : 'transparent' },
                      ]}
                    >
                      <Ionicons name={icon} size={14} color={on ? c.accent : c.textMuted} />
                      <Text variant="meta" style={{ color: on ? c.accent : c.textMuted }}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {off ? (
                <Empty
                  icon="ban-outline"
                  text={
                    config.reason === 'plan'
                      ? 'GIFs are not part of your plan.'
                      : 'GIFs are switched off in this workspace.'
                  }
                />
              ) : tab === 'categories' && !category && !q.trim() ? (
                <Categories
                  onPick={(cat) => {
                    setCategory(cat);
                    if (!cat.query) setTab('trending');
                  }}
                />
              ) : (
                <>
                  {tab === 'recent' && !term && prefs.recents.length > 2 ? (
                    <View style={{ paddingHorizontal: space.md }}>
                      <Text variant="overline" tone="muted">
                        Frequently used
                      </Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        {frequentGifs(prefs, 8).map((g) => (
                          <Pressable key={g.id} onPress={() => setPicked(g)} style={styles.freq}>
                            <GifThumb item={g} height={56} />
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  ) : null}
                  <GifGrid
                    items={list}
                    favIds={favIds}
                    onPick={setPicked}
                    onFavourite={toggleFav}
                    onEnd={showingFeed ? feed.more : undefined}
                    loading={showingFeed && feed.loading}
                    empty={
                      showingFeed && feed.error ? (
                        <Empty icon="cloud-offline-outline" text={feed.error}>
                          <Pressable
                            onPress={feed.retry}
                            style={[styles.retry, { borderColor: c.border }]}
                          >
                            <Text variant="label" tone="accent">
                              Try again
                            </Text>
                          </Pressable>
                        </Empty>
                      ) : showingFeed && noCatalogue ? (
                        <Empty
                          icon="images-outline"
                          text="No GIF search is set up yet. A workspace owner can add a GIPHY or KLIPY key in Settings → Integrations."
                        />
                      ) : tab === 'favorites' && !term ? (
                        <Empty icon="star-outline" text="Tap the star on a GIF to keep it here." />
                      ) : tab === 'recent' && !term ? (
                        <Empty icon="time-outline" text="GIFs you send show up here." />
                      ) : (
                        <Empty icon="search" text={`No GIFs found for “${term}”.`} />
                      )
                    }
                  />
                </>
              )}
              {note ? (
                <Text variant="meta" tone="danger" style={{ paddingHorizontal: space.md }}>
                  {note}
                </Text>
              ) : null}
              <View style={[styles.foot, { borderColor: c.border }]}>
                <Text variant="meta" tone="subtle" style={{ flex: 1 }} numberOfLines={2}>
                  {config?.provider
                    ? `${config.provider.attribution}. Searches go through SampConnect, not your device.`
                    : 'Workspace GIFs'}
                </Text>
                {config?.allowUploads && config.enabled ? (
                  <Pressable
                    onPress={() => void upload()}
                    accessibilityRole="button"
                    testID="gif-upload"
                    style={[styles.uploadBtn, { borderColor: c.border }]}
                  >
                    <Ionicons name="cloud-upload-outline" size={15} color={c.accent} />
                    <Text variant="label" tone="accent">
                      Upload GIF
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function Empty({
  icon,
  text,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  children?: React.ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={30} color={theme.colors.textSubtle} />
      <Text variant="body" tone="muted" style={{ textAlign: 'center' }}>
        {text}
      </Text>
      {children}
    </View>
  );
}

function Categories({ onPick }: { onPick: (c: GifCategory) => void }) {
  return (
    <ScrollView contentContainerStyle={styles.cats} testID="gif-categories">
      {GIF_CATEGORIES.map((cat) => (
        <Pressable
          key={cat.id}
          onPress={() => onPick(cat)}
          accessibilityRole="button"
          style={[styles.cat, { backgroundColor: cat.colors[0] }]}
        >
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: cat.colors[1], opacity: 0.55, left: '45%' },
            ]}
          />
          <Text variant="title">{cat.emoji}</Text>
          <Text variant="bodyStrong" style={{ color: '#ffffff' }}>
            {cat.label}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Two-column grid (each column keeps the GIFs' shapes); loads more near the end. */
function GifGrid({
  items,
  favIds,
  onPick,
  onFavourite,
  onEnd,
  loading,
  empty,
}: {
  items: GifItem[];
  favIds: Set<string>;
  onPick: (g: GifItem) => void;
  onFavourite: (g: GifItem) => void;
  onEnd?: () => void;
  loading: boolean;
  empty: React.ReactNode;
}) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const col = Math.floor((Math.min(width, 640) - space.md * 2 - space.xs) / 2);
  // Rows of two keep FlatList virtualisation simple and the scroll smooth.
  const rows = useMemo(() => {
    const out: GifItem[][] = [];
    for (let i = 0; i < items.length; i += 2) out.push(items.slice(i, i + 2));
    return out;
  }, [items]);
  if (!items.length && loading)
    return (
      <View style={styles.empty}>
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  if (!items.length) return <>{empty}</>;
  return (
    <FlatList
      testID="gif-grid"
      data={rows}
      keyExtractor={(r) => r.map((g) => g.id).join('|')}
      contentContainerStyle={{ paddingHorizontal: space.md, gap: space.xs }}
      onEndReached={onEnd}
      onEndReachedThreshold={0.6}
      initialNumToRender={6}
      windowSize={5}
      keyboardShouldPersistTaps="handled"
      ListFooterComponent={
        loading ? (
          <ActivityIndicator color={theme.colors.accent} style={{ margin: space.md }} />
        ) : undefined
      }
      renderItem={({ item: row }) => {
        const h = Math.min(
          col * 1.4,
          Math.max(...row.map((g) => Math.round((col * g.height) / Math.max(1, g.width)))),
        );
        return (
          <View style={{ flexDirection: 'row', gap: space.xs }}>
            {row.map((g) => (
              <Pressable
                key={g.id}
                onPress={() => onPick(g)}
                accessibilityRole="button"
                accessibilityLabel={g.title || 'GIF'}
                style={{ width: col, height: h }}
              >
                <GifThumb item={g} height={h} width={col} />
                <Pressable
                  onPress={() => onFavourite(g)}
                  hitSlop={6}
                  accessibilityLabel={
                    favIds.has(g.id) ? 'Remove from favourites' : 'Add to favourites'
                  }
                  style={styles.star}
                >
                  <Ionicons
                    name={favIds.has(g.id) ? 'star' : 'star-outline'}
                    size={16}
                    color={favIds.has(g.id) ? '#facc15' : '#ffffff'}
                  />
                </Pressable>
              </Pressable>
            ))}
          </View>
        );
      }}
    />
  );
}

/** A GIF picture from the picker lists; hidden when it can't load. */
function GifThumb({ item, height, width }: { item: GifItem; height: number; width?: number }) {
  const { theme } = useTheme();
  const abs = useMediaUrl();
  const [broken, setBroken] = useState(false);
  const w = width ?? Math.round((height * item.width) / Math.max(1, item.height));
  const src = abs(item.preview || item.url);
  return (
    <View
      style={[styles.thumb, { width: w, height, backgroundColor: alpha(theme.colors.text, 0.08) }]}
    >
      {src && !broken ? (
        <Image
          source={{ uri: src }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setBroken(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Ionicons name="image-outline" size={20} color={theme.colors.textSubtle} />
      )}
    </View>
  );
}

function GifPreviewPane({
  item,
  caption,
  onCaption,
  onCancel,
  onSend,
}: {
  item: GifItem;
  caption: string;
  onCaption: (t: string) => void;
  onCancel: () => void;
  onSend: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const abs = useMediaUrl();
  const w = Math.min(width - space.md * 2, 420);
  const h = Math.min(320, Math.round((w * item.height) / Math.max(1, item.width)));
  return (
    <View style={{ flex: 1, padding: space.md, gap: space.md }} testID="gif-preview">
      <Text variant="heading">Send this GIF?</Text>
      <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
        <Image
          source={{ uri: abs(item.url || item.preview) ?? undefined }}
          style={{
            width: Math.round((h * item.width) / Math.max(1, item.height)),
            height: h,
            borderRadius: radius.md,
          }}
          resizeMode="contain"
          accessibilityLabel={item.title || 'GIF'}
        />
        {item.title ? (
          <Text variant="meta" tone="muted" numberOfLines={1} style={{ marginTop: space.xs }}>
            {item.title}
          </Text>
        ) : null}
      </View>
      <TextInput
        value={caption}
        onChangeText={onCaption}
        placeholder="Add a caption (optional)"
        placeholderTextColor={c.textSubtle}
        maxLength={500}
        style={[styles.caption, { color: c.text, borderColor: c.border }]}
      />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          style={[styles.btn, { borderColor: c.border, flex: 1 }]}
        >
          <Text variant="bodyStrong">Cancel</Text>
        </Pressable>
        <Pressable
          onPress={onSend}
          accessibilityRole="button"
          testID="gif-send"
          style={[styles.btn, { backgroundColor: c.accent, borderColor: c.accent, flex: 1 }]}
        >
          <Ionicons name="send" size={15} color={c.onAccent} />
          <Text variant="bodyStrong" tone="onAccent">
            Send
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Server paths (proxied GIFs, signed file links) as full addresses for <Image>. */
function useMediaUrl() {
  const { engine } = useWorkspace();
  return useCallback(
    (p: string | null | undefined) => (!p ? null : p.startsWith('/') ? engine.serverUrl(p) : p),
    [engine],
  );
}

/** Where a GIF message's picture is: the proxied provider link or the copied file. */
function useGifSource(gif: GifMessage, file: LocalAttachment | undefined) {
  const { engine } = useWorkspace();
  const provider = gif.source === 'giphy' || gif.source === 'klipy';
  const { url } = useSignedUrl(file?.attachmentId ?? null, !provider && !file?.localUri);
  if (provider)
    return {
      uri: gif.url ? engine.serverUrl(gif.url) : null,
      still: gif.still ? engine.serverUrl(gif.still) : null,
    };
  return { uri: file?.localUri ?? url, still: null };
}

/**
 * A GIF in a chat: plays in place (keeps its shape), tap to pause, opens full screen with
 * Favourite, Copy link and Download. Starts paused with reduced motion on.
 */
export function GifBubble({
  gif,
  file,
  onLongPress,
}: {
  gif: GifMessage;
  file?: LocalAttachment;
  onLongPress?: () => void;
}) {
  const { theme, reducedMotion } = useTheme();
  const { width } = useWindowDimensions();
  const [paused, setPaused] = useState(reducedMotion);
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const src = useGifSource(gif, file);
  const w = Math.min(240, width * 0.62);
  const h = Math.min(300, Math.round((w * gif.height) / Math.max(1, gif.width)));
  const shown = paused && src.still ? src.still : src.uri;
  return (
    <View testID="gif-message">
      <Pressable
        onPress={() => setOpen(true)}
        onLongPress={onLongPress}
        delayLongPress={300}
        accessibilityRole="imagebutton"
        accessibilityLabel={`GIF${gif.title ? `: ${gif.title}` : ''}. Double tap to open`}
        style={[
          styles.gif,
          { width: w, height: h, backgroundColor: alpha(theme.colors.text, 0.08) },
        ]}
      >
        {shown && !broken && !(paused && !src.still) ? (
          <Image
            source={{ uri: shown }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            onError={() => setBroken(true)}
          />
        ) : (
          <Ionicons
            name={broken ? 'image-outline' : 'play-circle'}
            size={34}
            color={theme.colors.textSubtle}
          />
        )}
        <View style={styles.badge}>
          <Text variant="overline" style={{ color: '#ffffff' }}>
            GIF
          </Text>
        </View>
        <Pressable
          onPress={() => setPaused((p) => !p)}
          hitSlop={8}
          accessibilityLabel={paused ? 'Play GIF' : 'Pause GIF'}
          style={styles.pause}
        >
          <Ionicons name={paused ? 'play' : 'pause'} size={14} color="#ffffff" />
        </Pressable>
      </Pressable>
      {open ? (
        <GifViewer gif={gif} file={file} uri={src.uri} onClose={() => setOpen(false)} />
      ) : null}
    </View>
  );
}

function GifViewer({
  gif,
  file,
  uri,
  onClose,
}: {
  gif: GifMessage;
  file?: LocalAttachment;
  uri: string | null;
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { prefs, change } = useGifPrefs();
  const [note, setNote] = useState<string | null>(null);
  const item = gifItemOf(
    gif,
    file?.attachmentId
      ? { attachmentId: file.attachmentId, width: file.width, height: file.height }
      : null,
  );
  const fav = !!item && prefs.favorites.some((f) => f.id === item.id);
  const w = Math.min(width - 32, (height * 0.6 * gif.width) / Math.max(1, gif.height));
  const h = Math.round((w * gif.height) / Math.max(1, gif.width));
  const download = async () => {
    const provider = gif.source === 'giphy' || gif.source === 'klipy';
    const target = provider
      ? gif.url
        ? `${engine.serverUrl(gif.url)}?download=1`
        : null
      : file?.attachmentId
        ? await engine.attachmentUrl(file.attachmentId)
        : null;
    if (!target) return;
    if (Platform.OS === 'web') globalThis.open?.(target, '_blank');
    else await Linking.openURL(target);
  };
  const action = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    run: () => void | Promise<void>,
    testID?: string,
  ) => (
    <Pressable
      onPress={() => void Promise.resolve(run()).catch(() => setNote('That did not work.'))}
      accessibilityRole="button"
      testID={testID}
      style={styles.viewerBtn}
    >
      <Ionicons name={icon} size={22} color="#ffffff" />
      <Text variant="meta" style={{ color: '#ffffff' }}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={[styles.viewer, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
        testID="gif-viewer"
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        {uri ? (
          <Image source={{ uri }} style={{ width: w, height: h }} resizeMode="contain" />
        ) : (
          <ActivityIndicator color="#ffffff" />
        )}
        {gif.title ? (
          <Text variant="body" style={{ color: '#ffffff', marginTop: space.sm }} numberOfLines={2}>
            {gif.title}
          </Text>
        ) : null}
        <View style={styles.viewerBar}>
          {item
            ? action(fav ? 'star' : 'star-outline', fav ? 'Favourite' : 'Add to favourites', () =>
                change(fav ? { op: 'unfavorite', id: item.id } : { op: 'favorite', item }),
              )
            : null}
          {gif.pageUrl
            ? action('link-outline', 'Copy link', async () => {
                await Clipboard.setStringAsync(gif.pageUrl!);
                setNote('Link copied');
              })
            : null}
          {action('download-outline', 'Download', download)}
          {action('close', 'Close', onClose)}
        </View>
        {note ? (
          <Text variant="meta" style={{ color: '#ffffff' }}>
            {note}
          </Text>
        ) : null}
        {gif.source === 'giphy' || gif.source === 'klipy' ? (
          <Text variant="meta" style={{ color: alpha('#ffffff', 0.6), marginTop: space.xs }}>
            Powered by {gif.source === 'giphy' ? 'GIPHY' : 'KLIPY'}
          </Text>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: space.xs,
    gap: space.sm,
    overflow: 'hidden',
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
  },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.sm,
    height: 38,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  chips: { gap: space.xs, paddingHorizontal: space.md },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 5,
  },
  tabs: { flexDirection: 'row', gap: 4, paddingHorizontal: space.md },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  cats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingBottom: space.md,
  },
  cat: {
    width: '48%',
    height: 76,
    borderRadius: radius.lg,
    overflow: 'hidden',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  thumb: {
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  star: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 12,
    padding: 3,
  },
  freq: { marginRight: space.xs, marginTop: 4 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.lg,
  },
  retry: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingTop: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 6,
  },
  caption: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.sm,
    paddingVertical: 10,
    fontSize: 15,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    paddingVertical: 12,
  },
  gif: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  pause: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 12,
    padding: 5,
  },
  viewer: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  viewerBar: { flexDirection: 'row', gap: space.lg, marginTop: space.md },
  viewerBtn: { alignItems: 'center', gap: 4, minWidth: 64 },
});
