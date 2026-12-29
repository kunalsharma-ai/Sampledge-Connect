import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_KINDS,
  HIGHLIGHT_KIND_INFO,
  SOCIAL_ACTIVITY_INFO,
  SOCIAL_ACTIVITY_KINDS,
  SOCIAL_AUDIENCES,
  SOCIAL_AUDIENCE_LABELS,
  SOCIAL_SECTIONS,
  SOCIAL_SECTION_INFO,
  modeColors,
  type Highlight,
  type HighlightKind,
  type ModeLook,
  type PublicStreaks,
  type RichProfile,
  type SocialActivityItem,
  type SocialActivityKind,
  type SocialAudience,
  type SocialPerson,
  type SocialSection,
  type SocialSphere,
} from '@sampledge/contracts';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Text } from '../Text';

type Tab = 'overview' | 'career' | 'highlights' | 'activity' | 'friends' | 'streaks';
const TABS: [Tab, string][] = [
  ['overview', 'About'],
  ['career', 'Career'],
  ['highlights', 'Highlights'],
  ['activity', 'My activity'],
  ['friends', 'Friends'],
  ['streaks', 'Streaks & badges'],
];

/** Highlights, friends, streaks and more for a profile (the header uses it too). */
export function useSocialSphere(userId: string, self: boolean, preview: boolean, on: boolean) {
  const { engine } = useWorkspace();
  const [data, setData] = useState<SocialSphere | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!on) return;
    try {
      setData(await engine.socialSphere(self ? 'me' : userId, preview));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load');
    }
  }, [engine, userId, self, preview, on]);
  useEffect(() => {
    void load();
    return engine.events.on('profile', () => void load());
  }, [engine, load]);
  return { data, error, reload: load, setData };
}

/**
 * The profile's pages on the phone, one plain list of tabs (docs/identity.md): about, career,
 * highlights, activity, friends, streaks and badges. Empty pages have no tab for visitors.
 */
export function SocialSphereView({
  p,
  look,
  sphere,
  preview,
  career,
}: {
  p: RichProfile;
  look: ModeLook;
  sphere: ReturnType<typeof useSocialSphere>;
  preview: boolean;
  /** The career page, when there is something to show on it. */
  career?: ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [tab, setTab] = useState<Tab>('overview');
  useEffect(() => {
    if (!career) setTab((t) => (t === 'career' ? 'overview' : t));
  }, [career]);
  const { data, error, reload, setData } = sphere;
  const first = p.displayName.split(' ')[0] ?? p.displayName;
  const accent = modeColors(look).colors[1];
  const linked = !!data?.linked;
  const tabs = TABS.filter(([id]) =>
    id === 'overview' ? true : id === 'career' ? !!career : linked,
  );
  const bar = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6 }}
    >
      {tabs.map(([id, label]) => (
        <Pressable
          key={id}
          onPress={() => setTab(id)}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === id }}
          testID={`social-tab-${id}`}
          style={[
            styles.pill,
            {
              backgroundColor: tab === id ? accent : c.surfaceRaised,
              borderColor: tab === id ? accent : c.border,
            },
          ]}
        >
          <Text variant="label" style={{ color: tab === id ? '#fff' : c.text }}>
            {label}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
  if (tab === 'career' && career)
    return (
      <View style={{ gap: space.md }} testID="social-career">
        {bar}
        {career}
      </View>
    );
  if (!data)
    return (
      <View style={{ gap: space.md }}>
        {bar}
        <Text tone="subtle" style={{ padding: space.md }}>
          {error ?? 'Loading…'}
        </Text>
      </View>
    );
  if (!linked)
    return (
      <View style={{ gap: space.md }}>
        {tabs.length > 1 ? bar : null}
        <Card emoji="🌈" title="About">
          <Text tone="subtle">
            {data.isSelf
              ? 'Set up your Network profile to share highlights, friends and activity here.'
              : `${first} hasn’t added anything here yet.`}
          </Text>
        </Card>
      </View>
    );
  const own = data.isSelf;
  const aud = (s: SocialSection) => (own ? (data.privacy?.[s] ?? null) : null);
  return (
    <View style={{ gap: space.md }} testID={`social-${tab}`}>
      {bar}
      {tab === 'overview' ? (
        <>
          <Highlights
            s={data}
            first={first}
            own={own}
            audience={aud('highlights')}
            onChanged={reload}
            strip
          />
          <Friends s={data} first={first} audience={aud('connections')} />
          <Interests s={data} first={first} own={own} onSaved={setData} accent={accent} />
          <Communities s={data} first={first} audience={aud('communities')} />
          <StreakCard userId={p.userId} own={own} />
          <Achievements s={data} />
          {own ? <Insights s={data} /> : null}
          {own ? <Privacy s={data} onSaved={setData} /> : null}
        </>
      ) : tab === 'highlights' ? (
        <Highlights
          s={data}
          first={first}
          own={own}
          audience={aud('highlights')}
          onChanged={reload}
        />
      ) : tab === 'activity' ? (
        <Activity
          userId={p.isSelf ? 'me' : p.userId}
          first={first}
          own={own}
          preview={preview}
          accent={accent}
        />
      ) : tab === 'friends' ? (
        <Friends s={data} first={first} audience={aud('connections')} all />
      ) : (
        <>
          <StreakCard userId={p.userId} own={own} />
          <Achievements s={data} all />
        </>
      )}
    </View>
  );
}

function Card({
  emoji,
  title,
  children,
  audience,
  action,
  testID,
}: {
  emoji: string;
  title: string;
  children: ReactNode;
  audience?: SocialAudience | null;
  action?: ReactNode;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Animated.View
      entering={FadeInDown.duration(350)}
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}
      testID={testID}
    >
      <View style={styles.cardHead}>
        <Text style={{ fontSize: 20 }}>{emoji}</Text>
        <Text variant="heading" style={{ flexShrink: 1 }}>
          {title}
        </Text>
        {audience && audience !== 'everyone' ? (
          <View style={[styles.lock, { backgroundColor: c.surfaceRaised }]}>
            <Ionicons name="lock-closed" size={10} color={c.textMuted} />
            <Text variant="meta" tone="muted" style={{ fontSize: 10 }}>
              {SOCIAL_AUDIENCE_LABELS[audience]}
            </Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        {action}
      </View>
      {children}
    </Animated.View>
  );
}

const hidden = (first: string, what: string) => (
  <Text tone="subtle">
    🔒 {first} keeps {what} private.
  </Text>
);

// ─── Highlights ──────────────────────────────────────────────────────────────

function Ring({ h, onPress, size = 68 }: { h: Highlight; onPress: () => void; size?: number }) {
  const { theme } = useTheme();
  const cover = h.items[h.coverIndex] ?? h.items[0];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open highlight ${h.title}`}
      style={{ width: size + 14, alignItems: 'center', gap: 4 }}
      testID="highlight-ring"
    >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 3,
          borderColor: h.color,
          padding: 2,
        }}
      >
        <View
          style={{
            flex: 1,
            borderRadius: size,
            overflow: 'hidden',
            backgroundColor: theme.colors.surfaceRaised,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {cover?.url && cover.kind === 'image' ? (
            <Image source={{ uri: cover.url }} style={StyleSheet.absoluteFill} />
          ) : (
            <Text style={{ fontSize: 24 }}>{h.emoji}</Text>
          )}
        </View>
      </View>
      <Text variant="meta" numberOfLines={1}>
        {h.emoji} {h.title}
      </Text>
    </Pressable>
  );
}

function Highlights({
  s,
  first,
  own,
  audience,
  onChanged,
  strip,
}: {
  s: SocialSphere;
  first: string;
  own: boolean;
  audience: SocialAudience | null;
  onChanged: () => void;
  strip?: boolean;
}) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState<Highlight | null>(null);
  const [editing, setEditing] = useState<Highlight | 'new' | null>(null);
  if (s.hidden.includes('highlights')) return null;
  if (strip && !s.highlights.length && !own) return null;
  const move = async (i: number, by: number) => {
    const ids = s.highlights.map((h) => h.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    await engine.orderHighlights(ids).catch(() => undefined);
    onChanged();
  };
  const remove = (h: Highlight) =>
    Alert.alert('Delete highlight?', `“${h.title}” and its pictures are removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void engine.deleteHighlight(h.id).then(onChanged, () => undefined),
      },
    ]);
  return (
    <Card emoji="✨" title="Highlights" audience={audience} testID="social-highlights">
      {strip ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 4 }}
        >
          {own ? (
            <Pressable
              onPress={() => setEditing('new')}
              style={{ width: 82, alignItems: 'center', gap: 4 }}
              accessibilityLabel="New highlight"
              testID="highlight-new"
            >
              <View style={[styles.newRing, { borderColor: c.border }]}>
                <Ionicons name="add" size={26} color={c.textMuted} />
              </View>
              <Text variant="meta" tone="muted">
                New
              </Text>
            </Pressable>
          ) : null}
          {s.highlights.map((h) => (
            <Ring key={h.id} h={h} onPress={() => setOpen(h)} />
          ))}
        </ScrollView>
      ) : (
        <View style={{ gap: space.sm }}>
          {own ? (
            <Button title="New highlight" icon="add" onPress={() => setEditing('new')} />
          ) : null}
          {s.highlights.length ? null : (
            <Text tone="subtle">
              {own ? 'No highlights yet.' : `${first} has no highlights yet.`}
            </Text>
          )}
          {s.highlights.map((h, i) => (
            <View key={h.id} style={[styles.row, { borderColor: c.border }]}>
              <Ring h={h} onPress={() => setOpen(h)} size={52} />
              <View style={{ flex: 1 }}>
                <Text variant="label">{h.title}</Text>
                <Text variant="meta" tone="muted">
                  {HIGHLIGHT_KIND_INFO[h.kind].label} · {h.items.length} item
                  {h.items.length === 1 ? '' : 's'}
                  {own ? ` · ${SOCIAL_AUDIENCE_LABELS[h.audience]}` : ''}
                </Text>
              </View>
              {own ? (
                <View style={{ flexDirection: 'row' }}>
                  <IconBtn icon="arrow-up" label="Move up" onPress={() => void move(i, -1)} />
                  <IconBtn icon="arrow-down" label="Move down" onPress={() => void move(i, 1)} />
                  <IconBtn icon="pencil" label={`Edit ${h.title}`} onPress={() => setEditing(h)} />
                  <IconBtn
                    icon="trash-outline"
                    label={`Delete ${h.title}`}
                    onPress={() => remove(h)}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      )}
      <HighlightViewer h={open} onClose={() => setOpen(null)} />
      <HighlightEditor
        value={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          onChanged();
        }}
      />
    </Card>
  );
}

function IconBtn({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={6} style={{ padding: 6 }}>
      <Ionicons name={icon} size={17} color={theme.colors.textMuted} />
    </Pressable>
  );
}

function HighlightViewer({ h, onClose }: { h: Highlight | null; onClose: () => void }) {
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [h]);
  const item = h?.items[i];
  return (
    <Modal visible={!!h} animationType="fade" onRequestClose={onClose} transparent>
      <View style={styles.viewer}>
        {h ? (
          <>
            <View style={{ flexDirection: 'row', gap: 4, paddingHorizontal: space.md }}>
              {h.items.map((_, k) => (
                <View
                  key={k}
                  style={{
                    flex: 1,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: k <= i ? h.color : 'rgba(255,255,255,0.3)',
                  }}
                />
              ))}
            </View>
            <View style={styles.viewerHead}>
              <Text variant="bodyStrong" style={{ color: '#fff', flex: 1 }}>
                {h.emoji} {h.title}
              </Text>
              <Pressable onPress={onClose} accessibilityLabel="Close" hitSlop={10}>
                <Ionicons name="close" size={26} color="#fff" />
              </Pressable>
            </View>
            <Pressable
              style={{ flex: 1 }}
              onPress={() => (i < h.items.length - 1 ? setI(i + 1) : onClose())}
              accessibilityLabel="Next"
            >
              {item?.url ? (
                <Image source={{ uri: item.url }} style={{ flex: 1 }} resizeMode="contain" />
              ) : (
                <Text style={{ color: '#fff', textAlign: 'center', marginTop: 80 }}>
                  This picture is no longer available.
                </Text>
              )}
            </Pressable>
            {item?.caption ? (
              <Text style={{ color: '#fff', padding: space.md, textAlign: 'center' }}>
                {item.caption}
              </Text>
            ) : null}
          </>
        ) : null}
      </View>
    </Modal>
  );
}

type DraftItem = {
  attachmentId: string | null;
  kind: 'image' | 'video';
  uri: string | null;
  mime?: string;
  size?: number;
};

function HighlightEditor({
  value,
  onClose,
  onSaved,
}: {
  value: Highlight | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<HighlightKind>('travel');
  const [emoji, setEmoji] = useState('✈️');
  const [color, setColor] = useState<(typeof HIGHLIGHT_COLORS)[number]>(HIGHLIGHT_COLORS[0]);
  const [audience, setAudience] = useState<SocialAudience>('everyone');
  const [items, setItems] = useState<DraftItem[]>([]);
  const [cover, setCover] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!value) return;
    if (value === 'new') {
      setTitle('');
      setKind('travel');
      setEmoji('✈️');
      setColor(HIGHLIGHT_COLORS[0]);
      setAudience('everyone');
      setItems([]);
      setCover(0);
    } else {
      setTitle(value.title);
      setKind(value.kind);
      setEmoji(value.emoji);
      setColor(value.color);
      setAudience(value.audience);
      setItems(
        value.items.map((x) => ({ attachmentId: x.attachmentId, kind: x.kind, uri: x.url })),
      );
      setCover(value.coverIndex);
    }
  }, [value]);
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      selectionLimit: 30 - items.length,
      quality: 0.85,
    });
    if (r.canceled) return;
    setItems((x) => [
      ...x,
      ...r.assets.slice(0, 30 - x.length).map<DraftItem>((a) => ({
        attachmentId: null,
        kind: a.type === 'video' ? 'video' : 'image',
        uri: a.uri,
        mime: a.mimeType ?? (a.type === 'video' ? 'video/mp4' : 'image/jpeg'),
        size: a.fileSize ?? 0,
      })),
    ]);
  };
  const save = async () => {
    if (!title.trim() || !items.length) return;
    setBusy(true);
    try {
      const uploaded = [];
      for (const x of items)
        uploaded.push({
          attachmentId:
            x.attachmentId ??
            (await engine.uploadHighlightFile({
              uri: x.uri!,
              mimeType: x.mime!,
              size: x.size ?? 0,
            })),
          kind: x.kind,
          caption: null,
        });
      await engine.saveHighlight(value === 'new' || !value ? null : value.id, {
        title: title.trim(),
        kind,
        emoji,
        color,
        audience,
        coverIndex: Math.min(cover, uploaded.length - 1),
        items: uploaded,
      });
      onSaved();
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  const input = [
    styles.input,
    { borderColor: c.border, color: c.text, backgroundColor: c.surfaceRaised },
  ];
  return (
    <Modal visible={!!value} animationType="slide" onRequestClose={onClose}>
      <ScrollView
        style={{ backgroundColor: c.background }}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingTop: 48 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="heading" style={{ flex: 1 }}>
            {value === 'new' ? 'New highlight' : 'Edit highlight'}
          </Text>
          <Pressable onPress={onClose} accessibilityLabel="Close" hitSlop={10}>
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={emoji}
            onChangeText={setEmoji}
            maxLength={8}
            style={[input, { width: 56, textAlign: 'center' }]}
            accessibilityLabel="Emoji"
          />
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={40}
            placeholder="Title, e.g. Goa trip"
            placeholderTextColor={c.textSubtle}
            style={[input, { flex: 1 }]}
            accessibilityLabel="Title"
          />
        </View>
        <View style={styles.wrap}>
          {HIGHLIGHT_KINDS.map((k) => (
            <Chip
              key={k}
              on={kind === k}
              label={`${HIGHLIGHT_KIND_INFO[k].emoji} ${HIGHLIGHT_KIND_INFO[k].label}`}
              onPress={() => {
                setKind(k);
                if (value === 'new') setEmoji(HIGHLIGHT_KIND_INFO[k].emoji);
              }}
            />
          ))}
        </View>
        <View style={[styles.wrap, { alignItems: 'center' }]}>
          <Text variant="meta" tone="muted">
            Ring colour
          </Text>
          {HIGHLIGHT_COLORS.map((col) => (
            <Pressable
              key={col}
              onPress={() => setColor(col)}
              accessibilityLabel={`Colour ${col}`}
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: col,
                borderWidth: color === col ? 3 : 0,
                borderColor: c.text,
              }}
            />
          ))}
        </View>
        <Text variant="label">Who sees it</Text>
        <View style={styles.wrap}>
          {SOCIAL_AUDIENCES.map((a) => (
            <Chip
              key={a}
              on={audience === a}
              label={SOCIAL_AUDIENCE_LABELS[a]}
              onPress={() => setAudience(a)}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="label" style={{ flex: 1 }}>
            Photos & videos ({items.length}/30)
          </Text>
          <Button
            title="Add"
            icon="images-outline"
            kind="quiet"
            onPress={() => void pick()}
            disabled={items.length >= 30}
          />
        </View>
        <View style={styles.wrap}>
          {items.map((x, k) => (
            <Pressable
              key={k}
              onPress={() => setCover(k)}
              onLongPress={() => {
                setItems((a) => a.filter((_, n) => n !== k));
                setCover((cv) => (cv >= k && cv > 0 ? cv - 1 : cv));
              }}
              accessibilityLabel={
                cover === k ? 'Cover picture' : 'Make cover (long-press to remove)'
              }
              style={[styles.thumb, { borderColor: cover === k ? c.accent : 'transparent' }]}
            >
              {x.uri && x.kind === 'image' ? (
                <Image source={{ uri: x.uri }} style={StyleSheet.absoluteFill} />
              ) : (
                <Ionicons name="videocam" size={22} color={c.textMuted} />
              )}
              {cover === k ? (
                <View style={styles.coverTag}>
                  <Text style={{ color: '#fff', fontSize: 9 }}>Cover</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
        <Text variant="meta" tone="muted">
          Tap a picture to make it the cover; long-press to remove it.
        </Text>
        <Button
          title={busy ? 'Saving…' : 'Save highlight'}
          busy={busy}
          disabled={busy || !title.trim() || !items.length}
          onPress={() => void save()}
        />
      </ScrollView>
    </Modal>
  );
}

function Chip({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityState={{ selected: on }}
      style={[
        styles.chip,
        {
          borderColor: on ? c.accent : c.border,
          backgroundColor: on ? alpha(c.accent, 0.14) : 'transparent',
        },
      ]}
    >
      <Text variant="meta" style={{ fontWeight: on ? '700' : '400' }}>
        {label}
      </Text>
    </Pressable>
  );
}

// ─── Friends, interests, communities ────────────────────────────────────────

function People({ people }: { people: SocialPerson[] }) {
  return (
    <View style={styles.wrap}>
      {people.map((f) => (
        <Pressable
          key={f.userId}
          disabled={!f.openId}
          onPress={() => f.openId && router.push(`/person/${f.openId}` as Href)}
          style={{ width: 64, alignItems: 'center', gap: 4 }}
          accessibilityLabel={f.displayName}
        >
          <Avatar name={f.displayName} uri={f.avatarUrl} size={52} />
          <Text variant="meta" numberOfLines={1}>
            {f.displayName.split(' ')[0]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Friends({
  s,
  first,
  audience,
  all,
}: {
  s: SocialSphere;
  first: string;
  audience: SocialAudience | null;
  all?: boolean;
}) {
  if (s.hidden.includes('connections') || (!s.isSelf && !s.friends.count)) return null;
  return (
    <>
      <Card
        emoji="🫶"
        title={`Friends · ${s.friends.count}`}
        audience={audience}
        testID="social-friends"
      >
        {s.friends.people.length ? (
          <People people={all ? s.friends.people : s.friends.people.slice(0, 8)} />
        ) : (
          <Text tone="subtle">
            {s.isSelf
              ? 'Friends are people you’re connected with or follow each other.'
              : 'No friends to show yet.'}
          </Text>
        )}
      </Card>
      {all && !s.isSelf ? (
        <Card emoji="🤝" title={`Mutual friends · ${s.mutual.count}`}>
          {s.mutual.people.length ? (
            <People people={s.mutual.people} />
          ) : (
            <Text tone="subtle">No friends in common yet.</Text>
          )}
        </Card>
      ) : null}
    </>
  );
}

function Interests({
  s,
  first,
  own,
  onSaved,
  accent,
}: {
  s: SocialSphere;
  first: string;
  own: boolean;
  onSaved: (s: SocialSphere) => void;
  accent: string;
}) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState({ interests: '', hobbies: '', topics: '' });
  if (s.hidden.includes('interests')) return null;
  const empty = !s.interests.length && !s.hobbies.length && !s.topics.length;
  if (empty && !own) return null;
  const groups: [keyof typeof draft, string, string[]][] = [
    ['interests', 'Interests', s.interests],
    ['hobbies', 'Hobbies', s.hobbies],
    ['topics', 'Topics I love', s.topics],
  ];
  const split = (v: string) =>
    v
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 20);
  return (
    <Card
      emoji="🎨"
      title="Interests & hobbies"
      audience={own ? (s.privacy?.interests ?? null) : null}
      testID="social-interests"
      action={
        own && !edit ? (
          <Pressable
            onPress={() => {
              setDraft({
                interests: s.interests.join(', '),
                hobbies: s.hobbies.join(', '),
                topics: s.topics.join(', '),
              });
              setEdit(true);
            }}
            accessibilityLabel="Edit interests"
          >
            <Ionicons name="pencil" size={18} color={c.textMuted} />
          </Pressable>
        ) : null
      }
    >
      {edit ? (
        <View style={{ gap: space.sm }}>
          {groups.map(([k, label]) => (
            <View key={k} style={{ gap: 4 }}>
              <Text variant="meta" tone="muted">
                {label} (comma separated)
              </Text>
              <TextInput
                value={draft[k]}
                onChangeText={(v) => setDraft((d) => ({ ...d, [k]: v }))}
                style={[
                  styles.input,
                  { borderColor: c.border, color: c.text, backgroundColor: c.surfaceRaised },
                ]}
                accessibilityLabel={label}
              />
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              title="Cancel"
              kind="quiet"
              onPress={() => setEdit(false)}
              style={{ flex: 1 }}
            />
            <Button
              title="Save"
              style={{ flex: 1 }}
              onPress={async () => {
                try {
                  onSaved(
                    await engine.updateSocialSphere({
                      interests: split(draft.interests),
                      hobbies: split(draft.hobbies),
                      topics: split(draft.topics),
                    }),
                  );
                  setEdit(false);
                } catch (e) {
                  Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
                }
              }}
            />
          </View>
        </View>
      ) : empty ? (
        <Text tone="subtle">Add what you love doing so friends find things in common.</Text>
      ) : (
        groups
          .filter(([, , list]) => list.length)
          .map(([k, label, list]) => (
            <View key={k} style={{ gap: 6 }}>
              <Text variant="meta" tone="muted">
                {label}
              </Text>
              <View style={styles.wrap}>
                {list.map((t, i) => (
                  <Animated.View key={t} entering={ZoomIn.delay(i * 30).springify()}>
                    <View style={[styles.tag, { backgroundColor: alpha(accent, 0.18) }]}>
                      <Text variant="meta">{t}</Text>
                    </View>
                  </Animated.View>
                ))}
              </View>
            </View>
          ))
      )}
    </Card>
  );
}

function Communities({
  s,
  first,
  audience,
}: {
  s: SocialSphere;
  first: string;
  audience: SocialAudience | null;
}) {
  if (s.hidden.includes('communities')) return null;
  if (!s.communities.length) return null;
  return (
    <Card emoji="🏘️" title="Communities" audience={audience}>
      {s.communities.map((cm) => (
        <View key={cm.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={[styles.commIcon, { backgroundColor: cm.avatarColor }]}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>
              {cm.name.slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="label">{cm.name}</Text>
            <Text variant="meta" tone="muted">
              {cm.members} member{cm.members === 1 ? '' : 's'}
              {cm.role !== 'member' ? ` · ${cm.role}` : ''}
            </Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

// ─── Streaks, achievements, insights, privacy ───────────────────────────────

function StreakCard({ userId, own }: { userId: string; own: boolean }) {
  const { engine } = useWorkspace();
  const [s, setS] = useState<PublicStreaks | null>(null);
  useEffect(() => {
    let live = true;
    engine
      .streaks<PublicStreaks>('GET', `/v1/streaks/users/${userId}`)
      .then((v) => live && setS(v))
      .catch(() => live && setS(null));
    return () => {
      live = false;
    };
  }, [engine, userId]);
  if (!s || (!s.visible && !s.withYou)) return null;
  if (!own && !s.streaks.length && !s.badges.length && !s.withYou) return null;
  return (
    <Card
      emoji="🔥"
      title="Streaks & badges"
      action={
        own ? (
          <Pressable
            onPress={() => router.push('/streaks' as Href)}
            accessibilityLabel="Open Streak Centre"
          >
            <Text variant="meta" tone="accent">
              Streak Centre
            </Text>
          </Pressable>
        ) : s.tier && s.level ? (
          <Text variant="meta" style={{ color: s.tier.color, fontWeight: '700' }}>
            {s.tier.emoji} Lv {s.level}
          </Text>
        ) : null
      }
    >
      {s.withYou && !own ? (
        <Text variant="label">🔥 {s.withYou}-day friend streak with you</Text>
      ) : null}
      <View style={styles.wrap}>
        {s.streaks.map((x) => (
          <View key={x.kind} style={[styles.tag, { backgroundColor: alpha(x.color, 0.16) }]}>
            <Text variant="meta">
              {x.emoji} {x.title}: {x.current} (best {x.longest})
            </Text>
          </View>
        ))}
      </View>
      {!s.streaks.length && own ? (
        <Text tone="subtle">
          Post, share a story or play a game today to start a streak. No pressure.
        </Text>
      ) : null}
      <Pressable
        onPress={() =>
          router.push({ pathname: '/streaks/person', params: { id: userId } } as unknown as Href)
        }
        accessibilityRole="button"
      >
        <Text variant="meta" tone="accent">
          {own ? 'See my achievement profile' : 'See all achievements, compare or challenge'}
        </Text>
      </Pressable>
    </Card>
  );
}

function Achievements({ s, all }: { s: SocialSphere; all?: boolean }) {
  const list = all ? s.achievements : s.achievements.slice(0, 6);
  if (!list.length && !s.isSelf) return null;
  return (
    <Card emoji="🏆" title="Social achievements" testID="social-achievements">
      {list.length ? (
        <View style={styles.wrap}>
          {list.map((a) => (
            <View key={a.id} style={styles.badge}>
              <Text style={{ fontSize: 22 }}>{a.emoji}</Text>
              <Text variant="label">{a.title}</Text>
              <Text variant="meta" tone="muted" numberOfLines={2}>
                {a.description}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text tone="subtle">
          Post, share stories, join communities and play games to earn social badges.
        </Text>
      )}
    </Card>
  );
}

function Insights({ s }: { s: SocialSphere }) {
  const { theme } = useTheme();
  const st = s.stats;
  if (!st) return null;
  const rows: [string, number][] = [
    ['Posts', st.posts],
    ['Photos', st.photos],
    ['Stories', st.stories],
    ['Comments', st.comments],
    ['Reactions got', st.reactionsReceived],
    ['Games won', st.gamesWon],
  ];
  return (
    <Card
      emoji="📈"
      title="Social insights"
      audience={s.privacy?.stats ?? null}
      testID="social-insights"
    >
      <View style={styles.wrap}>
        {rows.map(([k, v]) => (
          <View key={k} style={[styles.stat, { backgroundColor: theme.colors.surfaceRaised }]}>
            <Text style={{ fontSize: 18, fontWeight: '800' }}>{v}</Text>
            <Text variant="meta" tone="muted" style={{ fontSize: 10 }}>
              {k}
            </Text>
          </View>
        ))}
      </View>
      <Text variant="meta" tone="subtle">
        Counted from what you actually did on SampConnect.
      </Text>
    </Card>
  );
}

function Privacy({ s, onSaved }: { s: SocialSphere; onSaved: (s: SocialSphere) => void }) {
  const { engine } = useWorkspace();
  if (!s.privacy) return null;
  const set = async (k: SocialSection, a: SocialAudience) => {
    try {
      onSaved(await engine.updateSocialSphere({ privacy: { [k]: a } }));
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    }
  };
  return (
    <Card emoji="🔒" title="Who sees what" testID="social-privacy">
      {SOCIAL_SECTIONS.map((k) => (
        <View key={k} style={{ gap: 4 }}>
          <Text variant="label">{SOCIAL_SECTION_INFO[k].label}</Text>
          <View style={styles.wrap}>
            {SOCIAL_AUDIENCES.map((a) => (
              <Chip
                key={a}
                on={s.privacy![k] === a}
                label={SOCIAL_AUDIENCE_LABELS[a]}
                onPress={() => void set(k, a)}
              />
            ))}
          </View>
        </View>
      ))}
    </Card>
  );
}

// ─── Activity ───────────────────────────────────────────────────────────────

function Activity({
  userId,
  first,
  own,
  preview,
  accent,
}: {
  userId: string;
  first: string;
  own: boolean;
  preview: boolean;
  accent: string;
}) {
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const c = theme.colors;
  const [kind, setKind] = useState<SocialActivityKind | null>(null);
  const [items, setItems] = useState<SocialActivityItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'private' | 'error'>('loading');
  useEffect(() => {
    let live = true;
    setState('loading');
    engine
      .socialActivity(userId, { kind, preview })
      .then((p) => {
        if (!live) return;
        setItems(p.items);
        setNext(p.next);
        setState('ready');
      })
      .catch((e: { status?: number; message?: string }) => {
        if (!live) return;
        setState(e?.status === 403 || /private/i.test(e?.message ?? '') ? 'private' : 'error');
      });
    return () => {
      live = false;
    };
  }, [engine, userId, kind, preview]);
  const kinds = SOCIAL_ACTIVITY_KINDS.filter((k) => own || k !== 'story');
  return (
    <View style={{ gap: space.sm }} testID="social-activity">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        <Chip on={!kind} label="All" onPress={() => setKind(null)} />
        {kinds.map((k) => (
          <Chip
            key={k}
            on={kind === k}
            label={`${SOCIAL_ACTIVITY_INFO[k].emoji} ${SOCIAL_ACTIVITY_INFO[k].label}`}
            onPress={() => setKind(k)}
          />
        ))}
      </ScrollView>
      {state === 'loading' ? (
        <Text tone="subtle">Loading…</Text>
      ) : state === 'private' ? (
        hidden(first, 'their activity')
      ) : state === 'error' ? (
        <Text tone="subtle">Couldn’t load activity.</Text>
      ) : items.length ? (
        <>
          {items.map((a) => (
            <View
              key={a.id}
              style={[styles.act, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <View style={[styles.actDot, { backgroundColor: alpha(accent, 0.18) }]}>
                <Text>{SOCIAL_ACTIVITY_INFO[a.kind].emoji}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="label">{a.text}</Text>
                {a.detail ? (
                  <Text variant="meta" tone="muted" numberOfLines={2}>
                    {a.detail}
                  </Text>
                ) : null}
                <Text variant="meta" tone="subtle">
                  {new Date(a.at).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </Text>
              </View>
            </View>
          ))}
          {next ? (
            <Button
              title="Show older"
              kind="quiet"
              onPress={async () => {
                const p = await engine.socialActivity(userId, { kind, before: next, preview });
                setItems((x) => [...x, ...p.items]);
                setNext(p.next);
              }}
            />
          ) : null}
        </>
      ) : (
        <Text tone="subtle">Nothing here yet.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  card: {
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.sm,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  newRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space.sm,
  },
  viewer: { flex: 1, backgroundColor: '#000', paddingTop: 50, paddingBottom: 30 },
  viewerHead: { flexDirection: 'row', alignItems: 'center', padding: space.md },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  thumb: {
    width: 76,
    height: 76,
    borderRadius: 14,
    borderWidth: 3,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverTag: {
    position: 'absolute',
    bottom: 3,
    left: 3,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 6,
    paddingHorizontal: 4,
  },
  tag: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  commIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    width: '48%',
    borderRadius: 18,
    padding: space.sm,
    gap: 2,
    backgroundColor: 'rgba(127,127,127,0.12)',
  },
  stat: { width: '31%', alignItems: 'center', borderRadius: 14, paddingVertical: 8 },
  act: {
    flexDirection: 'row',
    gap: space.sm,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.sm,
  },
  actDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
