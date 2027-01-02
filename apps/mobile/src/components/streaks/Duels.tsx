import type { ChallengePeople, StreakDuel } from '@sampledge/contracts';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useDuels, useStreaksApi } from '../../lib/streaks';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Text } from '../Text';
import { Panel, RingPhoto, openAchiever } from './SphereBits';

const RESULT = {
  won: 'You won 🏆',
  lost: 'They kept more days',
  both: 'You both made it 🎉',
  tie: 'A tie',
} as const;
const STATUS: Record<Exclude<StreakDuel['status'], 'done' | 'active'>, string> = {
  pending: 'Waiting for an answer',
  declined: 'Declined',
  cancelled: 'Ended early',
  expired: 'Never answered',
};

/** Streak challenges between you and one other person. */
export function Duels() {
  const c = useTheme().theme.colors;
  const api = useStreaksApi();
  const { data, reload } = useDuels();
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const answer = async (id: string, a: 'accept' | 'decline' | 'cancel') => {
    setBusy(true);
    try {
      await api.answerDuel(id, a);
      await reload();
      if (a === 'accept') Alert.alert('It’s on!', 'It starts tomorrow.');
    } catch (e) {
      Alert.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const live = data?.filter((d) => d.status === 'pending' || d.status === 'active') ?? [];
  const past = data?.filter((d) => !live.includes(d)) ?? [];
  return (
    <View style={{ gap: space.sm }} testID="duels">
      <Text variant="heading">⚔️ You against someone</Text>
      {data && !data.length ? (
        <Text tone="muted">
          Open anyone’s achievements and tap Challenge to keep a streak together for 7, 14 or 30
          days.
        </Text>
      ) : null}
      {[...live, ...(all ? past : past.slice(0, 2))].map((d) => (
        <Panel key={d.id} testID="duel">
          <View style={{ gap: 2 }}>
            <Text variant="bodyStrong">
              {d.emoji} {d.title}, {d.days} days
            </Text>
            <Text variant="meta" tone="muted">
              {d.status === 'active'
                ? `${d.start} to ${d.end}`
                : d.status === 'done'
                  ? RESULT[d.result!]
                  : STATUS[d.status]}
            </Text>
          </View>
          {[d.me, d.them].map((side) => (
            <View
              key={side.person.userId}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              <RingPhoto person={side.person} size={30} />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                    {side.person.me ? 'You' : side.person.name}
                  </Text>
                  <Text variant="label">
                    {side.days.length}/{d.days}
                  </Text>
                </View>
                <View
                  style={{
                    height: 7,
                    borderRadius: 4,
                    overflow: 'hidden',
                    backgroundColor: c.surfaceSunken,
                  }}
                >
                  <View
                    style={{
                      height: '100%',
                      width: `${(side.days.length / d.days) * 100}%`,
                      backgroundColor: side.person.me ? '#f97316' : '#bd6236',
                    }}
                  />
                </View>
              </View>
            </View>
          ))}
          {d.status === 'pending' && !d.mine ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                title="Accept"
                busy={busy}
                style={{ flex: 1 }}
                onPress={() => void answer(d.id, 'accept')}
              />
              <Button
                title="Not now"
                kind="quiet"
                disabled={busy}
                style={{ flex: 1 }}
                onPress={() => void answer(d.id, 'decline')}
              />
            </View>
          ) : d.status === 'active' || d.status === 'pending' ? (
            <Button
              title="End challenge"
              kind="quiet"
              disabled={busy}
              onPress={() => void answer(d.id, 'cancel')}
            />
          ) : null}
        </Panel>
      ))}
      {!all && past.length > 2 ? (
        <Button
          title={`Show ${past.length - 2} earlier`}
          kind="quiet"
          onPress={() => setAll(true)}
        />
      ) : null}
    </View>
  );
}

/** Who else is on a community challenge. */
export function ChallengePeopleLine({ id }: { id: string }) {
  const api = useStreaksApi();
  const [d, setD] = useState<ChallengePeople | null>(null);
  if (!d)
    return (
      <Pressable
        accessibilityRole="button"
        hitSlop={6}
        onPress={() => void api.challengePeople(id).then(setD, () => undefined)}
      >
        <Text variant="label" tone="accent">
          Who’s taking part
        </Text>
      </Pressable>
    );
  return (
    <View style={{ gap: 8 }}>
      <Text variant="meta" tone="muted">
        {d.joined} taking part · {d.completed} finished
      </Text>
      {d.people.slice(0, 5).map((p) => (
        <Pressable
          key={p.person.userId}
          accessibilityRole="button"
          onPress={() => openAchiever(p.person.userId)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
        >
          <RingPhoto person={p.person} size={26} press={false} />
          <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
            {p.person.me ? 'You' : p.person.name}
          </Text>
          <Text variant="label">{p.done ? '✓' : `${p.pct}%`}</Text>
        </Pressable>
      ))}
    </View>
  );
}
