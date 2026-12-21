'use client';
import { LOOP_COMPONENTS, loopPlainText, type LoopView } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { LoopMark } from './loop-parts';

/** A component still on its way to the server (sent offline, or sending). */
export function LoopPending({ view, failed }: { view: LoopView; failed: boolean }) {
  const lines = loopPlainText(view, 600).split('\n').slice(1, 7);
  return (
    <div
      className={cn(
        'w-[680px] max-w-full rounded-xl border border-dashed bg-surface p-3 opacity-80',
        failed ? 'border-danger' : 'border-border',
      )}
      data-testid="loop-pending-card"
    >
      <div className="flex items-center gap-2">
        <LoopMark size="sm" />
        <span className="text-title font-semibold text-text">
          {view.title || LOOP_COMPONENTS[view.type].title}
        </span>
      </div>
      <pre className="mt-2 whitespace-pre-wrap font-sans text-label text-text-muted">
        {lines.join('\n')}
      </pre>
      <p className="mt-1 text-meta text-text-subtle">
        {failed
          ? 'Not sent. Use Retry below.'
          : 'Waiting to send. You can edit it once it’s delivered.'}
      </p>
    </div>
  );
}
