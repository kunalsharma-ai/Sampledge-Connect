import { Ionicons } from '@expo/vector-icons';
import { HUB_IDEA_STATES, type HubPost } from '@sampledge/contracts';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useHubActions } from '../../state/useCommunityHub';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { PillButton, count, openCampaign, tryTo } from './HubBits';

/** On an idea's card: its votes, what came of it, and the answer. */
export function IdeaBlock({
  post,
  onChange,
}: {
  post: HubPost;
  onChange: (id: string, p: HubPost) => void;
}) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const [busy, setBusy] = useState(false);
  const i = post.idea;
  if (!i) return null;
  const vote = async () => {
    setBusy(true);
    await tryTo(
      act.engage(post.postId, { vote: i.voted ? [] : [0] }).then((p) => p && onChange(p.postId, p)),
      'Couldn’t vote',
    );
    setBusy(false);
  };
  const fg = i.voted ? c.onAccent : c.text;
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.row}>
        <Pressable
          disabled={!i.canVote || busy}
          onPress={() => void vote()}
          accessibilityRole="button"
          accessibilityLabel={`${count(i.votes, 'vote')}${i.canVote ? (i.voted ? ', take your vote back' : ', vote for it') : ''}`}
          accessibilityState={{ selected: i.voted, disabled: !i.canVote }}
          style={[
            styles.vote,
            {
              backgroundColor: i.voted ? c.accent : i.canVote ? 'transparent' : c.surfaceSunken,
              borderColor: i.voted ? c.accent : i.canVote ? c.border : 'transparent',
            },
          ]}
        >
          <Ionicons name={i.voted ? 'thumbs-up' : 'thumbs-up-outline'} size={16} color={fg} />
          <Text variant="label" style={{ color: fg }}>
            {count(i.votes, 'vote')}
          </Text>
        </Pressable>
        {i.state === 'new' ? null : (
          <View style={[styles.state, { backgroundColor: alpha(c.accent, 0.14) }]}>
            <Text variant="label">{HUB_IDEA_STATES.find((s) => s.id === i.state)!.label}</Text>
          </View>
        )}
        {i.canAnswer ? (
          <PillButton
            icon="arrow-undo-outline"
            title={i.answer || i.state !== 'new' ? 'Change the answer' : 'Answer'}
            onPress={() =>
              router.push({ pathname: '/channels/idea', params: { post: post.postId } } as Href)
            }
          />
        ) : null}
      </View>
      {i.answer ? (
        <View style={[styles.answer, { backgroundColor: c.surfaceSunken }]}>
          <Text>{i.answer}</Text>
        </View>
      ) : null}
      {i.campaign ? (
        <Pressable
          onPress={() => openCampaign(i.campaignId)}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text variant="meta" tone="muted">
            For the campaign “{i.campaign}”
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  vote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
  },
  state: {
    minHeight: 34,
    justifyContent: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: 13,
  },
  answer: { borderRadius: radius.md, padding: space.md },
});
