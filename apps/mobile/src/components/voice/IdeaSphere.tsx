import { Ionicons } from '@expo/vector-icons';
import {
  VOICE_IDEA_VIEWS,
  stripFormatting,
  voiceSectionLabel,
  type VoiceIdea,
  type VoiceIdeaMe,
  type VoiceIdeaView,
} from '@sampledge/contracts';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useVoiceActions, useVoiceList, useVoicePending } from '../../state/useVoice';
import { radius, space, type as typeScale } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { Button } from '../Button';
import { Chips } from '../Chips';
import { Text } from '../Text';
import { KindIcon, StagePill, VoiceCard } from './VoiceBits';

/** The person's choice at once, before the server answers. */
export function useIdeaMe(idea: VoiceIdea) {
  const waiting = useVoicePending().filter((p) => p.path.endsWith(`/ideas/${idea.ideaId}/me`));
  const me: VoiceIdea['me'] = Object.assign(
    { ...idea.me },
    ...waiting.map((p) => p.body as VoiceIdeaMe),
  );
  return { me, votes: idea.votes + (me.vote ? 1 : 0) - (idea.me.vote ? 1 : 0) };
}

export function VoteButton({ idea }: { idea: VoiceIdea }) {
  const c = useTheme().theme.colors;
  const actions = useVoiceActions();
  const { me, votes } = useIdeaMe(idea);
  const fg = me.vote ? c.onAccent : c.text;
  return (
    <Pressable
      onPress={() => void actions.engage(idea.ideaId, { vote: !me.vote })}
      testID="voice-vote"
      accessibilityRole="button"
      accessibilityState={{ selected: me.vote }}
      aria-pressed={me.vote}
      accessibilityLabel={`Support this idea. ${votes} ${votes === 1 ? 'person supports' : 'people support'} it`}
      style={({ pressed }) => [
        styles.vote,
        {
          backgroundColor: me.vote ? c.accent : c.surfaceRaised,
          borderColor: me.vote ? c.accent : c.border,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        },
      ]}
    >
      <Ionicons name="chevron-up" size={20} color={fg} />
      <Text variant="bodyStrong" style={{ color: fg }}>
        {votes}
      </Text>
    </Pressable>
  );
}

export const byline = (i: VoiceIdea) =>
  i.mine && !i.authorName ? 'You (anonymous)' : (i.authorName ?? 'Anonymous');

/** A search box whose words arrive a moment after the last key. */
export function useSearch(): [string, (v: string) => void, string] {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(id);
  }, [text]);
  return [text, setText, q];
}

export function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const c = useTheme().theme.colors;
  return (
    <View style={[styles.search, { borderColor: c.border, backgroundColor: c.surfaceSunken }]}>
      <Ionicons name="search" size={18} color={c.textSubtle} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor={c.textSubtle}
        accessibilityLabel={label}
        style={[typeScale.body, { flex: 1, color: c.text, paddingVertical: 10 }]}
      />
    </View>
  );
}

/** IdeaSphere: public ideas (or thank-yous in Kudos Corner), only ever the approved copies. */
export function IdeaSphere({ type }: { type: 'idea' | 'kudos' }) {
  const c = useTheme().theme.colors;
  const kudos = type === 'kudos';
  const [view, setView] = useState<VoiceIdeaView>(kudos ? 'recent' : 'trending');
  const [text, setText, q] = useSearch();
  const params = new URLSearchParams({ type, view });
  if (q) params.set('q', q);
  const list = useVoiceList<VoiceIdea>(`/v1/voice/ideas?${params}`, (i) => i.ideaId);
  const write = () => router.push({ pathname: '/voice/new', params: { kind: type } });
  return (
    <View style={{ gap: space.md }}>
      {!kudos ? (
        <Text variant="meta" tone="muted">
          Your support shows the team what matters. It doesn’t guarantee that an idea is built; the
          team also looks at effort, safety and what fits SampConnect.
        </Text>
      ) : null}
      <SearchBox
        value={text}
        onChange={setText}
        label={kudos ? 'Search thank-yous' : 'Search ideas before adding one'}
      />
      {!kudos ? (
        <Chips
          label="Show"
          options={VOICE_IDEA_VIEWS.map((v) => ({ key: v.id, label: v.label }))}
          selected={[view]}
          onToggle={setView}
        />
      ) : null}
      <Button icon="add" title={kudos ? 'Say thank you' : 'Share an idea'} onPress={write} />
      {!list.items ? (
        <Text tone="muted" style={{ textAlign: 'center' }}>
          {list.missing ? 'Shows when you are connected.' : 'Loading…'}
        </Text>
      ) : !list.items.length ? (
        <EmptyState
          icon={kudos ? 'heart' : 'bulb'}
          title={q ? 'Nothing matches' : kudos ? 'No public thank-yous yet' : 'No ideas here yet'}
          body={
            q
              ? 'Try other words, or be the first to suggest it.'
              : 'Ideas appear here once their author allows it and the team has checked them.'
          }
        />
      ) : (
        list.items.map((i) => (
          <VoiceCard key={i.ideaId} style={{ flexDirection: 'row', gap: space.md }}>
            {kudos ? <KindIcon kind="kudos" size={36} /> : <VoteButton idea={i} />}
            <Pressable
              style={{ flex: 1, gap: 4 }}
              testID="idea-card"
              accessibilityRole="button"
              accessibilityLabel={i.title}
              onPress={() =>
                router.push({ pathname: '/voice/idea/[id]', params: { id: i.ideaId } })
              }
            >
              <Text variant="bodyStrong">{i.title}</Text>
              <Text variant="meta" tone="muted" numberOfLines={2}>
                {stripFormatting(i.description)}
              </Text>
              <View style={styles.meta}>
                {!kudos ? <StagePill stage={i.stage} /> : null}
                <Text variant="meta" tone="muted" style={{ flexShrink: 1 }}>
                  {[
                    byline(i),
                    voiceSectionLabel(i.sectionId),
                    `${i.comments} ${i.comments === 1 ? 'comment' : 'comments'}`,
                    i.scope === 'org' ? 'Your workspace only' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </Pressable>
            <Ionicons name="chevron-forward" size={16} color={c.textSubtle} />
          </VoiceCard>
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

const styles = StyleSheet.create({
  vote: {
    width: 52,
    minHeight: 60,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
  },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
});
