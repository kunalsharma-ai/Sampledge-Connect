import {
  LIVE_MOD_RIGHTS,
  LIVE_SPOTLIGHT_SECONDS,
  type LiveModRight,
  type LiveModerator,
  type LiveStageAction,
  type LiveStageQueue,
  type LiveView,
  type LiveViewer,
  type NetworkPerson,
} from '@sampledge/contracts';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAttempt, useLiveData, useLiveSend } from '../../state/useLive';
import { Chips } from '../Chips';
import { Field, SmallButton } from '../NetworkBits';
import { Text } from '../Text';
import { LiveSheet, StageCard, StagePill, type IconName } from './LiveBits';
import { PersonLine, matches, useKnownPeople } from './LivePeoplePick';

/** Coming on screen, and the host's side of it (docs/vibelive.md → On screen together). */

/** What a viewer sees when they are invited, or asked whether they may be recorded. */
export function GuestOffer({
  live,
  setLive,
  onScreen,
  onReady,
}: {
  live: LiveView;
  setLive: (v: LiveView) => void;
  /** On screen from this phone. */
  onScreen: boolean;
  /** Look at the camera and microphone first. */
  onReady: () => void;
}) {
  const send = useLiveSend();
  const { error, busy, run } = useAttempt();
  const { guest, spotlightSeconds } = live.me;
  const post = (path: string, body?: object) =>
    void run(async () =>
      setLive(await send<LiveView>('POST', `/${live.liveId}/stage/${path}`, body)),
    );
  const away = guest === 'on' && !onScreen;
  if (!live.me.consentAsked && guest !== 'invited' && !away) return null;
  return (
    <StageCard>
      <Text style={styles.white}>
        {live.me.consentAsked
          ? `${live.host.displayName} wants to record this broadcast. Is that all right for you?`
          : away
            ? 'You have a place on screen, but not from this phone.'
            : `${live.host.displayName} invites you on screen${spotlightSeconds ? ` for ${spotlightSeconds} seconds` : ''}.`}
      </Text>
      <View style={styles.pills}>
        {live.me.consentAsked ? (
          <>
            <StagePill
              main
              title="Yes, record"
              disabled={busy}
              onPress={() => post('consent', { yes: true })}
            />
            <StagePill title="No" disabled={busy} onPress={() => post('consent', { yes: false })} />
          </>
        ) : (
          <>
            <StagePill main title={away ? 'Come back' : 'Get ready'} onPress={onReady} />
            <StagePill
              title={away ? 'Leave the screen' : 'No, thanks'}
              disabled={busy}
              onPress={() => post(away ? 'leave' : 'decline')}
            />
          </>
        )}
      </View>
      {error ? <Text style={styles.white}>{error}</Text> : null}
    </StageCard>
  );
}

const small = (on: boolean) => (on ? ('primary' as const) : ('quiet' as const));

/** Requests, invitations, guests and moderators. */
export function PeopleSheet({ live, onClose }: { live: LiveView; onClose: () => void }) {
  const send = useLiveSend();
  const { error, run } = useAttempt();
  const [tab, setTab] = useState<'stage' | 'invite' | 'mods'>('stage');
  const base = `/${live.liveId}`;
  const queue = useLiveData<LiveStageQueue>(`${base}/stage`, 0, {
    liveId: live.liveId,
    of: 'guests',
  });
  const mods = useLiveData<{ moderators: LiveModerator[] }>(
    live.isHost && tab === 'mods' ? `${base}/moderators` : null,
  );
  const known = useKnownPeople();
  const viewers = useLiveData<{ viewers: LiveViewer[] }>(`${base}/viewers`);
  const here = (viewers.data?.viewers ?? [])
    .filter((v) => v.online && !v.removed)
    .map((v) => v.person);
  const others = known.filter((p) => !here.some((h) => h.userId === p.userId));
  const data = queue.data;
  const act = (id: string, body: LiveStageAction) =>
    void run(async () => {
      await send('POST', `${base}/stage/${id}`, body);
      await queue.reload();
    });
  return (
    <LiveSheet title="On screen" onClose={onClose}>
      {data ? (
        <Text variant="label" tone="muted">
          {data.places} of {live.maxGuests} {live.maxGuests === 1 ? 'place' : 'places'} free
        </Text>
      ) : null}
      <Chips
        label="On screen"
        options={[
          { key: 'stage', label: data?.asked.length ? `Guests (${data.asked.length})` : 'Guests' },
          { key: 'invite', label: 'Invite' },
          ...(live.isHost ? [{ key: 'mods' as const, label: 'Moderators' }] : []),
        ]}
        selected={[tab]}
        onToggle={setTab}
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      {tab === 'stage' ? (
        <View>
          {data && !data.asked.length && !data.invited.length && !live.stage.length ? (
            <Text tone="muted">
              Nobody asked yet. Viewers can ask to join, or you invite somebody.
            </Text>
          ) : null}
          {data?.asked.map(({ person: p }) => (
            <PersonLine key={p.userId} person={p} note="Asks to join">
              {data.places ? (
                <SmallButton
                  kind="primary"
                  title="Accept"
                  onPress={() => act(p.userId, { action: 'accept' })}
                />
              ) : null}
              <SmallButton title="Decline" onPress={() => act(p.userId, { action: 'reject' })} />
            </PersonLine>
          ))}
          {data?.invited.map(({ person: p }) => (
            <PersonLine key={p.userId} person={p} note="Invited, getting ready">
              <SmallButton title="Take back" onPress={() => act(p.userId, { action: 'reject' })} />
            </PersonLine>
          ))}
          {live.stage.map((s) => {
            const { userId, displayName } = s.person;
            const set = (
              on: boolean,
              icon: IconName,
              yes: string,
              no: string,
              body: Partial<LiveStageAction>,
            ) => (
              <SmallButton
                icon={icon}
                kind={small(on)}
                accessibilityLabel={`${on ? no : yes} ${displayName}`}
                onPress={() => act(userId, { action: 'set', ...body })}
              />
            );
            return (
              <PersonLine key={userId} person={s.person} note={s.cohost ? 'Co-host' : 'On screen'}>
                {set(s.mic, s.mic ? 'mic' : 'mic-off', 'Allow the microphone of', 'Mute', {
                  mic: !s.mic,
                })}
                {set(
                  s.cam,
                  s.cam ? 'videocam' : 'videocam-off',
                  'Allow the camera of',
                  'Turn off the camera of',
                  { cam: !s.cam },
                )}
                {live.can.screen
                  ? set(
                      s.screen,
                      'tv-outline',
                      'Allow screen sharing by',
                      'Stop screen sharing by',
                      { screen: !s.screen },
                    )
                  : null}
                {live.isHost
                  ? set(s.cohost, 'star-outline', 'Make co-host:', 'Take co-host away from', {
                      cohost: !s.cohost,
                    })
                  : null}
                <SmallButton
                  kind="danger"
                  icon="person-remove-outline"
                  accessibilityLabel={`Take ${displayName} off the screen`}
                  onPress={() => act(userId, { action: 'remove' })}
                />
              </PersonLine>
            );
          })}
        </View>
      ) : tab === 'invite' ? (
        <Invite
          here={here.filter((p) => p.userId !== live.host.userId)}
          others={others.filter((p) => p.userId !== live.host.userId)}
          taken={
            new Set([
              ...live.stage.map((s) => s.person.userId),
              ...(data?.invited.map((s) => s.person.userId) ?? []),
            ])
          }
          onInvite={(userId, seconds) =>
            void run(async () => {
              await send('POST', `${base}/stage/invite`, { userId, seconds });
              await queue.reload();
            })
          }
        />
      ) : (
        <ModeratorList
          list={mods.data?.moderators ?? []}
          people={[...here, ...others]}
          onSet={(userId, rights) =>
            void run(async () => {
              await send('PUT', `${base}/moderators/${userId}`, { rights });
              await mods.reload();
            })
          }
        />
      )}
    </LiveSheet>
  );
}

function Invite({
  here,
  others,
  taken,
  onInvite,
}: {
  here: NetworkPerson[];
  others: NetworkPerson[];
  taken: Set<string>;
  onInvite: (userId: string, seconds: number | null) => void;
}) {
  const [q, setQ] = useState('');
  const [seconds, setSeconds] = useState('0');
  const row = (p: NetworkPerson, note: string) => (
    <PersonLine key={p.userId} person={p} note={note}>
      {taken.has(p.userId) ? (
        <Text variant="label" tone="muted">
          Invited
        </Text>
      ) : (
        <SmallButton
          kind="primary"
          title="Invite"
          accessibilityLabel={`Invite ${p.displayName}`}
          onPress={() => onInvite(p.userId, Number(seconds) || null)}
        />
      )}
    </PersonLine>
  );
  return (
    <View style={{ gap: 10 }}>
      <Text variant="meta" tone="muted">
        How long? A spotlight puts a viewer large on screen for a moment.
      </Text>
      <Chips
        label="How long"
        options={[0, ...LIVE_SPOTLIGHT_SECONDS].map((s) => ({
          key: String(s),
          label: s ? `Spotlight ${s / 60} min` : 'As long as you like',
        }))}
        selected={[seconds]}
        onToggle={setSeconds}
      />
      <Field
        label="Search viewers, connections and followers"
        value={q}
        onChangeText={setQ}
        placeholder="Name"
      />
      <View>
        {here.filter((p) => matches(p, q)).map((p) => row(p, 'Watching now'))}
        {others
          .filter((p) => matches(p, q))
          .slice(0, 50)
          .map((p) => row(p, 'Not watching yet'))}
      </View>
    </View>
  );
}

/** Also for community rooms. */
export function ModeratorList({
  list,
  people,
  onSet,
}: {
  list: LiveModerator[];
  people: NetworkPerson[];
  onSet: (userId: string, rights: LiveModRight[]) => void;
}) {
  const [q, setQ] = useState('');
  const have = new Set(list.map((m) => m.person.userId));
  return (
    <View style={{ gap: 10 }}>
      <Text variant="meta" tone="muted">
        Moderators help with exactly what you choose. You can take it back at any time.
      </Text>
      {list.map((m) => (
        <View key={m.person.userId}>
          <PersonLine person={m.person} />
          <Chips
            multi
            label={`What ${m.person.displayName} may do`}
            options={LIVE_MOD_RIGHTS.map((r) => ({ key: r.id, label: r.label }))}
            selected={m.rights}
            onToggle={(id) =>
              onSet(
                m.person.userId,
                m.rights.includes(id) ? m.rights.filter((x) => x !== id) : [...m.rights, id],
              )
            }
          />
        </View>
      ))}
      <Field label="Make somebody a moderator" value={q} onChangeText={setQ} placeholder="Name" />
      <View>
        {people
          .filter((p) => !have.has(p.userId) && matches(p, q))
          .slice(0, 50)
          .map((p) => (
            <PersonLine key={p.userId} person={p}>
              <SmallButton
                title="Make moderator"
                accessibilityLabel={`Make ${p.displayName} a moderator`}
                onPress={() => onSet(p.userId, ['comments', 'questions'])}
              />
            </PersonLine>
          ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  white: { color: '#fff' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
