'use client';
import * as React from 'react';
import { Check, Sprout } from 'lucide-react';
import { tapHabit } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useJourney } from '@/lib/journey';
import { CardEmpty, CardError, CardLoading, Meter, MyCard } from '../myspace/parts';
import type { MySpaceEnv } from '../myspace/widgets';

/** My Journey on MySpace: what the person chose in its Settings → Layout. Only they see it. */
export function JourneyWidget({ env }: { env: MySpaceEnv }) {
  const { s, view: v, loading, error, reload, actions } = useJourney();
  const open = () => env.go('journey');
  const show = s?.prefs.widgets ?? [];
  const day = (id: string) => v?.by.get(id)?.get(s!.today);
  return (
    <MyCard
      tone="journey"
      icon={Sprout}
      title="My Journey"
      subtitle="Only you see this"
      action={{ label: 'Open', run: open }}
      testId="myspace-journey"
    >
      {error ? (
        <CardError text="My Journey didn’t load." retry={() => void reload()} />
      ) : loading || !s || !v ? (
        <CardLoading rows={3} />
      ) : !s.habits.length && !s.goals.length ? (
        <CardEmpty
          emoji="🌱"
          text="Start a small habit or set a goal."
          action={{ label: 'Start', run: open }}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {show.includes('streak') || show.includes('progress') ? (
            <button
              type="button"
              onClick={open}
              className="grid w-full grid-cols-2 gap-2 text-start"
            >
              {show.includes('streak') ? (
                <span className="rounded-xl border border-border px-3 py-2">
                  <span className="block font-display text-h3 font-bold tabular-nums text-text">
                    🔥 {s.streak.current}
                  </span>
                  <span className="text-meta text-text-muted">day streak</span>
                </span>
              ) : null}
              {show.includes('progress') ? (
                <span className="rounded-xl border border-border px-3 py-2">
                  <span className="block font-display text-h3 font-bold tabular-nums text-text">
                    {v.weekPercent === null ? '–' : `${v.weekPercent}%`}
                  </span>
                  <span className="text-meta text-text-muted">of this week’s plan</span>
                </span>
              ) : null}
            </button>
          ) : null}
          {show.includes('habits') && v.today.length ? (
            <ul className="flex flex-col gap-1">
              {[...v.today]
                .sort(
                  (a, b) =>
                    Number(day(a.habitId)?.done ?? false) - Number(day(b.habitId)?.done ?? false),
                )
                .slice(0, env.compact ? 3 : 5)
                .map((h) => {
                  const done = !!day(h.habitId)?.done;
                  return (
                    <li key={h.habitId} className="flex items-center gap-2 text-label font-normal">
                      <span aria-hidden>{h.icon}</span>
                      <span
                        className={cn(
                          'min-w-0 flex-1 truncate',
                          done ? 'text-text-muted line-through' : 'text-text',
                        )}
                      >
                        {h.name}
                      </span>
                      <button
                        type="button"
                        aria-pressed={done}
                        aria-label={`${h.name}, ${done ? 'done' : 'mark as done'}`}
                        onClick={() => {
                          const l = tapHabit(h, day(h.habitId), s.today);
                          if (l) void actions.log(h.habitId, s.today, l);
                          else open();
                        }}
                        className={cn(
                          'grid size-9 place-items-center rounded-full border-2 transition-colors',
                          done
                            ? 'border-transparent bg-[#059669] text-white'
                            : 'border-border-strong text-transparent hover:text-text-subtle',
                        )}
                      >
                        <Check className="size-5" />
                      </button>
                    </li>
                  );
                })}
            </ul>
          ) : null}
          {show.includes('goals')
            ? v.goals.slice(0, 3).map((g) => (
                <button key={g.goalId} type="button" onClick={open} className="w-full text-start">
                  <span className="mb-1 flex gap-2 text-label font-normal text-text">
                    <span className="min-w-0 flex-1 truncate">
                      {g.icon} {g.title}
                    </span>
                    <span className="tabular-nums text-text-muted">{g.progress}%</span>
                  </span>
                  <Meter value={g.progress / 100} tone="journey" label={g.title} />
                </button>
              ))
            : null}
        </div>
      )}
    </MyCard>
  );
}
