'use client';
/**
 * Brain Arena stages 2-4 on the web (docs/brain-arena.md): Daily Practice with rule-based levels,
 * brain battles (rooms where everyone plays the same round) and the owner's content packs.
 */
import * as React from 'react';
import {
  ArrowLeft,
  CalendarCheck,
  Check,
  Eye,
  EyeOff,
  Gift,
  Plus,
  Save,
  Swords,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  BRAIN_GAMES,
  BRAIN_GAME_BY_ID,
  DIFFICULTIES,
  PACK_GAME,
  PACK_MIN_ITEMS,
  SavePackRequestSchema,
  packVariant,
  tenantCan,
  type BrainGame,
  type BrainOverview,
  type DailyPractice,
  type Difficulty,
  type PackDetail,
  type PackKind,
  type PackSummary,
  type RoomView,
  type SavePackRequest,
  type TenantRole,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Input,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useBrainApi } from '@/lib/brain';
import { usePacksApi } from '@/lib/brain-packs';
import { useGamesApi } from '@/lib/games-hub';
import { InviteMore, PeoplePicker, RoomList } from '../games/games-hub-screen';
import { RoomScreen } from '../games/play';
import { LevelBadge } from './run-frame';

export const PACK_GAMES = new Set<string>(Object.values(PACK_GAME));

/** Games hidden for this person: switched off by the owner, or a pack game with no pack yet. */
export function hiddenGames(data: BrainOverview): Set<string> {
  const out = new Set(data.disabledGames);
  for (const [kind, id] of Object.entries(PACK_GAME))
    if (!data.packs.some((p) => p.kind === kind)) out.add(id);
  return out;
}

/** The published packs a pack game can play (newest first), as variants. */
export function packChoices(data: BrainOverview, gameId: string) {
  const kind = (Object.keys(PACK_GAME) as PackKind[]).find((k) => PACK_GAME[k] === gameId);
  if (!kind) return null;
  return data.packs
    .filter((p) => p.kind === kind)
    .map((p) => ({ ...p, variant: packVariant(p.id, p.version) }));
}

export function useIsArenaOwner() {
  const { session } = useAuth();
  const role = session?.user.role as TenantRole | undefined;
  return !!role && tenantCan(role, 'tenant.manage');
}

// ---------------------------------------------------------------- daily practice

export function DailyPanel({
  full,
  onPlay,
}: {
  full?: boolean;
  onPlay: (game: string, difficulty: Difficulty, variant: string | null) => void;
}) {
  const api = useBrainApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<DailyPractice | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    api
      .daily()
      .then((d) => live && setData(d))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [api]);
  const claim = async () => {
    setBusy(true);
    try {
      setData(await api.claimDaily());
      toast({ title: 'Daily bonus added to your points', tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  if (error && !data)
    return full ? (
      <StateView state="error" title="Daily practice didn’t load" description={error} />
    ) : null;
  if (!data)
    return (
      <div className="h-40 animate-pulse rounded-3xl bg-surface-raised" aria-label="Loading" />
    );
  const pct = Math.round((data.done / data.items.length) * 100);
  return (
    <section
      className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm"
      data-testid="brain-daily"
    >
      <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-emerald-600 to-teal-500 p-4 text-white">
        <CalendarCheck className="size-8" />
        <div className="min-w-0 flex-1">
          <h2 className="text-h3 font-bold">Today’s practice</h2>
          <p className="text-meta opacity-90">
            {data.done} of {data.items.length} done · {data.streak} day
            {data.streak === 1 ? '' : 's'} in a row with the full set
          </p>
        </div>
        <div className="h-2 w-40 overflow-hidden rounded-full bg-white/25" aria-hidden>
          <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
        </div>
        {data.bonus.claimed ? (
          <span className="flex items-center gap-1 rounded-full bg-black/20 px-3 py-1 text-meta font-semibold">
            <Check className="size-4" /> +{data.bonus.points} bonus claimed
          </span>
        ) : (
          <Button
            size="sm"
            className="bg-white text-emerald-700 hover:bg-white/90"
            disabled={!data.bonus.claimable || busy}
            onClick={() => void claim()}
            data-testid="brain-daily-claim"
          >
            <Gift />{' '}
            {data.bonus.claimable
              ? `Claim +${data.bonus.points}`
              : `+${data.bonus.points} when all done`}
          </Button>
        )}
      </div>
      <ul className="grid gap-2 p-3 sm:grid-cols-2">
        {data.items.map((it) => {
          const g = BRAIN_GAME_BY_ID[it.game];
          if (!g) return null;
          return (
            <li key={it.game}>
              <button
                type="button"
                onClick={() => onPlay(it.game, it.difficulty, it.variant)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition hover:-translate-y-px hover:shadow-md',
                  it.done ? 'border-success/40 bg-success/5' : 'border-border bg-surface-raised',
                )}
                data-testid={`brain-daily-${it.game}`}
              >
                <span
                  className="flex size-12 shrink-0 items-center justify-center rounded-xl text-2xl text-white"
                  style={{
                    backgroundImage: `linear-gradient(135deg, ${g.colors[0]}, ${g.colors[1]})`,
                  }}
                >
                  {it.done ? <Check className="size-6" /> : g.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-label font-bold">{g.title}</span>
                    <LevelBadge d={it.difficulty} />
                  </span>
                  <span className="block truncate text-meta text-text-muted">
                    {it.done && it.summary ? `Today: ${it.summary}` : it.reason}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="px-4 pb-3 text-meta text-text-subtle">
        Levels follow a simple rule: pass two rounds in a row at a level and the next one goes up;
        miss two in a row and it comes down. Not AI. The set changes every day at midnight in your
        time zone.
      </p>
      {full && Object.keys(data.levels).length ? (
        <div className="border-t border-border p-4">
          <h3 className="mb-2 text-label font-bold">Your next level in each game</h3>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {Object.entries(data.levels).map(([id, l]) => {
              const g = BRAIN_GAME_BY_ID[id];
              return g ? (
                <li key={id} className="flex items-center gap-2 text-meta">
                  <span aria-hidden>{g.emoji}</span>
                  <span className="flex-1 truncate">{g.title}</span>
                  <LevelBadge d={l.level} />
                </li>
              ) : null;
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------- battles

function defaultVariant(g: BrainGame, data: BrainOverview): string | null {
  const packs = packChoices(data, g.id);
  if (packs) return packs[0]?.variant ?? null;
  return g.defaultVariant ?? g.variants?.[0]?.id ?? null;
}

/** Start a brain battle: same game, level and round for everyone invited. */
export function ChallengeDialog({
  game,
  difficulty,
  variant,
  data,
  onClose,
  onRoom,
}: {
  game: BrainGame | null;
  difficulty: Difficulty;
  variant: string | null;
  data: BrainOverview;
  onClose: () => void;
  onRoom: (roomId: string) => void;
}) {
  const gamesApi = useGamesApi();
  const { toast } = useToast();
  const hidden = hiddenGames(data);
  const choices = BRAIN_GAMES.filter((g) => !hidden.has(g.id));
  const [gameId, setGameId] = React.useState(game?.id ?? choices[0]?.id ?? '');
  const g = BRAIN_GAME_BY_ID[gameId];
  const [level, setLevel] = React.useState<Difficulty>(difficulty);
  const [v, setV] = React.useState<string | null>(
    game && game.id === gameId ? variant : g ? defaultVariant(g, data) : null,
  );
  const [invite, setInvite] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const packs = g ? packChoices(data, g.id) : null;
  const pick = (id: string) => {
    setGameId(id);
    const ng = BRAIN_GAME_BY_ID[id];
    setV(ng ? defaultVariant(ng, data) : null);
  };
  const create = async () => {
    if (!g) return;
    setBusy(true);
    try {
      const r = await gamesApi.createRoom({
        game: g.id,
        mode: invite.length === 1 ? 'two' : 'group',
        visibility: 'private',
        invite,
        settings: { game: g.id, difficulty: level, ...(v ? { variant: v } : {}) },
      });
      onRoom(r.roomId);
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Start a brain battle" className="max-w-2xl">
        <div className="flex flex-col gap-4" data-testid="brain-challenge">
          {!game ? (
            <label className="flex flex-col gap-1.5 text-label">
              Game
              <select
                value={gameId}
                onChange={(e) => pick(e.target.value)}
                className="h-10 rounded-md border border-border bg-surface-sunken px-3 text-body"
                data-testid="brain-challenge-game"
              >
                {choices.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.emoji} {x.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="flex items-center gap-3">
              <span className="text-3xl" aria-hidden>
                {game.emoji}
              </span>
              <span className="text-h3 font-bold">{game.title}</span>
            </div>
          )}
          <div>
            <div className="mb-1.5 text-label">Level</div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Level">
              {DIFFICULTIES.map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={level === d}
                  onClick={() => setLevel(d)}
                  className={cn(
                    'rounded-xl border-2 p-1',
                    level === d ? 'border-accent' : 'border-transparent',
                  )}
                >
                  <LevelBadge d={d} />
                </button>
              ))}
            </div>
          </div>
          {packs ? (
            <label className="flex flex-col gap-1.5 text-label">
              Pack
              <select
                value={v ?? ''}
                onChange={(e) => setV(e.target.value)}
                className="h-10 rounded-md border border-border bg-surface-sunken px-3 text-body"
              >
                {packs.map((p) => (
                  <option key={p.id} value={p.variant}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
          ) : g?.variants?.length ? (
            <label className="flex flex-col gap-1.5 text-label">
              Way to play
              <select
                value={v ?? ''}
                onChange={(e) => setV(e.target.value)}
                className="h-10 rounded-md border border-border bg-surface-sunken px-3 text-body"
              >
                {g.variants.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.emoji} {x.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div>
            <div className="mb-1.5 text-label">Who plays (up to 7 people)</div>
            <PeoplePicker selected={invite} max={7} onChange={setInvite} />
          </div>
          <p className="text-meta text-text-muted">
            Everyone gets the same round. Each person plays once within 15 minutes, the server
            checks every run, and the best score wins.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={() => void create()}
              disabled={!g || !invite.length || busy}
              data-testid="brain-challenge-send"
            >
              <Swords /> Send the challenge
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The Battles arena: your brain battles, and a button to start one. */
export function BattlesPage({
  data,
  onBack,
  onRoom,
}: {
  data: BrainOverview;
  onBack: () => void;
  onRoom: (roomId: string) => void;
}) {
  const gamesApi = useGamesApi();
  const [rooms, setRooms] = React.useState<RoomView[] | null>(null);
  const [start, setStart] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    gamesApi
      .rooms()
      .then((r) => live && setRooms(r.rooms.filter((x) => x.kind === 'brainbattle')))
      .catch(() => live && setRooms([]));
    return () => {
      live = false;
    };
  }, [gamesApi]);
  const active = rooms?.filter((r) => r.status !== 'finished' && r.status !== 'cancelled') ?? [];
  const done = rooms?.filter((r) => r.status === 'finished') ?? [];
  return (
    <div className="flex flex-col pb-10" data-testid="brain-battles">
      <section className="bg-gradient-to-br from-rose-600 to-orange-500 px-5 pb-6 pt-3 text-white sm:px-8">
        <Button
          variant="ghost"
          size="sm"
          className="text-white hover:bg-white/15 hover:text-white"
          onClick={onBack}
        >
          <ArrowLeft /> All arenas
        </Button>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <Swords className="size-12" />
          <div className="min-w-0 flex-1">
            <h1 className="text-h1 font-black">Brain battles</h1>
            <p className="max-w-xl text-body opacity-90">
              Challenge one person or a group to any arena game. Same round for everyone, one go
              each, the best checked score wins.
            </p>
          </div>
          <Button
            size="lg"
            className="bg-white text-rose-700 hover:bg-white/90"
            onClick={() => setStart(true)}
            data-testid="brain-battle-new"
          >
            <Users /> Start a battle
          </Button>
        </div>
      </section>
      <div className="flex flex-col gap-5 px-5 pt-5 sm:px-8">
        {!rooms ? (
          <StateView state="loading" title="Loading your battles…" />
        ) : !rooms.length ? (
          <StateView
            state="empty"
            title="No battles yet"
            description="Start one, or open a game and choose Challenge people."
          />
        ) : (
          <>
            {active.length ? (
              <section>
                <h2 className="mb-2 text-label font-bold">Waiting and live</h2>
                <RoomList rooms={active} onRoom={onRoom} />
              </section>
            ) : null}
            {done.length ? (
              <section>
                <h2 className="mb-2 text-label font-bold">Finished</h2>
                <RoomList rooms={done.slice(0, 20)} onRoom={onRoom} />
              </section>
            ) : null}
          </>
        )}
      </div>
      {start ? (
        <ChallengeDialog
          game={null}
          difficulty="medium"
          variant={null}
          data={data}
          onClose={() => setStart(false)}
          onRoom={onRoom}
        />
      ) : null}
    </div>
  );
}

/** A brain battle room (the Games room screen, which shows the battle board and chat). */
export function BattleRoom({
  roomId,
  onExit,
  onOpenRoom,
}: {
  roomId: string;
  onExit: () => void;
  onOpenRoom: (roomId: string) => void;
}) {
  const [inviteTo, setInviteTo] = React.useState<RoomView | null>(null);
  return (
    <>
      <RoomScreen
        key={roomId}
        roomId={roomId}
        onExit={onExit}
        onInvite={setInviteTo}
        onOpenRoom={onOpenRoom}
      />
      {inviteTo ? <InviteMore room={inviteTo} onClose={() => setInviteTo(null)} /> : null}
    </>
  );
}

// ---------------------------------------------------------------- content packs (owner)

const STATUS_LABEL: Record<PackSummary['status'], string> = {
  draft: 'Draft',
  published: 'Published',
  archived: 'Unpublished',
};
const SOURCE_LABEL: Record<PackSummary['source'], string> = {
  manual: 'Written here',
  import: 'Imported',
  ai: 'AI draft: check before publishing',
};

/** Owner-only: your workspace's own quiz and typing packs. Nothing is live until published. */
export function ContentManager({ onBack }: { onBack: () => void }) {
  const api = usePacksApi();
  const { toast } = useToast();
  const [list, setList] = React.useState<PackSummary[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<PackDetail | { kind: PackKind } | null>(null);
  const load = React.useCallback(() => {
    api
      .list()
      .then(setList)
      .catch((e) => setError((e as Error).message));
  }, [api]);
  React.useEffect(load, [load]);
  const run = async (f: () => Promise<unknown>, done: string) => {
    try {
      await f();
      toast({ title: done, tone: 'success' });
      load();
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };

  if (editing)
    return (
      <PackEditor
        start={editing}
        onDone={() => {
          setEditing(null);
          load();
        }}
      />
    );
  return (
    <div className="flex flex-col gap-4 px-5 pb-10 pt-3 sm:px-8" data-testid="brain-content">
      <Button variant="ghost" size="sm" className="self-start" onClick={onBack}>
        <ArrowLeft /> Brain & Skills Arena
      </Button>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-h1 font-black">Arena content</h1>
          <p className="max-w-2xl text-body text-text-muted">
            Your workspace’s own quizzes and typing passages. People see a pack only after you
            publish it; editing a published pack changes nothing until you publish again, and rounds
            already started keep the version they began with.
          </p>
        </div>
        <Button onClick={() => setEditing({ kind: 'quiz' })} data-testid="pack-new-quiz">
          <Plus /> New quiz
        </Button>
        <Button variant="secondary" onClick={() => setEditing({ kind: 'typing' })}>
          <Plus /> New typing test
        </Button>
      </div>
      {error && !list ? (
        <StateView state="error" title="Packs didn’t load" description={error} />
      ) : !list ? (
        <StateView state="loading" title="Loading packs…" />
      ) : !list.length ? (
        <StateView
          state="empty"
          title="No packs yet"
          description="Write a quiz about your products, policies or customers, or a typing test with your own text."
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {list.map((p) => (
            <li
              key={p.id}
              className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4"
              data-testid="pack-row"
            >
              <div className="flex items-start gap-3">
                <span className="text-3xl" aria-hidden>
                  {p.kind === 'quiz' ? '🏢' : '⌨️'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-label font-bold">{p.title}</div>
                  <div className="text-meta text-text-muted">
                    {p.kind === 'quiz' ? `${p.items} questions` : `${p.items} passages`} ·{' '}
                    {SOURCE_LABEL[p.source]}
                    {p.version ? ` · version ${p.version}` : ''} · {p.plays} plays
                  </div>
                </div>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-meta font-semibold',
                    p.status === 'published'
                      ? 'bg-success/15 text-success'
                      : 'bg-surface-raised text-text-muted',
                  )}
                >
                  {STATUS_LABEL[p.status]}
                </span>
              </div>
              {p.changed && p.status === 'published' ? (
                <p className="text-meta text-warning">Edited since it was published.</p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void api
                      .get(p.id)
                      .then(setEditing)
                      .catch((e) => toast({ title: (e as Error).message, tone: 'danger' }))
                  }
                >
                  Edit
                </Button>
                {p.status !== 'published' || p.changed ? (
                  <Button
                    size="sm"
                    onClick={() => void run(() => api.publish(p.id), 'Published')}
                    data-testid="pack-publish"
                  >
                    <Upload /> Publish
                  </Button>
                ) : null}
                {p.status === 'published' ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void run(() => api.unpublish(p.id), 'Unpublished')}
                  >
                    <EyeOff /> Unpublish
                  </Button>
                ) : null}
                {!p.version ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void run(() => api.remove(p.id), 'Deleted')}
                  >
                    <Trash2 /> Delete
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type QuizDraft = Extract<SavePackRequest, { kind: 'quiz' }>;
type TypingDraft = Extract<SavePackRequest, { kind: 'typing' }>;

function emptyDraft(kind: PackKind): SavePackRequest {
  return kind === 'quiz'
    ? {
        kind,
        title: '',
        description: '',
        source: 'manual',
        items: [{ q: '', choices: ['', ''], answer: 0, explain: '' }],
      }
    : { kind, title: '', description: '', source: 'manual', secs: 60, items: [{ text: '' }] };
}

function PackEditor({
  start,
  onDone,
}: {
  start: PackDetail | { kind: PackKind };
  onDone: () => void;
}) {
  const api = usePacksApi();
  const { toast } = useToast();
  const existing = 'id' in start ? start : null;
  const [d, setD] = React.useState<SavePackRequest>(existing?.draft ?? emptyDraft(start.kind));
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  const save = async (publish: boolean) => {
    const parsed = SavePackRequestSchema.safeParse(d);
    if (!parsed.success) {
      const i = parsed.error.issues[0]!;
      const where = i.path[0] === 'items' ? `Item ${Number(i.path[1]) + 1}: ` : '';
      setProblem(`${where}${i.message}`);
      return;
    }
    if (publish && parsed.data.items.length < PACK_MIN_ITEMS[d.kind]) {
      setProblem(
        `A ${d.kind === 'quiz' ? 'quiz' : 'typing test'} needs at least ${PACK_MIN_ITEMS[d.kind]} ${d.kind === 'quiz' ? 'questions' : 'passage'} to publish.`,
      );
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const saved = existing
        ? await api.save(existing.id, parsed.data)
        : await api.create(parsed.data);
      if (publish) await api.publish(saved.id);
      toast({ title: publish ? 'Saved and published' : 'Draft saved', tone: 'success' });
      onDone();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-5 pb-10 pt-3"
      data-testid="pack-editor"
    >
      <Button variant="ghost" size="sm" className="self-start" onClick={onDone}>
        <ArrowLeft /> Arena content
      </Button>
      <h1 className="text-h2 font-black">
        {existing ? 'Edit' : 'New'} {d.kind === 'quiz' ? 'company quiz' : 'typing test'}
      </h1>
      {d.source === 'ai' ? (
        <p className="rounded-xl bg-warning/10 p-3 text-meta text-warning">
          This draft was written by AI. Check every item before you publish: nothing goes live by
          itself.
        </p>
      ) : null}
      <label className="flex flex-col gap-1.5 text-label">
        Title
        <Input
          value={d.title}
          maxLength={80}
          onChange={(e) => setD({ ...d, title: e.target.value })}
          data-testid="pack-title"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-label">
        Description (optional)
        <Input
          value={d.description}
          maxLength={300}
          onChange={(e) => setD({ ...d, description: e.target.value })}
        />
      </label>
      {d.kind === 'quiz' ? <QuizItems d={d} setD={setD} /> : <TypingItems d={d} setD={setD} />}
      {problem ? (
        <p role="alert" className="text-meta text-danger">
          {problem}
        </p>
      ) : null}
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-border bg-bg py-3">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void save(false)}
          data-testid="pack-save"
        >
          <Save /> Save draft
        </Button>
        <Button disabled={busy} onClick={() => void save(true)} data-testid="pack-save-publish">
          <Eye /> Save and publish
        </Button>
      </div>
    </div>
  );
}

function QuizItems({ d, setD }: { d: QuizDraft; setD: (d: SavePackRequest) => void }) {
  const items = d.items;
  const set = (i: number, p: Partial<QuizDraft['items'][number]>) =>
    setD({ ...d, items: items.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-label font-bold">
        Questions ({items.length}) · at least {PACK_MIN_ITEMS.quiz} to publish
      </h2>
      {items.map((it, i) => (
        <div
          key={i}
          className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3"
        >
          <div className="flex items-center gap-2">
            <span className="text-meta font-bold text-text-muted">{i + 1}.</span>
            <Input
              value={it.q}
              placeholder="Question"
              maxLength={300}
              onChange={(e) => set(i, { q: e.target.value })}
              aria-label={`Question ${i + 1}`}
            />
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Remove question ${i + 1}`}
              onClick={() => setD({ ...d, items: items.filter((_, j) => j !== i) })}
              disabled={items.length === 1}
            >
              <Trash2 />
            </Button>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {it.choices.map((c, k) => (
              <div key={k} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`answer-${i}`}
                  checked={it.answer === k}
                  onChange={() => set(i, { answer: k })}
                  aria-label={`Answer ${k + 1} is right`}
                  className="size-4 accent-[var(--sc-accent)]"
                />
                <Input
                  value={c}
                  placeholder={`Answer ${k + 1}`}
                  maxLength={120}
                  onChange={(e) =>
                    set(i, { choices: it.choices.map((x, j) => (j === k ? e.target.value : x)) })
                  }
                  className={cn(it.answer === k && 'border-success')}
                />
                {it.choices.length > 2 ? (
                  <button
                    type="button"
                    className="text-text-muted hover:text-danger"
                    aria-label={`Remove answer ${k + 1}`}
                    onClick={() =>
                      set(i, {
                        choices: it.choices.filter((_, j) => j !== k),
                        answer: it.answer === k ? 0 : it.answer > k ? it.answer - 1 : it.answer,
                      })
                    }
                  >
                    ×
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {it.choices.length < 6 ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => set(i, { choices: [...it.choices, ''] })}
              >
                <Plus /> Answer
              </Button>
            ) : null}
            <Input
              value={it.explain}
              placeholder="Why it’s right (shown after answering, optional)"
              maxLength={400}
              onChange={(e) => set(i, { explain: e.target.value })}
              className="flex-1"
            />
          </div>
          <p className="text-meta text-text-subtle">Pick the circle next to the right answer.</p>
        </div>
      ))}
      {items.length < 200 ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() =>
            setD({ ...d, items: [...items, { q: '', choices: ['', ''], answer: 0, explain: '' }] })
          }
          data-testid="pack-add-question"
        >
          <Plus /> Add a question
        </Button>
      ) : null}
    </section>
  );
}

function TypingItems({ d, setD }: { d: TypingDraft; setD: (d: SavePackRequest) => void }) {
  return (
    <section className="flex flex-col gap-3">
      <label className="flex items-center gap-2 text-label">
        Test length
        <Input
          type="number"
          min={15}
          max={600}
          value={d.secs}
          onChange={(e) => setD({ ...d, secs: Math.round(Number(e.target.value)) || 60 })}
          className="w-24"
        />
        seconds
      </label>
      <h2 className="text-label font-bold">Passages ({d.items.length})</h2>
      <p className="text-meta text-text-muted">
        People type a passage picked for their round (20 to 1,500 characters each). Short passages
        repeat to fill the time.
      </p>
      {d.items.map((it, i) => (
        <div key={i} className="flex items-start gap-2">
          <Textarea
            value={it.text}
            rows={4}
            maxLength={1500}
            onChange={(e) =>
              setD({ ...d, items: d.items.map((x, j) => (j === i ? { text: e.target.value } : x)) })
            }
            aria-label={`Passage ${i + 1}`}
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove passage ${i + 1}`}
            disabled={d.items.length === 1}
            onClick={() => setD({ ...d, items: d.items.filter((_, j) => j !== i) })}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      {d.items.length < 100 ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => setD({ ...d, items: [...d.items, { text: '' }] })}
        >
          <Plus /> Add a passage
        </Button>
      ) : null}
    </section>
  );
}
