import { Ionicons } from '@expo/vector-icons';
import {
  VOICE_CATEGORIES,
  VOICE_ISSUES,
  VOICE_PRIORITIES,
  VOICE_PRIORITY_LABELS,
  VOICE_STATUSES,
  VOICE_STATUS_LABELS,
  isVoiceDone,
  voiceSectionLabel,
  type UpdateVoiceRequest,
  type VoiceDeskSubmission,
  type VoiceEvent,
  type VoiceEventKind,
  type VoiceFileRules,
  type VoiceHome,
  type VoicePerson,
  type VoiceReply,
  type VoiceSubmission,
} from '@sampledge/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import {
  Choice,
  KindIcon,
  Pill,
  StagePill,
  Stars,
  StatusPill,
  VoiceCard,
  VoiceEditor,
  VoiceFileList,
  VoiceFilePicker,
  VoiceText,
  when,
} from '../../components/voice/VoiceBits';
import { useWorkspace } from '../../state/AppProvider';
import {
  useVoice,
  useVoiceActions,
  useVoiceFiles,
  useVoicePending,
  type VoiceBase,
} from '../../state/useVoice';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

const EVENT: Record<VoiceEventKind, (e: VoiceEvent) => string> = {
  submitted: (e) => `${e.byName} sent this`,
  reply: (e) => `${e.byName} replied`,
  status: (e) => `${e.byName} changed the status to ${e.to}`,
  assigned: (e) => (e.to ? `Given to ${e.to}` : 'Nobody is assigned now'),
  passed_on: () => 'Passed on to the SampConnect team',
  escalated: (e) => `Marked: ${e.to}`,
  merged: (e) => `Joined with ${e.to}`,
  priority: (e) => `Priority is now ${e.to}`,
  category: (e) => `Moved to ${e.to}`,
  published: () => 'Added to IdeaSphere',
  unpublished: () => 'Taken out of IdeaSphere',
  rated: (e) => `Rated ${e.to}`,
};
const DESK_FILES: VoiceFileRules = { images: true, video: true, documents: true, maxMb: 25 };

function SubmissionScreen() {
  const { id, desk } = useLocalSearchParams<{ id: string; desk?: string }>();
  return desk ? <DeskSubmission id={id} /> : <MySubmission id={id} />;
}
export default withSection('voice', SubmissionScreen);

const Missing = () => (
  <Screen edges={['bottom']}>
    <EmptyState
      icon="cloud-offline"
      title="Couldn’t open this submission"
      body="Check your connection, or it may not be yours to see."
    />
  </Screen>
);
const Loading = () => (
  <Screen edges={['bottom']}>
    <Text tone="muted" style={{ textAlign: 'center', marginTop: space.xl }}>
      Loading…
    </Text>
  </Screen>
);

/** One submission of your own: what you sent, the conversation, the history and the rating. */
function MySubmission({ id }: { id: string }) {
  const { data: item, missing } = useVoice<VoiceSubmission>(`/v1/voice/submissions/${id}`);
  const home = useVoice<VoiceHome>('/v1/voice/me');
  const actions = useVoiceActions();
  const unread = item?.unread;
  const read = actions.read;
  useEffect(() => {
    if (unread) void read(id);
  }, [unread, id, read]);
  if (!item) return missing ? <Missing /> : <Loading />;
  const done = isVoiceDone(item.status);
  const rules = home.data?.rules[item.route]?.files;
  const canShare = (item.kind === 'idea' || item.kind === 'kudos') && home.data?.ideas;
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Head item={item} />
        {item.mergedInto ? (
          <VoiceCard>
            <Text>
              Someone reported the same thing, so this was joined with {item.mergedInto.ref}. You
              still hear every change here.
            </Text>
          </VoiceCard>
        ) : null}
        <Body item={item} />
        <Conversation
          item={item}
          own={(r) => r.side === 'requester'}
          onHelpful={(r, v) => void actions.helpful(item.id, r, v)}
        />
        {item.canRate ? <Rating key={item.rating?.at ?? 'new'} item={item} /> : null}
        {!item.mergedInto && rules ? (
          <ReplyBox
            item={item}
            base="/v1/voice"
            rules={rules}
            label={done ? 'Not solved? Write here to reopen it' : 'Write a follow-up'}
          />
        ) : null}
        {!item.mergedInto ? (
          <Button
            kind="quiet"
            icon={done ? 'refresh' : 'checkmark'}
            title={done ? 'Open it again' : 'It’s solved'}
            onPress={() =>
              void actions.updateMine(item.id, item.title, { status: done ? 'open' : 'resolved' })
            }
          />
        ) : null}
        {canShare ? (
          <VoiceCard style={{ gap: space.sm }}>
            <Text variant="bodyStrong">IdeaSphere</Text>
            <Text variant="meta" tone="muted">
              {item.share === 'private'
                ? 'Private. Only you and the team see it.'
                : item.idea?.state === 'live'
                  ? 'Public now. Others can support it.'
                  : item.idea?.state === 'hidden'
                    ? 'The team keeps it out of IdeaSphere.'
                    : 'Waiting for the team to check it.'}
            </Text>
            {item.idea?.state === 'live' ? (
              <View style={styles.wrap}>
                {item.kind === 'idea' ? <StagePill stage={item.idea.stage} /> : null}
                <Pressable
                  accessibilityRole="link"
                  onPress={() =>
                    router.push({
                      pathname: '/voice/idea/[id]',
                      params: { id: item.idea!.ideaId },
                    })
                  }
                >
                  <Text variant="label" tone="accent">
                    Open
                  </Text>
                </Pressable>
              </View>
            ) : null}
            <Choice
              label="Who can see it"
              value={item.share}
              options={[
                { id: 'private', label: 'Only me and the team' },
                { id: 'named', label: 'Public with my name' },
                { id: 'anonymous', label: 'Public without my name' },
              ]}
              onChange={(share) => void actions.updateMine(item.id, item.title, { share })}
            />
          </VoiceCard>
        ) : null}
        <Facts item={item} />
        <Timeline events={item.events} />
      </ScrollView>
    </Screen>
  );
}

/** The workspace team's view: answer, change the status, hand on, notes. */
function DeskSubmission({ id }: { id: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const q = useVoice<VoiceDeskSubmission>(`/v1/voice-desk/submissions/${id}`);
  const team = useVoice<{ items: VoicePerson[] }>('/v1/voice-desk/team').data?.items ?? [];
  const actions = useVoiceActions('/v1/voice-desk');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [intoRef, setIntoRef] = useState<string | null>(null);
  const item = q.data;
  const unread = item?.unread;
  const read = actions.read;
  useEffect(() => {
    if (unread) void read(id);
  }, [unread, id, read]);
  if (!item) return q.missing ? <Missing /> : <Loading />;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await q.reload();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const patch = (b: UpdateVoiceRequest) => void run(() => actions.update(id, b));
  // Passed on: SampConnect looks after it, the workspace follows along.
  const theirs = item.route !== 'org';
  const off = busy || theirs;
  const passOn = () => {
    const text = `The SampConnect team will see this submission, with its files, replies and the name and email of ${item.requesterName}. Your team notes stay with you. You can’t take it back.`;
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(text)) patch({ route: 'platform' });
      return;
    }
    Alert.alert('Pass on to SampConnect?', text, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Pass on', onPress: () => patch({ route: 'platform' }) },
    ]);
  };
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Head item={item} urgent={item.escalated} />
        {error ? (
          <Text tone="danger" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {theirs ? (
          <VoiceCard>
            <Text>
              You passed this on. The SampConnect team answers it now; you can still follow it and
              add notes.
            </Text>
          </VoiceCard>
        ) : null}
        {item.mergedInto ? (
          <Button
            kind="quiet"
            icon="git-merge"
            title={`Joined with ${item.mergedInto.ref}. Answer there`}
            onPress={() =>
              router.push({
                pathname: '/voice/[id]',
                params: { id: item.mergedInto!.id, desk: '1' },
              })
            }
          />
        ) : null}
        <Body item={item} />
        <Conversation item={item} own={(r) => r.side !== 'requester'} />
        {!item.mergedInto && !theirs ? (
          <ReplyBox
            item={item}
            base="/v1/voice-desk"
            rules={DESK_FILES}
            label={`Reply to ${item.requesterName}`}
          />
        ) : null}
        <VoiceCard style={{ gap: space.md }}>
          <Choice
            label="Status"
            value={item.status}
            disabled={off || !!item.mergedInto}
            options={VOICE_STATUSES.map((s) => ({ id: s, label: VOICE_STATUS_LABELS[s] }))}
            onChange={(status) => patch({ status })}
          />
          <Choice
            label="Assigned to"
            value={item.assigneeId ?? ''}
            disabled={off}
            options={[
              { id: '', label: 'Nobody yet' },
              ...(item.assigneeId && !team.some((p) => p.userId === item.assigneeId)
                ? [{ id: item.assigneeId, label: item.assigneeName ?? 'Former member' }]
                : []),
              ...team.map((p) => ({ id: p.userId, label: p.name })),
            ]}
            onChange={(v) => patch({ assigneeId: v || null })}
          />
          <Choice
            label="Priority"
            value={item.priority}
            disabled={off}
            options={VOICE_PRIORITIES.map((p) => ({ id: p, label: VOICE_PRIORITY_LABELS[p] }))}
            onChange={(priority) => patch({ priority })}
          />
          <Choice<string>
            label="Category"
            value={item.categoryId}
            disabled={off}
            options={[
              ...(VOICE_CATEGORIES.some((x) => x.id === item.categoryId)
                ? []
                : [{ id: item.categoryId, label: item.categoryLabel }]),
              ...VOICE_CATEGORIES,
            ]}
            onChange={(categoryId) => patch({ categoryId })}
          />
          <View style={styles.wrap}>
            <Button
              kind={item.escalated ? 'danger' : 'quiet'}
              icon="flame"
              title={item.escalated ? 'Not urgent' : 'Mark urgent'}
              disabled={off}
              onPress={() => patch({ escalated: !item.escalated })}
            />
            <Button
              kind="quiet"
              icon="git-merge"
              title="Join a duplicate"
              disabled={off || !!item.mergedInto}
              onPress={() => setIntoRef(intoRef === null ? '' : null)}
            />
            {!theirs ? (
              <Button
                kind="quiet"
                icon="arrow-redo"
                title="Pass on to SampConnect"
                disabled={off}
                onPress={passOn}
              />
            ) : null}
          </View>
          {intoRef !== null ? (
            <View style={{ gap: space.sm }}>
              <Field
                label="Reference of the one to keep"
                help="Its author is told and follows every later status change."
                value={intoRef}
                autoCapitalize="characters"
                placeholder="IS-7K3QF2"
                onChangeText={setIntoRef}
              />
              <Button
                title="Join them"
                busy={busy}
                disabled={intoRef.trim().length < 4}
                onPress={() =>
                  void run(async () => {
                    const r = await actions.merge<VoiceDeskSubmission>(id, intoRef.trim());
                    router.replace({ pathname: '/voice/[id]', params: { id: r.id, desk: '1' } });
                  })
                }
              />
            </View>
          ) : null}
        </VoiceCard>
        <VoiceCard
          style={{
            gap: space.sm,
            backgroundColor: alpha(c.warning, 0.1),
            borderColor: alpha(c.warning, 0.5),
          }}
        >
          <Text variant="bodyStrong">Team notes</Text>
          <Text variant="meta" tone="muted">
            {item.requesterName} never sees these
          </Text>
          {item.notes.map((n) => (
            <View key={n.noteId}>
              <Text variant="meta" tone="muted">
                {n.authorName}, {when(n.createdAt)}
              </Text>
              <VoiceText text={n.text} />
            </View>
          ))}
          <Field
            label="Add a team note"
            value={note}
            onChangeText={setNote}
            multiline
            autoCorrect
          />
          <Button
            kind="quiet"
            title="Add"
            busy={busy}
            disabled={!note.trim()}
            onPress={() =>
              void run(() => actions.note(id, note.trim())).then((ok) => ok && setNote(''))
            }
          />
        </VoiceCard>
        <Facts
          item={item}
          extra={[
            ['From', item.requesterName],
            ['Email', item.requesterEmail],
            ['Department', item.department],
            [
              'Rating note',
              item.rating &&
                [item.rating.comment, item.rating.suggestion].filter(Boolean).join(' · '),
            ],
          ]}
        />
        <Timeline events={item.events} />
      </ScrollView>
    </Screen>
  );
}

function Head({ item, urgent = false }: { item: VoiceSubmission; urgent?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      <KindIcon kind={item.kind} />
      <View style={{ flex: 1, gap: 6 }}>
        <Text variant="heading">{item.title}</Text>
        <View style={styles.wrap}>
          <Text variant="label" tone="accent" selectable>
            {item.ref}
          </Text>
          <StatusPill status={item.status} />
          {urgent ? <Pill icon="flame" tone="danger" text="Urgent" /> : null}
          {item.rating ? <Stars value={item.rating.stars} /> : null}
        </View>
      </View>
    </View>
  );
}

function Body({ item }: { item: VoiceSubmission }) {
  const { engine } = useWorkspace();
  return (
    <VoiceCard>
      {item.body ? <VoiceText text={item.body} /> : <Text tone="muted">No description.</Text>}
      <VoiceFileList files={item.files} absolute={(u) => engine.absoluteUrl(u)} />
    </VoiceCard>
  );
}

function Conversation({
  item,
  own,
  onHelpful,
}: {
  item: VoiceSubmission;
  /** Written by the reader's side: it sits at the end of the row. */
  own: (r: VoiceReply) => boolean;
  onHelpful?: (replyId: string, v: boolean | null) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const actions = useVoiceActions();
  const pending = useVoicePending().filter((p) =>
    p.path.endsWith(`/submissions/${item.id}/replies`),
  );
  const last = [...item.replies].reverse().find(own);
  return (
    <View style={{ gap: space.md }}>
      {item.replies.map((r) => (
        <View key={r.replyId} style={{ alignItems: own(r) ? 'flex-end' : 'flex-start', gap: 4 }}>
          <View
            style={[
              styles.bubble,
              own(r)
                ? { backgroundColor: alpha(c.accent, 0.14), borderColor: alpha(c.accent, 0.4) }
                : { backgroundColor: c.surfaceRaised, borderColor: c.border },
            ]}
          >
            <Text variant="meta" tone="muted">
              {r.authorName}, {when(r.createdAt)}
            </Text>
            <VoiceText text={r.text} />
            <VoiceFileList files={r.files} absolute={(u) => engine.absoluteUrl(u)} />
          </View>
          {onHelpful && r.side !== 'requester' ? (
            <View style={styles.wrap}>
              <Text variant="meta" tone="muted">
                Was this helpful?
              </Text>
              {([true, false] as const).map((v) => (
                <Pressable
                  key={String(v)}
                  onPress={() => onHelpful(r.replyId, r.helpful === v ? null : v)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityState={{ selected: r.helpful === v }}
                  accessibilityLabel={v ? 'Helpful' : 'Not helpful'}
                  style={{ padding: 4 }}
                >
                  <Ionicons
                    name={
                      v
                        ? r.helpful === v
                          ? 'thumbs-up'
                          : 'thumbs-up-outline'
                        : r.helpful === v
                          ? 'thumbs-down'
                          : 'thumbs-down-outline'
                    }
                    size={18}
                    color={r.helpful === v ? c.accent : c.textMuted}
                  />
                </Pressable>
              ))}
            </View>
          ) : null}
          {last?.replyId === r.replyId ? (
            <Text variant="meta" tone="subtle">
              {item.seenAt && item.seenAt >= r.createdAt ? 'Seen' : 'Delivered'}
            </Text>
          ) : null}
        </View>
      ))}
      {pending.map((p) => (
        <View key={p.id} style={{ alignItems: 'flex-end', gap: 4 }}>
          <View style={[styles.bubble, { borderStyle: 'dashed', borderColor: c.accent }]}>
            <VoiceText text={(p.body as { text: string }).text || 'Files'} />
          </View>
          {p.failed ? (
            <Pressable onPress={() => void actions.discard(p.id)} accessibilityRole="button">
              <Text variant="meta" tone="danger">
                Not sent: {p.error}. Tap to remove
              </Text>
            </Pressable>
          ) : (
            <Text variant="meta" tone="subtle">
              Waiting to send
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}

function ReplyBox({
  item,
  base,
  rules,
  label,
}: {
  item: VoiceSubmission;
  base: VoiceBase;
  rules: VoiceFileRules;
  label: string;
}) {
  const actions = useVoiceActions(base);
  const files = useVoiceFiles(base, item.route);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [needsInfo, setNeedsInfo] = useState(false);
  const empty = !text.trim() && !files.ids.length;
  const desk = base === '/v1/voice-desk';
  return (
    <View style={{ gap: space.sm }}>
      <VoiceEditor value={text} onChange={setText} label={label} minHeight={72} tools={!!text} />
      {adding ? <VoiceFilePicker files={files} rules={rules} /> : null}
      {desk ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="label" style={{ flex: 1 }}>
            I need more information
          </Text>
          <Switch
            value={needsInfo}
            onValueChange={setNeedsInfo}
            accessibilityLabel="I need more information"
          />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {!adding ? (
          <Button kind="quiet" icon="attach" title="Add files" onPress={() => setAdding(true)} />
        ) : null}
        <Button
          title="Send"
          icon="send"
          style={{ flex: 1 }}
          disabled={empty || files.busy}
          onPress={() => {
            void actions.reply(item.id, item.title, {
              text: text.trim(),
              attachmentIds: files.ids,
              needsInfo: desk && needsInfo,
            });
            setText('');
            setNeedsInfo(false);
            files.clear();
            setAdding(false);
          }}
        />
      </View>
    </View>
  );
}

/** After it is resolved. Kept apart from votes on ideas. */
function Rating({ item }: { item: VoiceSubmission }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const actions = useVoiceActions();
  const pending = useVoicePending().some((p) => p.path.endsWith(`/submissions/${item.id}/rating`));
  const [edit, setEdit] = useState(false);
  const [stars, setStars] = useState(item.rating?.stars ?? 0);
  const [helpful, setHelpful] = useState(item.rating?.helpful ?? null);
  const [solved, setSolved] = useState(item.rating?.solved ?? null);
  const [comment, setComment] = useState(item.rating?.comment ?? '');
  const [suggestion, setSuggestion] = useState(item.rating?.suggestion ?? '');
  if ((item.rating || pending) && !edit)
    return (
      <VoiceCard style={styles.wrap}>
        <Stars value={item.rating?.stars ?? stars} />
        <Text variant="label" style={{ flex: 1 }}>
          Thank you for rating the answer.
        </Text>
        <Pressable onPress={() => setEdit(true)} accessibilityRole="button" hitSlop={8}>
          <Text variant="label" tone="accent">
            Change
          </Text>
        </Pressable>
      </VoiceCard>
    );
  const yesNo = (label: string, v: boolean | null, set: (v: boolean) => void) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Text variant="label" style={{ flex: 1 }}>
        {label}
      </Text>
      {([true, false] as const).map((x) => (
        <Pressable
          key={String(x)}
          onPress={() => set(x)}
          accessibilityRole="radio"
          accessibilityState={{ checked: v === x }}
          aria-checked={v === x}
          accessibilityLabel={`${label} ${x ? 'Yes' : 'No'}`}
          style={[
            styles.yesNo,
            { borderColor: v === x ? c.accent : c.border },
            v === x && { backgroundColor: c.accent },
          ]}
        >
          <Text variant="label" tone={v === x ? 'onAccent' : 'default'}>
            {x ? 'Yes' : 'No'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
  return (
    <VoiceCard style={{ gap: space.md }}>
      <Text variant="heading">How did we do?</Text>
      <Stars value={stars} onChange={setStars} />
      {stars ? (
        <>
          {yesNo('Was the answer helpful?', helpful, setHelpful)}
          {yesNo('Is it solved for you?', solved, setSolved)}
          <Field
            label="Comments (optional)"
            value={comment}
            onChangeText={setComment}
            maxLength={1000}
            autoCorrect
          />
          <Field
            label="What could be better? (optional)"
            value={suggestion}
            onChangeText={setSuggestion}
            maxLength={1000}
            autoCorrect
          />
          <Button
            title="Send rating"
            onPress={() => {
              void actions.rate(item.id, item.title, {
                stars,
                helpful,
                solved,
                comment,
                suggestion,
              });
              setEdit(false);
            }}
          />
        </>
      ) : null}
    </VoiceCard>
  );
}

function Facts({
  item,
  extra = [],
}: {
  item: VoiceSubmission;
  extra?: [string, string | null | undefined][];
}) {
  const d = item.device;
  const rows: [string, string | null | undefined][] = [
    ['Category', item.categoryLabel],
    ['Sent', when(item.createdAt)],
    ['With', item.route === 'platform' ? 'SampConnect team' : 'Your workspace'],
    ['Assigned to', item.assigneeName],
    ['Part of the app', voiceSectionLabel(item.sectionId)],
    ['Problem', VOICE_ISSUES.find((i) => i.id === item.issueType)?.label],
    ['Priority', VOICE_PRIORITY_LABELS[item.priority]],
    ['Error message', item.errorText],
    ['Device', d && [d.device, d.os, d.browser, d.screen, d.appVersion].filter(Boolean).join(', ')],
    ['Answer time', item.responseTime],
    ...extra,
  ];
  return (
    <VoiceCard style={{ gap: space.sm }}>
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <View key={k} style={{ flexDirection: 'row', gap: space.md }}>
            <Text variant="meta" tone="muted" style={{ width: 110 }}>
              {k}
            </Text>
            <Text variant="meta" style={{ flex: 1 }}>
              {v}
            </Text>
          </View>
        ))}
    </VoiceCard>
  );
}

/** Everything that happened, oldest first. */
function Timeline({ events }: { events: VoiceEvent[] }) {
  const c = useTheme().theme.colors;
  return (
    <VoiceCard style={{ gap: space.md }}>
      <Text variant="bodyStrong">What happened</Text>
      {events.map((e, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.md }}>
          <View
            style={[
              styles.dot,
              { backgroundColor: i === events.length - 1 ? c.accent : alpha(c.text, 0.25) },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text variant="label">{EVENT[e.kind](e)}</Text>
            <Text variant="meta" tone="muted">
              {when(e.at)}
            </Text>
          </View>
        </View>
      ))}
    </VoiceCard>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg, paddingBottom: 60 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  bubble: {
    maxWidth: '92%',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
  },
  yesNo: {
    borderWidth: 1,
    borderRadius: radius.pill,
    minWidth: 56,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 5 },
});
