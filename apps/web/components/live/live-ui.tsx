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
  LIVE_REACTION_OTHER,
  liveAudienceLabel,
  liveCount,
  liveReactionEmoji,
  liveReactionLabel,
  type LiveAudience,
  type LiveCategory,
  type LiveReaction,
  type LiveReactionCounts,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { EmojiArt } from '../creative/emoji-art';
import './live.css';

export const CATEGORY_LOOK: Record<LiveCategory, string> = {
  social: 'from-[#893601] to-[#E0245E]',
  entertainment: 'from-[#C2185B] to-[#FF8A5C]',
  educational: 'from-[#07794F] to-[#38A775]',
  business: 'from-[#1C4334] to-[#058356]',
  gaming: 'from-[#075235] to-[#FDC943]',
  events: 'from-[#B23A00] to-[#F9A825]',
  discussion: 'from-[#2E5E3E] to-[#7CB342]',
  interview: 'from-[#8E3B46] to-[#E07A5F]',
  webinar: 'from-[#123D2D] to-[#008858]',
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

/** A reaction as its 3D picture; the plain emoji where there is none. */
export function ReactionArt({ kind, size }: { kind: LiveReaction; size: number }) {
  return <EmojiArt emoji={liveReactionEmoji(kind)} style="3d" size={size} />;
}

/** Reactions with their numbers, most used first. */
export function ReactionChips({
  list,
  className,
}: {
  list: [LiveReaction, number][];
  className?: string;
}) {
  return (
    <ul className={cn('flex flex-wrap gap-1.5', className)} aria-label="Reactions">
      {list.map(([k, n]) => (
        <li
          key={k}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-label text-text tabular-nums"
          aria-label={`${liveReactionLabel(k)}: ${n}`}
        >
          <ReactionArt kind={k} size={18} /> {liveCount(n)}
        </li>
      ))}
    </ul>
  );
}

/** At most this many at once, however many people tap. */
const MAX_FLOATING = 24;

/** Reactions rising over the video. They never catch a tap. */
export function FloatingReactions({
  listen,
}: {
  listen: (fn: (c: LiveReactionCounts) => void) => () => void;
}) {
  const [items, setItems] = React.useState<
    { id: number; kind: LiveReaction; size: number; x: number; drift: number; delay: number }[]
  >([]);
  const next = React.useRef(0);
  React.useEffect(
    () =>
      listen((counts) => {
        const add = Object.entries(counts).flatMap(([k, n]) =>
          k === LIVE_REACTION_OTHER
            ? []
            : Array.from({ length: Math.min(n, 8) }, () => ({
                id: next.current++,
                kind: k,
                size: 30 + Math.round(Math.random() * 16),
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
    <div
      className="pointer-events-none absolute bottom-[48dvh] end-4 z-[6] h-0 w-20 lg:bottom-28"
      aria-hidden
    >
      {items.map((i) => (
        <span
          key={i.id}
          className="sc-live-float absolute bottom-0 leading-none opacity-0 drop-shadow-lg"
          style={
            {
              insetInlineStart: i.x,
              '--drift': `${i.drift}px`,
              animationDelay: `${i.delay}ms`,
            } as React.CSSProperties
          }
          onAnimationEnd={() => setItems((have) => have.filter((x) => x.id !== i.id))}
        >
          <ReactionArt kind={i.kind} size={i.size} />
        </span>
      ))}
    </div>
  );
}

export function LiveMark({ size = 44 }: { size?: number }) {
  return (
    <span
      className="relative grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#893601] via-[#E0245E] to-[#FF8A5C] text-white shadow-md"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <span className="sc-live-ring absolute inset-0 rounded-2xl border-2 border-[#E0245E]" />
      <Radio style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  );
}

/** A round button over the video; `caption` is written under it. */
export const StageButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    label: string;
    caption?: string;
    on?: boolean;
    danger?: boolean;
    /** How many are waiting behind this button. */
    count?: number;
  }
>(function StageButton(
  { label, caption, on = true, danger, count, className, children, ...rest },
  ref,
) {
  const round = cn(
    'relative grid size-11 shrink-0 place-items-center rounded-full transition-colors [&_svg]:size-5',
    danger
      ? 'bg-[#D81B4A] text-white group-hover/stage:bg-[#B9123C]'
      : on
        ? 'bg-white/15 text-white group-hover/stage:bg-white/25'
        : 'bg-white text-[#0a1711] group-hover/stage:bg-white/90',
  );
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'group/stage shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-40',
        caption
          ? 'flex w-[min(62px,13.4vw)] flex-col items-center gap-1 rounded-xl'
          : 'grid place-items-center rounded-full',
        className,
      )}
      {...rest}
    >
      <span className={round}>
        {children}
        {count ? (
          <span
            className="absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#F9A825] px-1 text-[11px] font-bold text-[#1b1200]"
            aria-hidden
          >
            {count > 99 ? '99+' : count}
          </span>
        ) : null}
      </span>
      {caption ? (
        <span className="max-w-full truncate text-[11px] font-medium leading-tight text-white">
          {caption}
        </span>
      ) : null}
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

/** Something small that is open over the broadcast closes on Escape (which otherwise leaves the
 * broadcast) and on a click outside of it. Buttons that open it carry `data-live-tray`. */
export function useDismiss(
  open: boolean,
  ref: React.RefObject<HTMLElement | null>,
  close: () => void,
) {
  const now = React.useRef(close);
  now.current = close;
  React.useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => {
      const t = e.target as Element;
      if (!ref.current?.contains(t) && !t.closest?.('[data-live-tray]')) now.current();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      now.current();
    };
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('mousedown', out);
      document.removeEventListener('keydown', esc, true);
    };
  }, [open, ref]);
}
