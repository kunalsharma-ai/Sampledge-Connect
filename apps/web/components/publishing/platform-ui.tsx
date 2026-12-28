'use client';
import * as React from 'react';
import {
  BRAND_ICONS,
  SOCIAL_DELIVERY_LABELS,
  SOCIAL_PLATFORM_BY_ID,
  SOCIAL_SUPPORT_INFO,
  type SocialDeliveryStatus,
  type SocialNetwork,
  type SocialPlatformId,
  type SocialPostStatus,
} from '@sampledge/contracts';
import { Badge, cn } from '@sampledge/ui';

/** A platform's own glyph on its colour; the few without one keep their letters. */
export function PlatformMark({
  platform,
  size = 'md',
  className,
}: {
  platform: SocialPlatformId;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const p = SOCIAL_PLATFORM_BY_ID[platform];
  const light = ['#FFFC00'].includes(p.color);
  const glyph =
    BRAND_ICONS[(platform === 'whatsapp_channel' ? 'whatsapp' : platform) as SocialNetwork];
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-xl font-black tracking-tight shadow-sm ring-1 ring-black/5',
        size === 'sm' && 'size-6 rounded-md text-[9px]',
        size === 'md' && 'size-9 text-[11px]',
        size === 'lg' && 'size-12 rounded-2xl text-[13px]',
        className,
      )}
      style={{
        background:
          platform === 'instagram'
            ? 'linear-gradient(135deg,#FEDA75 0%,#FA7E1E 25%,#D62976 55%,#962FBF 80%,#4F5BD5 100%)'
            : p.color,
        color: light ? '#111' : '#fff',
      }}
    >
      {glyph ? (
        <svg viewBox="0 0 24 24" className="size-[56%]" fill="currentColor">
          <path d={glyph.path} />
        </svg>
      ) : (
        p.mark
      )}
    </span>
  );
}

export function SupportBadge({ platform }: { platform: SocialPlatformId }) {
  const s = SOCIAL_SUPPORT_INFO[SOCIAL_PLATFORM_BY_ID[platform].support];
  const tone = s.tone === 'info' ? 'accent' : s.tone;
  return (
    <Badge tone={tone} title={s.label} className="text-text">
      {s.short}
    </Badge>
  );
}

const DELIVERY_TONE: Record<
  SocialDeliveryStatus,
  'neutral' | 'accent' | 'success' | 'warning' | 'danger'
> = {
  draft: 'neutral',
  scheduled: 'accent',
  queued: 'accent',
  publishing: 'accent',
  processing: 'accent',
  published: 'success',
  failed: 'danger',
  needs_action: 'warning',
  canceled: 'neutral',
};
export function DeliveryBadge({ status }: { status: SocialDeliveryStatus }) {
  return (
    <Badge tone={DELIVERY_TONE[status]} className="text-text">
      {SOCIAL_DELIVERY_LABELS[status]}
    </Badge>
  );
}

export const POST_STATUS: Record<
  SocialPostStatus,
  { label: string; tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' }
> = {
  draft: { label: 'Draft', tone: 'neutral' },
  review: { label: 'Waiting for approval', tone: 'warning' },
  scheduled: { label: 'Scheduled', tone: 'accent' },
  publishing: { label: 'Publishing', tone: 'accent' },
  published: { label: 'Published', tone: 'success' },
  partial: { label: 'Some failed', tone: 'warning' },
  failed: { label: 'Failed', tone: 'danger' },
  needs_action: { label: 'Finish in app', tone: 'warning' },
  canceled: { label: 'Cancelled', tone: 'neutral' },
};
