'use client';
/** My Gaming Profile (docs/gaming-profile.md): everything about you as a player, in nine tabs. */
import * as React from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Brain,
  Flame,
  Gamepad2,
  History,
  LayoutDashboard,
  Palette,
  Pencil,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  CARD_LOOKS,
  DIFFICULTY_LABELS,
  HUB_MODE_LABELS,
  PLAYER_BOARDS,
  achievementsIn,
  type BoardScope,
  anyGameById,
  hubGameTitle,
  sectionOfGame,
  type GamePrefs,
  type MatchLogRow,
  type MyGames,
  type MyGamingProfile,
  type PlayerBoard,
  type PlayerBoardId,
  type PlayerBoardRow,
  type PlayerCardPrefs,
  type ProfileSection,
  type SectionStats,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, cn, useToast } from '@sampledge/ui';
import { embedded } from '@/lib/embed';
import { useEngineChange } from '@/lib/engine';
import { lastPlayed, useGamesApi } from '@/lib/games-hub';
import { rankStep } from '@/lib/player-ranks';
import { useRewards, useStreakDetails, useStreaks } from '@/lib/streaks';
import { MyWallet } from '../coin/wallet';
import { ContinuePlaying } from '../games/continue-playing';
import { useFinder } from '../games/match/finder-context';
import { PLAYER_LOOK } from '../games/match/online';
import { PlayerFace } from '../games/match/player-face';
import { GamingDashboardPanel } from '../games/missions';
import { OutcomePill, PerGameRecords, RecordCard } from '../games/my-record';
import { PlayerNameForm } from '../games/player-name';
import { ShareButton, SharedLinks } from '../games/share-dialog';
import { Achievements } from '../ranks/achievements';
import { Emblem } from '../ranks/emblem';
import { PlayerRankCard } from '../ranks/rank-card';
import { DetailProvider } from '../streaks/details';
import { OverallCard, RankLadder } from '../streaks/journey';
import { PlayerCard, SavePicture } from './card';

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'brain', label: 'Brain Arena', icon: Brain },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'wallet', label: 'SampCoin Wallet', icon: Wallet },
  { id: 'achievements', label: 'Achievements', icon: Award },
  { id: 'streaks', label: 'Streaks', icon: Flame },
  { id: 'boards', label: 'Leaderboards', icon: Trophy },
  { id: 'history', label: 'Match History', icon: History },
  { id: 'stats', label: 'Statistics', icon: BarChart3 },
] as const;
type TabId = (typeof TABS)[number]['id'];
const n = (v: number) => v.toLocaleString('en');
const place = (v: number | null) => (v ? `#${n(v)}` : '–');
const pct = (v: number | null) => (v === null ? '–' : `${v}%`);

export function GamingProfileScreen({
  back,
  onBack,
  onResume,
  onMissions,
}: {
  /** Where "back" goes, in words. */
  back: string;
  onBack: () => void;
  onResume?: React.ComponentProps<typeof ContinuePlaying>['onResume'];
  onMissions?: () => void;
}) {
  const api = useGamesApi();
  const [p, setP] = React.useState<MyGamingProfile | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<TabId>('overview');
  const [open, setOpen] = React.useState<'name' | 'look' | null>(null);
  const load = React.useCallback(
    () =>
      void api.match.me().then(
        (x) => {
          setP(x);
          setError(null);
        },
        (e) => setError((e as Error).message),
      ),
    [api],
  );
  React.useEffect(load, [load]);
  useEngineChange(['games'], load);
  const tabs = TABS.filter(
    (t) => !p || (t.id !== 'brain' && t.id !== 'games') || p.sections.includes(t.id),
  );
  const move = (e: React.KeyboardEvent, i: number) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length]!;
    setTab(next.id);
    document.getElementById(`gp-tab-${next.id}`)?.focus();
  };
  return (
    <div className="flex flex-col gap-5" data-testid="my-gaming-profile">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft /> {back}
        </Button>
        <h1 className="text-heading font-black">My Gaming Profile</h1>
      </div>
      {!p ? (
        error ? (
          <StateView
            state="error"
            title="Your profile didn’t open"
            description={error}
            action={<Button onClick={load}>Try again</Button>}
          />
        ) : (
          <StateView state="loading" title="Opening your profile…" />
        )
      ) : (
        <>
          <PlayerCard
            card={p.card}
            status={
              <>
                {p.state ? (
                  <span className="flex min-h-8 items-center gap-1.5 rounded-full bg-black/25 px-3">
                    <span
                      className={cn('size-2 rounded-full', PLAYER_LOOK[p.state].dot)}
                      aria-hidden
                    />
                    {PLAYER_LOOK[p.state].label}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => setOpen('name')}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-white px-3 text-slate-900 hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  data-testid="change-name"
                >
                  <Pencil className="size-3.5" aria-hidden />
                  {p.name.own ? 'Change name' : 'Pick your name'}
                </button>
              </>
            }
            actions={
              <>
                <Button size="sm" variant="secondary" onClick={() => setOpen('look')}>
                  <Palette /> Customise
                </Button>
                <SavePicture card={forOthers(p)} />
                {embedded() ? null : <ShareButton kind="player" label="Share card" />}
              </>
            }
          />
          {p.name.shared ? (
            <p className="rounded-2xl bg-warning/15 px-4 py-3 text-body">
              Somebody else in SampConnect had the name “{p.name.own}” first.{' '}
              <button type="button" className="font-bold underline" onClick={() => setOpen('name')}>
                Pick a name that is only yours
              </button>
            </p>
          ) : null}
          <div
            role="tablist"
            aria-label="My Gaming Profile"
            className="flex gap-1 overflow-x-auto rounded-2xl border border-border bg-surface p-1"
          >
            {tabs.map((t, i) => (
              <button
                key={t.id}
                id={`gp-tab-${t.id}`}
                role="tab"
                type="button"
                aria-selected={tab === t.id}
                aria-controls="gp-panel"
                tabIndex={tab === t.id ? 0 : -1}
                onKeyDown={(e) => move(e, i)}
                onClick={() => setTab(t.id)}
                className={cn(
                  'flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-label font-semibold transition-colors',
                  tab === t.id ? 'bg-accent text-accent-fg' : 'text-text hover:bg-surface-raised',
                )}
              >
                <t.icon className="size-4" aria-hidden /> {t.label}
              </button>
            ))}
          </div>
          <div
            key={tab}
            id="gp-panel"
            role="tabpanel"
            aria-labelledby={`gp-tab-${tab}`}
            className="sc-tab-in flex flex-col gap-5"
          >
            {tab === 'overview' ? (
              <Overview p={p} go={setTab} onResume={onResume} onChanged={load} />
            ) : null}
            {tab === 'brain' ? <SectionTab p={p} system="brain" go={setTab} /> : null}
            {tab === 'games' ? <SectionTab p={p} system="games" go={setTab} /> : null}
            {tab === 'wallet' ? <MyWallet /> : null}
            {tab === 'achievements' ? <Badges p={p} /> : null}
            {tab === 'streaks' ? <Streaks /> : null}
            {tab === 'boards' ? <Boards p={p} /> : null}
            {tab === 'history' ? <Matches sections={p.sections} /> : null}
            {tab === 'stats' ? <Statistics p={p} onMissions={onMissions} /> : null}
          </div>
          {open === 'name' ? (
            <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
              <DialogContent title="Your player name" className="w-[min(520px,calc(100vw-2rem))]">
                <PlayerNameForm
                  state={p.name}
                  onSaved={() => {
                    setOpen(null);
                    load();
                  }}
                />
              </DialogContent>
            </Dialog>
          ) : null}
          {open === 'look' ? (
            <LookDialog
              p={p}
              onClose={() => setOpen(null)}
              onSaved={() => {
                setOpen(null);
                load();
              }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

/** The card with only what its owner shows. */
const forOthers = (p: MyGamingProfile) => ({
  ...p.card,
  coins: p.prefs.coins ? p.card.coins : null,
  achievements: p.prefs.achievements ? p.card.achievements : null,
});

function LookDialog({
  p,
  onClose,
  onSaved,
}: {
  p: MyGamingProfile;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [prefs, setPrefs] = React.useState<PlayerCardPrefs>(p.prefs);
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api.match.saveCard(prefs);
      onSaved();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
      setBusy(false);
    }
  };
  const flag = (key: 'coins' | 'achievements', title: string) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body">
      <input
        type="checkbox"
        role="switch"
        className="size-4"
        checked={prefs[key]}
        onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })}
        data-testid={`card-${key}`}
      />
      {title}
    </label>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Customise your card" className="w-[min(680px,calc(100vw-2rem))]">
        <div className="flex flex-col gap-4">
          <PlayerCard card={forOthers({ ...p, prefs, card: { ...p.card, look: prefs.look } })} />
          <div role="radiogroup" aria-label="Background" className="grid grid-cols-3 gap-2">
            {CARD_LOOKS.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={prefs.look === l.id}
                onClick={() => setPrefs({ ...prefs, look: l.id })}
                className={cn(
                  'min-h-12 rounded-xl text-label font-bold text-white ring-offset-2',
                  prefs.look === l.id && 'ring-2 ring-accent',
                )}
                style={{ background: `linear-gradient(120deg, ${l.colors[0]}, ${l.colors[1]})` }}
              >
                {l.title}
              </button>
            ))}
          </div>
          <div>
            {flag('coins', 'Others see my SampCoins')}
            {flag('achievements', 'Others see my achievements')}
          </div>
          <p className="text-meta text-text-muted">
            This is how others see your card, here and when you share it. The avatar is the one you
            made in Avatar Studio.
          </p>
          <Button loading={busy} onClick={() => void save()} data-testid="card-save">
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── small pieces ────────────────────────────────────────────────────────────

const Box = ({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-title font-bold">{title}</h2>
      {aside}
    </div>
    {children}
  </section>
);
const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl bg-bg px-3 py-4 text-body text-text-muted">{children}</p>
);
export function Tiles({ of }: { of: [label: string, value: React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {of.map(([label, value]) => (
        <div key={label} className="flex flex-col-reverse rounded-2xl bg-surface-raised px-3 py-3">
          <dt className="text-meta text-text-muted">{label}</dt>
          <dd className="break-words text-heading font-black tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
const More = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
  <Button size="sm" variant="ghost" onClick={onClick}>
    {children}
  </Button>
);

// ─── Overview ────────────────────────────────────────────────────────────────

function Overview({
  p,
  go,
  onResume,
  onChanged,
}: {
  p: MyGamingProfile;
  go: (t: TabId) => void;
  onResume?: React.ComponentProps<typeof ContinuePlaying>['onResume'];
  onChanged: () => void;
}) {
  const played = p.games.played + p.brain.played;
  const wins = p.games.wins + p.brain.wins;
  const losses = p.games.losses + p.brain.losses;
  const rate = wins + losses ? Math.round((wins / (wins + losses)) * 100) : null;
  return (
    <>
      <Tiles
        of={[
          ['Finished games', n(played)],
          ['Won', n(wins)],
          ['Win rate', pct(rate)],
          ['Matches against people', n(p.people.played)],
        ]}
      />
      {onResume ? <ContinuePlaying onResume={onResume} onStarted={onResume} /> : null}
      <Matches sections={p.sections} few onAll={() => go('history')} />
      {p.cups.gold + p.cups.silver + p.cups.bronze ? (
        <Box title="Tournaments" aside={<More onClick={() => go('boards')}>Leaderboards</More>}>
          <Cups cups={p.cups} />
        </Box>
      ) : null}
      {p.sections.includes('games') ? <GamePrivacy onChanged={onChanged} /> : null}
    </>
  );
}
const Cups = ({ cups }: { cups: MyGamingProfile['cups'] }) => (
  <ul className="flex flex-wrap gap-2 text-title font-bold">
    {(
      [
        ['🥇', cups.gold, 'first places'],
        ['🥈', cups.silver, 'second places'],
        ['🥉', cups.bronze, 'third places'],
      ] as const
    ).map(([e, v, t]) => (
      <li key={t} className="rounded-full bg-surface-raised px-4 py-1.5 tabular-nums">
        <span aria-hidden>{e}</span> {v} <span className="text-meta font-normal">{t}</span>
      </li>
    ))}
  </ul>
);

const PRIVACY: [keyof GamePrefs, string][] = [
  ['leaderboards', 'Show me on leaderboards'],
  ['pointAlerts', 'Tell me what each game earned (quietly, in Notifications)'],
  ['rankAlerts', 'Tell me when I enter the top 10, reach #1 or someone overtakes me'],
  ['competitionAlerts', 'Tell me about tournaments, team invites and team battles'],
  ['cheerAlerts', 'Tell me when someone cheers for me'],
];
function GamePrivacy({ onChanged }: { onChanged: () => void }) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [prefs, setPrefs] = React.useState<GamePrefs | null>(null);
  React.useEffect(() => {
    let live = true;
    void api
      .me()
      .then((m) => live && setPrefs(m.prefs))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api]);
  if (!prefs) return null;
  const save = async (x: Partial<GamePrefs>) => {
    const before = prefs;
    setPrefs({ ...prefs, ...x });
    try {
      setPrefs(await api.setPrefs({ ...prefs, ...x }));
      onChanged();
    } catch (e) {
      setPrefs(before);
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  return (
    <Box title="Game privacy">
      <div>
        {PRIVACY.map(([key, title]) => (
          <label key={key} className="flex min-h-9 items-center gap-2 text-body">
            <input
              type="checkbox"
              checked={!!prefs[key]}
              onChange={(e) => void save({ [key]: e.target.checked })}
            />
            {title}
          </label>
        ))}
        <label className="flex min-h-9 items-center gap-2 text-body">
          <input
            type="checkbox"
            checked={prefs.invites === 'everyone'}
            onChange={(e) => void save({ invites: e.target.checked ? 'everyone' : 'nobody' })}
          />
          Let people invite me to games
        </label>
      </div>
      <p className="text-meta text-text-muted">
        Off the leaderboards, others see only your name and avatar. Game notifications and their
        sound are in Settings → Notifications → Games.
      </p>
    </Box>
  );
}

// ─── Brain Arena and Games ───────────────────────────────────────────────────

function SectionTab({
  p,
  system,
  go,
}: {
  p: MyGamingProfile;
  system: 'games' | 'brain';
  go: (t: TabId) => void;
}) {
  const s = p[system];
  return (
    <>
      <PlayerRankCard system={system} data={p.ranks} />
      <Tiles
        of={[
          [system === 'games' ? 'Games played' : 'Rounds played', n(s.played)],
          ['Won', n(s.wins)],
          ...(system === 'games' ? ([['Lost', n(s.losses)]] as [string, string][]) : []),
          ['Win rate', pct(s.winRate)],
          ['Wins in a row now', n(s.run)],
          ['Longest win run', n(s.bestRun)],
          ['Leaderboard place', place(s.place)],
          ...(system === 'games'
            ? ([['Won against people', `${n(p.people.wins)} of ${n(p.people.played)}`]] as [
                string,
                string,
              ][])
            : []),
        ]}
      />
      {s.best ? (
        <Box title="Best performance">
          <div className="flex items-center gap-3">
            <span className="text-3xl" aria-hidden>
              {anyGameById(s.best.game)?.emoji}
            </span>
            <div className="min-w-0">
              <div className="text-body font-bold">{hubGameTitle(s.best.game)}</div>
              <div className="text-meta text-text-muted">
                Score {n(s.best.score)}
                {s.best.difficulty ? `, ${DIFFICULTY_LABELS[s.best.difficulty]}` : ''} ·{' '}
                {lastPlayed(s.best.at)}
              </div>
            </div>
          </div>
        </Box>
      ) : null}
      <Box
        title={system === 'games' ? 'My games' : 'My Brain Arena games'}
        aside={<More onClick={() => go('boards')}>Leaderboards</More>}
      >
        <GameTable s={s} />
      </Box>
      <Matches sections={[system]} only={system} few onAll={() => go('history')} />
    </>
  );
}
export function GameTable({ s }: { s: SectionStats }) {
  const [all, setAll] = React.useState(false);
  if (!s.games.length) return <Empty>Finish a game and it shows here.</Empty>;
  const list = all ? s.games : s.games.slice(0, 8);
  return (
    <>
      <ul className="flex flex-col gap-2">
        {list.map((g) => (
          <li
            key={g.game}
            className="flex items-center gap-3 rounded-xl border border-border px-3 py-2"
          >
            <span className="text-2xl" aria-hidden>
              {anyGameById(g.game)?.emoji}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-label font-semibold">{hubGameTitle(g.game)}</span>
              <span className="block text-meta text-text-muted">
                {n(g.played)} played · {n(g.wins)} won
                {g.best > 1 ? ` · best ${n(g.best)}` : ''}
              </span>
            </span>
            {g.rating !== null ? (
              <span className="text-right">
                <span className="block text-label font-bold tabular-nums">
                  Rating {n(g.rating)}
                </span>
                <span className="block text-meta text-text-muted">Place {place(g.place)}</span>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {s.games.length > list.length ? (
        <Button size="sm" variant="ghost" className="self-start" onClick={() => setAll(true)}>
          Show all {s.games.length} games
        </Button>
      ) : null}
    </>
  );
}

// ─── Achievements, Streaks ───────────────────────────────────────────────────

/** Achievements; `division`: those that count in one half of the Gaming Center. */
export function Badges({ p, division }: { p: MyGamingProfile; division?: 'games' | 'brain' }) {
  const items = division ? achievementsIn(division, p.achievements) : p.achievements;
  const earned = items.filter((a) => a.earnedAt).length;
  return (
    <>
      <p className="text-body text-text-muted">
        {earned} of {items.length} earned. The ones with SampCoins pay them once.
      </p>
      <Achievements
        items={items}
        share={
          embedded()
            ? undefined
            : (a) => <ShareButton kind="achievement" refId={a.id} what={a.title} />
        }
      />
    </>
  );
}

function Streaks() {
  const { data, error, reload } = useStreaks();
  const rewards = useRewards();
  const details = useStreakDetails();
  const reloadAll = React.useCallback(async () => {
    await Promise.all([reload(), rewards.reload(), details.reload()]);
  }, [reload, rewards, details]);
  if (!data)
    return error ? (
      <StateView
        state="error"
        title="Your streak didn’t load"
        description={error}
        action={<Button onClick={() => void reload()}>Try again</Button>}
      />
    ) : (
      <StateView state="loading" title="Loading your streak…" />
    );
  return (
    <DetailProvider
      overview={data}
      rewards={rewards.data}
      rewardsError={rewards.error}
      details={details.data}
      reload={reloadAll}
    >
      <OverallCard data={data} reload={reload} />
      <RankLadder data={data} />
    </DetailProvider>
  );
}

// ─── Leaderboards ────────────────────────────────────────────────────────────

/** What a board counts, and over which time. */
type BoardWhat = 'overall' | 'games' | 'brain' | 'math' | 'iq' | 'game' | 'cups';
type BoardWhen = 'rank' | 'week' | 'month' | 'ever';
const WHENS: { id: BoardWhen; title: string }[] = [
  { id: 'rank', title: 'By rank' },
  { id: 'week', title: 'This week' },
  { id: 'month', title: 'This month' },
  { id: 'ever', title: 'All time' },
];
/** Leaderboards. `division`: those of one half of the Gaming Center; without it, all of them. */
export function Boards({ p, division }: { p: MyGamingProfile; division?: 'games' | 'brain' }) {
  const api = useGamesApi();
  const finder = useFinder();
  const halves = division ? [division] : p.sections;
  const rated = halves.flatMap((h) => p[h].games).filter((g) => g.rating !== null);
  const whats: { id: BoardWhat; title: string }[] = [
    ...(division ? [] : [{ id: 'overall' as const, title: 'Overall' }]),
    ...(halves.includes('games') ? [{ id: 'games' as const, title: 'Your Games' }] : []),
    ...(halves.includes('brain')
      ? [
          { id: 'brain' as const, title: 'Brain Arena' },
          { id: 'math' as const, title: 'Maths' },
          { id: 'iq' as const, title: 'IQ' },
        ]
      : []),
    ...(rated.length ? [{ id: 'game' as const, title: 'One game' }] : []),
    { id: 'cups', title: 'Tournaments' },
    ...(division ? [{ id: 'overall' as const, title: 'Overall' }] : []),
  ];
  const [what, setWhat] = React.useState<BoardWhat>(division ?? 'overall');
  const [when, setWhen] = React.useState<BoardWhen>('rank');
  const [game, setGame] = React.useState(rated[0]?.game ?? '');
  const [data, setData] = React.useState<PlayerBoard | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  // Maths and IQ have no rank of their own.
  const whens = WHENS.filter((w) => w.id !== 'rank' || (what !== 'math' && what !== 'iq'));
  const over = whens.some((w) => w.id === when) ? when : 'ever';
  const byRank = what !== 'cups' && what !== 'math' && what !== 'iq' && over === 'rank';
  const board: PlayerBoardId =
    what === 'cups' ? 'cups' : byRank ? what : over === 'rank' ? 'ever' : over;
  const scope: BoardScope =
    what === 'cups' ? (division ?? 'all') : what === 'overall' ? 'all' : what;
  const load = React.useCallback(() => {
    let live = true;
    setData(null);
    setError(null);
    api.match.board(board, scope === 'game' ? game : undefined, scope).then(
      (x) => live && setData(x),
      (e) => live && setError((e as Error).message),
    );
    return () => {
      live = false;
    };
  }, [api, board, scope, game]);
  React.useEffect(load, [load]);
  const how =
    board === 'week' || board === 'month' || board === 'ever'
      ? 'What checked games were worth: harder and better play counts more.'
      : PLAYER_BOARDS.find((b) => b.id === board)!.how;
  return (
    <Box title="Leaderboards">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Leaderboard">
        {whats.map((b) => (
          <button
            key={b.id}
            type="button"
            aria-pressed={what === b.id}
            onClick={() => setWhat(b.id)}
            data-testid={`board-of-${b.id}`}
            className={cn(
              'min-h-9 rounded-full px-3 text-label font-medium',
              what === b.id ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text',
            )}
          >
            {b.title}
          </button>
        ))}
      </div>
      {what === 'game' ? (
        <label className="flex flex-wrap items-center gap-2 text-label">
          Game
          <select
            value={game}
            onChange={(e) => setGame(e.target.value)}
            className="h-10 max-w-full rounded-lg border border-border bg-surface px-2"
          >
            {rated.map((g) => (
              <option key={g.game} value={g.game}>
                {hubGameTitle(g.game)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {what === 'cups' ? null : (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Time">
          {whens.map((w) => (
            <button
              key={w.id}
              type="button"
              aria-pressed={over === w.id}
              onClick={() => setWhen(w.id)}
              data-testid={`board-when-${w.id}`}
              className={cn(
                'min-h-8 rounded-full border px-3 text-meta',
                over === w.id
                  ? 'border-accent bg-accent-soft'
                  : 'border-border text-text-muted hover:border-accent',
              )}
            >
              {w.title}
            </button>
          ))}
        </div>
      )}
      <p className="text-meta text-text-muted">{how} SampCoins you hold never count.</p>
      {data?.hidden ? (
        <p className="rounded-xl bg-warning/15 px-3 py-2 text-body">
          You are not on the leaderboards. Switch “Show me on leaderboards” on in Overview to join.
        </p>
      ) : null}
      {error ? (
        <StateView
          state="error"
          title="This board didn’t load"
          description={error}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      ) : !data ? (
        <StateView state="loading" title="Loading the board…" />
      ) : data.rows.length ? (
        <ol className="flex flex-col gap-1.5" data-testid="player-board">
          {data.rows.map((r, i) => (
            <BoardRow key={r.key ?? `me${i}`} r={r} onOpen={finder?.openProfile} />
          ))}
          {data.me ? (
            <>
              <li aria-hidden className="text-center text-text-muted">
                ⋯
              </li>
              <BoardRow r={data.me} />
            </>
          ) : null}
        </ol>
      ) : (
        <Empty>Nobody is on this board yet. Play and be the first.</Empty>
      )}
    </Box>
  );
}
function BoardRow({ r, onOpen }: { r: PlayerBoardRow; onOpen?: (key: string | null) => void }) {
  const step = r.badge ? rankStep(r.badge.system, r.badge.rank) : null;
  const inside = (
    <>
      <span
        className={cn(
          'w-10 shrink-0 text-center text-title font-black tabular-nums',
          r.place > 3 && 'text-label text-text-muted',
        )}
      >
        {['🥇', '🥈', '🥉'][r.place - 1] ?? r.place}
        {r.place <= 3 ? <span className="sr-only">Place {r.place}</span> : null}
      </span>
      <PlayerFace avatar={r.avatar} name={r.name} size={40} />
      <span className="min-w-0 flex-1 text-start">
        <span className="block truncate text-label font-bold">
          {r.name}
          {r.me ? ' (you)' : ''}
        </span>
        {step ? (
          <span className="block truncate text-meta text-text-muted">{step.title}</span>
        ) : null}
      </span>
      {step && r.badge ? <Emblem system={r.badge.system} art={step.art} size={34} /> : null}
      <span className="w-14 shrink-0 text-right text-label font-black tabular-nums">
        {n(r.value)}
      </span>
    </>
  );
  const look = cn(
    'flex w-full items-center gap-2 rounded-xl px-2 py-1.5 sm:gap-3',
    r.me ? 'bg-accent/10 ring-1 ring-accent' : 'bg-bg',
  );
  return (
    <li>
      {r.key && onOpen ? (
        <button
          type="button"
          className={cn(look, 'hover:bg-surface-raised')}
          onClick={() => onOpen(r.key)}
        >
          {inside}
        </button>
      ) : (
        <div className={look}>{inside}</div>
      )}
    </li>
  );
}

// ─── Match History ───────────────────────────────────────────────────────────

export function Matches({
  sections,
  only,
  few,
  onAll,
}: {
  sections: MyGamingProfile['sections'];
  only?: 'games' | 'brain';
  /** Only the last ones, with a way to all of them. */
  few?: boolean;
  onAll?: () => void;
}) {
  const api = useGamesApi();
  const [section, setSection] = React.useState<ProfileSection>(only ?? 'all');
  const [rows, setRows] = React.useState<MatchLogRow[] | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    setRows(null);
    setError(null);
    api.match.log(section).then(
      (x) => {
        if (!live) return;
        setRows(x.rows);
        setNext(x.next);
      },
      (e) => live && setError((e as Error).message),
    );
    return () => {
      live = false;
    };
  }, [api, section]);
  const more = async () => {
    setBusy(true);
    try {
      const x = await api.match.log(section, next);
      setRows((r) => [...(r ?? []), ...x.rows]);
      setNext(x.next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box
      title={few ? 'Last games' : 'Match History'}
      aside={few && onAll && rows?.length ? <More onClick={onAll}>All games</More> : null}
    >
      {!few && sections.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
          {(
            [
              ['all', 'Everything'],
              ['games', 'Games'],
              ['brain', 'Brain Arena'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={section === id}
              onClick={() => setSection(id)}
              className={cn(
                'min-h-9 rounded-full px-3 text-label font-semibold',
                section === id ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <StateView state="error" title="Your games didn’t load" description={error} />
      ) : null}
      {!rows && !error ? <StateView state="loading" title="Loading your games…" /> : null}
      {rows && !rows.length ? <Empty>No finished game yet.</Empty> : null}
      {rows?.length ? (
        <ul className="flex flex-col gap-1.5" data-testid="match-log">
          {(few ? rows.slice(0, 5) : rows).map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl bg-bg px-3 py-2">
              <span className="text-xl" aria-hidden>
                {anyGameById(r.game)?.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-label font-semibold">{hubGameTitle(r.game)}</span>
                <span className="block text-meta text-text-muted">
                  {[
                    r.mode === 'daily' ? 'Daily challenge' : HUB_MODE_LABELS[r.mode],
                    r.difficulty ? DIFFICULTY_LABELS[r.difficulty] : null,
                    r.players > 1 ? `${r.players} players` : null,
                    r.score > 1 ? `score ${n(r.score)}` : null,
                    lastPlayed(r.at),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                <OutcomePill outcome={r.outcome} />
                {r.coins ? (
                  <span className="text-meta font-bold tabular-nums">+{n(r.coins)} SC</span>
                ) : null}
              </span>
              {few ||
              embedded() ||
              r.outcome === 'left' ||
              sectionOfGame(r.game) === 'brain' ? null : (
                <ShareButton kind="result" refId={r.id} what={hubGameTitle(r.game)} />
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {!few && next ? (
        <Button variant="secondary" loading={busy} onClick={() => void more()}>
          Show older games
        </Button>
      ) : null}
    </Box>
  );
}

// ─── Statistics ──────────────────────────────────────────────────────────────

function Statistics({ p, onMissions }: { p: MyGamingProfile; onMissions?: () => void }) {
  const api = useGamesApi();
  const [me, setMe] = React.useState<MyGames | null>(null);
  const [off, setOff] = React.useState(false);
  const games = p.sections.includes('games');
  React.useEffect(() => {
    if (!games) return;
    let live = true;
    api.me().then(
      (x) => live && setMe(x),
      () => live && setOff(true),
    );
    return () => {
      live = false;
    };
  }, [api, games]);
  if (!games || off)
    return (
      <Box title="Brain Arena">
        <Tiles
          of={[
            ['Rounds played', n(p.brain.played)],
            ['Won', n(p.brain.wins)],
            ['Win rate', pct(p.brain.winRate)],
            ['Different games', n(p.brain.games.length)],
          ]}
        />
        <GameTable s={p.brain} />
      </Box>
    );
  if (!me) return <StateView state="loading" title="Loading your statistics…" />;
  const s = me.stats;
  return (
    <>
      <RecordCard stats={s} />
      {p.cups.gold + p.cups.silver + p.cups.bronze ? (
        <Box title="Tournaments">
          <Cups cups={p.cups} />
        </Box>
      ) : null}
      {embedded() ? null : (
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
      )}
      {s.perGame.length ? (
        <Box title="By game">
          <PerGameRecords stats={s} />
        </Box>
      ) : null}
      {onMissions ? <GamingDashboardPanel onMissions={onMissions} /> : null}
    </>
  );
}

/** Opens the profile from the header of Games and Brain Arena. */
export const ProfileButton = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    data-testid="open-gaming-profile"
    onClick={onClick}
    className="inline-flex min-h-9 items-center gap-2 rounded-full bg-white px-3.5 text-label font-bold text-slate-900 hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2"
  >
    <Gamepad2 className="size-4" aria-hidden /> My Gaming Profile
  </button>
);
