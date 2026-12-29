import type { HubHome } from '@sampledge/contracts';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '../../components/Button';
import { Field } from '../../components/ChannelBits';
import { tryTo } from '../../components/community/HubBits';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Screen } from '../../components/Screen';
import { Choice } from '../../components/voice/VoiceBits';
import { useDirectory } from '../../state/hooks';
import { useHubActions, useHubRead } from '../../state/useCommunityHub';
import { space } from '../../theme/themes';
import { withSection } from '../../ui/section';
import { LogoLoader } from '../../components/AnimatedLogo';

/** People who run a channel give a colleague a badge. */
function GiveBadge() {
  const act = useHubActions();
  const people = useDirectory();
  const { data: home } = useHubRead<HubHome>('');
  const badges = home?.settings.recognition.badges.filter((b) => !b.metric) ?? [];
  const [picked, setPicked] = useState('');
  const [to, setTo] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const badgeId = picked || badges[0]?.id || '';
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Give a badge' }} />
      {home ? (
        <View style={{ flex: 1, padding: space.lg, gap: space.md }}>
          <Choice
            label="Badge"
            value={badgeId}
            options={badges.map((b) => ({ id: b.id, label: `${b.emoji} ${b.name}` }))}
            onChange={setPicked}
          />
          <Field
            label="Why they get it (optional)"
            value={note}
            maxLength={200}
            autoCorrect
            onChangeText={setNote}
          />
          <View style={{ flex: 1 }}>
            <PeoplePicker
              people={people.filter((p) => p.userId !== home.me.userId)}
              selected={to}
              onChange={(ids) => setTo(ids.slice(-1))}
            />
          </View>
          <Button
            title="Give it"
            disabled={!to.length || !badgeId}
            busy={busy}
            onPress={async () => {
              setBusy(true);
              const ok = await tryTo(
                act.giveBadge({ badgeId, userId: to[0]!, note }),
                'Couldn’t give it',
              );
              setBusy(false);
              if (ok) router.back();
            }}
          />
        </View>
      ) : (
        <LogoLoader style={{ marginTop: space.xxl }} />
      )}
    </Screen>
  );
}
export default withSection('channels', GiveBadge);
