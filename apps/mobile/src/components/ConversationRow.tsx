import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  PERSONAL_SPACE_LABEL,
  PERSONAL_SPACE_SUBTITLE,
  type PartnerProduct,
} from '@sampledge/contracts';
import { sideName } from '../lib/appChats';
import { usePartnerApps } from '../state/usePartnerApps';
import { SideTile } from './ChatDock';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { memo, useEffect, useReducer, useRef } from 'react';
import type { LocalConversation } from '../db/store';
import { conversationTitle } from '../state/hooks';
import { space } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { PersonAvatar } from './Avatar';
import { AccountStatusTag } from './safety/AccountStatus';
import { GroupIconView } from './GroupIcon';
import { PersonalSpaceAvatar, Pill } from './ChatSpaces';
import { useProfilePreview } from './ProfilePreviewSheet';
import { alpha } from '../theme/themes';
import { Text } from './Text';
import { UnreadBadge } from './UnreadBadge';

export function relativeTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return 'now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (d.toDateString() === new Date().toDateString())
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (diff < 6 * 86_400_000) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** Keeps "5m" counting while the row itself has nothing new to draw. */
function useRelativeTime(iso: string | null): string {
  const label = relativeTime(iso);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const counting = label === 'now' || /^\d+m$/.test(label);
  useEffect(() => {
    if (!counting) return;
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, [counting]);
  return label;
}

type RowProps = Parameters<typeof ConversationRowImpl>[0];
/**
 * Drawn again only when what it shows changed. Handlers are left out on purpose: give it ones that
 * look up the current screen when pressed, not ones that remember an old one.
 */
const HANDLERS = new Set(['onOpen', 'onLongPress', 'onToggleSelect', 'onSwipe']);
export const ConversationRow = memo(ConversationRowImpl, (a: RowProps, b: RowProps) =>
  (Object.keys({ ...a, ...b }) as (keyof RowProps)[]).every((k) =>
    HANDLERS.has(k)
      ? !a[k] === !b[k]
      : Object.is(a[k], b[k]) || (k === 'flame' && JSON.stringify(a[k]) === JSON.stringify(b[k])),
  ),
);

function ConversationRowImpl({
  c,
  nameOf,
  typing,
  selfId,
  onLongPress,
  selecting = false,
  selected = false,
  onToggleSelect,
  onSwipe,
  origin,
  onOpen,
  flame,
  whoIs = null,
  app = null,
}: {
  /** The Samp app its newest chat belongs to (docs/app-chats.md). */
  app?: PartnerProduct | null;
  c: LocalConversation;
  /**
   * Another chat has the same name (two different people): who this one is, e.g. "@om_p ·
   * Designer" or "Sales lead · Your organization". docs/unified-app.md
   */
  whoIs?: string | null;
  /** Friend streak with this person (1:1 chats): 🔥 days, ⏳ when today still needs a message. */
  flame?: { days: number; atRisk: boolean };
  /** Internal (your organization), External (outside it), or a group: shown as a small label. */
  origin?: 'internal' | 'external' | 'group' | null;
  /** Opens the chat somewhere else (a chat of your other account). */
  onOpen?: () => void;
  nameOf: (id: string) => string;
  /** "Typing…" (or recording, uploading) in place of the last message. */
  typing?: string;
  selfId: string;
  /** Opens the chat's menu (archive, favourite, select). */
  onLongPress?: () => void;
  /** Multi-select mode: a tap ticks the row instead of opening it. */
  selecting?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  /** Swipe left to archive or restore; right for read / unread and (un)favourite. */
  onSwipe?: (action: 'archive' | 'favourite' | 'read') => void;
}) {
  const { theme } = useTheme();
  usePartnerApps();
  const { preview } = useProfilePreview();
  const personal = c.kind === 'personal';
  const when = useRelativeTime(c.lastMessageAt);
  const title = conversationTitle(c, nameOf, selfId);
  const isChannel = c.kind.startsWith('channel');
  const swipe = useRef<SwipeableMethods>(null);
  const swipeable = !!onSwipe && !selecting && Platform.OS !== 'web';
  // New messages or marked unread by you (docs/read-unread.md): bold, tinted row.
  const isUnread = c.unread > 0 || !!c.myView?.myMarkedUnreadAt;
  const row = (
    <Pressable
      onPress={() =>
        selecting
          ? onToggleSelect?.()
          : onOpen
            ? onOpen()
            : router.push({ pathname: '/conversation/[id]', params: { id: c.conversationId } })
      }
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [
        styles.row,
        // Solid only where the row slides over its swipe actions.
        swipeable && { backgroundColor: theme.colors.background },
        isUnread && { backgroundColor: alpha(theme.colors.accent, 0.06) },
        selected && { backgroundColor: alpha(theme.colors.accent, 0.12) },
        pressed && { backgroundColor: theme.colors.surfaceSunken },
      ]}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      aria-checked={selecting ? selected : undefined}
      accessibilityHint={
        onLongPress ? 'Double tap and hold for read, archive, favourite and select' : undefined
      }
      accessibilityLabel={`${title}${app ? `, ${sideName(app)}` : ''}${c.myFavourite ? ', favourite' : ''}${c.myArchived ? ', archived' : ''}${c.unread ? `, ${c.unread} unread` : c.myView?.myMarkedUnreadAt ? ', marked unread' : ''}${c.pending ? `, ${c.pending} queued` : ''}`}
    >
      {selecting ? (
        <Ionicons
          name={selected ? 'checkmark-circle' : 'ellipse-outline'}
          size={24}
          color={selected ? theme.colors.accent : theme.colors.textSubtle}
        />
      ) : null}
      {personal ? (
        <PersonalSpaceAvatar />
      ) : c.kind === 'dm' ? (
        <Pressable
          // A chat of your other account: this account can't read their profile, so open the chat.
          onPress={
            selecting
              ? undefined
              : (onOpen ?? (() => preview(c.memberIds.find((m) => m !== selfId) ?? selfId)))
          }
          disabled={selecting}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={onOpen ? `${title}, open chat` : `${title}, open profile`}
          testID="row-avatar"
        >
          <PersonAvatar userId={c.memberIds.find((m) => m !== selfId) ?? selfId} name={title} />
          {app ? (
            <View
              pointerEvents="none"
              testID={`row-app-${app}`}
              style={[styles.app, { borderColor: theme.colors.background }]}
            >
              <SideTile side={app} size={18} />
            </View>
          ) : null}
        </Pressable>
      ) : (
        <GroupIconView icon={c.group?.icon} name={title} kind={c.kind} />
      )}
      <View style={styles.body}>
        <View style={styles.line}>
          <View style={styles.titleWrap}>
            <Text
              variant={isUnread ? 'heading' : 'bodyStrong'}
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              {title}
            </Text>
            {c.kind === 'dm' ? (
              <AccountStatusTag userId={c.memberIds.find((m) => m !== selfId)} />
            ) : null}
            {flame && flame.days > 0 ? (
              <Text
                variant="meta"
                testID="chat-flame"
                accessibilityLabel={
                  flame.atRisk
                    ? `${flame.days} day streak, message today to keep it`
                    : `${flame.days} day streak`
                }
                style={{ fontWeight: '700' }}
              >
                {flame.atRisk ? '⏳' : '🔥'}
                {flame.days}
              </Text>
            ) : null}
            {c.myPinned ? (
              <Ionicons
                name="pin"
                size={12}
                color={theme.colors.accent}
                accessibilityLabel="Pinned"
              />
            ) : null}
            {c.myFavourite ? <Ionicons name="star" size={12} color={theme.colors.warning} /> : null}
            {c.kind === 'channel_private' ? (
              <Ionicons name="lock-closed" size={12} color={theme.colors.textSubtle} />
            ) : null}
            {c.notifyLevel !== 'all' ? (
              <Ionicons
                name={c.notifyLevel === 'none' ? 'notifications-off' : 'at'}
                size={13}
                color={theme.colors.textSubtle}
                accessibilityLabel={c.notifyLevel === 'none' ? 'Muted' : 'Mentions only'}
              />
            ) : null}
          </View>
          {whoIs ? (
            <Text
              variant="meta"
              tone="subtle"
              numberOfLines={1}
              testID="chat-who-is"
              style={{ flexShrink: 2 }}
            >
              {whoIs}
            </Text>
          ) : null}
          <Text variant="meta" tone={c.unread ? 'accent' : 'subtle'}>
            {when}
          </Text>
        </View>
        <View style={styles.line}>
          {personal ? <Pill text={PERSONAL_SPACE_LABEL} icon="lock-closed" /> : null}
          {origin ? <OriginPill origin={origin} /> : null}
          {typing ? (
            <Text
              variant="label"
              tone="accent"
              numberOfLines={1}
              style={{ flex: 1 }}
              testID="row-typing"
            >
              {typing}
            </Text>
          ) : (
            <Text
              variant="label"
              tone={isUnread ? 'default' : 'muted'}
              numberOfLines={1}
              style={[{ flex: 1 }, isUnread && { fontWeight: '600' }]}
            >
              {app ? (
                <Text variant="label" style={{ fontWeight: '700' }}>
                  {sideName(app)} ·{' '}
                </Text>
              ) : null}
              {c.pending ? `${c.pending} queued · ` : ''}
              {c.lastPreview || c.topic || (personal ? PERSONAL_SPACE_SUBTITLE : 'No messages yet')}
            </Text>
          )}
          {!c.unread && c.myView?.myMarkedUnreadAt ? (
            <View
              accessibilityLabel="Marked unread by you"
              testID="marked-unread"
              style={{
                width: 12,
                height: 12,
                borderRadius: 6,
                backgroundColor: theme.colors.accent,
                borderWidth: 2,
                borderColor: alpha(theme.colors.accent, 0.35),
              }}
            />
          ) : (
            <UnreadBadge count={c.unread} />
          )}
        </View>
      </View>
    </Pressable>
  );
  if (!swipeable || !onSwipe) return row;
  const action = (kind: 'archive' | 'favourite' | 'read') => {
    const archive = kind === 'archive';
    const read = kind === 'read';
    const color = archive
      ? theme.colors.accent
      : read
        ? theme.colors.accentSecondary
        : theme.colors.warning;
    const label = read
      ? isUnread
        ? 'Read'
        : 'Unread'
      : archive
        ? c.myArchived
          ? 'Unarchive'
          : 'Archive'
        : c.myFavourite
          ? 'Unfavourite'
          : 'Favourite';
    return (
      <Pressable
        onPress={() => {
          swipe.current?.close();
          onSwipe(kind);
        }}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.swipeAction, { backgroundColor: color }]}
      >
        <Ionicons
          name={
            read
              ? isUnread
                ? 'mail-open-outline'
                : 'mail-unread-outline'
              : archive
                ? c.myArchived
                  ? 'arrow-undo-outline'
                  : 'archive-outline'
                : c.myFavourite
                  ? 'star-outline'
                  : 'star'
          }
          size={22}
          color={theme.colors.onAccent}
        />
        <Text variant="meta" style={{ color: theme.colors.onAccent }}>
          {label}
        </Text>
      </Pressable>
    );
  };
  return (
    <Swipeable
      ref={swipe}
      friction={2}
      rightThreshold={48}
      leftThreshold={48}
      renderRightActions={personal ? undefined : () => action('archive')}
      renderLeftActions={() => (
        <View style={{ flexDirection: 'row' }}>
          {personal ? null : action('read')}
          {action('favourite')}
        </View>
      )}
    >
      {row}
    </Swipeable>
  );
}

/**
 * External / Group label on a chat row (one inbox for both accounts). Chats with people
 * in your own organization carry no label at all (Kunal 2026-12-18).
 */
export function OriginPill({ origin }: { origin: 'internal' | 'external' | 'group' }) {
  const { theme } = useTheme();
  if (origin === 'internal') return null;
  const color = origin === 'external' ? theme.colors.warning : theme.colors.textSubtle;
  return (
    <View
      style={[styles.origin, { backgroundColor: alpha(color, 0.14) }]}
      testID={`origin-${origin}`}
    >
      <Text variant="meta" style={{ color, fontSize: 10, fontWeight: '700' }}>
        {origin === 'external' ? 'External' : 'Group'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { position: 'absolute', left: -6, bottom: -4, borderRadius: 8, borderWidth: 2 },
  origin: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  body: { flex: 1, gap: 3 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 },
  swipeAction: { width: 88, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
