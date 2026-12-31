import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  NOTIFICATION_CORNER_RADIUS,
  NOTIFICATION_SIZE_SCALE,
  notificationCategoryInfo,
  type NotificationCategory,
  type NotificationLook,
} from '@sampledge/contracts';
import { useTheme } from '../../theme/ThemeProvider';
import { PersonAvatar } from '../Avatar';
import { Text } from '../Text';

/** Icon and colours of each kind (stripe, badge, glow), same as the web. */
export const KIND_META: Record<
  NotificationCategory,
  { icon: keyof typeof Ionicons.glyphMap; from: string; to: string }
> = {
  messages: { icon: 'chatbubble', from: '#10B981', to: '#14B8A6' },
  groups: { icon: 'people', from: '#14B8A6', to: '#06B6D4' },
  mentions: { icon: 'at', from: '#F59E0B', to: '#F97316' },
  calls: { icon: 'call', from: '#22C55E', to: '#059669' },
  missed_calls: { icon: 'call-outline', from: '#F43F5E', to: '#EF4444' },
  connections: { icon: 'person-add', from: '#0EA5E9', to: '#2563EB' },
  support: { icon: 'headset', from: '#0F6B4F', to: '#0EA5A0' },
  community_posts: { icon: 'megaphone', from: '#E11D48', to: '#7C3AED' },
  jobs: { icon: 'briefcase', from: '#2563EB', to: '#14B8A6' },
  followers: { icon: 'person-add-outline', from: '#6366F1', to: '#0EA5E9' },
  reactions: { icon: 'heart', from: '#EC4899', to: '#F43F5E' },
  comments: { icon: 'chatbox-ellipses', from: '#8B5CF6', to: '#A855F7' },
  shares: { icon: 'repeat', from: '#6366F1', to: '#3B82F6' },
  posts: { icon: 'newspaper', from: '#64748B', to: '#334155' },
  stories: { icon: 'sparkles', from: '#F472B6', to: '#F59E0B' },
  meetings: { icon: 'calendar', from: '#3B82F6', to: '#6366F1' },
  work: { icon: 'checkbox', from: '#84CC16', to: '#16A34A' },
  celebrations: { icon: 'gift', from: '#FACC15', to: '#F59E0B' },
  reminders: { icon: 'alarm', from: '#FB923C', to: '#F59E0B' },
  games: { icon: 'game-controller', from: '#D946EF', to: '#7C3AED' },
  loop: { icon: 'infinite', from: '#0EA5E9', to: '#6366F1' },
  online: { icon: 'radio', from: '#34D399', to: '#0EA5E9' },
  publishing: { icon: 'send', from: '#F43F5E', to: '#6366F1' },
  streaks: { icon: 'flame', from: '#F97316', to: '#EF4444' },
  achievements: { icon: 'trophy', from: '#F59E0B', to: '#EAB308' },
  benefits: { icon: 'gift', from: '#7C3AED', to: '#DB2777' },
  benefit_offers: { icon: 'gift', from: '#DB2777', to: '#F59E0B' },
  communities: { icon: 'people-circle', from: '#0D9488', to: '#2563EB' },
  announcements: { icon: 'megaphone', from: '#12825C', to: '#0E6B4B' },
  live: { icon: 'radio', from: '#C2185B', to: '#FF7A59' },
  live_stage: { icon: 'radio', from: '#7A1FA2', to: '#E0245E' },
  live_events: { icon: 'radio', from: '#4527A0', to: '#C2185B' },
  security: { icon: 'shield-half', from: '#F59E0B', to: '#DC2626' },
};

export interface PopupCardData {
  category: NotificationCategory;
  title: string;
  body: string;
  actorId?: string | null;
  count?: number;
  /** Its own icon, colours and name instead of its category's (a Work section). */
  tint?: { icon: keyof typeof Ionicons.glyphMap; from: string; to: string; label: string };
}

const alpha = (hex: string, pct: number) => {
  const a = Math.round((pct / 100) * 255)
    .toString(16)
    .padStart(2, '0');
  return /^#[0-9a-f]{6}$/i.test(hex) ? `${hex}${a}` : hex;
};

export const lookScale = (look: NotificationLook) =>
  (look.size === 'custom' ? look.scale : NOTIFICATION_SIZE_SCALE[look.size]) / 100;

/**
 * One in-app notification drawn the way the person set it up in the Notification studio:
 * style, size, background, transparency, colour, corners, time bar and quick actions.
 */
export function PopupCard({
  data,
  look,
  progress,
  onPress,
  onClose,
  actions = [],
}: {
  data: PopupCardData;
  look: NotificationLook;
  /** 0..1 left on the time bar, or null for none. */
  progress?: number | null;
  onPress?: () => void;
  onClose?: () => void;
  actions?: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void }[];
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const meta = data.tint ?? KIND_META[data.category];
  const from =
    look.accent === 'category' ? meta.from : look.accent === 'theme' ? c.accent : look.accent;
  const to = look.accent === 'category' ? meta.to : from;
  const op = look.opacity;
  const bg =
    look.background === 'gradient'
      ? alpha(from, op)
      : look.background === 'dark'
        ? `rgba(15,23,42,${op / 100})`
        : look.background === 'light'
          ? `rgba(255,255,255,${op / 100})`
          : look.background === 'glass'
            ? alpha(c.surfaceRaised, Math.round(op * 0.75))
            : look.background === 'solid'
              ? alpha(c.surface, op)
              : alpha(c.surfaceRaised, op);
  const onColor =
    look.background === 'gradient' ||
    look.background === 'dark' ||
    (look.background === 'light' ? false : undefined);
  const fg = onColor ? '#fff' : look.background === 'light' ? '#0f172a' : c.text;
  const muted = onColor
    ? 'rgba(255,255,255,0.85)'
    : look.background === 'light'
      ? '#475569'
      : c.textMuted;
  const s = look.style;
  const compact = s === 'compact' || s === 'minimal';
  const scale = lookScale(look);
  const radius = NOTIFICATION_CORNER_RADIUS[look.corners] * scale;
  const avatar = compact ? 26 : s === 'expanded' ? 48 : 38;
  const fs = (n: number) => Math.round(n * scale);
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: bg,
          borderRadius: radius,
          borderColor: onColor ? 'rgba(255,255,255,0.2)' : c.border,
          shadowColor: s === 'floating' ? from : '#000',
          shadowOpacity: s === 'floating' ? 0.55 : 0.2,
          shadowRadius: s === 'floating' ? 22 : 16,
          elevation: s === 'floating' ? 10 : 6,
        },
      ]}
      testID="notification-banner"
    >
      {s === 'modern' ? (
        <View
          style={[
            styles.stripe,
            { backgroundColor: from, borderTopLeftRadius: radius, borderBottomLeftRadius: radius },
          ]}
        />
      ) : null}
      {s === 'expanded' ? (
        <View style={[styles.header, { paddingHorizontal: fs(14), paddingTop: fs(10) }]}>
          <Ionicons name={meta.icon} size={fs(12)} color={onColor ? '#fff' : from} />
          <Text
            style={{
              color: onColor ? '#fff' : from,
              fontSize: fs(11),
              fontWeight: '700',
              letterSpacing: 0.6,
            }}
          >
            {(data.tint?.label ?? notificationCategoryInfo(data.category).name).toUpperCase()}
          </Text>
        </View>
      ) : null}
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${data.title}${data.body ? `: ${data.body}` : ''}`}
        style={[
          styles.row,
          {
            gap: fs(compact ? 8 : 12),
            paddingVertical: fs(compact ? 8 : 12),
            paddingLeft: fs(s === 'modern' ? 16 : 12),
            paddingRight: fs(34),
          },
        ]}
      >
        {s === 'minimal' ? (
          <View style={{ width: fs(9), height: fs(9), borderRadius: 9, backgroundColor: from }} />
        ) : look.showAvatar && data.actorId ? (
          <View>
            <PersonAvatar userId={data.actorId} name={data.title} size={fs(avatar)} />
            {!compact ? (
              <View style={[styles.badge, { backgroundColor: from, borderColor: c.surface }]}>
                <Ionicons name={meta.icon} size={10} color="#fff" />
              </View>
            ) : null}
          </View>
        ) : (
          <View
            style={{
              width: fs(avatar),
              height: fs(avatar),
              borderRadius: fs(avatar),
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: onColor ? 'rgba(255,255,255,0.22)' : from,
            }}
          >
            <Ionicons name={meta.icon} size={fs(compact ? 14 : 18)} color="#fff" />
          </View>
        )}
        <View style={{ flex: 1, gap: 1 }}>
          {compact ? (
            <Text numberOfLines={1} style={{ color: fg, fontSize: fs(13) }}>
              <Text style={{ color: fg, fontWeight: '700', fontSize: fs(13) }}>{data.title}</Text>
              {data.body ? (
                <Text style={{ color: muted, fontSize: fs(13) }}>{` · ${data.body}`}</Text>
              ) : null}
            </Text>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text
                  numberOfLines={1}
                  style={{ color: fg, fontWeight: '700', fontSize: fs(14), flexShrink: 1 }}
                >
                  {data.title}
                </Text>
                {data.count && data.count > 1 ? (
                  <View style={[styles.count, { backgroundColor: from }]} testID="banner-count">
                    <Text style={{ color: '#fff', fontSize: fs(10), fontWeight: '700' }}>
                      {data.count} new
                    </Text>
                  </View>
                ) : null}
              </View>
              {data.body ? (
                <Text
                  numberOfLines={s === 'expanded' ? undefined : 2}
                  style={{ color: muted, fontSize: fs(13), lineHeight: fs(18) }}
                >
                  {data.body}
                </Text>
              ) : null}
            </>
          )}
        </View>
      </Pressable>
      {look.showActions && actions.length && !compact ? (
        <View
          style={[
            styles.actions,
            { paddingLeft: fs(s === 'expanded' ? 14 : 62), paddingBottom: fs(10) },
          ]}
        >
          {actions.map((a) => (
            <Pressable
              key={a.label}
              onPress={a.onPress}
              accessibilityRole="button"
              style={[
                styles.action,
                { borderColor: onColor ? 'rgba(255,255,255,0.35)' : c.border },
              ]}
            >
              <Ionicons name={a.icon} size={12} color={fg} />
              <Text style={{ color: fg, fontSize: fs(12), fontWeight: '600' }}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {onClose ? (
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          style={styles.close}
        >
          <Ionicons name="close" size={16} color={muted} />
        </Pressable>
      ) : null}
      {look.showProgress && progress != null ? (
        <View
          style={[
            styles.progressTrack,
            { borderBottomLeftRadius: radius, borderBottomRightRadius: radius },
          ]}
        >
          <View
            style={{
              height: 3,
              width: `${Math.max(0, Math.min(1, progress)) * 100}%`,
              backgroundColor: to,
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 8 },
  },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center' },
  badge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  count: { borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  actions: { flexDirection: 'row', gap: 6 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  close: { position: 'absolute', right: 8, top: 8 },
  progressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
