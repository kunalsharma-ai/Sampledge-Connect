import { HUB_LIMITS, HUB_LIMIT_DAYS, HUB_LIMIT_INFO, type HubHome } from '@sampledge/contracts';
import type { HubLimit } from '@sampledge/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { tryTo } from '../../components/community/HubBits';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { Choice } from '../../components/voice/VoiceBits';
import { useHubActions, useHubRead } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { withSection } from '../../ui/section';

type Params = {
  how?: string;
  post?: string;
  comment?: string;
  person?: string;
  name?: string;
  channel?: string;
  where?: string;
};

/** Hiding or removing something with a reason, or limiting a person. */
function Moderate() {
  const p = useLocalSearchParams<Params>();
  const act = useHubActions();
  const manager = !!useHubRead<HubHome>('').data?.manager;
  const [reason, setReason] = useState('');
  const [limit, setLimit] = useState<HubLimit>('posting');
  const [days, setDays] = useState('7');
  const [where, setWhere] = useState<'one' | 'all'>('one');
  const [busy, setBusy] = useState(false);
  const what = p.comment ? 'comment' : 'post';
  const how = p.how === 'hide' ? 'hide' : 'remove';
  const limiting = p.how === 'limit';
  const title = limiting
    ? `Limit ${p.name ?? ''}`
    : how === 'hide'
      ? `Hide this ${what}`
      : `Remove this ${what}`;
  const go = async () => {
    setBusy(true);
    const b = { action: how, reason } as const;
    const work: Promise<unknown> = limiting
      ? act.limitPerson(p.person ?? '', {
          channelId: where === 'all' ? null : (p.channel ?? null),
          limit,
          days: days ? Number(days) : null,
          reason,
        })
      : p.comment
        ? act.moderateComment(p.comment, b)
        : act.moderatePost(p.post ?? '', b);
    const ok = await tryTo(work, 'Couldn’t do that');
    setBusy(false);
    if (ok) router.back();
  };
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg }}
        keyboardShouldPersistTaps="handled"
      >
        <Text tone="muted">
          {limiting
            ? 'They are told what they can’t do, until when, and why.'
            : how === 'hide'
              ? 'It goes out of sight until a moderator decides. Its author is told.'
              : what === 'post'
                ? 'It disappears for everyone. Its author is told and still sees it. You can bring it back.'
                : 'Its words are deleted for good. Its author is told.'}
        </Text>
        {limiting ? (
          <>
            <Choice
              label="What they can’t do"
              value={limit}
              options={HUB_LIMITS.map((l) => ({
                id: l,
                label: `${HUB_LIMIT_INFO[l].label}: ${HUB_LIMIT_INFO[l].hint}`,
              }))}
              onChange={setLimit}
            />
            <Choice
              label="For how long"
              value={days}
              options={[
                ...HUB_LIMIT_DAYS.map((d) => ({
                  id: String(d),
                  label: d === 1 ? '1 day' : `${d} days`,
                })),
                { id: '', label: 'Until I lift it' },
              ]}
              onChange={setDays}
            />
            {manager ? (
              <Choice
                label="Where"
                value={where}
                options={[
                  { id: 'one', label: p.where ?? 'This channel' },
                  { id: 'all', label: 'Every channel' },
                ]}
                onChange={setWhere}
              />
            ) : null}
          </>
        ) : null}
        <Field
          label="Reason (optional)"
          help={limiting ? 'They see it.' : 'The author sees it.'}
          multiline
          maxLength={300}
          value={reason}
          onChangeText={setReason}
        />
        <Button
          title={limiting ? 'Limit' : how === 'hide' ? 'Hide' : 'Remove'}
          kind="danger"
          busy={busy}
          onPress={() => void go()}
        />
      </ScrollView>
    </Screen>
  );
}
export default withSection('channels', Moderate);
