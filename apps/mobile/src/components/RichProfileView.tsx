import { Ionicons } from '@expo/vector-icons';
import { AccountStatusCard } from './safety/AccountStatus';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
  ZoomIn,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import {
  BRAND_ICONS,
  DEFAULT_MODE_LOOKS,
  companyHost,
  modeColors,
  SOCIAL_LABELS,
  daysUntilBirthday,
  profileStrength,
  socialLink,
  socialSide,
  type NetworkStatus,
  type ProfileEditTab,
  type ProfileMode,
  type RichProfile,
  type SocialNetwork,
} from '@sampledge/contracts';
import { ImageViewer, ProfileCover } from './profile/ProfileCover';
import { CareerSpaceView } from './profile/CareerSpaceView';
import { SocialSphereView, useSocialSphere } from './profile/SocialSphereView';
import { IdentityToggle, LookPattern } from './profile/IdentityToggle';
import { StatusRing } from './StatusRing';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { ProfileBadges, ProfileSectionsView } from './ProfileSectionsView';
import { Text } from './Text';
import { useCallChoices } from '../lib/features';
import { openAddress } from '../lib/openAddress';

export function SocialGlyph({ network, size = 18 }: { network: SocialNetwork; size?: number }) {
  const { theme } = useTheme();
  const icon = BRAND_ICONS[network];
  if (!icon) return <Ionicons name="globe-outline" size={size} color={theme.colors.text} />;
  const dark = ['#000000', '#181717'].includes(icon.color);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={icon.path} fill={dark ? theme.colors.text : icon.color} />
    </Svg>
  );
}

function birthdayText(b: { day: number; month: number; year: number | null }) {
  return new Date(Date.UTC(b.year ?? 2000, b.month - 1, b.day)).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    ...(b.year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

/** Mood bubble that pops in and gently bobs. */
function MoodBadge({ emoji }: { emoji: string }) {
  const { theme } = useTheme();
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withRepeat(
      withSequence(withTiming(-3, { duration: 1200 }), withTiming(0, { duration: 1200 })),
      -1,
    );
  }, [y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View
      style={[
        styles.mood,
        { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.background },
        style,
      ]}
      accessibilityLabel={`Mood ${emoji}`}
    >
      <Text style={{ fontSize: 22, lineHeight: 28 }}>{emoji}</Text>
    </Animated.View>
  );
}

/** Rotating gradient ring around the photo (still when reduced motion is on). */
function SpinRing({ size, children }: { size: number; children: ReactNode }) {
  const { theme, reducedMotion } = useTheme();
  const c = theme.colors;
  const r = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    r.value = withRepeat(withTiming(360, { duration: 7000, easing: Easing.linear }), -1);
  }, [r, reducedMotion]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value}deg` }] }));
  const outer = size + 14;
  return (
    <View style={{ width: outer, height: outer, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[StyleSheet.absoluteFill, spin]}>
        <LinearGradient
          colors={[c.accent, c.accentSecondary, '#ec4899', '#f5b700']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ flex: 1, borderRadius: outer / 2 }}
        />
      </Animated.View>
      <View style={{ padding: 4, borderRadius: 999, backgroundColor: c.surface }}>{children}</View>
    </View>
  );
}

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

/**
 * A person's profile, Instagram + LinkedIn + X + WhatsApp style (the same as the web): framed
 * cover at 3:1 (tap for the whole picture), photo with an animated ring or their status ring,
 * mood, name, Connect ID, headline, bio, quick facts, counts, actions (message, voice and video
 * call, share), social accounts and every section. Parts withheld by privacy say so.
 */
export function RichProfileView({
  p,
  onEdit,
  onEditCover,
  onMessage,
  messageBusy,
  onCall,
  onShare,
  statuses,
  onOpenStatus,
  actions,
  onScanProfile,
}: {
  p: RichProfile;
  onEdit?: (tab?: ProfileEditTab) => void;
  onEditCover?: () => void;
  onMessage?: () => void;
  messageBusy?: boolean;
  onCall?: (media: 'audio' | 'video') => void;
  onShare?: () => void;
  /** Their statuses (SampConnect Network): shows the ring; tap opens them. */
  statuses?: readonly Pick<NetworkStatus, 'kind' | 'private' | 'viewedByMe'>[];
  onOpenStatus?: () => void;
  /** Extra buttons (Connect, Follow) under the name. */
  actions?: ReactNode;
  /** Your own profile: your Scan Profile (QR code) lives here, not in a menu. */
  onScanProfile?: (to: 'code' | 'share' | 'design' | 'scan' | 'insights') => void;
}) {
  const choices = useCallChoices();
  const { theme } = useTheme();
  const c = theme.colors;
  const [viewing, setViewing] = useState<'cover' | 'photo' | null>(null);
  const [bioOpen, setBioOpen] = useState(false);
  // CareerSpace | SocialSphere: opens where the owner (or 'auto') says, visitors can switch.
  const [mode, setMode] = useState<ProfileMode>(p.identity?.landing ?? 'social');
  useEffect(() => setMode(p.identity?.landing ?? 'social'), [p.userId, p.identity?.landing]);
  const showModes = !p.limited && !p.blockedByMe;
  const social = mode === 'social';
  // "Preview as visitor": your SocialSphere as someone with no tie to you sees it.
  const [preview, setPreview] = useState(false);
  const previewing = preview && !!p.isSelf && social;
  const sphere = useSocialSphere(p.userId, !!p.isSelf, previewing, showModes && social);
  const side = social ? 'social' : 'career';
  const socials = p.socials.filter(
    (a) => socialSide(a) === side && (!previewing || !a.audience || a.audience === 'everyone'),
  );
  // Each side's own cover, link and look (docs/identity.md).
  const look = p.identity?.looks?.[mode] ?? DEFAULT_MODE_LOOKS[mode];
  const lookColors = modeColors(look);
  const modeBanner = showModes ? p.identity?.banners?.[mode] : null;
  const bannerUrl = modeBanner?.url ?? p.bannerUrl;
  const modeLink = showModes ? p.identity?.links?.[mode] : null;
  const days = p.birthday ? daysUntilBirthday(p.birthday) : null;
  const first = p.displayName.split(' ')[0];
  const hasStatus = !!statuses?.length && !!onOpenStatus;
  const rows: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    value: string;
    href?: string;
  }[] = [];
  if (p.email)
    rows.push({ icon: 'mail-outline', label: 'Email', value: p.email, href: `mailto:${p.email}` });
  if (p.phone)
    rows.push({
      icon: 'call-outline',
      label: 'Phone',
      value: p.phone,
      href: `tel:${p.phone.replace(/[^+\d]/g, '')}`,
    });
  const facts: { icon: keyof typeof Ionicons.glyphMap; text: string; href?: string }[] = [];
  if (!social && (p.title || p.department))
    facts.push({
      icon: 'briefcase-outline',
      text: [p.title, p.department].filter(Boolean).join(' · '),
    });
  if (!social && p.organizationName)
    facts.push({ icon: 'business-outline', text: p.organizationName });
  if (p.location) facts.push({ icon: 'location-outline', text: p.location });
  const site = p.sections?.websites[0];
  if (!social && site && !p.hidden.includes('websites'))
    facts.push({ icon: 'globe-outline', text: site.label || host(site.url), href: site.url });
  if (social && p.birthday)
    facts.push({
      icon: 'gift-outline',
      text:
        birthdayText(p.birthday) +
        (days === 0 ? ' 🎉' : days !== null && days <= 7 ? ` · in ${days} days` : ''),
    });
  if (p.joinedAt)
    facts.push({
      icon: 'calendar-outline',
      text: `Joined ${new Date(p.joinedAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`,
    });
  const s = p.sections;
  const sd = social && showModes ? sphere.data : null;
  const stats = sd
    ? [
        ['Followers', sd.followers, 'followers'],
        ['Following', sd.following, 'following'],
        ['Friends', sd.friends.count],
        sd.isSelf ? ['Live stories', sd.activeStories] : ['Mutual', sd.mutual.count],
      ]
    : p.stats
      ? [
          ['Posts', p.stats.posts],
          ['Followers', p.stats.followers, 'followers'],
          ['Following', p.stats.following, 'following'],
          ['Connections', p.stats.connections, 'connections'],
        ]
      : [
          [
            'Years exp.',
            s?.experience.length
              ? new Date().getFullYear() - Math.min(...s.experience.map((e) => e.start.year))
              : 0,
          ],
          ['Skills', s?.skills.length ?? 0],
          ['Certificates', s?.certifications.length ?? 0],
          ['Languages', s?.languages.length ?? 0],
        ];
  const strength = p.isSelf && onEdit ? profileStrength(p) : null;
  const canTalk = !p.isSelf && !p.blockedByMe && (!p.handle || p.isConnection);

  const card = [styles.card, { backgroundColor: c.surface, borderColor: c.border }];
  const iconBtn = (
    icon: keyof typeof Ionicons.glyphMap,
    label: string,
    onPress: () => void,
    testID?: string,
  ) => (
    <Pressable
      key={label}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        styles.iconBtn,
        { backgroundColor: c.surfaceRaised, borderColor: c.border, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name={icon} size={19} color={c.text} />
    </Pressable>
  );
  const modePhoto = showModes ? p.identity?.photos[mode] : null;
  const photo = <Avatar name={p.displayName} uri={modePhoto || p.avatarUrl} size={104} />;
  return (
    <View style={{ gap: space.md }}>
      <Animated.View entering={FadeInDown.duration(400)} style={card}>
        <ProfileCover
          uri={bannerUrl}
          framing={modeBanner?.framing ?? p.bannerFraming}
          seed={p.displayName + p.userId}
          onPress={() => setViewing('cover')}
        >
          {p.isSelf && onEditCover ? (
            <Pressable
              onPress={onEditCover}
              style={styles.coverBtn}
              accessibilityRole="button"
              accessibilityLabel={p.bannerUrl ? 'Edit cover photo' : 'Add a cover photo'}
              testID="cover-edit"
            >
              <Ionicons name="camera" size={15} color="#fff" />
              <Text variant="meta" style={{ color: '#fff' }}>
                {p.bannerUrl ? 'Edit cover' : 'Add cover'}
              </Text>
            </Pressable>
          ) : null}
        </ProfileCover>
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
          <View style={styles.photoRow}>
            <Animated.View entering={ZoomIn.springify().delay(120)}>
              <Pressable
                onPress={() =>
                  hasStatus ? onOpenStatus!() : p.avatarUrl ? setViewing('photo') : undefined
                }
                accessibilityRole="imagebutton"
                accessibilityLabel={hasStatus ? `View ${first}’s status` : 'View profile photo'}
                testID="profile-photo"
              >
                {hasStatus ? (
                  <View style={{ padding: 3, borderRadius: 999, backgroundColor: c.surface }}>
                    <StatusRing statuses={statuses!} size={104}>
                      {photo}
                    </StatusRing>
                  </View>
                ) : (
                  <SpinRing size={104}>{photo}</SpinRing>
                )}
              </Pressable>
              {p.mood ? <MoodBadge emoji={p.mood.emoji} /> : null}
            </Animated.View>
            {p.isSelf && onEdit ? (
              <Button
                title="Edit profile"
                kind="quiet"
                icon="create-outline"
                onPress={() => onEdit()}
              />
            ) : null}
          </View>
          <Text style={styles.name} testID="profile-name">
            {p.displayName}
            {p.isConnection && !p.isSelf ? '  ✓' : ''}
          </Text>
          <Text variant="meta" tone="muted">
            {[
              p.handle ? `@${p.handle}` : null,
              p.pronouns,
              p.degree ? ({ 1: '1st', 2: '2nd', 3: '3rd' } as const)[p.degree] : null,
              p.degree === 2 && p.mutualConnections
                ? `${p.mutualConnections} mutual connection${p.mutualConnections === 1 ? '' : 's'}`
                : null,
              p.mood?.text ? `${p.mood.emoji} ${p.mood.text}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <ProfileBadges p={p} />
          <AccountStatusCard userId={p.userId} />
          {p.headline && !social ? (
            <Text style={{ marginTop: space.xs, fontWeight: '600' }} testID="profile-headline">
              {p.headline}
            </Text>
          ) : null}
          {p.bio && !p.limited && social ? (
            <Pressable
              onPress={() => setBioOpen((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="Show the whole bio"
            >
              <Text
                style={{ marginTop: 4 }}
                numberOfLines={bioOpen ? undefined : 3}
                testID="profile-bio"
              >
                {p.bio}
              </Text>
            </Pressable>
          ) : null}
          {modeLink ? (
            <Pressable
              onPress={() => void openAddress(modeLink.url)}
              accessibilityRole="link"
              testID="profile-mode-link"
              style={{
                alignSelf: 'flex-start',
                marginTop: 6,
                borderRadius: 999,
                overflow: 'hidden',
              }}
            >
              <LinearGradient
                colors={lookColors.colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.modeLink}
              >
                <Ionicons name="link" size={14} color={lookColors.ink} />
                <Text variant="label" style={{ color: lookColors.ink }} numberOfLines={1}>
                  {modeLink.label || companyHost(modeLink.url)}
                </Text>
              </LinearGradient>
            </Pressable>
          ) : null}
          {facts.length && !p.limited ? (
            <View style={styles.facts}>
              {facts.map((f) => (
                <Pressable
                  key={f.icon}
                  disabled={!f.href}
                  onPress={() => f.href && void openAddress(f.href)}
                  style={styles.fact}
                >
                  <Ionicons name={f.icon} size={14} color={c.textSubtle} />
                  <Text variant="meta" tone={f.href ? 'accent' : 'muted'} style={{ flexShrink: 1 }}>
                    {f.text}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {!p.limited ? (
            <View style={styles.stats} testID="profile-stats">
              {stats.map(([label, value, list], i) => (
                <Animated.View
                  key={String(label)}
                  entering={FadeInDown.delay(150 + i * 70).springify()}
                  style={[styles.stat, { backgroundColor: c.surfaceRaised, borderColor: c.border }]}
                >
                  <Pressable
                    disabled={!list}
                    onPress={() =>
                      router.push({
                        pathname: '/people-list/[kind]',
                        params: {
                          kind: String(list),
                          userId: p.isSelf ? 'me' : p.userId,
                          name: p.displayName,
                        },
                      })
                    }
                    accessibilityRole={list ? 'button' : undefined}
                    accessibilityLabel={`${value} ${label}`}
                    testID={list ? `profile-stat-${list}` : undefined}
                    style={{ alignItems: 'center', alignSelf: 'stretch' }}
                  >
                    <Text style={styles.statNum}>{value}</Text>
                    <Text
                      variant="meta"
                      tone="muted"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={{ fontSize: 10 }}
                    >
                      {String(label).toUpperCase()}
                    </Text>
                  </Pressable>
                </Animated.View>
              ))}
            </View>
          ) : null}
          {canTalk || actions || onShare ? (
            <View style={styles.actions}>
              {onMessage && canTalk ? (
                <Button
                  title="Message"
                  icon="chatbubble-ellipses-outline"
                  busy={messageBusy}
                  onPress={onMessage}
                  style={{ flexGrow: 1 }}
                />
              ) : null}
              {onCall && canTalk && choices.voice
                ? iconBtn(
                    'call-outline',
                    `Voice call ${first}`,
                    () => onCall('audio'),
                    'profile-voice-call',
                  )
                : null}
              {onCall && canTalk && choices.video
                ? iconBtn(
                    'videocam-outline',
                    `Video call ${first}`,
                    () => onCall('video'),
                    'profile-video-call',
                  )
                : null}
              {actions}
              {onShare
                ? iconBtn(
                    p.isSelf ? 'qr-code-outline' : 'share-social-outline',
                    'Share profile',
                    onShare,
                    'profile-share',
                  )
                : null}
            </View>
          ) : null}
          {socials.length && !p.limited ? (
            <View style={styles.socialStrip} testID="profile-social-strip">
              {socials.map((x, i) => {
                const href = socialLink(x.network, x.value);
                return (
                  <Animated.View
                    key={`${x.network}-${i}`}
                    entering={ZoomIn.delay(250 + i * 50).springify()}
                  >
                    <Pressable
                      disabled={!href}
                      onPress={() => href && void openAddress(href)}
                      accessibilityRole="link"
                      accessibilityLabel={`${x.label || SOCIAL_LABELS[x.network].label}: ${x.value}`}
                      style={[
                        styles.socialBtn,
                        { backgroundColor: c.surfaceRaised, borderColor: c.border },
                      ]}
                    >
                      <SocialGlyph network={x.network} size={20} />
                    </Pressable>
                  </Animated.View>
                );
              })}
            </View>
          ) : null}
          {p.blockedByMe ? (
            <View
              style={[styles.private, { backgroundColor: alpha(c.danger, 0.12) }]}
              testID="profile-blocked"
            >
              <Ionicons name="ban-outline" size={18} color={c.danger} />
              <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                You blocked {first}. They can’t see your profile, status or posts, message or call
                you, or find you.
              </Text>
            </View>
          ) : p.limited ? (
            <View style={[styles.private, { backgroundColor: c.surfaceSunken }]}>
              <Ionicons name="lock-closed-outline" size={18} color={c.textMuted} />
              <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                {p.privateAccount
                  ? `This account is private. Follow ${first} to see their profile, statuses and posts.`
                  : `${first} shares their full profile only with some people.`}
              </Text>
            </View>
          ) : null}
        </View>
      </Animated.View>

      {p.isSelf && onScanProfile ? (
        <Animated.View entering={FadeInDown.delay(60).duration(350)} testID="profile-scan-card">
          <Pressable
            onPress={() => onScanProfile('code')}
            accessibilityRole="button"
            accessibilityLabel="Your Scan Profile: show your QR code"
            style={({ pressed }) => [
              styles.scanCard,
              { transform: [{ scale: pressed ? 0.98 : 1 }] },
            ]}
          >
            <LinearGradient
              colors={['#0B1530', '#1D2F6F', '#12825C']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.scanQr}>
              <Ionicons name="qr-code" size={44} color="#0B1530" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="overline" style={{ color: '#F5B83D' }}>
                SCAN PROFILE
              </Text>
              <Text variant="bodyStrong" style={{ color: '#fff' }}>
                Your QR code
              </Text>
              <Text variant="meta" style={{ color: alpha('#ffffff', 0.75) }}>
                One scan and people have your profile, contacts and links.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#fff" />
          </Pressable>
          <View style={styles.scanRow}>
            {(
              [
                ['share-social-outline', 'Share', 'share'],
                ['color-palette-outline', 'Design', 'design'],
                ['scan-outline', 'Scan a code', 'scan'],
                ['stats-chart-outline', 'Insights', 'insights'],
              ] as const
            ).map(([icon, label, to]) => (
              <Pressable
                key={to}
                onPress={() => onScanProfile(to)}
                accessibilityRole="button"
                accessibilityLabel={label}
                style={({ pressed }) => [
                  styles.scanChip,
                  {
                    backgroundColor: c.surfaceRaised,
                    borderColor: c.border,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Ionicons name={icon} size={18} color={c.accent} />
                <Text variant="meta" numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      ) : null}

      {strength && strength.score < 100 && !previewing ? (
        <Animated.View
          entering={FadeInDown.delay(80).duration(350)}
          style={[card, styles.pad]}
          testID="profile-strength"
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={[styles.meter, { borderColor: c.success }]}>
              <Text style={{ fontWeight: '800' }}>{strength.score}%</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="label">Profile strength</Text>
              <Text variant="meta" tone="muted">
                Complete profiles get more visits, follows and connections.
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {strength.missing.slice(0, 4).map((m) => (
              <Pressable
                key={m.label}
                onPress={() => onEdit?.(m.tab)}
                style={[styles.chip, { borderColor: c.border }]}
              >
                <Text variant="meta">+ {m.label}</Text>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      ) : null}

      {showModes ? (
        <View style={{ gap: space.xs }}>
          <IdentityToggle mode={mode} onChange={setMode} looks={p.identity?.looks} />
          {p.isSelf && social ? (
            <Pressable
              onPress={() => setPreview((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ selected: previewing }}
              testID="social-preview"
              style={[
                styles.previewBtn,
                {
                  borderColor: previewing ? c.accent : c.border,
                  backgroundColor: previewing ? alpha(c.accent, 0.14) : c.surfaceRaised,
                },
              ]}
            >
              <Ionicons name="eye-outline" size={16} color={c.text} />
              <Text variant="label">
                {previewing ? 'Exit visitor preview' : 'Preview as visitor'}
              </Text>
            </Pressable>
          ) : null}
          {previewing ? (
            <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
              This is what someone with no tie to you sees on your SocialSphere.
            </Text>
          ) : null}
          <LinearGradient
            colors={lookColors.colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ height: 3, borderRadius: 2 }}
          />
        </View>
      ) : null}

      {!p.limited ? (
        <>
          {!p.bio && !showModes ? (
            <Animated.View entering={FadeInDown.delay(80).duration(350)} style={[card, styles.pad]}>
              <Text variant="heading">✨ About</Text>
              <Text tone="subtle">
                {p.hidden.includes('about')
                  ? `${first} keeps this private.`
                  : p.isSelf
                    ? 'Add a bio so people know what you do.'
                    : 'No bio yet.'}
              </Text>
            </Animated.View>
          ) : null}

          {mode === 'career' && showModes ? (
            <View style={{ gap: space.md }}>
              <LookPattern look={look} />
              <CareerSpaceView
                p={p}
                look={look}
                onEdit={onEdit ? () => onEdit('career') : undefined}
              />
            </View>
          ) : (
            <View style={{ borderRadius: radius.xl, overflow: 'hidden', gap: space.md }}>
              {showModes ? (
                <LinearGradient
                  colors={[alpha(lookColors.colors[0], 0.16), alpha(lookColors.colors[2], 0.04)]}
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
              {showModes ? <LookPattern look={look} /> : null}
              {showModes ? (
                <SocialSphereView p={p} look={look} sphere={sphere} preview={previewing} />
              ) : (
                <ProfileSectionsView p={p} />
              )}
            </View>
          )}

          {rows.length && !previewing ? (
            <Animated.View
              entering={FadeInDown.delay(140).duration(350)}
              style={[card, styles.pad]}
            >
              <Text variant="heading">Contact</Text>
              {rows.map((r) => (
                <Pressable
                  key={r.label}
                  disabled={!r.href}
                  onPress={() => r.href && void openAddress(r.href)}
                  style={styles.row}
                  accessibilityRole={r.href ? 'link' : undefined}
                >
                  <View style={[styles.rowIcon, { backgroundColor: alpha(c.accent, 0.14) }]}>
                    <Ionicons name={r.icon} size={17} color={c.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="meta" tone="muted">
                      {r.label}
                    </Text>
                    <Text tone={r.href ? 'accent' : 'default'}>{r.value}</Text>
                  </View>
                </Pressable>
              ))}
            </Animated.View>
          ) : null}

          <Animated.View entering={FadeInDown.delay(200).duration(350)} style={[card, styles.pad]}>
            <Text variant="heading">
              {social
                ? 'Social Media & Social Handles'
                : 'Professional Networks & External Profiles'}
            </Text>
            {socials.length ? (
              socials.map((x, i) => {
                const href = socialLink(x.network, x.value);
                return (
                  <Pressable
                    key={`${x.network}-${i}`}
                    disabled={!href}
                    onPress={() => href && void openAddress(href)}
                    style={styles.row}
                    accessibilityRole="link"
                    accessibilityLabel={`${SOCIAL_LABELS[x.network].label}: ${x.value}`}
                  >
                    <View style={[styles.rowIcon, { backgroundColor: c.surfaceSunken }]}>
                      <SocialGlyph network={x.network} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="meta" tone="muted">
                        {x.label || SOCIAL_LABELS[x.network].label}
                      </Text>
                      <Text>{x.value}</Text>
                      {x.description ? (
                        <Text variant="meta" tone="subtle">
                          {x.description}
                        </Text>
                      ) : null}
                    </View>
                    {href ? <Ionicons name="open-outline" size={16} color={c.textSubtle} /> : null}
                  </Pressable>
                );
              })
            ) : (
              <Text tone="subtle">
                {p.hidden.includes('socials')
                  ? 'Social accounts are private.'
                  : p.isSelf
                    ? social
                      ? 'Add Instagram, Snapchat, WhatsApp and more.'
                      : 'Add LinkedIn, GitHub, your portfolio and more.'
                    : 'Nothing added here yet.'}
              </Text>
            )}
          </Animated.View>
        </>
      ) : null}
      <ImageViewer
        uri={viewing === 'cover' ? bannerUrl : viewing === 'photo' ? p.avatarUrl : null}
        title={
          viewing === 'cover'
            ? `${p.displayName}’s cover photo`
            : `${p.displayName}’s profile photo`
        }
        round={viewing === 'photo'}
        onClose={() => setViewing(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  previewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  modeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pad: { padding: space.lg, gap: space.sm },
  coverBtn: {
    position: 'absolute',
    right: 10,
    top: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: -60,
    flexWrap: 'wrap',
    gap: space.sm,
  },
  name: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    marginTop: space.sm,
    letterSpacing: -0.4,
  },
  mood: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4, marginTop: space.sm },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  stats: { flexDirection: 'row', gap: 6, marginTop: space.md },
  scanCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: 22,
    overflow: 'hidden',
  },
  scanQr: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanRow: { flexDirection: 'row', gap: space.xs, marginTop: space.sm },
  scanChip: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: space.sm,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statNum: { fontSize: 20, lineHeight: 26, fontWeight: '800' },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: space.md,
    alignItems: 'center',
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: space.md },
  socialBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meter: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  private: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    marginTop: space.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
