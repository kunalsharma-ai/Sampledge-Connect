import {
  HUB_CAMPAIGN_KINDS,
  HUB_COVERS,
  uuidv7,
  type HubCampaign,
  type HubCampaignKind,
  type HubCoverId,
  type HubHome,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { Chips } from '../../components/Chips';
import { Moment, Row } from '../../components/community/Moment';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { Choice } from '../../components/voice/VoiceBits';
import { useHubActions, useHubCampaign, useHubRead } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

/** Start a campaign, or change one. */
function CampaignEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data: home } = useHubRead<HubHome>('');
  const { data: old, missing } = useHubCampaign(id ?? null);
  // As it was when the form opened: live changes must not undo what is typed.
  const first = useRef<HubCampaign | null>(null);
  first.current ??= old;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: id ? 'Edit the campaign' : 'New campaign' }} />
      {home && (!id || first.current) ? (
        <Form home={home} old={first.current} />
      ) : missing ? (
        <EmptyState icon="megaphone" title="This campaign isn’t available" />
      ) : (
        <LogoLoader style={{ marginTop: space.xxl }} />
      )}
    </Screen>
  );
}
export default withSection('channels', CampaignEdit);

const num = (v: string, max = 1_000_000) =>
  Math.min(max, Math.floor(Number(v.replace(/\D/g, '')) || 0));

function Form({ home, old }: { home: HubHome; old: HubCampaign | null }) {
  const act = useHubActions();
  const clientId = useRef(uuidv7());
  const mine = home.channels.filter((x) => x.can.manage && !x.archived);
  const [f, setF] = useState(() => ({
    kind: old?.kind ?? ('ideas' as HubCampaignKind),
    title: old?.title ?? '',
    goal: old?.goal ?? '',
    about: old?.about ?? '',
    hashtag: old?.hashtag ?? '',
    cover: old?.cover ?? ('indigo' as HubCoverId),
    homeId: old?.homeId ?? (mine.length === 1 ? mine[0]!.channelId : ''),
    also: old?.channels.map((x) => x.channelId).filter((x) => x !== old.homeId) ?? [],
    startsAt: old && old.state !== 'upcoming' ? null : (old?.startsAt ?? null),
    endsAt: old?.endsAt ?? null,
    ideas: old?.ideas ?? true,
    voting: old?.voting ?? true,
    votesEach: old?.votesEach ?? 0,
    people: old?.targets.people ?? 0,
    posts: old?.targets.posts ?? 0,
    ideasGoal: old?.targets.ideas ?? 0,
    tell: true,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (p: Partial<typeof f>) => setF((now) => ({ ...now, ...p }));
  const save = async () => {
    if (!f.homeId) return setError('Choose the channel it lives in.');
    if (!f.title.trim()) return setError('Give the campaign a name.');
    if (!f.hashtag.trim()) return setError('Choose a hashtag.');
    setError(null);
    setBusy(true);
    const body = {
      kind: f.kind,
      title: f.title,
      goal: f.goal,
      about: f.about,
      hashtag: f.hashtag,
      cover: f.cover,
      channelIds: [f.homeId, ...f.also],
      endsAt: f.endsAt,
      ideas: f.ideas,
      voting: f.voting,
      votesEach: f.votesEach || null,
      targets: { people: f.people || null, posts: f.posts || null, ideas: f.ideasGoal || null },
    };
    try {
      if (old) {
        await act.updateCampaign(old.campaignId, {
          ...body,
          ...(f.startsAt ? { startsAt: f.startsAt } : {}),
        });
        router.back();
      } else {
        const made = await act.createCampaign({
          ...body,
          clientId: clientId.current,
          startsAt: f.startsAt,
          tell: f.tell,
        });
        router.replace({
          pathname: '/channels/campaign/[id]',
          params: { id: made.campaignId },
        } as Href);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
      testID="hub-campaign-form"
    >
      <Choice
        label="Kind of campaign"
        value={f.kind}
        options={HUB_CAMPAIGN_KINDS.map((k) => ({
          id: k.id,
          label: `${k.emoji} ${k.label}: ${k.hint}`,
        }))}
        onChange={(kind) =>
          patch({
            kind,
            ...(old ? {} : { ideas: HUB_CAMPAIGN_KINDS.find((k) => k.id === kind)!.ideas }),
          })
        }
      />
      <Field
        label="Name"
        value={f.title}
        maxLength={100}
        autoCorrect
        placeholder="A better website"
        onChangeText={(title) => patch({ title })}
      />
      <Field
        label="Goal"
        help="What it should achieve, in one line."
        value={f.goal}
        maxLength={200}
        autoCorrect
        placeholder="Ten ideas we can build this spring"
        onChangeText={(goal) => patch({ goal })}
      />
      <Field
        label="About it"
        multiline
        autoCorrect
        maxLength={3000}
        value={f.about}
        onChangeText={(about) => patch({ about })}
      />
      <Field
        label="Hashtag"
        help="Posts with it belong to the campaign, in its channels and on the company’s social media."
        value={f.hashtag}
        maxLength={51}
        autoCapitalize="none"
        placeholder="#betterwebsite"
        onChangeText={(v) => patch({ hashtag: v.replace(/\s/g, '') })}
      />
      {old ? null : (
        <Choice
          label="Channel, ideas are shared here"
          value={f.homeId}
          options={mine.map((x) => ({ id: x.channelId, label: x.name }))}
          onChange={(homeId) => patch({ homeId, also: f.also.filter((x) => x !== homeId) })}
        />
      )}
      {mine.some((x) => x.channelId !== f.homeId) ? (
        <>
          <Text variant="label">Also in</Text>
          <Chips
            multi
            label="Also in"
            options={mine
              .filter((x) => x.channelId !== f.homeId)
              .map((x) => ({ key: x.channelId, label: x.name }))}
            selected={f.also}
            onToggle={(id) =>
              patch({
                also: f.also.includes(id)
                  ? f.also.filter((x) => x !== id)
                  : [...f.also, id].slice(0, 19),
              })
            }
          />
        </>
      ) : null}
      {old && old.state !== 'upcoming' ? null : (
        <Moment
          label="Start later"
          day="Starts on"
          value={f.startsAt}
          days={1}
          onChange={(startsAt) => patch({ startsAt })}
        />
      )}
      <Moment
        label="It ends"
        day="Last day"
        value={f.endsAt}
        days={30}
        onChange={(endsAt) => patch({ endsAt })}
      />
      <Row label="Collect ideas" value={f.ideas} onChange={(ideas) => patch({ ideas })} />
      {f.ideas ? (
        <Row
          label="People vote for ideas"
          value={f.voting}
          onChange={(voting) => patch({ voting })}
        />
      ) : null}
      {f.ideas && f.voting ? (
        <Field
          label="Votes for each person"
          help="0 means as many as they like."
          keyboardType="number-pad"
          value={String(f.votesEach)}
          onChangeText={(v) => patch({ votesEach: num(v, 50) })}
        />
      ) : null}
      {old ? null : (
        <Row
          label="Tell the followers when it starts"
          value={f.tell}
          onChange={(tell) => patch({ tell })}
        />
      )}
      <Text variant="heading">What you want to reach (optional)</Text>
      {(
        [
          ['people', 'People'],
          ['posts', 'Posts'],
          ['ideasGoal', 'Ideas'],
        ] as const
      ).map(([k, label]) => (
        <Field
          key={k}
          label={label}
          keyboardType="number-pad"
          value={f[k] ? String(f[k]) : ''}
          onChangeText={(v) => patch({ [k]: num(v) })}
        />
      ))}
      <Choice
        label="Colour"
        value={f.cover}
        options={HUB_COVERS.map((x) => ({ id: x.id, label: x.label }))}
        onChange={(cover) => patch({ cover })}
      />
      {error ? (
        <Text variant="label" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <Button title={old ? 'Save' : 'Create'} busy={busy} onPress={() => void save()} />
    </ScrollView>
  );
}
