'use client';
import * as React from 'react';
import { WalletButton } from '../coin/wallet';
import { PointsNote, RewardsPolicyCard, RewardsPolicyFirst } from '../rewards/policy';
import { isConnect } from '@/lib/connect-mode';
import { ChessOptions, readChessChoice, type ChessChoice } from './chess-options';
import { LookPicker } from './look-picker';
import {
  ArrowLeft,
  BookOpen,
  Award,
  Gift,
  Landmark,
  Crown,
  Flame,
  Gamepad2,
  Medal,
  MessageCircle,
  Play,
  Settings2,
  Shield,
  Sparkles,
  Swords,
  Target,
  Trophy,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import {
  guestGameOk,
  localGameOk,
  maxComputers,
  roomComputersOk,
  GAMING_CENTER,
  anyGameById,
  gamesOfDivision,
  type CenterTab,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  GAME_GENRES,
  gameGenres,
  listedHubGames,
  quizRoomSettings,
  quizVariant,
  HUB_CATEGORIES,
  HUB_GAMES,
  HUB_GAME_BY_ID,
  HUB_MODE_LABELS,
  hubGameTitle,
  type Difficulty,
  type GamesActivity,
  type GamesHub,
  type GamesSettings,
  type HubGame,
  type HubMode,
  INVITE_REASON_LABEL,
  type InvitablePeople,
  type InvitablePerson,
  type LeaderboardRow,
  type UnfinishedGame,
  type RoomView,
} from '@sampledge/contracts';
import {
  Skeleton,
  Avatar,
  Button,
  Dialog,
  DialogContent,
  StateView,
  cn,
  useToast,
  PersonLink,
  LogoLoader,
} from '@sampledge/ui';
import { AvatarImage, useAvatarLookup, useAvatarMotion } from '@/lib/avatar';
import { useAuth } from '@/lib/auth';
import { useEngine, useEngineChange, type DirectoryEntry } from '@/lib/engine';
import { useGamesApi, useGamesHub, usePlayerName } from '@/lib/games-hub';
import { avatarOf, avatarUrl, nameOf } from '../workspace/helpers';
import { LocalRunner, RoomScreen, SoloRunner, type SoloExtra } from './play';
import { JigdiPicturePicker } from './jigdi-board';
import { ContinuePlaying } from './continue-playing';
import { ChallengesTab, CompetitionAdmin } from './challenges';
import { MissionsAdmin, MissionsTab } from './missions';
import { TeamsAdmin, TeamsTab } from './teams';
import { TournamentsAdmin, TournamentsTab, WeeklyCups } from './tournaments';
import { FameAdmin, HallOfFameTab, TrophiesTab } from './fame';
import { GamesControlCentre } from './control-centre';
import { CompanyBoard, RewardTableCard } from './company-board';
import { GameChatPanel } from './game-chat';
import { GameOfTheDayCard } from './missions';
import { Chip, GameDetail, InviteMore, OtherAccountGames } from './game-detail';
import { Browse, ShelfTitle } from '../gaming-center/browse';
import { CenterArt } from '../gaming-center/game-card';
import { CenterHead, SubTabs, setCenterTab, useCenterTab } from '../gaming-center/head';
import { FindBar } from '../gaming-center/find-bar';
import { AchievementsPage, BoardsPage } from '../gaming-center/pages';
import { useKeptScroll } from '../gaming-center/scroll';
import { PlayerRankCard } from '../ranks/rank-card';
import { GamingProfileScreen, ProfileButton } from '../gaming-profile/screen';
import { FindOpponentHero, FloatingFind, GamingArenaPage, WaysToPlay } from './match/arena';
import { GamingHeader } from './match/gaming-header';
import { useWhenFinder } from './match/finder-context';
import { OnlinePlayersCard } from './match/online';
import { PlayerNamesAdmin } from './player-name';
import { GameArt, LevelPicker } from './game-art';
import { GuideButton, GuideTab } from './game-guide';
import { RankCard } from '../rankings/rank-card';

type Dir = Map<string, DirectoryEntry>;
type View =
  | { kind: 'hub' }
  | { kind: 'game'; game: HubGame }
  | ({
      kind: 'solo';
      game: HubGame;
      mode: 'solo' | 'computer';
      difficulty: Difficulty;
      daily?: boolean;
      resumeId?: string;
      /** Started from the game's own screen: that is where it goes back to. */
      from?: 'game';
    } & SoloExtra)
  | { kind: 'local'; game: HubGame; chess?: ChessChoice }
  | { kind: 'room'; roomId: string };
/** Pages inside one of the five (docs/gaming-center.md). */
type Sub = {
  multiplayer: 'arena' | 'rooms' | 'teams' | 'challenges';
  achievements: 'badges' | 'missions' | 'trophies' | 'fame';
  leaderboard: 'players' | 'company';
};
type Extra = 'me' | 'admin' | 'guide' | null;

/**
 * Your Games, one half of the Gaming Center (docs/gaming-center.md, docs/games-hub.md): search and
 * shelves, rooms and matches, tournaments, achievements and leaderboards. The other half is
 * components/brain/brain-arena-screen.tsx.
 */
export function GamesHubScreen({
  openRoomId,
  onRoomOpened,
  openGame,
  onGameOpened,
  openSessionId,
  onSessionOpened,
  isOwner,
  otherAccount = null,
  onOpenChat,
  onDivision,
}: {
  /** Open a conversation in Messages (team chat). */
  onOpenChat?: (conversationId: string) => void;
  /** Resume this unfinished game (from Rewards → Pending, a link…). */
  openSessionId?: string | null;
  onSessionOpened?: () => void;
  /** Open Games in your other account (people there can be invited from there). */
  otherAccount?: { to: 'work' | 'network'; go: () => void } | null;
  openRoomId?: string | null;
  onRoomOpened?: () => void;
  /** From MySpace: open a game's screen, or play it (or today's first) as the daily challenge. */
  openGame?: { gameId: string | null; daily: boolean } | null;
  onGameOpened?: () => void;
  isOwner: boolean;
  /** Goes over to Brain Arena; not given when this person does not have it. */
  onDivision?: () => void;
}) {
  const [view, setView] = React.useState<View>({ kind: 'hub' });
  const tab = useCenterTab();
  const [extra, setExtra] = React.useState<Extra>(null);
  const [sub, setSub] = React.useState<Sub>({
    multiplayer: 'arena',
    achievements: 'badges',
    leaderboard: 'players',
  });
  const setTab = React.useCallback((t: CenterTab) => {
    setExtra(null);
    setCenterTab(t);
  }, []);
  const [teamFocus, setTeamFocus] = React.useState<string | null>(null);
  const [tournamentFocus, setTournamentFocus] = React.useState<string | null>(null);
  const [inviteTo, setInviteTo] = React.useState<RoomView | null>(null);
  const { hub, error, reload } = useGamesHub();
  const whenFinder = useWhenFinder();
  const page = view.kind === 'hub' ? `hub ${tab} ${extra ?? ''}` : view.kind;
  const scroll = useKeptScroll<HTMLElement>(page, 'hub play ');

  React.useEffect(() => {
    if (!openRoomId) return;
    const go = (t: CenterTab, s?: Partial<Sub>) => {
      setView({ kind: 'hub' });
      setTab(t);
      if (s) setSub((x) => ({ ...x, ...s }));
    };
    if (openRoomId.startsWith('find:')) {
      // "Players are waiting" (docs/multiplayer.md): straight to finding one.
      go('play');
      const game = openRoomId.slice(5) || null;
      whenFinder((f) => void f.find({ game, section: 'games' }));
    } else if (openRoomId === 'back:') whenFinder((f) => void f.back());
    else if (openRoomId === 'leaderboard') go('leaderboard');
    else if (openRoomId.startsWith('cheer:')) go('achievements', { achievements: 'fame' });
    else if (/^(tournament|season):/.test(openRoomId)) {
      go('tournaments');
      setTournamentFocus(openRoomId.startsWith('tournament:') ? openRoomId.split(':')[1]! : null);
    } else if (/^(team|team-invite|battle):/.test(openRoomId)) {
      // Team invites, team chat and battles open Teams (docs/game-teams.md).
      go('multiplayer', { multiplayer: 'teams' });
      setTeamFocus(openRoomId.startsWith('battle:') ? null : openRoomId.split(':')[1]!);
    } else setView({ kind: 'room', roomId: openRoomId });
    onRoomOpened?.();
  }, [openRoomId, onRoomOpened, whenFinder, setTab]);
  React.useEffect(() => {
    if (!openGame || !hub) return;
    const id =
      openGame.gameId ??
      (openGame.daily ? (hub.daily.games.find((d) => !d.done) ?? hub.daily.games[0])?.game : null);
    const game = id ? hub.games.find((g) => g.id === id) : undefined;
    // The rankings' challenge of the day is one named game; the hub has its own daily set.
    if (
      game &&
      openGame.daily &&
      (openGame.gameId || hub.daily.games.some((d) => d.game === game.id && !d.done))
    )
      setView({ kind: 'solo', game, mode: 'solo', difficulty: 'medium', daily: true });
    else if (game) setView({ kind: 'game', game });
    onGameOpened?.();
  }, [openGame, hub, onGameOpened]);

  const back = () => {
    setView(
      view.kind === 'solo' && view.from ? { kind: 'game', game: view.game } : { kind: 'hub' },
    );
    void reload();
  };
  const gamesApi = useGamesApi();
  const { toast } = useToast();
  React.useEffect(() => {
    if (!openSessionId) return;
    onSessionOpened?.();
    void gamesApi
      .solo(openSessionId)
      .then((s) => {
        const game = HUB_GAME_BY_ID[s.game];
        if (!game) return;
        if (s.status !== 'playing') {
          toast({ title: 'That game is already over', tone: 'info' });
          return;
        }
        setView({
          kind: 'solo',
          game,
          mode: s.mode,
          difficulty: s.difficulty,
          daily: !!s.daily,
          resumeId: s.sessionId,
        });
      })
      .catch((e) => toast({ title: (e as Error).message, tone: 'danger' }));
  }, [openSessionId, onSessionOpened, gamesApi, toast]);
  const openCup = (id: string) => {
    setTournamentFocus(id);
    setTab('tournaments');
  };
  const open = React.useCallback((game: HubGame) => setView({ kind: 'game', game }), []);
  const playNow = React.useCallback((game: HubGame) => setView(quickStart(game)), []);
  /** The game of a cup: its own screen, to pick a level. */
  const playFor = (id: string) => {
    const g = hub?.games.find((x) => x.id === id);
    if (g) open(g);
  };
  const toRoom = (roomId: string) => setView({ kind: 'room', roomId });
  /** Open an unfinished game exactly where it was left. */
  const resume = (x: UnfinishedGame) => {
    const game = HUB_GAME_BY_ID[x.game];
    if (!game) return;
    setView({
      kind: 'solo',
      game,
      mode: x.mode,
      difficulty: x.difficulty,
      daily: !!x.daily,
      resumeId: x.sessionId,
    });
  };
  const on = !!hub?.settings.enabled;
  const games = React.useMemo(
    () =>
      hub
        ? gamesOfDivision('games', hub.games, { brain: !!onDivision }).filter(
            (g) => !hub.settings.hiddenCategories.includes(g.category),
          )
        : [],
    [hub, onDivision],
  );

  return (
    <OtherAccountGames.Provider value={otherAccount}>
      <main {...scroll} className="min-w-0 flex-1 overflow-y-auto bg-bg" data-testid="games-hub">
        {view.kind === 'solo' ? (
          <SoloRunner
            key={`${view.game.id}-${view.mode}-${view.difficulty}-${view.variant ?? ''}-${view.resumeId ?? ''}-${view.daily ? 'd' : ''}`}
            game={view.game}
            mode={view.mode}
            difficulty={view.difficulty}
            daily={view.daily}
            resumeId={view.resumeId}
            variant={view.variant}
            art={view.art}
            photo={view.photo}
            computers={view.computers}
            chess={view.chess}
            onExit={back}
          />
        ) : view.kind === 'local' ? (
          <LocalRunner game={view.game} chess={view.chess} onExit={() => open(view.game)} />
        ) : view.kind === 'room' ? (
          <RoomScreen
            key={view.roomId}
            roomId={view.roomId}
            onExit={back}
            onInvite={(r) => setInviteTo(r)}
            onOpenRoom={toRoom}
          />
        ) : view.kind === 'game' ? (
          <GameDetail
            key={view.game.id}
            game={view.game}
            hub={hub}
            back="All games"
            onClose={() => setView({ kind: 'hub' })}
            onResume={resume}
            onSolo={(mode, difficulty, more) =>
              setView({ kind: 'solo', game: view.game, mode, difficulty, from: 'game', ...more })
            }
            onLocal={(chess) => setView({ kind: 'local', game: view.game, chess })}
            onRoom={toRoom}
          />
        ) : (
          <div data-keep className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
            {extra === 'me' ? (
              <GamingProfileScreen
                back={GAMING_CENTER}
                onBack={() => setExtra(null)}
                onResume={resume}
                onMissions={() => {
                  setTab('achievements');
                  setSub((x) => ({ ...x, achievements: 'missions' }));
                }}
              />
            ) : (
              <>
                <CenterHead
                  division="games"
                  onDivision={onDivision}
                  tab={tab}
                  onTab={setTab}
                  onProfile={() => setExtra('me')}
                  onSettings={isOwner ? () => setExtra('admin') : undefined}
                  card={<GamingHeader section="games" onOpen={() => setExtra('me')} />}
                />
                {extra === 'admin' && isOwner ? (
                  <>
                    <Back onClick={() => setExtra(null)} />
                    <AdminTab onSaved={() => void reload()} />
                  </>
                ) : extra === 'guide' && hub ? (
                  <>
                    <Back onClick={() => setExtra(null)} />
                    <GuideTab games={games} onPlay={open} />
                  </>
                ) : error && !hub ? (
                  <StateView
                    state="error"
                    title="Games didn’t load"
                    description={error}
                    action={
                      <Button size="sm" variant="secondary" onClick={() => void reload()}>
                        Try again
                      </Button>
                    }
                  />
                ) : !hub ? (
                  <div role="status" className="flex flex-col gap-5">
                    <span className="sr-only">Loading games…</span>
                    <Skeleton className="h-[132px] w-full rounded-2xl sm:h-[76px]" />
                    <Skeleton className="h-52 w-full rounded-2xl" />
                    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                      {[0, 1, 2, 3].map((i) => (
                        <Skeleton key={i} className="h-72 rounded-2xl" />
                      ))}
                    </div>
                  </div>
                ) : !on ? (
                  <StateView
                    state="empty"
                    title="Games are switched off"
                    description="Your workspace owner has turned games off."
                  />
                ) : tab === 'play' ? (
                  <>
                    <FindBar division="games" onMore={() => setTab('multiplayer')} />
                    <Browse
                      division="games"
                      games={games}
                      discover={hub.discover}
                      onOpen={open}
                      onPlay={playNow}
                    >
                      <Today
                        hub={hub}
                        onResume={resume}
                        onOpen={open}
                        onRoom={toRoom}
                        onDaily={(g) =>
                          setView({
                            kind: 'solo',
                            game: g,
                            mode: 'solo',
                            difficulty: 'medium',
                            daily: true,
                          })
                        }
                      />
                    </Browse>
                    <Button
                      variant="ghost"
                      className="self-center"
                      onClick={() => setExtra('guide')}
                      data-testid="open-guides"
                    >
                      <BookOpen /> Game guide: rules, controls and tips of every game
                    </Button>
                    <RewardsPolicyCard about="games" />
                  </>
                ) : tab === 'multiplayer' ? (
                  <>
                    <SubTabs
                      label="Multiplayer"
                      value={sub.multiplayer}
                      onChange={(multiplayer) => setSub((x) => ({ ...x, multiplayer }))}
                      list={[
                        { id: 'arena', title: 'Players and rooms' },
                        { id: 'rooms', title: 'My games', count: hub.rooms.length },
                        { id: 'challenges', title: 'Challenges' },
                        { id: 'teams', title: 'Teams' },
                      ]}
                    />
                    {sub.multiplayer === 'arena' ? (
                      <GamingArenaPage
                        section="games"
                        other={otherAccount}
                        onRoom={toRoom}
                        onCup={openCup}
                        onPlay={playFor}
                      />
                    ) : sub.multiplayer === 'rooms' ? (
                      <RoomsTab hub={hub} onRoom={toRoom} onBrowse={() => setTab('play')} />
                    ) : sub.multiplayer === 'teams' ? (
                      <TeamsTab onOpenChat={onOpenChat} focus={teamFocus} />
                    ) : (
                      <ChallengesTab onOpenRoom={toRoom} />
                    )}
                  </>
                ) : tab === 'tournaments' ? (
                  <TournamentsTab
                    key={tournamentFocus ?? ''}
                    focus={tournamentFocus}
                    onPlay={playFor}
                  />
                ) : tab === 'achievements' ? (
                  <>
                    <SubTabs
                      label="Achievements"
                      value={sub.achievements}
                      onChange={(achievements) => setSub((x) => ({ ...x, achievements }))}
                      list={[
                        { id: 'badges', title: 'Rank and achievements' },
                        { id: 'missions', title: 'Missions' },
                        { id: 'trophies', title: 'Trophies' },
                        { id: 'fame', title: 'Hall of Fame' },
                      ]}
                    />
                    {sub.achievements === 'badges' ? (
                      <AchievementsPage division="games" />
                    ) : sub.achievements === 'missions' ? (
                      <MissionsTab />
                    ) : sub.achievements === 'trophies' ? (
                      <TrophiesTab />
                    ) : (
                      <HallOfFameTab />
                    )}
                  </>
                ) : (
                  <>
                    <SubTabs
                      label="Leaderboard"
                      value={sub.leaderboard}
                      onChange={(leaderboard) => setSub((x) => ({ ...x, leaderboard }))}
                      list={[
                        { id: 'players', title: 'Players' },
                        {
                          id: 'company',
                          title: isConnect() ? 'SampCoins and games' : 'My company',
                        },
                      ]}
                    />
                    {sub.leaderboard === 'players' ? (
                      <BoardsPage division="games" />
                    ) : (
                      <LeaderboardTab hub={hub} />
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
        <RewardsPolicyFirst about="games" />
        {inviteTo ? <InviteMore room={inviteTo} onClose={() => setInviteTo(null)} /> : null}
      </main>
    </OtherAccountGames.Provider>
  );
}

const Back = ({ onClick }: { onClick: () => void }) => (
  <Button variant="ghost" size="sm" className="self-start" onClick={onClick}>
    <ArrowLeft /> Back
  </Button>
);

/** Play now: alone at the middle level, else against the computer, else the game's own screen. */
function quickStart(game: HubGame): View {
  if (game.axes) return { kind: 'game', game };
  if (game.modes.includes('solo'))
    return { kind: 'solo', game, mode: 'solo', difficulty: 'medium' };
  if (game.modes.includes('computer'))
    return {
      kind: 'solo',
      game,
      mode: 'computer',
      difficulty: 'medium',
      ...(game.id === 'chess' ? { chess: readChessChoice() } : {}),
    };
  return { kind: 'game', game };
}

/** Between the search and the shelves: what waits for you, and today's games. */
function Today({
  hub,
  onResume,
  onOpen,
  onDaily,
  onRoom,
}: {
  hub: GamesHub;
  onResume: (x: UnfinishedGame) => void;
  onOpen: (g: HubGame) => void;
  onDaily: (g: HubGame) => void;
  onRoom: (roomId: string) => void;
}) {
  const me = useAuth().session!.user.userId;
  const invites = hub.rooms.filter(
    (r) => r.status === 'lobby' && r.members.some((m) => m.status === 'invited' && m.userId === me),
  );
  return (
    <>
      {invites.length ? (
        <section className="flex flex-col gap-2" aria-label="Invitations">
          {invites.map((r) => (
            <button
              key={r.roomId}
              type="button"
              onClick={() => onRoom(r.roomId)}
              className="flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent-soft px-4 py-3 text-start transition hover:shadow-md"
            >
              <span className="text-2xl" aria-hidden>
                {anyGameById(r.game)?.emoji}
              </span>
              <span className="flex-1 text-body text-text">
                You’re invited to {hubGameTitle(r.game)} ·{' '}
                {r.members.filter((m) => m.status === 'joined').length} joined
              </span>
              <span className="text-label text-accent">Open</span>
            </button>
          ))}
        </section>
      ) : null}
      <ContinuePlaying section="games" onResume={onResume} onStarted={onResume} />
      {hub.settings.dailyChallenges && hub.daily.games.length ? (
        <section className="flex flex-col gap-3" aria-label="Today’s challenges">
          <ShelfTitle
            title="Today’s challenges"
            sub={`${hub.daily.streak ? `${hub.daily.streak}-day streak · ` : ''}The same for everyone, new every day`}
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {hub.daily.games.map((x) => {
              const g = HUB_GAME_BY_ID[x.game];
              return g ? (
                <button
                  key={x.game}
                  type="button"
                  disabled={x.done}
                  onClick={() => onDaily(g)}
                  className="flex min-w-0 items-center gap-3 overflow-hidden rounded-2xl border border-border bg-surface p-2 text-start transition enabled:hover:border-accent enabled:hover:shadow-md"
                  data-testid={`daily-${x.game}`}
                >
                  <span className="h-16 w-24 shrink-0 overflow-hidden rounded-xl">
                    <CenterArt game={g} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label font-medium text-text">
                      {g.title}
                    </span>
                    <span className="block text-meta text-text-muted">
                      {x.done
                        ? `Score ${x.score}${x.rank ? ` · #${x.rank} today` : ''}`
                        : `${x.players} played today`}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'me-1 rounded-full px-3 py-1 text-meta',
                      x.done ? 'bg-success/15 text-text' : 'bg-accent text-accent-fg',
                    )}
                  >
                    {x.done ? 'Done' : 'Play'}
                  </span>
                </button>
              ) : null;
            })}
          </div>
        </section>
      ) : null}
      <GameOfTheDayCard onPlay={onOpen} />
      {hub.openRooms.length ? (
        <section className="flex flex-col gap-3" aria-label="Open games you can join">
          <ShelfTitle title="Open games you can join" />
          <RoomList rooms={hub.openRooms} onRoom={onRoom} />
        </section>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- play tab

function SectionTitle({
  icon,
  title,
  sub,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: string;
}) {
  return (
    <div className="mb-3 flex items-baseline gap-2">
      <span className="self-center text-accent [&_svg]:size-5">{icon}</span>
      <h2 className="text-title font-bold">{title}</h2>
      {sub ? <span className="text-meta text-text-muted">{sub}</span> : null}
    </div>
  );
}

/** Games the owner can switch on or off (retired ones follow the game they were folded into). */
const OFFERED = listedHubGames(HUB_GAMES);

// ---------------------------------------------------------------- rooms tab

function RoomsTab({
  hub,
  onRoom,
  onBrowse,
}: {
  hub: GamesHub;
  onRoom: (id: string) => void;
  onBrowse: () => void;
}) {
  if (!hub.rooms.length && !hub.openRooms.length)
    return (
      <StateView
        state="empty"
        title="No games going on"
        description="Pick a multiplayer game and invite colleagues or friends."
        action={<Button onClick={onBrowse}>Browse games</Button>}
      />
    );
  return (
    <div className="flex flex-col gap-6">
      {hub.rooms.length ? (
        <section>
          <SectionTitle icon={<Gamepad2 />} title="Your games" />
          <RoomList rooms={hub.rooms} onRoom={onRoom} />
        </section>
      ) : null}
      {hub.openRooms.length ? (
        <section>
          <SectionTitle icon={<Users />} title="Open to join" />
          <RoomList rooms={hub.openRooms} onRoom={onRoom} />
        </section>
      ) : null}
    </div>
  );
}

export function RoomList({ rooms, onRoom }: { rooms: RoomView[]; onRoom: (id: string) => void }) {
  const pn = usePlayerName();
  const { directory } = useEngine();
  const { session } = useAuth();
  const me = session!.user.userId;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {rooms.map((r) => {
        const g = anyGameById(r.game);
        const joined = r.members.filter((m) => m.status === 'joined');
        const mine = r.members.find((m) => m.userId === me);
        const turn = r.status === 'active' && r.toMove.includes(me);
        return (
          <button
            key={r.roomId}
            type="button"
            onClick={() => onRoom(r.roomId)}
            className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3 text-left transition hover:-translate-y-px hover:shadow-md"
            data-testid="room-row"
          >
            <span
              className="flex size-12 items-center justify-center rounded-xl text-2xl"
              style={{
                background: g
                  ? `linear-gradient(135deg, ${g.colors[0]}, ${g.colors[1]})`
                  : undefined,
              }}
            >
              {g?.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label font-bold">{hubGameTitle(r.game)}</span>
              <span className="block truncate text-meta text-text-muted">
                {r.hostId === me
                  ? 'You host'
                  : `${pn(r.hostId, nameOf(r.hostId, directory)).split(' ')[0]} hosts`}{' '}
                · {joined.length}/{r.max} joined
              </span>
            </span>
            <span className="flex -space-x-2">
              {joined.slice(0, 4).map((m) => (
                <Avatar
                  key={m.userId}
                  size="xs"
                  name={pn(m.userId, nameOf(m.userId, directory))}
                  src={avatarOf(m.userId, directory)}
                  userId={m.userId}
                  className="ring-2 ring-surface"
                />
              ))}
            </span>
            <span
              className={cn(
                'rounded-full px-2.5 py-1 text-meta font-semibold',
                turn
                  ? 'bg-accent text-accent-fg'
                  : mine?.status === 'invited'
                    ? 'bg-warning/15 text-warning'
                    : 'bg-surface-raised text-text-muted',
              )}
            >
              {turn
                ? 'Your turn'
                : mine?.status === 'invited'
                  ? 'Invited'
                  : r.status === 'lobby'
                    ? 'Waiting'
                    : 'Playing'}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- leaderboard

function LeaderboardTab({ hub }: { hub: GamesHub }) {
  const pn = usePlayerName();
  const api = useGamesApi();
  const { directory } = useEngine();
  const [period, setPeriod] = React.useState<'week' | 'month' | 'all'>('week');
  const [game, setGame] = React.useState('');
  const [scope, setScope] = React.useState<'people' | 'teams'>('people');
  const [rows, setRows] = React.useState<LeaderboardRow[] | null>(null);
  const [enabled, setEnabled] = React.useState(true);
  // Avatar Studio looks, where each person's avatar privacy allows (docs/avatar-studio.md).
  const avatarFor = useAvatarLookup(scope === 'people' && rows ? rows.map((r) => r.id) : []);
  const motion = useAvatarMotion();
  const load = React.useCallback(() => {
    void api.leaderboard({ period, game: game || undefined, scope }).then((r) => {
      setRows(r.rows);
      setEnabled(r.enabled);
    });
  }, [api, period, game, scope]);
  React.useEffect(load, [load]);
  useEngineChange(['games'], load);
  const scopeSwitch = (
    <div className="flex gap-2">
      <Chip active={scope === 'people'} onClick={() => setScope('people')}>
        🏢 Company
      </Chip>
      <Chip active={scope === 'teams'} onClick={() => setScope('teams')}>
        Teams
      </Chip>
    </div>
  );
  if (enabled && scope === 'people')
    return (
      <div className="flex flex-col gap-4">
        {scopeSwitch}
        <CompanyBoard games={hub.games} />
      </div>
    );
  if (!enabled)
    return (
      <StateView
        state="empty"
        title="Leaderboards are off"
        description="Your workspace owner has turned leaderboards off. Your own stats are still in My stats."
      />
    );
  const podium = rows?.slice(0, 3) ?? [];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {(['week', 'month', 'all'] as const).map((p) => (
          <Chip key={p} active={period === p} onClick={() => setPeriod(p)}>
            {p === 'week' ? 'This week' : p === 'month' ? 'This month' : 'All time'}
          </Chip>
        ))}
        <span className="mx-1 h-6 w-px bg-border" />
        <Chip active={scope === 'people'} onClick={() => setScope('people')}>
          🏢 Company
        </Chip>
        <Chip active={scope === 'teams'} onClick={() => setScope('teams')}>
          Teams
        </Chip>
        <select
          value={game}
          onChange={(e) => setGame(e.target.value)}
          className="ml-auto h-9 rounded-full border border-border bg-surface px-3 text-label"
          aria-label="Game"
        >
          <option value="">All games</option>
          {hub.games.map((g) => (
            <option key={g.id} value={g.id}>
              {g.emoji} {g.title}
            </option>
          ))}
        </select>
      </div>
      {rows === null ? <LogoLoader label="Loading…" /> : null}
      {rows && !rows.length ? (
        <StateView
          state="empty"
          title="No scores yet"
          description="Play a game to get on the board."
        />
      ) : null}
      {podium.length ? (
        <div className="grid grid-cols-3 items-end gap-3">
          {[podium[1], podium[0], podium[2]].map((r, i) =>
            r ? (
              <div
                key={r.id}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-2xl p-4 text-center text-white shadow-md',
                  i === 1
                    ? 'bg-gradient-to-b from-amber-400 to-amber-600 pb-8'
                    : i === 0
                      ? 'bg-gradient-to-b from-slate-400 to-slate-600'
                      : 'bg-gradient-to-b from-orange-500 to-orange-700',
                )}
              >
                <div className="text-3xl">{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : '🥉'}</div>
                {scope === 'people' ? (
                  avatarFor(r.id) ? (
                    <AvatarImage
                      spec={avatarFor(r.id)!}
                      size={72}
                      animate={motion && r.rank === 1 ? 'bounce' : 'none'}
                      idPrefix={`lb-${r.id}`}
                      alt={`${r.name ?? pn(r.id, nameOf(r.id, directory))}’s avatar`}
                      className="size-[72px] rounded-full bg-white/20 ring-2 ring-white/60"
                    />
                  ) : (
                    <Avatar
                      size="md"
                      name={r.name ?? pn(r.id, nameOf(r.id, directory))}
                      src={avatarOf(r.id, directory)}
                      userId={r.id}
                    />
                  )
                ) : null}
                <div className="truncate text-label font-bold">
                  {r.me ? (
                    'You'
                  ) : (
                    <PersonLink userId={r.id} name={r.name ?? pn(r.id, nameOf(r.id, directory))} />
                  )}
                </div>
                <div className="text-title font-black tabular-nums">
                  {game && r.best !== null ? r.best : r.points}
                </div>
                <div className="text-meta opacity-90">
                  {game && r.best !== null ? 'best score' : 'points'}
                </div>
              </div>
            ) : (
              <div key={i} />
            ),
          )}
        </div>
      ) : null}
      {rows && rows.length > 3 ? (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          {rows.slice(3).map((r) => (
            <div
              key={r.id}
              className={cn(
                'flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-0',
                r.me && 'bg-accent-soft',
              )}
            >
              <span className="w-8 text-right text-label font-bold tabular-nums text-text-muted">
                #{r.rank}
              </span>
              {scope === 'people' ? (
                avatarFor(r.id) ? (
                  <AvatarImage
                    spec={avatarFor(r.id)!}
                    size={32}
                    idPrefix={`lb-${r.id}`}
                    alt={`${r.name ?? pn(r.id, nameOf(r.id, directory))}’s avatar`}
                    className="size-8 rounded-full bg-surface-raised"
                  />
                ) : (
                  <Avatar
                    size="sm"
                    name={r.name ?? pn(r.id, nameOf(r.id, directory))}
                    src={avatarOf(r.id, directory)}
                    userId={r.id}
                  />
                )
              ) : null}
              <span className="flex-1 truncate text-label font-medium">
                {r.me ? (
                  'You'
                ) : (
                  <PersonLink userId={r.id} name={r.name ?? pn(r.id, nameOf(r.id, directory))} />
                )}
              </span>
              <span className="text-meta text-text-muted">
                {r.wins} wins · {r.played} played
              </span>
              <span className="w-20 text-right text-label font-bold tabular-nums">
                {game && r.best !== null ? r.best : `${r.points} SC`}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Games per day for the last 30 days (days without games show as empty). */
function ActivityBars({ days }: { days: GamesActivity['days'] }) {
  const by = new Map(days.map((d) => [d.day, d]));
  const list = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10);
    return by.get(d) ?? { day: d, games: 0, players: 0 };
  });
  const max = Math.max(1, ...list.map((x) => x.games));
  return (
    <div>
      <div className="flex h-24 items-end gap-[3px]">
        {list.map((d) => (
          <div
            key={d.day}
            title={`${d.day}: ${d.games} games, ${d.players} players`}
            className={cn('flex-1 rounded-t', d.games ? 'bg-accent' : 'bg-surface-raised')}
            style={{ height: `${Math.max(4, (d.games / max) * 100)}%` }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-text-subtle">
        <span>30 days ago</span>
        <span>Today</span>
      </div>
    </div>
  );
}

function BigStat({
  label,
  value,
  accent,
  suffix = '',
}: {
  label: string;
  value: number;
  accent: string;
  suffix?: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-surface p-4">
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: accent }} />
      <div className="text-meta uppercase tracking-wide text-text-subtle">{label}</div>
      <div className="text-display font-black tabular-nums" style={{ color: accent }}>
        {value}
        <span className="text-body font-semibold">{suffix}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- owner settings

function AdminTab({ onSaved }: { onSaved: () => void }) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [s, setS] = React.useState<GamesSettings | null>(null);
  const [activity, setActivity] = React.useState<GamesActivity | null>(null);
  React.useEffect(() => {
    void api.adminSettings().then(setS);
    void api.activity().then(setActivity);
  }, [api]);
  const save = async (next: GamesSettings) => {
    setS(next);
    try {
      setS(await api.setAdminSettings(next));
      onSaved();
      toast({ title: 'Game settings saved', tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  if (!s) return <LogoLoader label="Loading…" />;
  const toggle = (
    k: 'enabled' | 'publicRooms' | 'guestLinks' | 'sharing' | 'leaderboards' | 'dailyChallenges',
    label: string,
    hint: string,
  ) => (
    <label className="flex items-start gap-3 py-2">
      <input
        type="checkbox"
        className="mt-1"
        checked={s[k]}
        onChange={(e) => void save({ ...s, [k]: e.target.checked })}
      />
      <span>
        <span className="block text-label font-semibold">{label}</span>
        <span className="block text-meta text-text-muted">{hint}</span>
      </span>
    </label>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <GamesControlCentre />
      <PlayerNamesAdmin />
      <section
        id="games-settings"
        className="scroll-mt-4 rounded-2xl border border-border bg-surface p-4"
      >
        <div className="mb-2 text-title font-bold">Rules for this workspace</div>
        {toggle('enabled', 'Games on', 'Turn the whole Games section on or off for everyone.')}
        {toggle('dailyChallenges', 'Daily challenges', 'A new set of puzzles every day.')}
        {toggle('leaderboards', 'Leaderboards', 'Rankings by week, month and all time.')}
        {toggle(
          'publicRooms',
          'Open games',
          'People can open a game anyone in the workspace can join.',
        )}
        {toggle(
          'guestLinks',
          'Guest links',
          'Hosts can invite friends without an account into one game by a private link that expires.',
        )}
        {toggle(
          'sharing',
          'Sharing outside',
          'People can share their own scores and badges by link. Switching this off closes every shared link.',
        )}
        <label className="flex flex-wrap items-center gap-2 py-2 text-label font-semibold">
          Time to answer a challenge
          <select
            value={s.challengeSeconds}
            onChange={(e) => void save({ ...s, challengeSeconds: Number(e.target.value) })}
            className="h-9 rounded-lg border border-border bg-bg px-2 font-normal"
          >
            {[...new Set([15, 30, 45, 60, 120, 300, s.challengeSeconds])]
              .sort((a, b) => a - b)
              .map((x) => (
                <option key={x} value={x}>
                  {x < 120 ? `${x} seconds` : `${x / 60} minutes`}
                </option>
              ))}
          </select>
        </label>
        <div className="mt-3 text-label font-semibold">Categories</div>
        <div className="mt-1 flex flex-wrap gap-2">
          {HUB_CATEGORIES.map((c) => {
            const hidden = s.hiddenCategories.includes(c.id);
            return (
              <Chip
                key={c.id}
                active={!hidden}
                onClick={() =>
                  void save({
                    ...s,
                    hiddenCategories: hidden
                      ? s.hiddenCategories.filter((x) => x !== c.id)
                      : [...s.hiddenCategories, c.id],
                  })
                }
              >
                {c.emoji} {c.title}
              </Chip>
            );
          })}
        </div>
      </section>
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="mb-2 text-title font-bold">Activity (last 30 days)</div>
        {activity ? (
          <>
            <div className="mb-3 flex gap-3">
              <BigStat
                label="Games played"
                value={activity.perGame.reduce((x, p) => x + p.plays, 0)}
                accent="#6366F1"
              />
              <BigStat label="Games now" value={activity.rooms.active} accent="#16A34A" />
              <BigStat label="Waiting" value={activity.rooms.open} accent="#F59E0B" />
            </div>
            <ActivityBars days={activity.days} />
            <div className="mt-3 space-y-1">
              {activity.perGame.slice(0, 6).map((p) => (
                <div key={p.game} className="flex items-center justify-between text-meta">
                  <span>
                    {anyGameById(p.game)?.emoji} {hubGameTitle(p.game)}
                  </span>
                  <span className="text-text-muted">
                    {p.plays} plays · {p.players} people
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-2 text-[11px] text-text-subtle">
              Totals only. Nobody’s individual results are shown here.
            </div>
          </>
        ) : null}
      </section>
      <section className="rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
        <div className="mb-2 text-title font-bold">
          Games offered ({OFFERED.filter((g) => !s.disabledGames.includes(g.id)).length} of{' '}
          {OFFERED.length})
        </div>
        <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {OFFERED.map((g) => {
            const on = !s.disabledGames.includes(g.id);
            const multi = g.players.max > 2;
            return (
              <div
                key={g.id}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-raised"
              >
                <input
                  type="checkbox"
                  checked={on}
                  aria-label={`Offer ${g.title}`}
                  onChange={() =>
                    void save({
                      ...s,
                      disabledGames: on
                        ? [...s.disabledGames, g.id]
                        : s.disabledGames.filter((x) => x !== g.id),
                    })
                  }
                />
                <span>{g.emoji}</span>
                <span className="flex-1 truncate text-label">{g.title}</span>
                {multi ? (
                  <select
                    value={s.maxPlayers[g.id] ?? g.players.max}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      const mp = { ...s.maxPlayers };
                      if (v >= g.players.max) delete mp[g.id];
                      else mp[g.id] = v;
                      void save({ ...s, maxPlayers: mp });
                    }}
                    className="h-7 rounded border border-border bg-surface px-1 text-meta"
                    aria-label={`Most players for ${g.title}`}
                  >
                    {Array.from(
                      { length: g.players.max - g.players.min + 1 },
                      (_, i) => g.players.min + i,
                    ).map((n) => (
                      <option key={n} value={n}>
                        up to {n}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
      {activity?.reports.length ? (
        <section className="rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
          <div className="mb-2 text-title font-bold">Reports</div>
          {activity.reports.map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-3 border-b border-border py-2 last:border-0"
            >
              <span className="flex-1 text-body">
                {hubGameTitle(r.game)}: {r.reason}
                {r.details ? ` · ${r.details}` : ''}
              </span>
              <span className="text-meta text-text-muted">{r.status}</span>
              {r.status === 'open' ? (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void api
                        .handleReport(r.id, 'dismiss')
                        .then(() => api.activity().then(setActivity))
                    }
                  >
                    Dismiss
                  </Button>
                  {r.roomId.startsWith('chat:') ? (
                    <Button
                      size="sm"
                      onClick={() =>
                        void api
                          .handleReport(r.id, 'remove-message')
                          .then(() => api.activity().then(setActivity))
                      }
                    >
                      Remove the message
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() =>
                        void api
                          .handleReport(r.id, 'close-room')
                          .then(() => api.activity().then(setActivity))
                      }
                    >
                      End the game
                    </Button>
                  )}
                </>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}
      <div id="competition-admin" className="scroll-mt-4 lg:col-span-2">
        <CompetitionAdmin />
      </div>
      <div id="missions-admin" className="scroll-mt-4 lg:col-span-2">
        <MissionsAdmin />
      </div>
      <div id="teams-admin" className="scroll-mt-4 lg:col-span-2">
        <TeamsAdmin />
      </div>
      <div id="tournaments-admin" className="scroll-mt-4 lg:col-span-2">
        <TournamentsAdmin />
      </div>
      <div id="fame-admin" className="scroll-mt-4 lg:col-span-2">
        <FameAdmin />
      </div>
    </div>
  );
}
