'use client';
import * as React from 'react';
import {
  Eye,
  Globe,
  Lock,
  Radio,
  UserCheck,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import {
  LIVE_REACTIONS,
  liveAudienceLabel,
  liveCount,
  type LiveAudience,
  type LiveCategory,
  type LiveReaction,
  type LiveReactionCounts,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import './live.css';

export const CATEGORY_LOOK: Record<LiveCategory, string> = {
  social: 'from-[#7A1FA2] to-[#E0245E]',
  entertainment: 'from-[#C2185B] to-[#FF8A5C]',
  educational: 'from-[#1565C0] to-[#26A69A]',
  business: 'from-[#0F3D5E] to-[#3F72AF]',
  gaming: 'from-[#4527A0] to-[#00ACC1]',
  events: 'from-[#B23A00] to-[#F9A825]',
  discussion: 'from-[#2E5E3E] to-[#7CB342]',
  interview: 'from-[#8E3B46] to-[#E07A5F]',
  webinar: 'from-[#1A237E] to-[#5C6BC0]',
};
export const AUDIENCE_ICON: Record<LiveAudience, LucideIcon> = {
  public: Globe,
  followers: Users,
  connections: UserCheck,
  colleagues: UsersRound,
  group: UsersRound,
  private: Lock,
};

export function LiveBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md bg-[#D81B4A] px-2 py-1 text-[11px] font-bold uppercase leading-none tracking-wide text-white',
        className,
      )}
    >
      <span className="sc-live-pulse size-1.5 rounded-full bg-white" aria-hidden />
      Live
    </span>
  );
}

export function ViewerCount({ n, className }: { n: number; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md bg-black/55 px-2 py-1 text-[12px] font-semibold leading-none text-white',
        className,
      )}
      aria-label={`${n} watching`}
      data-testid="live-viewers"
    >
      <Eye className="size-3.5" aria-hidden /> {liveCount(n)}
    </span>
  );
}

export function AudienceTag({ audience }: { audience: LiveAudience }) {
  const Icon = AUDIENCE_ICON[audience];
  return (
    <span className="inline-flex items-center gap-1 text-meta">
      <Icon className="size-3.5" aria-hidden /> {liveAudienceLabel(audience)}
    </span>
  );
}

const EMOJI = Object.fromEntries(LIVE_REACTIONS.map((r) => [r.id, r.emoji])) as Record<
  LiveReaction,
  string
>;
/** At most this many at once, however many people tap. */
const MAX_FLOATING = 24;

/** Reactions rising over the video. They never catch a tap. */
export function FloatingReactions({
  listen,
}: {
  listen: (fn: (c: LiveReactionCounts) => void) => () => void;
}) {
  const [items, setItems] = React.useState<
    { id: number; emoji: string; x: number; drift: number; delay: number }[]
  >([]);
  const next = React.useRef(0);
  React.useEffect(
    () =>
      listen((counts) => {
        const add = (Object.entries(counts) as [LiveReaction, number][]).flatMap(([k, n]) =>
          Array.from({ length: Math.min(n, 8) }, () => ({
            id: next.current++,
            emoji: EMOJI[k],
            x: Math.random() * 56,
            drift: Math.random() * 60 - 30,
            delay: n > 1 ? Math.random() * 900 : 0,
          })),
        );
        if (add.length) setItems((have) => [...have, ...add].slice(-MAX_FLOATING));
      }),
    [listen],
  );
  return (
    <div className="pointer-events-none absolute bottom-24 end-4 h-0 w-20" aria-hidden>
      {items.map((i) => (
        <span
          key={i.id}
          className="sc-live-float absolute bottom-0 text-[30px] leading-none opacity-0 drop-shadow"
          style={
            {
              insetInlineStart: i.x,
              '--drift': `${i.drift}px`,
              animationDelay: `${i.delay}ms`,
            } as React.CSSProperties
          }
          onAnimationEnd={() => setItems((have) => have.filter((x) => x.id !== i.id))}
        >
          {i.emoji}
        </span>
      ))}
    </div>
  );
}

export function LiveMark({ size = 44 }: { size?: number }) {
  return (
    <span
      className="relative grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#7A1FA2] via-[#E0245E] to-[#FF8A5C] text-white shadow-md"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <span className="sc-live-ring absolute inset-0 rounded-2xl border-2 border-[#E0245E]" />
      <Radio style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  );
}

/** A round button over the video. */
export const StageButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; on?: boolean; danger?: boolean }
>(function StageButton({ label, on = true, danger, className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'grid size-11 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-40 [&_svg]:size-5',
        danger
          ? 'bg-[#D81B4A] text-white hover:bg-[#B9123C]'
          : on
            ? 'bg-white/15 text-white hover:bg-white/25'
            : 'bg-white text-[#0b1220] hover:bg-white/90',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

export function LiveState({
  kind,
  title,
  description,
  action,
}: {
  kind: 'empty' | 'error';
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <StateView
      state={kind}
      title={title}
      description={description}
      action={action ? <Button onClick={action.onClick}>{action.label}</Button> : undefined}
    />
  );
}
