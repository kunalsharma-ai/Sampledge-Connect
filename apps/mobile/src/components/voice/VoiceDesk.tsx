import {
  VOICE_KINDS,
  VOICE_MODERATION_VIEWS,
  VOICE_REPORT_REASONS,
  VOICE_STAGES,
  VOICE_STAGE_LABELS,
  VOICE_TEXT_MAX,
  VOICE_TITLE_MAX,
  type ModerateIdeaRequest,
  type VoiceKind,
  type VoiceModerationItem,
  type VoiceModerationView,
  type VoicePage,
  type VoiceStage,
  type VoiceSummary,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useVoiceActions, useVoiceList } from '../../state/useVoice';
import { space } from '../../theme/themes';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Field } from '../ChannelBits';
import { Chips } from '../Chips';
import { Text } from '../Text';
import { SearchBox, useSearch } from './IdeaSphere';
import { Choice, StagePill, SubmissionRow, VoiceCard } from './VoiceBits';

const KIND_SHORT: Record<VoiceKind, string> = {
  feedback: 'Feedback',
  question: 'Questions',
  idea: 'Ideas',
  issue: 'Problems',
  kudos: 'Thank-yous',
};
const openSubmission = (id: string) =>
  router.push({ pathname: '/voice/[id]', params: { id, desk: '1' } });

/** The workspace's team desk. Numbers and settings are on the web (docs/your-voice.md). */
export function VoiceDesk({ manage }: { manage: boolean }) {
  const [tab, setTab] = useState<'list' | 'ideas'>('list');
  return (
    <View style={{ gap: space.md }}>
      {manage ? (
        <Chips
          label="Team desk"
          options={[
            { key: 'list', label: 'Submissions' },
            { key: 'ideas', label: 'Public ideas' },
          ]}
          selected={[tab]}
          onToggle={setTab}
        />
      ) : null}
      {tab === 'list' ? <DeskList /> : <Moderation />}
      {manage ? (
        <Text variant="meta" tone="muted">
          Numbers, categories, message templates and who can answer are in Your Voice, Team desk, on
          the web.
        </Text>
      ) : null}
    </View>
  );
}

function DeskList() {
  const [text, setText, q] = useSearch();
  const [status, setStatus] = useState<'active' | 'done' | 'all'>('active');
  const [kind, setKind] = useState<VoiceKind | ''>('');
  const [assignee, setAssignee] = useState<'' | 'me' | 'none'>('');
  const params = new URLSearchParams({ status });
  if (kind) params.set('kind', kind);
  if (assignee) params.set('assignee', assignee);
  if (q) params.set('q', q);
  const list = useVoiceList<VoiceSummary>(`/v1/voice-desk/submissions?${params}`, (s) => s.id);
  return (
    <View style={{ gap: space.md }}>
      <SearchBox value={text} onChange={setText} label="Reference, title, name or email" />
      <Chips
        label="Status"
        options={[
          { key: 'active', label: 'Needs work' },
          { key: 'done', label: 'Done' },
          { key: 'all', label: 'All' },
        ]}
        selected={[status]}
        onToggle={setStatus}
      />
      <Choice<VoiceKind | ''>
        label="Kind"
        value={kind}
        options={[
          { id: '', label: 'Every kind' },
          ...VOICE_KINDS.map((k) => ({ id: k, label: KIND_SHORT[k] })),
        ]}
        onChange={setKind}
      />
      <Choice<'' | 'me' | 'none'>
        label="Assigned to"
        value={assignee}
        options={[
          { id: '', label: 'Anyone' },
          { id: 'me', label: 'Me' },
          { id: 'none', label: 'Nobody yet' },
        ]}
        onChange={setAssignee}
      />
      {!list.items ? (
        <Text tone="muted" style={{ textAlign: 'center' }}>
          {list.missing ? 'Shows when you are connected.' : 'Loading…'}
        </Text>
      ) : !list.items.length ? (
        <EmptyState
          icon="checkmark-done"
          title={status === 'active' && !q ? 'All caught up' : 'Nothing matches'}
          body={
            status === 'active' && !q
              ? 'New submissions show up here as they arrive.'
              : 'Try other filters.'
          }
        />
      ) : (
        list.items.map((s) => (
          <SubmissionRow key={s.id} s={s} team onPress={() => openSubmission(s.id)} />
        ))
      )}
      {list.next ? (
        <Button
          kind="quiet"
          title="Show more"
          busy={list.loadingMore}
          onPress={() => void list.loadMore()}
        />
      ) : null}
    </View>
  );
}

const MOD_LABEL: Record<VoiceModerationView, string> = {
  review: 'To check',
  live: 'Public',
  reported: 'Reported',
  hidden: 'Hidden',
};

function Moderation() {
  const [view, setView] = useState<VoiceModerationView>('review');
  const list = useVoiceList<
    VoiceModerationItem,
    VoicePage<VoiceModerationItem> & { counts: Record<VoiceModerationView, number> }
  >(`/v1/voice-desk/ideas?view=${view}`, (i) => i.idea.ideaId);
  return (
    <View style={{ gap: space.md }}>
      <Text variant="meta" tone="muted">
        Nothing is public until you approve it here. Take out private details before you do; the
        original submission doesn’t change.
      </Text>
      <Chips
        label="Show"
        options={VOICE_MODERATION_VIEWS.map((v) => ({
          key: v,
          label: list.data ? `${MOD_LABEL[v]} (${list.data.counts[v]})` : MOD_LABEL[v],
        }))}
        selected={[view]}
        onToggle={setView}
      />
      {!list.items ? (
        <Text tone="muted" style={{ textAlign: 'center' }}>
          {list.missing ? 'Shows when you are connected.' : 'Loading…'}
        </Text>
      ) : !list.items.length ? (
        <EmptyState
          icon="bulb"
          title="Nothing here"
          body="Ideas people allow to be shown wait here for you."
        />
      ) : (
        list.items.map((m) => <ModerationCard key={m.idea.ideaId} m={m} />)
      )}
      {list.next ? (
        <Button kind="quiet" title="Show more" onPress={() => void list.loadMore()} />
      ) : null}
    </View>
  );
}

function ModerationCard({ m }: { m: VoiceModerationItem }) {
  const { idea } = m;
  const actions = useVoiceActions('/v1/voice-desk');
  const [title, setTitle] = useState(idea.title);
  const [text, setText] = useState(idea.description);
  const [note, setNote] = useState(idea.teamNote);
  const [stage, setStage] = useState<VoiceStage>(idea.stage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = (extra: ModerateIdeaRequest = {}) =>
    void run(() =>
      actions.moderate(idea.ideaId, { title, description: text, teamNote: note, stage, ...extra }),
    );
  return (
    <VoiceCard style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
        <Pressable onPress={() => openSubmission(m.submissionId)} accessibilityRole="link">
          <Text variant="label" tone="accent">
            {m.ref}
          </Text>
        </Pressable>
        {idea.type === 'idea' ? <StagePill stage={idea.stage} /> : null}
        <Text variant="meta" tone="muted">
          From {m.requesterName}, {idea.authorName ? 'shown with their name' : 'shown as Anonymous'}
        </Text>
      </View>
      <Field
        label="Public title"
        value={title}
        onChangeText={setTitle}
        maxLength={VOICE_TITLE_MAX}
        autoCorrect
      />
      <Field
        label="Public text"
        value={text}
        onChangeText={setText}
        maxLength={VOICE_TEXT_MAX}
        multiline
        autoCorrect
      />
      {idea.type === 'idea' ? (
        <Choice
          label="Stage"
          value={stage}
          options={VOICE_STAGES.map((s) => ({ id: s, label: VOICE_STAGE_LABELS[s] }))}
          onChange={setStage}
        />
      ) : null}
      <Field
        label="Public note from the team (optional)"
        value={note}
        onChangeText={setNote}
        maxLength={600}
        autoCorrect
      />
      {m.reports.map((r, i) => (
        <View key={i} style={{ gap: 4 }}>
          <Text variant="label" tone="danger">
            {VOICE_REPORT_REASONS[r.reason]}
            {r.comment ? `: comment “${r.comment.text}”` : ''}
          </Text>
          {r.comment ? (
            <Button
              kind="danger"
              title="Remove comment"
              disabled={busy}
              onPress={() =>
                void run(() => actions.removeComment(idea.ideaId, r.comment!.commentId))
              }
            />
          ) : null}
        </View>
      ))}
      {error ? (
        <Text variant="meta" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button
        title={m.state === 'live' ? 'Save' : 'Approve and publish'}
        busy={busy}
        onPress={() => save(m.state === 'live' ? {} : { state: 'live' })}
      />
      {m.reports.length ? (
        <Button
          kind="quiet"
          title="It’s fine, clear reports"
          disabled={busy}
          onPress={() => save({ clearReports: true })}
        />
      ) : null}
      {m.state !== 'hidden' ? (
        <Button
          kind="quiet"
          title={m.state === 'live' ? 'Hide' : 'Keep private'}
          disabled={busy}
          onPress={() => save({ state: 'hidden' })}
        />
      ) : null}
    </VoiceCard>
  );
}
