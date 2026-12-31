'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { X } from 'lucide-react';
import { cn } from '../cn.js';
import { liftOverDialogs, onCloseDialogs } from '../layers.js';
import { useZoneSurface } from '../zone.js';
import { AnimatedLogo } from './logo.js';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/** The close button answers `closeDialogs()`, so a dialog closes the way it does by hand. */
const closeWithDialogs = (button: HTMLButtonElement | null) =>
  button ? onCloseDialogs(() => button.click()) : undefined;

export function DialogContent({
  className,
  children,
  title,
  description,
  bodyClassName,
  titleClassName,
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  title: string;
  description?: string;
  /**
   * Classes for the title row. Dialogs that drop the default padding (`p-0`) pass their own
   * padding here so the title never sits on the border or under the close button.
   */
  titleClassName?: string;
  /** Classes for the wrapper around children (e.g. a flex column for a scrolling body). */
  bodyClassName?: string;
}) {
  const zone = useZoneSurface();
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        ref={liftOverDialogs}
        className="fixed inset-0 z-[50] bg-black/50 backdrop-blur-sm data-[state=open]:animate-[sc-fade-in_var(--sc-duration-base)_var(--sc-ease-standard)] data-[state=closed]:animate-[sc-fade-out_var(--sc-duration-fast)_var(--sc-ease-exit)]"
      />
      <DialogPrimitive.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-[60] max-h-[calc(100dvh-2rem)] w-[min(520px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-surface p-6 shadow-lg',
          'data-[state=open]:animate-[sc-dialog-in_var(--sc-duration-slow)_var(--sc-ease-emphasized)] data-[state=closed]:animate-[sc-dialog-out_var(--sc-duration-fast)_var(--sc-ease-exit)]',
          className,
        )}
        {...props}
        {...zone}
        style={{ ...zone.style, ...props.style }}
      >
        <DialogPrimitive.Title className={cn('pe-10 text-h2 text-text', titleClassName)}>
          <AnimatedLogo
            mode="intro"
            tile={false}
            className="sc-sign -mt-1 me-2 inline-block size-[1.35em] align-middle"
          />
          {title}
        </DialogPrimitive.Title>
        {description ? (
          <DialogPrimitive.Description className="mt-1 text-label font-normal text-text-muted">
            {description}
          </DialogPrimitive.Description>
        ) : (
          <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
        )}
        <div className={cn('mt-5', bodyClassName)}>{children}</div>
        <DialogPrimitive.Close
          ref={closeWithDialogs}
          className="absolute end-4 top-4 z-10 rounded-sm p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
          aria-label="Close"
        >
          <X className="size-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({
  content,
  children,
  side = 'right',
}: {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
}) {
  const zone = useZoneSurface();
  return (
    <TooltipPrimitive.Root delayDuration={250}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          {...zone}
          side={side}
          sideOffset={8}
          className="z-[90] rounded-sm border border-border bg-surface-raised px-2 py-1 text-meta text-text shadow-md data-[state=delayed-open]:animate-[sc-fade-in_var(--sc-duration-fast)_var(--sc-ease-standard)]"
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
