'use client';
import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@sampledge/ui';
import { TextWithSigns } from '../security/link-safety';

/** A small popover menu that closes on outside click and Escape. */
export function PopMenu({
  trigger,
  children,
  align = 'right',
  className,
  side = 'bottom',
}: {
  trigger: (p: { open: boolean; toggle: () => void }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right';
  side?: 'top' | 'bottom';
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      <AnimatePresence>
        {open ? (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: side === 'bottom' ? -4 : 4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.12 }}
            className={cn(
              'absolute z-40 min-w-52 rounded-lg border border-border bg-surface p-1 shadow-lg',
              align === 'right' ? 'right-0' : 'left-0',
              side === 'bottom' ? 'top-full mt-1.5' : 'bottom-full mb-1.5',
              className,
            )}
          >
            {children(() => setOpen(false))}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function MenuItem({
  icon: Icon,
  children,
  onClick,
  danger,
  disabled,
  hint,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <button
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-label disabled:opacity-40',
        danger ? 'text-danger hover:bg-danger/10' : 'text-text hover:bg-surface-raised',
      )}
    >
      {Icon ? <Icon className="size-4 shrink-0" /> : null}
      <span className="min-w-0 flex-1">
        {children}
        {hint ? <span className="block text-meta text-text-subtle">{hint}</span> : null}
      </span>
    </button>
  );
}

/** Text with #hashtags, @mentions and links highlighted (hashtags clickable). */
export function RichText({
  text,
  onTag,
  onMention,
  className,
}: {
  text: string;
  onTag?: (tag: string) => void;
  onMention?: (handle: string) => void;
  className?: string;
}) {
  const parts = React.useMemo(() => {
    const out: React.ReactNode[] = [];
    const re = /(#[\p{L}\p{N}_]{1,50})|(@[a-z][a-z0-9._]{1,28}[a-z0-9])|(https?:\/\/[^\s<]+)/giu;
    let last = 0;
    let i = 0;
    for (const m of text.matchAll(re)) {
      const at = m.index ?? 0;
      if (at > last) out.push(text.slice(last, at));
      const tok = m[0];
      const key = `t${i++}`;
      if (m[1])
        out.push(
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTag?.(tok.slice(1).toLowerCase());
            }}
            className="font-medium text-accent hover:underline"
          >
            {tok}
          </button>,
        );
      else if (m[2])
        out.push(
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onMention?.(tok.slice(1).toLowerCase());
            }}
            className="font-medium text-accent hover:underline"
          >
            {tok}
          </button>,
        );
      else
        out.push(
          <a
            key={key}
            href={tok}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all text-accent underline-offset-2 hover:underline"
          >
            {tok.replace(/^https?:\/\//, '')}
          </a>,
        );
      last = at + tok.length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out.map((x, k) =>
      typeof x === 'string' ? <TextWithSigns key={`s${k}`} text={x} /> : x,
    );
  }, [text, onTag, onMention]);
  return <span className={cn('whitespace-pre-wrap break-words', className)}>{parts}</span>;
}

/** Shows `children` clamped to a few lines with "…more". */
export function Clamp({ children, lines = 5 }: { children: React.ReactNode; lines?: number }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const [over, setOver] = React.useState(false);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el) setOver(el.scrollHeight > el.clientHeight + 2);
  }, [children]);
  return (
    <div>
      <div
        ref={ref}
        style={open ? undefined : { WebkitLineClamp: lines, display: '-webkit-box' }}
        className={cn(!open && '[-webkit-box-orient:vertical] overflow-hidden')}
      >
        {children}
      </div>
      {over && !open ? (
        <button
          onClick={() => setOpen(true)}
          className="mt-0.5 text-label font-medium text-text-muted hover:text-text"
        >
          …more
        </button>
      ) : null}
    </div>
  );
}
