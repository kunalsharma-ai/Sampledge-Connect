'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { PublicBranding } from '@sampledge/contracts';
import { createBrandTheme, themeToCssVars } from '@sampledge/design-tokens';
import { AnimatedLogo, Wordmark } from './brand';
import { SignInThemePicker } from './workspace/appearance/sign-in-theme-picker';
import { LanguagePicker } from './language-picker';
import { ModeToggle } from './public/mode-toggle';
import { cn, useTheme } from '@sampledge/ui';
import { PublicMaintenance } from '@/components/system-notices';
import { useSignedOutLook } from './public/signed-out-look';
import { IdentityScene, type AuthIdentity } from './auth/identity-scenes';

/** The organization's name and logo in place of the product wordmark (white-label). */
function BrandMark({ brand }: { brand: PublicBranding }) {
  return (
    <span className="inline-flex items-center gap-2.5" data-testid="org-brand">
      {brand.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logo} alt="" className="size-8 rounded-lg object-contain" />
      ) : null}
      <span className="font-display text-[17px] font-bold tracking-tight text-text">
        {brand.displayName}
      </span>
    </span>
  );
}

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  brand,
  wide,
  identity = 'organization',
}: {
  /** Which scene stands beside the form: a team for companies, friends for personal accounts. */
  identity?: AuthIdentity;
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  /** Set once the workspace is known and has its own branding. */
  brand?: PublicBranding | null;
  /** Wider form card (sign-up forms with two columns). */
  wide?: boolean;
}) {
  const t = useT();
  const mark = brand ? <BrandMark brand={brand} /> : <Wordmark animated />;
  useSignedOutLook();
  const mode = useTheme().theme.mode;
  // The organization's colours in the visitor's own light or dark, like the backdrop and switch.
  const style = brand
    ? (themeToCssVars(
        createBrandTheme({ primary: brand.primary, secondary: brand.secondary, mode }),
      ) as React.CSSProperties)
    : undefined;
  const reduce = useReducedMotion();
  const scene = (band: boolean) => (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={identity}
        initial={{ opacity: 0, scale: reduce ? 1 : 1.02 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="h-full"
      >
        <IdentityScene identity={identity} band={band} />
      </motion.div>
    </AnimatePresence>
  );
  return (
    <main
      className="relative isolate min-h-dvh overflow-x-clip bg-bg"
      style={style}
      data-brand={brand ? 'org' : undefined}
      data-identity={identity}
    >
      <PublicMaintenance />
      <div className="mx-auto grid min-h-dvh max-w-[1900px] grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Stays in view while a long form scrolls beside it. */}
        <section className="sticky top-0 hidden h-dvh p-4 lg:block">{scene(false)}</section>
        <section className="flex min-w-0 flex-col">
          <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 py-4 sm:px-8">
            <Link
              href="/"
              aria-label={t('SampConnect home')}
              className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {mark}
            </Link>
            <div className="flex items-center gap-2">
              <LanguagePicker variant="pill" />
              <ModeToggle />
              <SignInThemePicker />
            </div>
          </header>
          <div className="px-4 pb-2 sm:px-8 lg:hidden">{scene(true)}</div>
          <div className="flex flex-1 flex-col items-center justify-center px-4 pb-10 pt-4 sm:px-8 lg:px-14">
            <motion.div
              initial={{ opacity: 0, y: reduce ? 0 : 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className={cn('w-full', wide ? 'max-w-[600px]' : 'max-w-[460px]')}
              data-testid="auth-card"
            >
              {brand ? null : <AnimatedLogo mode="intro" className="mb-5 size-16" />}
              <h1 className="sc-auth-title text-[34px] font-semibold leading-[1.1] text-text sm:text-[42px]">
                {title}
              </h1>
              <p className="mt-3 max-w-md text-body text-text-muted">{subtitle}</p>
              <div className="mt-7">{children}</div>
              <div className="mt-7 text-label font-normal text-text-muted">{footer}</div>
              {brand && !brand.hidePoweredBy && brand.displayName !== 'SampConnect' ? (
                <p className="mt-6 text-meta text-text-subtle">{t('with SampConnect')}</p>
              ) : null}
            </motion.div>
          </div>
        </section>
      </div>
    </main>
  );
}
