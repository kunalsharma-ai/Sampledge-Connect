import { Ionicons } from '@expo/vector-icons';
import type { LocalApproval } from '../../db/work';
import type { UpdateApprovalRequest } from '@sampledge/contracts';
import { withVoiceShortcut } from '../../components/voice/VoiceShortcut';
import { SyncBanner } from '../../components/SyncBanner';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { PersonLink, joinPeople } from '../../components/PersonLink';
import { Text } from '../../components/Text';
import { dueLabel, Pill, useStatusColor } from '../../components/WorkRows';
import { Chips } from '../../components/Chips';
import { FilesSection, StageList, WorkThread } from '../../components/WorkHub';
import {
  APPROVAL_CATEGORY_LABEL,
  APPROVAL_STATUS_LABEL,
  formatMoney,
  isMyTurn,
  parseAmount,
} from '../../lib/work';
import { useWorkspace } from '../../state/AppProvider';
import {
  conversationTitle,
  useConversations,
  usePeople,
  usePeopleChoices,
  useTenantRole,
  useWorkList,
} from '../../state/hooks';
import { radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

/** One approval request: what is asked, who decides, and the decision buttons when it is your turn. */
function ApprovalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine, selfId } = useWorkspace();
  const nameOf = usePeople();
  const role = useTenantRole();
  const { conversations } = useConversations();
  const color = useStatusColor();
  const one = useWorkList<LocalApproval>(
    (fresh) => engine.getApproval(id, { fresh }).then((a) => [a]),
    [id],
  );
  const a = one.items?.[0];
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<
    'approve' | 'reject' | 'request_changes' | 'cancel' | 'remind' | 'resubmit' | 'delegate' | null
  >(null);
  const [handOn, setHandOn] = useState<string | null>(null);
  const [showHandOn, setShowHandOn] = useState(false);
  const [note, setNote] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const people = usePeopleChoices();
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ title: string; description: string; amount: string } | null>(
    null,
  );
  const blocked = engine.queueBlocker();

  if (!a)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Approval' }} />
        <View style={styles.center}>
          {one.error || blocked ? (
            <Text tone="muted" style={{ textAlign: 'center' }}>
              {one.error ?? blocked}
            </Text>
          ) : (
            <ActivityIndicator color={c.accent} />
          )}
        </View>
      </Screen>
    );

  const turn = isMyTurn(a, selfId) && !a.local;
  const canCancel =
    (a.status === 'pending' || a.status === 'changes_requested') &&
    !a.syncError &&
    (a.requesterId === selfId || role === 'owner' || role === 'admin');
  const who = (u: string) =>
    u === selfId ? 'You' : <PersonLink key={u} userId={u} name={nameOf(u)} variant="bodyStrong" />;
  // Yours, still pending, and nobody has decided: you can still fix it.
  const canEdit =
    a.requesterId === selfId &&
    a.status === 'pending' &&
    a.decisions.length === 0 &&
    a.origin !== 'module' &&
    !a.syncError;
  const saveEdit = async () => {
    if (!edit) return;
    if (!edit.title.trim()) return setError('Say what needs approving.');
    const minor = edit.amount.trim() ? parseAmount(edit.amount) : null;
    if (edit.amount.trim() && minor === null) return setError('Enter the amount as a number.');
    const patch: UpdateApprovalRequest = {};
    if (edit.title.trim() !== a.title) patch.title = edit.title.trim();
    if (edit.description.trim() !== a.description) patch.description = edit.description.trim();
    if ((minor ?? null) !== (a.amount?.amountMinor ?? null))
      patch.amount =
        minor === null ? null : { amountMinor: minor, currency: a.amount?.currency ?? 'USD' };
    setError(null);
    try {
      if (Object.keys(patch).length) await engine.updateApproval(a.approvalId, patch);
      setEdit(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const input = [
    typeScale.body,
    {
      color: c.text,
      backgroundColor: c.surfaceSunken,
      borderColor: c.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      paddingVertical: 10,
    },
  ];
  const conv = a.conversationId
    ? conversations.find((x) => x.conversationId === a.conversationId)
    : undefined;

  const act = async (
    what: 'approve' | 'reject' | 'request_changes' | 'cancel' | 'remind' | 'resubmit' | 'delegate',
  ) => {
    if (what === 'request_changes' && !comment.trim())
      return setError('Say what needs changing, so the requester knows what to fix.');
    setBusy(what);
    setError(null);
    setInfo(null);
    try {
      if (what === 'cancel') await engine.cancelApproval(a.approvalId);
      else if (what === 'remind') {
        await engine.workServer('POST', `/v1/approvals/${a.approvalId}/remind`);
        setInfo('Reminder sent to the people it waits on.');
      } else if (what === 'resubmit') {
        await engine.workServer('POST', `/v1/approvals/${a.approvalId}/resubmit`, {
          note: note.trim(),
        });
        setNote('');
        setInfo('Sent again from the first step.');
      } else if (what === 'delegate') {
        if (!handOn) return;
        await engine.workServer('POST', `/v1/approvals/${a.approvalId}/delegate`, {
          toUserId: handOn,
          note: comment.trim(),
        });
        setShowHandOn(false);
        setHandOn(null);
        setInfo(`Handed on to ${nameOf(handOn)}.`);
      } else await engine.decideApproval(a.approvalId, { decision: what, comment: comment.trim() });
      setComment('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Approval',
          headerRight: withVoiceShortcut(
            canEdit && !edit
              ? () => (
                  <Pressable
                    onPress={() =>
                      setEdit({
                        title: a.title,
                        description: a.description,
                        amount: a.amount ? (a.amount.amountMinor / 100).toFixed(2) : '',
                      })
                    }
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Edit request"
                    style={{ paddingHorizontal: space.sm }}
                  >
                    <Ionicons name="create-outline" size={22} color={c.accent} />
                  </Pressable>
                )
              : undefined,
          ),
        }}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 80 }}
          keyboardShouldPersistTaps="handled"
        >
          {edit ? (
            <Glass style={{ padding: space.md, gap: space.md }}>
              <Text variant="meta" tone="muted">
                You can change the request until someone decides.
              </Text>
              <TextInput
                value={edit.title}
                onChangeText={(title) => setEdit({ ...edit, title })}
                maxLength={200}
                accessibilityLabel="What needs approving"
                style={input}
              />
              <TextInput
                value={edit.description}
                onChangeText={(description) => setEdit({ ...edit, description })}
                maxLength={4000}
                multiline
                placeholder="Details"
                placeholderTextColor={c.textSubtle}
                accessibilityLabel="Details"
                style={[input, { minHeight: 72, textAlignVertical: 'top' }]}
              />
              <TextInput
                value={edit.amount}
                onChangeText={(amount) => setEdit({ ...edit, amount })}
                keyboardType="decimal-pad"
                placeholder={`Amount (${a.amount?.currency ?? 'USD'})`}
                placeholderTextColor={c.textSubtle}
                accessibilityLabel="Amount"
                style={input}
              />
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button
                  title="Cancel"
                  kind="quiet"
                  onPress={() => setEdit(null)}
                  style={{ flex: 1 }}
                />
                <Button title="Save changes" onPress={() => void saveEdit()} style={{ flex: 1 }} />
              </View>
            </Glass>
          ) : null}
          <View style={{ gap: space.sm }}>
            <Text variant="title" accessibilityRole="header">
              {a.title}
            </Text>
            <View style={styles.pills}>
              <Pill label={APPROVAL_STATUS_LABEL[a.status]} color={color(a.status)} />
              <Pill label={APPROVAL_CATEGORY_LABEL[a.category]} color={c.accent} />
              {a.dueAt && a.status === 'pending' ? (
                <Text variant="label" tone="muted">
                  {dueLabel(a.dueAt).replace('Due', 'Decide by')}
                </Text>
              ) : null}
            </View>
          </View>
          <SyncBanner
            item={a}
            what="approval request"
            onRetry={() => void engine.retryLocal('approval', a.approvalId)}
            onDiscard={() => {
              void engine.discardLocal('approval', a.approvalId);
              router.back();
            }}
          />
          {a.amount ? (
            <Text variant="display" accessibilityLabel={`Amount ${formatMoney(a.amount)}`}>
              {formatMoney(a.amount)}
            </Text>
          ) : null}
          {a.description ? <Text>{a.description}</Text> : null}

          <Glass style={{ padding: space.md, gap: space.md }}>
            <View style={{ gap: 2 }}>
              <Text variant="meta" tone="muted">
                Requested by
              </Text>
              <Text variant="bodyStrong">
                {who(a.requesterId)} ·{' '}
                {new Date(a.createdAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}
              </Text>
            </View>
          </Glass>

          <StageList approval={a} nameOf={nameOf} selfId={selfId} />
          {(a.watcherIds ?? []).length ? (
            <Text variant="meta" tone="muted">
              Kept informed: {joinPeople(a.watcherIds.map(who))}
            </Text>
          ) : null}
          <FilesSection files={a.attachments} />

          {a.conversationId ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/conversation/[id]',
                  params: a.sourceMessageId
                    ? { id: a.conversationId!, focus: a.sourceMessageId }
                    : { id: a.conversationId! },
                })
              }
              accessibilityRole="button"
              accessibilityLabel="Open the conversation"
            >
              <Glass style={styles.source}>
                <Ionicons name="chatbubble-ellipses-outline" size={20} color={c.accent} />
                <Text variant="label" style={{ flex: 1 }}>
                  From {conv ? conversationTitle(conv, nameOf, selfId) : 'a conversation'}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
              </Glass>
            </Pressable>
          ) : null}

          {turn ? (
            <View style={{ gap: space.md }}>
              <Text variant="bodyStrong">Your decision</Text>
              <TextInput
                value={comment}
                onChangeText={setComment}
                placeholder="Add a comment (needed to ask for changes)"
                placeholderTextColor={c.textSubtle}
                maxLength={2000}
                multiline
                accessibilityLabel="Comment"
                style={[
                  typeScale.body,
                  styles.input,
                  { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
                ]}
              />
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Reject"
                    kind="danger"
                    icon="close"
                    busy={busy === 'reject'}
                    disabled={!!blocked || !!busy}
                    onPress={() => void act('reject')}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Approve"
                    icon="checkmark"
                    busy={busy === 'approve'}
                    disabled={!!blocked || !!busy}
                    onPress={() => void act('approve')}
                  />
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Ask for changes"
                    kind="quiet"
                    icon="arrow-undo-outline"
                    busy={busy === 'request_changes'}
                    disabled={!!blocked || !!busy}
                    onPress={() => void act('request_changes')}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Hand on"
                    kind="quiet"
                    icon="arrow-redo-outline"
                    disabled={!!blocked || !!busy}
                    onPress={() => setShowHandOn((x) => !x)}
                  />
                </View>
              </View>
              {showHandOn ? (
                <Glass style={{ padding: space.md, gap: space.sm }}>
                  <Text variant="label">Who should decide instead of you?</Text>
                  <Chips
                    label="Hand on to"
                    options={people.filter(
                      (p) => p.key !== selfId && !a.approverIds.includes(p.key),
                    )}
                    selected={handOn ? [handOn] : []}
                    onToggle={(k) => setHandOn(k)}
                  />
                  <Button
                    title={handOn ? `Hand on to ${nameOf(handOn)}` : 'Pick someone'}
                    icon="arrow-redo"
                    busy={busy === 'delegate'}
                    disabled={!handOn || !!busy}
                    onPress={() => void act('delegate')}
                  />
                </Glass>
              ) : null}
            </View>
          ) : null}
          {a.requesterId === selfId && a.status === 'pending' && !a.local ? (
            <Button
              title="Remind the people it waits on"
              kind="quiet"
              icon="notifications-outline"
              busy={busy === 'remind'}
              disabled={!!busy}
              onPress={() => void act('remind')}
            />
          ) : null}
          {a.requesterId === selfId && a.status === 'changes_requested' ? (
            <Glass style={{ padding: space.md, gap: space.sm }}>
              <Text variant="bodyStrong">Changes were asked for</Text>
              <Text variant="meta" tone="muted">
                Fix the request (edit it on the web or here), then send it again. It starts from the
                first step.
              </Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="What did you change? (optional)"
                placeholderTextColor={c.textSubtle}
                maxLength={2000}
                multiline
                accessibilityLabel="Note for the approvers"
                style={[
                  typeScale.body,
                  styles.input,
                  { color: c.text, backgroundColor: c.surfaceSunken, borderColor: c.border },
                ]}
              />
              <Button
                title="Send again"
                icon="refresh"
                busy={busy === 'resubmit'}
                disabled={!!busy}
                onPress={() => void act('resubmit')}
              />
            </Glass>
          ) : null}
          {canCancel ? (
            <Button
              title="Cancel request"
              kind="quiet"
              icon="arrow-undo-outline"
              busy={busy === 'cancel'}
              disabled={!!blocked || !!busy}
              onPress={() => void act('cancel')}
            />
          ) : null}
          {error || blocked ? (
            <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
              {error ?? `${blocked}`}
            </Text>
          ) : null}
          {info ? (
            <Text variant="meta" style={{ color: c.success }} accessibilityLiveRegion="polite">
              {info}
            </Text>
          ) : null}
          {!a.local ? (
            <WorkThread kind="approval" id={a.approvalId} nameOf={nameOf} selfId={selfId} />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  approver: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  source: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  input: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 60,
    textAlignVertical: 'top',
  },
});

export default withSection('tasks', ApprovalDetail);
