'use client';
import * as React from 'react';
import {
  CHALLENGE_LEVELS,
  CHALLENGE_METRICS,
  ChallengeSchema,
  activityInfo,
  type ActivityId,
  type Challenge,
  type ChallengeMetric,
} from '@sampledge/contracts';
import { Button, Input } from '@sampledge/ui';

export const newChallenge = (): Challenge => ({
  id: `c-${Date.now().toString(36)}`,
  title: '',
  description: '',
  emoji: '🎯',
  color: '#f97316',
  level: 'beginner',
  metric: 'chat',
  goal: 5,
  repeat: 'week',
  from: null,
  to: null,
  points: 50,
  badge: false,
  status: 'published',
});

export function metricLabel(m: ChallengeMetric): string {
  if (m === 'active_days') return 'Active days';
  if (m === 'points') return 'SampCoins earned';
  if (m === 'streak') return 'Days in a row (SampConnect streak)';
  const i = activityInfo(m as ActivityId);
  return `${i.emoji} ${i.title}`;
}

const field =
  'h-9 w-full rounded-md border border-border bg-surface-sunken px-2 text-label text-text';

/** Create or change a challenge (Console → Streaks & rewards, and a company's own). */
export function ChallengeForm({
  value,
  busy,
  onSave,
  onCancel,
  noPoints = false,
}: {
  /** A company's own challenge: progress and a badge, no points. */
  noPoints?: boolean;
  value: Challenge;
  busy?: boolean;
  onSave: (c: Challenge) => void | Promise<void>;
  onCancel: () => void;
}) {
  const [c, setC] = React.useState(value);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setC(value);
    setError(null);
  }, [value]);
  const set = (p: Partial<Challenge>) => setC({ ...c, ...p });
  const num = (v: string, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const labelled = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <label className="flex flex-col gap-1 text-meta text-text-muted">
      {label}
      {children}
    </label>
  );
  return (
    <form
      className="mt-3 grid gap-3 rounded-2xl border border-border bg-surface-raised p-4 sm:grid-cols-4"
      data-testid="challenge-form"
      onSubmit={(e) => {
        e.preventDefault();
        const r = ChallengeSchema.safeParse(c);
        if (!r.success) {
          const i = r.error.issues[0]!;
          const name = String(i.path[0] ?? '');
          return setError(
            name === 'title'
              ? 'Give the challenge a name'
              : `${name ? `${name}: ` : ''}${i.message}`,
          );
        }
        setError(null);
        void onSave(r.data);
      }}
    >
      {/* Plain function calls, not components: the inputs keep their focus while typing. */}
      <div className="sm:col-span-2">
        {labelled({
          label: 'Name',
          children: (
            <Input
              value={c.title}
              maxLength={60}
              onChange={(e) => set({ title: e.target.value })}
            />
          ),
        })}
      </div>
      {labelled({
        label: 'Icon',
        children: (
          <Input value={c.emoji} maxLength={12} onChange={(e) => set({ emoji: e.target.value })} />
        ),
      })}
      {labelled({
        label: 'Colour',
        children: (
          <input
            type="color"
            value={c.color}
            onChange={(e) => set({ color: e.target.value })}
            className="h-9 w-full rounded-md border border-border bg-surface-sunken p-1"
          />
        ),
      })}
      <div className="sm:col-span-4">
        {labelled({
          label: 'Description',
          children: (
            <Input
              value={c.description}
              maxLength={200}
              onChange={(e) => set({ description: e.target.value })}
            />
          ),
        })}
      </div>
      {labelled({
        label: 'What counts',
        children: (
          <select
            className={field}
            value={c.metric}
            onChange={(e) => set({ metric: e.target.value as ChallengeMetric })}
          >
            {CHALLENGE_METRICS.map((m) => (
              <option key={m} value={m}>
                {metricLabel(m)}
              </option>
            ))}
          </select>
        ),
      })}
      {labelled({
        label: 'Goal',
        children: (
          <input
            className={field}
            inputMode="numeric"
            value={c.goal}
            onChange={(e) => set({ goal: num(e.target.value, 100_000) })}
          />
        ),
      })}
      {labelled({
        label: 'Level',
        children: (
          <select
            className={`${field} capitalize`}
            value={c.level}
            onChange={(e) => set({ level: e.target.value as Challenge['level'] })}
          >
            {CHALLENGE_LEVELS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        ),
      })}
      {noPoints
        ? null
        : labelled({
            label: 'SampCoins',
            children: (
              <input
                className={field}
                inputMode="numeric"
                value={c.points}
                onChange={(e) => set({ points: num(e.target.value, 10_000) })}
              />
            ),
          })}
      {labelled({
        label: 'Runs',
        children: (
          <select
            className={field}
            value={c.repeat}
            onChange={(e) => set({ repeat: e.target.value as Challenge['repeat'] })}
          >
            <option value="day">Every day</option>
            <option value="week">Every week</option>
            <option value="month">Every month</option>
            <option value="once">Once, between two dates</option>
          </select>
        ),
      })}
      {labelled({
        label: c.repeat === 'once' ? 'First day' : 'Starts (optional)',
        children: (
          <input
            type="date"
            className={field}
            value={c.from ?? ''}
            onChange={(e) => set({ from: e.target.value || null })}
          />
        ),
      })}
      {labelled({
        label: c.repeat === 'once' ? 'Last day' : 'Stops (optional)',
        children: (
          <input
            type="date"
            className={field}
            value={c.to ?? ''}
            onChange={(e) => set({ to: e.target.value || null })}
          />
        ),
      })}
      {labelled({
        label: 'Status',
        children: (
          <select
            className={field}
            value={c.status}
            onChange={(e) => set({ status: e.target.value as Challenge['status'] })}
          >
            <option value="published">Published</option>
            <option value="paused">Paused</option>
            <option value="draft">Draft</option>
          </select>
        ),
      })}
      <label className="flex items-center gap-2 text-label text-text sm:col-span-2">
        <input
          type="checkbox"
          checked={c.badge}
          onChange={(e) => set({ badge: e.target.checked })}
        />
        Also gives a badge that is kept for good
      </label>
      <div className="flex items-center justify-end gap-2 sm:col-span-2">
        {error ? <span className="text-meta text-danger">{error}</span> : null}
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={busy}>
          Save challenge
        </Button>
      </div>
    </form>
  );
}
