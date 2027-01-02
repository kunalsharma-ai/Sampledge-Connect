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
  type JourneyWrapped,
  type ShareKind,
} from '@sampledge/contracts';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { dayText } from '../../state/useCalendy';
import { useJourneyData, type Journey } from '../../state/useJourney';
import { SYSTEM_FONT } from '../../theme/systemFont';
import { alpha, mix, radius, space, weights } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { Slider } from '../Slider';
import { Text } from '../Text';
import { minutesText } from './focus';
import {
  Bar,
  Card,
  Choose,
  Columns,
  Empty,
  Field,
  FramedFace,
  Hero,
  Input,
  Line,
  Page,
  Problem,
  Ring,
  SaveRow,
  Sheet,
  Small,
  Tile,
  Waiting,
  flip,
  plural,
  shortDay,
  useCardStyle,
  useRun,
} from './kit';
import type { Go } from './planner';

export type Share = (kind: ShareKind, ref: string, title: string) => void;

// ─── growth garden ───────────────────────────────────────────────────────────

const BLOOMS: Record<number, [number, number][]> = {
  6: [
    [44, 46],
    [60, 34],
    [77, 47],
    [54, 58],
    [70, 60],
  ],
  7: [
    [38, 48],
    [52, 32],
    [68, 27],
    [82, 44],
    [46, 62],
    [62, 48],
    [76, 62],
  ],
};
/** A plant in its habit's colour, drawn from its stage. The same drawing as on the web. */
export function Plant({ p, size = 120 }: { p: GardenPlant; size?: number }) {
  const id = useId().replace(/\W/g, '');
  const { reducedMotion } = useTheme();
  const st = p.stage;
  const tall = [0, 14, 28, 42, 54, 60, 70, 82][st]!;
  const top = 104 - tall;
  const leaf = p.growing ? '#22a35a' : '#5f9a76';
  const flowers = st === 5 ? ([[60, top]] as [number, number][]) : (BLOOMS[st] ?? []);
  const petals = p.species === 'sunflower' ? 10 : p.species === 'rose' ? 5 : 7;
  const sway = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion || !p.growing || !st) return;
    sway.value = -1.6;
    sway.value = withRepeat(withTiming(1.6, { duration: 2600 }), -1, true);
  }, [sway, reducedMotion, p.growing, st]);
  const moving = useAnimatedStyle(() => ({ transform: [{ rotate: `${sway.value}deg` }] }));
  const flower = (x: number, y: number, r: number, k: number) => (
    <G key={k} x={x} y={y}>
      {p.species === 'tulip' ? (
        <Path
          d={`M${-r} ${-r}q${r / 2} ${r / 2} ${r} 0q${r / 2} ${r / 2} ${r} 0v${r}q0 ${r} ${-r} ${r}t${-r} ${-r}z`}
          fill={p.color}
        />
      ) : p.species === 'lavender' ? (
        [0, 1, 2, 3].map((i) => (
          <Ellipse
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
          {Array.from({ length: petals }, (_, i) => (
            <G key={i} rotation={(i * 360) / petals}>
              <Ellipse
                cx={0}
                cy={-r * 0.75}
                rx={r * (p.species === 'rose' ? 0.6 : 0.34)}
                ry={r * 0.62}
                fill={p.color}
              />
            </G>
          ))}
          <Circle r={r * 0.42} fill={p.species === 'sunflower' ? '#7c4a1e' : '#fde68a'} />
        </>
      )}
    </G>
  );
  const crown: [number, number, number][] = [
    [42, 52, 19],
    [60, 38, 23],
    [79, 51, 19],
    [60, 56, 21],
    ...((st > 6
      ? [
          [34, 60, 14],
          [87, 60, 14],
        ]
      : []) as [number, number, number][]),
  ];
  const h = (size * 130) / 120;
  return (
    <View
      style={{ width: size, height: h }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: '50% 80%' }, moving]}>
        <Svg viewBox="0 0 120 130" width={size} height={h}>
          <Defs>
            <RadialGradient id={`${id}l`} cx="35%" cy="28%" r="70%">
              <Stop offset="0" stopColor="#a7e3a1" />
              <Stop offset="1" stopColor={leaf} />
            </RadialGradient>
          </Defs>
          {st === 0 ? (
            <Ellipse cx={60} cy={101} rx={6} ry={4.5} fill="#8a5a2b" />
          ) : (
            <>
              <Path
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
                      <G key={i} rotation={side * -24} origin={`${60 + side * 11}, ${y}`}>
                        <Ellipse cx={60 + side * 11} cy={y} rx={12} ry={5} fill={`url(#${id}l)`} />
                      </G>
                    );
                  })
                : crown.map(([x, y, r], i) => (
                    <Circle key={i} cx={x} cy={y} r={r} fill={`url(#${id}l)`} />
                  ))}
              {st === 4 ? <Ellipse cx={60} cy={top - 2} rx={6} ry={8} fill={p.color} /> : null}
            </>
          )}
          {flowers.map(([x, y], i) => flower(x, y, st === 5 ? 13 : 7, i))}
        </Svg>
      </Animated.View>
      <Svg viewBox="0 0 120 130" width={size} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#d98a5a" />
            <Stop offset="0.45" stopColor="#c46f41" />
            <Stop offset="1" stopColor="#8f4824" />
          </SvgGradient>
        </Defs>
        <Ellipse cx={60} cy={125} rx={32} ry={4} fill="#000000" opacity={0.12} />
        <Path d="M38 104h44l-5 21H43z" fill={`url(#${id}p)`} />
        <Rect x={35} y={100} width={50} height={7} rx={3} fill={`url(#${id}p)`} />
      </Svg>
    </View>
  );
}
export function GardenPage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const box = useCardStyle();
  const plants = gardenOf(
    s.habits,
    s.garden,
    (id) =>
      [...(j.view.by.get(id)?.values() ?? [])]
        .filter((d) => d.done)
        .map((d) => d.date)
        .sort()
        .at(-1) ?? null,
    s.today,
  ).sort((a, b) => b.total - a.total);
  return (
    <Page
      title="Growth Garden"
      text="Every completed day helps a plant grow. A missed day only pauses it. Nothing here ever dies or shrinks."
    >
      {plants.length ? (
        <View style={[box, { overflow: 'hidden' }]} testID="garden">
          <LinearGradient
            colors={[alpha('#fdc943', 0.16), 'transparent', alpha('#22c55e', 0.18)]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.garden}>
            {plants.map((p) => {
              const next = GARDEN_STAGES[p.stage + 1];
              return (
                <View key={p.id} style={styles.plant}>
                  <Plant p={p} size={112} />
                  <Text variant="label" numberOfLines={1}>
                    {p.icon} {p.name}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {GARDEN_STAGES[p.stage]!.name} · {plural(p.total, 'day')}
                  </Text>
                  <View style={{ width: 90 }}>
                    <Bar
                      value={p.toNext * 100}
                      color={p.color}
                      label={`${p.name}, towards the next stage`}
                      height={5}
                    />
                  </View>
                  <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
                    {next
                      ? `${plural(next.from - p.total, 'day')} to ${next.name.toLowerCase()}`
                      : 'Fully grown'}
                    {p.growing ? '' : ' · resting'}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <Card>
          <Empty
            icon="🌷"
            title="Your garden is ready"
            text="Each habit gets its own plant. Complete it and watch it grow."
            action={
              <Small
                fill
                title="Plant the first one"
                onPress={() => go('habits', { make: true })}
              />
            }
          />
        </Card>
      )}
    </Page>
  );
}

// ─── life balance ────────────────────────────────────────────────────────────

type Scores = BalanceCheck['scores'];
function Wheel({ scores, before }: { scores: Scores; before?: Scores }) {
  const c = useTheme().theme.colors;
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
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={BALANCE_AREAS.map((a) => `${a.name} ${scores[a.id]} of 10`).join(', ')}
      style={{ width: '100%', maxWidth: 380, aspectRatio: 320 / 310, alignSelf: 'center' }}
    >
      <Svg viewBox="0 0 320 310" width="100%" height="100%">
        {[2, 4, 6, 8, 10].map((r) => (
          <Circle key={r} cx={160} cy={150} r={r * 11} fill="none" stroke={c.border} />
        ))}
        {BALANCE_AREAS.map((a, i) => {
          const [x, y] = at(i, 128);
          return (
            <G key={a.id}>
              <Path
                d={slice(i, scores[a.id] * 11)}
                fill={a.color}
                fillOpacity={0.78}
                stroke={c.surface}
                strokeWidth={2}
              />
              {before ? (
                <Path
                  d={slice(i, before[a.id] * 11)}
                  fill="none"
                  stroke={c.text}
                  strokeOpacity={0.55}
                  strokeDasharray="4 3"
                />
              ) : null}
              <SvgText x={x} y={y + 4} textAnchor="middle" fontSize={15}>
                {a.icon}
              </SvgText>
              <SvgText
                x={x}
                y={y + 19}
                textAnchor="middle"
                fontSize={12}
                fontFamily={SYSTEM_FONT}
                fontWeight={weights.semibold}
                fill={c.text}
              >
                {scores[a.id]}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}
export function BalancePage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const { run, busy, problem } = useRun();
  const got = useJourneyData<BalanceCheck[]>(j, '/balance');
  const list = got.data;
  const latest = list?.[0];
  const [edit, setEdit] = useState<{ scores: Scores; note: string } | null>(null);
  const [against, setAgainst] = useState('');
  if (!list) return <Waiting error={got.error} retry={() => void got.reload()} />;
  const start = () =>
    setEdit({
      scores: latest?.scores ?? (Object.fromEntries(BALANCE_AREAS.map((a) => [a.id, 5])) as Scores),
      note: latest?.date === s.today ? latest.note : '',
    });
  const shown = edit?.scores ?? latest?.scores;
  const before = list.find((c) => c.date === against);
  const weak = latest ? neglectedAreas(latest) : [];
  return (
    <Page
      title="Life Balance"
      text="How do the big areas of your life feel right now? Your own judgement, never a test."
    >
      {!edit && latest ? <Small fill title="Check in again" onPress={start} /> : null}
      {!shown ? (
        <Card>
          <Empty
            icon="☯️"
            title="See your life at a glance"
            text="Give seven areas a number from 1 to 10. Do it once a month and see what changes."
            action={<Small fill title="Start" onPress={start} />}
          />
        </Card>
      ) : (
        <>
          <Card title={edit ? 'Your wheel' : `Your wheel on ${shortDay(latest!.date)}`}>
            <Wheel scores={shown} before={edit ? undefined : before?.scores} />
            {before && !edit ? (
              <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                The dashed line is {shortDay(before.date)}.
              </Text>
            ) : null}
            {!edit && list.length > 1 ? (
              <Field label="Compare with">
                <Choose
                  label="Compare with"
                  value={against}
                  onChange={setAgainst}
                  options={[
                    { id: '', name: 'Nothing' },
                    ...list.slice(1, 7).map((c) => ({ id: c.date, name: shortDay(c.date) })),
                  ]}
                />
              </Field>
            ) : null}
          </Card>
          {edit ? (
            <Card title="Move the sliders">
              {BALANCE_AREAS.map((a) => (
                <View key={a.id}>
                  <Line style={{ justifyContent: 'space-between' }}>
                    <Text variant="label">
                      {a.icon} {a.name}
                    </Text>
                    <Text variant="label">{edit.scores[a.id]}</Text>
                  </Line>
                  <Slider
                    value={edit.scores[a.id]}
                    min={1}
                    max={10}
                    step={1}
                    label={a.name}
                    valueText={`${edit.scores[a.id]} of 10`}
                    onChange={(v) => setEdit({ ...edit, scores: { ...edit.scores, [a.id]: v } })}
                  />
                </View>
              ))}
              <Field label="A note to yourself">
                <Input
                  label="A note to yourself"
                  multiline
                  maxLength={1000}
                  value={edit.note}
                  onChangeText={(note) => setEdit({ ...edit, note })}
                />
              </Field>
              <Problem text={problem} />
              <SaveRow
                title="Save"
                busy={busy}
                disabled={!j.online}
                onSave={() =>
                  void run(
                    j.request<BalanceCheck[]>('PUT', `/balance/${s.today}`, edit),
                    'Saved',
                  ).then((r) => {
                    if (!r) return;
                    got.set(r.value);
                    setEdit(null);
                  })
                }
              />
              <Small title="Cancel" onPress={() => setEdit(null)} />
            </Card>
          ) : (
            <Card title="What stands out">
              {weak.length ? (
                weak.map((w) => (
                  <Line key={w.area.id}>
                    <Tile icon={w.area.icon} color={w.area.color} />
                    <View style={{ flex: 1 }}>
                      <Text variant="label">
                        {w.area.name}: {w.score} of 10
                      </Text>
                      <Text variant="meta" tone="muted">
                        {w.area.tip}
                      </Text>
                    </View>
                    <Small title="Set a goal" onPress={() => go('goals', { make: true })} />
                  </Line>
                ))
              ) : (
                <Text variant="label" tone="muted">
                  No area is far behind the others. Nicely balanced.
                </Text>
              )}
              {latest?.note ? <Text variant="label">{latest.note}</Text> : null}
              {list.length > 1 ? (
                <Field label="Average of all seven areas">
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
                </Field>
              ) : null}
            </Card>
          )}
        </>
      )}
    </Page>
  );
}

// ─── future me ───────────────────────────────────────────────────────────────

export function FuturePage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const c = useTheme().theme.colors;
  const [edit, setEdit] = useState<{ h: FutureHorizon; text: string; goalIds: string[] } | null>(
    null,
  );
  const dot = (mark: string, last = false) => (
    <View style={{ alignItems: 'center', width: 34 }}>
      <View style={[styles.dot, { borderColor: c.accent, backgroundColor: c.surface }]}>
        <Text>{mark}</Text>
      </View>
      {last ? null : <View style={[styles.road, { backgroundColor: c.border }]} />}
    </View>
  );
  const open = s.goals.filter((g) => g.status !== 'archived');
  return (
    <Page
      title="Future Me"
      text="Write to the person you want to be, and tie it to the goals that take you there."
    >
      <View testID="future">
        <View style={styles.stop}>
          {dot('📍')}
          <View style={{ flex: 1, paddingBottom: space.lg }}>
            <Text variant="bodyStrong">Today</Text>
            <Text variant="meta" tone="muted">
              {plural(j.view.goals.length, 'active goal')}, {s.streak.current}-day streak
            </Text>
          </View>
        </View>
        {FUTURE_HORIZONS.map((h, i) => {
          const stop = s.future[h.id];
          const when = futureDate(h.id, stop?.setOn ?? s.today);
          const goals = s.goals.filter((g) => stop?.goalIds.includes(g.goalId));
          const mean = goals.length
            ? Math.round(goals.reduce((n, g) => n + g.progress, 0) / goals.length)
            : null;
          return (
            <View key={h.id} style={styles.stop}>
              {dot(['🌱', '🌿', '🌳', '⛰️', '🌅'][i]!, i === FUTURE_HORIZONS.length - 1)}
              <View style={{ flex: 1, paddingBottom: space.lg }}>
                <Card
                  title={`In ${h.name}`}
                  hint={`${dayText(when, { month: 'long', year: 'numeric' })}${stop && when < s.today ? ', this day has come' : ''}`}
                  action={
                    <Line>
                      {mean !== null ? (
                        <Ring value={mean} size={46} width={5} label="Progress of its goals">
                          <Text variant="meta">{mean}%</Text>
                        </Ring>
                      ) : null}
                      <Small
                        icon="create-outline"
                        label={`Write ${h.name}`}
                        onPress={() =>
                          setEdit({
                            h: h.id,
                            text: stop?.text ?? '',
                            goalIds:
                              stop?.goalIds.filter((id) => s.goals.some((g) => g.goalId === id)) ??
                              [],
                          })
                        }
                      />
                    </Line>
                  }
                >
                  <Text variant="label" tone={stop?.text ? 'default' : 'subtle'}>
                    {stop?.text || `Who are you in ${h.name}?`}
                  </Text>
                  {goals.map((g) => (
                    <Pressable
                      key={g.goalId}
                      onPress={() => go('goals', { id: g.goalId })}
                      accessibilityRole="button"
                      accessibilityLabel={`${g.title}, ${g.progress}%`}
                      style={{ gap: 4 }}
                    >
                      <Text variant="label" numberOfLines={1}>
                        {g.icon} {g.title}
                      </Text>
                      <Bar value={g.progress} color={g.color} label={g.title} />
                    </Pressable>
                  ))}
                </Card>
              </View>
            </View>
          );
        })}
      </View>
      {edit ? (
        <Sheet
          title={`Me in ${FUTURE_HORIZONS.find((h) => h.id === edit.h)!.name}`}
          onClose={() => setEdit(null)}
        >
          <Field label="What does your life look like?">
            <Input
              label="What does your life look like?"
              multiline
              maxLength={2000}
              value={edit.text}
              onChangeText={(text) => setEdit({ ...edit, text })}
              style={{ minHeight: 130 }}
            />
          </Field>
          {open.length ? (
            <Field label="Goals that take me there">
              <Choose
                label="Goals that take me there"
                value={edit.goalIds}
                onChange={(id) =>
                  setEdit({ ...edit, goalIds: flip(edit.goalIds, id).slice(0, 20) })
                }
                options={open.map((g) => ({ id: g.goalId, name: `${g.icon} ${g.title}` }))}
              />
            </Field>
          ) : null}
          <SaveRow
            title="Save"
            onSave={() => {
              void j.actions.future(edit.h, edit.text.trim(), edit.goalIds);
              setEdit(null);
            }}
          />
        </Sheet>
      ) : null}
    </Page>
  );
}

// ─── achievements ────────────────────────────────────────────────────────────

export function AchievementsPage({ j, share }: { j: Journey; share?: Share }) {
  const { s } = j;
  const c = useTheme().theme.colors;
  const level = journeyLevel(s.xp);
  const next = journeyXpFor(level + 1);
  const from = journeyXpFor(level);
  const have = new Map(s.badges.map((b) => [b.id, b.at]));
  const [show, setShow] = useState<'all' | 'mine'>('all');
  return (
    <Page
      title="Achievements"
      text="Earned only by what you really finish. SampCoins can’t be bought."
    >
      <Hero>
        <Line>
          <FramedFace person={s.me} frame={s.frame} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="title" style={styles.white}>
              Level {level}
            </Text>
            <Text variant="label" style={styles.white}>
              {journeyTitle(level)} · {s.xp.toLocaleString()} XP
            </Text>
            <Bar
              value={((s.xp - from) / (next - from)) * 100}
              color="#fde68a"
              label="Progress to the next level"
            />
            <Text variant="meta" style={styles.white}>
              {next - s.xp} XP to level {level + 1}
            </Text>
          </View>
        </Line>
      </Hero>
      <Card
        title="Picture frames"
        hint="Shown around your picture in My Journey and on what you share there."
      >
        <View style={styles.grid}>
          {[
            { id: null, name: 'None', level: 1, colors: ['#8fa99b', '#c9d8d0'] as const },
            ...JOURNEY_FRAMES,
          ].map((f) => {
            const open = level >= f.level;
            const on = s.frame === f.id;
            return (
              <PressableScale
                key={f.name}
                disabled={!open}
                onPress={() => void j.actions.prefs({ frame: f.id })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: !open }}
                accessibilityLabel={`${f.name}${open ? '' : `, from level ${f.level}`}`}
                style={[
                  styles.frame,
                  {
                    borderColor: on ? c.accent : c.border,
                    borderWidth: on ? 2 : 1,
                    opacity: open ? 1 : 0.5,
                  },
                ]}
              >
                <LinearGradient
                  colors={[f.colors[0]!, f.colors[1]!]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.frameRing}
                >
                  <View style={[styles.frameIn, { backgroundColor: c.surface }]}>
                    <Text>{open ? '' : '🔒'}</Text>
                  </View>
                </LinearGradient>
                <Text variant="meta" numberOfLines={1}>
                  {f.name}
                </Text>
                <Text variant="meta" tone="subtle">
                  {open ? (on ? 'Chosen' : 'Open') : `Level ${f.level}`}
                </Text>
              </PressableScale>
            );
          })}
        </View>
      </Card>
      <Card title={`Badges: ${s.badges.length} of ${JOURNEY_BADGES.length}`}>
        <Choose
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            { id: 'all', name: 'All' },
            { id: 'mine', name: 'Earned' },
          ]}
        />
        <View style={styles.grid} testID="badges">
          {JOURNEY_BADGES.filter((b) => show === 'all' || have.has(b.id)).map((b) => {
            const at = have.get(b.id);
            const n = Math.min(
              b.need,
              b.of === 'streak' ? s.streak.longest : (s.counts[b.of] ?? 0),
            );
            return (
              <View
                key={b.id}
                style={[
                  styles.badge,
                  { borderColor: c.border, backgroundColor: at ? 'transparent' : c.surfaceSunken },
                ]}
              >
                <Tile icon={b.icon} color={at ? b.color : '#8fa99b'} size={54} dim={!at} />
                <Text variant="label" style={{ textAlign: 'center' }}>
                  {b.name}
                </Text>
                <Text variant="meta" tone="muted" style={{ textAlign: 'center' }}>
                  {b.how}
                </Text>
                {at ? (
                  <Line>
                    <Text variant="meta" tone="subtle">
                      {shortDay(at.slice(0, 10))}
                    </Text>
                    {share ? (
                      <Small
                        icon="share-social-outline"
                        label={`Share ${b.name}`}
                        onPress={() => share('badge', b.id, b.name)}
                      />
                    ) : null}
                  </Line>
                ) : (
                  <View style={{ alignSelf: 'stretch', gap: 2 }}>
                    <Bar value={(n / b.need) * 100} color={b.color} label={b.name} height={5} />
                    <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
                      {n} / {b.need}
                    </Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
        {show === 'mine' && !have.size ? (
          <Text variant="meta" tone="muted">
            Your first badge is one habit away.
          </Text>
        ) : null}
      </Card>
      <Card title="Reward history">
        {s.recent.length ? (
          s.recent.map((r) => (
            <Line key={r.id}>
              <Text>{r.icon}</Text>
              <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                {r.title}
              </Text>
              <Text variant="meta" tone="muted">
                {r.xp ? `+${r.xp} XP · ` : ''}
                {shortDay(r.at.slice(0, 10))}
              </Text>
            </Line>
          ))
        ) : (
          <Text variant="meta" tone="muted">
            What you finish appears here.
          </Text>
        )}
      </Card>
    </Page>
  );
}

// ─── my year ─────────────────────────────────────────────────────────────────

const NIGHT = '#071610';
export function WrappedPage({ j, share }: { j: Journey; share?: Share }) {
  const thisYear = Number(j.s.today.slice(0, 4));
  const [year, setYear] = useState(j.s.today.slice(5, 7) === '01' ? thisYear - 1 : thisYear);
  const { data: w, error, reload, fresh } = useJourneyData<JourneyWrapped>(j, `/wrapped/${year}`);
  const tile = (icon: string, n: ReactNode, text: string, from: string, to: string) => (
    <LinearGradient
      colors={[mix(from, NIGHT, 0.22), mix(to, NIGHT, 0.28)]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.year}
    >
      <Text style={{ fontSize: 24, lineHeight: 32 }}>{icon}</Text>
      <Text variant="title" style={styles.white} numberOfLines={1} adjustsFontSizeToFit>
        {n}
      </Text>
      <Text variant="meta" style={styles.white}>
        {text}
      </Text>
    </LinearGradient>
  );
  const month = (m: number) => dayText(`2024-${String(m).padStart(2, '0')}-01`, { month: 'long' });
  return (
    <Page
      title="My Year"
      text={w && !w.complete ? 'The year so far. It keeps filling up.' : 'Look how far you came.'}
      action={
        share && w?.habitsDone ? (
          <Small
            fill
            title="Share"
            icon="share-social-outline"
            onPress={() => share('wrapped', String(year), `My ${year}`)}
          />
        ) : null
      }
    >
      <Choose
        label="Year"
        value={year}
        onChange={setYear}
        options={[0, 1, 2, 3].map((n) => ({ id: thisYear - n, name: String(thisYear - n) }))}
      />
      {!w || !fresh ? (
        <Waiting error={error} retry={() => void reload()} />
      ) : !w.habitsDone && !w.goalsReached && !w.focusMinutes && !w.journalDays ? (
        <Card>
          <Empty
            icon="🎁"
            title={`Nothing recorded in ${year}`}
            text="Your year fills with every habit, goal and page you finish."
          />
        </Card>
      ) : (
        <>
          <View style={styles.grid} testID="wrapped">
            {tile(
              '✅',
              w.habitsDone,
              w.lastYear && w.habitsDone > w.lastYear.habitsDone
                ? `habit days done, ${w.habitsDone - w.lastYear.habitsDone} more than ${year - 1}`
                : 'habit days done',
              '#059669',
              '#249867',
            )}
            {tile('🔥', w.longestStreak, 'days, your longest streak', '#ea580c', '#e11d48')}
            {tile('🎯', w.goalsReached, 'goals reached', '#a74f21', '#db2777')}
            {tile('🚩', w.milestones, 'milestones passed', '#db2777', '#f59e0b')}
            {tile('📅', w.activeDays, 'active days', '#068456', '#fdc943')}
            {tile('⏱️', minutesText(w.focusMinutes * 60), 'of deep focus', '#249867', '#05784e')}
            {tile('📔', w.journalDays, 'days in your journal', '#bd6236', '#189060')}
            {tile('⭐', w.xp.toLocaleString(), 'XP earned', '#a16207', '#d4a017')}
          </View>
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
          {w.topHabits.length ? (
            <Card title="Habits you kept most">
              {w.topHabits.map((h) => (
                <Line key={h.name}>
                  <Tile icon={h.icon} color={h.color} size={34} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text variant="label" numberOfLines={1}>
                      {h.name}
                    </Text>
                    <Bar
                      value={(h.done / w.topHabits[0]!.done) * 100}
                      color={h.color}
                      label={h.name}
                    />
                  </View>
                  <Text variant="meta" tone="muted">
                    {plural(h.done, 'day')}
                  </Text>
                </Line>
              ))}
            </Card>
          ) : null}
          {w.bigMoments.length ? (
            <Card title="Big moments">
              {w.bigMoments.map((m, i) => (
                <Line key={i}>
                  <Text>{m.icon}</Text>
                  <Text variant="label" style={{ flex: 1 }}>
                    {m.title}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {shortDay(m.date)}
                  </Text>
                </Line>
              ))}
            </Card>
          ) : null}
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  white: { color: '#FFFFFF' },
  garden: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: space.lg, rowGap: space.xl },
  plant: { width: '50%', alignItems: 'center', gap: 3, paddingHorizontal: space.sm },
  stop: { flexDirection: 'row', gap: space.md },
  dot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  road: { flex: 1, width: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  frame: {
    width: 86,
    alignItems: 'center',
    gap: 2,
    padding: space.sm,
    borderRadius: radius.md,
  },
  frameRing: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameIn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    flexBasis: '46%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space.md,
  },
  year: { flexBasis: '46%', flexGrow: 1, borderRadius: radius.lg, padding: space.lg, gap: 2 },
});
