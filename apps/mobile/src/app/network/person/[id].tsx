import { StatusLine } from '../../../components/StatusLine';
import {
  REPORT_REASONS,
  uuidv7,
  type Circle,
  type ConnectionRequest,
  type NetworkProfile,
  type Relationship,
} from '@sampledge/contracts';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Avatar, PersonAvatar } from '../../../components/Avatar';
import { FlairChip, FrameRing } from '../../../components/streaks/Locker';
import { usePublicStreaks } from '../../../lib/streaks';
import { Button } from '../../../components/Button';
import { Chips } from '../../../components/Chips';
import { Glass } from '../../../components/Glass';
import {
  DegreeTags,
  Empty,
  Field,
  QueuedTag,
  Tag,
  useMessagePerson,
} from '../../../components/NetworkBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import {
  CIRCLE_LABEL,
  count,
  pendingFor,
  personLine,
  withPendingRelationship,
} from '../../../lib/network';
import { confirmThen } from '../../../lib/confirm';
import { trackProfileLink } from '../../../lib/insights';
import type { NetworkScope } from '../../../lib/networkSpace';
import { useWorkspace } from '../../../state/AppProvider';
import { useNet, useNetPending, useStatusFeed } from '../../../state/useNetwork';
import { shareLink } from '../../../lib/shareLink';
import { useRichProfile } from '../../../state/hooks';
import { RichProfileView } from '../../../components/RichProfileView';
import { ProfilePosts } from '../../../components/posts/ProfilePosts';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';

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
  const { message, busy: opening, error: messageError } = useMessagePerson();
  const [panel, setPanel] = useState<'connect' | 'report' | null>(null);
  const [circle, setCircle] = useState<Circle>('business');
  const [note, setNote] = useState('');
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
          <ActivityIndicator style={{ marginTop: space.xl }} />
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
            />
            <View style={styles.hero}>
              <View style={styles.tags}>
                {r.connection === 'connected' && r.circle ? (
                  <Tag accent text={`Connected · ${CIRCLE_LABEL[r.circle]}`} />
                ) : null}
                {r.connection === 'outgoing' ? <Tag text="Request sent" /> : null}
                <DegreeTags degree={r.degree} mutual={r.mutualConnections} />
                {r.following && r.connection !== 'connected' ? (
                  <Tag text="Following · connect to chat" />
                ) : null}
                {r.followsYou ? <Tag text="Follows you" /> : null}
                {r.blocked ? <Tag text="Blocked" /> : null}
                {pendingFor(p.userId, pending) ? <QueuedTag /> : null}
              </View>
              <Text variant="meta" tone="subtle">
                {count(p.counts.connections, 'connection')} ·{' '}
                {count(p.counts.followers, 'follower')}
              </Text>
            </View>
          </>
        ) : (
          <>
            <View style={styles.hero}>
              <FrameRing id={streaks?.frame} size={104}>
                <PersonAvatar userId={p.userId} name={p.displayName} size={104} />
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
              <View style={styles.tags}>
                {r.connection === 'connected' && r.circle ? (
                  <Tag accent text={`Connected · ${CIRCLE_LABEL[r.circle]}`} />
                ) : null}
                {r.connection === 'outgoing' ? <Tag text="Request sent" /> : null}
                <DegreeTags degree={r.degree} mutual={r.mutualConnections} />
                {r.following && r.connection !== 'connected' ? (
                  <Tag text="Following · connect to chat" />
                ) : null}
                {r.followsYou ? <Tag text="Follows you" /> : null}
                {r.blocked ? <Tag text="Blocked" /> : null}
                {pendingFor(p.userId, pending) ? <QueuedTag /> : null}
              </View>
              <Text variant="meta" tone="subtle">
                {count(p.counts.connections, 'connection')} ·{' '}
                {count(p.counts.followers, 'follower')}
              </Text>
            </View>

            {p.bio ? (
              <Glass style={{ padding: space.lg }}>
                <Text>{p.bio}</Text>
              </Glass>
            ) : null}
          </>
        )}

        <View style={{ gap: space.sm }}>
          {r.connection === 'connected' ? (
            <Button
              title="Message"
              icon="chatbubble-outline"
              busy={opening}
              onPress={() => {
                trackProfileLink(p.userId, 'message');
                void message(p.userId);
              }}
            />
          ) : null}
          {r.connection === 'incoming' && (r.requestId ?? incoming?.requestId) ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title="Accept"
                icon="checkmark"
                style={{ flex: 1 }}
                onPress={() =>
                  act(
                    'POST',
                    `/v1/network/requests/${r.requestId ?? incoming!.requestId}/respond`,
                    `Accepting ${p.displayName}`,
                    ['requests', 'connections'],
                    {
                      clientActionId: uuidv7(),
                      accept: true,
                      circle: incoming?.circle ?? 'business',
                    },
                  )
                }
              />
              <Button
                title="Decline"
                kind="quiet"
                style={{ flex: 1 }}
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
            </View>
          ) : null}
          {r.connection === 'outgoing' && r.requestId ? (
            <Button
              title="Withdraw request"
              kind="quiet"
              onPress={() =>
                act(
                  'DELETE',
                  `/v1/network/requests/${r.requestId}`,
                  `Withdrawing your request to ${p.displayName}`,
                  ['requests'],
                )
              }
            />
          ) : null}
          {r.connection === 'none' && r.canRequest && !r.blocked ? (
            <Button
              title="Connect"
              icon="person-add-outline"
              onPress={() => setPanel(panel === 'connect' ? null : 'connect')}
            />
          ) : null}
          {messageError ? (
            <Text tone="danger" variant="label">
              {messageError}
            </Text>
          ) : null}
        </View>

        {panel === 'connect' && r.connection === 'none' ? (
          <Glass style={{ padding: space.lg, gap: space.md }}>
            <Text variant="heading">Connect with {p.displayName}</Text>
            <Text variant="meta" tone="muted">
              Free to send. Once they accept, you can message and call each other.
            </Text>
            <Text variant="label" tone="muted">
              Add to
            </Text>
            <Chips
              label="Add to"
              options={[
                { key: 'business', label: 'Business' },
                { key: 'friends', label: 'Friends' },
              ]}
              selected={[circle]}
              onToggle={setCircle}
            />
            <Field
              label="Note (optional)"
              value={note}
              onChangeText={setNote}
              maxLength={300}
              multiline
              placeholder="Hi Maria, we met at…"
            />
            <Button
              title="Send request"
              onPress={() => {
                act(
                  'POST',
                  '/v1/network/requests',
                  `Connection request to ${p.displayName}`,
                  ['requests', 'connections'],
                  { clientActionId: uuidv7(), toUserId: p.userId, circle, message: note.trim() },
                );
                setPanel(null);
                setNote('');
              }}
            />
          </Glass>
        ) : null}

        <Glass>
          {r.canFollow || r.following || r.followRequested ? (
            <Row
              title={
                r.following
                  ? 'Unfollow'
                  : r.followRequested
                    ? 'Requested · cancel'
                    : r.privateAccount
                      ? 'Request to follow'
                      : 'Follow'
              }
              hint={
                r.following
                  ? 'You see their public and follower updates.'
                  : r.followRequested
                    ? 'Waiting for them to approve you.'
                    : r.privateAccount
                      ? 'Their account is private: they approve each follower.'
                      : 'See their public updates without connecting.'
              }
              onPress={() => {
                const off = r.following || r.followRequested;
                act(
                  off ? 'DELETE' : 'PUT',
                  `/v1/network/follows/user/${p.userId}`,
                  `${off ? 'Unfollowing' : 'Following'} ${p.displayName}`,
                  ['follows'],
                );
              }}
            />
          ) : null}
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
