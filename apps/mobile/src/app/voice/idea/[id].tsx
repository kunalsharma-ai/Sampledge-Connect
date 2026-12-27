import { Ionicons } from '@expo/vector-icons';
import {
  VOICE_COMMENT_MAX,
  VOICE_REACTIONS,
  VOICE_REPORT_REASONS,
  notificationLink,
  voiceSectionLabel,
  type VoiceComment,
  type VoiceIdea,
  type VoiceReportReason,
} from '@sampledge/contracts';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Button } from '../../../components/Button';
import { Field } from '../../../components/ChannelBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { VoteButton, byline, useIdeaMe } from '../../../components/voice/IdeaSphere';
import {
  KindIcon,
  Pill,
  StageBar,
  StagePill,
  VoiceCard,
  VoiceText,
  when,
} from '../../../components/voice/VoiceBits';
import { useWorkspace } from '../../../state/AppProvider';
import { useVoice, useVoiceActions, useVoiceList, useVoicePending } from '../../../state/useVoice';
import { alpha, radius, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { EmptyState } from '../../../ui/EmptyState';
import { withSection } from '../../../ui/section';

function IdeaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: idea, missing } = useVoice<VoiceIdea>(`/v1/voice/ideas/${id}`);
  if (idea) return <Idea idea={idea} />;
  return (
    <Screen edges={['bottom']}>
      {missing ? (
        <EmptyState
          icon="bulb"
          title="This idea isn’t here any more"
          body="Or check your connection."
        />
      ) : (
        <Text tone="muted" style={{ textAlign: 'center', marginTop: space.xl }}>
          Loading…
        </Text>
      )}
    </Screen>
  );
}
export default withSection('voice', IdeaScreen);

function Idea({ idea }: { idea: VoiceIdea }) {
  const id = idea.ideaId;
  const c = useTheme().theme.colors;
  const { engine } = useWorkspace();
  const comments = useVoiceList<VoiceComment>(`/v1/voice/ideas/${id}/comments`, (x) => x.commentId);
  const actions = useVoiceActions();
  const { me } = useIdeaMe(idea);
  const waiting = useVoicePending().filter((p) => p.path.endsWith(`/ideas/${id}/comments`));
  const [text, setText] = useState('');
  const [report, setReport] = useState<{ commentId: string | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // One address serves the app and its API, so the web's link starts with this server.
  const link = `${new URL(engine.absoluteUrl('/')).origin}${notificationLink({ kind: 'voice_idea', voiceId: id })}`;
  const reasons = (
    <VoiceCard style={{ gap: space.sm }}>
      <Text variant="bodyStrong">
        {report?.commentId ? 'Report this comment' : 'Report this idea'}
      </Text>
      <Text variant="meta" tone="muted">
        The team looks at it. Nobody else sees that you reported it.
      </Text>
      {(Object.keys(VOICE_REPORT_REASONS) as VoiceReportReason[]).map((r) => (
        <Button
          key={r}
          kind="quiet"
          title={VOICE_REPORT_REASONS[r]}
          onPress={() => {
            void actions.report(id, r, report?.commentId ?? null);
            setReport(null);
            setNotice('Thank you. The team will look at it.');
          }}
        />
      ))}
      <Button kind="quiet" title="Cancel" onPress={() => setReport(null)} />
    </VoiceCard>
  );
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {notice ? (
          <Text accessibilityRole="alert" tone="accent">
            {notice}
          </Text>
        ) : null}
        <VoiceCard style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            {idea.type === 'idea' ? <VoteButton idea={idea} /> : <KindIcon kind="kudos" />}
            <View style={{ flex: 1, gap: 6 }}>
              <Text variant="title">{idea.title}</Text>
              {idea.type === 'idea' ? <StagePill stage={idea.stage} /> : null}
              <Text variant="meta" tone="muted">
                {[byline(idea), when(idea.createdAt), voiceSectionLabel(idea.sectionId)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          </View>
          {idea.type === 'idea' ? <StageBar stage={idea.stage} /> : null}
          <VoiceText text={idea.description} />
          {idea.teamNote ? (
            <View
              style={[
                styles.note,
                { backgroundColor: alpha(c.accent, 0.12), borderColor: alpha(c.accent, 0.4) },
              ]}
            >
              <Text variant="label">From the team</Text>
              <VoiceText text={idea.teamNote} />
            </View>
          ) : null}
          <View style={styles.wrap}>
            {VOICE_REACTIONS.map((r) => {
              const on = me.reaction === r;
              const n = (idea.reactions[r] ?? 0) + (on ? 1 : 0) - (idea.me.reaction === r ? 1 : 0);
              return (
                <Pressable
                  key={r}
                  onPress={() => void actions.engage(id, { reaction: on ? null : r })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`React with ${r}`}
                  style={[
                    styles.reaction,
                    {
                      borderColor: on ? c.accent : c.border,
                      backgroundColor: on ? alpha(c.accent, 0.14) : 'transparent',
                    },
                  ]}
                >
                  <Text>{n > 0 ? `${r} ${n}` : r}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.wrap}>
            <Button
              kind="quiet"
              icon={me.follow ? 'notifications-off-outline' : 'notifications-outline'}
              title={me.follow ? 'Stop following' : 'Follow'}
              onPress={() => void actions.engage(id, { follow: !me.follow })}
            />
            <Button
              kind="quiet"
              icon="share-social-outline"
              title="Share"
              onPress={() =>
                void Share.share({ message: `${idea.title}\n${link}` }).catch(() => undefined)
              }
            />
            {!idea.mine ? (
              <Button
                kind="quiet"
                icon="flag-outline"
                title="Report"
                onPress={() => setReport({ commentId: null })}
              />
            ) : null}
          </View>
        </VoiceCard>
        {report && !report.commentId ? reasons : null}
        <Text variant="heading">Comments ({idea.comments})</Text>
        {(comments.items ?? []).map((x) => (
          <View key={x.commentId} style={{ gap: space.sm }}>
            <VoiceCard style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Text variant="label">{x.authorName}</Text>
                {x.team ? <Pill text="Team" tone="accent" /> : null}
                <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                  {when(x.createdAt)}
                </Text>
                <Pressable
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={x.mine ? 'Delete my comment' : 'Report this comment'}
                  onPress={() =>
                    x.mine
                      ? void actions
                          .removeComment(id, x.commentId)
                          .catch((e: Error) => setNotice(e.message))
                      : setReport({ commentId: x.commentId })
                  }
                >
                  <Ionicons
                    name={x.mine ? 'trash-outline' : 'flag-outline'}
                    size={16}
                    color={c.textMuted}
                  />
                </Pressable>
              </View>
              <VoiceText text={x.text} />
            </VoiceCard>
            {report?.commentId === x.commentId ? reasons : null}
          </View>
        ))}
        {waiting.map((p) => (
          <VoiceCard key={p.id} style={{ borderStyle: 'dashed' }}>
            <VoiceText text={(p.body as { text: string }).text} />
            <Text variant="meta" tone={p.failed ? 'danger' : 'subtle'}>
              {p.failed ? `Not sent: ${p.error}` : 'Waiting to send'}
            </Text>
          </VoiceCard>
        ))}
        {comments.next ? (
          <Button
            kind="quiet"
            title="More comments"
            busy={comments.loadingMore}
            onPress={() => void comments.loadMore()}
          />
        ) : null}
        {idea.canComment ? (
          <>
            <Field
              label="Add a comment"
              help="Everyone who sees the idea can read it, with your name."
              value={text}
              onChangeText={setText}
              maxLength={VOICE_COMMENT_MAX}
              multiline
              autoCorrect
            />
            <Button
              title="Send"
              icon="send"
              disabled={!text.trim()}
              onPress={() => {
                void actions.comment(id, text.trim());
                setText('');
              }}
            />
          </>
        ) : (
          <Text tone="muted">Comments are switched off.</Text>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg, paddingBottom: 60 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  note: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: space.md,
    gap: 4,
  },
  reaction: {
    borderWidth: 1,
    borderRadius: radius.pill,
    minHeight: 38,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
});
