import { HUB_GAME_BY_ID, gamesOfDivision, hubGameTitle, type RoomView } from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { CompanyBoard } from '../../components/games/CompanyBoard';
import { ContinuePlaying } from '../../components/games/ContinuePlaying';
import { GameArt } from '../../components/games/GameArt';
import { WeeklyCups } from '../../components/games/WeeklyCups';
import { Browse, ShelfTitle } from '../../components/games/center/Browse';
import { CenterHead, CenterLinks, useCenterTab } from '../../components/games/center/Head';
import { FindOpponentHero } from '../../components/games/match/Hero';
import { OnlinePlayersCard } from '../../components/games/match/Online';
import { PlayerRankCard } from '../../components/ranks/PlayerRankCard';
import { RankCard } from '../../components/rankings/RankCard';
import { RewardsPolicyCard, RewardsPolicyFirst } from '../../components/rewards/Policy';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { useGamesHub, useGamePeople } from '../../lib/gamesHub';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';

const profileAt = (tab: string) => router.push({ pathname: '/games/profile', params: { tab } });

/** Your Games, the first half of the Gaming Center (docs/gaming-center.md); five pages as on the web. */
function GamesHome() {
  const { hub, error, reload } = useGamesHub();
  const tab = useCenterTab();
  const [refreshing, setRefreshing] = useState(false);
  const games = useMemo(
    () =>
      hub
        ? gamesOfDivision('games', hub.games, { brain: true }).filter(
            (g) => !hub.settings.hiddenCategories.includes(g.category),
          )
        : [],
    [hub],
  );
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Your Games' }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void reload().finally(() => setRefreshing(false));
            }}
          />
        }
        testID="games-hub"
      >
        <CenterHead division="games" />
        {error && !hub ? (
          <>
            <Text tone="danger">{error}</Text>
            <Button title="Try again" onPress={() => void reload()} />
          </>
        ) : !hub ? (
          <Text tone="muted">Loading games…</Text>
        ) : !hub.settings.enabled ? (
          <Text tone="muted">Your workspace owner has turned games off.</Text>
        ) : tab === 'play' ? (
          <>
            <FindOpponentHero section="games" slim />
            <Browse division="games" games={games} discover={hub.discover}>
              <Today hub={hub} />
            </Browse>
            <CenterLinks
              links={[
                {
                  id: 'guide',
                  icon: 'book',
                  title: 'Game guide',
                  sub: 'Rules, controls and tips of every game',
                  onPress: () => router.push('/games/guide'),
                },
              ]}
            />
            <RewardsPolicyCard about="games" />
          </>
        ) : tab === 'multiplayer' ? (
          <>
            <FindOpponentHero section="games" />
            <OnlinePlayersCard section="games" />
            <CenterLinks
              links={[
                {
                  id: 'arena',
                  icon: 'enter',
                  title: 'Players and rooms',
                  sub: 'Open rooms, a room by code, your connections and matches to watch',
                  onPress: () => router.push('/games/arena'),
                },
                {
                  id: 'challenges',
                  icon: 'flash',
                  title: 'Challenges',
                  sub: 'Challenge somebody and answer theirs',
                  onPress: () => router.push('/games/challenges'),
                },
                {
                  id: 'teams',
                  icon: 'people',
                  title: 'Teams',
                  sub: 'Your team, its chat and battles against other teams',
                  onPress: () => router.push('/games/teams'),
                },
              ]}
            />
            <ShelfTitle title="My games" />
            <Rooms rooms={[...hub.rooms, ...hub.openRooms]} />
          </>
        ) : tab === 'tournaments' ? (
          <>
            <WeeklyCups section="games" />
            <CenterLinks
              links={[
                {
                  id: 'tournaments',
                  icon: 'trophy',
                  title: 'All tournaments and the season',
                  sub: 'Join, see the draw and the places',
                  onPress: () => router.push('/games/tournaments'),
                },
              ]}
            />
          </>
        ) : tab === 'achievements' ? (
          <>
            <PlayerRankCard system="games" />
            <CenterLinks
              links={[
                {
                  id: 'badges',
                  icon: 'ribbon',
                  title: 'Achievements',
                  sub: 'Earned and still to earn',
                  onPress: () => profileAt('achievements'),
                },
                {
                  id: 'progress',
                  icon: 'stats-chart',
                  title: 'Performance',
                  sub: 'Your results, game by game',
                  onPress: () => profileAt('games'),
                },
                {
                  id: 'missions',
                  icon: 'checkbox',
                  title: 'Missions',
                  sub: 'Small goals for today and this week',
                  onPress: () => router.push('/games/missions'),
                },
                {
                  id: 'trophies',
                  icon: 'medal',
                  title: 'Trophies',
                  sub: 'What you have won so far',
                  onPress: () => router.push('/games/trophies'),
                },
                {
                  id: 'fame',
                  icon: 'star',
                  title: 'Hall of Fame',
                  sub: 'The best of every week and month',
                  onPress: () => router.push('/games/fame'),
                },
              ]}
            />
          </>
        ) : (
          <>
            <RankCard board="games" />
            <CenterLinks
              links={[
                {
                  id: 'boards',
                  icon: 'podium',
                  title: 'Players by rank, week, month and all time',
                  sub: 'Every board, and each game’s own',
                  onPress: () => profileAt('boards'),
                },
              ]}
            />
            <CompanyBoard />
          </>
        )}
      </ScrollView>
      <RewardsPolicyFirst about="games" />
    </Screen>
  );
}
export default withSection('games', GamesHome);

/** What waits for you: unfinished games, invitations and today's challenges. */
function Today({ hub }: { hub: NonNullable<ReturnType<typeof useGamesHub>['hub']> }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { selfId } = useWorkspace();
  const invites = hub.rooms.filter(
    (r) =>
      r.status === 'lobby' && r.members.some((m) => m.userId === selfId && m.status === 'invited'),
  );
  return (
    <>
      <ContinuePlaying />
      {invites.map((r) => (
        <Pressable
          key={r.roomId}
          onPress={() => router.push({ pathname: '/games/room/[id]', params: { id: r.roomId } })}
          style={[
            styles.invite,
            { borderColor: alpha(c.accent, 0.5), backgroundColor: alpha(c.accent, 0.12) },
          ]}
        >
          <Text style={{ fontSize: 24 }}>{HUB_GAME_BY_ID[r.game]?.emoji}</Text>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            You’re invited to {hubGameTitle(r.game)}
          </Text>
          <Text tone="accent">Open</Text>
        </Pressable>
      ))}
      {hub.settings.dailyChallenges && hub.daily.games.length ? (
        <View style={{ gap: space.sm }}>
          <ShelfTitle
            title="Today’s challenges"
            sub={
              hub.daily.streak ? `🔥 ${hub.daily.streak}-day streak` : 'Same puzzle for everyone'
            }
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: space.sm }}
          >
            {hub.daily.games.map((x) => {
              const g = HUB_GAME_BY_ID[x.game];
              if (!g) return null;
              return (
                <Pressable
                  key={x.game}
                  disabled={x.done}
                  onPress={() =>
                    router.push({
                      pathname: '/games/play',
                      params: { game: g.id, mode: 'solo', daily: '1' },
                    })
                  }
                  testID={`daily-${x.game}`}
                  style={styles.daily}
                >
                  <GameArt game={g} style={StyleSheet.absoluteFill} />
                  <LinearGradient
                    colors={['rgba(0,0,0,0.7)', 'rgba(0,0,0,0)']}
                    start={{ x: 0, y: 1 }}
                    end={{ x: 0, y: 0.2 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Text variant="bodyStrong" style={{ color: '#fff' }}>
                    {g.title}
                  </Text>
                  <Text variant="meta" style={{ color: '#fff', opacity: 0.9 }}>
                    {x.done
                      ? `✓ ${x.score}${x.rank ? ` · #${x.rank}` : ''}`
                      : `${x.players} played · Play`}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </>
  );
}

function Rooms({ rooms }: { rooms: RoomView[] }) {
  const { theme } = useTheme();
  const { selfId } = useWorkspace();
  const nameOf = useGamePeople();
  if (!rooms.length)
    return <Text tone="muted">No games going on. Pick a multiplayer game and invite people.</Text>;
  return (
    <View style={{ gap: space.sm }}>
      {rooms.map((r) => {
        const g = HUB_GAME_BY_ID[r.game];
        const mine = r.members.find((m) => m.userId === selfId);
        const turn = r.status === 'active' && r.toMove.includes(selfId);
        return (
          <Pressable
            key={r.roomId}
            onPress={() => router.push({ pathname: '/games/room/[id]', params: { id: r.roomId } })}
            style={[
              styles.room,
              { backgroundColor: theme.colors.surfaceRaised, borderColor: theme.colors.border },
            ]}
            testID="room-row"
          >
            <Text style={{ fontSize: 26 }}>{g?.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{hubGameTitle(r.game)}</Text>
              <Text variant="meta" tone="muted">
                {r.hostId === selfId ? 'You host' : `${nameOf(r.hostId).split(' ')[0]} hosts`} ·{' '}
                {r.members.filter((m) => m.status === 'joined').length}/{r.max} joined
              </Text>
            </View>
            <Text variant="label" tone={turn || mine?.status === 'invited' ? 'accent' : 'muted'}>
              {turn
                ? 'Your turn'
                : mine?.status === 'invited'
                  ? 'Invited'
                  : !mine
                    ? 'Open'
                    : r.status === 'lobby'
                      ? 'Waiting'
                      : 'Playing'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  invite: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  daily: {
    width: 160,
    overflow: 'hidden',
    height: 120,
    borderRadius: 18,
    padding: 12,
    justifyContent: 'flex-end',
    gap: 2,
  },
  room: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
