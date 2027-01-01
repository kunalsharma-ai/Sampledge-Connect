'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { Button, cn } from '@sampledge/ui';
import { SiteLink } from '@/components/site/page-film';
import { Wordmark } from '@/components/brand';
import { LanguagePicker } from '@/components/language-picker';
import { SignInThemePicker } from '@/components/workspace/appearance/sign-in-theme-picker';
import { ModeToggle } from './mode-toggle';

const LINKS = [
  { href: '/#day', label: 'One day' },
  { href: '/#features', label: 'Features' },
  { href: '/#make-it-yours', label: 'Themes' },
  { href: '/#security', label: 'Security' },
  { href: '/pricing', label: 'Pricing' },
];

/**
 * Glass header for the public pages: animated logo, page links, language, light/dark switch,
 * colour theme picker, Sign in and Join. Turns solid once the page scrolls, or at once with
 * `solid` (over a scene with a sky of its own).
 */
export function PublicHeader({ solid }: { solid?: boolean }) {
  const t = useT();
  const path = usePathname();
  const reduce = useReducedMotion();
  const [scrolled, setScrolled] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header
      className={cn(
        'sticky top-0 z-40 transition-[background-color,box-shadow,border-color] duration-300',
        solid
          ? 'border-b border-border bg-bg/95 backdrop-blur-xl'
          : scrolled
            ? 'border-b border-border bg-bg/75 shadow-[0_10px_40px_-20px_rgba(0,0,0,.45)] backdrop-blur-xl'
            : 'border-b border-transparent',
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
        <Link
          href="/"
          aria-label={t('SampConnect home')}
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Wordmark animated />
        </Link>
        <nav aria-label={t('Main')} className="hidden items-center gap-1 xl:flex">
          {LINKS.map((l) => {
            const on = l.href === path;
            return (
              <SiteLink
                key={l.href}
                href={l.href}
                film={l.href === '/pricing' ? t(l.label) : undefined}
                aria-current={on ? 'page' : undefined}
                className={cn(
                  'sc-navlink relative rounded-full px-3.5 py-2 text-label transition-colors hover:text-text',
                  on ? 'text-text' : 'text-text-muted',
                )}
              >
                {t(l.label)}
              </SiteLink>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <LanguagePicker className="hidden sm:block" />
          <ModeToggle />
          <SignInThemePicker className="hidden md:inline-flex" />
          <Button asChild variant="ghost" className="hidden sm:inline-flex">
            <SiteLink href="/login" film={t('Sign in')}>
              {t('Sign in')}
            </SiteLink>
          </Button>
          <Button asChild className="sc-cta-glow hidden sm:inline-flex">
            <SiteLink href="/signup" film={t('Join SampConnect')}>
              {t('Join SampConnect')} <ArrowRight className="rtl:rotate-180" />
            </SiteLink>
          </Button>
          <button
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-full border border-border bg-surface/80 text-text xl:hidden"
            aria-label={open ? t('Close menu') : t('Open menu')}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open ? (
          <motion.nav
            aria-label={t('Main')}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: reduce ? 0 : 0.25 }}
            className="overflow-hidden border-t border-border bg-bg/95 backdrop-blur-xl xl:hidden"
          >
            <div className="mx-auto grid max-w-7xl gap-1 px-5 py-4">
              {LINKS.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-body text-text hover:bg-surface-raised"
                >
                  {t(l.label)}
                </Link>
              ))}
              <div className="mt-2 flex flex-wrap items-center gap-2 px-1">
                <LanguagePicker variant="pill" align="start" />
                <SignInThemePicker />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button asChild variant="secondary">
                  <SiteLink href="/login" film={t('Sign in')}>
                    {t('Sign in')}
                  </SiteLink>
                </Button>
                <Button asChild>
                  <SiteLink href="/signup" film={t('Join SampConnect')}>
                    {t('Join SampConnect')}
                  </SiteLink>
                </Button>
              </div>
            </div>
          </motion.nav>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
