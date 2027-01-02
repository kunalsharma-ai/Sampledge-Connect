import {
  JOURNEY_CARDS,
  greetingFor,
  journeyBadge,
  journeyLevel,
  journeyTitle,
  journeyXpFor,
  type JourneyCard,
  type JourneySection,
} from '@sampledge/contracts';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Journey } from '../../state/useJourney';
import { radius } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../Text';
import { HabitRow } from './habits';
import {
  Bar,
  Card,
  Columns,
  Empty,
  Flame,
  FramedFace,
  Hero,
  Line,
  Ring,
  Small,
  Tile,
  longDay,
  plural,
  shortDay,
  whenText,
} from './kit';
import type { Go } from './planner';

function Clock({ zone }: { zone: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return (
    <Text variant="title" style={styles.white}>
      {now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZone: zone })}
    </Text>
  );
}
const change = (now: number | null, before: number | null) =>
  now === null || before === null || now === before
    ? ''
    : `${now > before ? '▲' : '▼'} ${Math.abs(now - before)} points against the week before`;

export function Overview({
  j,
  go,
  allowed,
}: {
  j: Journey;
  go: Go;
  allowed: (id: JourneySection) => boolean;
}) {
  const { s, view: v } = j;
  const c = useTheme().theme.colors;
  const level = journeyLevel(s.xp);
  const from = journeyXpFor(level);
  const next = journeyXpFor(level + 1);
  const big = (n: ReactNode, sub?: ReactNode) => (
    <View style={{ flex: 1 }}>
      <Text variant="title">{n}</Text>
      {sub ? (
        <Text variant="meta" tone="muted">
          {sub}
        </Text>
      ) : null}
    </View>
  );
  const empty = (t: string) => (
    <Text variant="label" tone="muted" style={{ flexShrink: 1 }}>
      {t}
    </Text>
  );
  const focus = [
    ...s.plan.priorities
      .filter((p) => !p.done)
      .map((p) => ({ id: p.id, icon: '⭐', text: p.text })),
    ...v.today
      .filter((h) => !v.by.get(h.habitId)?.get(s.today)?.done)
      .map((h) => ({ id: h.habitId, icon: h.icon, text: h.name })),
    ...v.upcoming
      .filter((u) => u.date === s.today)
      .map((u) => ({ id: u.id, icon: '🚩', text: u.title })),
  ];
  const rows = (list: { id: string; icon: string; text: string; end?: string }[]) => (
    <View style={{ gap: 6 }}>
      {list.map((x) => (
        <Line key={x.id}>
          <Text>{x.icon}</Text>
          <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
            {x.text}
          </Text>
          {x.end ? (
            <Text variant="meta" tone="muted">
              {x.end}
            </Text>
          ) : null}
        </Line>
      ))}
    </View>
  );
  const ring = (
    value: number | null,
    color: string,
    to: string,
    label: string,
    text: string,
    side: ReactNode,
  ) => (
    <Line style={{ gap: 16 }}>
      <Ring value={value} size={74} color={color} to={to} label={label}>
        <Text variant="label">{text}</Text>
      </Ring>
      {side}
    </Line>
  );
  const card: Record<JourneyCard, { tone: string; body: ReactNode }> = {
    focus: {
      tone: '#068456',
      body: focus.length
        ? rows(focus.slice(0, 3))
        : empty(
            v.today.length || s.plan.priorities.length
              ? 'Everything planned is done. Enjoy the day.'
              : 'Plan your day and pick what matters most.',
          ),
    },
    habits: {
      tone: '#059669',
      body: v.today.length
        ? ring(
            v.percent,
            '#059669',
            '#a3e635',
            'Habits done today',
            `${v.percent}%`,
            big(
              `${v.done}/${v.today.length}`,
              v.left ? `${plural(v.left, 'habit')} to go` : 'All done today',
            ),
          )
        : empty('Nothing is planned today.'),
    },
    goals: {
      tone: '#bd6236',
      body: v.goals.length ? (
        <View style={{ gap: 8 }}>
          {v.goals.slice(0, 3).map((g) => (
            <View key={g.goalId} style={{ gap: 4 }}>
              <Line>
                <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                  {g.icon} {g.title}
                </Text>
                <Text variant="meta" tone="muted">
                  {g.progress}%
                </Text>
              </Line>
              <Bar value={g.progress} color={g.color} label={g.title} height={5} />
            </View>
          ))}
        </View>
      ) : (
        empty('Set your first goal.')
      ),
    },
    week: {
      tone: '#068456',
      body: (
        <Line style={{ alignItems: 'flex-end' }}>
          {big(
            v.weekPercent === null ? 'Not yet' : `${v.weekPercent}%`,
            change(v.weekPercent, v.weekBefore) || 'of planned habit days, last 7 days',
          )}
          <View style={styles.week} accessibilityElementsHidden>
            {v.week.map((d) => (
              <View
                key={d.date}
                style={{
                  width: 9,
                  borderRadius: 4,
                  height: Math.max(4, d.planned ? (d.done / d.planned) * 44 : 0),
                  backgroundColor: d.done ? '#068456' : c.border,
                }}
              />
            ))}
          </View>
        </Line>
      ),
    },
    achievements: {
      tone: '#d4a017',
      body: v.monthBadges.length ? (
        <>
          <Line wrap>
            {v.monthBadges.slice(0, 5).map((b) => {
              const x = journeyBadge(b.id);
              return x ? <Tile key={b.id} icon={x.icon} color={x.color} size={44} /> : null;
            })}
          </Line>
          <Text variant="meta" tone="muted">
            {plural(v.monthBadges.length, 'badge')} this month
          </Text>
        </>
      ) : (
        <Line>{big(s.badges.length, 'badges so far, the next one is close')}</Line>
      ),
    },
    streak: {
      tone: '#f97316',
      body: (
        <Line>
          <Flame size={52} cold={!s.streak.current} />
          {big(
            plural(s.streak.current, 'day'),
            s.streak.doneToday || !s.streak.current
              ? `Longest: ${s.streak.longest}`
              : 'One habit today keeps it alive',
          )}
        </Line>
      ),
    },
    milestones: {
      tone: '#ec4899',
      body: v.upcoming.length
        ? rows(
            v.upcoming.slice(0, 3).map((u) => ({
              id: `${u.goalId}${u.id}`,
              icon: u.icon,
              text: u.title,
              end: whenText(u.date, s.today),
            })),
          )
        : empty(
            v.overdue.length
              ? `${plural(v.overdue.length, 'date')} passed. Have a look.`
              : 'No dates coming up.',
          ),
    },
    completion: {
      tone: '#bd6236',
      body: ring(
        v.completion,
        '#bd6236',
        '#d4a017',
        'Goals reached',
        v.completion === null ? '–' : `${v.completion}%`,
        big(v.reached.length, `reached, ${v.goals.length} going`),
      ),
    },
    score: {
      tone: '#0d9488',
      body: ring(
        s.score.total,
        '#0d9488',
        '#63ab89',
        'Personal Growth Score',
        String(s.score.total ?? '–'),
        empty(
          s.score.total === null
            ? 'Appears after your first habit day.'
            : 'From habits, goals and milestones. Tap to see how.',
        ),
      ),
    },
    recent: {
      tone: '#d4a017',
      body: s.recent.length
        ? rows(
            s.recent.slice(0, 3).map((r) => ({
              id: r.id,
              icon: r.icon,
              text: r.title,
              end: r.xp ? `+${r.xp} XP` : undefined,
            })),
          )
        : empty('What you finish appears here.'),
    },
  };
  const order = [
    ...s.prefs.cards.filter((id) => JOURNEY_CARDS.some((x) => x.id === id)),
    ...JOURNEY_CARDS.map((x) => x.id as string).filter((id) => !s.prefs.cards.includes(id)),
  ].filter((id) => !s.prefs.hiddenCards.includes(id));
  const facts = [
    { n: v.activeHabits, t: 'habits' },
    { n: v.goals.length, t: 'goals' },
    { n: s.streak.longest, t: 'longest streak' },
    { n: s.badges.length, t: 'badges' },
    { n: v.monthPercent === null ? '–' : `${v.monthPercent}%`, t: 'this month' },
    { n: s.score.total ?? '–', t: 'growth score' },
  ];
  const left = v.today.filter((h) => !v.by.get(h.habitId)?.get(s.today)?.done);
  return (
    <>
      <Hero testID="journey-hero">
        <Line>
          <FramedFace person={s.me} frame={s.frame} />
          <View style={{ flex: 1 }}>
            <Text variant="title" style={styles.white} accessibilityRole="header">
              {greetingFor(s.me.name, s.timeZone).text}
            </Text>
            <Text variant="meta" style={styles.white}>
              {longDay(s.today)}
            </Text>
          </View>
        </Line>
        <Line style={{ gap: 16 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Clock zone={s.timeZone} />
            <Text variant="meta" style={styles.white}>
              Level {level} · {journeyTitle(level)}
            </Text>
            <Bar
              value={((s.xp - from) / (next - from)) * 100}
              color="#fde68a"
              label="Progress to the next level"
            />
            <Text variant="meta" style={styles.white}>
              {s.xp - from} / {next - from} XP
            </Text>
          </View>
          <Ring
            light
            value={v.percent}
            size={92}
            width={9}
            color="#6ee7b7"
            to="#fde68a"
            label="Done today"
          >
            <Text variant="heading" style={styles.white}>
              {v.percent === null ? '–' : `${v.percent}%`}
            </Text>
          </Ring>
        </Line>
        <View style={styles.facts}>
          {facts.map((f) => (
            <View key={f.t} style={styles.fact} accessible accessibilityLabel={`${f.n} ${f.t}`}>
              <Text variant="heading" style={styles.white}>
                {f.n}
              </Text>
              <Text variant="meta" style={styles.white} numberOfLines={1}>
                {f.t}
              </Text>
            </View>
          ))}
        </View>
      </Hero>
      {!s.habits.length && !s.goals.length ? (
        <Card>
          <Empty
            icon="🌱"
            title="Your journey starts with one small thing"
            text="Add a habit you can do today, or a goal you want to reach. Only you can see what you write here."
            action={
              <Line wrap style={{ justifyContent: 'center' }}>
                {allowed('habits') ? (
                  <Small
                    fill
                    title="First habit"
                    icon="add"
                    onPress={() => go('habits', { make: true })}
                  />
                ) : null}
                {allowed('goals') ? (
                  <Small
                    title="First goal"
                    icon="add"
                    onPress={() => go('goals', { make: true })}
                  />
                ) : null}
              </Line>
            }
          />
        </Card>
      ) : null}
      {allowed('habits') && left.length ? (
        <>
          <Text variant="bodyStrong">Left for today</Text>
          {left.slice(0, 4).map((h) => (
            <HabitRow
              key={h.habitId}
              j={j}
              h={h}
              date={s.today}
              onOpen={() => go('habits', { id: h.habitId })}
            />
          ))}
        </>
      ) : null}
      {order.map((id) => {
        const x = JOURNEY_CARDS.find((y) => y.id === id)!;
        return (
          <Card
            key={id}
            tone={card[x.id].tone}
            title={x.name}
            onPress={allowed(x.opens) ? () => go(x.opens) : undefined}
            testID={`journey-card-${id}`}
          >
            {card[x.id].body}
          </Card>
        );
      })}
      {v.month.some((d) => d.planned) ? (
        <Card title="Your last 30 days">
          <Columns
            label="Habits done each day"
            rows={v.month.map((d) => ({
              id: d.date,
              label: shortDay(d.date),
              value: d.done,
              tip: `${shortDay(d.date)}: ${d.done} of ${d.planned} done`,
            }))}
          />
        </Card>
      ) : null}
      <Text variant="meta" tone="subtle" style={{ textAlign: 'center' }}>
        Only you see your habits, goals and journal, until you share something yourself.
      </Text>
    </>
  );
}
const styles = StyleSheet.create({
  white: { color: '#FFFFFF' },
  week: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 44 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: {
    flexBasis: '30%',
    flexGrow: 1,
    alignItems: 'center',
    borderRadius: radius.md,
    paddingVertical: 8,
    backgroundColor: 'rgba(255,255,255,0.13)',
  },
});
