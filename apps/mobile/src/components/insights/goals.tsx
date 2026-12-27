import {
  GOAL_METRICS,
  metricOnSide,
  MAX_GOALS,
  addDays,
  goalTitle,
  hubMetric,
  hubValueText,
  type GoalInput,
  type GoalStatus,
  type HubMetricId,
  type HubSide,
  type InsightGoal,
} from '@sampledge/contracts';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { confirmThen } from '../../lib/confirm';
import { localZone } from '../../lib/insights';
import { useWorkspace } from '../../state/AppProvider';
import { space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { Button } from '../Button';
import { Glass } from '../Glass';
import { RingM } from '../InsightCharts';
import { netErrorText } from '../NetworkBits';
import { Text } from '../Text';
import { Rise } from './look';
import { Card, EmptyNote, Field, Pill, Sheet, TopLine, isDay, longDate, useHubNet } from './parts';

/** Goals & performance on the phone: targets that real activity moves. */

const LABEL: Record<GoalStatus, string> = {
  active: 'Running',
  paused: 'Paused',
  achieved: 'Achieved',
  missed: 'Ended',
  upcoming: 'Not started',
};
const ORDER: GoalStatus[] = ['active', 'upcoming', 'paused', 'achieved', 'missed'];
const SOCIAL = new Set(['social', 'audience', 'content', 'engagement', 'stories', 'networking']);

export function GoalsSection({ side, linked }: { side: HubSide; linked: boolean }) {
  const { engine } = useWorkspace();
  const tz = `?tz=${encodeURIComponent(localZone())}`;
  const { data, loading, reload } = useHubNet<{ items: InsightGoal[] }>(`goals${tz}&side=${side}`);
  const [edit, setEdit] = useState<InsightGoal | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: GoalInput) => {
    setBusy(true);
    setError(null);
    try {
      await engine.insightsHub(method, `${path}${tz}`, body);
      await reload();
      return true;
    } catch (e) {
      setError(netErrorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const items = [...(data?.items ?? [])].sort(
    (a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.endDay.localeCompare(b.endDay),
  );
  return (
    <>
      {error && !edit ? <Text tone="danger">{error}</Text> : null}
      {!data ? (
        loading ? (
          <ActivityIndicator />
        ) : (
          <Text tone="muted">Goals need a connection the first time.</Text>
        )
      ) : items.length ? (
        items.map((g) => (
          <GoalCard
            key={g.goalId}
            g={g}
            busy={busy}
            onEdit={() => setEdit(g)}
            onToggle={() =>
              void act('POST', `goals/${g.goalId}/${g.pausedAt ? 'resume' : 'pause'}`)
            }
            onRemove={() =>
              confirmThen(
                'Delete this goal?',
                `“${goalTitle(g)}” is removed. Your activity itself is kept.`,
                'Delete goal',
                () => void act('DELETE', `goals/${g.goalId}`),
              )
            }
          />
        ))
      ) : (
        <Card title="Your goals">
          <EmptyNote
            icon="flag-outline"
            title="Set your first goal"
            text="Such as 20 new followers this month. Progress is counted from what you really do."
          />
        </Card>
      )}
      {data ? (
        <Button
          title="New goal"
          icon="add"
          disabled={items.length >= MAX_GOALS}
          onPress={() => {
            setError(null);
            setEdit('new');
          }}
        />
      ) : null}
      {edit ? (
        <GoalForm
          goal={edit === 'new' ? null : edit}
          side={side}
          linked={linked}
          busy={busy}
          error={error}
          onClose={() => setEdit(null)}
          onSave={async (body) => {
            const ok =
              edit === 'new'
                ? await act('POST', 'goals', body)
                : await act('PATCH', `goals/${edit.goalId}`, body);
            if (ok) setEdit(null);
          }}
        />
      ) : null}
    </>
  );
}

function GoalCard({
  g,
  busy,
  onEdit,
  onToggle,
  onRemove,
}: {
  g: InsightGoal;
  busy: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const unit = hubMetric(g.metric).unit;
  const gap = g.expected === null || g.current === null ? null : g.current - g.expected;
  return (
    <Rise>
      <Glass style={{ padding: space.lg, gap: space.md, overflow: 'hidden' }}>
        <TopLine />
        <View
          testID="goal-card"
          style={{ flexDirection: 'row', gap: space.lg, alignItems: 'center' }}
        >
          <RingM
            percent={g.percent}
            size={88}
            stroke={10}
            color={g.status === 'achieved' ? c.success : undefined}
            label={`${g.percent}% done`}
          >
            <Text variant="heading">{g.percent}%</Text>
          </RingM>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="heading">{goalTitle(g)}</Text>
            <Text variant="label">
              {g.current === null
                ? 'Join SampConnect Network to count this'
                : `${hubValueText(g.current, unit)} of ${hubValueText(g.target, unit)}`}
            </Text>
            {gap !== null ? (
              <Text variant="meta" style={{ color: gap >= 0 ? c.success : c.warning }}>
                {gap === 0
                  ? 'On pace'
                  : `${hubValueText(Math.abs(gap), unit)} ${gap > 0 ? 'ahead of' : 'behind'} an even pace`}
              </Text>
            ) : null}
            <Text variant="meta" tone="subtle">
              {LABEL[g.status]} ·{' '}
              {g.status === 'achieved' && g.achievedAt
                ? `reached ${longDate(g.achievedAt)}`
                : g.status === 'missed'
                  ? `on ${longDate(g.endDay)}`
                  : `by ${longDate(g.endDay)}, ${g.daysLeft} ${g.daysLeft === 1 ? 'day' : 'days'} left`}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title="Edit" kind="quiet" disabled={busy} onPress={onEdit} style={{ flex: 1 }} />
          {g.status === 'active' || g.status === 'paused' || g.status === 'upcoming' ? (
            <Button
              title={g.pausedAt ? 'Resume' : 'Pause'}
              kind="quiet"
              disabled={busy}
              onPress={onToggle}
              style={{ flex: 1 }}
            />
          ) : null}
          <Button
            title="Delete"
            kind="danger"
            disabled={busy}
            onPress={onRemove}
            style={{ flex: 1 }}
          />
        </View>
      </Glass>
    </Rise>
  );
}

function GoalForm({
  goal,
  side,
  linked,
  busy,
  error,
  onClose,
  onSave,
}: {
  goal: InsightGoal | null;
  side: HubSide;
  linked: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (g: GoalInput) => Promise<void>;
}) {
  const today = new Date().toLocaleDateString('en-CA');
  const metrics = GOAL_METRICS.filter(
    (m) =>
      metricOnSide(m, side) && (side === 'work' || linked || !SOCIAL.has(hubMetric(m).section)),
  );
  const [metric, setMetric] = useState<HubMetricId>(goal?.metric ?? metrics[0]!);
  const [target, setTarget] = useState(String(goal?.target ?? 10));
  const [startDay, setStart] = useState(goal?.startDay ?? today);
  const [endDay, setEnd] = useState(goal?.endDay ?? addDays(today, 29));
  const [title, setTitle] = useState(goal?.title ?? '');
  const n = Number(target);
  const bad =
    !Number.isInteger(n) || n < 1 || !isDay(startDay) || !isDay(endDay) || endDay < startDay;
  return (
    <Sheet title={goal ? 'Edit goal' : 'New goal'} onClose={onClose}>
      <Text variant="meta" tone="muted">
        I want to
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {metrics.map((m) => (
          <Pill key={m} label={hubMetric(m).goal!} on={m === metric} onPress={() => setMetric(m)} />
        ))}
      </View>
      <Text variant="meta" tone="subtle">
        {hubMetric(metric).how}
      </Text>
      <Field label="How many" value={target} onChange={setTarget} numeric maxLength={8} />
      <Text variant="meta" tone="muted">
        How long
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {(
          [
            ['1 week', 6],
            ['30 days', 29],
            ['90 days', 89],
            ['1 year', 364],
          ] as const
        ).map(([l, d]) => (
          <Pill
            key={l}
            label={l}
            on={isDay(startDay) && endDay === addDays(startDay, d)}
            onPress={() => setEnd(addDays(isDay(startDay) ? startDay : today, d))}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Field
          label="First day"
          value={startDay}
          onChange={setStart}
          placeholder="YYYY-MM-DD"
          numeric
          maxLength={10}
        />
        <Field
          label="Deadline"
          value={endDay}
          onChange={setEnd}
          placeholder="YYYY-MM-DD"
          numeric
          maxLength={10}
        />
      </View>
      <Field
        label="Your own name for it (optional)"
        value={title}
        onChange={setTitle}
        placeholder={goalTitle({ metric, target: n > 0 ? n : 1 })}
        maxLength={80}
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button
        title={goal ? 'Save' : 'Set goal'}
        busy={busy}
        disabled={bad}
        onPress={() =>
          void onSave({ metric, target: n, startDay, endDay, title: title.trim(), side })
        }
      />
    </Sheet>
  );
}
