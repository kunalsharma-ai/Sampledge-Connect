'use client';
import { API_URL } from '@/lib/config';

/**
 * A company's own logo from its versioned image address under the API (`brandLogoPath`), for
 * pages outside the app: guest meeting pages, the console. The address changes with every new
 * logo, so no browser or proxy keeps showing an old one. Nothing renders without a logo.
 */
export function CompanyLogo({
  path,
  name,
  className = 'size-7',
}: {
  path: string | null | undefined;
  name: string;
  className?: string;
}) {
  if (!path || !path.startsWith('/v1/branding/logo/')) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${API_URL}${path}`}
      alt={`${name} logo`}
      className={`${className} shrink-0 rounded-md object-contain`}
      data-testid="company-logo"
    />
  );
}
