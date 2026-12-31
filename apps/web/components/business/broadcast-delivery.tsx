'use client';
import * as React from 'react';
import { Bell, Plus, X } from 'lucide-react';
import {
  CHANNEL_GUIDES,
  MAX_REMINDERS,
  REMINDER_WHO,
  REMINDER_WHO_LABELS,
  type BroadcastBatch,
  type BroadcastChannel,
  type BroadcastReminder,
  type BroadcastStats,
  type MarketingTemplate,
} from '@sampledge/contracts';
import { Button, Input, cn } from '@sampledge/ui';

const selectCls =
  'h-10 rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** "3 days", "5 hours". */
export const afterLabel = (h: number) => {
  const [n, unit] = h % 24 === 0 ? [h / 24, 'day'] : [h, 'hour'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
};
const minutesLabel = (m: number) =>
  m % 60 === 0 && m >= 60 ? `${m / 60} hour${m === 60 ? '' : 's'}` : `${m} minutes`;
export const batchLabel = (b: BroadcastBatch) =>
  `${b.size.toLocaleString()} people every ${minutesLabel(b.everyMinutes)}`;

/** Batches and reminders of a broadcast (docs/broadcasts.md → Batches, Reminders). */
export function DeliveryEditor({
  batch,
  reminders,
  channels,
  templates,
  repeating,
  onBatch,
  onReminders,
}: {
  batch: BroadcastBatch | null;
  reminders: BroadcastReminder[];
  /** The channels this broadcast uses. */
  channels: BroadcastChannel[];
  templates: MarketingTemplate[];
  repeating: boolean;
  onBatch: (b: BroadcastBatch | null) => void;
  onReminders: (r: BroadcastReminder[]) => void;
}) {
  const set = (i: number, p: Partial<BroadcastReminder>) =>
    onReminders(reminders.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const last = reminders.at(-1)?.afterHours ?? 0;
  return (
    <>
      <fieldset className="grid gap-2" data-testid="broadcast-batches">
        <legend className="mb-1 text-label text-text">Batches</legend>
        <label className="flex items-center gap-2 text-label text-text">
          <input
            type="checkbox"
            checked={!!batch}
            onChange={(e) => onBatch(e.target.checked ? { size: 100, everyMinutes: 15 } : null)}
          />
          Send in groups instead of all at once
        </label>
        {batch ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-label text-text-muted">
              <Input
                type="number"
                min={1}
                max={50000}
                aria-label="People in a batch"
                className="w-28"
                value={batch.size}
                onChange={(e) =>
                  onBatch({
                    ...batch,
                    size: Math.min(50_000, Math.max(1, Number(e.target.value) || 1)),
                  })
                }
              />
              people, then wait
              <Input
                type="number"
                min={1}
                max={10080}
                aria-label="Minutes between batches"
                className="w-24"
                value={batch.everyMinutes}
                onChange={(e) =>
                  onBatch({
                    ...batch,
                    everyMinutes: Math.min(10_080, Math.max(1, Number(e.target.value) || 1)),
                  })
                }
              />
              minutes
            </div>
            <p className="text-meta text-text-muted">
              The next batch starts by itself until everyone has been reached. You can pause, resume
              or cancel in between.
            </p>
          </>
        ) : null}
      </fieldset>
      <fieldset className="grid gap-2" data-testid="broadcast-reminders">
        <legend className="mb-1 text-label text-text">Reminders</legend>
        {repeating ? (
          <p className="text-meta text-text-muted">A repeating broadcast has no reminders.</p>
        ) : (
          <>
            {reminders.map((r, i) => {
              const days = r.afterHours % 24 === 0;
              return (
                <div key={i} className="grid gap-2 rounded-lg border border-border p-2">
                  <div className="flex flex-wrap items-center gap-2 text-label text-text-muted">
                    <Bell className="size-4" />
                    After
                    <Input
                      type="number"
                      min={1}
                      aria-label={`Reminder ${i + 1} after`}
                      className="w-20"
                      value={days ? r.afterHours / 24 : r.afterHours}
                      onChange={(e) => {
                        const n = Math.max(1, Number(e.target.value) || 1);
                        set(i, { afterHours: Math.min(1440, days ? n * 24 : n) });
                      }}
                    />
                    <select
                      aria-label={`Reminder ${i + 1} unit`}
                      className={selectCls}
                      value={days ? 'd' : 'h'}
                      onChange={(e) =>
                        set(i, {
                          afterHours:
                            e.target.value === 'd'
                              ? Math.min(1440, r.afterHours * 24)
                              : Math.max(1, r.afterHours / 24),
                        })
                      }
                    >
                      <option value="d">days</option>
                      <option value="h">hours</option>
                    </select>
                    to who
                    <select
                      aria-label={`Reminder ${i + 1} for`}
                      className={cn(selectCls, 'min-w-0 flex-1')}
                      value={r.who}
                      onChange={(e) => set(i, { who: e.target.value as 'no_answer' })}
                    >
                      {REMINDER_WHO.map((w) => (
                        <option key={w} value={w}>
                          {REMINDER_WHO_LABELS[w].toLowerCase()}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove reminder ${i + 1}`}
                      onClick={() => onReminders(reminders.filter((_, j) => j !== i))}
                    >
                      <X />
                    </Button>
                  </div>
                  {channels.map((ch) => (
                    <label key={ch} className="flex items-center gap-2 text-meta text-text-muted">
                      <span className="w-24 shrink-0">{CHANNEL_GUIDES[ch].label}</span>
                      <select
                        aria-label={`Reminder ${i + 1} ${CHANNEL_GUIDES[ch].label} message`}
                        className={cn(selectCls, 'min-w-0 flex-1')}
                        value={r.content.find((c) => c.channel === ch)?.templateId ?? ''}
                        onChange={(e) =>
                          set(i, {
                            content: [
                              ...r.content.filter((c) => c.channel !== ch),
                              ...(e.target.value
                                ? [{ channel: ch, templateId: e.target.value }]
                                : []),
                            ],
                          })
                        }
                      >
                        <option value="">The same message again</option>
                        {templates
                          .filter((t) => t.channel === ch && t.usable)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  ))}
                </div>
              );
            })}
            {reminders.length < MAX_REMINDERS ? (
              <Button
                size="sm"
                variant="secondary"
                className="w-fit"
                onClick={() =>
                  onReminders([
                    ...reminders,
                    { afterHours: Math.min(1440, last + 48), who: 'no_answer', content: [] },
                  ])
                }
              >
                <Plus /> Add reminder
              </Button>
            ) : null}
            <p className="text-meta text-text-muted">
              Up to {MAX_REMINDERS}. Whoever answers, finishes or opts out gets no more of them.
            </p>
          </>
        )}
      </fieldset>
    </>
  );
}

/** What people pressed, by button. */
export function AnswerBars({ stats }: { stats: BroadcastStats }) {
  const rows = Object.entries(stats.answers).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return null;
  const total = rows.reduce((n, [, v]) => n + v, 0);
  return (
    <section className="rounded-xl border border-border p-3" data-testid="broadcast-answers">
      <h3 className="mb-2 text-label font-semibold text-text">Answers</h3>
      <ul className="grid gap-2">
        {rows.map(([label, n]) => (
          <li key={label} className="text-meta">
            <div className="flex justify-between gap-2 text-text">
              <span className="truncate">{label}</span>
              <span className="tabular-nums">
                {n} · {Math.round((n / total) * 100)}%
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${(n / total) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
