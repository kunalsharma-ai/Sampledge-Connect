import {
  LIVE_EVENT_REMINDERS,
  liveAudienceLabel,
  liveCategoryLabel,
  type LiveEvent,
  type LiveEventMe,
} from '@sampledge/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../../components/Button';
import { Chips } from '../../../components/Chips';
import { LiveBadge, LiveCover, LiveOffline } from '../../../components/live/LiveBits';
import { ListState, liveTo, liveWhen } from '../../../components/live/LiveCards';
import { SwitchRow } from '../../../components/live/LiveFields';
import { PersonLine } from '../../../components/live/LivePeoplePick';
import { useShareLive } from '../../../components/live/LiveStage';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { confirmThen } from '../../../lib/confirm';
import { deviceTimeZone } from '../../../lib/time';
import {
  useAttempt,
  useLiveData,
  useLiveLater,
  useLiveQueued,
  useLiveSend,
} from '../../../state/useLive';
import { radius, space } from '../../../theme/themes';
import { withSection } from '../../../ui/section';

const reminderLabel = (m: number) =>
  m === 0
    ? 'When it starts'
    : m === 1440
      ? 'One day before'
      : m === 60
        ? 'One hour before'
        : `${m} minutes before`;

/** One planned broadcast: register, reminder, calendar; the host starts, changes or cancels it. */
function PlannedLive() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const got = useLiveData<LiveEvent>(`/events/${id}`, 30_000);
  const send = useLiveSend();
  const later = useLiveLater();
  // An answer that waits for a connection shows here already.
  const queued = useLiveQueued().findLast((a) => a.path.endsWith(`/events/${id}/me`));
  const share = useShareLive();
  const { error, busy, run } = useAttempt();
  const [mine, setMine] = useState<LiveEvent | null>(null);
  useEffect(() => setMine(null), [got.data]);
  const e =
    mine ??
    (got.data && queued
      ? { ...got.data, me: { ...got.data.me, ...(queued.body as LiveEvent['me']) } }
      : got.data);
  if (!e)
    return (
      <Screen edges={['bottom']}>
        <ListState of={got} what="this broadcast" />
      </Screen>
    );
  const answer = (p: Partial<LiveEventMe>) =>
    void run(async () => {
      const me = { ...e.me, ...p };
      const label = me.going ? `Register for “${e.title}”` : `Your answer to “${e.title}”`;
      const saved = await later<LiveEvent>('POST', `/events/${id}/me`, label, me);
      if (saved) setMine(saved);
    });
  const open = e.state === 'scheduled' || e.state === 'live';
  return (
    <Screen edges={['bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 60 }}>
        <LiveOffline />
        <View style={styles.cover}>
          <LiveCover live={{ path: `/events/${id}`, hasCover: e.hasCover, category: e.category }} />
          <View style={{ padding: 10, flexDirection: 'row' }}>
            {e.state === 'live' ? <LiveBadge /> : null}
          </View>
        </View>
        <Text variant="title">{e.title}</Text>
        <View>
          <Text variant="bodyStrong">{liveWhen(e.startsAt)}</Text>
          <Text variant="meta" tone="muted">
            Your time, {e.minutes} minutes.
            {e.timeZone !== deviceTimeZone()
              ? ` For the host: ${new Date(e.startsAt).toLocaleString([], { timeZone: e.timeZone, weekday: 'short', hour: 'numeric', minute: '2-digit' })} (${e.timeZone.replace(/_/g, ' ')}).`
              : ''}
          </Text>
          <Text variant="meta" tone="muted">
            {liveCategoryLabel(e.category)}, {liveAudienceLabel(e.audience)}, {e.goingCount}{' '}
            registered
          </Text>
        </View>
        {open ? null : (
          <Text variant="bodyStrong">
            {e.state === 'cancelled'
              ? 'The host cancelled this broadcast.'
              : e.state === 'missed'
                ? 'The host didn’t go live.'
                : 'This broadcast is over.'}
          </Text>
        )}
        {e.description ? <Text>{e.description}</Text> : null}
        <PersonLine person={e.host} note="Host" />
        {e.guests.map((g) => (
          <PersonLine key={g.userId} person={g} note="On screen with the host" />
        ))}
        {e.isGuest ? (
          <Text variant="meta" tone="muted">
            You are asked to come on screen. You get the invitation when it starts, and you decide
            then.
          </Text>
        ) : null}
        {error ? <Text tone="danger">{error}</Text> : null}
        {e.state === 'live' && e.liveId ? (
          <Button
            icon="radio"
            title={e.isHost ? 'Back to your broadcast' : 'Watch'}
            onPress={() => liveTo.watch(e.liveId!)}
          />
        ) : null}
        {e.isHost && e.state === 'scheduled' ? (
          <Button icon="radio" title="Start now" onPress={() => liveTo.go({ event: id })} />
        ) : null}
        {!e.isHost && open ? (
          <Button
            kind={e.me.going ? 'quiet' : 'primary'}
            busy={busy}
            title={e.me.going ? 'Unregister' : 'Register and remind me'}
            onPress={() =>
              answer(
                e.me.going
                  ? { going: false, remindMinutes: null, calendar: false }
                  : { going: true, remindMinutes: 10 },
              )
            }
          />
        ) : null}
        {open && (e.isHost || e.me.going) ? (
          <>
            {e.state === 'scheduled' ? (
              <>
                <Text variant="heading">Remind me</Text>
                <Chips
                  label="Remind me"
                  options={[
                    { key: 'none', label: 'No reminder' },
                    ...LIVE_EVENT_REMINDERS.map((m) => ({
                      key: String(m),
                      label: reminderLabel(m),
                    })),
                  ]}
                  selected={[e.me.remindMinutes === null ? 'none' : String(e.me.remindMinutes)]}
                  onToggle={(k) => answer({ remindMinutes: k === 'none' ? null : Number(k) })}
                />
              </>
            ) : null}
            <SwitchRow
              label="In my calendar"
              value={e.me.calendar}
              disabled={busy}
              onChange={(calendar) => answer({ calendar })}
            />
          </>
        ) : null}
        {e.room ? (
          <Button
            kind="quiet"
            icon="people-outline"
            title={e.room.name}
            onPress={() => liveTo.room(e.room!.roomId)}
          />
        ) : null}
        {open ? (
          <Button
            kind="quiet"
            icon="share-social-outline"
            title="Share"
            onPress={() => share(id, e.title)}
          />
        ) : null}
        {e.isHost && e.state === 'scheduled' ? (
          <Button
            kind="quiet"
            icon="create-outline"
            title="Change"
            onPress={() => liveTo.plan(id)}
          />
        ) : null}
        {e.isHost && e.state !== 'live' ? (
          <Button
            kind="danger"
            icon="trash-outline"
            title={open ? 'Cancel broadcast' : 'Delete'}
            onPress={() =>
              confirmThen(
                open ? 'Cancel this broadcast?' : 'Delete this plan?',
                open ? 'People who registered are told.' : 'It disappears from your list.',
                open ? 'Cancel it for everyone' : 'Delete',
                () =>
                  void run(async () => {
                    await send('DELETE', `/events/${id}`);
                    if (router.canGoBack()) router.back();
                    else router.replace('/live');
                  }),
              )
            }
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

export default withSection('live', PlannedLive);

const styles = StyleSheet.create({
  cover: { aspectRatio: 16 / 8, borderRadius: radius.lg, overflow: 'hidden' },
});
