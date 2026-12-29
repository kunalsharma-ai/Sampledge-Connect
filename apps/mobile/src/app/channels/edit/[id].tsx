import {
  HUB_CHANNEL_TYPE_INFO,
  HUB_TYPE_VISIBILITY,
  type HubChannelPage,
  type HubChannelType,
  type HubHome,
} from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { Button } from '../../../components/Button';
import {
  DetailFields,
  LookFields,
  RuleFields,
  tagsOf,
  type ChannelDraft,
} from '../../../components/community/ChannelForm';
import { tryTo } from '../../../components/community/HubBits';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { Choice } from '../../../components/voice/VoiceBits';
import { useHubActions, useHubRead } from '../../../state/useCommunityHub';
import { space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { EmptyState } from '../../../ui/EmptyState';
import { withSection } from '../../../ui/section';
import { LogoLoader } from '../../../components/AnimatedLogo';

/** What a channel's page shows and allows. Name, icon and people belong to its chat. */
function EditChannel() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const channel = useHubRead<HubChannelPage>(`/channels/${id}`);
  const home = useHubRead<HubHome>('');
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Channel settings' }} />
      {channel.data?.can.manage && home.data ? (
        <Form channel={channel.data} home={home.data} />
      ) : channel.data || channel.missing ? (
        <EmptyState icon="lock-closed" title="Only channel admins can change this" />
      ) : (
        <LogoLoader style={{ marginTop: space.xxl }} />
      )}
    </Screen>
  );
}
export default withSection('channels', EditChannel);

function Form({ channel: ch, home }: { channel: HubChannelPage; home: HubHome }) {
  const c = useTheme().theme.colors;
  const act = useHubActions();
  const [d, setD] = useState<ChannelDraft>({
    type: ch.type,
    name: ch.name,
    about: ch.about,
    category: ch.category,
    tags: ch.tags.join(', '),
    departmentId: ch.departmentId,
    rules: ch.rules,
    cover: ch.cover,
    coverUrl: ch.coverUrl,
  });
  const set = (p: Partial<ChannelDraft>) => setD((x) => ({ ...x, ...p }));
  const [featured, setFeatured] = useState(ch.featured);
  const [busy, setBusy] = useState(false);
  const types = (Object.keys(HUB_TYPE_VISIBILITY) as HubChannelType[]).filter(
    (t) =>
      HUB_TYPE_VISIBILITY[t].includes(ch.visibility) &&
      (t !== 'company' || home.manager || t === ch.type),
  );
  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
    >
      <LookFields d={d} set={set} icon={ch.icon} />
      {types.length > 1 ? (
        <Choice
          label="Kind"
          value={d.type}
          options={types.map((t) => ({ id: t, label: HUB_CHANNEL_TYPE_INFO[t].label }))}
          onChange={(type) => set({ type })}
        />
      ) : null}
      <DetailFields d={d} set={set} departments={home.departments} named={false} />
      <RuleFields d={d} set={set} />
      {ch.can.feature && ch.visibility === 'open' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Text variant="label">Put forward in Discover</Text>
            <Text variant="meta" tone="muted">
              Shown first to everyone.
            </Text>
          </View>
          <Switch
            value={featured}
            onValueChange={setFeatured}
            trackColor={{ true: c.accent }}
            accessibilityLabel="Put forward in Discover"
          />
        </View>
      ) : null}
      <Button
        title="Save"
        busy={busy}
        onPress={async () => {
          setBusy(true);
          const ok = await tryTo(
            act.updateChannel(ch.channelId, {
              type: d.type,
              about: d.about.trim(),
              category: d.category,
              tags: tagsOf(d.tags),
              departmentId: d.type === 'department' ? d.departmentId : null,
              rules: d.rules,
              cover: d.cover,
              ...(d.coverImageId !== undefined ? { coverImageId: d.coverImageId } : {}),
              ...(ch.can.feature && featured !== ch.featured ? { featured } : {}),
            }),
            'Couldn’t save the channel',
          );
          setBusy(false);
          if (ok) router.back();
        }}
      />
      {ch.me.role ? (
        <Button
          title="Name, icon and people"
          kind="quiet"
          icon="information-circle-outline"
          onPress={() =>
            router.push({ pathname: '/conversation-info/[id]', params: { id: ch.channelId } })
          }
        />
      ) : null}
    </ScrollView>
  );
}
