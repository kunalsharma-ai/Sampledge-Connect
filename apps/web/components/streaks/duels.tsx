'use client';
import * as React from 'react';
import { Swords, Users } from 'lucide-react';
import { type ChallengePeople, type StreakDuel } from '@sampledge/contracts';
import { Button, PersonLink, cn, useToast } from '@sampledge/ui';
import { useDuels, useStreaksApi } from '@/lib/streaks';
import { fmtDay } from './flame';
import { RingPhoto } from './sphere-ui';

const RESULT = {
  won: 'You won 🏆',
  lost: 'They kept more days',
  both: 'You both made it 🎉',
  tie: 'A tie',
} as const;
const STATUS: Record<Exclude<StreakDuel['status'], 'done' | 'active'>, string> = {
  pending: 'Waiting for an answer',
  declined: 'Declined',
  cancelled: 'Ended early',
  expired: 'Never answered',
};

/** Streak challenges between you and one other person. */
export function Duels({ focus }: { focus?: string | null }) {
  const api = useStreaksApi();
  const { data, reload } = useDuels();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const [all, setAll] = React.useState(false);
  const answer = async (id: string, a: 'accept' | 'decline' | 'cancel') => {
    setBusy(true);
    try {
      await api.answerDuel(id, a);
      await reload();
      if (a === 'accept') toast({ tone: 'success', title: 'It’s on! It starts tomorrow.' });
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const live = data?.filter((d) => d.status === 'pending' || d.status === 'active') ?? [];
  const past = data?.filter((d) => !live.includes(d)) ?? [];
  const list = [...live, ...(all ? past : past.slice(0, focus ? 3 : 2))];
  return (
    <section data-testid="duels">
      <h2 className="mb-2 flex items-center gap-1.5 text-title font-bold text-text">
        <Swords className="size-5 text-[#f97316]" aria-hidden /> You against someone
      </h2>
      {data && !data.length ? (
        <p className="rounded-2xl border border-dashed border-border p-4 text-center text-meta text-text-muted">
          Open anyone’s achievements and press Challenge to keep a streak together for 7, 14 or 30
          days.
        </p>
      ) : null}
      <ul className="grid gap-3 lg:grid-cols-2">
        {list.map((d) => (
          <li
            key={d.id}
            className={cn(
              'rounded-2xl border bg-surface p-4',
              focus === d.id ? 'border-accent' : 'border-border',
            )}
            data-testid="duel"
          >
            <p className="flex items-center justify-between gap-2 text-meta text-text-muted">
              <span className="font-semibold text-text">
                {d.emoji} {d.title}, {d.days} days
              </span>
              <span>
                {d.status === 'active'
                  ? `${fmtDay(d.start!)} to ${fmtDay(d.end!)}`
                  : d.status === 'done'
                    ? RESULT[d.result!]
                    : STATUS[d.status]}
              </span>
            </p>
            {([d.me, d.them] as const).map((side) => (
              <div key={side.person.userId} className="mt-3 flex items-center gap-3">
                <RingPhoto person={side.person} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between text-meta text-text">
                    <span className="truncate font-semibold">
                      {side.person.me ? (
                        'You'
                      ) : (
                        <PersonLink userId={side.person.userId} name={side.person.name} />
                      )}
                    </span>
                    <b className="tabular-nums">
                      {side.days.length}/{d.days}
                    </b>
                  </span>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-raised">
                    <span
                      className="block h-full rounded-full transition-[width] duration-700"
                      style={{
                        width: `${(side.days.length / d.days) * 100}%`,
                        background: side.person.me ? '#f97316' : '#8b5cf6',
                      }}
                    />
                  </span>
                </span>
              </div>
            ))}
            {d.status === 'pending' && !d.mine ? (
              <div className="mt-3 flex gap-2">
                <Button size="sm" disabled={busy} onClick={() => void answer(d.id, 'accept')}>
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void answer(d.id, 'decline')}
                >
                  Not now
                </Button>
              </div>
            ) : d.status === 'active' || d.status === 'pending' ? (
              <Button
                size="sm"
                variant="ghost"
                className="mt-2"
                disabled={busy}
                onClick={() => void answer(d.id, 'cancel')}
              >
                End challenge
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {!all && past.length > 2 ? (
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => setAll(true)}>
          Show {past.length - 2} earlier
        </Button>
      ) : null}
    </section>
  );
}

/** Who else is on a community challenge. */
export function ChallengePeopleLine({ id }: { id: string }) {
  const api = useStreaksApi();
  const [d, setD] = React.useState<ChallengePeople | null>(null);
  const [busy, setBusy] = React.useState(false);
  if (!d)
    return (
      <button
        type="button"
        disabled={busy}
        className="mt-3 inline-flex items-center gap-1 self-start text-meta font-semibold text-accent hover:underline"
        onClick={() => {
          setBusy(true);
          api
            .challengePeople(id)
            .then(setD, () => undefined)
            .finally(() => setBusy(false));
        }}
      >
        <Users className="size-3.5" aria-hidden /> Who’s taking part
      </button>
    );
  return (
    <div className="mt-3 border-t border-border pt-3">
      <p className="text-meta text-text-muted">
        {d.joined} taking part · {d.completed} finished
      </p>
      <ul className="mt-2 flex flex-col gap-2">
        {d.people.slice(0, 5).map((p) => (
          <li key={p.person.userId} className="flex items-center gap-2">
            <RingPhoto person={p.person} size="sm" />
            <span className="min-w-0 flex-1 truncate text-meta text-text">
              {p.person.me ? 'You' : <PersonLink userId={p.person.userId} name={p.person.name} />}
            </span>
            <span className="text-meta font-bold text-text">{p.done ? '✓' : `${p.pct}%`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
