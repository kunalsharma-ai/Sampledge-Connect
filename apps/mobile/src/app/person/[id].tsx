import { chatWith } from '../../lib/appChats';
import { Ionicons } from '@expo/vector-icons';
import { StatusAvatarCard } from '../../components/AvatarStatus';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AccountStatusCard } from '../../components/safety/AccountStatus';
import { Avatar, PersonAvatar } from '../../components/Avatar';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { StatusLine } from '../../components/StatusLine';
import { Text } from '../../components/Text';
import { netErrorText } from '../../components/NetworkBits';
import { useT } from '@sampledge/i18n/react';
import { useMyBlockedIds, useMySafetyActions } from '../../lib/mySafety';
import { zoneLabel } from '../../lib/time';
import { useWorkspace } from '../../state/AppProvider';
import { useConversations, useNow, useProfile, useRichProfile } from '../../state/hooks';
import { RichProfileView } from '../../components/RichProfileView';
import { useInNetwork, useStatusFeed } from '../../state/useNetwork';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { openAddress } from '../../lib/openAddress';
import { LogoLoader } from '../../components/AnimatedLogo';

/** Someone's profile card: photo, role, contact details, local time and a direct message. */
export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const u = useProfile(id);
  const rich = useRichProfile(id);
  const { conversations } = useConversations();
  const now = useNow();
  const inNetwork = useInNetwork();
  const t = useT();
  const blockedIds = useMyBlockedIds();
  const { setBlocked } = useMySafetyActions();
  const [busy, setBusy] = useState(false);
  const statusFeed = useStatusFeed(inNetwork);
  const [error, setError] = useState<string | null>(null);

  if (!u)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: '' }} />
        <LogoLoader color={c.accent} style={{ marginTop: space.xl }} />
      </Screen>
    );

  const self = u.userId === selfId;
  const localTime = (() => {
    if (!u.timeZone) return null;
    try {
      const t = new Date(now).toLocaleTimeString([], {
        timeZone: u.timeZone,
        hour: 'numeric',
        minute: '2-digit',
      });
      return `${t} local time (${zoneLabel(u.timeZone)})`;
    } catch {
      return null;
    }
  })();

  const message = async () => {
    const dm = chatWith(conversations, u.userId);
    if (dm) return router.push({ pathname: '/conversation/[id]', params: { id: dm } });
    setBusy(true);
    setError(null);
    try {
      const cid = await engine.createConversation({ kind: 'dm', memberIds: [u.userId] });
      router.push({ pathname: '/conversation/[id]', params: { id: cid } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  /** Voice or video call: your chat with them (created if needed), then the call. */
  const call = async (media: 'audio' | 'video') => {
    setError(null);
    try {
      const dm = chatWith(conversations, u.userId);
      const cid = dm ?? (await engine.createConversation({ kind: 'dm', memberIds: [u.userId] }));
      const cur = await engine.calls.start(cid, media);
      if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const rows: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    value: string;
    href?: string;
  }[] = [
    ...(u.department
      ? [{ icon: 'business-outline' as const, label: 'Department', value: u.department }]
      : []),
    ...(u.email
      ? [
          {
            icon: 'mail-outline' as const,
            label: 'Email',
            value: u.email,
            href: `mailto:${u.email}`,
          },
        ]
      : []),
    ...(u.phone
      ? [
          {
            icon: 'call-outline' as const,
            label: 'Phone',
            value: u.phone,
            href: `tel:${u.phone.replace(/[^+\d]/g, '')}`,
          },
        ]
      : []),
    ...(localTime ? [{ icon: 'time-outline' as const, label: 'Time', value: localTime }] : []),
  ];

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: '' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}>
        {rich ? (
          <>
            <RichProfileView
              p={rich}
              onEdit={
                self
                  ? (tab) =>
                      router.push(
                        tab ? { pathname: '/profile/edit', params: { tab } } : '/profile/edit',
                      )
                  : undefined
              }
              onEditCover={
                self
                  ? () =>
                      rich.bannerUrl ? router.push('/profile/cover') : router.push('/profile/edit')
                  : undefined
              }
              onMessage={
                self || (rich.handle && !rich.isConnection) ? undefined : () => void message()
              }
              onCall={self ? undefined : (media) => void call(media)}
              onScanProfile={
                self
                  ? (to) =>
                      to === 'scan'
                        ? router.push('/scan-profile/scan')
                        : router.push({ pathname: '/scan-profile', params: { tab: to } })
                  : undefined
              }
              statuses={
                statusFeed.feed
                  ? self
                    ? statusFeed.feed.mine
                    : statusFeed.feed.people.find((x) => x.person.userId === u.userId)?.statuses
                  : undefined
              }
              onOpenStatus={
                inNetwork
                  ? () =>
                      router.push({
                        pathname: '/network/status/[userId]',
                        params: { userId: self ? 'me' : u.userId },
                      })
                  : undefined
              }
              messageBusy={busy}
            />
            <StatusLine status={u.userStatus} schedule={u.dndSchedule} center />
            {!inNetwork && !self ? (
              <Button
                title={blockedIds.has(u.userId) ? t('Unblock') : t('Block')}
                kind="quiet"
                icon="ban-outline"
                onPress={() =>
                  void setBlocked(u.userId, !blockedIds.has(u.userId)).catch((e) =>
                    setError(netErrorText(e)),
                  )
                }
              />
            ) : null}
            {inNetwork && !self ? (
              <Button
                title={rich.blockedByMe ? 'Unblock or report' : 'Block or report'}
                kind="quiet"
                icon="shield-outline"
                onPress={() =>
                  router.push({ pathname: '/network/person/[id]', params: { id: u.userId } })
                }
              />
            ) : null}
            {localTime ? (
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                {localTime}
              </Text>
            ) : null}
            {error ? (
              <Text variant="meta" tone="danger">
                {error}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <View style={styles.hero}>
              <PersonAvatar userId={u.userId} name={u.displayName} size={112} />
              <Text variant="title" style={{ textAlign: 'center' }}>
                {u.displayName}
                {self ? ' (you)' : ''}
              </Text>
              {u.title ? (
                <Text tone="muted" style={{ textAlign: 'center' }}>
                  {u.title}
                </Text>
              ) : null}
              <StatusLine userId={u.userId} status={u.userStatus} schedule={u.dndSchedule} center />
              <StatusAvatarCard userId={u.userId} />
              <AccountStatusCard userId={u.userId} />
            </View>
            {self ? (
              <Button
                title="Edit profile and photo"
                icon="create-outline"
                kind="quiet"
                onPress={() => router.push('/settings/profile')}
              />
            ) : (
              <Button
                title="Message"
                icon="chatbubble-outline"
                busy={busy}
                onPress={() => void message()}
              />
            )}
            {error ? (
              <Text variant="meta" tone="danger">
                {error}
              </Text>
            ) : null}
            {rows.length ? (
              <Glass>
                {rows.map((r, i) => (
                  <Pressable
                    key={r.label}
                    disabled={!r.href}
                    onPress={() => r.href && void openAddress(r.href)}
                    accessibilityRole={r.href ? 'link' : undefined}
                    accessibilityLabel={`${r.label}: ${r.value}`}
                    style={[
                      styles.row,
                      i > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: c.border,
                      },
                    ]}
                  >
                    <Ionicons name={r.icon} size={20} color={c.accent} />
                    <View style={{ flex: 1 }}>
                      <Text variant="meta" tone="muted">
                        {r.label}
                      </Text>
                      <Text tone={r.href ? 'accent' : undefined}>{r.value}</Text>
                    </View>
                  </Pressable>
                ))}
              </Glass>
            ) : null}
            {u.bio ? (
              <View style={{ gap: space.xs }}>
                <Text variant="label" tone="muted">
                  About
                </Text>
                <Text>{u.bio}</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.sm, paddingTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
});
