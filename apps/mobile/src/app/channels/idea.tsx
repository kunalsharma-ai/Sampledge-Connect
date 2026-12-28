import {
  HUB_IDEA_STATES,
  HUB_POST_KIND_INFO,
  HUB_TEXT_MAX,
  HUB_TITLE_MAX,
  uuidv7,
  type HubCampaign,
  type HubIdeaState,
  type HubPost,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { MentionInput, namedIn, tryTo, useNameable } from '../../components/community/HubBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { Choice } from '../../components/voice/VoiceBits';
import { useHubActions, useHubCampaign, useHubPost } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

/** Share an idea in a campaign, or answer one as the people behind the campaign. */
function Idea() {
  const { campaign, post } = useLocalSearchParams<{ campaign?: string; post?: string }>();
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: post ? 'Answer this idea' : 'Share an idea' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg }}
        keyboardShouldPersistTaps="handled"
      >
        {post ? <Answer id={post} /> : <Share id={campaign ?? ''} />}
      </ScrollView>
    </Screen>
  );
}
export default withSection('channels', Idea);

function Share({ id }: { id: string }) {
  const { data, missing } = useHubCampaign(id);
  return data ? (
    <ShareForm campaign={data} />
  ) : missing ? (
    <EmptyState icon="megaphone" title="This campaign isn’t available" />
  ) : (
    <ActivityIndicator />
  );
}

function ShareForm({ campaign: c }: { campaign: HubCampaign }) {
  const act = useHubActions();
  const clientId = useRef(uuidv7());
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const place = c.channels.find((x) => x.channelId === c.homeId);
  const people = useNameable(c.homeId, place?.visibility !== 'invite');
  return (
    <>
      <Text tone="muted">
        For “{c.title}”. Everyone in {place?.name ?? 'the channel'} can read it
        {c.voting ? ' and vote' : ''}.
      </Text>
      <Field
        label="Your idea in one line"
        value={title}
        maxLength={HUB_TITLE_MAX}
        autoCorrect
        onChangeText={setTitle}
      />
      <MentionInput
        value={text}
        onChange={setText}
        people={people}
        label="More about it"
        maxLength={HUB_TEXT_MAX}
        placeholder={HUB_POST_KIND_INFO.idea.placeholder}
        style={{ minHeight: 120 }}
      />
      <Button
        title="Share it"
        busy={busy}
        disabled={!title.trim()}
        onPress={async () => {
          setBusy(true);
          const ok = await tryTo(
            act.createPost({
              clientId: clientId.current,
              channelId: c.homeId,
              kind: 'idea',
              campaignId: c.campaignId,
              title: title.trim(),
              text: text.trim(),
              mentionIds: namedIn(text, people),
            }),
            'Couldn’t share it',
          );
          setBusy(false);
          if (ok) router.back();
        }}
      />
    </>
  );
}

function Answer({ id }: { id: string }) {
  const { data, missing } = useHubPost(id);
  return data?.idea ? (
    <AnswerForm post={data} />
  ) : missing || data ? (
    <EmptyState icon="document-text" title="This idea isn’t available" />
  ) : (
    <ActivityIndicator />
  );
}

function AnswerForm({ post }: { post: HubPost }) {
  const act = useHubActions();
  const [state, setState] = useState<HubIdeaState>(post.idea!.state);
  const [answer, setAnswer] = useState(post.idea!.answer);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Text variant="heading">{post.title}</Text>
      <Choice
        label="What happens with it"
        value={state}
        options={HUB_IDEA_STATES.map((s) => ({ id: s.id, label: s.label }))}
        onChange={setState}
      />
      <Field
        label="Your answer (optional)"
        help={`${post.author.name} is told.`}
        multiline
        maxLength={500}
        autoCorrect
        value={answer}
        onChangeText={setAnswer}
      />
      <Button
        title="Save"
        busy={busy}
        onPress={async () => {
          setBusy(true);
          const ok = await tryTo(
            act.answerIdea(post.postId, { state, answer }),
            'Couldn’t save the answer',
          );
          setBusy(false);
          if (ok) router.back();
        }}
      />
    </>
  );
}
