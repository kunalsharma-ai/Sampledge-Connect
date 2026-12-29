import { Ionicons } from '@expo/vector-icons';
import {
  HUB_CAMPAIGN_FIGURES,
  SOCIAL_PLATFORM_BY_ID,
  hubCampaignKind,
  type HubCampaign,
  type HubCampaignResults,
  type HubHome,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  Cover,
  HubCard,
  PersonFace,
  PillButton,
  PillTabs,
  count,
  openChannel,
  tryTo,
  useSheet,
} from '../../../components/community/HubBits';
import { campaignWhen } from '../../../components/community/HubCampaigns';
import { HubFeed } from '../../../components/community/HubFeed';
import { Figures } from '../../../components/community/HubLeaderboard';
import { HubPostCard } from '../../../components/community/HubPostCard';
import { PersonLink } from '../../../components/PersonLink';
import { Screen } from '../../../components/Screen';
import { PlatformMark } from '../../../components/SocialMark';
import { Text } from '../../../components/Text';
import { confirmThen } from '../../../lib/confirm';
import { useHubActions, useHubCampaign, useHubRead } from '../../../state/useCommunityHub';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { EmptyState } from '../../../ui/EmptyState';
import { withSection } from '../../../ui/section';
import { LogoLoader } from '../../../components/AnimatedLogo';

type Tab = 'ideas' | 'posts' | 'about' | 'results';
const nothing = () => undefined;

/** One campaign: its goal, ideas and posts, and the results for the people who run it. */
function CampaignScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const { data: x, missing, set } = useHubCampaign(id);
  const { data: home } = useHubRead<HubHome>('');
  const [picked, setTab] = useState<Tab | null>(null);
  const { show, sheet } = useSheet();
  if (!x)
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: 'Campaign' }} />
        {missing ? (
          <EmptyState
            icon="megaphone"
            title="This campaign isn’t available"
            body="It was deleted, it is in channels you can’t see, or you’re offline."
          />
        ) : (
          <LogoLoader color={c.accent} style={{ marginTop: space.xxl }} />
        )}
      </Screen>
    );
  const tab = picked ?? (x.ideas ? 'ideas' : 'posts');
  const places = [x.homeId, ...x.channels.map((y) => y.channelId)];
  const mayPost =
    x.state === 'running'
      ? places.find((p) => home?.channels.some((y) => y.channelId === p && y.can.post))
      : undefined;
  const goals = (['people', 'posts', 'ideas'] as const).filter((k) => x.targets[k]);
  const more = () =>
    show(x.title, [
      {
        label: 'Edit',
        icon: 'create-outline',
        run: () => router.push({ pathname: '/channels/campaign-edit', params: { id } } as Href),
      },
      x.state !== 'over' && {
        label: 'End it now',
        icon: 'stop-circle-outline',
        run: () =>
          confirmThen(
            'End this campaign now?',
            'People can’t share ideas or vote any more. Everything stays readable.',
            'End it',
            () =>
              void tryTo(
                act.updateCampaign(id, { end: true }).then((n) => set(() => n)),
                'Couldn’t end it',
              ),
          ),
      },
      {
        label: 'Delete',
        icon: 'trash-outline',
        run: () =>
          confirmThen(
            'Delete this campaign?',
            'Its page and results go. The posts and ideas stay in their channel.',
            'Delete',
            () =>
              void tryTo(act.deleteCampaign(id), 'Couldn’t delete it').then(
                (ok) => ok && router.back(),
              ),
          ),
      },
    ]);
  const header = (
    <View style={{ gap: space.md }}>
      <View style={{ backgroundColor: c.surface }}>
        <Cover channel={{ cover: x.cover, coverUrl: null }} height={76} />
        <View style={{ padding: space.lg, gap: space.sm }}>
          <Text variant="meta" tone="muted">
            {hubCampaignKind(x.kind).emoji} {hubCampaignKind(x.kind).label} · {campaignWhen(x)}
          </Text>
          <Text variant="title" accessibilityRole="header">
            {x.title}
          </Text>
          {x.goal ? <Text>{x.goal}</Text> : null}
          <Text variant="meta" tone="muted">
            {count(x.counts.people, 'person', 'people')} took part · #{x.hashtag}
          </Text>
          {goals.map((k) => (
            <View key={k} style={{ gap: 4 }}>
              <Text variant="meta" tone="muted">
                {x.counts[k].toLocaleString()} of {x.targets[k]!.toLocaleString()} {k}
              </Text>
              <Bar value={x.counts[k] / x.targets[k]!} />
            </View>
          ))}
          <View style={styles.row}>
            {x.can.idea ? (
              <PillButton
                solid
                icon="bulb-outline"
                title="Share an idea"
                onPress={() =>
                  router.push({ pathname: '/channels/idea', params: { campaign: id } } as Href)
                }
              />
            ) : null}
            {mayPost ? (
              <PillButton
                solid={!x.can.idea}
                icon="create-outline"
                title={`Post with #${x.hashtag}`}
                onPress={() =>
                  router.push({
                    pathname: '/channels/write',
                    params: { channel: mayPost, tag: x.hashtag },
                  })
                }
              />
            ) : null}
          </View>
          {x.votesLeft !== null && x.ideas && x.voting && x.state === 'running' ? (
            <Text variant="meta" tone="muted">
              {x.votesLeft
                ? `You have ${count(x.votesLeft, 'vote')} left.`
                : 'You used all your votes. Take one back to vote for another idea.'}
            </Text>
          ) : null}
        </View>
      </View>
      <PillTabs
        label="Campaign"
        value={tab}
        onChange={setTab}
        tabs={[
          ...(x.ideas ? [{ key: 'ideas' as Tab, label: `Ideas ${x.counts.ideas}` }] : []),
          { key: 'posts', label: `Posts ${x.counts.posts}` },
          { key: 'about', label: 'About' },
          ...(x.can.manage ? [{ key: 'results' as Tab, label: 'Results' }] : []),
        ]}
      />
    </View>
  );
  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          title: 'Campaign',
          headerRight: x.can.manage
            ? () => (
                <Pressable
                  onPress={more}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="More about this campaign"
                  style={{ paddingHorizontal: space.sm }}
                >
                  <Ionicons name="ellipsis-vertical" size={20} color={c.accent} />
                </Pressable>
              )
            : undefined,
        }}
      />
      {tab === 'ideas' || tab === 'posts' ? (
        <HubFeed
          key={tab}
          query={{ view: tab === 'ideas' ? 'ideas' : 'latest', campaignId: id }}
          inChannel={tab === 'ideas'}
          header={header}
          empty={
            tab === 'ideas'
              ? {
                  icon: 'bulb',
                  title: 'No ideas yet',
                  body: x.can.idea
                    ? 'Yours can be the first.'
                    : 'Ideas show here with their votes.',
                }
              : {
                  icon: 'newspaper',
                  title: 'No posts yet',
                  body: `Posts with #${x.hashtag} in the campaign’s channels show here.`,
                }
          }
        />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
          {header}
          <View style={{ padding: space.lg, gap: space.md }}>
            {tab === 'about' ? <About x={x} /> : <Results x={x} />}
          </View>
        </ScrollView>
      )}
      {sheet}
    </Screen>
  );
}
export default withSection('channels', CampaignScreen);

function Bar({ value }: { value: number }) {
  const c = useTheme().theme.colors;
  return (
    <View style={[styles.bar, { backgroundColor: c.surfaceSunken }]}>
      <View
        style={{
          height: 8,
          borderRadius: 4,
          backgroundColor: c.accent,
          width: `${Math.min(100, Math.max(0, value * 100))}%`,
        }}
      />
    </View>
  );
}

function About({ x }: { x: HubCampaign }) {
  return (
    <HubCard style={{ gap: space.lg }}>
      {x.about ? <Text>{x.about}</Text> : null}
      <View style={{ gap: space.sm }}>
        <Text variant="heading">Channels</Text>
        <View style={styles.row}>
          {x.channels.map((y) => (
            <PillButton key={y.channelId} title={y.name} onPress={() => openChannel(y.channelId)} />
          ))}
        </View>
      </View>
      <View style={styles.row}>
        <PersonFace person={x.owner} size={36} />
        <View>
          <Text variant="meta" tone="muted">
            Started by
          </Text>
          <PersonLink userId={x.owner.userId} name={x.owner.name} variant="bodyStrong" />
        </View>
      </View>
    </HubCard>
  );
}

const STATUS: Record<string, string> = {
  draft: 'draft',
  queued: 'planned',
  publishing: 'being published',
  published: 'published',
  failed: 'failed',
  needs_action: 'needs a last step',
  canceled: 'canceled',
};
type Metrics = NonNullable<HubCampaignResults['social']>[number]['accounts'][number]['metrics'];
const reach = (m: Metrics) =>
  (['views', 'likes', 'comments', 'shares'] as const)
    .flatMap((k) => (m && m[k] !== null ? [`${m[k]!.toLocaleString()} ${k}`] : []))
    .join(', ') || 'numbers unavailable';

function Results({ x }: { x: HubCampaign }) {
  const c = useTheme().theme.colors;
  const { data: r, missing } = useHubRead<HubCampaignResults>(`/campaigns/${x.campaignId}/results`);
  const figures = <Figures list={HUB_CAMPAIGN_FIGURES.map((f) => [f.label, x.counts[f.id]])} />;
  if (!r)
    return (
      <>
        {figures}
        {missing ? (
          <EmptyState icon="cloud-offline" title="Couldn’t load the results" />
        ) : (
          <ActivityIndicator color={c.accent} />
        )}
      </>
    );
  const most = Math.max(1, ...r.days.map((d) => d.actions));
  const line = (key: string, left: string, right: string, value: number): ReactNode => (
    <View key={key} style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
        <Text variant="label" style={{ flex: 1 }}>
          {left}
        </Text>
        <Text variant="label" tone="muted">
          {right}
        </Text>
      </View>
      <Bar value={value} />
    </View>
  );
  return (
    <>
      {figures}
      {r.days.length ? (
        <HubCard style={{ gap: space.md }}>
          <Text variant="heading">Day by day</Text>
          {r.days.slice(-31).map((d) =>
            line(
              d.day,
              new Date(`${d.day}T12:00:00`).toLocaleDateString(undefined, {
                day: 'numeric',
                month: 'short',
              }),
              count(d.people, 'person', 'people'),
              d.actions / most,
            ),
          )}
        </HubCard>
      ) : null}
      {r.departments.length ? (
        <HubCard style={{ gap: space.md }}>
          <Text variant="heading">Teams that took part</Text>
          {r.departments.map((d) =>
            line(d.name, d.name, `${d.active} of ${d.people}`, d.people ? d.active / d.people : 0),
          )}
        </HubCard>
      ) : null}
      {r.social ? (
        <HubCard style={{ gap: space.md }}>
          <Text variant="heading">On social media</Text>
          <Text variant="meta" tone="muted">
            Company posts with #{x.hashtag}. These numbers come from the platforms and are not part
            of the ones above.
          </Text>
          {r.social.length ? null : (
            <Text tone="muted">
              No company post uses the hashtag yet. Write one under Social media.
            </Text>
          )}
          {r.social.map((p) => (
            <View key={p.socialPostId} style={{ gap: 4 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: '/channels/social',
                    params: { post: p.socialPostId },
                  } as Href)
                }
              >
                <Text variant="bodyStrong">{p.text || 'Post without words'}</Text>
              </Pressable>
              {p.accounts.map((a, i) => (
                <View key={i} style={[styles.row, { flexWrap: 'nowrap' }]}>
                  <PlatformMark id={a.platform} size={20} />
                  <Text variant="meta" tone="muted" style={{ flex: 1 }}>
                    {a.account || SOCIAL_PLATFORM_BY_ID[a.platform].name}:{' '}
                    {STATUS[a.status] ?? a.status}
                    {a.status === 'published' ? ` · ${reach(a.metrics)}` : ''}
                  </Text>
                </View>
              ))}
              {p.accounts.length ? null : (
                <Text variant="meta" tone="muted">
                  Not sent to an account yet
                </Text>
              )}
            </View>
          ))}
        </HubCard>
      ) : null}
      {r.topPosts.length ? <Text variant="heading">What people liked most</Text> : null}
      {r.topPosts.map((p) => (
        <HubPostCard key={p.postId} post={p} onChange={nothing} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
});
