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
import { Heart, LockKeyhole, MessageCircle, ShieldCheck, Sparkles, Video } from 'lucide-react';

/** Glossy 3D icon tiles that float around the sign-in card (decorative, larger screens). */
const FLOATERS = {
  organization: [
    { icon: ShieldCheck, a: '#F5B83D', b: '#B45309', cls: '-left-7 top-16 size-14', d: '0s' },
    { icon: Video, a: '#12825C', b: '#34D399', cls: '-right-6 top-1/3 size-12', d: '-2s' },
    { icon: LockKeyhole, a: '#0EA5E9', b: '#6366F1', cls: '-left-5 bottom-24 size-11', d: '-4s' },
  ],
  personal: [
    { icon: Heart, a: '#F43F5E', b: '#EC4899', cls: '-left-7 top-16 size-14', d: '0s' },
    { icon: Sparkles, a: '#8B5CF6', b: '#EC4899', cls: '-right-6 top-1/3 size-12', d: '-2s' },
    { icon: MessageCircle, a: '#F59E0B', b: '#F97316', cls: '-left-5 bottom-24 size-11', d: '-4s' },
  ],
} as const;

function CardFloaters({ identity }: { identity: AuthIdentity }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 hidden sm:block" aria-hidden>
      {FLOATERS[identity].map((f, i) => (
        <span key={i} className={cn('absolute', f.cls)}>
          <span
            className="sc-l-tile3d sc-l-float flex size-full items-center justify-center rounded-2xl"
            style={{ '--tile-a': f.a, '--tile-b': f.b, animationDelay: f.d } as React.CSSProperties}
          >
            <f.icon className="size-1/2" />
          </span>
        </span>
      ))}
    </div>
  );
}
import { cn, useTheme } from '@sampledge/ui';
import { PublicMaintenance } from '@/components/system-notices';
import {
  OrgBackdrop,
  MobileIdentityStrip,
  OrgHero,
  PersonalBackdrop,
  PersonalHero,
  type AuthIdentity,
} from './auth/identity-scenes';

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

/** Drifting colour orbs, a soft grid and grain (kept for pages outside the two identities). */
export function AuthBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="sc-orb left-[-12%] top-[-18%] size-[46vmax] bg-[#12825C]" />
      <div
        className="sc-orb bottom-[-22%] right-[-14%] size-[44vmax] bg-[#0EA5A0]"
        style={{ animationDelay: '-6s', animationDuration: '22s' }}
      />
      <div className="sc-grid-bg absolute inset-0" />
      <div className="sc-noise absolute inset-0" />
    </div>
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
  /** Which sign-in world to show: premium organization or vibrant personal. */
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
  const mode = useTheme().theme.mode;
  const dark = mode === 'dark';
  // The organization's colours in the visitor's own light or dark, like the backdrop and switch.
  const style = brand
    ? (themeToCssVars(
        createBrandTheme({ primary: brand.primary, secondary: brand.secondary, mode }),
      ) as React.CSSProperties)
    : undefined;
  const personal = identity === 'personal';
  const reduce = useReducedMotion();
  return (
    <main
      className="relative isolate min-h-dvh overflow-hidden bg-bg"
      style={style}
      data-brand={brand ? 'org' : undefined}
      data-identity={identity}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={identity}
          initial={{ opacity: 0, scale: reduce ? 1 : 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0"
        >
          {personal ? <PersonalBackdrop dark={dark} /> : <OrgBackdrop dark={dark} />}
        </motion.div>
      </AnimatePresence>
      <PublicMaintenance />
      <header className="relative z-20 flex items-center justify-between px-5 py-4 sm:px-8">
        <Link
          href="/"
          aria-label={t('SampConnect home')}
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {mark}
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/pricing"
            className="sc-navlink relative hidden rounded-full px-3.5 py-2 text-label text-text-muted hover:text-text md:block"
          >
            {t('Pricing')}
          </Link>
          <LanguagePicker variant="pill" />
          <ModeToggle />
          <SignInThemePicker />
        </div>
      </header>
      <div className="relative z-10 mx-auto grid min-h-[calc(100dvh-72px)] max-w-7xl grid-cols-1 items-center gap-10 px-5 pb-10 sm:px-8 lg:grid-cols-[1fr_minmax(0,auto)] lg:gap-16">
        <section className="hidden lg:block">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={identity}
              initial={{ opacity: 0, x: personal ? 30 : -30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: personal ? -30 : 30 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              {personal ? <PersonalHero /> : <OrgHero dark={dark} />}
            </motion.div>
          </AnimatePresence>
        </section>
        <section className="flex min-w-0 flex-col items-center lg:items-end">
          {brand ? null : <MobileIdentityStrip identity={identity} />}
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              'relative w-full',
              wide ? 'max-w-[560px]' : 'max-w-[440px]',
              personal
                ? 'sc-personal-border rounded-[34px] p-[2px] shadow-[0_30px_80px_-25px_rgba(236,72,153,0.55)]'
                : 'rounded-[20px] shadow-[0_40px_90px_-30px_rgba(2,8,18,0.75)]',
            )}
            data-testid="auth-card"
          >
            {brand ? null : <CardFloaters identity={identity} />}
            <div
              className={cn(
                'relative p-6 backdrop-blur-2xl sm:p-8',
                personal
                  ? 'rounded-[32px] bg-surface/90'
                  : 'rounded-[20px] border border-[#F5B83D]/20 bg-surface-glass',
              )}
            >
              {personal ? null : (
                <div
                  className="pointer-events-none absolute inset-x-10 -top-px h-px bg-gradient-to-r from-transparent via-[#F5B83D] to-transparent"
                  aria-hidden
                />
              )}
              {brand ? null : (
                <div className="mb-5 flex justify-center">
                  <AnimatedLogo mode="intro" className="size-14" />
                </div>
              )}
              <h1 className="text-center font-display text-h1 text-text">{title}</h1>
              <p className="mx-auto mt-2 max-w-sm text-center text-body text-text-muted">
                {subtitle}
              </p>
              <div className="mt-7">{children}</div>
              <div className="mt-7 text-center text-label font-normal text-text-muted">
                {footer}
              </div>
              {brand && !brand.hidePoweredBy && brand.displayName !== 'SampConnect' ? (
                <p className="mt-6 text-center text-meta text-text-subtle">
                  {t('with SampConnect')}
                </p>
              ) : null}
            </div>
          </motion.div>
        </section>
      </div>
    </main>
  );
}
