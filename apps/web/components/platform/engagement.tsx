'use client';
import * as React from 'react';
import {
  Award,
  Bell,
  CalendarClock,
  Coins,
  Crown,
  Eye,
  Flag,
  Flame,
  LayoutDashboard,
  Plus,
  Save,
  Search,
  Shapes,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import {
  ACTIVITY_IDS,
  ENGAGEMENT_TEXTS,
  EngagementConfigSchema,
  activityInfo,
  streakInfo,
  type Challenge,
  type EngagementAdminView,
  type EngagementConfig,
  type EngagementPersonReport,
  type EngagementPersonRow,
  type EngagementText,
  type PointSourcesReport,
  POINT_SOURCES,
  streakName,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Input,
  StateView,
  Switch,
  cn,
  useToast,
  LogoLoader,
} from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ChallengeForm, metricLabel, newChallenge } from '../streaks/challenge-form';
import { avatarUrl } from '../workspace/helpers';
import { errorText, usePlatformChange } from './api';
import { CategoriesPane, LevelsPane, ReportsPane, SocialPane } from './engagement-social';
import { Line, Num, Title, box, field, type P } from './engagement-ui';

type Pane =
  | 'overview'
  | 'sources'
  | 'activities'
  | 'rules'
  | 'social'
  | 'categories'
  | 'levels'
  | 'reports'
  | 'ranks'
  | 'challenges'
  | 'messages'
  | 'protected'
  | 'people';
const PANES: { id: Pane; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard /> },
  { id: 'sources', label: 'Where SampCoins came from', icon: <Coins /> },
  { id: 'activities', label: 'Activities & SampCoins', icon: <Zap /> },
  { id: 'rules', label: 'Streak rules', icon: <SlidersHorizontal /> },
  { id: 'social', label: 'Social & visibility', icon: <Eye /> },
  { id: 'categories', label: 'Categories', icon: <Shapes /> },
  { id: 'levels', label: 'Levels', icon: <Crown /> },
  { id: 'ranks', label: 'Streak titles', icon: <Award /> },
  { id: 'challenges', label: 'Challenges & events', icon: <Flag /> },
  { id: 'messages', label: 'Notifications', icon: <Bell /> },
  { id: 'protected', label: 'Protected days', icon: <ShieldCheck /> },
  { id: 'people', label: 'People', icon: <Users /> },
  { id: 'reports', label: 'Reported posts', icon: <ShieldAlert /> },
];

export function EngagementTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<EngagementAdminView | null>(null);
  const [draft, setDraft] = React.useState<EngagementConfig | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pane, setPane] = React.useState<Pane>('overview');
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const saved = React.useRef<string>('');
  const req = React.useCallback(
    async <T,>(method: string, path = '', body?: unknown) =>
      apiRequest<T>(method, `/v1/platform/engagement${path}`, {
        token: await getAccessToken(),
        body,
      }),
    [getAccessToken],
  );
  const apply = React.useCallback((v: EngagementAdminView) => {
    setView(v);
    const now = JSON.stringify(v.config);
    // Someone else's save, or a protected day, never throws away what you are editing.
    setDraft((d) => (!d || JSON.stringify(d) === saved.current ? structuredClone(v.config) : d));
    saved.current = now;
  }, []);
  const load = React.useCallback(async () => {
    try {
      apply(await req<EngagementAdminView>('GET'));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [req, apply]);
  React.useEffect(() => void load(), [load]);
  usePlatformChange(['engagement'], () => void load());

  const act = async (fn: () => Promise<EngagementAdminView>, done: string) => {
    setBusy(true);
    try {
      apply(await fn());
      toast({ tone: 'success', title: done });
      return true;
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (error && !view)
    return (
      <StateView
        state="error"
        title="Couldn’t load streaks & rewards"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!view || !draft) return <LogoLoader label="Loading…" />;

  const dirty = JSON.stringify(draft) !== JSON.stringify(view.config);
  const change = (f: (c: EngagementConfig) => void) => {
    const next = structuredClone(draft);
    f(next);
    setDraft(next);
  };
  const save = async () => {
    const r = EngagementConfigSchema.safeParse(draft);
    if (!r.success) {
      const i = r.error.issues[0]!;
      return toast({ tone: 'danger', title: `${i.path.join(' › ')}: ${i.message}` });
    }
    setBusy(true);
    try {
      const v = await req<EngagementAdminView>('PUT', '', {
        config: r.data,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      saved.current = JSON.stringify(v.config);
      setView(v);
      setDraft(structuredClone(v.config));
      setNote('');
      toast({ tone: 'success', title: 'Saved. Everyone follows the new rules now.' });
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const p = { draft, change };

  return (
    <div className="flex flex-col gap-4" data-testid="engagement-console">
      <div className={cn(box, 'flex flex-wrap items-center gap-4')}>
        <Flame className="size-8 text-[#f97316]" />
        <div className="min-w-0 flex-1">
          <p className="text-title font-semibold">Streaks & rewards</p>
          <p className="text-body text-text-muted">
            What counts, how streaks break and come back, ranks, challenges and SampCoins, for every
            workspace and personal account. SampCoins only buy looks and freezes, never money.
          </p>
        </div>
        <label className="flex items-center gap-2 text-label font-semibold">
          {draft.enabled ? 'On' : 'Off'}
          <Switch
            label="Streaks and rewards for everyone"
            checked={draft.enabled}
            onChange={(v) => change((c) => void (c.enabled = v))}
          />
        </label>
      </div>
      {!draft.enabled ? (
        <p className="rounded-xl bg-warning/15 px-4 py-2 text-label text-text">
          While it is off nothing counts and nobody loses a streak. The days it was off are
          protected when you turn it on again.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Streaks & rewards">
        {PANES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={pane === t.id}
            onClick={() => setPane(t.id)}
            className={cn(
              'flex items-center gap-1.5 rounded-full px-3 py-1.5 text-meta font-semibold transition [&_svg]:size-4',
              pane === t.id
                ? 'bg-accent text-accent-fg'
                : 'bg-surface-raised text-text-muted hover:text-text',
            )}
          >
            {t.icon}
            {t.label}
            {t.id === 'overview' && view.requests.length ? (
              <Badge tone="warning">{view.requests.length}</Badge>
            ) : null}
          </button>
        ))}
      </div>

      {pane === 'overview' ? (
        <OverviewPane
          view={view}
          busy={busy || !online}
          decide={(id, approve, n) =>
            void act(
              () => req('POST', `/recoveries/${id}`, { approve, ...(n ? { note: n } : {}) }),
              approve ? 'Streak brought back' : 'Request declined',
            )
          }
        />
      ) : null}
      {pane === 'activities' ? <ActivitiesPane {...p} /> : null}
      {pane === 'rules' ? <RulesPane {...p} /> : null}
      {pane === 'social' ? <SocialPane {...p} /> : null}
      {pane === 'sources' ? <SourcesPane req={req} online={online} /> : null}
      {pane === 'categories' ? <CategoriesPane {...p} /> : null}
      {pane === 'levels' ? <LevelsPane {...p} /> : null}
      {pane === 'reports' ? <ReportsPane req={req} online={online} /> : null}
      {pane === 'ranks' ? <RanksPane {...p} /> : null}
      {pane === 'challenges' ? <ChallengesPane {...p} /> : null}
      {pane === 'messages' ? <MessagesPane {...p} /> : null}
      {pane === 'protected' ? (
        <ProtectedPane
          view={view}
          {...p}
          busy={busy || !online}
          add={(w) =>
            act(() => req('POST', '/protected', w), 'Protected. Nobody loses a streak then.')
          }
          remove={(id) => void act(() => req('DELETE', `/protected/${id}`), 'Removed')}
        />
      ) : null}
      {pane === 'people' ? <PeoplePane req={req} online={online} /> : null}

      {dirty ? (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-accent bg-surface p-3 shadow-xl">
          <span className="text-label font-semibold text-text">Unsaved changes</span>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="Why the change (for the change log)"
            aria-label="Note for the change log"
            className="h-9 min-w-48 flex-1"
          />
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => setDraft(structuredClone(view.config))}
          >
            Undo changes
          </Button>
          <Button
            loading={busy}
            disabled={!online || busy}
            onClick={() => void save()}
            data-testid="save-engagement"
          >
            <Save /> Save for everyone
          </Button>
        </div>
      ) : null}
    </div>
  );
}

// ─── overview ─────────────────────────────────────────────────────────────────

function OverviewPane({
  view,
  busy,
  decide,
}: {
  view: EngagementAdminView;
  busy: boolean;
  decide: (id: string, approve: boolean, note: string) => void;
}) {
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const s = view.stats;
  const stats: [string, number][] = [
    ['Active today', s.activeToday],
    ['On a streak now', s.onAStreak],
    ['Streaks ended, 7 days', s.brokenLast7Days],
    ['Recovered, 7 days', s.recoveredLast7Days],
    ['SampCoins given, 7 days', s.pointsLast7Days],
    ['Challenges done, 7 days', s.challengesDoneLast7Days],
  ];
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {stats.map(([k, v]) => (
          <div key={k} className={box}>
            <p className="text-2xl font-black tabular-nums text-text">{v.toLocaleString()}</p>
            <p className="text-meta text-text-muted">{k}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={box}>
          <Title hint="People who asked for their streak back (Streak rules → Recovery → approval).">
            Recovery requests
          </Title>
          {!view.requests.length ? (
            <p className="text-meta text-text-muted">Nobody is waiting.</p>
          ) : null}
          {view.requests.map((r) => (
            <div key={r.id} className="border-t border-border py-3 first:border-0">
              <div className="flex items-center gap-3">
                <Avatar
                  name={r.person.name}
                  who={r.person.userId}
                  src={avatarUrl(r.person.avatarUrl)}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-label font-semibold text-text">{r.person.name}</p>
                  <p className="truncate text-meta text-text-muted">
                    {r.emoji} {r.length}-day {streakName(r.title)}, ended {r.lostDay} ·{' '}
                    {r.person.detail}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex gap-2">
                <Input
                  className="h-8 flex-1"
                  placeholder="Note (they see it)"
                  aria-label="Note"
                  maxLength={200}
                  value={notes[r.id] ?? ''}
                  onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => decide(r.id, false, (notes[r.id] ?? '').trim())}
                >
                  Decline
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => decide(r.id, true, (notes[r.id] ?? '').trim())}
                >
                  Bring back
                </Button>
              </div>
            </div>
          ))}
        </div>
        <div className={box}>
          <Title>Change log</Title>
          {!view.history.length ? (
            <p className="text-meta text-text-muted">Built-in rules, not changed yet.</p>
          ) : null}
          {view.history.map((v, i) => (
            <div
              key={v.id}
              className="flex items-center gap-2 border-t border-border py-1.5 text-body first:border-0"
            >
              {i === 0 ? <Badge tone="success">In force</Badge> : null}
              <span className="flex-1 truncate">{v.note ?? 'No note'}</span>
              <span className="text-meta text-text-muted">
                {new Date(v.createdAt).toLocaleString()}
                {v.createdByName ? ` · ${v.createdByName}` : ''}
              </span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// ─── where points came from ───────────────────────────────────────────────────

const SPANS: { days: number | null; label: string }[] = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: null, label: 'All time' },
];

/** Counts the rewards history by source, only when asked. Nobody's points are changed. */
function SourcesPane({
  req,
  online,
}: {
  req: <T>(method: string, path?: string, body?: unknown) => Promise<T>;
  online: boolean;
}) {
  const [days, setDays] = React.useState<number | null>(30);
  const [report, setReport] = React.useState<PointSourcesReport | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setReport(await req<PointSourcesReport>('GET', `/sources${days ? `?days=${days}` : ''}`));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const pct = (n: number) => (report?.total ? Math.round((n / report.total) * 1000) / 10 : 0);
  return (
    <div className={box}>
      <Title hint="Counts the SampCoins already credited, by what they were given for. It only counts: no balance is changed.">
        Where SampCoins came from
      </Title>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {SPANS.map((s) => (
          <Button
            key={s.label}
            size="sm"
            variant={days === s.days ? 'primary' : 'secondary'}
            aria-pressed={days === s.days}
            onClick={() => setDays(s.days)}
          >
            {s.label}
          </Button>
        ))}
        <Button
          size="sm"
          loading={busy}
          disabled={!online || busy}
          onClick={() => void run()}
          data-testid="count-sources"
        >
          Count now
        </Button>
      </div>
      {error ? <p className="text-label text-danger">{error}</p> : null}
      {report ? (
        <>
          <p className="mb-3 text-label text-text" data-testid="sources-total">
            <b className="tabular-nums">{report.total.toLocaleString()}</b> SC in total.{' '}
            <b className="tabular-nums">{report.leaked.toLocaleString()}</b> of them (
            {pct(report.leaked)}%) came without a real result, under the earlier rules.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-label">
              <thead className="text-meta uppercase tracking-wide text-text-subtle">
                <tr className="border-b border-border">
                  <th className="py-2 pr-2">Given for</th>
                  <th className="px-2 py-2 text-right">SampCoins</th>
                  <th className="px-2 py-2 text-right">Share</th>
                  <th className="px-2 py-2 text-right">Times</th>
                  <th className="px-2 py-2 text-right">People</th>
                </tr>
              </thead>
              <tbody>
                {POINT_SOURCES.map((s) => {
                  const r = report.rows.find((x) => x.id === s.id);
                  if (!r?.count) return null;
                  return (
                    <tr key={s.id} className="border-b border-border last:border-0">
                      <td className="py-2 pr-2">
                        {s.title} {s.leak ? <Badge tone="warning">Now pays 0</Badge> : null}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {r.points.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{pct(r.points)}%</td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {r.count.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {r.people.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}

// ─── activities and points ────────────────────────────────────────────────────

function ActivitiesPane({ draft, change }: P) {
  const pts = draft.points;
  return (
    <>
      <div className={cn(box, 'overflow-x-auto p-0')}>
        <table className="w-full min-w-[720px] text-left text-label">
          <thead className="text-meta uppercase tracking-wide text-text-subtle">
            <tr className="border-b border-border">
              <th className="px-4 py-2">Activity</th>
              <th className="px-2 py-2">Counts</th>
              <th className="px-2 py-2">SampCoins each</th>
              <th className="px-2 py-2">Times for the day</th>
              <th className="px-2 py-2">Keeps the SampConnect streak</th>
            </tr>
          </thead>
          <tbody>
            {ACTIVITY_IDS.map((a) => {
              const r = draft.activities[a];
              const i = activityInfo(a);
              return (
                <tr
                  key={a}
                  className={cn('border-b border-border last:border-0', !r.enabled && 'opacity-60')}
                >
                  <td className="px-4 py-2">
                    <span className="font-semibold text-text">
                      {i.emoji} {i.title}
                    </span>
                    <span className="block text-meta text-text-muted">{i.rule}</span>
                  </td>
                  <td className="px-2 py-2">
                    <Switch
                      label={`${i.title} counts`}
                      checked={r.enabled}
                      onChange={(v) => change((c) => void (c.activities[a].enabled = v))}
                    />
                  </td>
                  <td className="px-2 py-2">
                    {a === 'login' ? (
                      <span className="text-meta text-text-muted">0, always</span>
                    ) : a === 'games' ? (
                      <span className="text-meta text-text-muted">Game rewards</span>
                    ) : (
                      <Num
                        label={`${i.title} SC`}
                        value={r.points}
                        max={500}
                        onChange={(v) => change((c) => void (c.activities[a].points = v))}
                      />
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <Num
                      label={`${i.title} times a day`}
                      value={r.perDay}
                      min={1}
                      max={20}
                      onChange={(v) => change((c) => void (c.activities[a].perDay = v))}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <Switch
                      label={`${i.title} keeps the SampConnect streak`}
                      checked={r.overall}
                      onChange={(v) => change((c) => void (c.activities[a].overall = v))}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={box}>
          <Title>SampCoins</Title>
          <Line title="Daily cap" body="Activities only. Games have their own limit.">
            <Num
              label="Daily cap"
              value={pts.dailyCap}
              min={10}
              onChange={(v) => change((c) => void (c.points.dailyCap = v))}
            />
          </Line>
          <Line title="Most in a week and a month" body="Everything together, with every bonus.">
            <Num
              label="Most SampCoins in a week"
              value={pts.weekCap}
              min={10}
              max={500_000}
              onChange={(v) => change((c) => void (c.points.weekCap = v))}
            />
            <Num
              label="Most SampCoins in a month"
              value={pts.monthCap}
              min={10}
              max={2_000_000}
              onChange={(v) => change((c) => void (c.points.monthCap = v))}
            />
          </Line>
          <Line title="Each day of one activity’s streak">
            <Num
              label="SampCoins for a day of an activity streak"
              value={pts.otherStreakDay}
              onChange={(v) => change((c) => void (c.points.otherStreakDay = v))}
            />
          </Line>
          <Line title="Each day of the SampConnect streak">
            <Num
              label="SampCoins for a streak day"
              value={pts.streakDay}
              onChange={(v) => change((c) => void (c.points.streakDay = v))}
            />
          </Line>
          <Line title="Weekly bonus" body="Active days in a week, and the SampCoins.">
            <Num
              label="Active days a week"
              value={pts.weeklyDays}
              min={1}
              max={7}
              onChange={(v) => change((c) => void (c.points.weeklyDays = v))}
            />
            days
            <Num
              label="Weekly bonus SampCoins"
              value={pts.weeklyBonus}
              onChange={(v) => change((c) => void (c.points.weeklyBonus = v))}
            />
          </Line>
          <Line title="Monthly bonus" body="Active days in a month, and the SampCoins.">
            <Num
              label="Active days a month"
              value={pts.monthlyDays}
              min={1}
              max={31}
              onChange={(v) => change((c) => void (c.points.monthlyDays = v))}
            />
            days
            <Num
              label="Monthly bonus SampCoins"
              value={pts.monthlyBonus}
              onChange={(v) => change((c) => void (c.points.monthlyBonus = v))}
            />
          </Line>
        </div>
        <div className={box}>
          <Title>Spending and expiry</Title>
          <Line title="SampCoins can be spent" body="On looks and streak freezes. Never on money.">
            <Switch
              label="SampCoins can be spent"
              checked={pts.redeem}
              onChange={(v) => change((c) => void (c.points.redeem = v))}
            />
          </Line>
          <Line
            title="Unused SampCoins run out"
            body="Oldest first. Turning this on also ends SampCoins that are already older. Levels never drop."
          >
            <Switch
              label="SampCoins run out"
              checked={pts.expireAfterDays !== null}
              onChange={(v) => change((c) => void (c.points.expireAfterDays = v ? 365 : null))}
            />
            {pts.expireAfterDays !== null ? (
              <>
                <Num
                  label="Days until SampCoins run out"
                  value={pts.expireAfterDays}
                  min={30}
                  max={3650}
                  onChange={(v) => change((c) => void (c.points.expireAfterDays = v))}
                />
                days
              </>
            ) : null}
          </Line>
        </div>
      </div>
    </>
  );
}

// ─── rules ────────────────────────────────────────────────────────────────────

function zones(): string[] {
  const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  return f ? f('timeZone') : ['UTC', 'Asia/Kolkata', 'Europe/London', 'America/New_York'];
}

function RulesPane({ draft, change }: P) {
  const tz = React.useMemo(zones, []);
  const { recovery: rec, freeze: fr, day } = draft;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={box}>
        <Title>The day</Title>
        <Line
          title="Activities needed each day"
          body="Different ones, to keep the SampConnect streak."
        >
          <Num
            label="Activities needed each day"
            value={draft.overallNeeds}
            min={1}
            max={5}
            onChange={(v) => change((c) => void (c.overallNeeds = v))}
          />
        </Line>
        <Line title="Days follow" body="Each person’s own time zone is the fair choice.">
          <select
            aria-label="Time zone"
            className={cn(field, 'max-w-52')}
            value={day.timeZone}
            onChange={(e) => change((c) => void (c.day.timeZone = e.target.value))}
          >
            <option value="person">Each person’s time zone</option>
            {['UTC', ...tz.filter((z) => z !== 'UTC')].map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </Line>
        <Line
          title="Grace after midnight"
          body="Still counts for the day before if that saves a streak."
        >
          <Num
            label="Grace hours"
            value={day.graceHour}
            max={6}
            onChange={(v) => change((c) => void (c.day.graceHour = v))}
          />
          hours
        </Line>
      </div>
      <div className={box}>
        <Title hint="A freeze covers one missed day by itself.">Freezes</Title>
        <Line title="Freezes">
          <Switch
            label="Freezes"
            checked={fr.enabled}
            onChange={(v) => change((c) => void (c.freeze.enabled = v))}
          />
        </Line>
        <Line title="A free one every">
          <Num
            label="Days for a free freeze"
            value={fr.every}
            min={1}
            max={90}
            onChange={(v) => change((c) => void (c.freeze.every = v))}
          />
          days in a row
        </Line>
        <Line title="Most a streak can hold">
          <Num
            label="Most freezes"
            value={fr.max}
            min={1}
            max={10}
            onChange={(v) => change((c) => void (c.freeze.max = v))}
          />
        </Line>
        <Line title="Price">
          <Num
            label="Freeze price"
            value={fr.cost}
            min={1}
            onChange={(v) => change((c) => void (c.freeze.cost = v))}
          />
          SC
        </Line>
      </div>
      <div className={box}>
        <Title hint="The break always stays in the person’s history.">
          Recovery of a lost streak
        </Title>
        <Line title="People can bring a streak back">
          <Switch
            label="Recovery"
            checked={rec.enabled}
            onChange={(v) => change((c) => void (c.recovery.enabled = v))}
          />
        </Line>
        <Line title="How">
          <select
            aria-label="How a streak comes back"
            className={field}
            value={rec.method}
            onChange={(e) =>
              change((c) => void (c.recovery.method = e.target.value as typeof rec.method))
            }
          >
            <option value="activity">Extra activity in one day</option>
            <option value="points">Pay with SampCoins</option>
            <option value="token">Recovery token</option>
            <option value="approval">Approval in this Console</option>
          </select>
        </Line>
        {rec.method === 'activity' ? (
          <Line title="Times in one day">
            <Num
              label="Times in one day"
              value={rec.needs}
              min={1}
              max={10}
              onChange={(v) => change((c) => void (c.recovery.needs = v))}
            />
          </Line>
        ) : null}
        {rec.method === 'points' ? (
          <Line title="Price">
            <Num
              label="Recovery price"
              value={rec.cost}
              min={1}
              onChange={(v) => change((c) => void (c.recovery.cost = v))}
            />
            SC
          </Line>
        ) : null}
        {rec.method === 'token' ? (
          <Line title="A token every" body="People can hold up to 3.">
            <Num
              label="Days for a token"
              value={rec.tokenEvery}
              min={1}
              max={365}
              onChange={(v) => change((c) => void (c.recovery.tokenEvery = v))}
            />
            days in a row
          </Line>
        ) : null}
        <Line title="Possible for">
          <Num
            label="Recovery window"
            value={rec.windowDays}
            min={1}
            max={14}
            onChange={(v) => change((c) => void (c.recovery.windowDays = v))}
          />
          days after the missed day
        </Line>
        <Line title="The same streak again after">
          <Num
            label="Days between recoveries"
            value={rec.cooldownDays}
            max={365}
            onChange={(v) => change((c) => void (c.recovery.cooldownDays = v))}
          />
          days
        </Line>
      </div>
      <div className={box}>
        <Title hint="In Streaks & Rewards → Settings → Your company, for the workspace owner.">
          What a workspace owner may set
        </Title>
        {(
          [
            ['activities', 'Which activities count in their workspace'],
            ['challenges', 'Their own company challenges'],
            ['board', 'The company leaderboard'],
          ] as const
        ).map(([k, t]) => (
          <Line key={k} title={t}>
            <Switch
              label={t}
              checked={draft.company[k]}
              onChange={(v) => change((c) => void (c.company[k] = v))}
            />
          </Line>
        ))}
      </div>
    </div>
  );
}

// ─── ranks ────────────────────────────────────────────────────────────────────

function RanksPane({ draft, change }: P) {
  return (
    <div className={box}>
      <div className="flex items-start justify-between gap-3">
        <Title hint="Days in a row of the SampConnect streak. A title already earned stays as it was. Ranks of Games and Brain Arena, and achievements, are set in MADP.">
          Streak titles
        </Title>
        <Button
          size="sm"
          variant="secondary"
          disabled={draft.ranks.length >= 20}
          onClick={() =>
            change(
              (c) =>
                void c.ranks.push({
                  days: Math.min(3650, Math.max(...c.ranks.map((r) => r.days)) + 100),
                  title: 'New title',
                  description: '',
                  emoji: '⭐',
                  color: '#f59e0b',
                  points: 100,
                }),
            )
          }
        >
          <Plus /> Add title
        </Button>
      </div>
      {draft.ranks.map((r, i) => (
        <div
          key={i}
          className="flex flex-wrap items-center gap-2 border-t border-border py-2 first-of-type:border-0"
        >
          <span
            className="flex size-10 items-center justify-center rounded-full text-xl"
            style={{ background: `${r.color}26` }}
          >
            {r.emoji}
          </span>
          <Num
            label="Days"
            value={r.days}
            min={1}
            max={3650}
            onChange={(v) => change((c) => void (c.ranks[i]!.days = v))}
          />
          <span className="text-meta text-text-muted">days</span>
          <Input
            aria-label="Title"
            className="h-9 w-48"
            value={r.title}
            maxLength={60}
            onChange={(e) => change((c) => void (c.ranks[i]!.title = e.target.value))}
          />
          <Input
            aria-label="Description"
            className="h-9 min-w-40 flex-1"
            value={r.description}
            maxLength={200}
            onChange={(e) => change((c) => void (c.ranks[i]!.description = e.target.value))}
          />
          <Input
            aria-label="Badge"
            className="h-9 w-16 text-center"
            value={r.emoji}
            maxLength={12}
            onChange={(e) => change((c) => void (c.ranks[i]!.emoji = e.target.value))}
          />
          <input
            type="color"
            aria-label="Badge colour"
            value={r.color}
            onChange={(e) => change((c) => void (c.ranks[i]!.color = e.target.value))}
            className="h-9 w-12 rounded-md border border-border bg-surface-sunken p-1"
          />
          <Num
            label="SampCoins"
            value={r.points}
            onChange={(v) => change((c) => void (c.ranks[i]!.points = v))}
          />
          <span className="text-meta text-text-muted">SampCoins</span>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove ${r.title}`}
            disabled={draft.ranks.length <= 1}
            onClick={() => change((c) => void c.ranks.splice(i, 1))}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}

// ─── challenges and events ────────────────────────────────────────────────────

const REPEAT = { day: 'daily', week: 'weekly', month: 'monthly', once: 'one time' };

function ChallengesPane({ draft, change }: P) {
  const [edit, setEdit] = React.useState<Challenge | null>(null);
  return (
    <>
      <div className={box}>
        <div className="flex items-start justify-between gap-3">
          <Title hint="Progress is counted from real activity on the server. Each round pays once.">
            Challenges
          </Title>
          <Button size="sm" variant="secondary" onClick={() => setEdit(newChallenge())}>
            <Plus /> New challenge
          </Button>
        </div>
        {edit ? (
          <ChallengeForm
            value={edit}
            onCancel={() => setEdit(null)}
            onSave={(x) => {
              change((c) => {
                const i = c.challenges.findIndex((y) => y.id === x.id);
                if (i < 0) c.challenges.push(x);
                else c.challenges[i] = x;
              });
              setEdit(null);
            }}
          />
        ) : null}
        <div className="mt-2">
          {draft.challenges.map((x, i) => (
            <div
              key={x.id}
              className="flex flex-wrap items-center gap-3 border-t border-border py-2 first:border-0"
            >
              <span className="text-2xl">{x.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="text-label font-semibold text-text">{x.title}</p>
                <p className="text-meta text-text-muted">
                  {metricLabel(x.metric)}: {x.goal} · {REPEAT[x.repeat]} · {x.level} · {x.points} SC
                  {x.badge ? ' + badge' : ''}
                  {x.from || x.to ? ` · ${x.from ?? 'now'} to ${x.to ?? 'open end'}` : ''}
                </p>
              </div>
              <Badge
                tone={
                  x.status === 'published'
                    ? 'success'
                    : x.status === 'paused'
                      ? 'warning'
                      : 'neutral'
                }
              >
                {{ published: 'Published', paused: 'Paused', draft: 'Draft' }[x.status]}
              </Badge>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  change(
                    (c) =>
                      void (c.challenges[i]!.status =
                        x.status === 'published' ? 'paused' : 'published'),
                  )
                }
              >
                {x.status === 'published' ? 'Pause' : 'Publish'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEdit(x)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Remove ${x.title}`}
                onClick={() => change((c) => void c.challenges.splice(i, 1))}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      </div>
      <div className={box}>
        <div className="flex items-start justify-between gap-3">
          <Title hint="Activity SampCoins are multiplied between two moments.">Bonus events</Title>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              change(
                (c) =>
                  void c.events.push({
                    id: `e-${Date.now().toString(36)}`,
                    title: 'Double SampCoins weekend',
                    multiplierPct: 200,
                    from: new Date().toISOString(),
                    to: new Date(Date.now() + 2 * 86_400_000).toISOString(),
                    enabled: true,
                  }),
              )
            }
          >
            <Plus /> Add event
          </Button>
        </div>
        {!draft.events.length ? <p className="text-meta text-text-muted">No events.</p> : null}
        {draft.events.map((e, i) => (
          <div
            key={e.id}
            className="flex flex-wrap items-center gap-2 border-t border-border py-2 first:border-0"
          >
            <Switch
              label={`${e.title} on`}
              checked={e.enabled}
              onChange={(v) => change((c) => void (c.events[i]!.enabled = v))}
            />
            <Input
              aria-label="Event name"
              className="h-9 w-56"
              maxLength={60}
              value={e.title}
              onChange={(x) => change((c) => void (c.events[i]!.title = x.target.value))}
            />
            <Num
              label="Multiplier percent"
              value={e.multiplierPct}
              min={100}
              max={300}
              onChange={(v) => change((c) => void (c.events[i]!.multiplierPct = v))}
            />
            <span className="text-meta">%</span>
            <When
              label="From"
              value={e.from}
              onChange={(v) => change((c) => void (c.events[i]!.from = v))}
            />
            <span className="text-meta">to</span>
            <When
              label="To"
              value={e.to}
              onChange={(v) => change((c) => void (c.events[i]!.to = v))}
            />
            <Button
              size="sm"
              variant="ghost"
              aria-label="Remove event"
              onClick={() => change((c) => void c.events.splice(i, 1))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
      </div>
    </>
  );
}

/** A moment in the admin's own time (stored in UTC). */
const local = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
function When({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
}) {
  return (
    <input
      type="datetime-local"
      aria-label={label}
      value={value ? local(value) : ''}
      onChange={(e) => e.target.value && onChange(new Date(e.target.value).toISOString())}
      className={field}
    />
  );
}

// ─── notifications ────────────────────────────────────────────────────────────

function MessagesPane({ draft, change }: P) {
  return (
    <div className={box}>
      <Title hint="Quiet hours, mute and each person’s own settings always win. One reminder a day at most.">
        Notifications
      </Title>
      {(Object.keys(ENGAGEMENT_TEXTS) as EngagementText[]).map((k) => {
        const t = draft.texts[k];
        const info = ENGAGEMENT_TEXTS[k];
        return (
          <div key={k} className="border-t border-border py-3 first-of-type:border-0">
            <div className="flex items-center justify-between gap-3">
              <p className="text-label font-semibold text-text">{info.label}</p>
              <Switch
                label={info.label}
                checked={t.enabled}
                onChange={(v) => change((c) => void (c.texts[k].enabled = v))}
              />
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1.6fr]">
              <Input
                aria-label={`${info.label}: title`}
                value={t.title}
                maxLength={80}
                disabled={!t.enabled}
                onChange={(e) => change((c) => void (c.texts[k].title = e.target.value))}
              />
              <Input
                aria-label={`${info.label}: text`}
                value={t.body}
                maxLength={140}
                disabled={!t.enabled}
                onChange={(e) => change((c) => void (c.texts[k].body = e.target.value))}
              />
            </div>
            <p className="mt-1 text-[11px] text-text-muted">
              Filled in for you: {info.vars.map((v) => `{${v}}`).join(' ')}
            </p>
          </div>
        );
      })}
    </div>
  );
}

// ─── protected days ───────────────────────────────────────────────────────────

function ProtectedPane({
  view,
  draft,
  change,
  busy,
  add,
  remove,
}: P & {
  view: EngagementAdminView;
  busy: boolean;
  add: (w: { from: string; to: string; reason: string }) => Promise<boolean>;
  remove: (id: string) => void;
}) {
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [reason, setReason] = React.useState('');
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={box}>
        <Title hint="Days touched by this time never count as missed, for anyone.">
          Protect a time
        </Title>
        <div className="flex flex-wrap items-center gap-2">
          <When label="From" value={from} onChange={setFrom} />
          <span className="text-meta">to</span>
          <When label="To" value={to} onChange={setTo} />
        </div>
        <Input
          className="mt-2"
          aria-label="Reason"
          placeholder="Reason, such as: Planned maintenance"
          maxLength={120}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <Button
          className="mt-3"
          disabled={busy || !from || !to || reason.trim().length < 3}
          onClick={async () => {
            if (await add({ from, to, reason: reason.trim() })) {
              setFrom('');
              setTo('');
              setReason('');
            }
          }}
        >
          <ShieldCheck /> Protect
        </Button>
        <div className="mt-4 border-t border-border pt-3">
          <Line
            title="Protect outages automatically"
            body="The server notices when it was down, before any streak is judged."
          >
            <Switch
              label="Protect outages automatically"
              checked={draft.protection.auto}
              onChange={(v) => change((c) => void (c.protection.auto = v))}
            />
          </Line>
          <Line title="When it was down for at least">
            <Num
              label="Minutes down"
              value={draft.protection.minMinutes}
              min={15}
              max={1440}
              onChange={(v) => change((c) => void (c.protection.minMinutes = v))}
            />
            minutes of a day
          </Line>
        </div>
      </div>
      <div className={box}>
        <Title>Protected so far</Title>
        {!view.protected.length ? <p className="text-meta text-text-muted">Nothing yet.</p> : null}
        {view.protected.map((w) => (
          <div
            key={w.id}
            className="flex items-center gap-3 border-t border-border py-2 first-of-type:border-0"
          >
            <CalendarClock className="size-4 shrink-0 text-text-muted" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-label font-semibold text-text">{w.reason}</p>
              <p className="text-meta text-text-muted">
                {new Date(w.from).toLocaleString()} to {new Date(w.to).toLocaleString()}
              </p>
            </div>
            {w.auto ? <Badge tone="neutral">Automatic</Badge> : null}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              aria-label={`Remove ${w.reason}`}
              onClick={() => remove(w.id)}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── people ───────────────────────────────────────────────────────────────────

function PeoplePane({
  req,
  online,
}: {
  req: <T>(method: string, path?: string, body?: unknown) => Promise<T>;
  online: boolean;
}) {
  const { toast } = useToast();
  const [q, setQ] = React.useState('');
  const [rows, setRows] = React.useState<EngagementPersonRow[] | null>(null);
  const [person, setPerson] = React.useState<EngagementPersonReport | null>(null);
  React.useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      req<EngagementPersonRow[]>('GET', `/people?q=${encodeURIComponent(q.trim())}`)
        .then((r) => live && setRows(r))
        .catch((e) => live && toast({ tone: 'danger', title: errorText(e) }));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, req, toast]);
  const open = async (r: EngagementPersonRow) => {
    try {
      setPerson(await req('GET', `/people/${r.tenantId}/${r.userId}`));
    } catch (e) {
      toast({ tone: 'danger', title: errorText(e) });
    }
  };
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.3fr]">
      <div className={box}>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 size-4 text-text-muted" />
          <Input
            className="h-9 pl-9"
            placeholder="Find a person by name, email or @handle"
            aria-label="Find a person"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <p className="mt-3 text-label font-bold text-text">{q.trim() ? 'Found' : 'Needs a look'}</p>
        {rows && !rows.length ? (
          <p className="mt-1 text-meta text-text-muted">
            {q.trim() ? 'Nobody with streaks matches.' : 'Nothing unusual in the last 7 days.'}
          </p>
        ) : null}
        {rows?.map((r) => (
          <button
            key={`${r.tenantId}:${r.userId}`}
            type="button"
            onClick={() => void open(r)}
            className={cn(
              'mt-1 flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-surface-raised',
              person?.userId === r.userId && 'bg-surface-raised',
            )}
          >
            <Avatar name={r.name} who={r.userId} src={avatarUrl(r.avatarUrl)} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label font-semibold text-text">{r.name}</span>
              <span className="block truncate text-meta text-text-muted">
                {r.flags.length ? r.flags.join(' · ') : r.detail}
              </span>
            </span>
            {r.suspended ? <Badge tone="warning">Paused</Badge> : null}
            <span className="text-label font-bold tabular-nums text-text">🔥 {r.streak}</span>
          </button>
        ))}
      </div>
      {person ? (
        <PersonCard
          key={`${person.tenantId}:${person.userId}`}
          person={person}
          online={online}
          send={async (what, body) => {
            try {
              setPerson(
                await req('POST', `/people/${person.tenantId}/${person.userId}/${what}`, body),
              );
              toast({ tone: 'success', title: 'Saved and written to the audit log' });
              return true;
            } catch (e) {
              toast({ tone: 'danger', title: errorText(e) });
              return false;
            }
          }}
        />
      ) : (
        <div className={cn(box, 'text-center text-meta text-text-muted')}>
          Pick a person to see their streaks, activity and history, or to put a mistake right.
        </div>
      )}
    </div>
  );
}

function PersonCard({
  person: p,
  online,
  send,
}: {
  person: EngagementPersonReport;
  online: boolean;
  send: (what: 'correct' | 'suspend', body: unknown) => Promise<boolean>;
}) {
  const [streak, setStreak] = React.useState('overall');
  const [days, setDays] = React.useState('');
  const [points, setPoints] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const ok = online && !busy && reason.trim().length >= 5;
  const run = async (what: 'correct' | 'suspend', body: object) => {
    setBusy(true);
    if (await send(what, { ...body, reason: reason.trim() })) {
      setDays('');
      setPoints('');
      setReason('');
    }
    setBusy(false);
  };
  const most = Math.max(1, ...p.days.map((d) => d.actions));
  return (
    <div className={cn(box, 'flex flex-col gap-4')} data-testid="engagement-person">
      <div className="flex items-center gap-3">
        <Avatar name={p.name} who={p.userId} src={avatarUrl(p.avatarUrl)} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-title font-bold text-text">{p.name}</p>
          <p className="truncate text-meta text-text-muted">{p.detail}</p>
        </div>
        <div className="text-right text-meta text-text-muted">
          <p>
            Level {p.level} · {p.points.toLocaleString()} SC
          </p>
          <p>{p.badges} badges</p>
        </div>
      </div>
      {p.suspended ? (
        <p className="rounded-xl bg-warning/15 px-3 py-2 text-meta text-text">
          Rewards paused since {new Date(p.suspended.at).toLocaleString()}: {p.suspended.reason}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {p.streaks.map((s) => (
          <span
            key={s.streak}
            className="rounded-xl bg-surface-raised px-3 py-1.5 text-meta text-text"
            title={s.title}
          >
            {s.emoji} <b>{s.current}</b> <span className="text-text-muted">best {s.longest}</span>
          </span>
        ))}
      </div>
      <div>
        <p className="mb-1 text-label font-bold text-text">Counted actions, last days</p>
        <div className="flex h-16 items-end gap-1">
          {[...p.days].reverse().map((d) => (
            <span
              key={d.day}
              title={`${d.day}: ${d.actions} actions, ${d.xp} SC`}
              className="min-w-1 flex-1 rounded-t bg-accent"
              style={{ height: `${Math.max(4, (d.actions / most) * 100)}%` }}
            />
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-border p-3">
        <p className="text-label font-bold text-text">Put something right</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            className={field}
            aria-label="Streak"
            value={streak}
            onChange={(e) => setStreak(e.target.value)}
          >
            {(p.streaks.length ? p.streaks.map((s) => s.streak) : (['overall'] as const)).map(
              (s) => (
                <option key={s} value={s}>
                  {streakInfo(s).title}
                </option>
              ),
            )}
          </select>
          <Input
            className="h-9 w-28"
            inputMode="numeric"
            placeholder="Right length"
            aria-label="Right length in days"
            value={days}
            onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))}
          />
          <Input
            className="h-9 w-32"
            placeholder="SampCoins + or −"
            aria-label="SampCoins to add or take"
            value={points}
            onChange={(e) => setPoints(e.target.value.replace(/[^\d-]/g, ''))}
          />
        </div>
        <Input
          className="mt-2"
          placeholder="Reason (the person sees it in their history)"
          aria-label="Reason"
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={!ok || (!days && !Number(points))}
            onClick={() =>
              void run('correct', {
                ...(days ? { streak: { id: streak, current: Number(days) } } : {}),
                ...(Number(points) ? { points: Number(points) } : {}),
              })
            }
          >
            Correct
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!ok}
            onClick={() => void run('suspend', { suspended: !p.suspended })}
          >
            {p.suspended ? 'Allow rewards again' : 'Pause rewards'}
          </Button>
        </div>
      </div>
      <div>
        <p className="mb-1 text-label font-bold text-text">History</p>
        <div className="max-h-64 overflow-y-auto">
          {p.history.events.map((e) => (
            <div key={e.id} className="flex gap-3 border-t border-border py-1.5 first:border-0">
              <span className="w-24 shrink-0 text-meta text-text-muted">{e.day}</span>
              <span className="text-meta text-text">
                <b className="capitalize">{e.type}</b> {e.title}, {e.length} days. {e.detail}
              </span>
            </div>
          ))}
          {!p.history.events.length ? (
            <p className="text-meta text-text-muted">Nothing yet.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
