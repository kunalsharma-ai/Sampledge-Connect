'use client';
import * as React from 'react';
import { Download } from 'lucide-react';
import {
  PERF_CATEGORIES,
  PERF_CATEGORY_INFO,
  PERF_LEVELS,
  PERF_LEVEL_INFO,
  PERF_MODES,
  PERF_MODE_LABELS,
  type BrainPerfMe,
  type BrainPerfSettings,
  type LevelRule,
} from '@sampledge/contracts';
import { Button, StateView, Switch, useToast } from '@sampledge/ui';
import { useBrainPerfApi, useBrainPerfLive } from '@/lib/brain-performance';
import { Section } from './parts';

/**
 * 8. Administrator controls: owner edits the rules (versioned + audited); the owner and people
 * with organization analytics read aggregate reports and export them. Points per game are the
 * console's Game rewards and stay there (one wallet).
 */
export function PerfAdmin({ me }: { me: BrainPerfMe }) {
  return (
    <div className="flex flex-col gap-8">
      {me.canManage ? <Rules /> : null}
      {me.canReport ? <Reports /> : null}
    </div>
  );
}

const input = 'h-9 w-24 rounded-lg border border-border bg-surface px-2 text-label tabular-nums';

function Rules() {
  const api = useBrainPerfApi();
  const { toast } = useToast();
  const { data, error, reload } = useBrainPerfLive(api.settings);
  const [draft, setDraft] = React.useState<BrainPerfSettings | null>(null);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (data) setDraft(structuredClone(data.settings));
  }, [data]);
  if (error)
    return (
      <StateView
        state="error"
        title="Couldn't load the rules"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void reload()}>
            Try again
          </Button>
        }
      />
    );
  if (!data || !draft) return <StateView state="loading" title="Loading rules…" />;
  const set = <K extends keyof BrainPerfSettings>(k: K, v: BrainPerfSettings[K]) =>
    setDraft({ ...draft, [k]: v });
  const setLevel = (l: (typeof PERF_LEVELS)[number], k: keyof LevelRule, v: number) =>
    setDraft({ ...draft, levels: { ...draft.levels, [l]: { ...draft.levels[l], [k]: v } } });
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);
  return (
    <Section
      title="Rules"
      subtitle={`Version ${data.version} · every change is saved as a new version and audited`}
      testId="bp-rules"
      right={
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDraft(structuredClone(data.defaults))}
          >
            Reset to defaults
          </Button>
          <Button
            size="sm"
            disabled={!dirty}
            loading={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await api.saveSettings(draft);
                toast({ title: 'Rules saved', tone: 'success' });
                void reload();
              } catch (e) {
                toast({ title: (e as Error).message, tone: 'danger' });
              } finally {
                setSaving(false);
              }
            }}
          >
            Save rules
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Tracking and privacy">
          <div className="flex items-start justify-between gap-3">
            <div className="text-label">
              <div className="font-semibold">Intelligence tracking</div>
              <div className="text-meta text-text-muted">
                Off pauses scoring; games played while it&apos;s off never count.
              </div>
            </div>
            <Switch
              checked={draft.enabled}
              onChange={(v) => set('enabled', v)}
              label="Intelligence tracking"
            />
          </div>
          <Row label="Widest leaderboard people may join">
            <select
              className="h-9 rounded-lg border border-border bg-surface px-2 text-label"
              value={draft.leaderboard}
              onChange={(e) => set('leaderboard', e.target.value as never)}
            >
              <option value="off">Off (no leaderboards)</option>
              <option value="team">Teams</option>
              <option value="department">Departments</option>
              <option value="org">Whole organization</option>
            </select>
          </Row>
          <Row label="Managers with organization analytics see">
            <select
              className="h-9 rounded-lg border border-border bg-surface px-2 text-label"
              value={draft.managerView}
              onChange={(e) => set('managerView', e.target.value as never)}
            >
              <option value="none">Nothing beyond their own</option>
              <option value="aggregate">Aggregates only</option>
              <option value="team">Aggregates + opted-in people</option>
            </select>
          </Row>
          <Row label="Smallest group in a report">
            <input
              type="number"
              min={3}
              max={50}
              className={input}
              value={draft.minGroupSize}
              onChange={(e) => set('minGroupSize', Number(e.target.value))}
            />
          </Row>
          <p className="text-meta text-text-muted">
            People are private until they opt in. Nobody can edit a score, ranking or achievement.
          </p>
        </Card>
        <Card title="Scoring">
          <Row
            label={`Accuracy vs pace: ${draft.accuracyWeight}% / ${100 - draft.accuracyWeight}%`}
          >
            <input
              type="range"
              min={40}
              max={90}
              value={draft.accuracyWeight}
              onChange={(e) => set('accuracyWeight', Number(e.target.value))}
              aria-label="Accuracy weight"
            />
          </Row>
          <Row label="Days of play that count">
            <input
              type="number"
              min={14}
              max={365}
              className={input}
              value={draft.windowDays}
              onChange={(e) => set('windowDays', Number(e.target.value))}
            />
          </Row>
          <Row label="Games per category that count">
            <input
              type="number"
              min={5}
              max={100}
              className={input}
              value={draft.runsPerCategory}
              onChange={(e) => set('runsPerCategory', Number(e.target.value))}
            />
          </Row>
          <p className="text-meta text-text-muted">
            SampCoins per game and difficulty, daily challenges and weekly competitions are set in
            Games → Game rewards and Missions, so there is one rewards wallet.
          </p>
        </Card>
        <Card title="Timers (seconds, 0 = unlimited)">
          <div className="grid grid-cols-4 gap-2">
            {PERF_MODES.map((m) => (
              <label key={m} className="flex flex-col gap-1 text-meta">
                {PERF_MODE_LABELS[m]}
                <input
                  type="number"
                  min={0}
                  max={3600}
                  className={input}
                  value={draft.timers[m]}
                  onChange={(e) => set('timers', { ...draft.timers, [m]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <p className="text-meta text-text-muted">
            Presets: Easy 120, Medium 90, Hard 60, Impossible 30. Per-game overrides:{' '}
            {Object.keys(draft.gameTimers).length || 'none'}.
          </p>
        </Card>
        <Card title="Recent form (all thresholds must be met)">
          <div className="overflow-x-auto">
            <table className="w-full text-meta">
              <thead className="text-text-muted">
                <tr className="text-left">
                  <th>Form</th>
                  <th>Index</th>
                  <th>Games</th>
                  <th>SampCoins</th>
                  <th>Categories</th>
                </tr>
              </thead>
              <tbody>
                {PERF_LEVELS.slice(1).map((l) => (
                  <tr key={l}>
                    <td className="whitespace-nowrap pr-2">
                      {PERF_LEVEL_INFO[l].badge}{' '}
                      {l === 'genius' ? 'Genius-Level' : PERF_LEVEL_INFO[l].label}
                    </td>
                    {(['minIndex', 'minRuns', 'minPoints', 'minCategories'] as const).map((k) => (
                      <td key={k} className="py-0.5 pr-1">
                        <input
                          type="number"
                          aria-label={`${l} ${k}`}
                          className="h-8 w-20 rounded-md border border-border bg-surface px-1.5 tabular-nums"
                          value={draft.levels[l][k]}
                          onChange={(e) => setLevel(l, k, Number(e.target.value))}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </Section>
  );
}

function Reports() {
  const api = useBrainPerfApi();
  const { toast } = useToast();
  const { data, error } = useBrainPerfLive(api.report);
  if (error)
    return <StateView state="error" title="Couldn't load the report" description={error} />;
  if (!data) return <StateView state="loading" title="Loading report…" />;
  const rows = [data.overall, ...data.departments].filter((r) => r != null);
  return (
    <Section
      title="Aggregate performance report"
      subtitle={`${data.participation.playing} of ${data.participation.active} people have played · groups under ${data.minGroupSize} are folded together`}
      testId="bp-report"
      right={
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            api.exportReport().catch((e) => toast({ title: (e as Error).message, tone: 'danger' }))
          }
        >
          <Download className="size-4" /> Export CSV
        </Button>
      }
    >
      {rows.length ? (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <table className="w-full text-label">
            <thead className="text-meta text-text-muted">
              <tr className="text-left">
                <th className="p-3">Group</th>
                <th className="p-3 text-right">People</th>
                <th className="p-3 text-right">Avg index</th>
                {PERF_CATEGORIES.map((c) => (
                  <th key={c} className="p-3 text-right" title={PERF_CATEGORY_INFO[c].label}>
                    {PERF_CATEGORY_INFO[c].emoji}
                  </th>
                ))}
                <th className="p-3 text-right">Games</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} className="border-t border-border">
                  <td className="p-3 font-semibold">{r.name}</td>
                  <td className="p-3 text-right tabular-nums">{r.people}</td>
                  <td className="p-3 text-right font-bold tabular-nums">{r.avgIndex ?? '–'}</td>
                  {PERF_CATEGORIES.map((c) => (
                    <td key={c} className="p-3 text-right tabular-nums">
                      {r.categories[c] ?? '–'}
                    </td>
                  ))}
                  <td className="p-3 text-right tabular-nums">{r.games}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <StateView
          state="empty"
          title="Not enough people yet"
          description={`Reports appear once at least ${data.minGroupSize} people have played, so nobody can be singled out.`}
        />
      )}
      {data.individuals.length ? (
        <p className="text-meta text-text-muted">
          Opted-in people ({data.individuals.length}):{' '}
          {data.individuals
            .slice(0, 20)
            .map((p) => `${p.name} ${p.index ?? '–'}`)
            .join(' · ')}
        </p>
      ) : null}
      <p className="text-meta text-warning">{data.disclaimer}</p>
    </Section>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <h3 className="text-label font-bold">{title}</h3>
      {children}
    </div>
  );
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-wrap items-center justify-between gap-2 text-label">
      <span>{label}</span>
      {children}
    </label>
  );
}
