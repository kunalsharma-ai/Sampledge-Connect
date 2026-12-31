'use client';
import { PointsNote } from '../rewards/policy';
import * as React from 'react';
import { Lock, Pencil, Share2 } from 'lucide-react';
import {
  BALANCE_AREAS,
  FUTURE_HORIZONS,
  GARDEN_STAGES,
  JOURNEY_BADGES,
  JOURNEY_FRAMES,
  futureDate,
  gardenOf,
  journeyLevel,
  journeyTitle,
  journeyXpFor,
  neglectedAreas,
  type BalanceCheck,
  type FutureHorizon,
  type GardenPlant,
  type JourneySection,
  type JourneyWrapped,
  type ShareKind,
} from '@sampledge/contracts';
import { Button, cn, useToast } from '@sampledge/ui';
import { dayText } from '@/lib/calendy';
import { useJourneyData, type Journey } from '@/lib/journey';
import { minutesText } from './focus';
import { FramedFace } from './overview';
import {
  Bar,
  Card,
  Chips,
  Columns,
  Empty,
  Field,
  JButton,
  JDialog,
  Page,
  Ring,
  Select,
  Tile,
  Waiting,
  fieldClass,
  flip,
  plural,
  shortDay,
} from './ui';

type Go = (to: JourneySection, start?: { make?: boolean; id?: string }) => void;
type Share = (kind: ShareKind, ref: string, title: string) => void;

// ─── growth garden ───────────────────────────────────────────────────────────

/** A plant in its habit's colour, drawn from its stage. */
export function Plant({ p, size = 120 }: { p: GardenPlant; size?: number }) {
  const id = React.useId();
  const st = p.stage;
  const tall = [0, 14, 28, 42, 54, 60, 70, 82][st]!;
  const top = 104 - tall;
  const leaf = p.growing ? '#22a35a' : '#5f9a76';
  const flowers =
    st >= 5
      ? st === 5
        ? [[60, top]]
        : st === 6
          ? [
              [44, 46],
              [60, 34],
              [77, 47],
              [54, 58],
              [70, 60],
            ]
          : [
              [38, 48],
              [52, 32],
              [68, 27],
              [82, 44],
              [46, 62],
              [62, 48],
              [76, 62],
            ]
      : [];
  const flower = (x: number, y: number, r: number, k: number) => (
    <g key={k} transform={`translate(${x} ${y})`}>
      {p.species === 'tulip' ? (
        <path
          d={`M${-r} ${-r}q${r / 2} ${r / 2} ${r} 0q${r / 2} ${r / 2} ${r} 0v${r}q0 ${r} ${-r} ${r}t${-r} ${-r}z`}
          fill={p.color}
        />
      ) : p.species === 'lavender' ? (
        [0, 1, 2, 3].map((i) => (
          <ellipse
            key={i}
            cx={i % 2 ? 2 : -2}
            cy={r - i * r * 0.7}
            rx={r * 0.55}
            ry={r * 0.42}
            fill={p.color}
          />
        ))
      ) : (
        <>
          {Array.from(
            { length: p.species === 'sunflower' ? 10 : p.species === 'rose' ? 5 : 7 },
            (_, i, a = 360 / (p.species === 'sunflower' ? 10 : p.species === 'rose' ? 5 : 7)) => (
              <ellipse
                key={i}
                cy={-r * 0.75}
                rx={r * (p.species === 'rose' ? 0.6 : 0.34)}
                ry={r * 0.62}
                fill={p.color}
                transform={`rotate(${i * a})`}
              />
            ),
          )}
          <circle r={r * 0.42} fill={p.species === 'sunflower' ? '#7c4a1e' : '#fde68a'} />
        </>
      )}
    </g>
  );
  return (
    <svg viewBox="0 0 120 130" width={size} height={(size * 130) / 120} aria-hidden>
      <defs>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#d98a5a" />
          <stop offset=".45" stopColor="#c46f41" />
          <stop offset="1" stopColor="#8f4824" />
        </linearGradient>
        <radialGradient id={`${id}l`} cx=".35" cy=".28">
          <stop stopColor="#a7e3a1" />
          <stop offset="1" stopColor={leaf} />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="125" rx="32" ry="4" fill="#000" opacity=".12" />
      <g className={p.growing ? 'jy-sway' : undefined}>
        {st === 0 ? (
          <ellipse cx="60" cy="101" rx="6" ry="4.5" fill="#8a5a2b" />
        ) : (
          <>
            <path
              d={`M60 106Q${st > 5 ? 60 : 56} ${(106 + top) / 2} 60 ${top}`}
              stroke={st > 5 ? '#8a5a2b' : leaf}
              strokeWidth={st > 5 ? 7 : 3.5}
              fill="none"
              strokeLinecap="round"
            />
            {st < 6
              ? Array.from({ length: Math.min(6, st + 1) }, (_, i) => {
                  const y = 102 - ((i + 1) * tall) / (st + 2);
                  const side = i % 2 ? 1 : -1;
                  return (
                    <ellipse
                      key={i}
                      cx={60 + side * 11}
                      cy={y}
                      rx="12"
                      ry="5"
                      fill={`url(#${id}l)`}
                      transform={`rotate(${side * -24} ${60 + side * 11} ${y})`}
                    />
                  );
                })
              : [
                  [42, 52, 19],
                  [60, 38, 23],
                  [79, 51, 19],
                  [60, 56, 21],
                  ...(st > 6
                    ? [
                        [34, 60, 14],
                        [87, 60, 14],
                      ]
                    : []),
                ].map(([x, y, r], i) => (
                  <circle key={i} cx={x} cy={y} r={r} fill={`url(#${id}l)`} />
                ))}
            {st === 4 ? <ellipse cx="60" cy={top - 2} rx="6" ry="8" fill={p.color} /> : null}
          </>
        )}
        {flowers.map(([x, y], i) => flower(x!, y!, st === 5 ? 13 : 7, i))}
      </g>
      <path d="M38 104h44l-5 21H43z" fill={`url(#${id}p)`} />
      <rect x="35" y="100" width="50" height="7" rx="3" fill={`url(#${id}p)`} />
    </svg>
  );
}
export function GardenPage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const plants = gardenOf(
    s.habits,
    s.garden,
    (id) => {
      const days = [...(j.view.by.get(id)?.values() ?? [])]
        .filter((d) => d.done)
        .map((d) => d.date);
      return days.sort().at(-1) ?? null;
    },
    s.today,
  ).sort((a, b) => b.total - a.total);
  return (
    <Page
      title="Growth Garden"
      text="Every completed day helps a plant grow. A missed day only pauses it. Nothing here ever dies or shrinks."
    >
      {plants.length ? (
        <section
          className="jy-card overflow-hidden p-4 sm:p-6"
          style={{
            backgroundImage:
              'linear-gradient(180deg, color-mix(in srgb, #38bdf8 14%, transparent), transparent 45%, color-mix(in srgb, #22c55e 16%, transparent))',
          }}
        >
          <ul
            className="grid grid-cols-2 gap-x-2 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
            data-testid="garden"
          >
            {plants.map((p) => {
              const next = GARDEN_STAGES[p.stage + 1];
              return (
                <li key={p.id} className="jy-in flex flex-col items-center text-center">
                  <Plant p={p} />
                  <p className="mt-1 line-clamp-1 text-label text-text">
                    {p.icon} {p.name}
                  </p>
                  <p className="text-meta text-text-muted">
                    {GARDEN_STAGES[p.stage]!.name} · {plural(p.total, 'day')}
                  </p>
                  <Bar
                    value={p.toNext * 100}
                    color={p.color}
                    label={`${p.name}, towards the next stage`}
                    className="mt-1.5 !h-1.5 w-24"
                  />
                  <p className="mt-0.5 text-meta text-text-subtle">
                    {next
                      ? `${plural(next.from - p.total, 'day')} to ${next.name.toLowerCase()}`
                      : 'Fully grown'}
                    {p.growing ? '' : ' · resting'}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <Card>
          <Empty
            icon="🌷"
            title="Your garden is ready"
            text="Each habit gets its own plant. Complete it and watch it grow."
            action={
              <JButton onClick={() => go('habits', { make: true })}>Plant the first one</JButton>
            }
          />
        </Card>
      )}
    </Page>
  );
}

// ─── life balance ────────────────────────────────────────────────────────────

function Wheel({
  scores,
  before,
}: {
  scores: BalanceCheck['scores'];
  before?: BalanceCheck['scores'];
}) {
  const n = BALANCE_AREAS.length;
  const at = (i: number, r: number) => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    return [160 + Math.cos(a) * r, 150 + Math.sin(a) * r] as const;
  };
  const slice = (i: number, r: number) => {
    const [x1, y1] = at(i - 0.46, r);
    const [x2, y2] = at(i + 0.46, r);
    return `M160 150L${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}Z`;
  };
  return (
    <svg
      viewBox="0 0 320 300"
      className="w-full max-w-md"
      role="img"
      aria-label={BALANCE_AREAS.map((a) => `${a.name} ${scores[a.id]} of 10`).join(', ')}
    >
      {[2, 4, 6, 8, 10].map((r) => (
        <circle key={r} cx="160" cy="150" r={r * 11} fill="none" stroke="var(--sc-color-border)" />
      ))}
      {BALANCE_AREAS.map((a, i) => {
        const [x, y] = at(i, 126);
        return (
          <g key={a.id}>
            <path
              d={slice(i, scores[a.id] * 11)}
              fill={a.color}
              fillOpacity=".78"
              stroke="var(--sc-color-surface)"
              strokeWidth="2"
            >
              <title>{`${a.name}: ${scores[a.id]} of 10`}</title>
            </path>
            {before ? (
              <path
                d={slice(i, before[a.id] * 11)}
                fill="none"
                stroke="var(--sc-color-text)"
                strokeOpacity=".55"
                strokeDasharray="4 3"
              />
            ) : null}
            <text x={x} y={y + 4} textAnchor="middle" fontSize="15">
              {a.icon}
            </text>
            <text
              x={x}
              y={y + 18}
              textAnchor="middle"
              fontSize="11"
              fontWeight="500"
              fill="var(--sc-color-text)"
            >
              {scores[a.id]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
export function BalancePage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const { toast } = useToast();
  const got = useJourneyData<BalanceCheck[]>(j, '/balance');
  const list = got.data;
  const latest = list?.[0];
  const [edit, setEdit] = React.useState<{ scores: BalanceCheck['scores']; note: string } | null>(
    null,
  );
  const [against, setAgainst] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  if (!list) return <Waiting error={got.error} retry={got.reload} />;
  const start = () =>
    setEdit({
      scores:
        latest?.scores ??
        (Object.fromEntries(BALANCE_AREAS.map((a) => [a.id, 5])) as BalanceCheck['scores']),
      note: latest?.date === s.today ? latest.note : '',
    });
  const shown = edit?.scores ?? latest?.scores;
  const before = list.find((c) => c.date === against);
  const weak = latest ? neglectedAreas(latest) : [];
  return (
    <Page
      title="Life Balance"
      text="How do the big areas of your life feel right now? Your own judgement, never a test."
      action={!edit && latest ? <JButton onClick={start}>Check in again</JButton> : null}
    >
      {!shown ? (
        <Card>
          <Empty
            icon="☯️"
            title="See your life at a glance"
            text="Give seven areas a number from 1 to 10. Do it once a month and see what changes."
            action={<JButton onClick={start}>Start</JButton>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card
            title={edit ? 'Your wheel' : `Your wheel on ${shortDay(latest!.date)}`}
            action={
              !edit && list.length > 1 ? (
                <Select
                  label="Compare with"
                  className="!w-auto"
                  value={against}
                  onChange={setAgainst}
                  options={[
                    { id: '', name: 'Compare with…' },
                    ...list.slice(1).map((c) => ({
                      id: c.date,
                      name: dayText(c.date, { day: 'numeric', month: 'short', year: 'numeric' }),
                    })),
                  ]}
                />
              ) : null
            }
          >
            <div className="grid place-items-center">
              <Wheel scores={shown} before={edit ? undefined : before?.scores} />
            </div>
            {before && !edit ? (
              <p className="text-center text-meta text-text-muted">
                The dashed line is {shortDay(before.date)}.
              </p>
            ) : null}
          </Card>
          {edit ? (
            <Card title="Move the sliders">
              <div className="flex flex-col gap-3">
                {BALANCE_AREAS.map((a) => (
                  <label
                    key={a.id}
                    className="flex items-center gap-3 text-label font-normal text-text"
                  >
                    <span className="w-36 truncate">
                      {a.icon} {a.name}
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={edit.scores[a.id]}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          scores: { ...edit.scores, [a.id]: Number(e.target.value) },
                        })
                      }
                      className="min-w-0 flex-1"
                      style={{ accentColor: a.color }}
                    />
                    <span className="w-5 text-end tabular-nums">{edit.scores[a.id]}</span>
                  </label>
                ))}
                <Field label="A note to yourself">
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={edit.note}
                    onChange={(e) => setEdit({ ...edit, note: e.target.value })}
                    className={fieldClass}
                  />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setEdit(null)}>
                    Cancel
                  </Button>
                  <JButton
                    loading={busy}
                    disabled={!j.online}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        got.set(
                          await j.request<BalanceCheck[]>('PUT', `/balance/${s.today}`, edit),
                        );
                        setEdit(null);
                      } catch (e) {
                        toast({ title: (e as Error).message, tone: 'danger' });
                      }
                      setBusy(false);
                    }}
                  >
                    Save
                  </JButton>
                </div>
              </div>
            </Card>
          ) : (
            <Card title="What stands out">
              {weak.length ? (
                <ul className="flex flex-col gap-3">
                  {weak.map((w) => (
                    <li key={w.area.id} className="flex items-center gap-3">
                      <Tile icon={w.area.icon} color={w.area.color} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-label text-text">
                          {w.area.name}: {w.score} of 10
                        </span>
                        <span className="block text-meta text-text-muted">{w.area.tip}</span>
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => go('goals', { make: true })}
                      >
                        Set a goal
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-label font-normal text-text-muted">
                  No area is far behind the others. Nicely balanced.
                </p>
              )}
              {latest?.note ? (
                <p className="mt-4 whitespace-pre-wrap border-t border-border pt-3 text-label font-normal text-text">
                  {latest.note}
                </p>
              ) : null}
              {list.length > 1 ? (
                <div className="mt-4 border-t border-border pt-3">
                  <p className="mb-2 text-meta text-text-muted">Average of all seven areas</p>
                  <Columns
                    label="Average balance at each check"
                    max={10}
                    height={90}
                    rows={[...list]
                      .reverse()
                      .slice(-12)
                      .map((c) => {
                        const v =
                          Math.round(
                            (Object.values(c.scores).reduce((x, y) => x + y, 0) / 7) * 10,
                          ) / 10;
                        return {
                          id: c.date,
                          label: shortDay(c.date),
                          value: v,
                          tip: `${shortDay(c.date)}: ${v} of 10`,
                        };
                      })}
                  />
                </div>
              ) : null}
            </Card>
          )}
        </div>
      )}
    </Page>
  );
}

// ─── future me ───────────────────────────────────────────────────────────────

export function FuturePage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const [edit, setEdit] = React.useState<{
    h: FutureHorizon;
    text: string;
    goalIds: string[];
  } | null>(null);
  return (
    <Page
      title="Future Me"
      text="Write to the person you want to be, and tie it to the goals that take you there."
    >
      <ol
        className="relative ms-5 border-s-2 border-dashed border-border-strong"
        data-testid="future"
      >
        <li className="relative pb-6 ps-8">
          <span className="absolute -start-[13px] top-0 size-6 rounded-full border-4 border-surface bg-[var(--jy-p)]" />
          <p className="text-label text-text">Today</p>
          <p className="text-meta text-text-muted">
            {plural(j.view.goals.length, 'active goal')}, {s.streak.current}-day streak
          </p>
        </li>
        {FUTURE_HORIZONS.map((h, i) => {
          const stop = s.future[h.id];
          const when = futureDate(h.id, stop?.setOn ?? s.today);
          const goals = s.goals.filter((g) => stop?.goalIds.includes(g.goalId));
          const mean = goals.length
            ? Math.round(goals.reduce((n, g) => n + g.progress, 0) / goals.length)
            : null;
          return (
            <li
              key={h.id}
              className="jy-in relative pb-6 ps-8"
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <span
                className="absolute -start-[17px] top-3 grid size-8 place-items-center rounded-full border-2 border-[var(--jy-p)] bg-surface text-base"
                aria-hidden
              >
                {['🌱', '🌿', '🌳', '⛰️', '🌅'][i]}
              </span>
              <div className="jy-card p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-body font-semibold text-text">In {h.name}</h2>
                    <p className="text-meta text-text-muted">
                      {dayText(when, { month: 'long', year: 'numeric' })}
                      {stop && when < s.today ? ', this day has come' : ''}
                    </p>
                  </div>
                  {mean !== null ? (
                    <Ring value={mean} size={48} width={5} label="Progress of its goals">
                      <span className="text-meta tabular-nums text-text">{mean}%</span>
                    </Ring>
                  ) : null}
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Write ${h.name}`}
                    onClick={() =>
                      setEdit({
                        h: h.id,
                        text: stop?.text ?? '',
                        goalIds:
                          stop?.goalIds.filter((id) => s.goals.some((g) => g.goalId === id)) ?? [],
                      })
                    }
                  >
                    <Pencil />
                  </Button>
                </div>
                {stop?.text ? (
                  <p className="mt-2 whitespace-pre-wrap text-label font-normal text-text">
                    {stop.text}
                  </p>
                ) : (
                  <p className="mt-2 text-label font-normal text-text-subtle">
                    Who are you in {h.name}?
                  </p>
                )}
                {goals.length ? (
                  <ul className="mt-3 flex flex-col gap-2">
                    {goals.map((g) => (
                      <li key={g.goalId}>
                        <button
                          type="button"
                          onClick={() => go('goals', { id: g.goalId })}
                          className="flex w-full items-center gap-2 text-start text-label font-normal text-text"
                        >
                          <span aria-hidden>{g.icon}</span>
                          <span className="min-w-0 flex-1 truncate">{g.title}</span>
                          <Bar
                            value={g.progress}
                            color={g.color}
                            label={g.title}
                            className="w-24"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {edit ? (
        <JDialog
          title={`Me in ${FUTURE_HORIZONS.find((h) => h.id === edit.h)!.name}`}
          onClose={() => setEdit(null)}
        >
          <div className="flex flex-col gap-4">
            <Field label="What does your life look like?">
              <textarea
                autoFocus
                rows={6}
                maxLength={2000}
                value={edit.text}
                onChange={(e) => setEdit({ ...edit, text: e.target.value })}
                className={fieldClass}
              />
            </Field>
            {s.goals.some((g) => g.status !== 'archived') ? (
              <Chips
                label="Goals that take me there"
                value={edit.goalIds}
                onChange={(id) =>
                  setEdit({ ...edit, goalIds: flip(edit.goalIds, id).slice(0, 20) })
                }
                options={s.goals
                  .filter((g) => g.status !== 'archived')
                  .map((g) => ({ id: g.goalId, name: `${g.icon} ${g.title}` }))}
              />
            ) : null}
            <JButton
              className="self-end"
              onClick={() => {
                void j.actions.future(edit.h, edit.text.trim(), edit.goalIds);
                setEdit(null);
              }}
            >
              Save
            </JButton>
          </div>
        </JDialog>
      ) : null}
    </Page>
  );
}

// ─── achievements ────────────────────────────────────────────────────────────

export function AchievementsPage({ j, share }: { j: Journey; share?: Share }) {
  const { s } = j;
  const level = journeyLevel(s.xp);
  const next = journeyXpFor(level + 1);
  const from = journeyXpFor(level);
  const have = new Map(s.badges.map((b) => [b.id, b.at]));
  const [show, setShow] = React.useState<'all' | 'mine'>('all');
  return (
    <Page
      title="Achievements"
      text="Earned only by what you really finish. SampCoins can’t be bought."
    >
      <section className="jy-card jy-hero flex flex-wrap items-center gap-5 p-5">
        <FramedFace j={j} />
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-display text-h2 font-extrabold">Level {level}</p>
          <p className="text-label font-normal text-white/85">
            {journeyTitle(level)} · {s.xp.toLocaleString()} XP
          </p>
          <Bar
            value={((s.xp - from) / (next - from)) * 100}
            color="#fde68a"
            label="Progress to the next level"
            className="mt-2"
          />
          <p className="mt-1 text-meta text-white/85">
            {next - s.xp} XP to level {level + 1}
          </p>
          <PointsNote about="all" onColour className="mt-2" />
        </div>
      </section>
      <Card
        title="Picture frames"
        hint="Shown around your picture in My Journey and on what you share there."
      >
        <ul className="flex flex-wrap gap-3">
          {[
            { id: null, name: 'None', level: 1, colors: ['#94a3b8', '#cbd5e1'] },
            ...JOURNEY_FRAMES,
          ].map((f) => {
            const open = level >= f.level;
            const on = s.frame === f.id;
            return (
              <li key={f.name}>
                <button
                  type="button"
                  aria-pressed={on}
                  disabled={!open}
                  onClick={() => void j.actions.prefs({ frame: f.id })}
                  className="jy-chip flex w-24 flex-col items-center gap-1 rounded-xl p-2 text-meta disabled:opacity-60"
                >
                  <span
                    className="grid size-12 place-items-center rounded-full"
                    style={{
                      background: `conic-gradient(${f.colors[0]}, ${f.colors[1]}, ${f.colors[0]})`,
                    }}
                  >
                    <span className="grid size-9 place-items-center rounded-full bg-surface">
                      {open ? null : <Lock className="size-4 text-text-muted" />}
                    </span>
                  </span>
                  {f.name}
                  <span className="text-text-subtle">
                    {open ? (on ? 'Chosen' : 'Open') : `Level ${f.level}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>
      <Card
        title={`Badges: ${s.badges.length} of ${JOURNEY_BADGES.length}`}
        action={
          <Chips
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { id: 'all', name: 'All' },
              { id: 'mine', name: 'Earned' },
            ]}
          />
        }
      >
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" data-testid="badges">
          {JOURNEY_BADGES.filter((b) => show === 'all' || have.has(b.id)).map((b) => {
            const at = have.get(b.id);
            const n = Math.min(
              b.need,
              b.of === 'streak' ? s.streak.longest : (s.counts[b.of] ?? 0),
            );
            return (
              <li
                key={b.id}
                className={cn(
                  'flex flex-col items-center rounded-2xl border border-border p-3 text-center',
                  !at && 'bg-surface-sunken/50',
                )}
              >
                <Tile
                  icon={b.icon}
                  color={b.color}
                  size={56}
                  className={at ? 'jy-pop' : 'opacity-45 grayscale'}
                />
                <p className="mt-2 text-label text-text">{b.name}</p>
                <p className="text-meta text-text-muted">{b.how}</p>
                {at ? (
                  <p className="mt-1 text-meta text-text-subtle">
                    {dayText(at.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}
                    {share ? (
                      <button
                        type="button"
                        aria-label={`Share ${b.name}`}
                        className="ms-1 align-middle"
                        onClick={() => share('badge', b.id, b.name)}
                      >
                        <Share2 className="size-4" />
                      </button>
                    ) : null}
                  </p>
                ) : (
                  <div className="mt-2 w-full">
                    <Bar
                      value={(n / b.need) * 100}
                      color={b.color}
                      label={b.name}
                      className="!h-1.5"
                    />
                    <p className="mt-0.5 text-meta tabular-nums text-text-subtle">
                      {n} / {b.need}
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {show === 'mine' && !have.size ? (
          <p className="text-meta text-text-muted">Your first badge is one habit away.</p>
        ) : null}
      </Card>
      <Card title="Reward history">
        {s.recent.length ? (
          <ul className="flex flex-col gap-2">
            {s.recent.map((r) => (
              <li key={r.id} className="flex items-center gap-3 text-label font-normal">
                <span aria-hidden>{r.icon}</span>
                <span className="min-w-0 flex-1 truncate text-text">{r.title}</span>
                <span className="text-meta text-text-muted">
                  {r.xp ? `+${r.xp} XP · ` : ''}
                  {shortDay(r.at.slice(0, 10))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-meta text-text-muted">What you finish appears here.</p>
        )}
      </Card>
    </Page>
  );
}

// ─── my year ─────────────────────────────────────────────────────────────────

export function WrappedPage({ j, share }: { j: Journey; share?: Share }) {
  const thisYear = Number(j.s.today.slice(0, 4));
  const [year, setYear] = React.useState(j.s.today.slice(5, 7) === '01' ? thisYear - 1 : thisYear);
  const { data: w, error, reload, fresh } = useJourneyData<JourneyWrapped>(j, `/wrapped/${year}`);
  const tile = (icon: string, n: React.ReactNode, text: string, from: string, to: string) => (
    <div
      className="jy-in jy-lift rounded-3xl p-5 text-white"
      style={{
        background: `linear-gradient(140deg, color-mix(in srgb, ${from} 78%, #0b1020), color-mix(in srgb, ${to} 72%, #0b1020))`,
      }}
    >
      <span className="text-h2" aria-hidden>
        {icon}
      </span>
      <p className="mt-2 font-display text-h1 font-extrabold tabular-nums">{n}</p>
      <p className="text-label font-normal text-white/90">{text}</p>
    </div>
  );
  const month = (m: number) => dayText(`2024-${String(m).padStart(2, '0')}-01`, { month: 'long' });
  return (
    <Page
      title="My Year"
      text={w && !w.complete ? 'The year so far. It keeps filling up.' : 'Look how far you came.'}
      action={
        <span className="flex gap-2">
          <Select
            label="Year"
            className="!w-auto"
            value={year}
            onChange={setYear}
            options={[0, 1, 2, 3].map((n) => ({ id: thisYear - n, name: String(thisYear - n) }))}
          />
          {share && w?.habitsDone ? (
            <JButton onClick={() => share('wrapped', String(year), `My ${year}`)}>
              <Share2 /> Share
            </JButton>
          ) : null}
        </span>
      }
    >
      {!w || !fresh ? (
        <Waiting error={error} retry={reload} />
      ) : !w.habitsDone && !w.goalsReached && !w.focusMinutes && !w.journalDays ? (
        <Card>
          <Empty
            icon="🎁"
            title={`Nothing recorded in ${year}`}
            text="Your year fills with every habit, goal and page you finish."
          />
        </Card>
      ) : (
        <div className="grid gap-4" data-testid="wrapped">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tile(
              '✅',
              w.habitsDone,
              w.lastYear && w.habitsDone > w.lastYear.habitsDone
                ? `habit days done, ${w.habitsDone - w.lastYear.habitsDone} more than ${year - 1}`
                : 'habit days done',
              '#059669',
              '#0891b2',
            )}
            {tile('🔥', w.longestStreak, 'days, your longest streak', '#ea580c', '#e11d48')}
            {tile('🎯', w.goalsReached, 'goals reached', '#7c3aed', '#db2777')}
            {tile('🚩', w.milestones, 'milestones passed', '#db2777', '#f59e0b')}
            {tile('📅', w.activeDays, 'active days', '#2563eb', '#14b8b8')}
            {tile('⏱️', minutesText(w.focusMinutes * 60), 'of deep focus', '#0891b2', '#4f46e5')}
            {tile('📔', w.journalDays, 'days in your journal', '#8b5cf6', '#6366f1')}
            {tile('⭐', w.xp.toLocaleString(), 'XP earned', '#a16207', '#d4a017')}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card
              title="Month by month"
              hint={w.bestMonth ? `${month(w.bestMonth)} was your best month` : undefined}
            >
              <Columns
                label="Habit days done each month"
                rows={w.months.map((m) => ({
                  id: String(m.month),
                  label: month(m.month).slice(0, 3),
                  value: m.done,
                  tip: `${month(m.month)}: ${m.done} of ${m.planned} done`,
                }))}
              />
            </Card>
            <Card title="Habits you kept most">
              <ul className="flex flex-col gap-3">
                {w.topHabits.map((h) => (
                  <li key={h.name} className="flex items-center gap-3">
                    <Tile icon={h.icon} color={h.color} size={34} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label font-normal text-text">
                        {h.name}
                      </span>
                      <Bar
                        value={(h.done / w.topHabits[0]!.done) * 100}
                        color={h.color}
                        label={h.name}
                        className="mt-1"
                      />
                    </span>
                    <span className="text-meta tabular-nums text-text-muted">
                      {plural(h.done, 'day')}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          {w.bigMoments.length ? (
            <Card title="Big moments">
              <ol className="ms-3 border-s-2 border-border-strong">
                {w.bigMoments.map((m, i) => (
                  <li key={i} className="relative pb-3 ps-6">
                    <span aria-hidden className="absolute -start-3 top-0">
                      {m.icon}
                    </span>
                    <span className="text-label font-normal text-text">{m.title}</span>
                    <span className="ms-2 text-meta text-text-muted">{shortDay(m.date)}</span>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}
        </div>
      )}
    </Page>
  );
}
