'use client';
import * as React from 'react';
import { RewardsPolicyCard, RewardsPolicyFirst } from '../rewards/policy';
import {
  ArrowLeft,
  BookOpen,
  Brain,
  Medal,
  Play,
  Target,
  Trophy,
  PenLine,
  Swords,
} from 'lucide-react';
import {
  anyGameById,
  BRAIN_GAMES,
  GAMING_CENTER,
  HUB_GAMES,
  HUB_GAME_BY_ID,
  PACK_BRAIN_GAMES,
  gamesOfDivision,
  isBrainPuzzle,
  type GamesHub,
  BRAIN_CATEGORY_BY_ID,
  BRAIN_GAME_BY_ID,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  QUICK_VARIANTS,
  TYPING_DURATIONS,
  TYPING_LANGUAGES,
  TYPING_MAX_SECS,
  TYPING_MIN_SECS,
  TYPING_MODES,
  TYPING_TARGETS,
  brainGamesIn,
  parseTypingVariant,
  typingVariantId,
  type BrainBoard,
  type BrainCategoryId,
  type BrainGame,
  type BrainHistoryPoint,
  type BrainOverview,
  type Difficulty,
} from '@sampledge/contracts';
import { Avatar, Button, StateView, cn, PersonLink, LogoLoader } from '@sampledge/ui';
import { ComputerContext, useBrainApi, useBrainOverview } from '@/lib/brain';
import { CategoryBackdrop } from './patterns';
import { boardFor } from './registry';
import { LevelBadge, LineChart } from './run-frame';
import { lean, upright } from '../games/game-art';
import { GuideButton, GuideTab } from '../games/game-guide';
import { BrainPerformanceCenter } from './performance/performance-center';
import { TypingPractice, fmtSecs } from './typing/typing-board';
import { usePackLoaded } from '@/lib/brain-packs';
import {
  BattleRoom,
  BattlesPage,
  ChallengeDialog,
  ContentManager,
  DailyPanel,
  hiddenGames,
  packChoices,
  useIsArenaOwner,
} from './stages';
import { TournamentsTab } from '../games/tournaments';
import { GamingProfileScreen } from '../gaming-profile/screen';
import { GamingArenaPage, WaysToPlay } from '../games/match/arena';
import { GamingHeader } from '../games/match/gaming-header';
import { useWhenFinder, useSoloPresence } from '../games/match/finder-context';
import { useGamesHub } from '@/lib/games-hub';
import { ContinuePlaying } from '../games/continue-playing';
import { GameDetail } from '../games/game-detail';
import { PlayViewChoice } from '../games/play-view';
import { LocalRunner, SoloRunner, type SoloExtra } from '../games/play';
import { Browse } from '../gaming-center/browse';
import { FindBar } from '../gaming-center/find-bar';
import { CenterHead, SubTabs, setCenterTab, useCenterTab } from '../gaming-center/head';
import { AchievementsPage, BoardsPage, ProgressPage } from '../gaming-center/pages';
import { useKeptScroll } from '../gaming-center/scroll';
import './brain.css';
import { avatarUrl } from '../workspace/helpers';
import { RankCard } from '../rankings/rank-card';

type View =
  | { kind: 'landing' }
  /** One of the puzzles that run on the Games engine. */
  | { kind: 'puzzle'; id: string; start?: PuzzleRun }
  | { kind: 'category'; id: BrainCategoryId }
  | { kind: 'game'; id: string; from: BrainCategoryId }
  | {
      kind: 'play';
      id: string;
      from: BrainCategoryId;
      difficulty: Difficulty;
      variant: string | null;
      round: number;
      /** Against the computer's score (docs/multiplayer.md → The computer). */
      computer?: boolean;
    }
  | { kind: 'practice'; from: BrainCategoryId; difficulty: Difficulty }
  | { kind: 'guide' }
  | { kind: 'battle'; roomId: string }
  | { kind: 'content' }
  | { kind: 'profile' };
/** Pages inside one of the five (docs/gaming-center.md). */
type Sub = {
  multiplayer: 'arena' | 'battles';
  achievements: 'badges' | 'performance' | 'progress';
};

const LEVEL_KEY = 'sc.brain.level';
const VARIANT_KEY = 'sc.brain.variant.';

/**
 * Brain Arena, one half of the Gaming Center (docs/gaming-center.md, docs/brain-arena.md). The other
 * half is components/games/games-hub-screen.tsx.
 */
export function BrainArenaScreen({
  openRoomId,
  onRoomOpened,
  otherAccount = null,
  onDivision,
}: {
  /** A match or battle to open; `find:<game>` looks for an opponent. */
  openRoomId?: string | null;
  onRoomOpened?: () => void;
  /** Your other account (work ↔ SampConnect), to play with everyone there. */
  otherAccount?: { to: 'work' | 'network'; go: () => void } | null;
  /** Goes over to Your Games; not given when this person does not have it. */
  onDivision?: () => void;
} = {}) {
  const [view, setView] = React.useState<View>({ kind: 'landing' });
  const tab = useCenterTab();
  const [sub, setSub] = React.useState<Sub>({ multiplayer: 'arena', achievements: 'badges' });
  const [cup, setCup] = React.useState<string | null>(null);
  const owner = useIsArenaOwner();
  // The puzzles, favourites and what is played most come with Your Games.
  const { hub, reload: reloadHub } = useGamesHub();
  const { data, error, reload: reloadOverview } = useBrainOverview();
  const reload = () => {
    reloadOverview();
    void reloadHub();
  };
  const whenFinder = useWhenFinder();
  React.useEffect(() => {
    if (!openRoomId) return;
    if (openRoomId.startsWith('find:')) {
      setView({ kind: 'landing' });
      setCenterTab('play');
      const game = openRoomId.slice(5) || null;
      whenFinder((f) => void f.find({ game, section: 'brain' }));
    } else if (openRoomId.startsWith('tournament:')) {
      setView({ kind: 'landing' });
      setCenterTab('tournaments');
      setCup(openRoomId.split(':')[1]!);
    } else setView({ kind: 'battle', roomId: openRoomId });
    onRoomOpened?.();
  }, [openRoomId, onRoomOpened, whenFinder]);
  // Somebody waiting for this game can be offered while you play it alone.
  useSoloPresence(view.kind === 'play' ? view.id : null);
  const scroll = useKeptScroll<HTMLDivElement>(
    view.kind === 'landing' ? `landing ${tab}` : view.kind,
    'landing play',
  );

  let body: React.ReactNode;
  const playDaily = (id: string, difficulty: Difficulty, variant: string | null) => {
    const g = BRAIN_GAME_BY_ID[id];
    if (g) setView({ kind: 'play', id, from: g.arena, difficulty, variant, round: 0 });
  };
  const openCup = (id: string | null) => {
    setCup(id);
    setCenterTab('tournaments');
    setView({ kind: 'landing' });
  };
  const openGame = React.useCallback((g: { id: string }) => {
    const b = BRAIN_GAME_BY_ID[g.id];
    setView(b ? { kind: 'game', id: b.id, from: b.arena } : { kind: 'puzzle', id: g.id });
  }, []);
  /** Starts at once, at the level played last. */
  const playNow = React.useCallback((g: { id: string }) => {
    const b = BRAIN_GAME_BY_ID[g.id];
    if (!b)
      setView({
        kind: 'puzzle',
        id: g.id,
        start: { kind: 'solo', mode: 'solo', difficulty: savedLevel() },
      });
    // The workspace's own packs ask for a pack first.
    else if (PACK_BRAIN_GAMES.some((x) => x.id === b.id))
      setView({ kind: 'game', id: b.id, from: b.arena });
    else
      setView({
        kind: 'play',
        id: b.id,
        from: b.arena,
        difficulty: savedLevel(),
        variant: savedVariant(b),
        round: 0,
      });
  }, []);
  /** The game of a cup: its own page, to pick a level. */
  const playFor = (id: string) => {
    if (anyGameById(id)) openGame({ id });
  };
  const toRoom = (roomId: string) => setView({ kind: 'battle', roomId });
  if (view.kind === 'puzzle')
    body = (
      <Puzzle
        key={view.id}
        id={view.id}
        start={view.start}
        hub={hub}
        onExit={() => {
          reload();
          setView({ kind: 'landing' });
        }}
        onRoom={toRoom}
      />
    );
  else if (view.kind === 'play') {
    const game = BRAIN_GAME_BY_ID[view.id]!;
    const Board = boardFor(view.id);
    body = (
      <React.Suspense fallback={<StateView state="loading" title="Opening the game…" />}>
        <PackGate variant={view.variant}>
          <ComputerContext.Provider value={!!view.computer}>
            <Board
              key={view.round}
              game={game}
              difficulty={view.difficulty}
              variant={view.variant}
              onExit={() => {
                reload();
                setView({ kind: 'game', id: view.id, from: view.from });
              }}
              onAgain={() => setView({ ...view, round: view.round + 1 })}
            />
          </ComputerContext.Provider>
        </PackGate>
      </React.Suspense>
    );
  } else if (view.kind === 'battle')
    body = (
      <BattleRoom
        roomId={view.roomId}
        onExit={() => {
          reload();
          setView({ kind: 'landing' });
        }}
        onOpenRoom={(roomId) => setView({ kind: 'battle', roomId })}
      />
    );
  else if (view.kind === 'content')
    body = (
      <ContentManager
        onBack={() => {
          reload();
          setView({ kind: 'landing' });
        }}
      />
    );
  else if (view.kind === 'profile')
    body = (
      <div className="mx-auto flex w-full max-w-6xl flex-col p-4 pb-10 sm:p-6">
        <GamingProfileScreen back={GAMING_CENTER} onBack={() => setView({ kind: 'landing' })} />
      </div>
    );
  else if (view.kind === 'practice')
    body = (
      <TypingPractice
        level={view.difficulty}
        onExit={() => setView({ kind: 'game', id: 'brain-typing', from: view.from })}
      />
    );
  else if (view.kind === 'guide')
    body = (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 pb-10 sm:p-6">
        <BackHome onClick={() => setView({ kind: 'landing' })} />
        <GuideTab games={GUIDED} onPlay={openGame} />
      </div>
    );
  else if (error && !data)
    body = (
      <StateView
        state="error"
        title="Couldn’t open the Brain & Skills Arena"
        description={error}
        action={<Button onClick={reload}>Try again</Button>}
      />
    );
  else if (!data) body = <StateView state="loading" title="Opening the arena…" />;
  else if (view.kind === 'landing')
    body = (
      <div data-keep className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 pb-10 sm:p-6">
        <CenterHead
          division="brain"
          onDivision={onDivision}
          tab={tab}
          onTab={setCenterTab}
          onProfile={() => setView({ kind: 'profile' })}
          onSettings={owner ? () => setView({ kind: 'content' }) : undefined}
          card={<GamingHeader section="brain" onOpen={() => setView({ kind: 'profile' })} />}
        />
        {tab === 'play' ? (
          <>
            <FindBar division="brain" onMore={() => setCenterTab('multiplayer')} />
            <Browse
              division="brain"
              games={gamesOfDivision('brain', hub?.games ?? [], {
                brain: true,
                brainOff: hiddenGames(data),
              })}
              discover={hub?.discover}
              best={(id) => data.games[id]?.bestSummary ?? undefined}
              onOpen={openGame}
              onPlay={playNow}
            >
              <ContinuePlaying
                section="brain"
                onResume={(x) =>
                  setView({
                    kind: 'puzzle',
                    id: x.game,
                    start: {
                      kind: 'solo',
                      mode: x.mode,
                      difficulty: x.difficulty,
                      resumeId: x.sessionId,
                    },
                  })
                }
                onStarted={(x) =>
                  setView({
                    kind: 'puzzle',
                    id: x.game,
                    start: {
                      kind: 'solo',
                      mode: x.mode,
                      difficulty: x.difficulty,
                      resumeId: x.sessionId,
                    },
                  })
                }
              />
              <DailyPanel onPlay={playDaily} />
            </Browse>
            <Button
              variant="ghost"
              className="self-center"
              onClick={() => setView({ kind: 'guide' })}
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
                { id: 'battles', title: 'Brain battles' },
              ]}
            />
            {sub.multiplayer === 'arena' ? (
              <GamingArenaPage
                section="brain"
                other={otherAccount}
                onRoom={toRoom}
                onCup={openCup}
                onPlay={playFor}
              />
            ) : (
              <BattlesPage data={data} onRoom={toRoom} />
            )}
          </>
        ) : tab === 'tournaments' ? (
          <TournamentsTab key={cup ?? ''} focus={cup} section="brain" onPlay={playFor} />
        ) : tab === 'achievements' ? (
          <>
            <SubTabs
              label="Achievements"
              value={sub.achievements}
              onChange={(achievements) => setSub((x) => ({ ...x, achievements }))}
              list={[
                { id: 'badges', title: 'Rank and achievements' },
                { id: 'performance', title: 'Performance centre' },
                { id: 'progress', title: 'Matches and weeks' },
              ]}
            />
            {sub.achievements === 'badges' ? (
              <AchievementsPage division="brain" />
            ) : sub.achievements === 'progress' ? (
              <ProgressPage division="brain" />
            ) : (
              <BrainPerformanceCenter
                onPractise={(c) => setView({ kind: 'category', id: c as BrainCategoryId })}
                onGame={playFor}
              />
            )}
          </>
        ) : (
          <BoardsPage division="brain" />
        )}
        <RewardsPolicyFirst about="games" />
      </div>
    );
  else if (view.kind === 'category')
    body = (
      <CategoryPage
        onDaily={playDaily}
        id={view.id}
        data={data}
        onBack={() => setView({ kind: 'landing' })}
        onGame={(id) => setView({ kind: 'game', id, from: view.id })}
      />
    );
  else
    body = (
      <GamePage
        game={BRAIN_GAME_BY_ID[view.id]!}
        from={view.from}
        data={data}
        onBack={() => setView({ kind: 'landing' })}
        onPlay={(difficulty, variant) =>
          setView({ kind: 'play', id: view.id, from: view.from, difficulty, variant, round: 0 })
        }
        onComputer={(difficulty, variant) =>
          setView({
            kind: 'play',
            id: view.id,
            from: view.from,
            difficulty,
            variant,
            round: 0,
            computer: true,
          })
        }
        onPractice={(difficulty) => setView({ kind: 'practice', from: view.from, difficulty })}
        onRoom={(roomId) => setView({ kind: 'battle', roomId })}
      />
    );
  return (
    <div
      {...scroll}
      className="h-full min-h-0 w-full flex-1 overflow-y-auto bg-bg"
      data-testid="brain-arena"
    >
      {body}
    </div>
  );
}

const BackHome = ({ onClick }: { onClick: () => void }) => (
  <Button variant="ghost" size="sm" className="self-start" onClick={onClick}>
    <ArrowLeft /> {GAMING_CENTER}
  </Button>
);
/** Every game with a guide: the workspace's own packs have none. */
const GUIDED = [
  ...BRAIN_GAMES.filter((g) => !PACK_BRAIN_GAMES.some((p) => p.id === g.id)),
  ...HUB_GAMES.filter((g) => isBrainPuzzle(g.id)),
];
const read = (key: string) =>
  typeof window === 'undefined' ? null : window.localStorage.getItem(key);
function savedLevel(): Difficulty {
  const l = read(LEVEL_KEY);
  return (DIFFICULTIES as readonly string[]).includes(l ?? '') ? (l as Difficulty) : 'medium';
}
const savedVariant = (g: BrainGame): string | null =>
  read(VARIANT_KEY + g.id) ?? g.defaultVariant ?? g.variants?.[0]?.id ?? null;

type PuzzleRun =
  | ({
      kind: 'solo';
      mode: 'solo' | 'computer';
      difficulty: Difficulty;
      resumeId?: string;
    } & SoloExtra)
  | { kind: 'local' };

/** A puzzle's own screen and its games, on the Games engine. */
function Puzzle({
  id,
  start,
  hub,
  onExit,
  onRoom,
}: {
  id: string;
  start?: PuzzleRun;
  hub: GamesHub | null;
  onExit: () => void;
  onRoom: (roomId: string) => void;
}) {
  const game = HUB_GAME_BY_ID[id]!;
  const [run, setRun] = React.useState<PuzzleRun | null>(start ?? null);
  // Started from a card: back to the cards. Started from here: back to here.
  const leave = () => (run === start ? onExit() : setRun(null));
  if (run?.kind === 'solo')
    return (
      <SoloRunner
        key={`${run.mode}-${run.difficulty}-${run.variant ?? ''}-${run.resumeId ?? ''}`}
        {...run}
        game={game}
        onExit={leave}
      />
    );
  if (run) return <LocalRunner game={game} onExit={leave} />;
  return (
    <GameDetail
      game={game}
      hub={hub}
      back="All games"
      onClose={onExit}
      onResume={(x) =>
        setRun({ kind: 'solo', mode: x.mode, difficulty: x.difficulty, resumeId: x.sessionId })
      }
      onSolo={(mode, difficulty, extra) => setRun({ kind: 'solo', mode, difficulty, ...extra })}
      onLocal={() => setRun({ kind: 'local' })}
      onRoom={onRoom}
    />
  );
}

/** Waits for a content pack's questions before a pack game's board starts. */
function PackGate({ variant, children }: { variant: string | null; children: React.ReactNode }) {
  const ready = usePackLoaded(variant);
  return ready ? <>{children}</> : <StateView state="loading" title="Loading the pack…" />;
}

// ---------------------------------------------------------------- category

function CategoryPage({
  id,
  data,
  onBack,
  onGame,
  onDaily,
}: {
  id: BrainCategoryId;
  data: BrainOverview;
  onBack: () => void;
  onGame: (id: string) => void;
  onDaily: (id: string, d: Difficulty, variant: string | null) => void;
}) {
  const c = BRAIN_CATEGORY_BY_ID[id];
  const disabled = hiddenGames(data);
  const games = brainGamesIn(id).filter((g) => !disabled.has(g.id));
  const mine = data.categories[id];
  return (
    <div className="flex flex-col pb-10" data-testid={`brain-category-${id}`}>
      <section className="relative overflow-hidden text-white">
        <CategoryBackdrop cat={c} className="absolute inset-0 size-full" />
        <div className="relative flex flex-col gap-3 bg-gradient-to-t from-black/45 to-transparent px-5 pb-6 pt-3 sm:px-8">
          <Button
            variant="ghost"
            size="sm"
            className="self-start text-white hover:bg-white/15 hover:text-white"
            onClick={onBack}
          >
            <ArrowLeft /> All arenas
          </Button>
          <div className="flex items-center gap-4">
            <span className="text-6xl drop-shadow-lg" aria-hidden>
              {c.emoji}
            </span>
            <div>
              <h1 className="text-h1 font-black drop-shadow">{c.title}</h1>
              <p className="text-body opacity-90">{c.tagline}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-meta font-semibold">
            <span className="rounded-full bg-black/25 px-3 py-1">{games.length} games</span>
            <span className="rounded-full bg-black/25 px-3 py-1">
              {mine?.played ?? 0} rounds played
            </span>
            <span className="rounded-full bg-black/25 px-3 py-1">
              {mine?.points ?? 0} SC earned
            </span>
          </div>
        </div>
      </section>
      <RankCard board="brain" skill={id} className="mx-5 mt-5 sm:mx-8" />
      {id === 'daily' ? (
        <div className="px-5 pt-5 sm:px-8">
          <DailyPanel full onPlay={onDaily} />
        </div>
      ) : null}
      {games.length ? (
        <div className="grid grid-cols-1 gap-4 px-5 pt-5 sm:grid-cols-2 sm:px-8 xl:grid-cols-3">
          {games.map((g, i) => (
            <GameCard
              key={g.id}
              game={g}
              stats={data.games[g.id]}
              onOpen={() => onGame(g.id)}
              delay={i * 40}
            />
          ))}
        </div>
      ) : id === 'daily' ? null : (
        <StateView
          state="empty"
          title="Games for this arena are being added"
          description="This arena’s games are being finished and will appear here automatically."
        />
      )}
    </div>
  );
}

function GameCard({
  game: g,
  stats,
  onOpen,
  compact,
  delay = 0,
}: {
  game: BrainGame;
  stats?: BrainOverview['games'][string];
  onOpen: () => void;
  compact?: boolean;
  delay?: number;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      onPointerMove={lean}
      onPointerLeave={upright}
      className={cn(
        'sc-brain-tile sc-brain-rise flex shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface text-left shadow-sm',
        compact ? 'w-64' : 'w-full',
      )}
      style={{
        ['--brain-glow' as string]: g.colors[1],
        ['--brain-side' as string]: g.colors[0],
        animationDelay: `${delay}ms`,
      }}
      data-testid={`brain-game-${g.id}`}
    >
      <div
        className="relative flex h-28 items-center justify-center overflow-hidden"
        style={{ backgroundImage: `linear-gradient(135deg, ${g.colors[0]}, ${g.colors[1]})` }}
      >
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 30%, #fff 0 2px, transparent 3px), radial-gradient(circle at 70% 60%, #fff 0 1.5px, transparent 2.5px)',
            backgroundSize: '28px 28px, 22px 22px',
          }}
        />
        <span className="sc-brain-floor" aria-hidden />
        <span className="sc-brain-emoji sc-brain-block" aria-hidden>
          {g.emoji}
        </span>
        {stats?.completed ? (
          <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/30 px-2 py-0.5 text-meta font-semibold text-white">
            <Trophy className="size-3.5" /> {stats.completed}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <div className="text-label font-bold">{g.title}</div>
        <div className="line-clamp-2 text-meta text-text-muted">{g.blurb}</div>
        <div className="mt-auto flex flex-wrap gap-1 pt-1">
          {g.skills.slice(0, 3).map((s) => (
            <span
              key={s}
              className="rounded-full bg-surface-raised px-2 py-0.5 text-meta text-text-muted"
            >
              {s}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 pt-1 text-meta text-text-muted">
          <span>{g.minutes} min</span>
          <span>{stats ? `Best: ${stats.bestSummary ?? stats.best}` : 'Not played yet'}</span>
        </div>
      </div>
    </button>
  );
}

// ---------------------------------------------------------------- game page

function GamePage({
  game: g,
  from,
  data,
  onBack,
  onPlay,
  onComputer,
  onPractice,
  onRoom,
}: {
  game: BrainGame;
  from: BrainCategoryId;
  data: BrainOverview;
  onBack: () => void;
  onPlay: (d: Difficulty, variant: string | null) => void;
  /** The computer's score on the same round is the one to beat. */
  onComputer: (d: Difficulty, variant: string | null) => void;
  onPractice: (d: Difficulty) => void;
  onRoom: (roomId: string) => void;
}) {
  const packs = packChoices(data, g.id);
  const [challenge, setChallenge] = React.useState(false);
  const stats = data.games[g.id];
  const [level, setLevel] = React.useState<Difficulty>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(LEVEL_KEY) : null;
    return (DIFFICULTIES as readonly string[]).includes(saved ?? '')
      ? (saved as Difficulty)
      : 'medium';
  });
  const [variant, setVariant] = React.useState<string | null>(() => {
    const saved =
      typeof window !== 'undefined' ? window.localStorage.getItem(VARIANT_KEY + g.id) : null;
    if (packs) return packs.find((p) => p.variant === saved)?.variant ?? packs[0]?.variant ?? null;
    return saved ?? g.defaultVariant ?? g.variants?.[0]?.id ?? null;
  });
  React.useEffect(() => {
    window.localStorage.setItem(LEVEL_KEY, level);
  }, [level]);
  React.useEffect(() => {
    if (variant) window.localStorage.setItem(VARIANT_KEY + g.id, variant);
  }, [g.id, variant]);
  const cat = BRAIN_CATEGORY_BY_ID[from];
  const best = variant ? stats?.bestByVariant[variant] : undefined;
  const blocked = data.disabledGames.includes(g.id);

  return (
    <div className="flex flex-col pb-10" data-testid={`brain-gamepage-${g.id}`}>
      <section
        className="relative overflow-hidden text-white"
        style={{ backgroundImage: `linear-gradient(135deg, ${g.colors[0]}, ${g.colors[1]})` }}
      >
        <div className="relative flex flex-col gap-3 px-5 pb-6 pt-3 sm:px-8">
          <Button
            variant="ghost"
            size="sm"
            className="self-start text-white hover:bg-white/15 hover:text-white"
            onClick={onBack}
          >
            <ArrowLeft /> All games
          </Button>
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex size-24 items-center justify-center rounded-3xl bg-white/15 text-6xl font-black shadow-lg backdrop-blur">
              {g.emoji}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-h1 font-black">{g.title}</h1>
              <p className="max-w-xl text-body opacity-90">{g.blurb}</p>
              <div className="mt-2 flex flex-wrap gap-2 text-meta font-semibold">
                {g.skills.map((s) => (
                  <span key={s} className="rounded-full bg-black/20 px-2.5 py-0.5">
                    {s}
                  </span>
                ))}
                <span className="rounded-full bg-black/20 px-2.5 py-0.5">{g.minutes} min</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <MiniStat label="Played" value={stats?.played ?? 0} />
              <MiniStat label="Passed" value={stats?.completed ?? 0} />
              <MiniStat
                label="Accuracy"
                value={stats?.accuracy != null ? `${stats.accuracy}%` : '–'}
              />
            </div>
          </div>
        </div>
      </section>
      <RankCard board="brain" game={g.id} className="mx-5 mt-5 sm:mx-8" />

      <div className="grid gap-5 px-5 pt-5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-5">
          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="mb-2 text-label font-bold">Level</h2>
            <div
              className="grid grid-cols-3 gap-2 sm:grid-cols-6"
              role="radiogroup"
              aria-label="Level"
            >
              {DIFFICULTIES.map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={level === d}
                  onClick={() => setLevel(d)}
                  className={cn(
                    'min-w-0 overflow-hidden rounded-xl border-2 px-0.5 py-2 text-center transition sm:px-2',
                    level === d
                      ? 'border-accent bg-accent/10'
                      : 'border-transparent bg-surface-raised hover:border-border-strong',
                  )}
                  data-testid={`brain-level-${d}`}
                >
                  <LevelBadge d={d} className="px-1.5 text-[11px] sm:px-2.5 sm:text-meta" />
                </button>
              ))}
            </div>
            {g.id === 'brain-typing' ? (
              <p className="mt-2 text-meta text-text-muted">
                Pass {DIFFICULTY_LABELS[level]}: {TYPING_TARGETS[level].wpm} WPM at{' '}
                {TYPING_TARGETS[level].accuracy}% accuracy.
                {level === 'impossible' ? ' No backspace; 5 mistakes end the test.' : ''}
              </p>
            ) : level === 'impossible' ? (
              <p className="mt-2 text-meta font-semibold text-danger">
                Impossible is sudden death: one wrong answer or timeout ends the round.
              </p>
            ) : null}
          </section>

          {packs ? (
            <section className="rounded-2xl border border-border bg-surface p-4">
              <h2 className="mb-2 text-label font-bold">Pack</h2>
              <div className="flex flex-wrap gap-2">
                {packs.map((p) => (
                  <Chip
                    key={p.id}
                    on={variant === p.variant}
                    onClick={() => setVariant(p.variant)}
                    testId={`brain-pack-${p.id}`}
                  >
                    {p.title} · {p.items} {p.kind === 'quiz' ? 'questions' : 'passages'}
                  </Chip>
                ))}
              </div>
              <p className="mt-2 text-meta text-text-muted">
                {packs.find((p) => p.variant === variant)?.description ||
                  'Written by your workspace owner.'}
              </p>
            </section>
          ) : (
            <VariantPicker game={g} variant={variant} onChange={setVariant} />
          )}

          {blocked || packs ? null : (
            <WaysToPlay
              game={anyGameById(g.id)!}
              difficulty={level}
              onFriends={() => setChallenge(true)}
              onComputer={() => onComputer(level, variant)}
              onRoom={onRoom}
            />
          )}

          <PlayViewChoice className="max-sm:self-center" />
          <div className="flex flex-wrap gap-2">
            <Button
              size="lg"
              onClick={() => onPlay(level, variant)}
              disabled={blocked}
              data-testid="brain-play"
            >
              <Play /> {blocked ? 'Switched off by your workspace owner' : 'Play'}
            </Button>
            {g.id === 'brain-typing' ? (
              <Button size="lg" variant="secondary" onClick={() => onPractice(level)}>
                <PenLine /> Practise your own text
              </Button>
            ) : null}
            <Button
              size="lg"
              variant="secondary"
              onClick={() => setChallenge(true)}
              disabled={blocked}
              data-testid="brain-challenge-open"
            >
              <Swords /> Challenge people
            </Button>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="mb-2 text-label font-bold">How to play</h2>
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-meta text-text-muted">
              {g.howTo.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ol>
            <div className="mt-3">
              <GuideButton id={g.id} />
            </div>
          </section>

          <History game={g.id} variant={g.variantPattern || g.variants ? variant : null} />
        </div>

        <aside className="flex flex-col gap-4">
          <section className="rounded-2xl border border-border bg-surface p-4">
            <h2 className="mb-1 flex items-center gap-2 text-label font-bold">
              <Medal className="size-4 text-amber-500" /> Personal best
            </h2>
            {best ? (
              <p className="text-h3 font-bold">{best.summary}</p>
            ) : stats ? (
              <p className="text-meta text-text-muted">
                Best overall: {stats.bestSummary}. Not played this way yet.
              </p>
            ) : (
              <p className="text-meta text-text-muted">Play a round to set your first record.</p>
            )}
          </section>
          <Leaderboard game={g.id} variant={g.variantPattern ? variant : null} />
        </aside>
      </div>
      {challenge ? (
        <ChallengeDialog
          game={g}
          difficulty={level}
          variant={variant}
          data={data}
          onClose={() => setChallenge(false)}
          onRoom={onRoom}
        />
      ) : null}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-black/20 px-3 py-2">
      <div className="text-h3 font-black tabular-nums">{value}</div>
      <div className="text-meta opacity-85">{label}</div>
    </div>
  );
}

function Chip({
  on,
  onClick,
  children,
  testId,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      data-testid={testId}
      className={cn(
        'rounded-full border px-3 py-1.5 text-meta font-semibold transition',
        on
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-border bg-surface-raised hover:border-border-strong',
      )}
    >
      {children}
    </button>
  );
}

function VariantPicker({
  game: g,
  variant,
  onChange,
}: {
  game: BrainGame;
  variant: string | null;
  onChange: (v: string) => void;
}) {
  if (g.id === 'brain-typing') {
    const v = parseTypingVariant(variant);
    const set = (p: Partial<typeof v>) => onChange(typingVariantId({ ...v, ...p }));
    const custom = !(TYPING_DURATIONS as readonly number[]).includes(v.secs);
    return (
      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
        <div>
          <h2 className="mb-2 text-label font-bold">Language</h2>
          <div className="flex flex-wrap gap-2">
            {TYPING_LANGUAGES.map((l) => (
              <Chip
                key={l.id}
                on={v.lang === l.id}
                onClick={() => set({ lang: l.id })}
                testId={`typing-lang-${l.id}`}
              >
                {l.flag} {l.title}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-label font-bold">Text</h2>
          <div className="flex flex-wrap gap-2">
            {TYPING_MODES.map((m) => (
              <Chip
                key={m.id}
                on={v.mode === m.id}
                onClick={() => set({ mode: m.id })}
                testId={`typing-mode-${m.id}`}
              >
                {m.emoji} {m.title}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-label font-bold">Length</h2>
          <div className="flex flex-wrap items-center gap-2">
            {TYPING_DURATIONS.map((s) => (
              <Chip
                key={s}
                on={v.secs === s}
                onClick={() => set({ secs: s })}
                testId={`typing-secs-${s}`}
              >
                {fmtSecs(s)}
              </Chip>
            ))}
            <label
              className={cn(
                'flex items-center gap-2 rounded-full border px-3 py-1 text-meta',
                custom ? 'border-accent' : 'border-border',
              )}
            >
              Custom
              <input
                type="number"
                min={TYPING_MIN_SECS}
                max={TYPING_MAX_SECS}
                value={v.secs}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value));
                  if (Number.isFinite(n))
                    set({ secs: Math.max(TYPING_MIN_SECS, Math.min(TYPING_MAX_SECS, n)) });
                }}
                className="w-16 rounded bg-transparent text-right font-semibold outline-none"
                aria-label="Custom length in seconds"
              />
              s
            </label>
          </div>
        </div>
      </section>
    );
  }
  if (g.id === 'brain-tables') {
    const opts = ['mix', ...Array.from({ length: 24 }, (_, i) => `t${i + 2}`)];
    return (
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="mb-2 text-label font-bold">Times table</h2>
        <div className="flex flex-wrap gap-2">
          {opts.map((o) => (
            <Chip key={o} on={variant === o} onClick={() => onChange(o)}>
              {o === 'mix' ? '🔀 All mixed' : `× ${o.slice(1)}`}
            </Chip>
          ))}
        </div>
      </section>
    );
  }
  if (g.variants?.length)
    return (
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="mb-2 text-label font-bold">
          {g.id === 'brain-quickcalc' ? 'Operation' : 'Way to play'}
        </h2>
        <div className="flex flex-wrap gap-2">
          {(g.id === 'brain-quickcalc' ? QUICK_VARIANTS : g.variants).map((x) => (
            <Chip
              key={x.id}
              on={variant === x.id}
              onClick={() => onChange(x.id)}
              testId={`brain-variant-${x.id}`}
            >
              {x.emoji} {x.title}
            </Chip>
          ))}
        </div>
      </section>
    );
  return null;
}

function History({ game, variant }: { game: string; variant: string | null }) {
  const api = useBrainApi();
  const [rows, setRows] = React.useState<BrainHistoryPoint[] | null>(null);
  React.useEffect(() => {
    let live = true;
    api
      .history(game, variant)
      .then((r) => live && setRows(r))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [api, game, variant]);
  if (!rows || rows.length < 2) return null;
  const typing = game === 'brain-typing';
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h2 className="mb-2 flex items-center gap-2 text-label font-bold">
        <Target className="size-4 text-accent" /> Your improvement
      </h2>
      <LineChart
        points={rows.map((r) =>
          typing ? (r.stats.wpm ?? r.score / 10) : (r.stats.accuracy ?? r.score),
        )}
        label={typing ? 'Words per minute, test by test' : 'Accuracy %, round by round'}
        unit={typing ? ' WPM' : '%'}
        color={typing ? '#14b8a6' : '#f59e0b'}
      />
    </section>
  );
}

function Leaderboard({ game, variant }: { game: string; variant: string | null }) {
  const api = useBrainApi();
  const [period, setPeriod] = React.useState<'week' | 'month' | 'all'>('week');
  const [board, setBoard] = React.useState<BrainBoard | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    setFailed(false);
    api
      .board(game, period, variant)
      .then((b) => live && setBoard(b))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api, game, period, variant]);
  return (
    <section className="rounded-2xl border border-border bg-surface p-4" data-testid="brain-board">
      <h2 className="mb-2 flex items-center gap-2 text-label font-bold">
        <Trophy className="size-4 text-amber-500" /> Leaderboard
      </h2>
      <div className="mb-3 flex gap-1">
        {(['week', 'month', 'all'] as const).map((p) => (
          <Chip key={p} on={period === p} onClick={() => setPeriod(p)}>
            {p === 'week' ? 'This week' : p === 'month' ? '30 days' : 'All time'}
          </Chip>
        ))}
      </div>
      {failed ? (
        <p className="text-meta text-danger">Couldn’t load the leaderboard.</p>
      ) : !board ? (
        <LogoLoader label="Loading…" size="sm" row />
      ) : !board.rows.length ? (
        <p className="text-meta text-text-muted">Nobody has played this way yet. Be the first!</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {[...board.rows, ...(board.mine ? [board.mine] : [])].map((r) => (
            <li
              key={`${r.userId}-${r.rank}`}
              className={cn(
                'flex items-center gap-2 rounded-lg px-2 py-1.5 text-meta',
                r.me && 'bg-accent/10 font-semibold',
              )}
            >
              <span className={cn('w-6 text-center font-bold', r.rank <= 3 && 'text-amber-500')}>
                {r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}
              </span>
              <Avatar size="xs" name={r.name} src={avatarUrl(r.avatarUrl)} userId={r.userId} />
              <span className="min-w-0 flex-1 truncate">
                {r.me ? `${r.name} (you)` : <PersonLink userId={r.userId} name={r.name} />}
              </span>
              <span className="text-text-muted">{r.summary.split(' · ')[0]}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
