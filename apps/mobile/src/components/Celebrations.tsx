import { Ionicons } from '@expo/vector-icons';
import { AvatarNameBadge } from './AvatarStatus';
import {
  WISH_REACTIONS,
  birthdayLabel,
  birthdayTheme,
  categoryInfo,
  type Achievement,
  type BirthdayCelebration,
  type BirthdayPerson,
  type BirthdayWish,
  type CelebrationPolicy,
  type UpcomingBirthdays,
} from '@sampledge/contracts';
import { birthdayThemeLook } from '@sampledge/design-tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useWorkspace } from '../state/AppProvider';
import {
  cardSvg,
  useCelebrationActions,
  useCelebrationState,
  useCelebrations,
  useCelebrationsPending,
  useMyBirthdayToday,
  wishedOnThisDevice,
  whenText,
} from '../state/useCelebrations';
import { alpha, radius, space, type as typeScale } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { FeatureHelp } from './FeatureHelp';
import { Glass } from './Glass';
import { useMessagePerson } from './NetworkBits';
import { Text } from './Text';
import { PersonLink, PersonPress } from './PersonLink';

const PARTY = ['#ff4d8d', '#7c3aed', '#ffb020'] as const;

/** True when the person asked the phone for less motion. */
function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

/** Falling confetti and balloons (emoji, so no images to load). Still when motion is reduced. */
export function Confetti({ count = 16, height = 260 }: { count?: number; height?: number }) {
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        emoji: ['🎉', '🎈', '✨', '🎊', '🎂', '🥳'][i % 6]!,
        left: ((i * 37) % 100) / 100,
        delay: (i * 230) % 2400,
        duration: 3200 + ((i * 410) % 2200),
        size: 14 + ((i * 7) % 12),
      })),
    [count],
  );
  const values = useRef(pieces.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    if (reduced) return;
    const loops = values.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(pieces[i]!.delay),
          Animated.timing(v, {
            toValue: 1,
            duration: pieces[i]!.duration,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [reduced, values, pieces]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {pieces.map((p, i) => (
        <Animated.Text
          key={i}
          style={{
            position: 'absolute',
            left: p.left * (width - 30),
            top: reduced ? ((i * 53) % height) - 10 : -30,
            fontSize: p.size,
            opacity: 0.9,
            transform: reduced
              ? []
              : [
                  {
                    translateY: values[i]!.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, height + 40],
                    }),
                  },
                  {
                    rotate: values[i]!.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0deg', `${i % 2 ? 300 : -300}deg`],
                    }),
                  },
                ],
          }}
        >
          {p.emoji}
        </Animated.Text>
      ))}
    </View>
  );
}

/** A photo inside a party-coloured ring (birthday frame), with a crown. */
export function BirthdayRing({
  name,
  uri,
  size = 96,
  colors = PARTY,
}: {
  name: string;
  uri: string | null;
  size?: number;
  colors?: readonly string[];
}) {
  return (
    <View style={{ alignItems: 'center' }}>
      <LinearGradient
        colors={[colors[0]!, colors[1]!, colors[2]!]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ padding: 4, borderRadius: size }}
      >
        <View style={{ padding: 3, borderRadius: size, backgroundColor: '#fff' }}>
          <Avatar name={name} uri={uri} size={size} />
        </View>
      </LinearGradient>
      <Text style={{ position: 'absolute', top: -size * 0.22, fontSize: size * 0.3 }}>👑</Text>
    </View>
  );
}

/** The top of a birthday page (and your own Home takeover). */
export function BirthdayHero({ data }: { data: BirthdayCelebration }) {
  const t = birthdayTheme(data.theme);
  const look = birthdayThemeLook(t.colors as [string, string, string]);
  const first = data.person.displayName.split(' ')[0];
  const live =
    new Date(data.startsAt).getTime() <= Date.now() && Date.now() < new Date(data.endsAt).getTime();
  return (
    <View style={styles.hero} testID="birthday-hero">
      <LinearGradient
        colors={[look.stops[0], look.stops[1], look.stops[2]]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {live ? <Confetti height={340} /> : null}
      <View style={{ alignItems: 'center', gap: space.md, paddingTop: space.xl }}>
        <BirthdayRing
          name={data.person.displayName}
          uri={data.person.avatarUrl}
          size={104}
          colors={t.colors}
        />
        <Text
          style={[typeScale.display, { color: look.fg, textAlign: 'center', marginTop: space.sm }]}
          accessibilityRole="header"
        >
          {data.isSelf ? `🎂 Happy Birthday, ${first}!` : `🎂 ${first}’s birthday`}
        </Text>
        <Text style={[typeScale.body, { color: look.fg, textAlign: 'center', opacity: 0.92 }]}>
          {data.isSelf
            ? 'Today is all about celebrating you! Wishing you happiness, success, and countless new achievements.'
            : live
              ? `It’s ${first}’s day today. Send something that makes them smile.`
              : `${birthdayLabel(data.person)} · ${whenText(data.person.daysUntil)}`}
        </Text>
        <View style={styles.counter}>
          <View style={{ flexDirection: 'row' }}>
            {data.wishers.slice(0, 5).map((w, i) => (
              <View
                key={w.userId}
                style={{
                  marginLeft: i ? -8 : 0,
                  borderRadius: 16,
                  borderWidth: 2,
                  borderColor: 'rgba(255,255,255,0.85)',
                }}
              >
                <Avatar name={w.displayName} uri={w.avatarUrl} size={28} />
              </View>
            ))}
          </View>
          <Text style={[typeScale.bodyStrong, { color: '#fff' }]}>
            🎉 {data.wishCount} {data.wishCount === 1 ? 'wish' : 'wishes'}
          </Text>
        </View>
      </View>
    </View>
  );
}

const QUICK = [
  'Happy birthday! 🎉 Wishing you a wonderful year ahead.',
  'Many happy returns of the day! 🎂 Have a fantastic one.',
  'Happy birthday! 🥳 May this year bring you joy, success and lots of cake.',
];
const SPECIAL = [
  { emoji: '🎂', label: 'A cake', text: '🎂 A big virtual cake, just for you! Happy birthday!' },
  {
    emoji: '🥂',
    label: 'A toast',
    text: 'Raising a toast to you 🥂 Cheers to another amazing year!',
  },
  {
    emoji: '🎶',
    label: 'A song',
    text: '🎶 Happy birthday to you, happy birthday dear friend! 🎶',
  },
  { emoji: '🏆', label: 'A trophy', text: '🏆 Awarding you the title of Birthday Champion!' },
];

/** The six ways to celebrate someone (from the notification, their profile or birthday page). */
export function WishOptions({ data }: { data: BirthdayCelebration }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const actions = useCelebrationActions();
  const { message } = useMessagePerson();
  const [sheet, setSheet] = useState<null | 'quick' | 'special'>(null);
  const [text, setText] = useState(QUICK[0]!);
  const [sent, setSent] = useState(false);
  const p = data.person;
  const first = p.displayName.split(' ')[0];
  const send = async (kind: 'message' | 'celebration', t: string) => {
    await actions.wish(p.userId, p.displayName, { kind, text: t });
    setSheet(null);
    setSent(true);
  };
  const options: {
    icon: string;
    label: string;
    hint: string;
    run: () => void;
    needsPost?: boolean;
  }[] = [
    {
      icon: '💌',
      label: 'Send wishes',
      hint: 'A quick message on their wall',
      run: () => setSheet('quick'),
      needsPost: true,
    },
    {
      icon: '🎴',
      label: 'Personalised card',
      hint: 'Pick a template, write, add stickers',
      run: () =>
        router.push({
          pathname: '/birthday/card',
          params: { userId: p.userId, name: p.displayName },
        }),
      needsPost: true,
    },
    {
      icon: '📤',
      label: 'Share a greeting',
      hint: 'WhatsApp, SMS, email, social',
      run: () =>
        void Share.share({
          message: `Happy birthday, ${first}! 🎉🎂 Wishing you a wonderful year ahead.`,
        }),
    },
    ...(data.policy.videoWishesEnabled
      ? [
          {
            icon: '🎥',
            label: 'Video message',
            hint: 'Record one in your chat with them',
            run: () => {
              void actions.wish(p.userId, p.displayName, {
                kind: 'video',
                text: '',
                privateNote: true,
              });
              void message(p.userId);
            },
          },
        ]
      : []),
    {
      icon: '🎊',
      label: 'Special celebration',
      hint: 'A cake, a toast, a song…',
      run: () => setSheet('special'),
      needsPost: true,
    },
    {
      icon: '⏰',
      label: 'Remind me later',
      hint: 'In 3 hours',
      run: () => {
        void actions.remind(p.userId, p.displayName, 'later');
        Alert.alert('Reminder set', `We’ll remind you about ${first}’s birthday in 3 hours.`);
      },
    },
  ];
  return (
    <View style={{ gap: space.sm }}>
      {sent ? (
        <View
          style={[
            styles.success,
            { backgroundColor: alpha(c.success, 0.12), borderColor: c.success },
          ]}
        >
          <Text variant="bodyStrong">🎉 Your birthday wishes have been sent successfully!</Text>
        </View>
      ) : null}
      {!data.canPost && data.postBlockedReason ? (
        <Text variant="meta" tone="muted">
          {data.postBlockedReason}
        </Text>
      ) : null}
      <View style={styles.grid}>
        {options.map((o) => {
          const off = o.needsPost && !data.canPost;
          return (
            <Pressable
              key={o.label}
              onPress={o.run}
              disabled={off}
              accessibilityRole="button"
              accessibilityLabel={`${o.label}. ${o.hint}`}
              style={({ pressed }) => [
                styles.option,
                {
                  backgroundColor: c.surfaceRaised,
                  borderColor: c.border,
                  opacity: off ? 0.45 : pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={{ fontSize: 26 }}>{o.icon}</Text>
              <Text variant="label">{o.label}</Text>
              <Text variant="meta" tone="muted" numberOfLines={2}>
                {o.hint}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Modal
        visible={!!sheet}
        transparent
        animationType="slide"
        onRequestClose={() => setSheet(null)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setSheet(null)}
          accessibilityLabel="Close"
        />
        <View style={[styles.sheet, { backgroundColor: c.surface, borderColor: c.border }]}>
          {sheet === 'quick' ? (
            <>
              <Text variant="heading">Wish {first}</Text>
              <View style={{ gap: space.xs }}>
                {QUICK.map((q) => (
                  <Pressable
                    key={q}
                    onPress={() => setText(q)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: text === q }}
                    style={[
                      styles.quick,
                      {
                        borderColor: text === q ? c.accent : c.border,
                        backgroundColor: c.surfaceRaised,
                      },
                    ]}
                  >
                    <Text variant="body">{q}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={text}
                onChangeText={setText}
                multiline
                maxLength={1000}
                accessibilityLabel="Your message"
                style={[
                  typeScale.body,
                  styles.input,
                  { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
                ]}
              />
              <Button
                title="Send wishes"
                icon="send"
                onPress={() => void send('message', text.trim())}
                disabled={!text.trim()}
              />
            </>
          ) : (
            <>
              <Text variant="heading">A special celebration for {first}</Text>
              <View style={styles.grid}>
                {SPECIAL.map((s) => (
                  <Pressable
                    key={s.label}
                    onPress={() => void send('celebration', s.text)}
                    accessibilityRole="button"
                    accessibilityLabel={`Send ${s.label}`}
                    style={[
                      styles.option,
                      { backgroundColor: c.surfaceRaised, borderColor: c.border },
                    ]}
                  >
                    <Text style={{ fontSize: 34 }}>{s.emoji}</Text>
                    <Text variant="label">{s.label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>
      </Modal>
    </View>
  );
}

/** One wish on the wall: a message, a card, a celebration or "sent a video". */
export function WishItem({
  wish,
  ownerView,
  policy,
}: {
  wish: BirthdayWish;
  ownerView: boolean;
  policy: CelebrationPolicy;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { selfId } = useWorkspace();
  const actions = useCelebrationActions();
  const { width } = useWindowDimensions();
  const mine = wish.authorId === selfId;
  const svg = useMemo(
    () =>
      wish.card ? cardSvg(wish.card, wish.text, wish.authorName, policy, wish.card.photoUrl) : null,
    [wish, policy],
  );
  const more = () => {
    const buttons: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = [];
    if (ownerView)
      buttons.push({
        text: wish.hidden ? 'Show on my wall' : 'Hide from my wall',
        onPress: () => void actions.hide(wish.wishId, !wish.hidden),
      });
    if (ownerView || mine)
      buttons.push({
        text: 'Remove',
        style: 'destructive',
        onPress: () => void actions.removeWish(wish.wishId),
      });
    if (!mine)
      buttons.push({
        text: 'Report',
        onPress: () => void actions.report(wish.wishId, 'inappropriate'),
      });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Birthday wish', undefined, buttons);
  };
  return (
    <Glass style={{ padding: space.md, gap: space.sm, opacity: wish.hidden ? 0.6 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <PersonPress userId={wish.authorId} name={wish.authorName}>
          <Avatar name={wish.authorName} uri={wish.authorAvatarUrl} size={36} />
        </PersonPress>
        <View style={{ flex: 1 }}>
          <PersonLink
            userId={wish.authorId}
            name={wish.authorName}
            variant="bodyStrong"
            numberOfLines={1}
          />
          <Text variant="meta" tone="muted">
            {wish.kind === 'card'
              ? 'sent a card'
              : wish.kind === 'video'
                ? 'sent a video message in chat'
                : wish.kind === 'celebration'
                  ? 'sent a special celebration'
                  : 'wished you'}
            {wish.hidden ? ' · hidden' : ''}
          </Text>
        </View>
        <Pressable onPress={more} accessibilityRole="button" accessibilityLabel="More" hitSlop={10}>
          <Ionicons name="ellipsis-horizontal" size={18} color={c.textMuted} />
        </Pressable>
      </View>
      {svg ? (
        <View style={{ alignItems: 'center' }}>
          <SvgXml
            xml={svg}
            width={Math.min(width - 80, 300)}
            height={(Math.min(width - 80, 300) * 4) / 3}
          />
        </View>
      ) : wish.text ? (
        <Text variant="body">{wish.text}</Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {WISH_REACTIONS.map((e) => {
          const r = wish.reactions.find((x) => x.emoji === e);
          return (
            <Pressable
              key={e}
              onPress={() => void actions.react(wish.wishId, r?.mine ? null : e)}
              accessibilityRole="button"
              accessibilityLabel={`React ${e}${r ? `, ${r.count}` : ''}`}
              style={[
                styles.reaction,
                {
                  borderColor: r?.mine ? c.accent : c.border,
                  backgroundColor: r?.mine ? alpha(c.accent, 0.12) : 'transparent',
                },
              ]}
            >
              <Text variant="label">
                {e}
                {r ? ` ${r.count}` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Glass>
  );
}

/** The wall: wishes from the server plus the ones you wrote here and haven't sent yet. */
export function WishesWall({ data }: { data: BirthdayCelebration }) {
  const { policy } = useCelebrationState();
  const pending = useCelebrationsPending().filter(
    (a) =>
      a.method === 'POST' && a.path === `/v1/celebrations/birthdays/${data.person.userId}/wishes`,
  );
  if (data.wallHidden && !data.wishes.length && !pending.length)
    return (
      <Text variant="body" tone="muted">
        {data.person.displayName.split(' ')[0]} keeps their wall private.
      </Text>
    );
  return (
    <View style={{ gap: space.sm }}>
      {pending.map((a, i) => (
        <Glass key={i} style={{ padding: space.md }}>
          <Text variant="meta" tone="muted">
            Sending…
          </Text>
          <Text variant="body">{(a.body as { text?: string }).text || '🎴 Your card'}</Text>
        </Glass>
      ))}
      {data.wishes.map((w) => (
        <WishItem key={w.wishId} wish={w} ownerView={data.isSelf} policy={policy} />
      ))}
      {!data.wishes.length && !pending.length ? (
        <Text variant="body" tone="muted">
          {data.isSelf ? 'Wishes will appear here.' : 'Be the first to wish them!'}
        </Text>
      ) : null}
    </View>
  );
}

/** A full birthday page body (anyone's). */
export function BirthdayView({ data }: { data: BirthdayCelebration }) {
  return (
    <View style={{ gap: space.lg }}>
      <BirthdayHero data={data} />
      {!data.isSelf ? (
        <View style={{ gap: space.sm }}>
          <Text variant="heading">
            {data.person.wishedByMe
              ? '💌 You wished them. Send something more?'
              : '🎁 Celebrate with them'}
          </Text>
          <WishOptions data={data} />
        </View>
      ) : null}
      {data.isSelf && data.policy.rewardsNote ? (
        <Glass style={{ padding: space.md }}>
          <Text variant="body">🎁 {data.policy.rewardsNote}</Text>
        </Glass>
      ) : null}
      {data.policy.wallEnabled || data.isSelf ? (
        <View style={{ gap: space.sm }}>
          <Text variant="heading">🎉 Birthday wishes wall · {data.wishes.length}</Text>
          <WishesWall data={data} />
        </View>
      ) : null}
    </View>
  );
}

/** Your own Home on your birthday: the celebration replaces the top of the screen for a day. */
export function BirthdayTakeover() {
  const { data } = useMyBirthdayToday();
  const { policy } = useCelebrationState();
  if (!data?.celebrating || !data.celebration || !policy.takeoverEnabled) return null;
  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: '/birthday/[id]', params: { id: data.celebration!.person.userId } })
      }
      accessibilityRole="button"
      accessibilityLabel="Open your birthday page"
      testID="birthday-takeover"
    >
      <BirthdayHero data={data.celebration} />
    </Pressable>
  );
}

/** A person with their birthday and a Wish or Remind button. */
export function BirthdayRow({ p }: { p: BirthdayPerson }) {
  const actions = useCelebrationActions();
  const open = () => router.push({ pathname: '/birthday/[id]', params: { id: p.userId } });
  return (
    <View style={styles.row}>
      <Pressable
        onPress={open}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}
        accessibilityRole="button"
        accessibilityLabel={`${p.displayName}, birthday ${birthdayLabel(p)}`}
      >
        {p.celebrating ? (
          <BirthdayRing name={p.displayName} uri={p.avatarUrl} size={40} />
        ) : (
          <Avatar name={p.displayName} uri={p.avatarUrl} size={44} />
        )}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {p.displayName}
            </Text>
            <AvatarNameBadge userId={p.userId} />
          </View>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            🎂 {birthdayLabel(p)} · {p.celebrating ? 'celebrating now' : whenText(p.daysUntil)}
            {p.remindAt ? ' · reminder set' : ''}
          </Text>
        </View>
      </Pressable>
      {p.celebrating ? (
        <Button
          title={p.wishedByMe ? 'Wished' : 'Wish'}
          kind={p.wishedByMe ? 'quiet' : 'primary'}
          onPress={open}
        />
      ) : p.daysUntil <= 7 && p.daysUntil > 0 ? (
        <Button
          title={p.remindAt ? 'Reminder set' : 'Remind me'}
          kind="quiet"
          disabled={!!p.remindAt}
          onPress={() => {
            const at = new Date();
            at.setDate(at.getDate() + p.daysUntil);
            at.setHours(9, 0, 0, 0);
            void actions.remind(p.userId, p.displayName, at.toISOString());
          }}
        />
      ) : null}
    </View>
  );
}

/** Home card: whose birthday is today or tomorrow. Hidden on an ordinary day. */
export function BirthdaysTodayCard() {
  const { policy } = useCelebrationState();
  const { data } = useCelebrations<UpcomingBirthdays>('/v1/celebrations/birthdays', [
    'birthdays',
    'wishes',
    'prefs',
  ]);
  const pending = useCelebrationsPending();
  if (!policy.birthdaysEnabled || !data) return null;
  // Once you've wished someone their card leaves (the full list stays in Celebrations).
  const wishing = new Set(
    pending
      .filter((p) => p.method === 'POST' && /\/birthdays\/[^/]+\/wishes$/.test(p.path))
      .map((p) => p.path.split('/')[4]),
  );
  const today = data.today.filter(
    (p) => !p.wishedByMe && !wishing.has(p.userId) && !wishedOnThisDevice(p.userId),
  );
  const people = [...today, ...data.tomorrow].slice(0, 4);
  if (!people.length) return null;
  return (
    <Glass style={{ padding: space.md, gap: space.xs, overflow: 'hidden' }}>
      <LinearGradient
        colors={['rgba(255,77,141,0.14)', 'rgba(124,58,237,0.1)', 'rgba(255,176,32,0.14)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text style={{ fontSize: 22 }}>🎂</Text>
        <Text variant="heading" style={{ flex: 1 }}>
          {today.length ? 'Birthdays today' : 'Birthdays tomorrow'}
        </Text>
        <FeatureHelp id="celebrations" />
      </View>
      {people.map((p) => (
        <BirthdayRow key={p.userId} p={p} />
      ))}
    </Glass>
  );
}

/** An achievement or milestone badge with its category colour. */
export function AchievementItem({
  a,
  policy,
  onPress,
}: {
  a: Achievement;
  policy: CelebrationPolicy;
  onPress?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const cat = categoryInfo(policy, a.category);
  const color = cat.color;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${a.title}. ${cat.name}. ${a.date}`}
      style={[styles.achievement, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
    >
      <LinearGradient
        colors={[color, alpha(color, 0.6)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.badge}
      >
        <Text style={{ fontSize: 24 }}>{a.kind === 'user' ? cat.emoji : a.emoji}</Text>
      </LinearGradient>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {a.title}
        </Text>
        <Text variant="meta" tone="muted">
          {cat.name} ·{' '}
          {new Date(`${a.date}T12:00:00`).toLocaleDateString([], {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
          {a.visibility !== 'public'
            ? ` · ${a.visibility === 'private' ? 'Only you' : 'Connections'}`
            : ''}
        </Text>
        {a.description ? (
          <Text variant="meta" numberOfLines={3}>
            {a.description}
          </Text>
        ) : null}
        {a.imageUrl ? (
          <Image
            source={{ uri: a.imageUrl }}
            style={styles.certificate}
            accessibilityLabel="Certificate"
          />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: radius.xl,
    overflow: 'hidden',
    padding: space.lg,
    paddingBottom: space.xl,
    minHeight: 300,
  },
  counter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: 'rgba(0,0,0,0.22)',
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  option: {
    width: '48%',
    flexGrow: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
  },
  success: { borderWidth: 1, borderRadius: radius.md, padding: space.md },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    paddingBottom: space.xxl,
    gap: space.md,
  },
  quick: { borderWidth: 1, borderRadius: radius.md, padding: space.sm },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    minHeight: 90,
    textAlignVertical: 'top',
  },
  reaction: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6 },
  achievement: {
    flexDirection: 'row',
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  certificate: { width: '100%', height: 140, borderRadius: radius.md, marginTop: 6 },
});
