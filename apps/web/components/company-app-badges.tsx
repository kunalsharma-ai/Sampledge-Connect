'use client';
import { partnerAppName } from '@sampledge/contracts';
import { useCompanyApps } from '@/lib/company-apps';
import { usePartnerApps } from '@/lib/partner-apps';
import { SampAppLogo } from './samp-app-logo';

/**
 * The Samp apps a colleague works in, next to their name (docs/company-chat.md). Shown only in companies that use
 * several apps.
 */
export function CompanyAppBadges({
  userId,
  size = 16,
}: {
  userId: string | null | undefined;
  size?: number;
}) {
  const apps = useCompanyApps(userId);
  usePartnerApps();
  if (!apps.length) return null;
  const names = apps.map(partnerAppName).join(', ');
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 align-middle"
      role="img"
      aria-label={names}
      title={names}
      data-testid="company-app-badges"
    >
      {apps.map((a) => (
        <SampAppLogo
          key={a}
          app={a}
          size={size}
          still
          entrance={false}
          hover={false}
          decorative
          initial
        />
      ))}
    </span>
  );
}
