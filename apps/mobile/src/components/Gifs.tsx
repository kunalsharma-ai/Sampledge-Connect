import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import {
  EMPTY_GIF_PREFS,
  GIF_MAX_VIDEO_SECONDS,
  GIF_PICKER_CATEGORIES,
  GIF_REPORT_REASONS,
  GIF_REPORT_REASON_LABEL,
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
  type GifReportReason,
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
function useGifFeed(query: string | null, active: boolean, popular = false) {
  const { engine } = useWorkspace();
  const [items, setItems] = useState<GifItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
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
      if (popular) params.delete('q');
      const kind = popular ? 'popular' : query ? 'search' : 'trending';
      const path = `/v1/gifs/${kind}${params.size ? `?${params}` : ''}`;
      try {
        const page = await engine.gifs<GifPage>('GET', path);
        if (mine !== gen.current) return;
        setItems((old) => {
          const seen = new Set(reset ? [] : old.map((g) => g.id));
          return [...(reset ? [] : old), ...page.items.filter((g) => !seen.has(g.id))];
        });
        setNext(page.next);
        setBlocked(!!page.blocked);
      } catch (e) {
        if (mine === gen.current) setError(e instanceof Error ? e.message : 'Could not load GIFs');
      } finally {
        if (mine === gen.current) setLoading(false);
      }
    },
    [engine, query, popular],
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
    blocked,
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
  /** Send a GIF, animated WebP or short MP4 from the phone as a native GIF; not offered without. */
  onUpload?: (file: PendingFileInput, size: { width: number; height: number }) => void;
}) {
  const { engine } = useWorkspace();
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
  const [sub, setSub] = useState<string | null>(null);
  const popularFeed = !q.trim() && category?.id === 'popular' && !sub;
  const term = q.trim() || sub || category?.query || '';
  const feedOn = visible && (!!term || tab === 'trending' || popularFeed);
  const feed = useGifFeed(feedOn ? term : null, feedOn, popularFeed);
  const hidden = useMemo(() => new Set(config?.blocked ?? []), [config?.blocked]);
  const visibleOnly = <T extends GifItem>(xs: T[]) =>
    hidden.size ? xs.filter((x) => !hidden.has(x.id)) : xs;
  const openCategory = (cat: GifCategory | null) => {
    setCategory(cat);
    setSub(null);
  };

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

  const list: GifItem[] = visibleOnly(
    term && !category
      ? tab === 'favorites'
        ? searchGifFavorites(prefs.favorites, term)
        : feed.items
      : category
        ? feed.items
        : tab === 'favorites'
          ? prefs.favorites
          : tab === 'recent'
            ? prefs.recents
            : feed.items,
  );
  const showingFeed = category ? true : term ? tab !== 'favorites' : tab === 'trending';
  const suggestions = focused && !category ? suggestGifSearches(q, prefs.searches) : [];

  const upload = async () => {
    setNote(null);
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      videoMaxDuration: GIF_MAX_VIDEO_SECONDS,
      quality: 1,
      allowsEditing: false,
      // Keep the original file so the animation isn't flattened into a still picture.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (r.canceled) return;
    const a = r.assets[0]!;
    const video =
      a.type === 'video' || a.mimeType === 'video/mp4' || /\.mp4$/i.test(a.fileName ?? '');
    const mimeType = video
      ? 'video/mp4'
      : a.mimeType === 'image/webp' || /\.webp$/i.test(a.fileName ?? '')
        ? 'image/webp'
        : 'image/gif';
    const name = a.fileName ?? `gif-${Date.now()}.${mimeType.split('/')[1]}`;
    if (
      !video &&
      a.mimeType !== 'image/gif' &&
      a.mimeType !== 'image/webp' &&
      !/\.(gif|webp)$/i.test(name)
    )
      return setNote('Pick a GIF, animated WebP or short MP4. Other pictures go in Photos.');
    if (video && a.mimeType && a.mimeType !== 'video/mp4' && !/\.mp4$/i.test(name))
      return setNote('Videos must be MP4 to send as a GIF.');
    if (video && a.duration && a.duration / 1000 > GIF_MAX_VIDEO_SECONDS)
      return setNote(
        `GIF clips can be up to ${GIF_MAX_VIDEO_SECONDS} seconds. Send longer clips as a video.`,
      );
    if (config && a.fileSize && a.fileSize > config.maxUploadBytes)
      return setNote(`GIFs can be up to ${Math.round(config.maxUploadBytes / 1048576)} MB here.`);
    const localUri = await keepPickedFile(a.uri, name);
    onUpload?.(
      {
        localUri,
        fileName: name,
        mimeType,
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
              onReport={(reason) =>
                engine.gifs('POST', '/v1/gifs/reports', { item: picked, reason, note: '' })
              }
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
                    onPress={() => openCategory(null)}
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
                      openCategory(null);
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
                        openCategory(null);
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
              ) : noCatalogue && !q.trim() && tab !== 'favorites' && tab !== 'recent' ? (
                <SetupCard config={config} />
              ) : tab === 'categories' && !category && !q.trim() ? (
                <Categories
                  hidden={hidden}
                  onPick={(cat) => {
                    if (!cat.query) {
                      openCategory(null);
                      setTab('trending');
                    } else openCategory(cat);
                  }}
                />
              ) : feed.blocked && showingFeed ? (
                <Empty
                  icon="ban-outline"
                  text="Your workspace doesn’t allow that search. Try another word, like “thank you”."
                />
              ) : (
                <>
                  {category?.more?.length ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chips}
                      style={{ flexGrow: 0 }}
                    >
                      {[category.id === 'popular' ? null : category.query, ...category.more]
                        .filter((x, i, a) => a.indexOf(x) === i)
                        .map((s) => {
                          const on =
                            (sub ?? (category.id === 'popular' ? null : category.query)) === s;
                          return (
                            <Pressable
                              key={s ?? 'all'}
                              onPress={() => setSub(s === category.query ? null : s)}
                              style={[
                                styles.chip,
                                {
                                  borderColor: on ? c.accent : c.border,
                                  backgroundColor: on ? c.accent : 'transparent',
                                },
                              ]}
                            >
                              <Text variant="meta" tone={on ? 'onAccent' : undefined}>
                                {s ?? 'Popular here'}
                              </Text>
                            </Pressable>
                          );
                        })}
                    </ScrollView>
                  ) : null}
                  {tab === 'recent' && !term && prefs.recents.length > 2 ? (
                    <View style={{ paddingHorizontal: space.md }}>
                      <Text variant="overline" tone="muted">
                        Frequently used
                      </Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        {visibleOnly(frequentGifs(prefs, 8)).map((g) => (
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
                {onUpload && config?.allowUploads && config.enabled ? (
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

let categoryCache: { at: number; items: Map<string, GifItem | null> } | null = null;

/** Category tiles, each with its top GIF playing behind the name (like WhatsApp). */
function Categories({ onPick, hidden }: { onPick: (c: GifCategory) => void; hidden: Set<string> }) {
  const { engine } = useWorkspace();
  const abs = useMediaUrl();
  const [tiles, setTiles] = useState(categoryCache?.items ?? new Map<string, GifItem | null>());
  useEffect(() => {
    if (categoryCache && Date.now() - categoryCache.at < 30 * 60_000) return;
    let live = true;
    engine
      .gifs<{ items: { id: string; preview: GifItem | null }[] }>('GET', '/v1/gifs/categories')
      .then((r) => {
        categoryCache = { at: Date.now(), items: new Map(r.items.map((x) => [x.id, x.preview])) };
        if (live) setTiles(categoryCache.items);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);
  return (
    <ScrollView contentContainerStyle={styles.cats} testID="gif-categories">
      {GIF_PICKER_CATEGORIES.map((cat) => {
        const pic = tiles.get(cat.id);
        const src =
          pic && !hidden.has(pic.id) && pic.format !== 'mp4' ? abs(pic.preview || pic.url) : null;
        return (
          <Pressable
            key={cat.id}
            onPress={() => onPick(cat)}
            accessibilityRole="button"
            accessibilityLabel={cat.label}
            style={[styles.cat, { backgroundColor: cat.colors[0] }]}
          >
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: cat.colors[1], opacity: 0.55, left: '45%' },
              ]}
            />
            {src ? (
              <>
                <Image
                  source={{ uri: src }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                  accessibilityIgnoresInvertColors
                />
                <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]} />
              </>
            ) : (
              <Text variant="title">{cat.emoji}</Text>
            )}
            <Text variant="bodyStrong" style={{ color: '#ffffff' }} numberOfLines={2}>
              {cat.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** No GIF library connected: what to do, in plain words (admins get the steps). */
function SetupCard({ config }: { config: GifConfig }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <ScrollView contentContainerStyle={[styles.empty, { gap: space.sm }]} testID="gif-setup">
      <View style={[styles.setupIcon, { backgroundColor: alpha(c.accent, 0.12) }]}>
        <Ionicons name="images-outline" size={28} color={c.accent} />
      </View>
      <Text variant="heading" style={{ textAlign: 'center' }}>
        Connect a GIF library
      </Text>
      {config.canManage ? (
        <>
          <Text variant="body" tone="muted" style={{ textAlign: 'center' }}>
            Real reaction GIFs (people, pets, films, memes) come from GIPHY or KLIPY. Both give a
            free key in about two minutes.
          </Text>
          <View style={[styles.steps, { backgroundColor: alpha(c.text, 0.05) }]}>
            <Text variant="meta">
              1. Get a free key at developers.giphy.com or partner.klipy.com.
            </Text>
            <Text variant="meta">2. Paste it in Settings → Integrations → GIFs & media.</Text>
            <Text variant="meta">3. Press Test connection. GIFs show here for everyone.</Text>
          </View>
        </>
      ) : (
        <Text variant="body" tone="muted" style={{ textAlign: 'center' }}>
          Your workspace hasn’t connected a GIF library yet. Ask a workspace admin to add a free
          GIPHY or KLIPY key in Settings → Integrations.
          {config.allowUploads ? ' You can still send a GIF from your phone below.' : ''}
        </Text>
      )}
    </ScrollView>
  );
}

/** Report reasons (picker preview and full-screen viewer). */
function ReportPanel({
  onReport,
  onDone,
  dark,
}: {
  onReport: (reason: GifReportReason) => Promise<unknown>;
  onDone: (sent: boolean) => void;
  dark?: boolean;
}) {
  const { theme } = useTheme();
  const [busy, setBusy] = useState(false);
  const color = dark ? '#ffffff' : theme.colors.text;
  return (
    <View style={{ gap: space.xs, alignItems: 'center' }} testID="gif-report">
      <Text variant="label" style={{ color }}>
        Why are you reporting this GIF?
      </Text>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, justifyContent: 'center' }}
      >
        {GIF_REPORT_REASONS.map((r) => (
          <Pressable
            key={r}
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              try {
                await onReport(r);
                onDone(true);
              } catch {
                onDone(false);
              } finally {
                setBusy(false);
              }
            }}
            style={[
              styles.chip,
              { borderColor: dark ? alpha('#ffffff', 0.4) : theme.colors.border },
            ]}
          >
            <Text variant="meta" style={{ color }}>
              {GIF_REPORT_REASON_LABEL[r]}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** A muted looping MP4 "GIF" (uploads and library clips). */
function LoopVideo({ uri, paused, style }: { uri: string; paused?: boolean; style: object }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = true;
    p.muted = true;
    if (!paused) p.play();
  });
  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);
  return (
    <VideoView
      player={player}
      style={style}
      contentFit="cover"
      nativeControls={false}
      allowsPictureInPicture={false}
    />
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
      {src && !broken && item.format === 'mp4' ? (
        <LoopVideo uri={src} style={StyleSheet.absoluteFill} />
      ) : src && !broken ? (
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
  onReport,
}: {
  item: GifItem;
  onReport: (reason: GifReportReason) => Promise<unknown>;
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
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState<string | null>(null);
  const pw = Math.round((h * item.width) / Math.max(1, item.height));
  return (
    <View style={{ flex: 1, padding: space.md, gap: space.md }} testID="gif-preview">
      <Text variant="heading">Send this GIF?</Text>
      <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
        {item.format === 'mp4' && abs(item.url) ? (
          <LoopVideo
            uri={abs(item.url)!}
            style={{ width: pw, height: h, borderRadius: radius.md }}
          />
        ) : (
          <Image
            source={{ uri: abs(item.url || item.preview) ?? undefined }}
            style={{ width: pw, height: h, borderRadius: radius.md }}
            resizeMode="contain"
            accessibilityLabel={item.title || 'GIF'}
          />
        )}
        <View
          style={{ flexDirection: 'row', alignItems: 'center', marginTop: space.xs, gap: space.sm }}
        >
          {item.title ? (
            <Text variant="meta" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {item.title}
            </Text>
          ) : null}
          <Pressable
            onPress={() => setReporting((r) => !r)}
            accessibilityRole="button"
            hitSlop={6}
            testID="gif-preview-report"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <Ionicons name="flag-outline" size={13} color={c.textSubtle} />
            <Text variant="meta" tone="subtle">
              Report
            </Text>
          </Pressable>
        </View>
        {reporting ? (
          <View style={{ marginTop: space.sm }}>
            <ReportPanel
              onReport={onReport}
              onDone={(ok) => {
                setReporting(false);
                setReported(
                  ok ? 'Thanks, your admins will review it.' : 'Couldn’t report. Try again.',
                );
              }}
            />
          </View>
        ) : reported ? (
          <Text variant="meta" tone="muted" style={{ marginTop: space.xs }}>
            {reported}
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
  messageId,
}: {
  gif: GifMessage;
  file?: LocalAttachment;
  onLongPress?: () => void;
  /** The sent message (lets people report the GIF). */
  messageId?: string | null;
}) {
  const { theme, reducedMotion } = useTheme();
  const config = useGifConfig();
  const { width } = useWindowDimensions();
  const [paused, setPaused] = useState(reducedMotion);
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const src = useGifSource(gif, file);
  const w = Math.min(240, width * 0.62);
  const h = Math.min(300, Math.round((w * gif.height) / Math.max(1, gif.width)));
  const shown = paused && src.still ? src.still : src.uri;
  const id =
    gif.source === 'upload'
      ? file?.attachmentId
        ? `upload:${file.attachmentId}`
        : null
      : `${gif.source}:${gif.providerId}`;
  if (id && config?.blocked?.includes(id))
    return (
      <View
        testID="gif-message-blocked"
        style={[styles.blocked, { borderColor: theme.colors.border }]}
      >
        <Ionicons name="eye-off-outline" size={16} color={theme.colors.textMuted} />
        <Text variant="meta" tone="muted">
          GIF hidden by your workspace
        </Text>
      </View>
    );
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
        {gif.format === 'mp4' && src.uri && !broken ? (
          <LoopVideo uri={src.uri} paused={paused} style={StyleSheet.absoluteFill} />
        ) : shown && !broken && !(paused && !src.still) ? (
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
        <GifViewer
          gif={gif}
          file={file}
          uri={src.uri}
          messageId={messageId ?? null}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </View>
  );
}

function GifViewer({
  gif,
  file,
  uri,
  messageId,
  onClose,
}: {
  gif: GifMessage;
  file?: LocalAttachment;
  uri: string | null;
  messageId: string | null;
  onClose: () => void;
}) {
  const [reporting, setReporting] = useState(false);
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
        {uri && gif.format === 'mp4' ? (
          <LoopVideo uri={uri} style={{ width: w, height: h }} />
        ) : uri ? (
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
          {item && messageId
            ? action('flag-outline', 'Report', () => setReporting((r) => !r), 'gif-report-open')
            : null}
          {action('close', 'Close', onClose)}
        </View>
        {reporting && item ? (
          <ReportPanel
            dark
            onReport={(reason) =>
              engine.gifs('POST', '/v1/gifs/reports', {
                item: file ? { ...item, preview: '', url: '' } : item,
                reason,
                note: '',
                messageId,
              })
            }
            onDone={(ok) => {
              setReporting(false);
              setNote(ok ? 'Reported. Your admins will review it.' : 'Couldn’t report. Try again.');
            }}
          />
        ) : null}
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
  blocked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    paddingHorizontal: space.sm,
    paddingVertical: space.sm,
  },
  setupIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  steps: { gap: 4, padding: space.sm, borderRadius: radius.md, alignSelf: 'stretch' },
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
