import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import {
  BRAND_ICONS,
  SOCIAL_LABELS,
  daysUntilBirthday,
  socialLink,
  type RichProfile,
  type SocialNetwork,
} from '@sampledge/contracts';
import { bannerColors } from '../lib/bannerImage';
import { alpha, radius, space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { ProfileBadges, ProfileSectionsView } from './ProfileSectionsView';
import { Text } from './Text';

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

/**
 * A person's profile: cover photo, photo with mood, name, headline, details, contact and social
 * accounts. Parts withheld by their privacy settings say so.
 */
export function RichProfileView({
  p,
  onEdit,
  onMessage,
  messageBusy,
}: {
  p: RichProfile;
  onEdit?: () => void;
  onMessage?: () => void;
  messageBusy?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const days = p.birthday ? daysUntilBirthday(p.birthday) : null;
  const first = p.displayName.split(' ')[0];
  const rows: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    value: string;
    href?: string;
  }[] = [];
  if (p.title || p.department)
    rows.push({
      icon: 'briefcase-outline',
      label: 'Role',
      value: [p.title, p.department].filter(Boolean).join(' · '),
    });
  if (p.organizationName)
    rows.push({ icon: 'business-outline', label: 'Organization', value: p.organizationName });
  if (p.location) rows.push({ icon: 'location-outline', label: 'Location', value: p.location });
  if (p.birthday)
    rows.push({
      icon: 'gift-outline',
      label: 'Birthday',
      value:
        birthdayText(p.birthday) +
        (days === 0 ? '  🎉 Today!' : days !== null && days <= 7 ? `  · in ${days} days` : ''),
    });
  if (p.email)
    rows.push({ icon: 'mail-outline', label: 'Email', value: p.email, href: `mailto:${p.email}` });
  if (p.phone)
    rows.push({
      icon: 'call-outline',
      label: 'Phone',
      value: p.phone,
      href: `tel:${p.phone.replace(/[^+\d]/g, '')}`,
    });
  if (p.joinedAt)
    rows.push({
      icon: 'calendar-outline',
      label: 'Joined',
      value: new Date(p.joinedAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    });

  const card = [styles.card, { backgroundColor: c.surface, borderColor: c.border }];
  return (
    <View style={{ gap: space.md }}>
      <Animated.View entering={FadeInDown.duration(350)} style={card}>
        <View style={styles.banner} testID="profile-banner">
          {p.bannerUrl ? (
            <Image source={{ uri: p.bannerUrl }} style={StyleSheet.absoluteFill} />
          ) : (
            <LinearGradient
              colors={bannerColors(p.displayName + p.userId)}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          )}
          <LinearGradient
            colors={['transparent', alpha('#000000', 0.35)]}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
          <View style={styles.photoRow}>
            <View>
              <LinearGradient
                colors={[c.accent, c.accentSecondary]}
                style={styles.ring}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <View style={[styles.ringInner, { backgroundColor: c.surface }]}>
                  <Avatar name={p.displayName} uri={p.avatarUrl} size={96} />
                </View>
              </LinearGradient>
              {p.mood ? <MoodBadge emoji={p.mood.emoji} /> : null}
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {onMessage && !p.blockedByMe ? (
                <Button
                  title="Message"
                  icon="chatbubble-ellipses-outline"
                  busy={messageBusy}
                  onPress={onMessage}
                />
              ) : null}
              {onEdit ? (
                <Button title="Edit profile" kind="quiet" icon="create-outline" onPress={onEdit} />
              ) : null}
            </View>
          </View>
          <Text variant="title" style={{ marginTop: space.sm }}>
            {p.displayName}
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
          {p.headline ? (
            <Text style={{ marginTop: space.xs }} testID="profile-headline">
              {p.headline}
            </Text>
          ) : null}
          <ProfileBadges p={p} />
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
                {first} shares their full profile only with some people.
              </Text>
            </View>
          ) : null}
        </View>
      </Animated.View>

      {!p.limited ? (
        <>
          <Animated.View entering={FadeInDown.delay(80).duration(350)} style={[card, styles.pad]}>
            <Text variant="heading">✨ About</Text>
            <Text tone={p.bio ? 'default' : 'subtle'} testID="profile-bio">
              {p.bio ??
                (p.hidden.includes('about')
                  ? `${first} keeps this private.`
                  : p.isSelf
                    ? 'Add a bio so people know what you do.'
                    : 'No bio yet.')}
            </Text>
          </Animated.View>

          <ProfileSectionsView p={p} />

          {rows.length ? (
            <Animated.View
              entering={FadeInDown.delay(140).duration(350)}
              style={[card, styles.pad]}
            >
              {rows.map((r) => (
                <Pressable
                  key={r.label}
                  disabled={!r.href}
                  onPress={() => r.href && void Linking.openURL(r.href)}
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
            <Text variant="heading">Social</Text>
            {p.socials.length ? (
              p.socials.map((s) => {
                const href = socialLink(s.network, s.value);
                return (
                  <Pressable
                    key={s.network}
                    disabled={!href}
                    onPress={() => href && void Linking.openURL(href)}
                    style={styles.row}
                    accessibilityRole="link"
                    accessibilityLabel={`${SOCIAL_LABELS[s.network].label}: ${s.value}`}
                  >
                    <View style={[styles.rowIcon, { backgroundColor: c.surfaceSunken }]}>
                      <SocialGlyph network={s.network} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="meta" tone="muted">
                        {SOCIAL_LABELS[s.network].label}
                      </Text>
                      <Text>{s.value}</Text>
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
                    ? 'Add Instagram, LinkedIn, GitHub and more.'
                    : 'No social accounts added.'}
              </Text>
            )}
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pad: { padding: space.lg, gap: space.sm },
  banner: { height: 140 },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: -52,
    flexWrap: 'wrap',
    gap: space.sm,
  },
  ring: { borderRadius: 999, padding: 3 },
  ringInner: { borderRadius: 999, padding: 3 },
  mood: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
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
