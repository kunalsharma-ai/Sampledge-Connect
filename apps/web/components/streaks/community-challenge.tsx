'use client';
import * as React from 'react';
import type { CommunityChallenge } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useStreaksApi } from '@/lib/streaks';
import { useEngineChange } from '@/lib/engine';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * A community's weekly challenge (docs/streaks.md → Community challenges): members keep the
 * conversation going together. Each member counts once a day per group, for real messages.
 */
export function CommunityChallengeCard({ communityId }: { communityId: string }) {
  const api = useStreaksApi();
  const [c, setC] = React.useState<CommunityChallenge | null>(null);
  const load = React.useCallback(() => {
    api
      .community(communityId)
      .then(setC)
      .catch(() => setC(null));
  }, [api, communityId]);
  React.useEffect(load, [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEngineChange(['streaks'], () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(load, 1500);
  });
  if (!c) return null;
  const pct = Math.min(100, Math.round((c.progress / c.goal) * 100));
  const max = Math.max(c.dayNeeds, ...c.days.map((d) => d.active));
  return (
    <section
      data-testid="community-challenge"
      className="sc-pop-in relative overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-sm"
    >
      <div className="pointer-events-none absolute -right-8 -top-8 size-32 rounded-full bg-[#06b6d4]/15 blur-2xl" />
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-overline uppercase text-text-muted">Weekly challenge</p>
          <h3 className="text-title font-bold text-text">
            {c.done ? '🎉 Challenge complete!' : 'Keep the conversation going together'}
          </h3>
          <p className="text-meta text-text-muted">
            Each member counts once a day per group, for real messages. Goal: {c.goal} this week.
          </p>
        </div>
        <div className="rounded-2xl bg-surface-raised px-3 py-2 text-center">
          <p className="flex items-center justify-center gap-1 text-2xl font-black text-text">
            <span aria-hidden className={c.streak > 0 ? 'sc-flame' : undefined}>
              🔥
            </span>
            {c.streak}
          </p>
          <p className="text-[11px] text-text-muted">day community streak</p>
        </div>
      </div>
      <div className="relative mt-3">
        <div className="flex items-baseline justify-between text-meta">
          <span className="font-semibold text-text">
            {c.progress}/{c.goal}
          </span>
          <span className="text-text-muted">{pct}%</span>
        </div>
        <div
          className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-raised"
          role="progressbar"
          aria-label="Weekly challenge"
          aria-valuemin={0}
          aria-valuemax={c.goal}
          aria-valuenow={c.progress}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#06b6d4] via-[#8b5cf6] to-[#ec4899] transition-[width] duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <div className="relative mt-3 grid grid-cols-7 gap-1.5" aria-label="Active members per day">
        {c.days.map((d, i) => (
          <div key={d.day} className="flex flex-col items-center gap-1">
            <div className="flex h-12 w-full items-end overflow-hidden rounded-md bg-surface-raised">
              <div
                className={cn(
                  'w-full rounded-md',
                  d.active >= c.dayNeeds ? 'bg-[#06b6d4]' : 'bg-[#06b6d4]/40',
                )}
                style={{ height: `${Math.round((d.active / max) * 100)}%` }}
                title={`${d.active} active`}
              />
            </div>
            <span className="text-[11px] text-text-muted">{WEEKDAYS[i]}</span>
          </div>
        ))}
      </div>
      <p className="relative mt-2 text-[11px] text-text-muted">
        A day keeps the community streak when {c.dayNeeds}+ members take part.
      </p>
    </section>
  );
}
