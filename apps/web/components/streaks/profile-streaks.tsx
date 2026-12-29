'use client';
import * as React from 'react';
import { NonRedeemable } from '../rewards/policy';
import { Flame } from 'lucide-react';
import type { AchievementPerson, PublicStreaks } from '@sampledge/contracts';
import { usePublicStreaks } from '@/lib/streaks';
import { AchieverDialog, DuelDialog } from './achiever';

/**
 * Streaks and badges on a profile (docs/streaks.md), as the viewer may see them. Hidden
 * entirely when the person keeps them private and you share no friend streak.
 */
export function ProfileStreaks({
  userId,
  isSelf,
  data,
}: {
  userId: string;
  isSelf: boolean;
  /** Already loaded by the profile page (frame and flair), so it isn't fetched twice. */
  data?: PublicStreaks | null;
}) {
  const fetched = usePublicStreaks(data === undefined ? userId : null);
  const s = data === undefined ? fetched : data;
  const [open, setOpen] = React.useState(false);
  const [duel, setDuel] = React.useState<AchievementPerson | null>(null);
  if (!s || (!s.visible && !s.withYou)) return null;
  if (s.visible && !s.streaks.length && !s.badges.length && !s.withYou && !isSelf) return null;
  return (
    <section
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm"
      data-testid="profile-streaks"
    >
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-label font-bold text-text">
          <Flame className="sc-flame size-4 text-[#f97316]" /> Streaks & badges
        </h3>
        {s.tier && s.level ? (
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
            style={{ background: s.tier.color }}
          >
            {s.tier.emoji} Lv {s.level} {s.tier.title}
          </span>
        ) : null}
      </div>
      <NonRedeemable about="all" className="mt-2" />
      {s.visible && s.rank ? (
        <div
          className="mt-3 flex items-center gap-3 rounded-xl p-2.5"
          style={{ background: `${s.rank.color}1f` }}
          data-testid="profile-rank"
        >
          <span className="sc-badge-shine flex size-11 items-center justify-center rounded-full text-2xl">
            {s.rank.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-label font-bold text-text">{s.rank.title}</p>
            <p className="text-meta text-text-muted">{s.rank.description}</p>
          </div>
          {s.flame ? (
            <span className="flex items-center gap-1 text-title font-black text-text">
              <Flame className="sc-flame size-5 text-[#f97316]" /> {s.flame}
            </span>
          ) : null}
        </div>
      ) : null}
      {s.withYou && !isSelf ? (
        <p className="mt-2 rounded-xl bg-[#f97316]/10 px-3 py-2 text-meta font-semibold text-text">
          🔥 {s.withYou}-day friend streak with you
        </p>
      ) : null}
      {s.visible ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {s.streaks.slice(0, 4).map((x) => (
              <div key={x.kind} className="rounded-xl bg-surface-raised p-2.5">
                <p className="text-meta text-text-muted">
                  {x.emoji} {x.title}
                </p>
                <p className="text-title font-black text-text">
                  {x.current > 0 ? '🔥' : ''}
                  {x.current}
                  <span className="ml-1 text-[11px] font-normal text-text-muted">
                    best {x.longest}
                  </span>
                </p>
              </div>
            ))}
          </div>
          {s.badges.length ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {s.badges.slice(0, 10).map((b) => (
                <span
                  key={b.id}
                  title={`${b.title}: ${b.description}`}
                  className="flex size-9 items-center justify-center rounded-full text-lg"
                  style={{ background: `${b.color}26` }}
                >
                  {b.emoji}
                </span>
              ))}
            </div>
          ) : null}
          {s.totalCompleted ? (
            <p className="mt-2 text-[11px] text-text-muted">
              {s.totalCompleted} streaks of 3+ days completed
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mt-3 text-meta font-semibold text-accent hover:underline"
          >
            {isSelf ? 'See my achievement profile' : 'See all achievements, compare or challenge'}
          </button>
          <AchieverDialog
            userId={open ? userId : null}
            onClose={() => setOpen(false)}
            onChallenge={setDuel}
          />
          <DuelDialog person={duel} onClose={() => setDuel(null)} />
        </>
      ) : null}
    </section>
  );
}
