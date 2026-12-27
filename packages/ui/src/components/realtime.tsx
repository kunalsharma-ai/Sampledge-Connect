'use client';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CloudOff, RefreshCw, Wifi } from 'lucide-react';
import { motion as tokens } from '@sampledge/design-tokens';
import { typingLabel, type TypingActivity } from '@sampledge/contracts';
import { cn } from '../cn.js';
import { Avatar } from './avatar.js';

/** Unread counter that pops when the number changes. Hidden at 0. */
export function UnreadCounter({
  count,
  className,
  max = 99,
}: {
  count: number;
  className?: string;
  max?: number;
}) {
  const reduce = useReducedMotion();
  const text = count > max ? `${max}+` : String(count);
  return (
    <AnimatePresence initial={false}>
      {count > 0 ? (
        <motion.span
          key={text}
          initial={reduce ? false : { scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={reduce ? { opacity: 0 } : { scale: 0.6, opacity: 0 }}
          transition={tokens.spring.snappy}
          className={cn(
            'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold tabular-nums text-accent-fg',
            className,
          )}
          aria-label={`${count} unread`}
        >
          {text}
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * Three animated dots: a soft staggered hop with a fade, like Instagram/Snapchat. CSS only
 * (transform + opacity), so dozens on screen cost nothing; still for reduced motion.
 */
export function TypingDots({
  className,
  dotClassName,
}: {
  className?: string;
  dotClassName?: string;
}) {
  return (
    <span className={cn('inline-flex items-center gap-[3px]', className)} aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={cn(
            'size-1.5 rounded-full bg-text-subtle will-change-transform animate-[sc-typing-hop_1.3s_cubic-bezier(.45,.05,.35,1)_infinite] motion-reduce:animate-none',
            dotClassName,
          )}
          style={{ animationDelay: `${i * 160}ms` }}
        />
      ))}
    </span>
  );
}

/** Header line: dots + "Priya is typing…" (see `typingLabel` in contracts for the words). */
export function TypingIndicator({
  names,
  direct,
  activity,
  className,
}: {
  names: string[];
  /** The one person is recording or uploading rather than writing. */
  activity?: TypingActivity;
  /** One-to-one chat: just "Typing…", the header already says who. */
  direct?: boolean;
  className?: string;
}) {
  if (names.length === 0) return null;
  return (
    <div
      className={cn('flex min-w-0 items-center gap-2 text-meta text-accent', className)}
      aria-live="polite"
      data-testid="typing-indicator"
    >
      <TypingDots dotClassName="bg-accent" />
      <span className="truncate">{typingLabel(names, { direct, activity })}</span>
    </div>
  );
}

export interface TypingPerson {
  id: string;
  name: string;
  src?: string | null;
  /** Recording or uploading rather than writing. */
  activity?: TypingActivity;
}

/**
 * In the conversation, where the next message will appear: the typer's small photo (a stack
 * of up to three in groups) and a bubble with the hopping dots. Springs in and out, and says
 * who is typing for screen readers and on hover.
 */
export function TypingBubble({
  people,
  direct,
  className,
}: {
  people: TypingPerson[];
  direct?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const label = typingLabel(
    people.map((p) => p.name.split(' ')[0] ?? ''),
    { direct, activity: people[0]?.activity },
  );
  const shown = people.slice(0, 3);
  return (
    <AnimatePresence initial={false}>
      {people.length ? (
        <motion.div
          key="typing"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.85 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.9 }}
          transition={tokens.spring.snappy}
          style={{ transformOrigin: 'bottom left' }}
          className={cn('pointer-events-auto flex items-end gap-2', className)}
          role="status"
          aria-live="polite"
          aria-label={label}
          title={label}
          data-testid="typing-bubble"
        >
          <span className="flex shrink-0 -space-x-1.5">
            {shown.map((p) => (
              <motion.span
                key={p.id}
                layout={!reduce}
                initial={reduce ? false : { scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="rounded-full ring-2 ring-surface"
              >
                <Avatar name={p.name} src={p.src} size="xs" presence={null} />
              </motion.span>
            ))}
          </span>
          <span className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-border/60 bg-surface-raised/95 px-3 py-2 shadow-sm backdrop-blur animate-[sc-typing-breathe_2.6s_ease-in-out_infinite] motion-reduce:animate-none">
            <TypingDots className="gap-1" dotClassName="size-2 bg-accent" />
            {people.length > 1 || people[0]?.activity ? (
              <span className="max-w-[14rem] truncate text-[11px] font-medium text-text-muted">
                {label}
              </span>
            ) : null}
          </span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export type ConnectivityState = 'online' | 'connecting' | 'syncing' | 'offline';

const CONNECTIVITY: Record<ConnectivityState, { label: string; dot: string; icon: typeof Wifi }> = {
  online: { label: 'Connected', dot: 'bg-success', icon: Wifi },
  connecting: { label: 'Reconnecting', dot: 'bg-warning', icon: RefreshCw },
  syncing: { label: 'Syncing', dot: 'bg-info', icon: RefreshCw },
  offline: { label: 'Offline', dot: 'bg-danger', icon: CloudOff },
};

/**
 * Explicit connectivity indicator. `queued` shows how many messages are
 * waiting locally, so users always know what has not reached the server.
 */
export function ConnectivityIndicator({
  state,
  queued = 0,
  compact,
  className,
}: {
  state: ConnectivityState;
  queued?: number;
  compact?: boolean;
  className?: string;
}) {
  const c = CONNECTIVITY[state];
  const Icon = c.icon;
  const spinning = state === 'connecting' || state === 'syncing';
  const label = queued > 0 ? `${c.label}, ${queued} queued` : c.label;
  return (
    <motion.div
      layout
      role="status"
      aria-live="polite"
      aria-label={label}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border border-border bg-surface-glass px-2.5 py-1 text-meta text-text-muted backdrop-blur-md',
        className,
      )}
    >
      <span className="relative flex size-2">
        {state !== 'online' ? (
          <span
            className={cn(
              'absolute inline-flex size-full animate-ping rounded-full opacity-60 motion-reduce:animate-none',
              c.dot,
            )}
          />
        ) : null}
        <span className={cn('relative inline-flex size-2 rounded-full', c.dot)} />
      </span>
      {!compact ? (
        <>
          <Icon
            className={cn('size-3.5', spinning && 'animate-spin motion-reduce:animate-none')}
            aria-hidden
          />
          <span>{c.label}</span>
          {queued > 0 ? <span className="tabular-nums text-warning">· {queued} queued</span> : null}
        </>
      ) : null}
    </motion.div>
  );
}
