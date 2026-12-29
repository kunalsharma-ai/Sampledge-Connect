'use client';
import { Maximize, Minimize } from 'lucide-react';
import { cn } from '@sampledge/ui';
import { useDashboardSize } from '@/lib/connect';
import { useT } from '@sampledge/i18n/react';

/** Full screen and back, in this app's own header, so the dashboard needs no empty strip for a button. */
export function FullScreenButton({ slim }: { slim?: boolean }) {
  const t = useT();
  const { wide, toggle } = useDashboardSize();
  if (wide === null) return null;
  const label = wide ? t('Exit full screen') : t('Full screen');
  const Icon = wide ? Minimize : Maximize;
  return (
    <button
      type="button"
      data-testid="full-screen"
      aria-label={label}
      title={label}
      onClick={toggle}
      className={cn(
        'flex shrink-0 items-center justify-center gap-1.5 rounded-full text-meta font-semibold text-text transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        slim ? 'h-6 px-2' : 'h-9 min-w-9 px-2.5',
        wide ? 'bg-accent-soft' : slim ? '' : 'lg:border lg:border-border',
      )}
    >
      <Icon className={slim ? 'size-3.5' : 'size-[18px]'} aria-hidden />
      <span className={wide ? '' : 'hidden lg:inline'}>{label}</span>
    </button>
  );
}
