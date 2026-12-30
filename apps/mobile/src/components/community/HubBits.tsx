import { Ionicons } from '@expo/vector-icons';
import {
  HUB_CHANNEL_TYPE_INFO,
  HUB_LEVELS,
  HUB_LEVEL_INFO,
  compactCount,
  hubCover,
  hubMentionQuery,
  hubTextParts,
  type HubChannel,
  type HubChannelBrief,
  type HubChannelType,
  type HubPerson,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useConversation, useDirectory, type DirectoryEntry } from '../../state/hooks';
import { useHubActions } from '../../state/useCommunityHub';
import { alpha, weights, radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { OptionsSheet } from '../ChatSpaces';
import { GroupIconView, type GroupIconDraft } from '../GroupIcon';
import { useOpenProfile } from '../PersonLink';
import { Text } from '../Text';
import { openAddress } from '../../lib/openAddress';

export type IconName = keyof typeof Ionicons.glyphMap;
const HAIR = StyleSheet.hairlineWidth;

export const TYPE_ICON: Record<HubChannelType, IconName> = {
  company: 'business',
  department: 'people',
  project: 'folder-open',
  community: 'globe',
  private: 'lock-closed',
};

export const openChannel = (id: string) =>
  router.push({ pathname: '/channels/[id]', params: { id } });
export const openPost = (id: string, comment?: string) =>
  router.push({ pathname: '/channels/post/[id]', params: { id, ...(comment ? { comment } : {}) } });
export const openCampaign = (id: string) =>
  router.push({ pathname: '/channels/campaign/[id]', params: { id } } as Href);
export const openTag = (tag: string) =>
  router.push({ pathname: '/channels/tag', params: { tag } } as Href);

/** Hiding or removing with a reason, and limiting a person, each on a page of its own. */
export const takeAway = (how: 'hide' | 'remove', postId: string, commentId: string | null) =>
  router.push({
    pathname: '/channels/moderate',
    params: { how, post: postId, ...(commentId ? { comment: commentId } : {}) },
  } as Href);
export const limitPerson = (person: HubPerson, channel: Pick<HubChannel, 'channelId' | 'name'>) =>
  router.push({
    pathname: '/channels/moderate',
    params: {
      how: 'limit',
      person: person.userId,
      name: person.name,
      channel: channel.channelId,
      where: channel.name,
    },
  } as Href);

export const count = (n: number, one: string, many = `${one}s`) =>
  `${compactCount(n)} ${n === 1 ? one : many}`;

/** Runs something and says so when it is refused. Answers whether it worked. */
export async function tryTo(work: Promise<unknown>, fail: string): Promise<boolean> {
  try {
    await work;
    return true;
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (Platform.OS === 'web') console.warn(`${fail}: ${why}`);
    Alert.alert(fail, why);
    return false;
  }
}

export function ChannelIcon({
  channel,
  size = 40,
  ring,
}: {
  channel: Pick<HubChannelBrief, 'name' | 'cover'> & {
    icon: HubChannelBrief['icon'] | GroupIconDraft;
  };
  size?: number;
  ring?: string;
}) {
  const border = ring ? { borderWidth: 3, borderColor: ring } : null;
  if (channel.icon)
    return (
      <View style={[{ borderRadius: size }, border]}>
        <GroupIconView icon={channel.icon} name={channel.name} size={size} />
      </View>
    );
  const c = hubCover(channel.cover);
  const words = channel.name
    .trim()
    .split(/[\s_.-]+/)
    .filter(Boolean);
  const letters = words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2);
  return (
    <View style={[{ borderRadius: size * 0.3 + (ring ? 3 : 0), alignSelf: 'flex-start' }, border]}>
      <LinearGradient
        colors={[c.from, c.via]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.center, { width: size, height: size, borderRadius: size * 0.28 }]}
      >
        <Text
          style={{
            color: '#fff',
            fontWeight: weights.bold,
            fontSize: size * 0.36,
            lineHeight: size * 0.5,
          }}
        >
          {letters.toUpperCase()}
        </Text>
      </LinearGradient>
    </View>
  );
}

export function Cover({
  channel,
  height,
  children,
}: {
  channel: Pick<HubChannel, 'cover' | 'coverUrl'>;
  height: number;
  children?: ReactNode;
}) {
  const c = hubCover(channel.cover);
  return (
    <LinearGradient
      colors={[c.from, c.via, c.to]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ height, overflow: 'hidden' }}
    >
      {channel.coverUrl ? (
        <Image
          source={{ uri: channel.coverUrl }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={styles.glow} pointerEvents="none" />
      )}
      {children}
    </LinearGradient>
  );
}

export function HubCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>
      {children}
    </View>
  );
}

export function TypeBadge({ type }: { type: HubChannelType }) {
  const c = useTheme().theme.colors;
  return (
    <View style={[styles.badge, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}>
      <Ionicons name={TYPE_ICON[type]} size={11} color={c.textMuted} />
      <Text variant="meta" tone="muted">
        {HUB_CHANNEL_TYPE_INFO[type].label}
      </Text>
    </View>
  );
}

export function PersonFace({ person, size = 40 }: { person: HubPerson; size?: number }) {
  const open = useOpenProfile();
  return (
    <Pressable
      disabled={!open || !person.userId}
      onPress={() => open?.(person.userId)}
      accessibilityRole="button"
      accessibilityLabel={`Open ${person.name}'s profile`}
    >
      <Avatar name={person.name} uri={person.avatarUrl} size={size} />
    </Pressable>
  );
}

/** A small button for cards. */
export function PillButton({
  icon,
  title,
  onPress,
  solid,
  disabled,
  label,
}: {
  icon?: IconName;
  title: string;
  onPress: () => void;
  solid?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  const c = useTheme().theme.colors;
  const fg = solid ? c.onAccent : c.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: solid ? c.accent : 'transparent',
          borderColor: solid ? c.accent : c.border,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {icon ? <Ionicons name={icon} size={15} color={fg} /> : null}
      <Text variant="label" style={{ color: fg }}>
        {title}
      </Text>
    </Pressable>
  );
}

/** Follow, and once following, how loud the channel is. */
export function FollowButton({ channel }: { channel: HubChannel }) {
  const act = useHubActions();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<HubChannel['me'] | null>(null);
  useEffect(() => setDraft(null), [channel.me]);
  const me = draft ?? channel.me;
  const change = async (b: { follow?: boolean; level?: HubChannel['me']['level'] }) => {
    setDraft({ ...me, following: b.follow ?? me.following, level: b.level ?? me.level });
    if (!(await tryTo(act.follow(channel.channelId, b), 'Couldn’t change that'))) setDraft(null);
  };
  if (!me.following)
    return (
      <PillButton
        icon="add"
        title="Follow"
        label={`Follow ${channel.name}`}
        disabled={channel.archived}
        onPress={() => void change({ follow: true })}
      />
    );
  return (
    <>
      <PillButton
        icon={me.level === 'muted' ? 'notifications-off-outline' : 'notifications-outline'}
        title="Following"
        label={`Following ${channel.name}, ${HUB_LEVEL_INFO[me.level].label}`}
        onPress={() => setOpen(true)}
      />
      <OptionsSheet
        visible={open}
        title={channel.name}
        options={[
          ...HUB_LEVELS.map((l) => ({
            key: l as string,
            label: HUB_LEVEL_INFO[l].label,
            icon: (me.level === l ? 'checkmark-circle' : 'ellipse-outline') as IconName,
          })),
          { key: 'stop', label: 'Stop following', icon: 'close' as IconName },
        ]}
        onPick={(k) =>
          void change(k === 'stop' ? { follow: false } : { level: k as HubChannel['me']['level'] })
        }
        onClose={() => setOpen(false)}
      />
    </>
  );
}

/** Words with people, channels, hashtags and links you can open; long ones fold. */
export function HubText({
  text,
  mentions,
  channels,
  fold = 8,
}: {
  text: string;
  mentions: HubPerson[];
  channels?: Pick<HubChannel, 'channelId' | 'name'>[];
  fold?: number;
}) {
  const c = useTheme().theme.colors;
  const openPerson = useOpenProfile();
  const [open, setOpen] = useState(false);
  const parts = useMemo(() => hubTextParts(text, mentions, channels), [text, mentions, channels]);
  const long = text.length > fold * 55 || text.split('\n').length > fold;
  const link = { color: c.accent, fontWeight: weights.medium };
  return (
    <View>
      <Text numberOfLines={long && !open ? fold : undefined}>
        {parts.map((p, i) =>
          p.t === 'text' ? (
            p.text
          ) : (
            <Text
              key={i}
              style={link}
              accessibilityRole="link"
              onPress={() =>
                p.t === 'person'
                  ? openPerson?.(p.userId)
                  : p.t === 'channel'
                    ? openChannel(p.channelId)
                    : p.t === 'tag'
                      ? openTag(p.text.slice(1).toLowerCase())
                      : void openAddress(p.text)
              }
            >
              {p.text}
            </Text>
          ),
        )}
      </Text>
      {long ? (
        <Pressable onPress={() => setOpen(!open)} hitSlop={8} accessibilityRole="button">
          <Text variant="label" tone="muted">
            {open ? 'Show less' : 'Show more'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** People who can be named in a channel: everyone at work, or just the members of a private one. */
export function useNameable(channelId: string, open: boolean): DirectoryEntry[] {
  const all = useDirectory();
  const members = useConversation(channelId)?.memberIds;
  return useMemo(
    () => (open ? all : all.filter((p) => members?.includes(p.userId))),
    [all, members, open],
  );
}
export const namedIn = (text: string, people: DirectoryEntry[]) => {
  const all = people.map((p) => ({ userId: p.userId, name: p.displayName }));
  return [...new Set(hubTextParts(text, all).flatMap((p) => (p.t === 'person' ? [p.userId] : [])))];
};

/** The channels really named in a text. */
export const channelsIn = (text: string, channels: HubChannel[]) => [
  ...new Set(
    hubTextParts(text, [], channels).flatMap((p) => (p.t === 'channel' ? [p.channelId] : [])),
  ),
];

/** A text box that offers people, and channels where they can be named, after `@`. */
export function MentionInput({
  value,
  onChange,
  people,
  channels = [],
  label,
  style,
  above,
  ...rest
}: {
  value: string;
  onChange: (v: string) => void;
  people: DirectoryEntry[];
  channels?: HubChannel[];
  label: string;
  /** The names open above the box (it sits at the bottom of the screen). */
  above?: boolean;
} & Omit<TextInputProps, 'value' | 'onChange' | 'onChangeText'>) {
  const c = useTheme().theme.colors;
  const [caret, setCaret] = useState(0);
  const q = hubMentionQuery(value, caret);
  const fits = (name: string) => name.toLowerCase().includes(q!.query.toLowerCase());
  const found = q
    ? [
        ...people
          .filter((p) => fits(p.displayName))
          .slice(0, 5)
          .map((p) => ({
            id: p.userId,
            name: p.displayName,
            face: <Avatar name={p.displayName} uri={p.avatarUrl} size={26} />,
          })),
        ...channels
          .filter((ch) => fits(ch.name))
          .slice(0, 3)
          .map((ch) => ({
            id: ch.channelId,
            name: ch.name,
            face: <ChannelIcon channel={ch} size={26} />,
          })),
      ]
    : [];
  const list = found.length ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={[styles.people, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
    >
      {found.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          accessibilityLabel={p.name}
          style={styles.person}
          onPress={() => {
            const end = q!.start + 1 + q!.query.length;
            onChange(`${value.slice(0, q!.start)}@${p.name} ${value.slice(end)}`);
            setCaret(q!.start + p.name.length + 2);
          }}
        >
          {p.face}
          <Text variant="label">{p.name}</Text>
        </Pressable>
      ))}
    </ScrollView>
  ) : null;
  return (
    <View style={{ flex: 1, gap: 4 }}>
      {above ? list : null}
      <TextInput
        {...rest}
        value={value}
        onChangeText={(v) => {
          // The caret event comes later on some phones: typing moves it by what was added.
          setCaret((n) => Math.max(0, n + v.length - value.length));
          onChange(v);
        }}
        onSelectionChange={(e) => setCaret(e.nativeEvent.selection.end)}
        multiline
        accessibilityLabel={label}
        placeholderTextColor={c.textSubtle}
        style={[
          typeScale.body,
          styles.input,
          { color: c.text, borderColor: c.border, backgroundColor: c.surfaceSunken },
          style,
        ]}
      />
      {above ? null : list}
    </View>
  );
}

/** Pills in one row that scrolls sideways. */
export function PillTabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { key: K; label: string; icon?: IconName; count?: number }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  const c = useTheme().theme.colors;
  const scroll = useRef<ScrollViewInstance>(null);
  const places = useRef(new Map<K, number>());
  const show = useCallback(
    (k: K) => scroll.current?.scrollTo({ x: Math.max(0, (places.current.get(k) ?? 0) - 60) }),
    [],
  );
  // The chosen pill stays in sight, also when a link opened the screen on it.
  useEffect(() => show(value), [show, value]);
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={styles.tabs}
      accessibilityLabel={label}
    >
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <Pressable
            key={t.key}
            onPress={() => onChange(t.key)}
            onLayout={(e) => {
              places.current.set(t.key, e.nativeEvent.layout.x);
              if (on) show(t.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            aria-selected={on}
            style={[
              styles.tab,
              { backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.border },
            ]}
          >
            {t.icon ? (
              <Ionicons name={t.icon} size={15} color={on ? c.onAccent : c.textMuted} />
            ) : null}
            <Text variant="label" tone={on ? 'onAccent' : 'muted'}>
              {t.label}
            </Text>
            {t.count ? (
              <View style={[styles.count, { backgroundColor: on ? c.onAccent : c.danger }]}>
                <Text
                  variant="meta"
                  style={{ color: on ? c.accent : '#fff', fontWeight: weights.bold }}
                >
                  {t.count > 99 ? '99+' : t.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Opens a sheet of choices; render `sheet` once in the screen. */
export function useSheet() {
  const [items, setItems] = useState<{
    title: string;
    options: { key: string; label: string; icon: IconName; run: () => void }[];
  } | null>(null);
  // The words stay while the sheet slides away.
  const last = useRef(items);
  if (items) last.current = items;
  const show = useCallback(
    (title: string, options: ({ label: string; icon: IconName; run: () => void } | false)[]) =>
      setItems({
        title,
        options: options.flatMap((o) => (o ? [{ ...o, key: o.label }] : [])),
      }),
    [],
  );
  const sheet = (
    <OptionsSheet
      visible={!!items}
      title={last.current?.title ?? ''}
      options={last.current?.options ?? []}
      onPick={(k) => last.current?.options.find((o) => o.key === k)?.run()}
      onClose={() => setItems(null)}
    />
  );
  return { show, sheet };
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  glow: {
    position: 'absolute',
    right: -40,
    top: -60,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  card: { borderWidth: HAIR, borderRadius: radius.lg, padding: space.md },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderWidth: HAIR,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
  },
  people: { maxHeight: 200, borderWidth: HAIR, borderRadius: radius.md },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 42,
    paddingHorizontal: space.md,
  },
  input: {
    borderWidth: HAIR,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    maxHeight: 260,
    textAlignVertical: 'top',
  },
  tabs: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    borderWidth: HAIR,
    borderRadius: radius.pill,
    paddingHorizontal: 13,
  },
  count: { minWidth: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center' },
});
