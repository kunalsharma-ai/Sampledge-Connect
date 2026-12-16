'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { Button, cn } from '@sampledge/ui';
import { Wordmark } from '@/components/brand';
import { LanguagePicker } from '@/components/language-picker';
import { SignInThemePicker } from '@/components/workspace/appearance/sign-in-theme-picker';
import { ModeToggle } from './mode-toggle';

const LINKS = [
  { href: '/#features', label: 'Features' },
  { href: '/#make-it-yours', label: 'Themes' },
  { href: '/#security', label: 'Security' },
  { href: '/pricing', label: 'Pricing' },
];

/**
 * Glass header for the public pages: animated logo, page links, language, light/dark switch,
 * colour theme picker, Sign in and Create workspace. Turns solid once the page scrolls.
 */
export function PublicHeader() {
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
        scrolled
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
        <nav aria-label={t('Main')} className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => {
            const on = l.href === path;
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={on ? 'page' : undefined}
                className={cn(
                  'sc-navlink relative rounded-full px-3.5 py-2 text-label transition-colors hover:text-text',
                  on ? 'text-text' : 'text-text-muted',
                )}
              >
                {t(l.label)}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <LanguagePicker className="hidden sm:block" />
          <ModeToggle />
          <SignInThemePicker className="hidden md:inline-flex" />
          <Button asChild variant="ghost" className="hidden sm:inline-flex">
            <Link href="/login">{t('Sign in')}</Link>
          </Button>
          <Button asChild className="sc-cta-glow hidden sm:inline-flex">
            <Link href="/register">
              {t('Create workspace')} <ArrowRight className="rtl:rotate-180" />
            </Link>
          </Button>
          <button
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-full border border-border bg-surface/80 text-text lg:hidden"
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
            className="overflow-hidden border-t border-border bg-bg/95 backdrop-blur-xl lg:hidden"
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
                  <Link href="/login">{t('Sign in')}</Link>
                </Button>
                <Button asChild>
                  <Link href="/register">{t('Create workspace')}</Link>
                </Button>
              </div>
            </div>
          </motion.nav>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
