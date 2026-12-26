'use client';
import * as React from 'react';
import type { AchievementPost } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { openAchievement, useStreaksApi } from '@/lib/streaks';
import { ReactButton } from './sphere';
import { RingPhoto } from './sphere-ui';

/**
 * An achievement shared in a chat: read live for each reader, so somebody who may not see it
 * sees nothing of it (docs/streaks.md → StreakSphere).
 */
export function AchievementLinkCard({ postId, own }: { postId: string; own: boolean }) {
  const api = useStreaksApi();
  const [p, setP] = React.useState<AchievementPost | null>(null);
  const [gone, setGone] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    api.post(postId).then(
      (d) => live && setP(d),
      () => live && setGone(true),
    );
    return () => {
      live = false;
    };
  }, [api, postId]);
  const frame = cn(
    'mt-1 w-[min(340px,100%)] rounded-2xl border bg-surface shadow-sm',
    own ? 'ml-auto border-accent/30' : 'border-border',
  );
  if (gone)
    return (
      <p className={cn(frame, 'px-3 py-2.5 text-meta text-text-muted')}>
        This achievement isn’t shared with you, or it was taken down.
      </p>
    );
  if (!p) return null;
  return (
    <div className={frame} data-testid="achievement-link-card">
      <button
        type="button"
        onClick={() => openAchievement(p.id)}
        className="flex w-full items-center gap-3 rounded-t-2xl p-3.5 text-left text-white"
        style={{
          background: `linear-gradient(120deg, color-mix(in srgb, ${p.color} 45%, #1e1b4b), #1e1b4b)`,
        }}
      >
        <span className="sc-badge-shine flex size-14 shrink-0 items-center justify-center rounded-full bg-white/15 text-3xl">
          {p.badge?.emoji ?? p.emoji}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-meta text-white/90">{p.person.name}</span>
          <span className="block text-label font-black leading-tight">{p.title}</span>
          {p.points ? (
            <span className="block text-[11px] text-white/90">
              +{p.points.toLocaleString()} points
            </span>
          ) : null}
        </span>
      </button>
      <div className="flex items-center justify-between gap-2 px-2 py-1.5">
        {p.can.react ? (
          <ReactButton
            mine={p.myReaction}
            onPick={(r) => void api.react(p.id, r).then(setP, () => undefined)}
          />
        ) : (
          <span className="px-2">
            <RingPhoto person={p.person} days={p.streakNow} size="sm" />
          </span>
        )}
        {p.reactionCount ? (
          <span className="pe-2 text-meta text-text-muted">{p.reactionCount} cheering</span>
        ) : null}
      </div>
    </div>
  );
}
