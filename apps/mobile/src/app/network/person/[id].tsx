import { StatusLine } from '../../../components/StatusLine';
import {
  REPORT_REASONS,
  uuidv7,
  type ConnectionRequest,
  type NetworkProfile,
  type Relationship,
} from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { PersonAvatar } from '../../../components/Avatar';
import { FlairChip, FrameRing } from '../../../components/streaks/Locker';
import { usePublicStreaks } from '../../../lib/streaks';
import { Button } from '../../../components/Button';
import { Chips } from '../../../components/Chips';
import { Glass } from '../../../components/Glass';
import { Empty, Field, QueuedTag } from '../../../components/NetworkBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { pendingFor, personLine, withPendingRelationship } from '../../../lib/network';
import { confirmThen } from '../../../lib/confirm';
import type { NetworkScope } from '../../../lib/networkSpace';
import { useWorkspace } from '../../../state/AppProvider';
import { useNet, useNetPending, useStatusFeed } from '../../../state/useNetwork';
import { shareLink } from '../../../lib/shareLink';
import { useRichProfile } from '../../../state/hooks';
import { MainAction } from '../../../components/network/Connect';
import { MutualButton } from '../../../components/network/PersonCard';
import { RichProfileView } from '../../../components/RichProfileView';
import { ProfilePosts } from '../../../components/posts/ProfilePosts';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { LogoLoader } from '../../../components/AnimatedLogo';

const REASON_LABEL: Record<(typeof REPORT_REASONS)[number], string> = {
  spam: 'Spam',
  harassment: 'Harassment',
  impersonation: 'Impersonation',
  inappropriate: 'Inappropriate',
  other: 'Something else',
};

/** Someone in SampConnect Network: connect, follow, message, block or report. */
export default function NetworkPerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const streaks = usePublicStreaks(id ?? null);
  const { engine } = useWorkspace();
  const { theme } = useTheme();
  const { data, loading } = useNet<{ profile: NetworkProfile; relationship: Relationship }>(
    `/v1/network/people/${id}`,
  );
  const requests = useNet<{ incoming: ConnectionRequest[]; outgoing: ConnectionRequest[] }>(
    '/v1/network/requests',
  );
  const pending = useNetPending();
  const rich = useRichProfile(id);
  const statusFeed = useStatusFeed();
  const [panel, setPanel] = useState<'report' | null>(null);
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number]>('spam');
  const [details, setDetails] = useState('');
  const [reported, setReported] = useState(false);
  const [alsoBlock, setAlsoBlock] = useState(false);

  const requestsById = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of [...(requests.data?.incoming ?? []), ...(requests.data?.outgoing ?? [])])
      m.set(r.requestId, r.person.userId);
    return m;
  }, [requests.data]);

  if (!data)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: '' }} />
        {loading ? (
          <LogoLoader style={{ marginTop: space.xl }} />
        ) : (
          <Empty
            icon="person-outline"
            title="Profile not available"
            body="Open it again once you’re online, or they may have blocked you."
          />
        )}
      </Screen>
    );

  const p = data.profile;
  const r = withPendingRelationship(p.userId, data.relationship, pending, requestsById);
  const incoming = requests.data?.incoming.find((x) => x.person.userId === p.userId);
  const act = (
    method: 'POST' | 'PUT' | 'DELETE',
    path: string,
    label: string,
    scopes: NetworkScope[],
    body?: unknown,
  ) => void engine.netAct({ method, path, label, scopes, ...(body ? { body } : {}) });

  const confirm = (title: string, text: string, go: () => void) =>
    confirmThen(title, text, title.split(' ')[0]!, go);

  const follows = r.following || r.followRequested;
  const buttons = r.blocked ? null : (
    <>
      <MainAction
        person={p}
        relation={{ ...r, requestId: r.requestId ?? incoming?.requestId ?? null }}
        ask
        wide
      />
      {r.connection === 'incoming' && (r.requestId ?? incoming?.requestId) ? (
        <Button
          title="Decline"
          kind="quiet"
          onPress={() =>
            act(
              'POST',
              `/v1/network/requests/${r.requestId ?? incoming!.requestId}/respond`,
              `Declining ${p.displayName}`,
              ['requests'],
              { clientActionId: uuidv7(), accept: false },
            )
          }
        />
      ) : null}
      {r.canFollow || follows ? (
        <Button
          title={r.following ? 'Following' : r.followRequested ? 'Requested' : 'Follow'}
          kind="quiet"
          accessibilityLabel={`${follows ? 'Unfollow' : 'Follow'} ${p.displayName}`}
          onPress={() =>
            act(
              follows ? 'DELETE' : 'PUT',
              `/v1/network/follows/user/${p.userId}`,
              `${follows ? 'Unfollowing' : 'Following'} ${p.displayName}`,
              ['follows'],
            )
          }
        />
      ) : null}
      {pendingFor(p.userId, pending) ? <QueuedTag /> : null}
    </>
  );
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: '' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
      >
        {rich ? (
          <>
            <RichProfileView
              p={rich}
              statuses={statusFeed.feed?.people.find((x) => x.person.userId === p.userId)?.statuses}
              onOpenStatus={() =>
                router.push({ pathname: '/network/status/[userId]', params: { userId: p.userId } })
              }
              onShare={
                p.publicUrl
                  ? () => void shareLink(p.publicUrl!, `${p.displayName} on SampConnect`)
                  : undefined
              }
              mutual={<MutualButton person={p} count={r.mutualConnections ?? 0} />}
              actions={buttons}
            />
          </>
        ) : (
          <>
            <View style={styles.hero}>
              <FrameRing id={streaks?.frame} size={104}>
                <PersonAvatar userId={p.userId} name={p.displayName} uri={p.avatarUrl} size={104} />
              </FrameRing>
              <Text variant="title" style={{ textAlign: 'center' }}>
                {p.displayName}
              </Text>
              <FlairChip id={streaks?.flair} />
              <StatusLine userId={p.userId} status={null} schedule={null} center />
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {personLine(p)}
              </Text>
              {p.headline ? <Text style={{ textAlign: 'center' }}>{p.headline}</Text> : null}
              <MutualButton person={p} count={r.mutualConnections ?? 0} />
            </View>

            {p.bio ? (
              <Glass style={{ padding: space.lg }}>
                <Text>{p.bio}</Text>
              </Glass>
            ) : null}
          </>
        )}

        {r.connection === 'incoming' && incoming?.message ? (
          <Glass style={{ padding: space.lg, gap: space.xs }}>
            <Text variant="meta" tone="muted">
              {p.displayName.split(' ')[0]} wrote with their request
            </Text>
            <Text>{incoming.message}</Text>
          </Glass>
        ) : null}
        {rich ? null : <View style={{ flexDirection: 'row', gap: space.sm }}>{buttons}</View>}

        <Glass>
          {r.connection === 'connected' ? (
            <>
              <Row
                divider
                title={`Move to ${r.circle === 'business' ? 'Friends' : 'Business'}`}
                onPress={() =>
                  act(
                    'PUT',
                    `/v1/network/connections/${p.userId}/circle`,
                    `Moving ${p.displayName}`,
                    ['connections'],
                    {
                      clientActionId: uuidv7(),
                      circle: r.circle === 'business' ? 'friends' : 'business',
                    },
                  )
                }
              />
              <Row
                divider
                danger
                title="Remove connection"
                onPress={() =>
                  confirm(
                    'Remove connection?',
                    `You and ${p.displayName} won’t be able to message each other until you connect again.`,
                    () =>
                      act(
                        'DELETE',
                        `/v1/network/connections/${p.userId}`,
                        `Removing ${p.displayName}`,
                        ['connections'],
                      ),
                  )
                }
              />
            </>
          ) : null}
          <Row
            divider
            danger={!r.blocked}
            title={r.blocked ? 'Unblock' : 'Block'}
            hint={r.blocked ? undefined : 'Hides you from each other and removes the connection.'}
            onPress={() =>
              r.blocked
                ? act('DELETE', `/v1/network/blocks/${p.userId}`, `Unblocking ${p.displayName}`, [
                    'blocks',
                  ])
                : confirm(
                    `Block ${p.displayName}?`,
                    'They won’t find you, message you or see your updates. You can unblock later.',
                    () =>
                      act('PUT', `/v1/network/blocks/${p.userId}`, `Blocking ${p.displayName}`, [
                        'blocks',
                        'connections',
                      ]),
                  )
            }
          />
          <Row
            divider
            danger
            title={reported ? 'Reported' : 'Report'}
            onPress={() => setPanel(panel === 'report' ? null : 'report')}
          />
        </Glass>

        {panel === 'report' ? (
          <Glass style={{ padding: space.lg, gap: space.md }}>
            <Text variant="heading">Report {p.displayName}</Text>
            <Text variant="meta" tone="muted">
              Reports are kept for review. {p.displayName} isn’t told who reported them.
            </Text>
            <Chips
              label="Reason"
              options={REPORT_REASONS.map((k) => ({ key: k, label: REASON_LABEL[k] }))}
              selected={[reason]}
              onToggle={setReason}
            />
            <Field
              label="Details (optional)"
              value={details}
              onChangeText={setDetails}
              maxLength={1000}
              multiline
            />
            {!r.blocked ? (
              <Pressable
                onPress={() => setAlsoBlock(!alsoBlock)}
                accessibilityRole="checkbox"
                aria-checked={alsoBlock}
                accessibilityState={{ checked: alsoBlock }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
                testID="report-also-block"
              >
                <Ionicons
                  name={alsoBlock ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={theme.colors.danger}
                />
                <Text>Also block {p.displayName.split(' ')[0]}</Text>
              </Pressable>
            ) : null}
            <Button
              title={alsoBlock && !r.blocked ? 'Report and block' : 'Send report'}
              kind="danger"
              onPress={() => {
                const block = alsoBlock && !r.blocked;
                act(
                  'POST',
                  '/v1/network/reports',
                  `Report about ${p.displayName}`,
                  block ? ['blocks', 'connections'] : [],
                  {
                    clientActionId: uuidv7(),
                    targetType: 'user',
                    targetId: p.userId,
                    reason,
                    details: details.trim(),
                    block,
                  },
                );
                setAlsoBlock(false);
                setPanel(null);
                setDetails('');
                setReported(true);
              }}
            />
          </Glass>
        ) : null}
        {rich && !rich.blockedByMe && !rich.limited ? <ProfilePosts userId={p.userId} /> : null}
      </ScrollView>
    </Screen>
  );
}

function Row({
  title,
  hint,
  onPress,
  danger,
  divider,
}: {
  title: string;
  hint?: string;
  onPress: () => void;
  danger?: boolean;
  divider?: boolean;
}) {
  return (
    <View style={divider ? styles.divider : undefined}>
      <Button
        title={title}
        kind={danger ? 'danger' : 'quiet'}
        onPress={onPress}
        style={styles.rowButton}
      />
      {hint ? (
        <Text variant="meta" tone="subtle" style={styles.hint}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.sm, paddingTop: space.md },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  divider: {},
  rowButton: { margin: space.sm, marginBottom: 0 },
  hint: { paddingHorizontal: space.lg, paddingTop: 4, paddingBottom: space.xs },
});
