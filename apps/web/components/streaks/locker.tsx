'use client';
import { useDetailMaybe } from './details';
import * as React from 'react';
import { Check, Lock, Sparkles } from 'lucide-react';
import {
  LOCKER_KINDS,
  lockerItem,
  type LockerItem,
  type LockerKind,
  type LockerView,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { useStreaksApi } from '@/lib/streaks';
import { useEngineChange } from '@/lib/engine';
import { Confetti } from '../celebrations/effects';

const KIND_TITLE: Record<LockerKind, { title: string; hint: string }> = {
  frame: { title: 'Profile frames', hint: 'An animated ring around your profile photo' },
  flair: { title: 'Name flair', hint: 'A chip beside your name on your profile' },
  effect: { title: 'Celebration effects', hint: 'The confetti of your milestone moments' },
};

/** Conic gradient for a frame (also used on the profile photo). */
export function frameGradient(id: string | null | undefined): string | null {
  const it = lockerItem(id);
  if (!it || it.kind !== 'frame') return null;
  return `conic-gradient(from 0deg, ${[...it.colors, it.colors[0]].join(', ')})`;
}

/** The flair chip beside a name. */
export function FlairChip({
  id,
  className,
}: {
  id: string | null | undefined;
  className?: string;
}) {
  const it = lockerItem(id);
  if (!it || it.kind !== 'flair') return null;
  return (
    <span
      data-testid="profile-flair"
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-3 py-1 text-label font-semibold text-text',
        className,
      )}
      style={{ background: `${it.colors[0]}26`, boxShadow: `inset 0 0 0 1px ${it.colors[0]}66` }}
    >
      <span aria-hidden>{it.emoji}</span>
      {it.title}
    </span>
  );
}

/** Confetti colours of your chosen celebration effect. */
export function effectColors(id: string | null | undefined): readonly string[] | null {
  const it = lockerItem(id);
  return it && it.kind === 'effect' ? it.colors : null;
}

function Preview({ it, initials }: { it: LockerItem; initials: string }) {
  if (it.kind === 'frame')
    return (
      <span className="relative grid size-16 place-items-center">
        <span
          aria-hidden
          className="absolute inset-0 rounded-full motion-safe:animate-[spin_7s_linear_infinite]"
          style={{ background: frameGradient(it.id)!, boxShadow: `0 0 18px ${it.colors[1]}66` }}
        />
        <span className="relative grid size-[54px] place-items-center rounded-full bg-surface text-label font-bold text-text">
          {initials}
        </span>
      </span>
    );
  if (it.kind === 'flair')
    return (
      <span className="flex h-16 items-center">
        <FlairChip id={it.id} />
      </span>
    );
  return (
    <span className="flex h-16 items-center gap-1">
      {it.colors.slice(0, 5).map((c) => (
        <span key={c} className="size-3 rotate-12 rounded-[3px]" style={{ background: c }} />
      ))}
    </span>
  );
}

export function LockerTab({ initials = 'Me' }: { initials?: string }) {
  const api = useStreaksApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<LockerView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [burst, setBurst] = React.useState<readonly string[] | null>(null);
  const detail = useDetailMaybe();
  const load = React.useCallback(() => {
    api
      .locker()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [api]);
  React.useEffect(load, [load]);
  useEngineChange(['streaks'], load);

  const equip = async (it: LockerItem, on: boolean) => {
    setBusy(it.id);
    try {
      setData(
        await api.equip({ [it.kind]: on ? it.id : it.kind === 'effect' ? 'effect-classic' : null }),
      );
      if (on && it.kind === 'effect') {
        setBurst(it.colors);
        setTimeout(() => setBurst(null), 2200);
      }
      toast({ tone: 'success', title: on ? `${it.title} is on` : `${it.title} is off` });
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  if (error && !data)
    return (
      <StateView
        state="error"
        title="Your locker didn’t load"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!data) return <div className="h-64 animate-pulse rounded-2xl bg-surface-raised" />;
  return (
    <div className="flex flex-col gap-5" data-testid="streaks-locker">
      {burst ? (
        <Confetti colors={burst} className="pointer-events-none fixed inset-0 z-50 size-full" />
      ) : null}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-4">
        <Sparkles className="size-6 text-[#a855f7]" />
        <p className="text-label text-text">
          <b>{data.unlockedCount}</b> of {data.items.length} rewards unlocked. Earn more with levels
          and badges, or unlock some with SampCoins. Rewards are just for fun: no money involved,
          and you keep them even if a streak ends.
        </p>
      </div>
      {LOCKER_KINDS.map((kind) => {
        const list = data.items.filter((i) => i.kind === kind);
        return (
          <section key={kind}>
            <div className="mb-2 flex items-baseline gap-2">
              <h3 className="text-title font-bold text-text">{KIND_TITLE[kind].title}</h3>
              <span className="text-meta text-text-muted">{KIND_TITLE[kind].hint}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {list.map((it) => {
                const on = data.equipped[kind] === it.id;
                return (
                  <div
                    key={it.id}
                    data-testid={`locker-${it.id}`}
                    className={cn(
                      'sc-pop-in relative flex flex-col items-center gap-2 rounded-2xl border bg-surface p-3 text-center transition',
                      on ? 'border-accent ring-2 ring-accent/40' : 'border-border',
                      !it.unlocked && 'opacity-60',
                    )}
                  >
                    {!it.unlocked ? (
                      <Lock
                        className="absolute right-2 top-2 size-3.5 text-text-muted"
                        aria-label="Locked"
                      />
                    ) : null}
                    <div className={cn(!it.unlocked && 'grayscale')}>
                      <Preview it={it} initials={initials} />
                    </div>
                    {kind !== 'flair' ? (
                      <p className="text-label font-semibold text-text">
                        {it.emoji} {it.title}
                      </p>
                    ) : null}
                    {it.unlocked ? (
                      <Button
                        size="sm"
                        variant={on ? 'secondary' : 'primary'}
                        loading={busy === it.id}
                        disabled={on && kind === 'effect'}
                        onClick={() => void equip(it, !on)}
                      >
                        {on ? (
                          <>
                            <Check /> {kind === 'effect' ? 'In use' : 'Take off'}
                          </>
                        ) : (
                          'Use'
                        )}
                      </Button>
                    ) : it.cost ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => detail?.open({ kind: 'option', id: it.id })}
                      >
                        Unlock · {it.cost} SC
                      </Button>
                    ) : (
                      <p className="text-[11px] leading-snug text-text-muted">{it.how}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
