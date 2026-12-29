import { Ionicons } from '@expo/vector-icons';
import type {
  DiscoverCard,
  MutualConnectionsPage,
  NetworkPerson,
  PersonWithRelationship,
  Relationship,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useWorkspace } from '../../state/AppProvider';
import { useNet } from '../../state/useNetwork';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { PersonAvatar } from '../Avatar';
import { SmallButton, netErrorText } from '../NetworkBits';
import { ProfileCover } from '../profile/ProfileCover';
import { Text } from '../Text';
import { BottomSheet, MainAction } from './Connect';
import { LogoLoader } from '../AnimatedLogo';

const openPerson = (id: string) =>
  router.push({ pathname: '/network/person/[id]', params: { id } });

/** What somebody wrote about themselves, else what they do as far as they show it. */
export function headlineOf(p: NetworkPerson, card?: DiscoverCard | null): string | null {
  if (p.headline?.trim()) return p.headline.trim();
  return [card?.title, card?.company].filter(Boolean).join(' at ') || null;
}

/** A person as a card: cover, photo, name, headline, what you share, and one button. */
export function PersonTile({
  person,
  relation,
  card,
  reason,
  width,
  onDismiss,
}: {
  person: NetworkPerson;
  relation: Relationship;
  card?: DiscoverCard | null;
  /** Why they are suggested. */
  reason?: string;
  width?: number;
  onDismiss?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const headline = headlineOf(person, card);
  const tags = [...(card?.interests ?? []), ...(card?.skills ?? [])].slice(0, 2);
  const mutual = relation.mutualConnections;
  const line = reason
    ? reason
    : mutual
      ? `${mutual} mutual connection${mutual === 1 ? '' : 's'}`
      : (card?.location ?? tags.join(' · '));
  return (
    <View
      style={[
        styles.tile,
        { backgroundColor: c.surface, borderColor: c.border },
        width ? { width } : { flex: 1 },
      ]}
      testID="person-tile"
    >
      <PressableScale
        onPress={() => openPerson(person.userId)}
        accessibilityRole="button"
        accessibilityLabel={`${person.displayName}${headline ? `, ${headline}` : ''}`}
        style={{ alignItems: 'center' }}
      >
        <ProfileCover
          uri={card?.coverUrl ?? null}
          framing={card?.coverFraming}
          seed={person.displayName + person.userId}
          testID="tile-cover"
        />
        <View style={[styles.photo, { backgroundColor: c.surface }]}>
          <PersonAvatar
            userId={person.userId}
            name={person.displayName}
            uri={person.avatarUrl}
            size={64}
          />
        </View>
        <View style={styles.words}>
          <Text variant="bodyStrong" numberOfLines={1} style={styles.center}>
            {person.displayName}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={2} style={[styles.center, styles.two]}>
            {headline ?? `@${person.handle}`}
          </Text>
          <Text variant="meta" tone="subtle" numberOfLines={1} style={styles.center}>
            {line || ' '}
          </Text>
        </View>
      </PressableScale>
      <View style={styles.action}>
        <MainAction person={person} relation={relation} />
      </View>
      {onDismiss ? (
        <Pressable
          onPress={onDismiss}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Not interested in ${person.displayName}`}
          style={[styles.dismiss, { backgroundColor: alpha('#000000', 0.45) }]}
        >
          <Ionicons name="close" size={14} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A person on one line, for lists of people you know. */
export function PersonItem({
  person,
  detail,
  children,
  divider,
  onPress,
}: {
  person: NetworkPerson;
  detail?: string | null;
  children?: ReactNode;
  divider?: boolean;
  onPress?: () => void;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.item,
        divider && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.border,
        },
      ]}
      testID="person-item"
    >
      <Pressable
        onPress={onPress ?? (() => openPerson(person.userId))}
        accessibilityRole="button"
        accessibilityLabel={person.displayName}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md }}
      >
        <PersonAvatar
          userId={person.userId}
          name={person.displayName}
          uri={person.avatarUrl}
          size={48}
        />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {person.displayName}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {detail || headlineOf(person) || `@${person.handle}`}
          </Text>
        </View>
      </Pressable>
      {children ? <View style={styles.itemActions}>{children}</View> : null}
    </View>
  );
}

/** "3 mutual connections": opens who they are. Only shown where both people allow it. */
export function MutualButton({ person, count }: { person: NetworkPerson; count: number }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  if (!count) return null;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        testID="mutual-button"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
      >
        <Ionicons name="people-outline" size={16} color={theme.colors.accent} />
        <Text variant="label" tone="accent">
          {count} mutual connection{count === 1 ? '' : 's'}
        </Text>
      </Pressable>
      {open ? <MutualSheet person={person} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function MutualSheet({ person, onClose }: { person: NetworkPerson; onClose: () => void }) {
  const { engine } = useWorkspace();
  const base = `/v1/network/people/${person.userId}/mutual`;
  const first = useNet<MutualConnectionsPage>(base);
  const [more, setMore] = useState<PersonWithRelationship[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (first.data) {
      setCursor(first.data.nextCursor);
      setMore([]);
    }
  }, [first.data]);
  const load = useCallback(async () => {
    if (!cursor || busy) return;
    setBusy(true);
    try {
      const r = await engine.netPage<MutualConnectionsPage>(
        `${base}?cursor=${encodeURIComponent(cursor)}`,
      );
      setMore((m) => [...m, ...r.items]);
      setCursor(r.nextCursor);
    } catch (e) {
      setError(netErrorText(e));
    } finally {
      setBusy(false);
    }
  }, [base, busy, cursor, engine]);
  const items = [...(first.data?.items ?? []), ...more];
  return (
    <BottomSheet
      title="Mutual connections"
      hint={`People you and ${person.displayName} both know`}
      onClose={onClose}
    >
      {first.loading ? (
        <LogoLoader style={{ margin: space.xl }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(x) => x.person.userId}
          style={{ flexGrow: 0 }}
          onEndReached={() => void load()}
          renderItem={({ item, index }) => (
            <PersonItem
              person={item.person}
              divider={index > 0}
              onPress={() => {
                onClose();
                openPerson(item.person.userId);
              }}
            >
              <SmallButton
                title="View"
                accessibilityLabel={`View ${item.person.displayName}`}
                onPress={() => {
                  onClose();
                  openPerson(item.person.userId);
                }}
              />
            </PersonItem>
          )}
          ListEmptyComponent={
            <Text tone="muted" style={{ padding: space.lg, textAlign: 'center' }}>
              Nobody to show here.
            </Text>
          }
          ListFooterComponent={
            error ? (
              <Text variant="meta" tone="danger">
                {error}
              </Text>
            ) : busy ? (
              <ActivityIndicator />
            ) : undefined
          }
        />
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  photo: { marginTop: -32, borderRadius: 40, padding: 3 },
  words: { alignSelf: 'stretch', paddingHorizontal: 10, paddingTop: 6, gap: 1 },
  center: { textAlign: 'center' },
  two: { minHeight: 32 },
  action: { padding: 10, paddingTop: 8 },
  dismiss: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  itemActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
