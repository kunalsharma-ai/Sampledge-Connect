'use client';
import * as React from 'react';
import { Building2, Globe } from 'lucide-react';
import { Tooltip, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useOtherSpace } from '@/lib/other-space';

/**
 * Work ⇄ Network, like switching accounts in Teams. Work is your organization; Network is
 * your cross-organization connections, statuses and communities. Each has its own offline
 * cache on this device and keeps syncing.
 */
export function SpaceSwitcher({
  expanded,
  className,
}: {
  expanded: boolean;
  /** Replaces the side-bar spacing (the phone-size More sheet uses its own). */
  className?: string;
}) {
  const auth = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const other = useOtherSpace();
  if (auth.personal) return null;
  const go = async (to: 'work' | 'network') => {
    if (to === auth.space) return;
    if (to === 'work') return auth.enterWork();
    setBusy(true);
    try {
      await auth.enterNetwork();
    } catch (e) {
      toast({
        title: 'Couldn’t open SampConnect Network',
        description: (e as Error).message,
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  };
  const items = [
    {
      id: 'work' as const,
      label: auth.primary?.tenant.name ?? 'Work',
      short: 'Work',
      icon: Building2,
    },
    { id: 'network' as const, label: 'Network', short: 'Net', icon: Globe },
  ];
  return (
    <div
      className={cn(
        'flex rounded-md border border-border bg-surface p-0.5',
        className ?? 'mx-3 mb-1',
        expanded ? '' : 'flex-col',
      )}
    >
      {items.map((it) => {
        const on = auth.space === it.id;
        // New things waiting in the account you're not looking at.
        const waiting = !on && other.space === it.id ? other.unread : 0;
        const btn = (
          <button
            key={it.id}
            disabled={busy}
            onClick={() => void go(it.id)}
            aria-pressed={on}
            aria-label={`${it.id === 'work' ? `Work: ${it.label}` : 'Network: SampConnect Network'}${waiting ? `, ${waiting} new` : ''}`}
            data-testid={`space-${it.id}`}
            className={cn(
              'relative flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-sm px-2 py-1.5 text-meta transition-colors',
              on ? 'bg-accent-soft text-text shadow-sm' : 'text-text-muted hover:text-text',
            )}
          >
            <it.icon className={cn('size-3.5 shrink-0', on && 'text-accent')} />
            {expanded ? (
              <span className="truncate">{it.id === 'work' ? 'Work' : 'Network'}</span>
            ) : null}
            {waiting ? (
              <span
                aria-hidden
                data-testid="space-waiting"
                className="absolute -end-1 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white"
              >
                {waiting > 99 ? '99+' : waiting}
              </span>
            ) : null}
          </button>
        );
        return expanded ? (
          btn
        ) : (
          <Tooltip key={it.id} content={it.id === 'work' ? it.label : 'SampConnect Network'}>
            {btn}
          </Tooltip>
        );
      })}
    </div>
  );
}
