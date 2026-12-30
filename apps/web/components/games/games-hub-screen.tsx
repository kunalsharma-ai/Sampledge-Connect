'use client';
import * as React from 'react';
import { WalletButton } from '../coin/wallet';
import { PointsNote, RewardsPolicyCard, RewardsPolicyFirst } from '../rewards/policy';
import { isConnect } from '@/lib/connect-mode';
import { ShareButton, SharedLinks } from './share-dialog';
import { ChessOptions, readChessChoice, type ChessChoice } from './chess-options';
import { LookPicker } from './look-picker';
import {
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
  anyGameById,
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
  type MyGames,
  type UnfinishedGame,
  type RoomView,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  StateView,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { AvatarImage, useAvatarLookup, useAvatarMotion } from '@/lib/avatar';
import { useAuth } from '@/lib/auth';
import { useEngine, useEngineChange, type DirectoryEntry } from '@/lib/engine';
import { useGamesApi, useGamesHub, usePlayerName } from '@/lib/games-hub';
import { avatarOf, avatarUrl, nameOf } from '../workspace/helpers';
import { OutcomePill, PerGameRecords, RecordCard } from './my-record';
import { LocalRunner, RoomScreen, SoloRunner, type SoloExtra } from './play';
import { JigdiPicturePicker } from './jigdi-board';
import { ContinuePlaying } from './continue-playing';
import { ChallengesTab, CompetitionAdmin } from './challenges';
import { GamingDashboardPanel, MissionsAdmin, MissionsTab } from './missions';
import { TeamsAdmin, TeamsTab } from './teams';
import { TournamentsAdmin, TournamentsTab, WeeklyCups } from './tournaments';
import { FameAdmin, HallOfFameTab, TrophiesTab } from './fame';
import { GamesControlCentre } from './control-centre';
import { CompanyBoard, RewardTableCard } from './company-board';
import { GameChatPanel } from './game-chat';
import { DiscoverTab } from './discover';
import { FindOpponentHero, FloatingFind, GamingArenaPage, WaysToPlay } from './match/arena';
import { useFinder } from './match/finder';
import { OnlinePlayersCard } from './match/online';
import { PlayerNameCard, PlayerNamesAdmin } from './player-name';
import { GameArt, LevelPicker } from './game-art';
import { GuideButton, GuideTab } from './game-guide';
import { RankCard } from '../rankings/rank-card';

type Dir = Map<string, DirectoryEntry>;
type View =
  | { kind: 'hub' }
  | ({
      kind: 'solo';
      game: HubGame;
      mode: 'solo' | 'computer';
      difficulty: Difficulty;
      daily?: boolean;
      resumeId?: string;
    } & SoloExtra)
  | { kind: 'local'; game: HubGame; chess?: ChessChoice }
  | { kind: 'room'; roomId: string };
type Tab =
  | 'play'
  | 'arena'
  | 'rooms'
  | 'missions'
  | 'teams'
  | 'tournaments'
  | 'trophies'
  | 'fame'
  | 'challenges'
  | 'leaderboard'
  | 'guide'
  | 'me'
  | 'admin';

/**
 * Games (docs/games-hub.md): daily challenges, a catalogue of solo, vs-computer and multiplayer
 * games, rooms with colleagues or connections, leaderboards and badges. Lives on the Social side.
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
  /** From MySpace: open a game's card, or play it (or today's first) as the daily challenge. */
  openGame?: { gameId: string | null; daily: boolean } | null;
  onGameOpened?: () => void;
  isOwner: boolean;
}) {
  const [view, setView] = React.useState<View>({ kind: 'hub' });
  const [tab, setTab] = React.useState<Tab>('play');
  const [teamFocus, setTeamFocus] = React.useState<string | null>(null);
  const [tournamentFocus, setTournamentFocus] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<HubGame | null>(null);
  const [inviteTo, setInviteTo] = React.useState<RoomView | null>(null);
  const { hub, error, reload } = useGamesHub();
  const finder = useFinder();
  const findRef = React.useRef(finder);
  findRef.current = finder;

  React.useEffect(() => {
    if (!openRoomId) return;
    if (openRoomId.startsWith('find:')) {
      // "Players are waiting" (docs/multiplayer.md): straight to finding one.
      setView({ kind: 'hub' });
      setTab('play');
      const game = openRoomId.slice(5) || null;
      void findRef.current?.find({ game, section: 'games' });
    } else if (openRoomId === 'leaderboard') {
      setView({ kind: 'hub' });
      setTab('leaderboard');
    } else if (openRoomId.startsWith('cheer:')) {
      setView({ kind: 'hub' });
      setTab('fame');
    } else if (/^(tournament|season):/.test(openRoomId)) {
      setView({ kind: 'hub' });
      setTab('tournaments');
      setTournamentFocus(openRoomId.startsWith('tournament:') ? openRoomId.split(':')[1]! : null);
    } else if (/^(team|team-invite|battle):/.test(openRoomId)) {
      // Team invites, team chat and battles open the Teams tab (docs/game-teams.md).
      setView({ kind: 'hub' });
      setTab('teams');
      setTeamFocus(openRoomId.startsWith('battle:') ? null : openRoomId.split(':')[1]!);
    } else setView({ kind: 'room', roomId: openRoomId });
    onRoomOpened?.();
  }, [openRoomId, onRoomOpened]);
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
    else if (game) setDetail(game);
    onGameOpened?.();
  }, [openGame, hub, onGameOpened]);

  const back = () => {
    setView({ kind: 'hub' });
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
  /** The game of a cup: its own page, to pick a level. */
  const playFor = (id: string) => {
    const g = hub?.games.find((x) => x.id === id);
    if (g) setDetail(g);
  };
  /** Open an unfinished game exactly where it was left. */
  const resume = (x: UnfinishedGame) => {
    const game = HUB_GAME_BY_ID[x.game];
    if (!game) return;
    setDetail(null);
    setView({
      kind: 'solo',
      game,
      mode: x.mode,
      difficulty: x.difficulty,
      daily: !!x.daily,
      resumeId: x.sessionId,
    });
  };

  return (
    <OtherAccountGames.Provider
      value={
        otherAccount && {
          ...otherAccount,
          // The game's dialog would stay over the other account: close it first.
          go: () => {
            setDetail(null);
            otherAccount.go();
          },
        }
      }
    >
      <main className="min-w-0 flex-1 overflow-y-auto bg-bg" data-testid="games-hub">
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
          <LocalRunner game={view.game} chess={view.chess} onExit={back} />
        ) : view.kind === 'room' ? (
          <RoomScreen
            key={view.roomId}
            roomId={view.roomId}
            onExit={back}
            onInvite={(r) => setInviteTo(r)}
            onOpenRoom={(roomId) => setView({ kind: 'room', roomId })}
          />
        ) : (
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
            {tab === 'play' && hub?.settings.enabled ? (
              <>
                <FindOpponentHero
                  section="games"
                  onArena={() => setTab('arena')}
                  other={otherAccount}
                />
                <OnlinePlayersCard section="games" />
                <WeeklyCups section="games" onOpen={openCup} onPlay={playFor} />
                <FloatingFind section="games" />
              </>
            ) : null}
            <HubHeader hub={hub} tab={tab} setTab={setTab} isOwner={isOwner} />
            {hub?.settings.enabled && (tab === 'play' || tab === 'leaderboard') ? (
              <RankCard board="games" />
            ) : null}
            {error && !hub ? (
              <StateView state="error" title="Games didn’t load" description={error} />
            ) : null}
            {!hub && !error ? (
              <div className="p-10 text-center text-text-muted">Loading games…</div>
            ) : null}
            {hub?.settings.enabled &&
            (tab === 'missions' ||
              tab === 'tournaments' ||
              tab === 'teams' ||
              tab === 'challenges' ||
              tab === 'leaderboard' ||
              tab === 'trophies' ||
              tab === 'me') ? (
              <PointsNote className="self-start" />
            ) : null}
            {hub && !hub.settings.enabled ? (
              <StateView
                state="empty"
                title="Games are switched off"
                description="Your workspace owner has turned games off."
              />
            ) : null}
            {hub && hub.settings.enabled && tab === 'play' ? (
              <RewardsPolicyCard about="games" />
            ) : null}
            {hub && hub.settings.enabled && tab === 'play' ? (
              <DiscoverTab
                onResume={resume}
                openRooms={
                  hub.openRooms.length ? (
                    <section>
                      <SectionTitle icon={<Users />} title="Open games you can join" />
                      <RoomList
                        rooms={hub.openRooms}
                        onRoom={(roomId) => setView({ kind: 'room', roomId })}
                      />
                    </section>
                  ) : null
                }
                hub={hub}
                onOpen={setDetail}
                onDaily={(g) =>
                  setView({
                    kind: 'solo',
                    game: g,
                    mode: 'solo',
                    difficulty: 'medium',
                    daily: true,
                  })
                }
                onRoom={(roomId) => setView({ kind: 'room', roomId })}
              />
            ) : null}
            {hub && hub.settings.enabled && tab === 'arena' ? (
              <GamingArenaPage
                section="games"
                other={otherAccount}
                onRoom={(roomId) => setView({ kind: 'room', roomId })}
                onCup={openCup}
                onPlay={playFor}
              />
            ) : null}
            {hub && hub.settings.enabled && tab === 'rooms' ? (
              <RoomsTab
                hub={hub}
                onRoom={(roomId) => setView({ kind: 'room', roomId })}
                onBrowse={() => setTab('play')}
              />
            ) : null}
            {hub && hub.settings.enabled && tab === 'missions' ? <MissionsTab /> : null}
            {hub && hub.settings.enabled && tab === 'teams' ? (
              <TeamsTab onOpenChat={onOpenChat} focus={teamFocus} />
            ) : null}
            {hub && hub.settings.enabled && tab === 'tournaments' ? (
              <TournamentsTab
                key={tournamentFocus ?? ''}
                focus={tournamentFocus}
                onPlay={playFor}
              />
            ) : null}
            {hub && hub.settings.enabled && tab === 'trophies' ? <TrophiesTab /> : null}
            {hub && hub.settings.enabled && tab === 'fame' ? <HallOfFameTab /> : null}
            {hub && hub.settings.enabled && tab === 'challenges' ? (
              <ChallengesTab onOpenRoom={(roomId) => setView({ kind: 'room', roomId })} />
            ) : null}
            {hub && tab === 'leaderboard' ? <LeaderboardTab hub={hub} /> : null}
            {hub && tab === 'me' ? (
              <>
                <GamingDashboardPanel onMissions={() => setTab('missions')} />
                <MeTab onResume={resume} />
              </>
            ) : null}
            {hub && hub.settings.enabled && tab === 'guide' ? (
              <GuideTab games={hub.games} onPlay={setDetail} />
            ) : null}
            {tab === 'admin' && isOwner ? <AdminTab onSaved={() => void reload()} /> : null}
          </div>
        )}
        <RewardsPolicyFirst about="games" />
        {detail ? (
          <GameDetail
            game={detail}
            hub={hub}
            onClose={() => setDetail(null)}
            onResume={resume}
            onSolo={(mode, difficulty, extra) => {
              setDetail(null);
              setView({ kind: 'solo', game: detail, mode, difficulty, ...extra });
            }}
            onLocal={(chess) => {
              setDetail(null);
              setView({ kind: 'local', game: detail, chess });
            }}
            onRoom={(roomId) => {
              setDetail(null);
              setView({ kind: 'room', roomId });
            }}
          />
        ) : null}
        {inviteTo ? <InviteMore room={inviteTo} onClose={() => setInviteTo(null)} /> : null}
      </main>
    </OtherAccountGames.Provider>
  );
}

// ---------------------------------------------------------------- header

function HubHeader({
  hub,
  tab,
  setTab,
  isOwner,
}: {
  hub: GamesHub | null;
  tab: Tab;
  setTab: (t: Tab) => void;
  isOwner: boolean;
}) {
  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'play', label: 'Play', icon: <Gamepad2 /> },
    { id: 'arena', label: 'Gaming Arena', icon: <Swords /> },
    {
      id: 'rooms',
      label: `My games${hub?.rooms.length ? ` (${hub.rooms.length})` : ''}`,
      icon: <Users />,
    },
    { id: 'missions', label: 'Missions', icon: <Target /> },
    { id: 'teams', label: 'Teams', icon: <Shield /> },
    { id: 'tournaments', label: 'Tournaments', icon: <Award /> },
    { id: 'trophies', label: 'Trophies', icon: <Gift /> },
    { id: 'fame', label: 'Hall of Fame', icon: <Landmark /> },
    { id: 'challenges', label: 'Challenges', icon: <Swords /> },
    { id: 'leaderboard', label: 'Leaderboard', icon: <Trophy /> },
    { id: 'me', label: 'My dashboard', icon: <Medal /> },
    { id: 'guide', label: 'Game guide', icon: <BookOpen /> },
    ...(isOwner ? [{ id: 'admin' as Tab, label: 'Game settings', icon: <Settings2 /> }] : []),
  ];
  const me = hub?.me;
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#4F46E5] via-[#7C3AED] to-[#DB2777] p-5 text-white shadow-lg sm:p-7">
      <div className="pointer-events-none absolute -right-6 -top-6 select-none text-[120px] leading-none opacity-20">
        🎲
      </div>
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-meta font-semibold uppercase tracking-widest opacity-90">
            <Sparkles className="size-4" /> Games
          </div>
          <h1 className="mt-1 text-display font-black leading-tight">Play, puzzle and compete</h1>
          <p className="mt-1 max-w-xl text-body opacity-90">
            Daily challenges, quick brain games and real multiplayer with{' '}
            {isConnect() ? 'your connections' : 'your colleagues and friends'}.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <WalletButton />
            <PointsNote onColour />
          </div>
        </div>
        {me ? (
          <div className="flex flex-wrap gap-2">
            <HeaderStat
              icon={<Trophy className="size-4" />}
              label="This week"
              value={`${me.pointsThisWeek} SC`}
            />
            <HeaderStat
              icon={<Crown className="size-4" />}
              label="Rank"
              value={me.rankThisWeek ? `#${me.rankThisWeek}` : '–'}
            />
            <HeaderStat
              icon={<Flame className="size-4" />}
              label="Streak"
              value={`${me.streak} day${me.streak === 1 ? '' : 's'}`}
            />
            <HeaderStat icon={<Medal className="size-4" />} label="Wins" value={String(me.wins)} />
          </div>
        ) : null}
      </div>
      <div className="relative mt-5 flex flex-wrap gap-1.5" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'flex items-center gap-1.5 rounded-full px-4 py-1.5 text-label font-semibold transition [&_svg]:size-4',
              tab === t.id
                ? 'bg-white text-[#4F46E5] shadow'
                : 'bg-white/15 text-white hover:bg-white/25',
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function HeaderStat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-24 rounded-2xl bg-white/15 px-3 py-2 backdrop-blur">
      <div className="flex items-center gap-1 text-meta opacity-90">
        {icon}
        {label}
      </div>
      <div className="text-title font-bold tabular-nums">{value}</div>
    </div>
  );
}

// ---------------------------------------------------------------- play tab

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'shrink-0 rounded-full border px-4 py-1.5 text-label font-medium transition',
        active
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-border bg-surface hover:border-accent',
      )}
    >
      {children}
    </button>
  );
}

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

function modeTags(g: HubGame): string[] {
  const out: string[] = [];
  if (g.modes.includes('solo')) out.push('Solo');
  if (g.modes.includes('computer')) out.push('Vs computer');
  if (g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams'))
    out.push(g.players.max > 2 ? `${g.players.min}-${g.players.max} players` : '2 players');
  if (g.modes.includes('teams')) out.push('Teams');
  return out;
}

/** Games the owner can switch on or off (retired ones follow the game they were folded into). */
const OFFERED = listedHubGames(HUB_GAMES);

// ---------------------------------------------------------------- game detail: pick a mode

function GameDetail({
  game: g,
  hub,
  onClose,
  onSolo,
  onRoom,
  onLocal,
  onResume,
}: {
  game: HubGame;
  hub: GamesHub | null;
  onClose: () => void;
  onResume: (x: UnfinishedGame) => void;
  onSolo: (mode: 'solo' | 'computer', d: Difficulty, extra: SoloExtra) => void;
  /** Two people on this device. */
  onLocal: (chess?: ChessChoice) => void;
  onRoom: (roomId: string) => void;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [difficulty, setDifficulty] = React.useState<Difficulty>('medium');
  const [variant, setVariant] = React.useState<string | undefined>(g.variants?.[0]?.id);
  // Two-choice variants (Quiz arena: format, then topic).
  const [axis, setAxis] = React.useState<string[]>(
    () => g.axes?.map((a) => a.options[0]!.id) ?? [],
  );
  React.useEffect(() => {
    if (g.axes) setVariant(axis.join('.'));
  }, [g.axes, axis]);
  const [art, setArt] = React.useState<number | null>(null);
  const [photo, setPhoto] = React.useState<string | null>(null);
  const roomModes = g.modes.filter(
    (m): m is 'two' | 'group' | 'teams' => m === 'two' || m === 'group' || m === 'teams',
  );
  const [mode, setMode] = React.useState<HubMode>(g.modes[0]!);
  const [invite, setInvite] = React.useState<string[]>([]);
  const [teams, setTeams] = React.useState<Record<string, number>>({});
  const [visibility, setVisibility] = React.useState<'private' | 'public'>('private');
  const [busy, setBusy] = React.useState(false);
  const [chat, setChat] = React.useState(false);
  const options = React.useRef<HTMLDivElement>(null);
  const [board, setBoard] = React.useState(false);
  // Computers at the table, and friends without an account (docs/game-guests.md).
  const [computers, setComputers] = React.useState(mode === 'computer' ? 1 : 0);
  const [guests, setGuests] = React.useState(false);
  // Two people on this device: nothing to set up or send.
  const [here, setHere] = React.useState(false);
  const [chess, setChess] = React.useState(readChessChoice);
  const isRoom = !here && (mode === 'two' || mode === 'group' || mode === 'teams');
  // Rooms can't use solo-only options (Quiz arena: Survival): fall back to the first other one.
  React.useEffect(() => {
    if (!g.axes || !isRoom) return;
    setAxis((cur) =>
      cur.map((x, i) => {
        const opts = g.axes![i]!.options;
        return opts.find((o) => o.id === x)?.solo ? opts.find((o) => !o.solo)!.id : x;
      }),
    );
  }, [g.axes, isRoom]);
  const max = mode === 'two' ? 2 : g.players.max;
  const need = mode === 'two' ? 1 : Math.max(0, g.players.min - 1);
  const canGuests = !!hub?.settings.guestLinks && guestGameOk(g) && mode !== 'teams';
  const mostComputers =
    mode === 'computer'
      ? maxComputers(g)
      : mode === 'group' && roomComputersOk(g)
        ? Math.min(3, max - 1 - invite.length)
        : 0;
  const leastComputers = mode === 'computer' ? 1 : 0;
  const robots = Math.min(mostComputers, Math.max(leastComputers, computers));

  /** Quick match: play whoever is waiting for this game, or wait for the next one. */
  const quick = async () => {
    setBusy(true);
    try {
      const r = await api.quickMatch(g.id);
      toast({
        title: r.matched
          ? 'Matched! Your game is starting'
          : 'Waiting for someone to join. You’ll hear when they do',
        tone: r.matched ? 'success' : 'info',
      });
      onRoom(r.roomId);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      const r = await api.createRoom({
        game: g.id,
        mode: mode as 'two' | 'group' | 'teams',
        invite,
        visibility,
        ...(robots ? { computers: robots } : {}),
        ...(canGuests && guests ? { guests: true } : {}),
        ...(mode === 'teams'
          ? { teams: invite.map((u, i) => teams[u] ?? (i % 2 === 0 ? 1 : 0)), hostTeam: 0 }
          : {}),
        ...(g.id === 'chess' ? { settings: { clock: chess.clock } } : {}),
        ...(g.settings
          ? {
              settings: {
                ...g.settings,
                ...(g.room === 'arena' ? { difficulty, ...(variant ? { variant } : {}) } : {}),
                ...(robots ? { difficulty } : {}),
                ...(g.id === 'quiz' && variant && quizVariant(variant)
                  ? quizRoomSettings(quizVariant(variant)!.format, quizVariant(variant)!.topic)
                  : {}),
              },
            }
          : {}),
      });
      onRoom(r.roomId);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  // The players' chat replaces the game card while open (back to the card when closed).
  if (chat) return <GameChatPanel game={g} onClose={() => setChat(false)} />;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={g.title} className="max-w-2xl" bodyClassName="p-0">
        <div className="relative h-40 overflow-hidden">
          <GameArt game={g} />
          <span className="absolute bottom-3 left-4 text-6xl drop-shadow-lg">{g.emoji}</span>
        </div>
        <div className="flex flex-col gap-4 p-5" data-testid="game-detail">
          <div>
            <div className="text-heading font-bold">{g.title}</div>
            <div className="text-body text-text-muted">{g.blurb}</div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-meta text-text-muted">
              {gameGenres(g).map((k) => {
                const x = GAME_GENRES.find((y) => y.id === k)!;
                return (
                  <span key={k} className="rounded-full bg-surface-raised px-2 py-0.5">
                    {x.emoji} {x.title}
                  </span>
                );
              })}
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="game-info">
            {[
              ['Players', modeTags(g).join(' · ') || 'Solo'],
              ['Time', g.minutes],
              [
                'Levels',
                g.difficulty
                  ? `${DIFFICULTIES.length}, up to ${DIFFICULTY_LABELS.impossible}`
                  : 'One',
              ],
              ['Multiplayer', roomModes.length ? 'Yes' : 'Solo only'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-border bg-surface-raised px-3 py-2">
                <dt className="text-meta text-text-muted">{k}</dt>
                <dd className="text-label font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <RewardTableCard gameId={g.id} />
          <div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setBoard((b) => !b)}
              aria-expanded={board}
              data-testid="game-leaderboard"
              className="max-[359px]:h-auto max-[359px]:max-w-full max-[359px]:whitespace-normal"
            >
              <Trophy /> {board ? 'Hide leaderboard' : 'Leaderboard for this game'}
            </Button>
            {board && hub ? (
              <div className="mt-3">
                <CompanyBoard games={hub.games} initialGame={g.id} />
              </div>
            ) : null}
          </div>
          {/* An unfinished game of this one: carry on, or start a new one (the old one stays). */}
          <ContinuePlaying
            game={g.id}
            title="You have an unfinished game"
            onResume={onResume}
            onStarted={onResume}
          />
          <WaysToPlay
            game={g}
            difficulty={difficulty}
            onRoom={onRoom}
            onFriends={() => {
              setHere(false);
              setMode('two');
              setTimeout(
                () => options.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                50,
              );
            }}
            onComputer={
              g.modes.includes('computer')
                ? () =>
                    onSolo('computer', difficulty, {
                      variant,
                      art: null,
                      photo: null,
                      ...(g.id === 'chess' ? { chess } : {}),
                    })
                : null
            }
          />
          <div ref={options}>
            <div className="mb-1.5 text-label font-semibold">All ways to play</div>
            <div className="flex flex-wrap gap-2">
              {g.modes.map((m) => (
                <Chip
                  key={m}
                  active={!here && mode === m}
                  onClick={() => {
                    setHere(false);
                    setMode(m);
                  }}
                >
                  {m === 'two' && localGameOk(g) ? 'Online' : HUB_MODE_LABELS[m]}
                </Chip>
              ))}
              {localGameOk(g) ? (
                <Chip active={here} onClick={() => setHere(true)}>
                  Two players, this device
                </Chip>
              ) : null}
              {g.modes.includes('two') && hub?.settings.publicRooms ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  disabled={busy}
                  onClick={() => void quick()}
                  data-testid="quick-match"
                >
                  <Zap /> Quick match
                </Button>
              ) : null}
            </div>
          </div>
          {g.id === 'chess' ? (
            <ChessOptions value={chess} onChange={setChess} colour={!here && !isRoom} />
          ) : null}
          {!here && mostComputers > leastComputers ? (
            <div>
              <div className="mb-1.5 text-label font-semibold">Computer players</div>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Computer players">
                {Array.from({ length: mostComputers - leastComputers + 1 }, (_, i) => {
                  const n = i + leastComputers;
                  return (
                    <Chip key={n} active={robots === n} onClick={() => setComputers(n)}>
                      {n === 0 ? 'None' : `🤖 ${n}`}
                    </Chip>
                  );
                })}
              </div>
            </div>
          ) : null}
          {!here && (!isRoom || g.room === 'arena' || robots > 0) && g.difficulty ? (
            <div>
              <div className="mb-1.5 text-label font-semibold">Difficulty</div>
              <LevelPicker game={g.id} value={difficulty} onChange={setDifficulty} />
            </div>
          ) : null}
          {g.axes
            ? g.axes.map((ax, k) => (
                <div key={ax.label}>
                  <div className="mb-1.5 text-label font-semibold">{ax.label}</div>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={ax.label}>
                    {ax.options
                      .filter((o) => !isRoom || !o.solo)
                      .map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          role="radio"
                          aria-checked={axis[k] === o.id}
                          title={o.blurb}
                          onClick={() => setAxis((cur) => cur.map((x, i) => (i === k ? o.id : x)))}
                          data-testid={`axis-${o.id}`}
                          className={cn(
                            'flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-label font-semibold transition',
                            axis[k] === o.id
                              ? 'border-accent bg-accent-soft'
                              : 'border-border hover:border-accent',
                          )}
                        >
                          <span aria-hidden>{o.emoji}</span> {o.title}
                        </button>
                      ))}
                  </div>
                  {ax.options.find((o) => o.id === axis[k])?.blurb ? (
                    <div className="mt-1 text-meta text-text-muted">
                      {ax.options.find((o) => o.id === axis[k])!.blurb}
                    </div>
                  ) : null}
                </div>
              ))
            : null}
          {(!isRoom || g.room === 'arena') && g.variants?.length && !g.axes ? (
            <div>
              <div className="mb-1.5 text-label font-semibold">Way to play</div>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Way to play">
                {g.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    role="radio"
                    aria-checked={variant === v.id}
                    onClick={() => setVariant(v.id)}
                    data-testid={`variant-${v.id}`}
                    className={cn(
                      'flex items-start gap-2 rounded-xl border-2 p-2.5 text-left transition',
                      variant === v.id
                        ? 'border-accent bg-accent-soft'
                        : 'border-border hover:border-accent',
                    )}
                  >
                    <span className="text-2xl leading-none">{v.emoji}</span>
                    <span>
                      <span className="block text-label font-semibold">{v.title}</span>
                      <span className="block text-meta text-text-muted">{v.blurb}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <LookPicker />
          {!isRoom && g.board === 'jigdi' ? (
            <JigdiPicturePicker
              custom={variant === 'custom'}
              art={art}
              onArt={setArt}
              photo={photo}
              onPhoto={setPhoto}
            />
          ) : null}
          {isRoom ? (
            <>
              <PeoplePicker
                selected={invite}
                max={max - 1}
                onChange={setInvite}
                teams={mode === 'teams' ? teams : undefined}
                onTeam={(u, t) => setTeams((x) => ({ ...x, [u]: t }))}
              />
              {canGuests ? (
                <label className="flex items-start gap-2 text-body">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={guests}
                    onChange={(e) => setGuests(e.target.checked)}
                    data-testid="invite-guests"
                  />
                  <span>
                    Invite friends outside SampConnect
                    <span className="block text-meta text-text-muted">
                      You get a private link to share. They play in their browser, no account
                      needed.
                    </span>
                  </span>
                </label>
              ) : null}
              {hub?.settings.publicRooms && mode !== 'two' ? (
                <label className="flex items-center gap-2 text-body">
                  <input
                    type="checkbox"
                    checked={visibility === 'public'}
                    onChange={(e) => setVisibility(e.target.checked ? 'public' : 'private')}
                  />
                  Let anyone in the workspace join (open game)
                </label>
              ) : null}
              <div className="text-meta text-text-muted">
                {guests && canGuests
                  ? 'You start the game from the waiting room when your friends are in.'
                  : mode === 'two'
                    ? 'The game starts as soon as they accept.'
                    : `Needs ${g.players.min} to start, up to ${max}. You start it from the waiting room.`}
              </div>
            </>
          ) : null}
          <div>
            <details className="text-body">
              <summary className="cursor-pointer font-semibold">How to play</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-text-muted">
                {g.howTo.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
              <div className="mt-3">
                <GuideButton id={g.id} />
              </div>
            </details>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setChat(true)} data-testid="open-game-chat">
              <MessageCircle /> Players’ chat
            </Button>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            {isRoom ? (
              <Button
                loading={busy}
                disabled={
                  busy ||
                  (visibility === 'private' &&
                    !(guests && canGuests) &&
                    invite.length + robots < need)
                }
                onClick={() => void create()}
                data-testid="create-room"
              >
                <UserPlus /> {mode === 'two' ? 'Send challenge' : 'Create game'}
              </Button>
            ) : (
              <Button
                disabled={g.board === 'jigdi' && variant === 'custom' && !photo}
                onClick={() =>
                  here
                    ? onLocal(g.id === 'chess' ? chess : undefined)
                    : onSolo(mode as 'solo' | 'computer', difficulty, {
                        variant,
                        computers: mode === 'computer' ? robots : undefined,
                        art: g.board === 'jigdi' && variant !== 'custom' ? art : null,
                        photo: variant === 'custom' ? photo : null,
                        chess: g.id === 'chess' ? chess : undefined,
                      })
                }
                data-testid="play-now"
              >
                <Play /> Play now
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Opens Games in your other account (work ↔ SampConnect Network), when you have one. */
const OtherAccountGames = React.createContext<{ to: 'work' | 'network'; go: () => void } | null>(
  null,
);

/**
 * Who you can invite comes from the server (`GET /v1/games/invitable`), so the list always
 * matches what the server accepts (docs/games-hub.md → "Who you can invite").
 */
export function PeoplePicker({
  selected,
  max,
  onChange,
  teams,
  onTeam,
  exclude = [],
}: {
  selected: string[];
  max: number;
  onChange: (ids: string[]) => void;
  teams?: Record<string, number>;
  onTeam?: (userId: string, team: number) => void;
  exclude?: string[];
}) {
  const api = useGamesApi();
  const other = React.useContext(OtherAccountGames);
  const [q, setQ] = React.useState('');
  const [data, setData] = React.useState<InvitablePeople | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () =>
        void api
          .invitable(q.trim())
          .then((d) => live && (setData(d), setFailed(false)))
          .catch(() => live && setFailed(true)),
      q ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, q]);
  // Keep the people already picked visible while the search changes.
  const [picked, setPicked] = React.useState<Map<string, InvitablePerson>>(new Map());
  const people = (data?.people ?? []).filter((p) => !exclude.includes(p.userId));
  const toggle = (p: InvitablePerson) => {
    const id = p.userId;
    if (!selected.includes(id)) setPicked((m) => new Map(m).set(id, p));
    onChange(
      selected.includes(id)
        ? selected.filter((x) => x !== id)
        : selected.length >= max
          ? selected
          : [...selected, id],
    );
  };
  const shown = [
    ...selected
      .filter((id) => !people.some((p) => p.userId === id))
      .map((id) => picked.get(id))
      .filter((p): p is InvitablePerson => !!p),
    ...people,
  ];
  const emptyText = q
    ? `No one matching “${q}” can be invited.`
    : data?.account === 'network'
      ? 'No one to invite yet. You can invite your connections, colleagues from your organization, people who follow you and people you chat with.'
      : 'No one to invite yet. Here you can invite active colleagues in your workspace.';
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-label font-semibold">
        <span>Invite people</span>
        <span className="text-meta font-normal text-text-muted">
          {selected.length} of {max} picked
        </span>
      </div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by name, @ID or title"
        aria-label="Search people to invite"
        className="mb-2 h-9 w-full rounded-lg border border-border bg-surface px-3 text-body outline-none focus:border-accent"
      />
      <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
        {shown.length ? (
          shown.map((p) => {
            const on = selected.includes(p.userId);
            return (
              <div
                key={p.userId}
                className={cn('flex items-center gap-3 px-3 py-2', on && 'bg-accent-soft')}
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle(p)}
                    disabled={!on && selected.length >= max}
                  />
                  <Avatar
                    size="sm"
                    name={p.displayName}
                    src={avatarUrl(p.avatarUrl)}
                    userId={p.userId}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label font-medium">
                      <PersonLink userId={p.userId} name={p.displayName} />
                      {p.handle ? (
                        <span className="ml-1 font-normal text-text-muted">@{p.handle}</span>
                      ) : null}
                    </span>
                    {p.title ? (
                      <span className="block truncate text-meta text-text-muted">{p.title}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-meta text-text-muted">
                    {INVITE_REASON_LABEL[p.reason]}
                  </span>
                </label>
                {teams && on && onTeam ? (
                  <select
                    value={teams[p.userId] ?? 1}
                    onChange={(e) => onTeam(p.userId, Number(e.target.value))}
                    className="h-8 rounded-md border border-border bg-surface px-2 text-meta"
                    aria-label={`Team for ${p.displayName}`}
                  >
                    <option value={0}>Your team</option>
                    <option value={1}>Other team</option>
                  </select>
                ) : null}
              </div>
            );
          })
        ) : (
          <div className="p-4 text-center text-meta text-text-muted">
            {failed
              ? 'Couldn’t load people. Check your connection.'
              : data
                ? emptyText
                : 'Loading…'}
          </div>
        )}
      </div>
      {data?.notTakingInvites ? (
        <p className="mt-1.5 text-meta text-text-muted">
          {data.notTakingInvites === 1 ? '1 person has' : `${data.notTakingInvites} people have`}{' '}
          turned off game invites.
        </p>
      ) : null}
      {other ? (
        <p className="mt-1.5 text-meta text-text-muted">
          {other.to === 'network'
            ? 'Friends outside your organization are in your SampConnect Network account. '
            : 'Colleagues without a Network profile are in your organization account. '}
          <button type="button" className="font-medium text-accent underline" onClick={other.go}>
            {other.to === 'network' ? 'Play with connections' : 'Play with your organization'}
          </button>
        </p>
      ) : null}
    </div>
  );
}

export function InviteMore({ room, onClose }: { room: RoomView; onClose: () => void }) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [ids, setIds] = React.useState<string[]>([]);
  const taken = room.members
    .filter((m) => m.status === 'joined' || m.status === 'invited')
    .map((m) => m.userId);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Invite to ${hubGameTitle(room.game)}`} className="max-w-lg">
        <PeoplePicker
          selected={ids}
          max={Math.max(0, room.max - taken.length)}
          onChange={setIds}
          exclude={taken}
        />
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!ids.length}
            onClick={() =>
              void api
                .act(room.roomId, { action: 'invite', userIds: ids })
                .then(onClose)
                .catch((e: Error) => toast({ title: e.message, tone: 'danger' }))
            }
          >
            Send invites
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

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
      {rows === null ? <div className="p-10 text-center text-text-muted">Loading…</div> : null}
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

// ---------------------------------------------------------------- my stats

function MeTab({ onResume }: { onResume: (s: UnfinishedGame) => void }) {
  const pn = usePlayerName();
  const api = useGamesApi();
  const { directory } = useEngine();
  const [me, setMe] = React.useState<MyGames | null>(null);
  const load = React.useCallback(() => void api.me().then(setMe), [api]);
  React.useEffect(load, [load]);
  useEngineChange(['games'], load);
  if (!me) return <div className="p-10 text-center text-text-muted">Loading…</div>;
  const s = me.stats;
  const earned = me.achievements.filter((a) => a.earnedAt).length;
  const setPrefs = (p: Partial<MyGames['prefs']>) =>
    void api.setPrefs({ ...me.prefs, ...p }).then((prefs) => setMe({ ...me, prefs }));
  return (
    <div className="flex flex-col gap-6">
      <PlayerNameCard />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <BigStat label="SampCoins" value={s.points} accent="#6366F1" />
        <BigStat label="Wins" value={s.wins} accent="#16A34A" />
        <BigStat label="Played" value={s.played} accent="#0EA5E9" />
        <BigStat label="Best daily streak" value={s.bestStreak} accent="#F59E0B" suffix=" days" />
      </div>
      <RecordCard stats={s} />
      <div className="flex flex-wrap items-center gap-2" data-testid="share-mine">
        <span className="text-label font-semibold">Share outside SampConnect</span>
        <ShareButton kind="record" label="My record" disabled={!s.record.completed} />
        <ShareButton
          kind="streak"
          label="My streak"
          disabled={s.streak < 2 && s.record.winStreak < 2}
        />
        <ShareButton kind="rank" label="My place this week" disabled={!s.rankThisWeek} />
        <SharedLinks />
      </div>
      <ContinuePlaying onResume={onResume} onStarted={onResume} />
      <section>
        <SectionTitle
          icon={<Medal />}
          title="Badges"
          sub={`${earned} of ${me.achievements.length} earned`}
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {me.achievements.map((a) => (
            <div
              key={a.id}
              className={cn(
                'flex flex-col items-center gap-1 rounded-2xl border p-3 text-center',
                a.earnedAt
                  ? 'border-warning/50 bg-warning/10'
                  : 'border-border bg-surface opacity-60 grayscale',
              )}
              title={a.description}
            >
              <div className="text-3xl">{a.emoji}</div>
              <div className="text-label font-bold">{a.title}</div>
              <div className="text-[11px] text-text-muted">{a.description}</div>
              {a.earnedAt ? <ShareButton kind="achievement" refId={a.id} what={a.title} /> : null}
            </div>
          ))}
        </div>
      </section>
      {s.perGame.length ? (
        <section>
          <SectionTitle icon={<Trophy />} title="By game" />
          <PerGameRecords stats={s} />
        </section>
      ) : null}
      <section>
        <SectionTitle icon={<Gamepad2 />} title="Recent games" />
        {me.history.length ? (
          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            {me.history.slice(0, 20).map((h) => (
              <div
                key={h.id}
                className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-0"
              >
                <span className="text-xl">{anyGameById(h.game)?.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-medium">
                    {hubGameTitle(h.game)}
                    {h.with.length ? (
                      <span className="text-text-muted">
                        {' '}
                        with{' '}
                        {h.with.map((u) => pn(u, nameOf(u, directory)).split(' ')[0]).join(', ')}
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-meta text-text-muted">{h.summary}</span>
                </span>
                <OutcomePill outcome={h.outcome} />
                <span className="w-14 text-right text-meta font-semibold tabular-nums">
                  +{h.points}
                </span>
                {h.outcome === 'left' ? (
                  <span className="w-9" />
                ) : (
                  <ShareButton kind="result" refId={h.id} what={hubGameTitle(h.game)} />
                )}
              </div>
            ))}
          </div>
        ) : (
          <StateView state="empty" title="No games yet" description="Your results show here." />
        )}
      </section>
      <section className="rounded-2xl border border-border bg-surface p-4">
        <div className="mb-2 text-label font-semibold">Game privacy</div>
        <label className="flex items-center gap-2 py-1 text-body">
          <input
            type="checkbox"
            checked={me.prefs.leaderboards}
            onChange={(e) => setPrefs({ leaderboards: e.target.checked })}
          />
          Show me on leaderboards
        </label>
        <label className="flex items-center gap-2 py-1 text-body">
          <input
            type="checkbox"
            checked={me.prefs.invites === 'everyone'}
            onChange={(e) => setPrefs({ invites: e.target.checked ? 'everyone' : 'nobody' })}
          />
          Let people invite me to games
        </label>
        <label className="flex items-center gap-2 py-1 text-body">
          <input
            type="checkbox"
            checked={me.prefs.pointAlerts}
            onChange={(e) => setPrefs({ pointAlerts: e.target.checked })}
          />
          Tell me what each game earned (quietly, in Notifications)
        </label>
        <label className="flex items-center gap-2 py-1 text-body">
          <input
            type="checkbox"
            checked={me.prefs.rankAlerts}
            onChange={(e) => setPrefs({ rankAlerts: e.target.checked })}
          />
          Tell me when I enter the top 10, reach #1 or someone overtakes me
        </label>
        <label className="flex items-center gap-2 py-1 text-body">
          <input
            type="checkbox"
            checked={me.prefs.competitionAlerts}
            onChange={(e) => setPrefs({ competitionAlerts: e.target.checked })}
          />
          Tell me about tournaments, team invites and team battles
        </label>
        <label className="flex items-center gap-2 py-1 text-body">
          <input
            type="checkbox"
            checked={me.prefs.cheerAlerts}
            onChange={(e) => setPrefs({ cheerAlerts: e.target.checked })}
          />
          Tell me when someone cheers for me
        </label>
        <div className="mt-1 text-meta text-text-muted">
          Game notifications and their sound are in Settings → Notifications → Games.
        </div>
      </section>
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
  if (!s) return <div className="p-10 text-center text-text-muted">Loading…</div>;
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
