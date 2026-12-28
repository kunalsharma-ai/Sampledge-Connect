import { Ionicons } from '@expo/vector-icons';
import {
  COVER_ASPECT,
  DEFAULT_COVER_FRAMING,
  LEGACY_COVER_SIZE,
  SOCIAL_LABELS,
  socialLink,
  type PublicCard,
  type QrFill,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Avatar } from '../Avatar';
import { Glass } from '../Glass';
import { FramedImage } from '../profile/ProfileCover';
import { Text } from '../Text';
import { openAddress } from '../../lib/openAddress';

const fillColors = (f: QrFill): [string, string] => [f.colors[0], f.colors[1]];

/** The profile people see after scanning: banner (their card colours when no cover), photo, details. */
export function CardProfile({ card, actions }: { card: PublicCard; actions?: ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const role = card.headline ?? card.title;
  const open = (url: string) => void openAddress(url).catch(() => undefined);
  return (
    <Glass>
      <View style={styles.banner}>
        {card.bannerUrl ? (
          <FramedImage
            uri={card.bannerUrl}
            framing={card.bannerFraming ?? { ...DEFAULT_COVER_FRAMING, ...LEGACY_COVER_SIZE }}
            size={card.bannerFraming ?? LEGACY_COVER_SIZE}
          />
        ) : (
          <LinearGradient
            colors={fillColors(card.design.canvas)}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}
      </View>
      <View style={{ padding: space.lg, paddingTop: 0, gap: space.sm }}>
        <View style={styles.headRow}>
          <View style={[styles.avatarRing, { borderColor: c.surface, backgroundColor: c.surface }]}>
            <Avatar name={card.displayName} size={84} uri={card.avatarUrl} />
            {card.mood ? (
              <View style={[styles.mood, { backgroundColor: c.surface, borderColor: c.surface }]}>
                <Text style={{ fontSize: 16 }}>{card.mood.emoji}</Text>
              </View>
            ) : null}
          </View>
          <View
            style={[
              styles.kind,
              { backgroundColor: alpha(c.accent, 0.14), borderColor: alpha(c.accent, 0.3) },
            ]}
          >
            <Text variant="meta" tone="accent">
              {card.kind === 'work' ? 'Work profile' : 'Personal profile'}
            </Text>
          </View>
        </View>
        <View>
          <Text variant="title">{card.displayName}</Text>
          {card.handle ? (
            <Text variant="meta" tone="subtle">
              @{card.handle}
            </Text>
          ) : null}
          {role ? (
            <Text variant="body" tone="muted" style={{ marginTop: 2 }}>
              {role}
            </Text>
          ) : null}
        </View>
        {card.organizationName || card.location ? (
          <View style={styles.wrap}>
            {card.organizationName ? (
              <Meta icon="business-outline" text={card.organizationName} />
            ) : null}
            {card.location ? <Meta icon="location-outline" text={card.location} /> : null}
          </View>
        ) : null}
        {card.bio ? (
          <Text variant="body" tone="muted">
            {card.bio}
          </Text>
        ) : null}
        {actions ? <View style={[styles.wrap, { marginTop: space.xs }]}>{actions}</View> : null}
        {card.email || card.phone ? (
          <View style={{ gap: space.sm, marginTop: space.xs }}>
            {card.email ? (
              <ContactRow
                icon="mail-outline"
                text={card.email}
                onPress={() => open(`mailto:${card.email}`)}
              />
            ) : null}
            {card.phone ? (
              <ContactRow
                icon="call-outline"
                text={card.phone}
                onPress={() => open(`tel:${card.phone!.replace(/\s+/g, '')}`)}
              />
            ) : null}
          </View>
        ) : null}
        {card.socials.length ? (
          <View style={[styles.wrap, { marginTop: space.xs }]}>
            {card.socials.map((s) => {
              const url = socialLink(s.network, s.value);
              return (
                <Pressable
                  key={`${s.network}:${s.value}`}
                  onPress={url ? () => open(url) : undefined}
                  accessibilityRole="link"
                  style={[styles.chip, { backgroundColor: alpha(c.text, 0.06) }]}
                >
                  <Text variant="label">{SOCIAL_LABELS[s.network]?.label ?? s.network}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    </Glass>
  );
}

function Meta({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name={icon} size={14} color={theme.colors.textSubtle} />
      <Text variant="meta" tone="muted">
        {text}
      </Text>
    </View>
  );
}

function ContactRow({
  icon,
  text,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      style={({ pressed }) => [
        styles.contact,
        { borderColor: c.border, backgroundColor: alpha(c.text, pressed ? 0.08 : 0.03) },
      ]}
    >
      <Ionicons name={icon} size={16} color={c.accent} />
      <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
        {text}
      </Text>
    </Pressable>
  );
}

/** A pill action for under the profile (Save contact, Connect, Message...). */
export function CardAction({
  icon,
  label,
  onPress,
  primary,
  busy,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  primary?: boolean;
  busy?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.action,
        primary
          ? { backgroundColor: c.accent }
          : { backgroundColor: alpha(c.text, 0.06), borderColor: c.border, borderWidth: 1 },
        { opacity: busy ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      <Ionicons name={icon} size={16} color={primary ? c.onAccent : c.text} />
      <Text variant="label" tone={primary ? 'onAccent' : 'default'}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    aspectRatio: COVER_ASPECT,
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#0b1220',
  },
  headRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  avatarRing: { marginTop: -44, borderWidth: 4, borderRadius: 999 },
  mood: {
    position: 'absolute',
    right: -4,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kind: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderWidth: StyleSheet.hairlineWidth,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  contact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
});
