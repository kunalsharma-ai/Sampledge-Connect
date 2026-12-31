import {
  guestGameOk,
  maxComputers,
  roomComputersOk,
  HUB_GAME_BY_ID,
  DIFFICULTIES,
  GAME_GENRES,
  gameGenres,
  quizRoomSettings,
  quizVariant,
  HUB_MODE_LABELS,
  hasLevels,
  INVITE_REASON_LABEL,
  type InvitablePeople,
  JIGDI_ART,
  JIGDI_PACKS,
  type Difficulty,
  type HubMode,
  CHESS_CLOCKS,
  localGameOk,
  type ChessClockId,
} from '@sampledge/contracts';
import { WaysToPlay } from '../../../components/games/match/Hero';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'react-native';
import { JIGDI_IMAGES } from '../../../../assets/games/jigdi';
import { GameArt, LevelPicker } from '../../../components/games/GameArt';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../../components/Button';
import { RewardTableCard } from '../../../components/games/CompanyBoard';
import { ContinuePlaying } from '../../../components/games/ContinuePlaying';
import { PeoplePicker } from '../../../components/PeoplePicker';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { openInAccount } from '../../../lib/accountSwitch';
import { useGamesApi, useGamesHub } from '../../../lib/gamesHub';
import { useApp } from '../../../state/AppProvider';
import type { DirectoryEntry } from '../../../state/hooks';
import { alpha, space } from '../../../theme/themes';
import { useTheme } from '../../../theme/ThemeProvider';
import { PlayViewChoice } from '../../../components/games/FullView';
import { withSection } from '../../../ui/section';

/** One game: pick how to play (solo, vs computer, two players, group, teams) and who to invite. */
function GameDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const g = HUB_GAME_BY_ID[id];
  const { theme } = useTheme();
  const c = theme.colors;
  const api = useGamesApi();
  const { hub } = useGamesHub();
  const { sessions } = useApp();
  // Who you can invite comes from the server (docs/games-hub.md → "Who you can invite").
  const [pool, setPool] = useState<InvitablePeople | null>(null);
  const [poolError, setPoolError] = useState(false);
  useEffect(() => {
    void api
      .invitable()
      .then(setPool)
      .catch(() => setPoolError(true));
  }, [api]);
  const people = useMemo<DirectoryEntry[]>(
    () =>
      (pool?.people ?? []).map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        // Shown under the name and searched: "@ID" lets people find someone by their ID.
        email: p.handle ? `@${p.handle}` : '',
        role: 'member',
        title: [INVITE_REASON_LABEL[p.reason], p.title].filter(Boolean).join(' · '),
        avatarUrl: p.avatarUrl,
      })),
    [pool],
  );
  const otherSpace = sessions.isPersonal ? null : sessions.space === 'work' ? 'network' : 'work';
  const [mode, setMode] = useState<HubMode>(g?.modes[0] ?? 'solo');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [picked, setVariant] = useState<string | undefined>(g?.variants?.[0]?.id);
  // Two-choice variants (Quiz arena: format, then topic).
  const [axis, setAxis] = useState<string[]>(() => g?.axes?.map((a) => a.options[0]!.id) ?? []);
  const [art, setArt] = useState<number | null>(null);
  const [pack, setPack] = useState<string>(JIGDI_PACKS[0].id);
  const [photo, setPhoto] = useState<string | null>(null);
  const [invite, setInvite] = useState<string[]>([]);
  // Computers at the table, and friends without an account (docs/game-guests.md).
  const [computers, setComputers] = useState(0);
  const [guests, setGuests] = useState(false);
  // Two people on this phone, and chess: your colour and the clock.
  const [here, setHere] = useState(false);
  const [side, setSide] = useState<'white' | 'black' | 'random'>('white');
  const [timer, setTimer] = useState<ChessClockId>('none');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!g) return null;
  const isRoom = !here && (mode === 'two' || mode === 'group' || mode === 'teams');
  // Rooms can't use solo-only options (Quiz arena: Survival): use the first other one.
  const axisNow = (g.axes ?? []).map((ax, i) => {
    const o = ax.options.find((x) => x.id === axis[i]);
    return isRoom && o?.solo ? ax.options.find((x) => !x.solo)!.id : axis[i]!;
  });
  const variant = g.axes ? axisNow.join('.') : picked;
  const quiz = g.id === 'quiz' && variant ? quizVariant(variant) : null;
  const max = mode === 'two' ? 1 : g.players.max - 1;
  const need = mode === 'two' ? 1 : Math.max(0, g.players.min - 1);
  const canGuests = !!hub?.settings.guestLinks && guestGameOk(g) && mode !== 'teams';
  const mostComputers =
    mode === 'computer'
      ? maxComputers(g)
      : mode === 'group' && roomComputersOk(g)
        ? Math.min(3, max - invite.length)
        : 0;
  const leastComputers = mode === 'computer' ? 1 : 0;
  const robots = Math.min(mostComputers, Math.max(leastComputers, computers));

  /** The game's own chat room: joined on open, then the full chat screen (emoji, replies…). */
  const openChat = async () => {
    try {
      const info = await api.openChat(g.id);
      router.push({ pathname: '/conversation/[id]', params: { id: info.conversationId } });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Quick match: play whoever is waiting for this game, or wait for the next one. */
  const quick = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.quickMatch(g.id);
      router.replace({ pathname: '/games/room/[id]', params: { id: r.roomId } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.createRoom({
        game: g.id,
        mode: mode as 'two' | 'group' | 'teams',
        invite,
        ...(robots ? { computers: robots } : {}),
        ...(canGuests && guests ? { guests: true } : {}),
        ...(mode === 'teams'
          ? { teams: invite.map((_, i) => (i % 2 === 0 ? 1 : 0)), hostTeam: 0 }
          : {}),
        ...(g.id === 'chess' ? { settings: { clock: timer } } : {}),
        ...(g.settings
          ? {
              settings: {
                ...g.settings,
                ...(g.room === 'arena' ? { difficulty, ...(variant ? { variant } : {}) } : {}),
                ...(robots ? { difficulty } : {}),
                ...(quiz ? quizRoomSettings(quiz.format, quiz.topic) : {}),
              },
            }
          : {}),
      });
      router.replace({ pathname: '/games/room/[id]', params: { id: r.roomId } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const chip = (on: boolean, label: string, onPress: () => void) => (
    <Pressable
      key={label}
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: on ? c.accent : c.surfaceRaised, borderColor: c.border },
      ]}
    >
      <Text variant="label" style={{ color: on ? c.onAccent : c.text }}>
        {label}
      </Text>
    </Pressable>
  );

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View style={styles.art}>
        <GameArt game={g} style={StyleSheet.absoluteFill} />
        <Text style={{ fontSize: 48, position: 'absolute', left: 14, bottom: 8 }}>{g.emoji}</Text>
      </View>
      <Text variant="heading">{g.title}</Text>
      <Text tone="muted">{g.blurb}</Text>
      <View style={[styles.row, { gap: 6 }]}>
        {gameGenres(g).map((k) => {
          const x = GAME_GENRES.find((y) => y.id === k)!;
          return (
            <View key={k} style={[styles.pill, { backgroundColor: c.surfaceRaised }]}>
              <Text variant="meta">
                {x.emoji} {x.title}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={[styles.row, { gap: 8 }]} testID="game-info">
        {[
          [
            'Players',
            g.players.max <= 1
              ? 'Solo'
              : g.players.min === g.players.max
                ? `${g.players.max}`
                : `${g.players.min}-${g.players.max}`,
          ],
          ['Time', g.minutes],
          ['Levels', hasLevels(g) ? `${DIFFICULTIES.length}, up to Impossible` : 'One'],
          [
            'Multiplayer',
            g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams')
              ? 'Yes'
              : 'Solo only',
          ],
        ].map(([k, v]) => (
          <View
            key={k}
            style={[styles.info, { borderColor: c.border, backgroundColor: c.surfaceRaised }]}
          >
            <Text variant="meta" tone="muted">
              {k}
            </Text>
            <Text variant="label">{v}</Text>
          </View>
        ))}
      </View>
      <RewardTableCard gameId={g.id} />
      <View style={styles.row}>
        <Button
          title="Players’ chat"
          icon="chatbubbles"
          kind="quiet"
          accessibilityLabel="Open the players’ chat"
          onPress={() => void openChat()}
        />
        <Button
          title="Leaderboard"
          icon="trophy"
          kind="quiet"
          onPress={() => router.push({ pathname: '/games/ranks', params: { game: g.id } } as never)}
        />
      </View>
      {g.resumable ? <ContinuePlaying game={g.id} title="You have an unfinished game" /> : null}
      <WaysToPlay
        game={g}
        difficulty={difficulty}
        onFriends={() => {
          setHere(false);
          setMode('two');
        }}
        onComputer={
          g.modes.includes('computer')
            ? (l) =>
                router.replace({
                  pathname: '/games/play',
                  params: {
                    game: g.id,
                    mode: 'computer',
                    difficulty: l,
                    ...(variant && variant !== 'custom' ? { variant } : {}),
                    ...(g.id === 'chess' ? { side, clock: timer } : {}),
                  },
                })
            : null
        }
      />
      <Text variant="label">All ways to play</Text>
      <View style={styles.row}>
        {g.modes.map((m) =>
          chip(
            !here && mode === m,
            m === 'two' && localGameOk(g) ? 'Online' : HUB_MODE_LABELS[m],
            () => {
              setHere(false);
              setMode(m);
            },
          ),
        )}
        {localGameOk(g) ? chip(here, 'Two players, this phone', () => setHere(true)) : null}
      </View>
      {g.modes.includes('two') && hub?.settings.publicRooms ? (
        <Button
          title="Quick match"
          icon="flash"
          kind="quiet"
          busy={busy}
          onPress={() => void quick()}
          accessibilityLabel="Quick match: play whoever is waiting for this game"
        />
      ) : null}
      {g.id === 'chess' && !here && !isRoom ? (
        <>
          <Text variant="label">You play</Text>
          <View style={styles.row}>
            {chip(side === 'white', '♔ White', () => setSide('white'))}
            {chip(side === 'black', '♚ Black', () => setSide('black'))}
            {chip(side === 'random', '🎲 Either', () => setSide('random'))}
          </View>
        </>
      ) : null}
      {g.id === 'chess' ? (
        <>
          <Text variant="label">Clock</Text>
          <View style={styles.row}>
            {CHESS_CLOCKS.map((x) => chip(timer === x.id, x.title, () => setTimer(x.id)))}
          </View>
        </>
      ) : null}
      {!here && mostComputers > leastComputers ? (
        <>
          <Text variant="label">Computer players</Text>
          <View style={styles.row}>
            {Array.from({ length: mostComputers - leastComputers + 1 }, (_, i) => {
              const n = i + leastComputers;
              return chip(robots === n, n ? `🤖 ${n}` : 'None', () => setComputers(n));
            })}
          </View>
        </>
      ) : null}
      {!here && (!isRoom || g.room === 'arena' || robots > 0) && g.difficulty ? (
        <>
          <Text variant="label">Difficulty</Text>
          <LevelPicker game={g.id} value={difficulty} onChange={setDifficulty} />
        </>
      ) : null}
      {(g.axes ?? []).map((ax, k) => (
        <View key={ax.label} style={{ gap: 6 }}>
          <Text variant="label">{ax.label}</Text>
          <View style={styles.row}>
            {ax.options
              .filter((o) => !isRoom || !o.solo)
              .map((o) =>
                chip(axisNow[k] === o.id, `${o.emoji} ${o.title}`, () =>
                  setAxis((cur) => cur.map((x, i) => (i === k ? o.id : x))),
                ),
              )}
          </View>
          {ax.options.find((o) => o.id === axisNow[k])?.blurb ? (
            <Text variant="meta" tone="muted">
              {ax.options.find((o) => o.id === axisNow[k])!.blurb}
            </Text>
          ) : null}
        </View>
      ))}
      {(!isRoom || g.room === 'arena') && g.variants?.length && !g.axes ? (
        <>
          <Text variant="label">Way to play</Text>
          <View style={{ gap: 6 }}>
            {g.variants.map((v) => (
              <Pressable
                key={v.id}
                onPress={() => setVariant(v.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: variant === v.id }}
                style={[
                  styles.variant,
                  {
                    borderColor: variant === v.id ? c.accent : c.border,
                    backgroundColor: variant === v.id ? alpha(c.accent, 0.12) : c.surfaceRaised,
                  },
                ]}
                testID={`variant-${v.id}`}
              >
                <Text style={{ fontSize: 22 }}>{v.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{v.title}</Text>
                  <Text variant="meta" tone="muted">
                    {v.blurb}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {!isRoom && g.board === 'jigdi' && variant === 'custom' ? (
        <View style={[styles.row, { alignItems: 'center' }]}>
          {photo ? <Image source={{ uri: photo }} style={styles.thumb} /> : null}
          <Button
            title={photo ? 'Pick another photo' : 'Pick a photo'}
            icon="image"
            kind="quiet"
            onPress={() =>
              void ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                allowsEditing: true,
                aspect: [4, 3],
                quality: 0.8,
              }).then((r) => {
                const a = r.canceled ? null : r.assets[0];
                if (a) setPhoto(a.uri);
              })
            }
          />
          <Text variant="meta" tone="muted" style={{ flex: 1 }}>
            It stays on this phone. Nothing is uploaded.
          </Text>
        </View>
      ) : null}
      {!isRoom && g.board === 'jigdi' && variant !== 'custom' ? (
        <>
          <Text variant="label">
            Picture{' '}
            <Text variant="meta" tone="muted">
              {art === null ? 'A surprise picture' : JIGDI_ART[art]?.title}
            </Text>
          </Text>
          <View style={styles.row}>
            {chip(art === null, '🎲 Surprise me', () => setArt(null))}
            {JIGDI_PACKS.map((p) => chip(pack === p.id, p.title, () => setPack(p.id)))}
          </View>
          <View style={styles.row}>
            {JIGDI_PACKS.find((p) => p.id === pack)!.art.map((a) => {
              const idx = JIGDI_ART.findIndex((x) => x.id === a.id);
              return (
                <Pressable
                  key={a.id}
                  onPress={() => setArt(idx)}
                  accessibilityLabel={a.title}
                  style={[styles.pic, { borderColor: art === idx ? c.accent : 'transparent' }]}
                >
                  <Image source={JIGDI_IMAGES[a.id]!} style={styles.picImg} />
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
      <View style={{ gap: 4 }}>
        <Text variant="label">How to play</Text>
        {g.howTo.map((h) => (
          <Text key={h} variant="meta" tone="muted">
            • {h}
          </Text>
        ))}
        <Button
          title="Full guide"
          icon="book"
          kind="quiet"
          onPress={() => router.push({ pathname: '/games/guide', params: { game: g.id } })}
        />
      </View>
      {error ? <Text tone="danger">{error}</Text> : null}
      <PlayViewChoice />
      {isRoom ? (
        <>
          {canGuests ? (
            <Pressable
              onPress={() => setGuests((x) => !x)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: guests }}
              style={[
                styles.variant,
                { borderColor: guests ? c.accent : c.border, backgroundColor: c.surfaceRaised },
              ]}
              testID="invite-guests"
            >
              <Text style={{ fontSize: 22 }}>{guests ? '✅' : '🔗'}</Text>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Invite friends outside SampConnect</Text>
                <Text variant="meta" tone="muted">
                  You get a private link to share. They play in their browser, no account needed.
                </Text>
              </View>
            </Pressable>
          ) : null}
          <Button
            title={mode === 'two' ? 'Send challenge' : 'Create game'}
            icon="person-add"
            busy={busy}
            disabled={busy || (!(guests && canGuests) && invite.length + robots < need)}
            onPress={() => void create()}
          />
          <Text variant="label">
            Invite people ({invite.length} of {max})
          </Text>
        </>
      ) : (
        <Button
          title="Play now"
          icon="play"
          disabled={g.board === 'jigdi' && variant === 'custom' && !photo}
          onPress={() => {
            if (here)
              return router.replace({
                pathname: '/games/local',
                params: { game: g.id, clock: timer },
              } as never);
            router.replace({
              pathname: '/games/play',
              params: {
                game: g.id,
                mode,
                difficulty,
                ...(variant ? { variant } : {}),
                ...(mode === 'computer' ? { computers: String(robots) } : {}),
                ...(g.board === 'jigdi' && variant !== 'custom' && art !== null
                  ? { art: String(art) }
                  : {}),
                ...(variant === 'custom' && photo ? { photo } : {}),
                ...(g.id === 'chess' && mode === 'computer' ? { side, clock: timer } : {}),
              },
            });
          }}
        />
      )}
    </View>
  );

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: g.title }} />
      {isRoom ? (
        <View style={{ flex: 1, padding: space.lg }}>
          <PeoplePicker
            people={people}
            selected={invite}
            onChange={(ids) => setInvite(ids.slice(0, max))}
            header={header}
            emptyText={
              poolError
                ? 'Couldn’t load people. Check your connection.'
                : !pool
                  ? 'Loading…'
                  : pool.account === 'network'
                    ? 'No one to invite yet. You can invite your connections, colleagues from your organization, people who follow you and people you chat with.'
                    : 'No one to invite yet. Here you can invite active colleagues in your workspace.'
            }
            footer={
              <View style={{ gap: 6, paddingTop: space.md }}>
                {pool?.notTakingInvites ? (
                  <Text variant="meta" tone="muted">
                    {pool.notTakingInvites === 1
                      ? '1 person has'
                      : `${pool.notTakingInvites} people have`}{' '}
                    turned off game invites.
                  </Text>
                ) : null}
                {otherSpace ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      void openInAccount(sessions, otherSpace, {
                        pathname: '/games/game/[id]',
                        params: { id: g.id },
                      }).catch((e: Error) => setError(e.message))
                    }
                  >
                    <Text variant="meta" tone="muted">
                      {otherSpace === 'network'
                        ? 'Friends outside your organization are in your SampConnect Network account. '
                        : 'Colleagues without a Network profile are in your organization account. '}
                      <Text variant="meta" tone="accent">
                        {otherSpace === 'network'
                          ? 'Play with connections'
                          : 'Play with your organization'}
                      </Text>
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            }
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: space.lg }}>{header}</ScrollView>
      )}
    </Screen>
  );
}
export default withSection('games', GameDetail);

const styles = StyleSheet.create({
  art: { height: 150, borderRadius: 22, overflow: 'hidden' },
  variant: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 2,
    padding: 10,
  },
  thumb: { width: 72, height: 54, borderRadius: 8 },
  pic: { width: '31%', borderRadius: 10, borderWidth: 3, overflow: 'hidden' },
  picImg: { width: '100%', height: 78 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  info: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: '46%',
    flexGrow: 1,
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
