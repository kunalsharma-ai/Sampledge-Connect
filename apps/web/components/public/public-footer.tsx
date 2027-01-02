'use client';
import { useT } from '@sampledge/i18n/react';
import Link from 'next/link';
import { Wordmark } from '@/components/brand';
import { FEATURE_PAGES, HELP_PAGES, MAIN_PAGES, WORLD_PAGES } from '@/components/site/pages';
import { PaletteStrip } from './palette-strip';

const link = (p: { slug: string; name: string }) => ({ href: `/${p.slug}`, label: p.name });
const COLS = [
  { title: 'Explore', links: [...WORLD_PAGES, ...FEATURE_PAGES].map(link) },
  {
    title: 'SampConnect',
    links: [
      ...MAIN_PAGES.map(link),
      { href: '/#security', label: 'Security' },
      { href: '/pricing', label: 'Pricing' },
    ],
  },
  { title: 'Help', links: HELP_PAGES.map(link) },
  {
    title: 'Account',
    links: [
      { href: '/signup', label: 'Join SampConnect' },
      { href: '/login', label: 'Sign in' },
      { href: '/register', label: 'Create workspace' },
      { href: '/forgot-password', label: 'Forgot password' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: '/terms', label: 'Terms of Service' },
      { href: '/terms#offers', label: 'Network offers' },
      { href: '/terms#privacy', label: 'Privacy Policy' },
    ],
  },
];

export function PublicFooter() {
  const t = useT();
  return (
    <footer className="relative border-t border-border bg-surface/40 backdrop-blur">
      <div className="mx-auto grid max-w-[1600px] grid-cols-2 gap-10 px-5 py-14 sm:px-[clamp(20px,4vw,56px)] lg:grid-cols-[1.4fr_repeat(5,1fr)]">
        <div className="col-span-2 lg:col-span-1">
          <Wordmark animated />
          <p className="mt-4 max-w-xs text-label font-normal text-text-muted">
            {t('One Workspace. Every Conversation. Connected.')}
          </p>
          <p className="mt-5 text-meta font-semibold uppercase tracking-[0.18em] text-text-muted">
            {t('Pick a colour')}
          </p>
          <PaletteStrip size="sm" className="mt-3 max-w-xs" />
        </div>
        {COLS.map((c) => (
          <div key={c.title}>
            <p className="text-meta font-semibold uppercase tracking-[0.18em] text-text-muted">
              {t(c.title)}
            </p>
            <ul className="mt-4 space-y-2.5">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="text-label font-normal text-text-muted transition-colors hover:text-accent"
                  >
                    {t(l.label)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto max-w-[1600px] border-t border-border px-5 py-6 text-meta text-text-muted sm:px-[clamp(20px,4vw,56px)]">
        © {new Date().getFullYear()} {t('SampConnect by Sampledge')}
      </div>
    </footer>
  );
}
