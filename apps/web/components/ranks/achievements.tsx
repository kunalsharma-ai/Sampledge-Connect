'use client';
import * as React from 'react';
import { ACHIEVEMENT_GROUPS, type MyGames } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { SampCoin } from '../coin/coin';
import { Medal } from '../games/game-art';

type Item = MyGames['achievements'][number];
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Achievements by kind: how to get each, how far you are, the date and its SampCoins. */
export function Achievements({
  items,
  share,
}: {
  items: Item[];
  share?: (a: Item) => React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5" data-testid="achievements">
      {ACHIEVEMENT_GROUPS.map((g) => {
        const list = items.filter((a) => a.group === g.id);
        if (!list.length) return null;
        return (
          <div key={g.id}>
            <h3 className="mb-2 text-label font-bold text-text-muted">{g.title}</h3>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((a) => (
                <li
                  key={a.id}
                  className={cn(
                    'flex items-center gap-3 rounded-2xl border p-3',
                    a.earnedAt ? 'border-warning/50 bg-warning/10' : 'border-border bg-surface',
                  )}
                  data-testid={`achievement-${a.id}`}
                >
                  <span className={a.earnedAt ? undefined : 'opacity-50 grayscale'}>
                    <Medal id={a.id} emoji={a.emoji} size={52} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-label font-bold leading-tight">{a.title}</span>
                      {a.coins ? (
                        <span className="shrink-0 text-meta font-bold">
                          <SampCoin /> {a.coins} SC
                        </span>
                      ) : null}
                    </div>
                    <p className="text-meta text-text-muted">{a.description}</p>
                    {a.earnedAt ? (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-meta font-semibold">
                        Earned {day(a.earnedAt)} {share?.(a)}
                      </div>
                    ) : a.target > 1 ? (
                      <div className="mt-1.5 flex items-center gap-2 text-meta tabular-nums text-text-muted">
                        <span
                          className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-raised"
                          aria-hidden
                        >
                          <span
                            className="block h-full rounded-full bg-accent"
                            style={{ width: `${(a.have / a.target) * 100}%` }}
                          />
                        </span>
                        {a.have} / {a.target}
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
