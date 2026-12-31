'use client';
import { PointsNote } from '../rewards/policy';
import * as React from 'react';
import {
  ArrowLeft,
  Crown,
  Flag,
  MessageCircle,
  Plus,
  Settings2,
  Shield,
  Swords,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  BATTLE_HOURS,
  HUB_GAMES,
  STAKES,
  STAKES_LABELS,
  TEAM_BOARD_PERIODS,
  TEAM_COLORS,
  TEAM_EMOJIS,
  TEAM_TIE_BREAKS,
  TEAM_VISIBILITIES,
  hubGameTitle,
  uuidv7,
  type BattleView,
  type Stakes,
  type TeamBoardPeriod,
  type TeamSettings,
  type TeamView,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  PersonLink,
  StateView,
  Switch,
  cn,
  useToast,
  LogoLoader,
} from '@sampledge/ui';
import { useCompetitionLive } from '@/lib/game-competition';
import { useTeamsApi, type TeamsAdminView } from '@/lib/game-teams';
import { useTimeLeft } from './missions';
import { PeoplePicker } from './games-hub-screen';

const PERIOD_LABELS: Record<TeamBoardPeriod, string> = {
  week: 'This week',
  month: 'This month',
  all: 'All time',
};
const HOUR_LABELS: Record<number, string> = {
  24: '1 day',
  48: '2 days',
  72: '3 days',
  168: '1 week',
};

export function Card({
  title,
  icon,
  aside,
  children,
  className,
  testId,
}: {
  title: string;
  icon?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section
      className={cn('rounded-2xl border border-border bg-surface p-4', className)}
      data-testid={testId}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-title font-bold [&_svg]:size-5">
          {icon}
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function TeamMark({
  team,
  size = 'md',
}: {
  team: { emoji: string; color: string };
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl text-white shadow-sm',
        size === 'sm' ? 'size-8 text-lg' : size === 'lg' ? 'size-16 text-4xl' : 'size-11 text-2xl',
      )}
      style={{ background: team.color }}
    >
      {team.emoji}
    </span>
  );
}

export function useAct() {
  const { toast } = useToast();
  return React.useCallback(
    async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | null> => {
      try {
        const r = await fn();
        if (ok) toast({ title: ok, tone: 'success' });
        return r;
      } catch (e) {
        toast({ title: (e as Error).message, tone: 'danger' });
        return null;
      }
    },
    [toast],
  );
}

// ---------------------------------------------------------------- tab

/** Games → Teams: your teams, invites, battles, the team board and every open team. */
export function TeamsTab({
  onOpenChat,
  focus,
}: {
  onOpenChat?: (conversationId: string) => void;
  /** Open this team (from a notification). */
  focus?: string | null;
}) {
  const api = useTeamsApi();
  const act = useAct();
  const [q, setQ] = React.useState('');
  const read = React.useCallback(() => api.list(q.trim()), [api, q]);
  const { data, error, reload } = useCompetitionLive(read);
  const readBattles = React.useCallback(() => api.battles(), [api]);
  const battles = useCompetitionLive(readBattles);
  const [open, setOpen] = React.useState<string | null>(focus ?? null);
  const [creating, setCreating] = React.useState(false);
  React.useEffect(() => {
    if (focus) setOpen(focus);
  }, [focus]);

  if (open)
    return (
      <TeamPage
        id={open}
        onBack={() => {
          setOpen(null);
          void reload();
        }}
        onOpenChat={onOpenChat}
        others={[...(data?.teams ?? []), ...(data?.mine ?? [])].filter((t) => t.id !== open)}
      />
    );
  if (error && !data)
    return (
      <StateView
        state="error"
        title="Teams didn’t load"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void reload()}>
            Try again
          </Button>
        }
      />
    );
  if (!data) return <StateView state="loading" title="Loading teams…" />;
  if (!data.settings.enabled)
    return (
      <StateView
        state="empty"
        title="Teams are off"
        description="The workspace owner has turned teams off in Game settings."
      />
    );
  const full = data.mine.length >= data.settings.maxTeamsPerPerson;
  return (
    <div className="grid gap-4 lg:grid-cols-3" data-testid="teams-tab">
      <div className="flex flex-col gap-4 lg:col-span-2">
        <Card
          title="My teams"
          icon={<Shield />}
          testId="my-teams"
          aside={
            data.canCreate && !full ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus className="size-4" /> New team
              </Button>
            ) : null
          }
        >
          {data.mine.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {data.mine.map((t) => (
                <TeamRow key={t.id} team={t} onOpen={() => setOpen(t.id)} />
              ))}
            </ul>
          ) : (
            <p className="text-body text-text-muted">
              You’re not in a team yet. Join an open team below
              {data.canCreate ? ' or start your own' : ''}. Every game you finish then adds to your
              team’s SampCoins.
            </p>
          )}
          {full && data.canCreate ? (
            <p className="mt-2 text-meta text-text-muted">
              You can be in {data.settings.maxTeamsPerPerson} team
              {data.settings.maxTeamsPerPerson === 1 ? '' : 's'} at a time.
            </p>
          ) : null}
        </Card>
        {data.invites.length ? (
          <Card title="Invitations" icon={<UserPlus />} testId="team-invites">
            <ul className="flex flex-col gap-2">
              {data.invites.map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-raised p-3"
                >
                  <TeamMark team={t} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{t.name}</span>
                    <span className="text-meta text-text-muted">
                      You’re invited · {t.memberCount} member{t.memberCount === 1 ? '' : 's'}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    onClick={() =>
                      void act(() => api.join(t.id), `You joined ${t.name}`).then(() => reload())
                    }
                  >
                    Join
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void act(() => api.decline(t.id)).then(() => reload())}
                  >
                    No thanks
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <BattlesCard
          data={battles.data}
          onChanged={() => void battles.reload()}
          onTeam={(id) => setOpen(id)}
        />
        <Card
          title="Open teams"
          icon={<Users />}
          testId="open-teams"
          aside={
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search teams"
              data-shortcut="app.findHere"
              aria-label="Search teams"
              className="h-8 w-40 rounded-lg border border-border bg-surface px-3 text-label outline-none focus:border-accent"
            />
          }
        >
          {data.teams.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {data.teams.map((t) => (
                <TeamRow key={t.id} team={t} onOpen={() => setOpen(t.id)} />
              ))}
            </ul>
          ) : (
            <p className="text-body text-text-muted">
              {q ? `No team matches “${q}”.` : 'No other teams yet.'}
            </p>
          )}
        </Card>
      </div>
      <TeamBoard onTeam={(id) => setOpen(id)} />
      {creating ? (
        <TeamForm
          onClose={() => setCreating(false)}
          onSaved={(t) => {
            setCreating(false);
            setOpen(t.id);
          }}
        />
      ) : null}
    </div>
  );
}

function TeamRow({ team, onOpen }: { team: TeamView; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface-raised p-3 text-left hover:border-border-strong"
      >
        <TeamMark team={team} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 truncate font-semibold">
            {team.name}
            {team.mine === 'captain' ? (
              <Crown className="size-4 text-amber-500" aria-label="You’re the captain" />
            ) : null}
          </span>
          <span className="text-meta text-text-muted">
            {team.memberCount} member{team.memberCount === 1 ? '' : 's'} ·{' '}
            {team.visibility === 'private' ? 'Invite only' : 'Open to join'}
          </span>
        </span>
        <span className="text-right">
          <span className="block font-bold tabular-nums">{team.pointsWeek}</span>
          <span className="text-meta text-text-muted">SC this week</span>
        </span>
      </button>
    </li>
  );
}

// ---------------------------------------------------------------- board

function TeamBoard({ onTeam }: { onTeam: (id: string) => void }) {
  const api = useTeamsApi();
  const [period, setPeriod] = React.useState<TeamBoardPeriod>('week');
  const read = React.useCallback(() => api.board(period), [api, period]);
  const { data } = useCompetitionLive(read);
  return (
    <Card title="Team leaderboard" icon={<Trophy />} testId="team-board" className="self-start">
      <div className="mb-3 flex gap-1" role="tablist" aria-label="Period">
        {TEAM_BOARD_PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={period === p}
            onClick={() => setPeriod(p)}
            className={cn(
              'rounded-full px-3 py-1 text-label font-semibold',
              period === p ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text-muted',
            )}
          >
            {PERIOD_LABELS[p]}
          </button>
        ))}
      </div>
      {!data ? (
        <LogoLoader label="Loading…" size="sm" row />
      ) : data.rows.length ? (
        <ol className="flex flex-col gap-1.5">
          {data.rows.map((r) => (
            <li key={r.teamId}>
              <button
                type="button"
                onClick={() => onTeam(r.teamId)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-xl p-2 text-left hover:bg-surface-raised',
                  r.mine && 'bg-accent-soft',
                )}
              >
                <span className="w-6 text-center font-black tabular-nums">
                  {r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}
                </span>
                <TeamMark team={r} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{r.name}</span>
                  <span className="text-meta text-text-muted">
                    {r.wins} win{r.wins === 1 ? '' : 's'} · {r.active} of {r.members} played
                  </span>
                </span>
                <span className="font-bold tabular-nums">{r.points}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-body text-text-muted">
          No team has SampCoins yet {PERIOD_LABELS[period].toLowerCase()}.
        </p>
      )}
      <PointsNote className="mt-3" />
      <p className="mt-3 text-meta text-text-muted">
        SampCoins are the SampCoins members earned after joining. Ties go to{' '}
        {TEAM_TIE_BREAKS.join(', then ')}.
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- team page

function TeamPage({
  id,
  onBack,
  onOpenChat,
  others,
}: {
  id: string;
  onBack: () => void;
  onOpenChat?: (conversationId: string) => void;
  others: TeamView[];
}) {
  const api = useTeamsApi();
  const act = useAct();
  const read = React.useCallback(() => api.view(id), [api, id]);
  const { data: t, error, reload } = useCompetitionLive(read);
  const [editing, setEditing] = React.useState(false);
  const [inviting, setInviting] = React.useState(false);
  const [challenging, setChallenging] = React.useState(false);
  const back = (
    <Button variant="ghost" size="sm" onClick={onBack} className="self-start">
      <ArrowLeft className="size-4" /> All teams
    </Button>
  );
  if (error && !t)
    return (
      <div className="flex flex-col gap-3">
        {back}
        <StateView
          state="error"
          title="This team didn’t load"
          description={error}
          action={
            <Button size="sm" variant="secondary" onClick={() => void reload()}>
              Try again
            </Button>
          }
        />
      </div>
    );
  if (!t) return <StateView state="loading" title="Loading team…" />;
  const captain = t.mine === 'captain';
  const s = t.stats;
  const tiles: [string, string | number][] = s
    ? [
        ['SampCoins this week', s.points.week],
        ['SampCoins this month', s.points.month],
        ['All-time SampCoins', s.points.all],
        ['Games played', s.played],
        ['Games won', s.wins],
        ['Played this week', `${s.participation}%`],
        ['Team streak', `${s.streak} day${s.streak === 1 ? '' : 's'}`],
        ['Battles', `${s.battles.wins}W ${s.battles.losses}L ${s.battles.draws}D`],
      ]
    : [];
  return (
    <div className="flex flex-col gap-4" data-testid="team-page">
      {back}
      <section
        className="relative overflow-hidden rounded-3xl p-5 text-white shadow-lg"
        style={{ background: `linear-gradient(135deg, ${t.color}, #0f172a)` }}
      >
        <div className="flex flex-wrap items-center gap-4">
          <TeamMark team={t} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-display font-black leading-tight">{t.name}</h1>
            <p className="opacity-90">
              {t.memberCount} member{t.memberCount === 1 ? '' : 's'} ·{' '}
              {t.visibility === 'private' ? 'Invite only' : 'Open to join'}
              {s?.rank.week ? ` · #${s.rank.week} this week` : ''}
            </p>
            {t.description ? <p className="mt-1 max-w-xl opacity-90">{t.description}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {t.mine ? (
              <Button
                variant="secondary"
                onClick={() =>
                  void act(() => api.chat(t.id)).then((r) => r && onOpenChat?.(r.conversationId))
                }
                disabled={!onOpenChat}
              >
                <MessageCircle className="size-4" /> Team chat
              </Button>
            ) : t.visibility === 'public' || t.invited ? (
              <Button
                onClick={() =>
                  void act(() => api.join(t.id), `You joined ${t.name}`).then(() => reload())
                }
              >
                Join team
              </Button>
            ) : null}
            {captain ? (
              <>
                <Button variant="secondary" onClick={() => setInviting(true)}>
                  <UserPlus className="size-4" /> Invite
                </Button>
                <Button variant="secondary" onClick={() => setChallenging(true)}>
                  <Swords className="size-4" /> Challenge a team
                </Button>
                <Button variant="secondary" onClick={() => setEditing(true)} aria-label="Edit team">
                  <Settings2 className="size-4" />
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="team-stats">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-surface p-3">
            <div className="text-meta text-text-muted">{label}</div>
            <div className="text-title font-black tabular-nums">{value}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Members" icon={<Users />} className="lg:col-span-2">
          <ul className="flex flex-col divide-y divide-border">
            {(t.members ?? []).map((m) => (
              <li key={m.userId} className="flex flex-wrap items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <PersonLink userId={m.userId} name={m.name} />
                    {m.role === 'captain' ? (
                      <span className="flex items-center gap-1 rounded-full bg-amber-400 px-2 text-meta font-bold text-slate-900">
                        <Crown className="size-3" /> Captain
                      </span>
                    ) : null}
                  </span>
                  <span className="text-meta text-text-muted">
                    Joined {new Date(m.joinedAt).toLocaleDateString()}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-bold tabular-nums">{m.pointsWeek}</span>
                  <span className="text-meta text-text-muted">SC this week</span>
                </span>
                {captain && m.role !== 'captain' ? (
                  <span className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void act(
                          () => api.captain(t.id, m.userId),
                          `${m.name} is now captain`,
                        ).then(() => reload())
                      }
                    >
                      Make captain
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void act(() => api.remove(t.id, m.userId), `${m.name} removed`).then(() =>
                          reload(),
                        )
                      }
                    >
                      Remove
                    </Button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {t.mine ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (
                    !window.confirm(
                      captain && t.memberCount > 1
                        ? 'Leave this team? The longest-standing member becomes captain.'
                        : t.memberCount === 1
                          ? 'Leave this team? You’re the last member, so the team will close.'
                          : 'Leave this team?',
                    )
                  )
                    return;
                  void act(() => api.leave(t.id), `You left ${t.name}`).then((r) => r && onBack());
                }}
              >
                Leave team
              </Button>
              {captain ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (!window.confirm(`Close ${t.name}? Members keep the SampCoins they earned.`))
                      return;
                    void act(() => api.close(t.id), `${t.name} closed`).then((r) => r && onBack());
                  }}
                >
                  Close team
                </Button>
              ) : null}
            </div>
          ) : null}
        </Card>
        <Card title="Team badges" icon={<Flag />} className="self-start">
          {t.badges?.length ? (
            <ul className="flex flex-col gap-2">
              {t.badges.map((b) => (
                <li key={b.id} className="flex items-center gap-2 rounded-xl bg-surface-raised p-2">
                  <span className="text-2xl" aria-hidden>
                    {b.emoji}
                  </span>
                  <span>
                    <span className="block font-semibold">{b.title}</span>
                    <span className="text-meta text-text-muted">{b.description}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body text-text-muted">
              No badges yet. Win a team battle or reach five members to earn the first.
            </p>
          )}
          {s ? (
            <p className="mt-3 text-meta text-text-muted">
              Best battle run: {s.battles.bestRun} · current run {s.battles.run}
            </p>
          ) : null}
        </Card>
      </div>
      {editing ? (
        <TeamForm
          team={t}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            void reload();
          }}
        />
      ) : null}
      {inviting ? (
        <InviteDialog
          team={t}
          onClose={() => setInviting(false)}
          onDone={() => {
            setInviting(false);
            void reload();
          }}
        />
      ) : null}
      {challenging ? (
        <ChallengeDialog from={t} teams={others} onClose={() => setChallenging(false)} />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- dialogs

function TeamForm({
  team,
  onClose,
  onSaved,
}: {
  team?: TeamView;
  onClose: () => void;
  onSaved: (t: TeamView) => void;
}) {
  const api = useTeamsApi();
  const act = useAct();
  const [name, setName] = React.useState(team?.name ?? '');
  const [emoji, setEmoji] = React.useState(team?.emoji ?? TEAM_EMOJIS[0]!);
  const [color, setColor] = React.useState<(typeof TEAM_COLORS)[number]>(
    (team?.color as (typeof TEAM_COLORS)[number]) ?? TEAM_COLORS[0],
  );
  const [description, setDescription] = React.useState(team?.description ?? '');
  const [visibility, setVisibility] = React.useState(team?.visibility ?? 'public');
  const [busy, setBusy] = React.useState(false);
  const clientId = React.useMemo(() => uuidv7(), []);
  const valid = name.trim().length >= 3 && name.trim().length <= 20;
  const save = async () => {
    setBusy(true);
    const body = { name: name.trim(), emoji, color, description: description.trim(), visibility };
    const r = await act(
      () => (team ? api.update(team.id, body) : api.create({ clientId, ...body })),
      team ? 'Team saved' : `${body.name} is ready`,
    );
    setBusy(false);
    if (r) onSaved(r);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={team ? 'Edit team' : 'Start a team'} className="max-w-lg">
        <div className="flex flex-col gap-4" data-testid="team-form">
          <div className="flex items-center gap-3">
            <TeamMark team={{ emoji, color }} size="lg" />
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-label font-semibold">Team name</span>
              <input
                value={name}
                maxLength={20}
                onChange={(e) => setName(e.target.value)}
                placeholder="3 to 20 characters"
                className="h-10 rounded-md border border-border bg-surface px-3"
              />
            </label>
          </div>
          <div>
            <div className="mb-1 text-label font-semibold">Emblem</div>
            <div className="flex flex-wrap gap-1.5">
              {TEAM_EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-label={`Emblem ${e}`}
                  aria-pressed={emoji === e}
                  onClick={() => setEmoji(e)}
                  className={cn(
                    'flex size-10 items-center justify-center rounded-lg border text-xl',
                    emoji === e ? 'border-accent bg-accent-soft' : 'border-border',
                  )}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 text-label font-semibold">Colour</div>
            <div className="flex flex-wrap gap-1.5">
              {TEAM_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Colour ${c}`}
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                  className={cn(
                    'size-8 rounded-full ring-offset-2 ring-offset-surface',
                    color === c && 'ring-2 ring-text',
                  )}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-label font-semibold">About the team (optional)</span>
            <textarea
              value={description}
              maxLength={200}
              rows={2}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded-md border border-border bg-surface px-3 py-2"
            />
          </label>
          <div>
            <div className="mb-1 text-label font-semibold">Who can join</div>
            <div className="flex gap-2">
              {TEAM_VISIBILITIES.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={visibility === v}
                  onClick={() => setVisibility(v)}
                  className={cn(
                    'flex-1 rounded-xl border p-2 text-left',
                    visibility === v ? 'border-accent bg-accent-soft' : 'border-border',
                  )}
                >
                  <span className="block font-semibold">
                    {v === 'public' ? 'Anyone in the workspace' : 'Invited people only'}
                  </span>
                  <span className="text-meta text-text-muted">
                    {v === 'public'
                      ? 'Listed under Open teams.'
                      : 'Hidden until you invite someone.'}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!valid} loading={busy} onClick={() => void save()}>
              {team ? 'Save' : 'Create team'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function InviteDialog({
  team,
  onClose,
  onDone,
}: {
  team: TeamView;
  onClose: () => void;
  onDone: () => void;
}) {
  const api = useTeamsApi();
  const act = useAct();
  const [ids, setIds] = React.useState<string[]>([]);
  const room = Math.max(1, 50 - team.memberCount);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Invite to ${team.name}`} className="max-w-lg">
        <div className="flex flex-col gap-4">
          <PeoplePicker
            selected={ids}
            max={room}
            onChange={setIds}
            exclude={(team.members ?? []).map((m) => m.userId)}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={!ids.length}
              onClick={() =>
                void act(
                  () => api.invite(team.id, ids),
                  `Invited ${ids.length} ${ids.length === 1 ? 'person' : 'people'}`,
                ).then((r) => r && onDone())
              }
            >
              Send invites
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ChallengeDialog({
  from,
  teams,
  onClose,
}: {
  from: TeamView;
  teams: TeamView[];
  onClose: () => void;
}) {
  const api = useTeamsApi();
  const act = useAct();
  const [to, setTo] = React.useState(teams[0]?.id ?? '');
  const [game, setGame] = React.useState('');
  const [stakes, setStakes] = React.useState<Stakes>('medium');
  const [hours, setHours] = React.useState<number>(48);
  const [message, setMessage] = React.useState('');
  const clientId = React.useMemo(() => uuidv7(), []);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Challenge a team" className="max-w-lg">
        <div className="flex flex-col gap-4" data-testid="battle-form">
          {teams.length ? (
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">Opponent</span>
              <select
                className="h-10 rounded-md border border-border bg-surface px-3"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.emoji} {t.name} ({t.memberCount})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-body text-text-muted">There’s no other team to challenge yet.</p>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-label font-semibold">Game</span>
            <select
              className="h-10 rounded-md border border-border bg-surface px-3"
              value={game}
              onChange={(e) => setGame(e.target.value)}
            >
              <option value="">Every game counts</option>
              {HUB_GAMES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.emoji} {g.title}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">Stakes</span>
              <select
                className="h-10 rounded-md border border-border bg-surface px-3"
                value={stakes}
                onChange={(e) => setStakes(e.target.value as Stakes)}
              >
                {STAKES.map((s) => (
                  <option key={s} value={s}>
                    {STAKES_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">Runs for</span>
              <select
                className="h-10 rounded-md border border-border bg-surface px-3"
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
              >
                {BATTLE_HOURS.map((h) => (
                  <option key={h} value={h}>
                    {HOUR_LABELS[h]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-label font-semibold">Message (optional)</span>
            <input
              value={message}
              maxLength={200}
              onChange={(e) => setMessage(e.target.value)}
              className="h-10 rounded-md border border-border bg-surface px-3"
            />
          </label>
          <p className="text-meta text-text-muted">
            The team with more verified SampCoins in the window wins. SampCoins for each member
            follow the workspace’s team-match rules; members who don’t play gain or lose nothing.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={!to}
              onClick={() =>
                void act(
                  () =>
                    api.challenge({
                      clientId,
                      fromTeamId: from.id,
                      toTeamId: to,
                      game: game || null,
                      stakes,
                      hours,
                      message: message.trim(),
                    }),
                  'Challenge sent',
                ).then((r) => r && onClose())
              }
            >
              <Swords className="size-4" /> Send challenge
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- battles

function BattlesCard({
  data,
  onChanged,
  onTeam,
}: {
  data: { pending: BattleView[]; active: BattleView[]; past: BattleView[] } | null;
  onChanged: () => void;
  onTeam: (id: string) => void;
}) {
  if (!data) return null;
  const all = [...data.pending, ...data.active, ...data.past.slice(0, 5)];
  return (
    <Card title="Team battles" icon={<Swords />} testId="team-battles">
      {all.length ? (
        <ul className="flex flex-col gap-3">
          {all.map((b) => (
            <BattleCard key={b.id} b={b} onChanged={onChanged} onTeam={onTeam} />
          ))}
        </ul>
      ) : (
        <p className="text-body text-text-muted">
          No battles yet. A captain can challenge another team from the team’s page.
        </p>
      )}
    </Card>
  );
}

const STATUS_TEXT: Record<BattleView['status'], string> = {
  pending: 'Waiting for an answer',
  active: 'Live',
  finished: 'Finished',
  declined: 'Declined',
  cancelled: 'Cancelled',
  expired: 'No answer in time',
};

function BattleCard({
  b,
  onChanged,
  onTeam,
}: {
  b: BattleView;
  onChanged: () => void;
  onTeam: (id: string) => void;
}) {
  const api = useTeamsApi();
  const act = useAct();
  const left = useTimeLeft(
    b.status === 'active'
      ? (b.endsAt ?? undefined)
      : b.status === 'pending'
        ? b.deadlineAt
        : undefined,
  );
  const total = Math.max(1, b.from.score + b.to.score);
  const side = (s: BattleView['from'], align: 'left' | 'right') => (
    <button
      type="button"
      onClick={() => onTeam(s.teamId)}
      className={cn(
        'flex min-w-0 flex-1 items-center gap-2',
        align === 'right' && 'flex-row-reverse text-right',
      )}
    >
      <TeamMark team={s} size="sm" />
      <span className="min-w-0">
        <span className="block truncate font-semibold">
          {s.name}
          {b.winner === s.teamId ? ' 🏆' : ''}
        </span>
        <span className="text-title font-black tabular-nums">{s.score}</span>
      </span>
    </button>
  );
  return (
    <li className="rounded-xl border border-border bg-surface-raised p-3" data-testid="battle-card">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-meta">
        <span
          className={cn(
            'rounded-full px-2 py-0.5 font-bold',
            b.status === 'active'
              ? 'bg-rose-600 text-white'
              : b.status === 'pending'
                ? 'bg-amber-400 text-slate-900'
                : 'bg-slate-600 text-white',
          )}
        >
          {STATUS_TEXT[b.status]}
          {left ? ` · ${left}` : ''}
        </span>
        <span className="text-text-muted">
          {b.game ? hubGameTitle(b.game) : 'Every game'} · {STAKES_LABELS[b.stakes]} ·{' '}
          {HOUR_LABELS[b.hours] ?? `${b.hours}h`}
        </span>
      </div>
      <div className="flex items-center gap-3">
        {side(b.from, 'left')}
        <span className="font-black text-text-muted">vs</span>
        {side(b.to, 'right')}
      </div>
      {b.status === 'active' || b.status === 'finished' ? (
        <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-border" aria-hidden>
          <div style={{ width: `${(b.from.score / total) * 100}%`, background: b.from.color }} />
          <div style={{ width: `${(b.to.score / total) * 100}%`, background: b.to.color }} />
        </div>
      ) : null}
      {b.message ? <p className="mt-2 text-body italic">“{b.message}”</p> : null}
      <p className="mt-2 text-meta text-text-muted">
        Each member who plays: win +{b.preview.win}
        {b.preview.deducts ? `, loss −${b.preview.loss}` : ', no SampCoins lost on a loss'}
        {b.preview.draw ? `, draw +${b.preview.draw}` : ''}.
      </p>
      {[b.from, b.to].some((s) => s.top.length) ? (
        <p className="mt-1 text-meta text-text-muted">
          Top players:{' '}
          {[...b.from.top, ...b.to.top]
            .sort((x, y) => y.points - x.points)
            .slice(0, 3)
            .map((p) => `${p.name} (${p.points})`)
            .join(', ')}
        </p>
      ) : null}
      {b.mine ? (
        <p
          className={cn(
            'mt-2 rounded-lg px-2 py-1 text-label font-semibold',
            b.mine.deducted ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white',
          )}
          data-testid="battle-mine"
        >
          {b.mine.earned
            ? `+${b.mine.earned} SC`
            : b.mine.deducted
              ? `−${b.mine.deducted} SC`
              : 'No SampCoins'}{' '}
          · {b.mine.why}
        </p>
      ) : b.status === 'finished' && b.draw ? (
        <p className="mt-2 text-meta text-text-muted">A draw.</p>
      ) : null}
      {b.status === 'pending' ? (
        <div className="mt-2 flex gap-2">
          {b.canAnswer ? (
            <>
              <Button
                size="sm"
                onClick={() =>
                  void act(() => api.answer(b.id, 'accept'), 'Battle on!').then(onChanged)
                }
              >
                Accept
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void act(() => api.answer(b.id, 'decline')).then(onChanged)}
              >
                Decline
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void act(() => api.answer(b.id, 'cancel')).then(onChanged)}
            >
              Withdraw challenge
            </Button>
          )}
        </div>
      ) : null}
    </li>
  );
}

// ---------------------------------------------------------------- owner rules

export function TeamsAdmin() {
  const api = useTeamsApi();
  const act = useAct();
  const [v, setV] = React.useState<TeamsAdminView | null>(null);
  const [draft, setDraft] = React.useState<TeamSettings | null>(null);
  React.useEffect(() => {
    void api.admin().then((x) => {
      setV(x);
      setDraft(x.settings);
    });
  }, [api]);
  if (!v || !draft) return null;
  const set = (p: Partial<TeamSettings>) => setDraft({ ...draft, ...p });
  const num = (label: string, key: keyof TeamSettings, min: number, max: number) => (
    <label className="flex flex-col gap-1 text-meta">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        className="rounded-lg border border-border bg-surface px-2 py-1"
        value={draft[key] as number}
        onChange={(e) =>
          set({ [key]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })
        }
      />
    </label>
  );
  const toggle = (label: string, hint: string, key: 'enabled' | 'battles') => (
    <div className="flex items-center justify-between gap-3">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="text-meta text-text-muted">{hint}</span>
      </span>
      <Switch label={label} checked={draft[key]} onChange={(x) => set({ [key]: x })} />
    </div>
  );
  return (
    <Card title="Teams and team battles" icon={<Shield />} testId="teams-admin">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          {toggle('Teams', 'People can form teams that share a leaderboard and chat.', 'enabled')}
          {toggle('Team battles', 'Captains can challenge another team for SampCoins.', 'battles')}
          <label className="flex flex-col gap-1 text-meta">
            Who can start a team
            <select
              className="rounded-lg border border-border bg-surface px-2 py-1"
              value={draft.whoCanCreate}
              onChange={(e) =>
                set({ whoCanCreate: e.target.value as TeamSettings['whoCanCreate'] })
              }
            >
              <option value="everyone">Everyone</option>
              <option value="admins">Only the owner and admins</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2 self-start">
          {num('Most members in a team', 'maxSize', 2, 50)}
          {num('Teams per person', 'maxTeamsPerPerson', 1, 5)}
          {num('Members needed to battle', 'battleMinMembers', 1, 20)}
          {num('Battles at once per team', 'maxActiveBattles', 1, 10)}
        </div>
      </div>
      <p className="mt-3 text-meta text-text-muted">
        Battle SampCoins use the team-match row of the competitive rules above. A loss never takes
        SampCoins.
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-meta text-text-muted">
          {v.version ? `Version ${v.version}` : 'Using the defaults'}
          {v.history[0]
            ? ` · last changed by ${v.history[0].by}, ${new Date(v.history[0].at).toLocaleString()}`
            : ''}
        </span>
        <Button
          size="sm"
          onClick={() =>
            void act(() => api.setAdmin(draft)).then((r) => {
              if (!r) return;
              setV(r);
              setDraft(r.settings);
            })
          }
        >
          Save team rules
        </Button>
      </div>
    </Card>
  );
}
