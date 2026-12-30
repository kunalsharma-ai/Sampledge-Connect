'use client';
import * as React from 'react';
import {
  BRAIN_LEVELS,
  COGNITIVE_SKILL_INFO,
  brainGame,
  type BrainProgress,
  type PerformanceOverview,
  type PlayWeek,
} from '@sampledge/contracts';
import { PersonLink, StateView, Avatar, cn } from '@sampledge/ui';
import { useBrainPerfApi, useBrainPerfLive } from '@/lib/brain-performance';
import { avatarUrl } from '../../workspace/helpers';
import { Section, Stat, useCountUp } from './parts';
import './performance.css';

const num = (v: number) => v.toLocaleString('en');

/** The ten challenge levels as a path, with the way to the next one. */
export function LevelLadder({ progress }: { progress: BrainProgress }) {
  const { level } = progress;
  const here = BRAIN_LEVELS[level.level - 1]!;
  const next = level.next ? BRAIN_LEVELS[level.next - 1]! : null;
  const pct = Math.round(level.progress * 100);
  return (
    <div
      className="relative rounded-2xl border border-border bg-surface/70 p-4 backdrop-blur"
      data-testid="bp-levels"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-label font-semibold">
          {next ? (
            <>
              Next: {next.badge} {next.label}
            </>
          ) : (
            'Top level reached'
          )}
        </div>
        <div className="text-meta text-text-muted">
          {level.needs.length ? level.needs.join(' · ') : `${num(progress.xp)} Brain XP`}
        </div>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-label={next ? `Progress to ${next.label}` : 'Progress'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div
          className="bp-bar h-full rounded-full"
          style={{
            width: `${pct}%`,
            background: `linear-gradient(90deg, ${here.colors[0]}, ${(next ?? here).colors[1]})`,
          }}
        />
      </div>
      <ol className="mt-4 grid grid-cols-5 gap-x-1 gap-y-3 md:grid-cols-10">
        {BRAIN_LEVELS.map((l) => (
          <li
            key={l.id}
            className="flex flex-col items-center gap-1 text-center"
            aria-current={l.n === here.n ? 'step' : undefined}
            title={`${l.label}: ${num(l.minXp)} Brain XP${l.minSkills ? ` and ${l.minSkills} skill${l.minSkills === 1 ? '' : 's'} tried` : ''}`}
          >
            <span
              className={cn(
                'grid size-10 place-items-center rounded-full text-lg',
                l.n > here.n ? 'opacity-40 grayscale' : 'shadow-md',
                l.n === here.n && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
              )}
              style={{ background: `linear-gradient(135deg, ${l.colors[0]}, ${l.colors[1]})` }}
              aria-hidden
            >
              {l.badge}
            </span>
            <span
              className={cn(
                'text-[10px] leading-tight md:text-[11px]',
                l.n === here.n ? 'font-bold' : 'text-text-muted',
              )}
            >
              {l.label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The eight cognitive skill scores. */
export function SkillGrid({
  progress,
  onGame,
}: {
  progress: BrainProgress;
  onGame?: (id: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="bp-skills">
      {progress.skills.map((s, i) => {
        const info = COGNITIVE_SKILL_INFO[s.skill];
        const value = s.score == null ? null : Math.round(s.score);
        return (
          <div
            key={s.skill}
            className="bp-card flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4"
            style={{ animationDelay: `${i * 50}ms`, ['--bp-a' as string]: info.colors[0] }}
            data-testid={`bp-skill-${s.skill}`}
          >
            <div className="flex items-center gap-2">
              <span className="text-xl" aria-hidden>
                {info.emoji}
              </span>
              <span className="min-w-0 flex-1 truncate text-label font-bold">{info.label}</span>
              <span className="text-title font-extrabold tabular-nums">{value ?? '–'}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-border" aria-hidden>
              <div
                className="bp-bar h-full rounded-full"
                style={{
                  width: `${value ?? 0}%`,
                  background: `linear-gradient(90deg, ${info.colors[0]}, ${info.colors[1]})`,
                }}
              />
            </div>
            <p className="text-meta text-text-muted">{info.about}</p>
            <div className="mt-auto flex items-center justify-between gap-2 text-meta">
              <span className="text-text-muted">
                {s.score == null
                  ? 'Not played yet'
                  : `${s.runs} game${s.runs === 1 ? '' : 's'}${
                      s.provisional
                        ? ' · early estimate'
                        : s.change
                          ? ` · ${s.change > 0 ? '▲' : '▼'} ${Math.abs(s.change)}`
                          : ''
                    }`}
              </span>
              {onGame ? (
                <button
                  type="button"
                  onClick={() => onGame(info.practice)}
                  className="rounded-full bg-surface-raised px-3 py-1 font-semibold hover:bg-accent hover:text-accent-fg"
                  aria-label={`Practise ${info.label}`}
                >
                  Practise
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const DAY = { day: 'numeric', month: 'short', timeZone: 'UTC' } as const;
const weekLabel = (w: PlayWeek) => new Date(w.from).toLocaleDateString('en-GB', DAY);

/** Games finished per week: arena games and other games stacked. */
function WeeklyChart({ weeks }: { weeks: PlayWeek[] }) {
  const max = Math.max(4, ...weeks.map((w) => w.games));
  const last = weeks[weeks.length - 1]!;
  return (
    <figure>
      <div
        className="flex h-40 items-end gap-2"
        role="img"
        aria-label={weeks.map((w) => `Week of ${weekLabel(w)}: ${w.games} games`).join(', ')}
      >
        {weeks.map((w) => (
          <div
            key={w.from}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
            title={`Week of ${weekLabel(w)}: ${w.games} games (${w.brain} in Brain Arena), ${w.minutes} min, ${w.points} points`}
          >
            <span className="text-meta font-semibold tabular-nums">{w.games || ''}</span>
            <div
              className="flex w-full max-w-10 flex-col gap-0.5"
              style={{ height: `${(w.games / max) * 100}%` }}
            >
              {w.games > w.brain ? (
                <div className="rounded-t-md bg-accent" style={{ flex: w.games - w.brain }} />
              ) : null}
              {w.brain ? (
                <div
                  className={cn('bg-[#D946EF]', w.games === w.brain && 'rounded-t-md')}
                  style={{ flex: w.brain }}
                />
              ) : null}
            </div>
            <span className="whitespace-nowrap text-[10px] text-text-muted">{weekLabel(w)}</span>
          </div>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-text-muted">
        <span className="flex items-center gap-1.5">
          <i className="size-2.5 rounded-sm bg-accent" aria-hidden /> Games
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-2.5 rounded-sm bg-[#D946EF]" aria-hidden /> Brain Arena
        </span>
        <span>
          This week: {last.minutes} min · {num(last.points)} points
        </span>
      </figcaption>
    </figure>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h3 className="mb-3 text-label font-bold">{title}</h3>
      {children}
    </section>
  );
}

const time = (ms: number) =>
  ms < 60_000
    ? `${(ms / 1000).toFixed(1)} s`
    : `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;

/**
 * Gaming & Brain Performance Dashboard (docs/brain-performance.md → Dashboard): every finished
 * game plus the arena's levels and skills. Own numbers only, all from verified results.
 */
export function PerformanceDashboard() {
  const api = useBrainPerfApi();
  const { data: d, error, reload } = useBrainPerfLive<PerformanceOverview>(api.overview);
  const xp = useCountUp(d?.progress.xp ?? null, 900);
  if (error && !d)
    return (
      <StateView
        state="error"
        title="Couldn’t load your performance"
        description={error}
        action={
          <button type="button" className="font-semibold text-accent" onClick={reload}>
            Try again
          </button>
        }
      />
    );
  if (!d) return <StateView state="loading" title="Loading your performance…" />;
  const p = d.progress;
  const level = BRAIN_LEVELS[p.level.level - 1]!;
  const best = p.strongest ? COGNITIVE_SKILL_INFO[p.strongest] : null;
  return (
    <div className="flex flex-col gap-5" data-testid="performance-dashboard">
      <section
        className="bp-hero rounded-[2rem] border border-border p-5 md:p-7"
        style={{ ['--bp-a' as string]: level.colors[0], ['--bp-b' as string]: level.colors[1] }}
      >
        <div className="relative flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-4">
            <span
              className="grid size-20 shrink-0 place-items-center rounded-3xl text-4xl shadow-lg"
              style={{
                background: `linear-gradient(135deg, ${level.colors[0]}, ${level.colors[1]})`,
              }}
              aria-hidden
            >
              {level.badge}
            </span>
            <div className="min-w-0">
              <h2 className="text-label font-semibold text-text-muted">
                Gaming &amp; Brain Performance
              </h2>
              <div className="text-headline font-black" data-testid="pd-level">
                {level.label}
              </div>
              <div className="text-label text-text-muted">
                Level {level.n} of {BRAIN_LEVELS.length} ·{' '}
                <b className="tabular-nums text-text" data-testid="pd-xp">
                  {num(Math.round(xp))}
                </b>{' '}
                Brain XP
                {p.xpToday ? ` · +${p.xpToday} today` : ''}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              icon="🎮"
              label="Games played"
              value={num(d.totals.games)}
              hint={`${num(d.totals.brainGames)} in Brain Arena`}
            />
            <Stat
              icon="⏱️"
              label="Gaming hours"
              value={d.totals.hours}
              hint={`${num(d.totals.wins)} wins`}
            />
            <Stat
              icon="⭐"
              label="Best skill"
              value={
                <span className="text-body">{best ? `${best.emoji} ${best.label}` : '–'}</span>
              }
              hint={
                best
                  ? p.skills.find((s) => s.skill === p.strongest)?.provisional
                    ? 'Early estimate'
                    : undefined
                  : 'Play a Brain Arena game'
              }
            />
            <Stat
              icon="🏅"
              label="Achievements"
              value={d.totals.achievements}
              hint={p.bestStreak ? `Best run ${p.bestStreak} in a row` : undefined}
            />
          </div>
          <LevelLadder progress={p} />
        </div>
      </section>

      <Section title="Skill scores" subtitle="From your recent Brain Arena games, 0 to 100">
        <SkillGrid progress={p} />
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Games per week">
          <WeeklyChart weeks={d.weekly} />
        </Panel>
        <Panel title="Areas to improve">
          <ul className="flex flex-col gap-3">
            {p.improve.map((x) => {
              const info = COGNITIVE_SKILL_INFO[x.skill];
              return (
                <li key={x.skill} className="flex items-center gap-3">
                  <span
                    className="grid size-10 shrink-0 place-items-center rounded-xl text-lg"
                    style={{
                      background: `linear-gradient(135deg, ${info.colors[0]}, ${info.colors[1]})`,
                    }}
                    aria-hidden
                  >
                    {info.emoji}
                  </span>
                  <div className="min-w-0">
                    <div className="text-label font-bold">{info.label}</div>
                    <div className="text-meta text-text-muted">
                      {x.why}. Try {brainGame(x.game)?.title} in Brain Arena.
                    </div>
                  </div>
                </li>
              );
            })}
            {p.improve.length ? null : (
              <li className="text-meta text-text-muted">Every skill is in great shape.</li>
            )}
          </ul>
        </Panel>
        <Panel title="Personal records">
          {d.records.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {d.records.map((r) => (
                <li key={r.game} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-label font-semibold">{r.title}</div>
                    <div className="text-meta text-text-muted">
                      {r.played} played · {r.wins} won
                      {r.fastestMs ? ` · fastest win ${time(r.fastestMs)}` : ''}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-label font-bold tabular-nums">{num(r.bestScore)}</div>
                    <div className="text-meta text-text-muted">best score</div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-meta text-text-muted">Finish a game to set your first record.</p>
          )}
        </Panel>
        <Panel
          title={
            d.people.kind === 'friends' ? 'Friends this month' : 'You and colleagues this month'
          }
        >
          {d.people.rows.length ? (
            <ol className="flex flex-col gap-1">
              {d.people.rows.map((r) => (
                <li
                  key={r.userId}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-2 py-1.5',
                    r.me && 'bg-accent/10',
                  )}
                >
                  <span className="w-6 text-center text-label font-bold tabular-nums">
                    {r.rank}
                  </span>
                  <Avatar name={r.name} who={r.userId} src={avatarUrl(r.avatarUrl)} size="sm" />
                  <PersonLink
                    as="span"
                    userId={r.me ? null : r.userId}
                    name={r.me ? `${r.name} (you)` : r.name}
                    className="min-w-0 flex-1 truncate text-label font-semibold"
                  />
                  <span className="text-label font-bold tabular-nums">{num(r.points)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-meta text-text-muted">Nobody has points this month yet.</p>
          )}
        </Panel>
      </div>
      {d.achievements.length ? (
        <Panel title="Latest achievements">
          <ul className="flex flex-wrap gap-2">
            {d.achievements.map((a) => (
              <li
                key={a.id}
                className="rounded-full bg-surface-raised px-3 py-1.5 text-label font-semibold"
              >
                <span aria-hidden>{a.emoji}</span> {a.title}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      <p className="text-center text-meta text-text-subtle">{p.note}</p>
    </div>
  );
}
