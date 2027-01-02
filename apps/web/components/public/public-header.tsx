'use client';
import { msg } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, ChevronDown, Menu, X } from 'lucide-react';
import { Button, cn } from '@sampledge/ui';
import { SiteLink } from '@/components/site/page-film';
import { FEATURE_PAGES, MAIN_PAGES, WORLD_PAGES } from '@/components/site/pages';
import { Wordmark } from '@/components/brand';
import { LanguagePicker } from '@/components/language-picker';
import { SignInThemePicker } from '@/components/workspace/appearance/sign-in-theme-picker';
import { ModeToggle } from './mode-toggle';
import '@/app/site-pages.css';

const LINKS = [
  ...WORLD_PAGES.map((p) => ({ href: `/${p.slug}`, label: p.name as string })),
  { href: '/pricing', label: msg('Pricing') },
  { href: '/help', label: msg('Help') },
];
/** The panel under "Explore": the parts of the app, then the pages about all of it. */
const EXPLORE = [...FEATURE_PAGES, ...MAIN_PAGES];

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
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-5 py-3.5 sm:px-[clamp(20px,4vw,56px)]">
        <Link
          href="/"
          aria-label={t('SampConnect home')}
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Wordmark animated />
        </Link>
        <nav aria-label={t('Main')} className="hidden items-center gap-1 xl:flex">
          <Explore />
          {LINKS.map((l) => {
            const on = l.href === path;
            return (
              <SiteLink
                key={l.href}
                href={l.href}
                film={t(l.label)}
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
          {/* The place of the support button (components/site/support.css). */}
          <span aria-hidden className="size-9 xl:hidden" />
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
            className="max-h-[calc(100dvh-67px)] overflow-y-auto border-t border-border bg-bg xl:hidden"
          >
            <div className="mx-auto grid max-w-7xl gap-1 px-5 py-4">
              <ul className="grid grid-cols-2 gap-1 border-b border-border pb-3 sm:grid-cols-3">
                {EXPLORE.map((p) => (
                  <li key={p.slug}>
                    <SiteLink
                      href={`/${p.slug}`}
                      film={t(p.name)}
                      aria-current={path === `/${p.slug}` ? 'page' : undefined}
                      onClick={() => setOpen(false)}
                      className="flex min-h-11 items-center rounded-lg px-3 py-2 text-label text-text hover:bg-surface-raised"
                    >
                      {t(p.name)}
                    </SiteLink>
                  </li>
                ))}
              </ul>
              {LINKS.map((l) => (
                <SiteLink
                  key={l.href}
                  href={l.href}
                  film={t(l.label)}
                  aria-current={path === l.href ? 'page' : undefined}
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-body text-text hover:bg-surface-raised"
                >
                  {t(l.label)}
                </SiteLink>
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

/** "Explore": a button and the panel it opens. Escape, a press outside or leaving it closes it. */
function Explore() {
  const t = useT();
  const path = usePathname();
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div
      ref={box}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="explore-panel"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex items-center gap-1 rounded-full px-3.5 py-2 text-label transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          open || EXPLORE.some((p) => path === `/${p.slug}`) ? 'text-text' : 'text-text-muted',
        )}
      >
        {t('Explore')}
        <ChevronDown
          className={cn('size-4 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      <div
        id="explore-panel"
        hidden={!open}
        className="absolute inset-x-0 top-full border-b border-border bg-bg shadow-[0_40px_60px_-40px_rgba(0,0,0,.6)]"
      >
        <ul className="mx-auto grid max-h-[calc(100dvh-68px)] max-w-[1600px] grid-cols-3 gap-1 overflow-y-auto px-8 py-5 2xl:grid-cols-4">
          {EXPLORE.map((p) => (
            <li key={p.slug}>
              <SiteLink
                href={`/${p.slug}`}
                film={t(p.name)}
                aria-current={path === `/${p.slug}` ? 'page' : undefined}
                onClick={() => setOpen(false)}
                data-page={p.slug}
                className="flex items-center gap-4 rounded-2xl p-3 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  aria-hidden
                  className="grid size-12 shrink-0 place-items-center rounded-xl bg-[linear-gradient(160deg,var(--p-bg),var(--p-to))] font-display text-h3 text-[var(--p-ink)]"
                >
                  {t(p.name)[0]}
                </span>
                <span>
                  <span className="block text-body text-text">{t(p.name)}</span>
                  <span className="block text-label font-normal text-text-muted">{t(p.line)}</span>
                </span>
              </SiteLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
