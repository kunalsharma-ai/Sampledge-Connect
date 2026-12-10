import { Globe } from 'lucide-react';
import { BRAND_ICONS, type SocialNetwork } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';

/** Brand glyph for a social network in its brand colour (white on dark brands in dark themes). */
export function SocialIcon({
  network,
  className,
  plain,
}: {
  network: SocialNetwork;
  className?: string;
  /** Use currentColor instead of the brand colour. */
  plain?: boolean;
}) {
  const icon = BRAND_ICONS[network];
  if (!icon) return <Globe className={cn('size-4', className)} aria-hidden />;
  const dark = icon.color === '#000000' || icon.color === '#181717';
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={cn('size-4', dark && !plain ? 'text-text' : null, className)}
      fill={plain || dark ? 'currentColor' : icon.color}
    >
      <path d={icon.path} />
    </svg>
  );
}

/** Soft tinted background for a network's chip. */
export function socialTint(network: SocialNetwork): string {
  const c = BRAND_ICONS[network]?.color;
  if (!c || c === '#000000' || c === '#181717' || c === '#FFFC00')
    return 'color-mix(in oklab, var(--sc-color-text) 8%, transparent)';
  return `color-mix(in oklab, ${c} 14%, transparent)`;
}
