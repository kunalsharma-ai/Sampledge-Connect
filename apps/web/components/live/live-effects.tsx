'use client';
import * as React from 'react';
import { VenetianMask } from 'lucide-react';
import { wearsFilters } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { FiltersFloat } from '@/components/filters/filter-panel';
import {
  backgroundImageFor,
  useEffectsStatus,
  useMemberCallBackground,
} from '@/lib/call-backgrounds';
import { useFilters } from '@/lib/camera-filters';
import { useFeatureShown } from '@/lib/features';
import { liveHost, useLiveHost } from '@/lib/live-host';
import { StageButton } from './live-ui';

/**
 * Face filters, beauty and backgrounds for my camera in Vibe Live: on the setup screen before
 * going live, and on the stage during it (docs/camera-filters.md). The look is the one from my
 * calls; the background is for this broadcast only, and the company's call background rule
 * doesn't apply here.
 */
export function LiveEffectsButton(p: { where: 'stage' | 'setup' }) {
  // The Console's switch "Face filters, backgrounds and effects".
  return useFeatureShown('calls.backgrounds') ? <EffectsButton {...p} /> : null;
}
function EffectsButton({ where }: { where: 'stage' | 'setup' }) {
  const host = useLiveHost();
  const mine = useMemberCallBackground();
  const { worn } = useFilters();
  const [open, setOpen] = React.useState(false);
  const status = useEffectsStatus(liveHost.camera, open && !!host.video && host.camOn);
  const look = JSON.stringify(mine.appearance);
  const { appearance } = mine;
  const latest = React.useRef(appearance);
  latest.current = appearance;
  React.useEffect(() => void liveHost.setEffects({ appearance: latest.current }), [look]);
  const close = React.useCallback(() => setOpen(false), []);

  // On a narrow screen the panel covers the lower half: bring my picture into the upper half.
  React.useEffect(() => {
    if (!open || where !== 'setup' || !window.matchMedia('(max-width: 639px)').matches) return;
    document.querySelector('[data-live-preview]')?.scrollIntoView({ block: 'start' });
  }, [open, where]);

  const on = open || wearsFilters(worn);
  const toggle = () => setOpen((o) => !o);
  return (
    <>
      {where === 'stage' ? (
        <StageButton
          label="Filters"
          caption="Filters"
          onClick={toggle}
          aria-expanded={open}
          data-testid="live-filters"
        >
          <VenetianMask className={cn(on && 'text-[#FFB3C7]')} aria-hidden />
        </StageButton>
      ) : (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          data-testid="live-filters"
          className={cn(
            'flex h-11 items-center gap-2 rounded-full border border-border bg-surface px-4 text-label text-text hover:bg-surface-sunken',
            on && 'border-accent',
          )}
        >
          <VenetianMask className="size-4" aria-hidden /> Filters
        </button>
      )}
      {open ? (
        <FiltersFloat
          ctl={{
            ...mine,
            locked: false,
            choice: host.background,
            effective: host.background,
            choose: async (c) => liveHost.setBackground(c, await backgroundImageFor(c, mine)),
          }}
          camOn={!!host.video && host.camOn}
          status={status}
          error={host.camError}
          preview={false}
          onClose={close}
          // High enough to leave the comment box and the buttons under it free.
          className="sm:bottom-auto sm:top-16 sm:h-[min(560px,calc(100dvh-16rem))]"
        />
      ) : null}
    </>
  );
}
