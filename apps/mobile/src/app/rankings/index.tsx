import {
  BRAIN_CATEGORIES,
  LEAGUE_UP,
  RANKING_INFO,
  RANKING_LEAGUES,
  hubGameTitle,
  rankingPeriod,
  type BrainCategoryId,
  type RankingBoardId,
  type RankingCircle,
  type RankingHome,
  type RankingPeriod,
  type RankingPrefs,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import {
  BOARD_LOOK,
  Face,
  PERIOD_WORD,
  Row,
  Stage,
  hasPoints,
  nameOfRow,
  openGrowth,
  rankLine,
  scoreText,
} from '../../components/rankings/Kit';
import { NonRedeemable } from '../../components/rewards/Policy';
import { Screen } from '../../components/Screen';
import { Panel, PillRow } from '../../components/streaks/SphereBits';
import { Text } from '../../components/Text';
import { useRanking, useRankingsApi } from '../../lib/rankings';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { EmptyState } from '../../ui/EmptyState';
import { withSection } from '../../ui/section';

type View_ = 'boards' | 'league' | 'daily' | 'following' | 'me';
const VIEWS: Record<View_, string> = {
  boards: '🏆 Boards',
  league: '💎 My league',
  daily: '🎯 Today’s challenge',
  following: '👀 Following',
  me: '⚙️ How others see me',
};
const PERIODS: Record<RankingPeriod, string> = {
  day: 'Today',
  week: 'This week',
  month: 'This month',
  all: 'All time',
};

/** Rankings on the phone (docs/rankings.md): the same boards, league, challenge and growth as on the web. */
function Rankings() {
  const p = useLocalSearchParams<{
    board?: string;
    game?: string;
    skill?: string;
    view?: string;
  }>();
  const { data: home, error, reload } = useRanking('home', (a) => a.home());
  const [view, setView] = useState<View_>('boards');
  const [picked, setPicked] = useState<RankingBoardId>('overall');
  const [only, setOnly] = useState<{ game?: string; skill?: string }>({});
  const [round, setRound] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    setView(p.view && p.view in VIEWS ? (p.view as View_) : 'boards');
    if (p.board && p.board in RANKING_INFO) setPicked(p.board as RankingBoardId);
    setOnly({ game: p.game, skill: p.skill });
  }, [p.board, p.game, p.skill, p.view]);
  const board = home?.boards.includes(picked) ? picked : home?.boards[0];
  const views = (Object.keys(VIEWS) as View_[]).filter(
    (v) => !(v === 'league' && !home?.leagues) && !(v === 'daily' && !home?.daily),
  );
  const at = views.includes(view) ? view : 'boards';
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: 'Rankings' }} />
      <ScrollView
        testID="rankings"
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              setRound((n) => n + 1);
              void reload().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        <LinearGradient colors={BOARD_LOOK[board ?? 'overall']} style={styles.hero}>
          <View style={styles.line}>
            <Text style={{ fontSize: 44, lineHeight: 54 }}>🏆</Text>
            <View style={{ flex: 1 }}>
              <Text variant="title" style={styles.white}>
                Rankings
              </Text>
              <Text variant="label" style={styles.white}>
                Play, learn, keep your streak, and see how everybody grows.
              </Text>
            </View>
          </View>
          {home?.playedToday.count ? (
            <View style={styles.line}>
              {home.playedToday.people.slice(0, 5).map((x) => (
                <Face key={x.id} p={x} size={30} />
              ))}
              <Text variant="label" style={[styles.white, { flex: 1 }]}>
                {home.playedToday.count === 1
                  ? '1 connection played today'
                  : `${home.playedToday.count} connections played today`}
              </Text>
            </View>
          ) : null}
          <NonRedeemable onColour about="all" />
        </LinearGradient>
        {error && !home ? (
          <Retry text={error} again={() => void reload()} />
        ) : !home ? (
          <Text tone="muted">Loading rankings…</Text>
        ) : !board ? (
          <EmptyState
            icon="trophy"
            title="Rankings are switched off"
            body="Your points, streaks and badges go on as before."
          />
        ) : (
          <>
            <PillRow
              label="Rankings"
              value={at}
              onChange={setView}
              options={views.map((v) => [v, VIEWS[v]])}
            />
            {at === 'boards' ? (
              <Boards
                key={round}
                home={home}
                board={board}
                only={only}
                onBoard={(b) => {
                  setPicked(b);
                  setOnly({});
                }}
                onOnly={setOnly}
                onMe={() => setView('me')}
              />
            ) : at === 'league' ? (
              <League key={round} />
            ) : at === 'daily' ? (
              <Daily key={round} />
            ) : at === 'following' ? (
              <Following key={round} />
            ) : (
              <Me home={home} onSaved={() => void reload()} />
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
export default withSection('rankings', Rankings);

function Retry({ text, again }: { text: string; again: () => void }) {
  return (
    <EmptyState icon="cloud-offline" title="This didn’t load" body={text}>
      <Button title="Try again" onPress={again} />
    </EmptyState>
  );
}

function Boards({
  home,
  board,
  only,
  onBoard,
  onOnly,
  onMe,
}: {
  home: RankingHome;
  board: RankingBoardId;
  only: { game?: string; skill?: string };
  onBoard: (b: RankingBoardId) => void;
  onOnly: (o: { game?: string; skill?: string }) => void;
  onMe: () => void;
}) {
  const c = useTheme().theme.colors;
  const [wanted, setPeriod] = useState<RankingPeriod>('week');
  const [circle, setCircle] = useState<RankingCircle>(home.everyone ? 'everyone' : 'connections');
  const [improvedOn, setImproved] = useState(false);
  const info = RANKING_INFO[board];
  const improved = improvedOn && board === 'overall';
  const period = improved ? 'week' : rankingPeriod(board, wanted);
  const q = { board, period, circle, improved, limit: 50, ...only };
  const { data, error, reload } = useRanking(JSON.stringify(q), (a) => a.board(q));
  const circles: [RankingCircle, string][] = [
    ...(home.everyone ? [['everyone', '🌍 Everyone'] as [RankingCircle, string]] : []),
    ['connections', '🤝 My connections'],
    ...(home.countries ? [['country', '📍 My country'] as [RankingCircle, string]] : []),
  ];
  const rows = data?.rows ?? [];
  const stage = rows.length > 2;
  return (
    <View style={{ gap: space.md }}>
      <View style={styles.boards}>
        {home.boards.map((b) => (
          <Pressable
            key={b}
            testID={`board-${b}`}
            onPress={() => onBoard(b)}
            accessibilityRole="button"
            accessibilityState={{ selected: b === board }}
            style={styles.board}
          >
            <LinearGradient
              colors={b === board ? BOARD_LOOK[b] : [c.surface, c.surface]}
              style={[styles.boardFill, { borderColor: b === board ? 'transparent' : c.border }]}
            >
              <Text style={{ fontSize: 22, lineHeight: 28 }}>{RANKING_INFO[b].emoji}</Text>
              <Text variant="label" style={{ color: b === board ? '#fff' : c.text }}>
                {RANKING_INFO[b].title}
              </Text>
            </LinearGradient>
          </Pressable>
        ))}
      </View>
      {!improved && info.periods.length > 1 ? (
        <PillRow
          label="Period"
          value={period}
          onChange={setPeriod}
          options={info.periods.map((x) => [x, PERIODS[x]])}
        />
      ) : null}
      {circles.length > 1 ? (
        <PillRow label="Who" value={circle} onChange={setCircle} options={circles} />
      ) : null}
      {board === 'overall' ? (
        <PillRow
          label="Order"
          value={improved ? 'improved' : 'best'}
          onChange={(v) => setImproved(v === 'improved')}
          options={[
            ['best', 'Most points'],
            ['improved', '✨ Most improved'],
          ]}
        />
      ) : null}
      {board === 'brain' && !only.game ? (
        <PillRow
          label="Skill"
          value={only.skill ?? ''}
          onChange={(v) => onOnly({ skill: v || undefined })}
          options={[
            ['', 'All skills'],
            ...BRAIN_CATEGORIES.filter((x) => x.id !== 'battles').map(
              (x) => [x.id, `${x.emoji} ${x.short}`] as [BrainCategoryId, string],
            ),
          ]}
        />
      ) : null}
      {only.game ? (
        <Button
          kind="quiet"
          title={`${hubGameTitle(only.game)}  ✕  show all games`}
          onPress={() => onOnly({})}
        />
      ) : null}
      <Text variant="meta" tone="muted">
        {improved
          ? 'Who earned the most more than in the week before. Everybody starts from their own week.'
          : info.how}
      </Text>
      {error && !data ? (
        <Retry text={error} again={() => void reload()} />
      ) : !data ? (
        <Text tone="muted">Loading…</Text>
      ) : (
        <>
          <View
            testID="my-rank"
            style={[styles.mine, { borderColor: c.accent, backgroundColor: alpha(c.accent, 0.12) }]}
          >
            <Text variant="title">{data.me ? `#${data.me.rank}` : '🚀'}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">
                {data.hidden
                  ? 'You are not on the boards'
                  : data.me
                    ? `You, ${PERIOD_WORD[period]}: ${scoreText(board, data.me.score)}`
                    : 'You are not on this board yet'}
                {data.percent !== null ? ` · Top ${data.percent}%` : ''}
              </Text>
              <Text variant="meta" tone="muted">
                {data.hidden
                  ? 'Switch yourself on any time. Your scores are kept.'
                  : rankLine(data)}
              </Text>
            </View>
          </View>
          {data.hidden ? <Button title="Join the boards" onPress={onMe} /> : null}
          {data.me && hasPoints(board) ? <NonRedeemable about="all" /> : null}
          {circle === 'country' && !home.prefs.country ? (
            <Button kind="quiet" title="Show me on my country’s board" onPress={onMe} />
          ) : null}
          {!rows.length ? (
            <EmptyState
              icon="trophy"
              title={
                circle === 'country' && !data.country
                  ? 'We don’t know your country yet'
                  : 'Be the first on this board'
              }
              body={
                circle === 'country' && !data.country
                  ? 'Add it to your profile and this board opens.'
                  : 'Nobody has a score here yet. The first place is free.'
              }
            />
          ) : null}
          {stage ? <Stage board={board} rows={rows} /> : null}
          {(stage ? rows.slice(3) : rows).map((r, i) => (
            <Row key={r.id} board={board} r={r} delay={Math.min(i, 10) * 40} />
          ))}
          {data.me && !rows.some((r) => r.me) && data.around.length ? (
            <>
              <Text style={{ textAlign: 'center' }} tone="muted">
                ⋯
              </Text>
              {data.around.map((r) => (
                <Row key={r.id} board={board} r={r} />
              ))}
            </>
          ) : null}
        </>
      )}
    </View>
  );
}

function League() {
  const c = useTheme().theme.colors;
  const { data, error, reload } = useRanking('league', (a) => a.league());
  if (error && !data) return <Retry text={error} again={() => void reload()} />;
  if (!data) return <Text tone="muted">Loading your league…</Text>;
  const mine = RANKING_LEAGUES[data.tier]!;
  const above = RANKING_LEAGUES[data.tier + 1];
  const left = Math.max(0, Date.parse(data.endsAt) - Date.now());
  const days = Math.floor(left / 86_400_000);
  const hours = Math.floor((left % 86_400_000) / 3_600_000);
  return (
    <View style={{ gap: space.md }} testID="league">
      <LinearGradient colors={BOARD_LOOK.overall} style={styles.hero}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          {RANKING_LEAGUES.map((l, i) => (
            <View key={l.id} style={{ flex: 1, alignItems: 'center' }}>
              <Text style={i === data.tier ? styles.leagueOn : styles.leagueOff}>{l.emoji}</Text>
              <Text
                variant="meta"
                numberOfLines={1}
                style={[styles.white, i === data.tier ? { fontWeight: '800' } : null]}
              >
                {l.title}
              </Text>
            </View>
          ))}
        </View>
        <Text variant="title" style={styles.white}>
          {mine.title} league
        </Text>
        <Text variant="label" style={styles.white}>
          {above
            ? `The best ${LEAGUE_UP} go up to ${above.title} on Monday. Nobody goes down.`
            : 'The highest league. Keep your place among the best.'}
        </Text>
        <Text variant="meta" style={styles.white}>
          ⏳ {days ? `${days} day${days === 1 ? '' : 's'} ` : ''}
          {hours} h left
        </Text>
      </LinearGradient>
      {data.last ? (
        <Panel>
          <Text>
            {data.last.up
              ? `🎉 Last week you were #${data.last.rank} and moved up. Congratulations!`
              : `Last week you were #${data.last.rank}. A new week, a new chance.`}
          </Text>
        </Panel>
      ) : null}
      {data.rows.map((r, i) => (
        <View key={r.id} style={{ gap: space.sm }}>
          <Row board="overall" r={r} delay={Math.min(i, 10) * 40} />
          {i === LEAGUE_UP - 1 && above && data.rows.length > LEAGUE_UP ? (
            <Text variant="meta" style={{ color: c.success, textAlign: 'center' }}>
              ↑ Up to {above.title} {above.emoji}
            </Text>
          ) : null}
        </View>
      ))}
      <NonRedeemable about="all" />
    </View>
  );
}

function Daily() {
  const { data, error, reload } = useRanking('daily', (a) => a.daily());
  if (error && !data) return <Retry text={error} again={() => void reload()} />;
  if (!data) return <Text tone="muted">Loading today’s challenge…</Text>;
  return (
    <View style={{ gap: space.md }} testID="daily-challenge">
      <LinearGradient colors={BOARD_LOOK.games} style={styles.hero}>
        <View style={styles.line}>
          <Text style={{ fontSize: 48, lineHeight: 60 }}>{data.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text variant="meta" style={styles.white}>
              One game a day, the same for everybody
            </Text>
            <Text variant="title" style={styles.white}>
              {data.title}
            </Text>
            <Text variant="label" style={styles.white}>
              {data.friendCount
                ? `${data.friendCount} of your connections played it today`
                : 'Be the first of your connections today'}
            </Text>
          </View>
        </View>
        {data.done ? (
          <Text variant="bodyStrong" style={styles.white}>
            ✓ Done{data.me ? `, you are #${data.me.rank}` : ''}
          </Text>
        ) : (
          <Button
            title="Play now"
            icon="play"
            onPress={() =>
              router.push({
                pathname: '/games/play',
                params: { game: data.game, mode: 'solo', difficulty: 'medium', daily: '1' },
              } as unknown as Href)
            }
          />
        )}
      </LinearGradient>
      {data.rows.length ? (
        data.rows.map((r, i) => <Row key={r.id} board="games" r={r} delay={i * 40} />)
      ) : (
        <EmptyState
          icon="flag"
          title="Nobody has finished it yet"
          body="The first place of today is free."
        />
      )}
      {data.me && !data.rows.some((r) => r.me) ? <Row board="games" r={data.me} /> : null}
      <NonRedeemable />
    </View>
  );
}

function Following() {
  const c = useTheme().theme.colors;
  const { data, error, reload } = useRanking('following', (a) => a.following());
  if (error && !data) return <Retry text={error} again={() => void reload()} />;
  if (!data) return <Text tone="muted">Loading…</Text>;
  if (!data.people.length)
    return (
      <EmptyState
        icon="eye"
        title="Follow somebody’s growth"
        body="Tap a person on any board and choose “Follow growth”. Only you see whom you follow."
      />
    );
  const top = Math.max(1, data.mine, ...data.people.map((x) => x.points));
  const bar = (n: number, color: string) => (
    <View style={[styles.bar, { backgroundColor: alpha(c.text, 0.08) }]}>
      <View style={[styles.bar, { width: `${(n / top) * 100}%`, backgroundColor: color }]} />
    </View>
  );
  return (
    <View style={{ gap: space.md }} testID="following">
      <Text tone="muted">
        Points this week, beside yours: {data.mine.toLocaleString()}. Only you see whom you follow.
      </Text>
      {data.people.map((x) => (
        <Pressable key={x.id} onPress={() => openGrowth(x)} accessibilityRole="button">
          <Panel>
            <View style={styles.line}>
              <Face p={x} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {nameOfRow(x)}
                </Text>
                <Text variant="meta" tone="muted">
                  Level {x.level} · 🔥 {x.streak}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="bodyStrong">{x.points.toLocaleString()}</Text>
                <Text variant="meta" tone="muted">
                  {x.change > 0 ? `+${x.change.toLocaleString()} on last week` : 'this week'}
                </Text>
              </View>
            </View>
            {bar(x.points, '#7C3AED')}
            {bar(data.mine, '#F59E0B')}
          </Panel>
        </Pressable>
      ))}
      <NonRedeemable about="all" />
    </View>
  );
}

function Me({ home, onSaved }: { home: RankingHome; onSaved: () => void }) {
  const api = useRankingsApi();
  const [prefs, setPrefs] = useState<RankingPrefs>(home.prefs);
  const set = (k: keyof RankingPrefs, on: boolean) => {
    const before = prefs;
    setPrefs({ ...prefs, [k]: on });
    api.setPrefs({ [k]: on }).then(
      (x) => {
        setPrefs(x);
        onSaved();
      },
      (e: Error) => {
        setPrefs(before);
        Alert.alert('Not saved', e.message);
      },
    );
  };
  const line = (k: keyof RankingPrefs, title: string, text: ReactNode, off = false) => (
    <Panel>
      <View style={styles.line}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{title}</Text>
          <Text variant="meta" tone="muted">
            {text}
          </Text>
        </View>
        <Switch
          value={prefs[k]}
          disabled={off}
          onValueChange={(on) => set(k, on)}
          accessibilityLabel={title}
        />
      </View>
    </Panel>
  );
  return (
    <View style={{ gap: space.md }} testID="rank-prefs">
      {home.masked ? (
        <Text>
          People you are not connected to see you as{' '}
          <Text variant="bodyStrong">{home.playsAs.name}</Text>.
          {home.playsAs.chosen ? '' : ' You can choose your own player name in Games.'} Your
          connections see your name.
        </Text>
      ) : null}
      {line(
        'show',
        'Show me on the rankings',
        'Off: nobody sees you on any board, and you lose nothing. Your scores are kept.',
      )}
      {home.masked
        ? line(
            'realName',
            'Show my real name and photo to everybody',
            'Off: only your connections see them.',
            !prefs.show,
          )
        : null}
      {home.countries
        ? line(
            'country',
            'Put me on my country’s board',
            'Others there can tell which country you are from.',
            !prefs.show,
          )
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 24, padding: space.lg, gap: space.md, alignItems: 'stretch' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  white: { color: '#fff' },
  boards: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  board: { flexGrow: 1, flexBasis: '46%' },
  boardFill: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderWidth: 2,
    borderRadius: 18,
    padding: space.md,
  },
  leagueOn: { fontSize: 40, lineHeight: 50 },
  leagueOff: { fontSize: 22, lineHeight: 30, opacity: 0.8 },
  bar: { height: 6, borderRadius: 3 },
});
