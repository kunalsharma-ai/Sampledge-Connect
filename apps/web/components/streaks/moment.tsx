'use client';
import * as React from 'react';
import { X } from 'lucide-react';
import type { StreakCelebration, StreakMoments, StreakView } from '@sampledge/contracts';
import { Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { useAccountView } from '@/lib/auth';
import { useStreakMoments, useStreaksApi } from '@/lib/streaks';
import { Confetti } from '../celebrations/effects';
import { CountUp, FlameBadge, canRestore, restoreText } from './flame';
import { effectColors } from './locker';
import { Emblem } from '../ranks/emblem';

const CONFETTI = ['#f97316', '#ec4899', '#c4693d', '#fbbf24', '#10b981', '#fdc943'];

/** Moments worth a full screen; the rest is a small card that leaves by itself. */
const BIG: readonly StreakCelebration['kind'][] = [
  'broken',
  'restored',
  'rank_games',
  'rank_brain',
  'rank',
  'milestone',
];
const ORDER: readonly StreakCelebration['kind'][] = [
  'broken',
  'restored',
  'rank_games',
  'rank_brain',
  'rank',
  'milestone',
  'achievement',
  'frozen',
  'challenge',
  'level',
  'friend',
  'badge',
  'daily',
];
const first = (list: StreakCelebration[]) =>
  [...list].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))[0] ?? null;

const EYEBROW: Record<StreakCelebration['kind'], string> = {
  milestone: 'Milestone',
  level: 'Level up',
  badge: 'Badge unlocked',
  restored: 'Welcome back',
  friend: 'Friend streak',
  daily: 'Streak kept',
  broken: 'Streak ended',
  frozen: 'Freeze used',
  rank: 'New streak title',
  rank_games: 'New Games rank',
  rank_brain: 'New Brain Arena rank',
  achievement: 'Achievement',
  challenge: 'Challenge complete',
};

/** The picture of a moment: the flame grows, goes out or lights up again, or the badge lands. */
function MomentArt({ item, size }: { item: StreakCelebration; size: number }) {
  const days = item.value;
  switch (item.kind) {
    case 'broken':
      return (
        <FlameBadge days={days} size={size} mood="ending">
          <CountUp from={days} to={0} ms={1600} />
        </FlameBadge>
      );
    case 'restored':
      return (
        <FlameBadge days={days} size={size} mood="rising">
          <CountUp from={0} to={days} ms={1200} />
        </FlameBadge>
      );
    case 'frozen':
      return <FlameBadge days={days} size={size} mood="frozen" />;
    case 'daily':
    case 'milestone':
    case 'friend':
      return (
        <FlameBadge days={days} size={size}>
          <CountUp from={Math.max(0, days - 1)} to={days} />
        </FlameBadge>
      );
    case 'rank_games':
    case 'rank_brain':
    case 'rank':
      if (item.art)
        return (
          <span className="sc-rank-reveal">
            <Emblem
              system={
                item.kind === 'rank' ? 'streak' : item.kind === 'rank_games' ? 'games' : 'brain'
              }
              art={item.art}
              size={size * 1.15}
            />
          </span>
        );
    // falls through
    default:
      return (
        <span className="relative inline-flex items-center justify-center" aria-hidden>
          <span
            className="sc-ring-out absolute rounded-full border-2 border-white/60"
            style={{ width: size, height: size }}
          />
          <span className="sc-badge-pop" style={{ fontSize: size * 0.62, lineHeight: 1 }}>
            {item.emoji}
          </span>
        </span>
      );
  }
}

/** One big moment: a streak that ended (with the way back), came back, or a new rank. */
export function MomentDialog({
  item,
  lost,
  recovery,
  colors,
  onDone,
  onOpen,
}: {
  item: StreakCelebration;
  /** The streak that ended, as it stands now. */
  lost?: StreakView | null;
  recovery?: StreakMoments['recovery'];
  colors?: readonly string[];
  onDone: () => void;
  /** Go to Streaks & Rewards (absent when already there). */
  onOpen?: () => void;
}) {
  const api = useStreaksApi();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const ended = item.kind === 'broken';
  const close = () => {
    setOpen(false);
    void api
      .seen([item.id])
      .catch(() => undefined)
      .finally(onDone);
  };
  const restorable = ended && !!lost?.restore?.available && !!recovery;
  const now = restorable && canRestore(recovery!.method, lost!);
  const restore = async () => {
    setBusy(true);
    try {
      await api.restore(lost!.kind);
      close();
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        title={item.title}
        className="overflow-hidden p-0 sm:max-w-md [&>h2]:sr-only [&>p]:sr-only"
        bodyClassName="mt-0"
      >
        <div
          className="relative flex flex-col items-center px-6 pb-6 pt-10 text-center text-white"
          style={{
            background: ended
              ? 'linear-gradient(165deg, #33493F, #0b1d16)'
              : `linear-gradient(160deg, ${item.color}, #a74f21)`,
          }}
          data-testid={ended ? 'streak-broken' : 'streak-celebration'}
        >
          {ended ? null : (
            <Confetti
              colors={colors ?? CONFETTI}
              className="pointer-events-none absolute inset-0 size-full"
            />
          )}
          <MomentArt item={item} size={128} />
          <p className="mt-4 text-meta font-semibold uppercase tracking-widest opacity-90">
            {EYEBROW[item.kind]}
          </p>
          <h2 className="mt-1 text-display font-black leading-tight">{item.title}</h2>
          <p className="mt-2 text-body opacity-95">{item.body}</p>
          {ended ? (
            <>
              {restorable ? (
                <p className="mt-4 rounded-xl bg-white/10 px-4 py-2.5 text-body">
                  {restoreText(recovery!, lost!)}
                </p>
              ) : (
                <p className="mt-4 text-body opacity-90">
                  Every long streak began with day 1. Yours can start again today.
                </p>
              )}
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {now ? (
                  <Button
                    className="bg-[#f97316] text-white hover:bg-[#ea580c]"
                    loading={busy}
                    onClick={() => void restore()}
                  >
                    {recovery!.method === 'approval' ? 'Ask to restore' : 'Restore my streak'}
                  </Button>
                ) : null}
                <Button
                  className="bg-white text-[#0b1d16] hover:bg-white/90"
                  onClick={() => {
                    close();
                    onOpen?.();
                  }}
                >
                  Start again
                </Button>
              </div>
            </>
          ) : (
            <Button className="mt-5 bg-white text-[#a74f21] hover:bg-white/90" onClick={close}>
              {item.kind === 'rank_games' || item.kind === 'rank_brain'
                ? 'Great'
                : 'Keep it going 🔥'}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A small card for everyday moments. It leaves after a few seconds and never takes focus. */
function MomentCard({
  item,
  more,
  onDone,
  onOpen,
}: {
  item: StreakCelebration;
  more: number;
  onDone: () => void;
  onOpen?: () => void;
}) {
  const done = React.useRef(onDone);
  done.current = onDone;
  const [hold, setHold] = React.useState(false);
  React.useEffect(() => {
    if (hold) return;
    const t = setTimeout(() => done.current(), 7000);
    return () => clearTimeout(t);
  }, [item.id, hold]);
  return (
    <div
      role="status"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      className="sc-moment-in fixed bottom-36 left-1/2 z-[55] -ml-[min(190px,calc(50vw-1rem))] flex w-[min(380px,calc(100vw-2rem))] items-center gap-3 rounded-2xl p-3 pr-9 text-white shadow-2xl md:bottom-6"
      style={{ background: `linear-gradient(120deg, ${item.color}, #a74f21)` }}
      data-testid="streak-moment"
    >
      <MomentArt item={item} size={56} />
      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={() => {
          onDone();
          onOpen?.();
        }}
      >
        <span className="block text-[10px] font-semibold uppercase tracking-widest opacity-90">
          {EYEBROW[item.kind]}
        </span>
        <span className="line-clamp-2 text-label font-bold leading-snug">{item.title}</span>
        <span className="line-clamp-2 text-meta opacity-95">
          {item.body}
          {item.kind === 'achievement' && item.value ? ` +${item.value} SC.` : ''}
          {more ? ` And ${more} more.` : ''}
        </span>
      </button>
      <button
        type="button"
        aria-label="Close"
        onClick={onDone}
        className="absolute right-2 top-2 rounded-full p-1 hover:bg-white/20"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

/**
 * Streak moments on every screen (docs/streaks.md → Moments). Both accounts stay mounted, so
 * only the one on screen shows them, and never during a call: they wait until it is over.
 */
export function StreakMomentsHost({
  quiet,
  inStreaks,
  onOpen,
}: {
  /** A call is on: wait. */
  quiet: boolean;
  /** Streaks & Rewards is open. */
  inStreaks: boolean;
  onOpen: () => void;
}) {
  const api = useStreaksApi();
  const { visible } = useAccountView();
  const { data, reload } = useStreakMoments();
  const [hidden, setHidden] = React.useState<Set<string>>(() => new Set());
  const list = (data?.celebrations ?? []).filter((c) => !hidden.has(c.id));
  const item = first(list);
  if (!visible || quiet || !data || !item) return null;
  const hide = (ids: string[]) => setHidden((h) => new Set([...h, ...ids]));
  if (BIG.includes(item.kind))
    return (
      <MomentDialog
        key={item.id}
        item={item}
        lost={data.lost.find((s) => s.kind === item.streak)}
        recovery={data.recovery}
        colors={effectColors(data.effect) ?? undefined}
        onDone={() => {
          hide([item.id]);
          void reload();
        }}
        onOpen={inStreaks ? undefined : onOpen}
      />
    );
  // One card for all the small ones, so they never come one after another.
  const small = list.filter((c) => !BIG.includes(c.kind)).map((c) => c.id);
  return (
    <MomentCard
      key={item.id}
      item={item}
      more={small.length - 1}
      onDone={() => {
        hide(small);
        void api.seen(small).catch(() => undefined);
      }}
      onOpen={inStreaks ? undefined : onOpen}
    />
  );
}

export function StatePill({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        className,
      )}
    >
      {children}
    </span>
  );
}
