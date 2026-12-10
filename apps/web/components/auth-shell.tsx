'use client';
import * as React from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  Bell,
  BriefcaseBusiness,
  CalendarClock,
  CheckCheck,
  Heart,
  MessageCircle,
  Sparkles,
  UserPlus,
  Video,
} from 'lucide-react';
import type { PublicBranding } from '@sampledge/contracts';
import { createBrandTheme, themeToCssVars } from '@sampledge/design-tokens';
import { AnimatedLogo, Wordmark } from './brand';
import { AppearancePicker } from './auth/appearance-picker';
import { LanguagePicker } from './language-picker';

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

/** Drifting colour orbs, a soft grid and grain: the moving backdrop behind every sign-in page. */
export function AuthBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="sc-orb left-[-12%] top-[-18%] size-[46vmax] bg-[#3B82F6]" />
      <div
        className="sc-orb bottom-[-22%] right-[-14%] size-[44vmax] bg-[#7C3AED]"
        style={{ animationDelay: '-6s', animationDuration: '22s' }}
      />
      <div
        className="sc-orb left-[38%] top-[48%] size-[26vmax] bg-[#F59E0B] opacity-30"
        style={{ animationDelay: '-11s', animationDuration: '26s' }}
      />
      <div
        className="sc-orb right-[18%] top-[-10%] size-[22vmax] bg-[#EC4899] opacity-30"
        style={{ animationDelay: '-3s', animationDuration: '20s' }}
      />
      <div className="sc-grid-bg absolute inset-0" />
      <div className="sc-noise absolute inset-0" />
    </div>
  );
}

const CHIPS = [
  { icon: MessageCircle, label: 'Chats', color: '#3B82F6' },
  { icon: Sparkles, label: 'Status', color: '#EC4899' },
  { icon: UserPlus, label: 'Network', color: '#8B5CF6' },
  { icon: Video, label: 'Meetings', color: '#14B8A6' },
  { icon: BriefcaseBusiness, label: 'Business', color: '#F59E0B' },
];

const RINGS = [
  { i: 'AK', from: '#F59E0B', to: '#EC4899' },
  { i: 'MC', from: '#3B82F6', to: '#8B5CF6' },
  { i: 'RS', from: '#14B8A6', to: '#3B82F6' },
  { i: 'EL', from: '#EC4899', to: '#F97316' },
];

/** A live-looking preview of SampConnect: status rings, a chat and activity pop-ups. */
function Showcase() {
  return (
    <div className="relative mx-auto mt-10 h-[340px] w-full max-w-[440px]" aria-hidden>
      {/* Main chat card */}
      <motion.div
        initial={{ opacity: 0, y: 24, rotate: -2 }}
        animate={{ opacity: 1, y: 0, rotate: -2 }}
        transition={{ duration: 0.6, delay: 0.15 }}
        className="absolute left-4 top-6 w-[300px] rounded-3xl border border-white/10 bg-surface-glass p-4 shadow-2xl backdrop-blur-xl"
      >
        <div className="flex gap-2.5">
          {RINGS.map((r, k) => (
            <motion.span
              key={r.i}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.35 + k * 0.08, type: 'spring', stiffness: 320, damping: 18 }}
              className="relative flex size-11 items-center justify-center rounded-full p-[2px]"
              style={{ background: `conic-gradient(${r.from}, ${r.to}, ${r.from})` }}
            >
              <span className="flex size-full items-center justify-center rounded-full border-2 border-surface bg-surface-raised text-[11px] font-semibold text-text">
                {r.i}
              </span>
            </motion.span>
          ))}
        </div>
        <div className="mt-4 space-y-2">
          {[
            { own: false, text: 'Morning! Did the Q4 deck land? 📊', d: 0.6 },
            { own: true, text: 'Yes, shared it in #bids just now', d: 0.85 },
            { own: false, text: 'Brilliant. Call at 11?', d: 1.1 },
          ].map((m) => (
            <motion.div
              key={m.text}
              initial={{ opacity: 0, x: m.own ? 16 : -16, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              transition={{ delay: m.d, duration: 0.35 }}
              className={
                m.own
                  ? 'ml-auto flex w-fit max-w-[85%] items-end gap-1 rounded-2xl rounded-br-md bg-[linear-gradient(135deg,#3B82F6,#7C3AED)] px-3 py-2 text-[12.5px] text-white'
                  : 'w-fit max-w-[85%] rounded-2xl rounded-bl-md bg-bubble-other px-3 py-2 text-[12.5px] text-text'
              }
            >
              {m.text}
              {m.own ? <CheckCheck className="size-3.5 shrink-0 text-sky-200" /> : null}
            </motion.div>
          ))}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.4 }}
            className="flex w-fit gap-1 rounded-2xl rounded-bl-md bg-bubble-other px-3 py-2.5"
          >
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="size-1.5 animate-[sc-typing_1.2s_ease-in-out_infinite] rounded-full bg-text-muted"
                style={{ animationDelay: `${i * 0.15}s` }}
              />
            ))}
          </motion.div>
        </div>
      </motion.div>

      {/* Floating activity pop-ups */}
      {[
        {
          icon: Heart,
          color: '#EC4899',
          title: 'Aisha liked your post',
          sub: 'just now',
          cls: 'right-0 top-0',
          d: 1.2,
          float: '0s',
        },
        {
          icon: UserPlus,
          color: '#8B5CF6',
          title: '3 new connection requests',
          sub: 'Network',
          cls: 'right-[-72px] top-[236px]',
          d: 1.5,
          float: '-2s',
        },
        {
          icon: CalendarClock,
          color: '#14B8A6',
          title: 'Client review in 10 min',
          sub: 'Join with one tap',
          cls: 'bottom-[-18px] left-0',
          d: 1.8,
          float: '-4s',
        },
      ].map((n) => (
        <motion.div
          key={n.title}
          initial={{ opacity: 0, y: 16, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: n.d, type: 'spring', stiffness: 260, damping: 20 }}
          className={`absolute ${n.cls}`}
        >
          <div
            className="sc-float flex items-center gap-2.5 rounded-2xl border border-white/10 bg-surface-glass py-2 pl-2 pr-3.5 shadow-xl backdrop-blur-xl"
            style={{ animationDelay: n.float }}
          >
            <span
              className="flex size-8 items-center justify-center rounded-xl text-white"
              style={{ background: n.color }}
            >
              <n.icon className="size-4" />
            </span>
            <span>
              <span className="block text-[12px] font-semibold text-text">{n.title}</span>
              <span className="block text-[11px] text-text-muted">{n.sub}</span>
            </span>
          </div>
        </motion.div>
      ))}
      <motion.span
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ delay: 2, type: 'spring' }}
        className="absolute right-16 top-[96px] flex size-9 items-center justify-center rounded-full bg-[#F59E0B] text-white shadow-lg"
      >
        <Bell className="size-4" />
        <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-[#EF4444] text-[9px] font-bold">
          5
        </span>
      </motion.span>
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
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  /** Set once the workspace is known and has its own branding. */
  brand?: PublicBranding | null;
  /** Wider form card (sign-up forms with two columns). */
  wide?: boolean;
}) {
  const style = brand
    ? (themeToCssVars(
        createBrandTheme({ primary: brand.primary, secondary: brand.secondary, mode: brand.mode }),
      ) as React.CSSProperties)
    : undefined;
  const mark = brand ? <BrandMark brand={brand} /> : <Wordmark animated />;
  return (
    <main
      className="relative isolate min-h-dvh overflow-hidden bg-bg"
      style={style}
      data-brand={brand ? 'org' : undefined}
    >
      <AuthBackdrop />
      <header className="relative z-20 flex items-center justify-between px-5 py-4 sm:px-8">
        <Link
          href="/"
          aria-label="SampConnect home"
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {mark}
        </Link>
        <div className="flex items-center gap-2">
          <LanguagePicker variant="pill" />
          <AppearancePicker />
        </div>
      </header>
      <div className="relative z-10 mx-auto grid min-h-[calc(100dvh-72px)] max-w-7xl grid-cols-1 items-center gap-10 px-5 pb-10 sm:px-8 lg:grid-cols-[1fr_minmax(0,auto)] lg:gap-16">
        <section className="hidden lg:block">
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-glass px-3 py-1.5 text-meta font-semibold text-text-muted backdrop-blur"
          >
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-success" />
            </span>
            One Workspace. Every Conversation. Connected.
          </motion.p>
          <motion.h2
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            className="mt-5 max-w-xl font-display text-[44px] font-bold leading-[1.08] tracking-tight text-text"
          >
            Chat, share, meet and grow your network.{' '}
            <span className="sc-gradient-text">All in one place.</span>
          </motion.h2>
          <ul className="mt-6 flex flex-wrap gap-2">
            {CHIPS.map((c, i) => (
              <motion.li
                key={c.label}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 + i * 0.06 }}
                className="flex items-center gap-1.5 rounded-full border border-border bg-surface-glass px-3 py-1.5 text-label text-text backdrop-blur"
              >
                <span
                  className="flex size-5 items-center justify-center rounded-full text-white"
                  style={{ background: c.color }}
                >
                  <c.icon className="size-3" aria-hidden />
                </span>
                {c.label}
              </motion.li>
            ))}
          </ul>
          <Showcase />
        </section>
        <section className="flex min-w-0 justify-center lg:justify-end">
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className={
              'relative w-full rounded-[28px] border border-border bg-surface-glass p-6 shadow-[0_30px_80px_-30px_rgba(15,23,42,0.55)] backdrop-blur-2xl sm:p-8 ' +
              (wide ? 'max-w-[560px]' : 'max-w-[440px]')
            }
          >
            <div
              className="pointer-events-none absolute inset-x-10 -top-px h-px bg-gradient-to-r from-transparent via-[#7C3AED] to-transparent"
              aria-hidden
            />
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
            <div className="mt-7 text-center text-label font-normal text-text-muted">{footer}</div>
            {brand && !brand.hidePoweredBy && brand.displayName !== 'SampConnect' ? (
              <p className="mt-6 text-center text-meta text-text-subtle">with SampConnect</p>
            ) : null}
          </motion.div>
        </section>
      </div>
    </main>
  );
}
