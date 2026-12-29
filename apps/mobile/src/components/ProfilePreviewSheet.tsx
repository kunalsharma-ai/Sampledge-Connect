import { chatWith } from '../lib/appChats';
import { Ionicons } from '@expo/vector-icons';
import { useT } from '@sampledge/i18n/react';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import Animated, { FadeInDown, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  presenceLine,
  socialLink,
  type NetworkProfile,
  type NetworkStatus,
  type Relationship,
  type RichProfile,
} from '@sampledge/contracts';
import { ProfileCover } from './profile/ProfileCover';
import { confirmThen } from '../lib/confirm';
import { useApp, useWorkspace } from '../state/AppProvider';
import {
  useCalls,
  useConversations,
  useNow,
  usePresence,
  useRichProfileState,
} from '../state/hooks';
import { useInNetwork, useNet, useStatusFeed } from '../state/useNetwork';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Avatar, PersonAvatar } from './Avatar';
import { AccountStatusCard } from './safety/AccountStatus';
import { SocialGlyph } from './RichProfileView';
import { MainAction } from './network/Connect';
import { StatusRing } from './StatusRing';
import { Text } from './Text';
import { ProfileOpenerContext } from './PersonLink';
import { useCallChoices } from '../lib/features';
import { openAddress } from '../lib/openAddress';
import { LogoLoader } from './AnimatedLogo';

const Ctx = createContext<{ preview: (userId: string) => void }>({ preview: () => undefined });

/** Open someone's first-glance profile card from anywhere (a photo or name in chat). */
export function useProfilePreview() {
  return useContext(Ctx);
}

export function ProfilePreviewProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const value = useMemo(() => ({ preview: (id: string) => setUserId(id) }), []);
  return (
    <Ctx.Provider value={value}>
      <ProfileOpenerContext.Provider value={value.preview}>
        {children}
      </ProfileOpenerContext.Provider>
      <Modal
        visible={!!userId}
        transparent
        animationType="fade"
        onRequestClose={() => setUserId(null)}
        statusBarTranslucent
      >
        {userId ? <Sheet userId={userId} onClose={() => setUserId(null)} /> : null}
      </Modal>
    </Ctx.Provider>
  );
}

/** A person's photo in a chat header, with their status ring in the personal space. */
export function HeaderAvatar({ userId, name }: { userId: string; name: string }) {
  const inNetwork = useInNetwork();
  const avatar = <PersonAvatar userId={userId} name={name} size={30} />;
  return inNetwork ? <RingedAvatar userId={userId}>{avatar}</RingedAvatar> : avatar;
}

function RingedAvatar({ userId, children }: { userId: string; children: ReactNode }) {
  const { feed } = useStatusFeed();
  const statuses = feed?.people.find((x) => x.person.userId === userId)?.statuses ?? [];
  if (!statuses.length) return <>{children}</>;
  return (
    <StatusRing statuses={statuses} size={30} badge={false}>
      {children}
    </StatusRing>
  );
}

/**
 * The card itself (Instagram/WhatsApp/LinkedIn style): cover, photo with status ring (tap to
 * watch), name, Connect ID, headline, last seen, counts, mutuals, bio, social links, and
 * Message / Voice / Video / Share, Connect / Follow, Block / Report and View full profile.
 */
/**
 * This card is a Modal, and a Modal stays above every screen: left open, it covered the
 * incoming call and the call screen (Accept and End out of reach, the card back on top when the
 * call ended). A call that starts ringing, or one you join, closes it. A call already going when
 * the card opened (you came back to the chat mid-call) does not.
 */
function useCloseWhenACallComes(onClose: () => void) {
  const { incoming, current } = useCalls();
  const ring = incoming?.call.callId ?? null;
  const inCall = current?.call.callId ?? null;
  const seen = useRef({ ring, inCall });
  useEffect(() => {
    const was = seen.current;
    seen.current = { ring, inCall };
    if ((ring && ring !== was.ring) || (inCall && inCall !== was.inCall)) onClose();
  }, [ring, inCall, onClose]);
}

function Sheet({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const t = useT();
  const online = useApp().engineState?.networkUp ?? false;
  const { profile: p, missing } = useRichProfileState(userId);
  const inNetwork = useInNetwork();
  useCloseWhenACallComes(onClose);
  return (
    <View style={styles.backdrop}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel="Close profile"
        accessibilityRole="button"
      />
      <Animated.View
        entering={SlideInDown.springify().damping(20)}
        style={[
          styles.sheet,
          { backgroundColor: c.background, paddingBottom: insets.bottom + space.md },
        ]}
        testID="profile-preview"
      >
        {!p && missing ? (
          <View style={{ padding: space.xl }} testID="profile-missing">
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {online
                ? t('This profile isn’t available.')
                : t('You’re offline, and this profile isn’t saved on this phone yet.')}
            </Text>
          </View>
        ) : !p ? (
          <LogoLoader color={c.accent} style={{ margin: space.xl }} />
        ) : inNetwork && p.handle ? (
          <NetworkCard p={p} onClose={onClose} />
        ) : (
          <Card p={p} onClose={onClose} canChat />
        )}
      </Animated.View>
    </View>
  );
}

function NetworkCard({ p, onClose }: { p: RichProfile; onClose: () => void }) {
  const person = useNet<{ profile: NetworkProfile; relationship: Relationship }>(
    p.isSelf ? null : `/v1/network/people/${p.userId}`,
  );
  const { feed } = useStatusFeed();
  const statuses = p.isSelf
    ? (feed?.mine ?? [])
    : (feed?.people.find((x) => x.person.userId === p.userId)?.statuses ?? []);
  const r = person.data?.relationship ?? null;
  return (
    <Card
      p={p}
      onClose={onClose}
      statuses={statuses}
      counts={person.data?.profile.counts}
      publicUrl={person.data?.profile.publicUrl ?? null}
      relationship={r}
      canChat={!p.isSelf && (r ? r.canMessage || r.connection === 'connected' : false)}
    />
  );
}

function Card({
  p,
  onClose,
  statuses = [],
  counts,
  publicUrl,
  relationship: r,
  canChat,
}: {
  p: RichProfile;
  onClose: () => void;
  statuses?: NetworkStatus[];
  counts?: NetworkProfile['counts'];
  publicUrl?: string | null;
  relationship?: Relationship | null;
  canChat: boolean;
}) {
  const { theme, motion } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const { conversations } = useConversations();
  const inNetwork = useInNetwork();
  const view = usePresence(p.isSelf ? null : p.userId);
  const now = useNow();
  const presence = view ? presenceLine(view, new Date(now)) : null;
  const [bioOpen, setBioOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = p.displayName.split(' ')[0] ?? p.displayName;
  const blocked = !!p.blockedByMe;
  const enter = (i: number) =>
    motion.base ? FadeInDown.delay(40 * i + 60).duration(motion.base) : undefined;

  const dmId = useCallback(async () => {
    return (
      chatWith(conversations, p.userId) ??
      (await engine.createConversation({ kind: 'dm', memberIds: [p.userId] }))
    );
  }, [conversations, engine, p.userId]);

  const run = async (what: string, go: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await go();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const message = () =>
    run('message', async () => {
      const id = await dmId();
      onClose();
      router.push({ pathname: '/conversation/[id]', params: { id } });
    });
  const choices = useCallChoices();
  const call = (media: 'audio' | 'video') =>
    run(media === 'audio' ? 'voice' : 'video', async () => {
      const id = await dmId();
      const cur = await engine.calls.start(id, media);
      onClose();
      // The chat goes under the call screen, so ending the call lands in it (like the web).
      router.push({ pathname: '/conversation/[id]', params: { id } });
      if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
    });
  const share = () => {
    const url = publicUrl ?? (p.handle ? `@${p.handle}` : p.displayName);
    void Share.share({
      title: p.displayName,
      message: `${p.displayName}${p.headline ? ` · ${p.headline}` : ''} on SampConnect${publicUrl ? `\n${url}` : p.handle ? ` (${url})` : ''}`,
    }).catch(() => undefined);
  };
  const full = () => {
    onClose();
    router.push({
      pathname: inNetwork ? '/network/person/[id]' : '/person/[id]',
      params: { id: p.userId },
    });
  };
  const watch = () => {
    onClose();
    router.push({ pathname: '/network/status/[userId]', params: { userId: p.userId } });
  };
  const net = (method: 'PUT' | 'DELETE' | 'POST', path: string, label: string, scopes: string[]) =>
    void engine.netAct({ method, path, label, scopes: scopes as never });

  const actions: {
    id: string;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    colors: [string, string];
    onPress: () => void;
  }[] = [
    ...(!p.isSelf && canChat && !blocked
      ? [
          {
            id: 'message',
            label: 'Message',
            icon: 'chatbubble-ellipses' as const,
            colors: ['#22c55e', '#0f766e'] as [string, string],
            onPress: () => void message(),
          },
          ...(choices.voice
            ? [
                {
                  id: 'voice',
                  label: 'Voice',
                  icon: 'call' as const,
                  colors: ['#38bdf8', '#2563eb'] as [string, string],
                  onPress: () => void call('audio'),
                },
              ]
            : []),
          ...(choices.video
            ? [
                {
                  id: 'video',
                  label: 'Video',
                  icon: 'videocam' as const,
                  colors: ['#a855f7', '#6d28d9'] as [string, string],
                  onPress: () => void call('video'),
                },
              ]
            : []),
        ]
      : []),
    {
      id: 'share',
      label: 'Share',
      icon: 'share-social' as const,
      colors: ['#f59e0b', '#ea580c'],
      onPress: share,
    },
    ...(p.isSelf
      ? [
          {
            id: 'edit',
            label: 'Edit',
            icon: 'create' as const,
            colors: ['#64748b', '#334155'] as [string, string],
            onPress: () => {
              onClose();
              router.push('/profile/edit');
            },
          },
        ]
      : []),
  ];

  const stats = counts
    ? [
        { label: 'Connections', value: counts.connections },
        { label: 'Followers', value: counts.followers },
        { label: 'Following', value: counts.following },
      ]
        .filter((x) => x.value)
        .map((x) => ({ ...x, value: String(x.value) }))
    : [
        p.department ? { label: 'Department', value: p.department } : null,
        p.timeZone
          ? {
              label: 'Local time',
              value: new Date(now).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
                timeZone: p.timeZone,
              }),
            }
          : null,
        p.organizationName ? { label: 'Organization', value: p.organizationName } : null,
      ].filter((x): x is { label: string; value: string } => !!x);

  const avatar = <Avatar name={p.displayName} uri={p.avatarUrl} size={92} />;
  return (
    <ScrollView bounces={false} contentContainerStyle={{ paddingBottom: space.sm }}>
      <ProfileCover
        uri={p.bannerUrl ?? null}
        framing={p.bannerFraming}
        seed={p.displayName + p.userId}
        testID="preview-cover"
      >
        <LinearGradient
          colors={['rgba(0,0,0,0.25)', 'transparent', alpha(c.background, 0.75)]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.grabber} />
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={10}
          style={styles.close}
        >
          <Ionicons name="close" size={18} color="#fff" />
        </Pressable>
      </ProfileCover>

      <View style={{ paddingHorizontal: space.lg }}>
        <View style={styles.photoRow}>
          <Pressable
            onPress={statuses.length ? watch : undefined}
            accessibilityRole={statuses.length ? 'button' : undefined}
            accessibilityLabel={statuses.length ? `Watch ${first}’s status` : p.displayName}
            testID="preview-photo"
          >
            <View style={[styles.photoWrap, { backgroundColor: c.background }]}>
              {statuses.length ? (
                <StatusRing statuses={statuses} size={92}>
                  {avatar}
                </StatusRing>
              ) : (
                avatar
              )}
            </View>
            {p.mood ? (
              <View
                style={[
                  styles.mood,
                  { backgroundColor: c.surfaceRaised, borderColor: c.background },
                ]}
              >
                <Text style={{ fontSize: 16 }}>{p.mood.emoji}</Text>
              </View>
            ) : null}
          </Pressable>
          {statuses.length ? (
            <Pressable
              onPress={watch}
              accessibilityRole="button"
              style={[styles.pill, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
            >
              <Ionicons name="sparkles" size={14} color={c.accent} />
              <Text variant="label">View status</Text>
            </Pressable>
          ) : null}
        </View>

        <Animated.View entering={enter(0)}>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}
          >
            <Text variant="title">{p.displayName}</Text>
            {r?.degree ? (
              <View style={[styles.degree, { backgroundColor: alpha(c.accent, 0.15) }]}>
                <Text variant="meta" tone="accent">
                  {r.degree === 1 ? '1st' : r.degree === 2 ? '2nd' : '3rd'}
                </Text>
              </View>
            ) : null}
            {p.privateAccount ? (
              <Ionicons name="lock-closed" size={14} color={c.textMuted} />
            ) : null}
          </View>
          <Text variant="meta" tone="muted">
            {[p.handle ? `@${p.handle}` : null, p.pronouns, presence].filter(Boolean).join(' · ')}
          </Text>
          <AccountStatusCard userId={p.userId} />
          {p.headline || p.title ? (
            <Text variant="bodyStrong" style={{ marginTop: 4 }}>
              {p.headline ?? [p.title, p.organizationName].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
        </Animated.View>

        {stats.length ? (
          <Animated.View
            entering={enter(1)}
            style={[
              styles.stats,
              { borderColor: c.border, backgroundColor: alpha(c.surfaceRaised, 0.7) },
            ]}
          >
            {stats.map((s, i) => (
              <View
                key={s.label}
                style={[
                  styles.stat,
                  i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}
              >
                <Text variant="heading" numberOfLines={1}>
                  {s.value}
                </Text>
                <Text variant="meta" tone="subtle" numberOfLines={1}>
                  {s.label}
                </Text>
              </View>
            ))}
          </Animated.View>
        ) : null}
        {r?.mutualConnections || r?.followsYou ? (
          <Text variant="meta" tone="muted" style={{ marginTop: space.xs }}>
            {[
              r.mutualConnections
                ? `${r.mutualConnections} mutual connection${r.mutualConnections === 1 ? '' : 's'}`
                : null,
              r.followsYou ? 'Follows you' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}

        {p.bio ? (
          <Animated.View entering={enter(2)} style={{ marginTop: space.sm }}>
            <Text tone="muted" numberOfLines={bioOpen ? undefined : 3} testID="preview-bio">
              {p.bio}
            </Text>
            {p.bio.length > 120 ? (
              <Pressable onPress={() => setBioOpen(!bioOpen)} accessibilityRole="button">
                <Text variant="label" tone="accent">
                  {bioOpen ? 'Show less' : 'Read more'}
                </Text>
              </Pressable>
            ) : null}
          </Animated.View>
        ) : null}

        {p.location || p.socials.length ? (
          <Animated.View entering={enter(3)} style={styles.chips}>
            {p.location ? (
              <View style={[styles.chip, { borderColor: c.border }]}>
                <Ionicons name="location-outline" size={13} color={c.textMuted} />
                <Text variant="meta" tone="muted">
                  {p.location}
                </Text>
              </View>
            ) : null}
            {p.socials.map((s) => {
              const href = socialLink(s.network, s.value);
              return href ? (
                <Pressable
                  key={s.network}
                  onPress={() => void openAddress(href)}
                  accessibilityRole="link"
                  accessibilityLabel={s.network}
                  style={[styles.social, { backgroundColor: c.surfaceRaised }]}
                >
                  <SocialGlyph network={s.network} size={16} />
                </Pressable>
              ) : null;
            })}
          </Animated.View>
        ) : null}

        {blocked ? (
          <View
            style={[
              styles.blocked,
              { borderColor: alpha(c.danger, 0.4), backgroundColor: alpha(c.danger, 0.1) },
            ]}
          >
            <Text variant="meta" style={{ flex: 1 }}>
              You blocked {first}. They can’t message or call you, or see your profile.
            </Text>
            <Pressable
              onPress={() =>
                net('DELETE', `/v1/network/blocks/${p.userId}`, `Unblocking ${p.displayName}`, [
                  'blocks',
                  'connections',
                  'statuses',
                ])
              }
              accessibilityRole="button"
            >
              <Text variant="label" tone="accent">
                Unblock
              </Text>
            </Pressable>
          </View>
        ) : null}

        <Animated.View entering={enter(4)} style={styles.actions}>
          {actions.map((a) => (
            <Pressable
              key={a.id}
              onPress={a.onPress}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              testID={`preview-${a.id}`}
              disabled={!!busy}
              style={({ pressed }) => [styles.action, pressed && { transform: [{ scale: 0.94 }] }]}
            >
              <LinearGradient
                colors={a.colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.actionIcon}
              >
                {busy === a.id ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Ionicons name={a.icon} size={22} color="#fff" />
                )}
              </LinearGradient>
              <Text variant="label">{a.label}</Text>
            </Pressable>
          ))}
        </Animated.View>
        {error ? (
          <Text variant="meta" tone="danger" style={{ textAlign: 'center' }}>
            {error}
          </Text>
        ) : null}

        {r && !p.isSelf && !blocked ? (
          <View style={styles.row2}>
            <MainAction
              person={{
                userId: p.userId,
                handle: p.handle ?? '',
                displayName: p.displayName,
                headline: p.headline ?? '',
                kind: 'personal',
                organizationName: null,
                avatarColor: '',
                avatarUrl: p.avatarUrl,
              }}
              relation={r}
              ask
            />
            {r.canFollow || r.following || r.followRequested ? (
              <Chip
                label={r.following ? 'Following' : r.followRequested ? 'Requested' : 'Follow'}
                icon={r.following ? 'checkmark' : 'add'}
                primary={!r.following && !r.followRequested}
                testID="preview-follow"
                onPress={() => {
                  const off = r.following || r.followRequested;
                  net(
                    off ? 'DELETE' : 'PUT',
                    `/v1/network/follows/user/${p.userId}`,
                    `${off ? 'Unfollowing' : 'Following'} ${p.displayName}`,
                    ['follows'],
                  );
                }}
              />
            ) : null}
          </View>
        ) : null}

        <Pressable
          onPress={full}
          accessibilityRole="button"
          testID="preview-full-profile"
          style={[styles.full, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
        >
          <Ionicons name="person-circle-outline" size={18} color={c.text} />
          <Text variant="bodyStrong">View full profile</Text>
        </Pressable>
        {inNetwork && !p.isSelf && !blocked ? (
          <View style={styles.safety}>
            <Pressable onPress={full} accessibilityRole="button" hitSlop={8}>
              <Text variant="meta" tone="muted">
                Report
              </Text>
            </Pressable>
            <Text variant="meta" tone="subtle">
              ·
            </Text>
            <Pressable
              hitSlop={8}
              accessibilityRole="button"
              testID="preview-block"
              onPress={() =>
                confirmThen(
                  `Block ${p.displayName}?`,
                  `${first} won’t be able to see your profile, status or posts, message or call you, follow you or find you in search. They aren’t told.`,
                  'Block',
                  () =>
                    net('PUT', `/v1/network/blocks/${p.userId}`, `Blocking ${p.displayName}`, [
                      'blocks',
                      'connections',
                      'statuses',
                    ]),
                )
              }
            >
              <Text variant="meta" tone="danger">
                Block
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

function Chip({
  label,
  icon,
  primary,
  onPress,
  testID,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  primary?: boolean;
  onPress?: () => void;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      testID={testID}
      style={[
        styles.chipBtn,
        primary
          ? { backgroundColor: c.accent }
          : {
              backgroundColor: c.surfaceRaised,
              borderColor: c.border,
              borderWidth: StyleSheet.hairlineWidth,
            },
      ]}
    >
      <Ionicons name={icon} size={16} color={primary ? c.onAccent : c.text} />
      <Text variant="bodyStrong" style={{ color: primary ? c.onAccent : c.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  cover: { height: 130, overflow: 'hidden' },
  grabber: {
    alignSelf: 'center',
    marginTop: 8,
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  close: {
    position: 'absolute',
    right: 12,
    top: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  photoRow: {
    marginTop: -52,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: space.sm,
  },
  photoWrap: { borderRadius: 999, padding: 4, alignSelf: 'flex-start' },
  mood: {
    position: 'absolute',
    right: -2,
    bottom: 4,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  degree: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  stats: {
    marginTop: space.md,
    flexDirection: 'row',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  stat: { flex: 1, alignItems: 'center', paddingVertical: space.sm },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: space.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  social: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blocked: {
    marginTop: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  action: { alignItems: 'center', gap: 6, minWidth: 64 },
  actionIcon: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row2: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  chipBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 16,
  },
  full: {
    marginTop: space.sm,
    height: 46,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  safety: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginTop: space.md },
});
