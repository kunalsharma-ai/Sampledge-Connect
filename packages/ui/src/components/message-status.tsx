import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, CheckCheck, CircleAlert, Clock, LoaderCircle, PenLine } from 'lucide-react';
import type { MessageStatus } from '@sampledge/contracts';
import { cn } from '../cn.js';

export const MESSAGE_STATUS_LABEL: Record<MessageStatus, string> = {
  draft: 'Draft',
  queued: 'Queued, will send when online',
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Not sent',
};

/**
 * Compact, accessible delivery state for a message. A change while it is on screen (sent →
 * delivered → read) pops in softly; the first drawing doesn't move, nor does reduced motion.
 */
export function MessageStatusIcon({
  status,
  className,
}: {
  status: MessageStatus;
  className?: string;
}) {
  const label = MESSAGE_STATUS_LABEL[status];
  const reduce = useReducedMotion();
  const drawn = React.useRef(false);
  React.useEffect(() => {
    drawn.current = true;
  }, []);
  const moves = drawn.current && !reduce;
  const common = cn('size-3.5 shrink-0', className);
  const icon = {
    draft: <PenLine className={cn(common, 'text-text-subtle')} aria-hidden />,
    queued: <Clock className={cn(common, 'text-warning')} aria-hidden />,
    sending: (
      <LoaderCircle
        className={cn(common, 'animate-spin text-text-subtle motion-reduce:animate-none')}
        aria-hidden
      />
    ),
    sent: <Check className={cn(common, 'text-text-subtle')} aria-hidden />,
    delivered: <CheckCheck className={cn(common, 'text-text-subtle')} aria-hidden />,
    // Read: blue double ticks in every palette, as people expect from WhatsApp.
    read: <CheckCheck className={cn(common, 'text-[#1d9bf0]')} aria-hidden />,
    failed: <CircleAlert className={cn(common, 'text-danger')} aria-hidden />,
  }[status];
  return (
    <span role="img" aria-label={label} title={label} data-status={status} className="inline-flex">
      <motion.span
        key={status}
        className="inline-flex"
        initial={moves ? { scale: status === 'read' ? 0.4 : 0.7, opacity: 0.2 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 520, damping: status === 'read' ? 14 : 24 }}
      >
        {icon}
      </motion.span>
    </span>
  );
}
