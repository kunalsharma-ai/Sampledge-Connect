'use client';
import { SAMP_APP_BRANDS, SAMP_APP_KEYS } from '@sampledge/contracts';
import { SampAppLogo } from '@/components/samp-app-logo';
import { rich, useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  AtSign,
  BarChart3,
  Bell,
  Bot,
  Building2,
  Cake,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  Clock3,
  CloudOff,
  Contact,
  FileText,
  Flame,
  FolderOpen,
  Gamepad2,
  Gift,
  KeyRound,
  Languages,
  ListChecks,
  Lock,
  MessageCircle,
  MonitorUp,
  Palette,
  Phone,
  QrCode,
  ScrollText,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Video,
  Workflow,
} from 'lucide-react';
import { Button, cn } from '@sampledge/ui';
import { CountUp } from '@/components/home/dashboard';
import { AnimatedLogo } from '@/components/brand';
import { SignInThemePicker } from '@/components/workspace/appearance/sign-in-theme-picker';
import { Face, Reveal, SpotCard, useLoopStep } from './motion-bits';
import { ModeToggle } from './mode-toggle';
import { PaletteStrip } from './palette-strip';

/* ─── Section heading ─────────────────────────────────────────────────────── */

export function SectionHead({
  kicker,
  title,
  body,
  center,
}: {
  kicker: string;
  title: React.ReactNode;
  body?: string;
  center?: boolean;
}) {
  return (
    <Reveal className={cn('max-w-2xl', center && 'mx-auto text-center')}>
      <p
        className={cn(
          'inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent-soft px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-text',
        )}
      >
        <Sparkles className="size-3.5 text-accent" aria-hidden />
        {kicker}
      </p>
      <h2 className="mt-4 font-display text-[34px] font-extrabold leading-[1.1] tracking-tight text-text sm:text-[44px]">
        {title}
      </h2>
      {body ? <p className="mt-4 text-body text-text-muted">{body}</p> : null}
    </Reveal>
  );
}

/* ─── Feature ribbon ──────────────────────────────────────────────────────── */

const RIBBON_A = [
  { icon: MessageCircle, label: 'Chat', c: '#12825C' },
  { icon: Phone, label: 'Voice calls', c: '#0EA5E9' },
  { icon: Video, label: 'Video meetings', c: '#8B5CF6' },
  { icon: MonitorUp, label: 'Screen share with sound', c: '#EC4899' },
  { icon: FileText, label: 'Recordings and transcripts', c: '#F59E0B' },
  { icon: CalendarDays, label: 'Calendar and booking links', c: '#14B8A6' },
  { icon: ListChecks, label: 'Tasks and approvals', c: '#6366F1' },
  { icon: FolderOpen, label: 'Files', c: '#F97316' },
  { icon: Bot, label: 'Private AI assistant', c: '#A855F7' },
  { icon: Bell, label: 'Notifications with sound', c: '#EF4444' },
  { icon: Languages, label: '37 languages', c: '#22C55E' },
];
const RIBBON_B = [
  { icon: Sparkles, label: 'Status updates', c: '#EC4899' },
  { icon: Send, label: 'Posts', c: '#0EA5E9' },
  { icon: Users, label: 'Communities', c: '#12825C' },
  { icon: Search, label: 'People search', c: '#6366F1' },
  { icon: Contact, label: 'Contacts', c: '#14B8A6' },
  { icon: Gamepad2, label: 'Games', c: '#F43F5E' },
  { icon: Flame, label: 'Streaks and badges', c: '#F97316' },
  { icon: Gift, label: 'Greeting cards', c: '#F5B83D' },
  { icon: Cake, label: 'Birthdays', c: '#EC4899' },
  { icon: QrCode, label: 'Scan Profile QR', c: '#0F6B4F' },
  { icon: Palette, label: '113 chat themes', c: '#8B5CF6' },
  { icon: KeyRound, label: 'Single sign-on', c: '#64748B' },
];

function Ribbon({ items, rev }: { items: typeof RIBBON_A; rev?: boolean }) {
  const t = useT();
  const row = (hidden: boolean) =>
    items.map((it) => (
      <li
        key={`${it.label}${hidden ? '-2' : ''}`}
        aria-hidden={hidden || undefined}
        className={cn(
          'me-3 flex shrink-0 items-center gap-2 rounded-full border border-border bg-surface/80 py-1.5 pe-4 ps-1.5 text-label text-text shadow-sm backdrop-blur',
          hidden && 'sc-marquee-copy',
        )}
      >
        <span
          className="sc-l-tile3d flex size-7 items-center justify-center rounded-full"
          style={{ '--tile-a': it.c, '--tile-b': `${it.c}AA` } as React.CSSProperties}
        >
          <it.icon className="size-3.5" aria-hidden />
        </span>
        {t(it.label)}
      </li>
    ));
  return (
    <div className={cn('sc-marquee overflow-hidden py-1.5', rev && 'sc-marquee--rev')}>
      <ul className="sc-marquee__track">
        {row(false)}
        {row(true)}
      </ul>
    </div>
  );
}

export function FeatureRibbon() {
  const t = useT();
  return (
    <section aria-label={t('Everything included')} className="relative py-10">
      <Ribbon items={RIBBON_A} />
      <Ribbon items={RIBBON_B} rev />
    </section>
  );
}

/* ─── Bento illustrations ─────────────────────────────────────────────────── */

const STATES = [
  { label: 'Queued', icon: Clock3, c: '#94A3B8' },
  { label: 'Sending', icon: Send, c: '#F59E0B' },
  { label: 'Sent', icon: CheckCircle2, c: '#0EA5E9' },
  { label: 'Delivered', icon: CheckCheck, c: '#8B5CF6' },
  { label: 'Read', icon: CheckCheck, c: '#22C55E' },
];

function OfflineArt() {
  const t = useT();
  const { ref, step } = useLoopStep(STATES.length, 1000);
  return (
    <div ref={ref} className="mt-6 rounded-2xl border border-border bg-surface-sunken/70 p-4">
      <div className="flex items-center justify-between gap-2 text-meta text-text-muted">
        <span className="flex items-center gap-1.5">
          <CloudOff
            className={cn('size-4', step < 2 ? 'text-amber-400' : 'text-text-subtle')}
            aria-hidden
          />
          {step < 2 ? t('No connection') : t('Connected')}
        </span>
        <span className="font-mono">{t('Saved on device first')}</span>
      </div>
      <div className="mt-3 ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-sm bg-bubble-own px-3 py-2 text-label font-normal text-bubble-own-fg">
        {t('Quote attached, please review by 5 pm')}
      </div>
      <ol className="mt-4 grid grid-cols-5 gap-1.5">
        {STATES.map((s, i) => {
          const on = i <= step;
          return (
            <li key={s.label} className="flex flex-col items-center gap-1.5 text-center">
              <motion.span
                animate={{ scale: i === step ? 1.15 : 1 }}
                className={cn(
                  'flex size-9 items-center justify-center rounded-full border-2 transition-colors duration-300',
                  on ? 'text-white' : 'border-border text-text-subtle',
                )}
                style={
                  on
                    ? { background: s.c, borderColor: s.c, boxShadow: `0 8px 18px -6px ${s.c}` }
                    : undefined
                }
              >
                <s.icon className="size-4" aria-hidden />
              </motion.span>
              <span
                className={cn(
                  'text-[10px] font-medium sm:text-meta',
                  on ? 'text-text' : 'text-text-subtle',
                )}
              >
                {t(s.label)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function CallArt() {
  return (
    <div className="mt-6 grid grid-cols-3 gap-2">
      {(
        [
          ['AR', '#F472B6', '#8B5CF6'],
          ['MK', '#F59E0B', '#EF4444'],
          ['SJ', '#22D3EE', '#2563EB'],
          ['PN', '#34D399', '#0F6B4F'],
          ['DL', '#A78BFA', '#6366F1'],
          ['YT', '#FB7185', '#F97316'],
        ] as const
      ).map(([n, a, b], i) => (
        <div
          key={n}
          className="relative flex aspect-video items-center justify-center rounded-xl bg-[linear-gradient(160deg,#0F172A,#1E3A5F)]"
        >
          {i === 1 ? (
            <span className="sc-l-pulse absolute size-9 rounded-full border-2 border-emerald-400" />
          ) : null}
          <Face
            name={n}
            from={a}
            to={b}
            className={cn('size-9 text-[10px]', i === 1 && 'ring-2 ring-emerald-400')}
          />
        </div>
      ))}
    </div>
  );
}

function AiArt() {
  const t = useT();
  const { ref, step } = useLoopStep(3, 1200, 2);
  return (
    <div ref={ref} className="mt-6 space-y-2.5">
      <div className="ms-auto w-fit rounded-2xl rounded-ee-sm bg-accent px-3 py-1.5 text-meta text-accent-fg">
        {t('Summarise this week’s client threads')}
      </div>
      <div className="rounded-2xl rounded-es-sm border border-border bg-surface-sunken/70 p-3">
        <p className="flex items-center gap-1.5 text-meta font-semibold text-text">
          <Bot className="size-4 text-[#A855F7]" aria-hidden /> {t('Assistant')}
        </p>
        <div className="mt-2 space-y-1.5">
          {[0.95, 0.8, 0.6].map((w, i) => (
            <motion.span
              key={i}
              className="block h-2 origin-left rounded bg-text/15"
              style={{ width: `${w * 100}%` }}
              animate={{ scaleX: step >= i ? 1 : 0 }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
            />
          ))}
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {['#client-acme', '#field-team'].map((s) => (
            <span
              key={s}
              className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-text"
            >
              {t('Source')}: {s}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The apps shown to visitors. Samp360 DIY, MADP and SampBuzz are for the teams that use them, so they are not advertised here. */
const SUITE = SAMP_APP_KEYS.filter((k) => !['samp360diy', 'madp', 'sampbuzz'].includes(k));

function SuiteArt() {
  // The six Sampledge apps (official animated logos) orbit SampConnect.
  return (
    <div className="relative mx-auto mt-10 size-[200px]">
      <div className="sc-l-spin absolute inset-0 rounded-full border border-dashed border-accent/40">
        {SUITE.map((k, i) => {
          const a = (i * 360) / SUITE.length;
          return (
            <span
              key={k}
              className="absolute left-1/2 top-1/2"
              style={{ transform: `rotate(${a}deg) translateY(-100px) rotate(${-a}deg)` }}
            >
              <span className="sc-l-counter -ms-5 -mt-5 block">
                <SampAppLogo app={k} size={40} tile delay={i * 90} />
              </span>
            </span>
          );
        })}
      </div>
      <div className="absolute inset-0 m-auto flex size-20 items-center justify-center">
        <AnimatedLogo mode="loading" className="size-16" />
      </div>
    </div>
  );
}

/** "Works with the Sampledge suite": the six official logos, sliding past endlessly. */
export function SuiteStrip() {
  const t = useT();
  const items = [...SUITE, ...SUITE];
  return (
    <section
      id="suite"
      aria-labelledby="suite-title"
      className="relative mx-auto max-w-7xl scroll-mt-24 px-5 py-14 sm:px-8"
    >
      <Reveal className="mx-auto max-w-2xl text-center">
        <h2
          id="suite-title"
          className="font-display text-[28px] font-extrabold leading-tight tracking-tight text-text sm:text-[34px]"
        >
          {t('Works with the Sampledge suite')}
        </h2>
        <p className="mt-3 text-body text-text-muted">
          {t('One sign-in opens every app, and each one posts its updates into your chats.')}
        </p>
      </Reveal>
      <ul className="sr-only">
        {SUITE.map((k) => (
          <li key={k}>
            {SAMP_APP_BRANDS[k].name}: {SAMP_APP_BRANDS[k].tagline}
          </li>
        ))}
      </ul>
      <div className="sc-marquee mt-8 overflow-hidden" aria-hidden>
        <div className="sc-marquee__track gap-4 py-3">
          {items.map((k, i) => (
            <SpotCard key={`${k}-${i}`} className="h-[88px] shrink-0 px-6">
              <span className="flex h-full items-center">
                <SampAppLogo app={k} variant="logo" size={52} delay={(i % 6) * 80} decorative />
              </span>
            </SpotCard>
          ))}
        </div>
      </div>
    </section>
  );
}

function IsolationArt() {
  return (
    <div className="relative mx-auto mt-6 flex size-[150px] items-center justify-center">
      <span className="sc-l-spin absolute inset-0 rounded-full border-2 border-dashed border-[#F5B83D]/50" />
      <span className="sc-l-spin-rev absolute inset-4 rounded-full border border-accent/40" />
      <span className="sc-l-pulse absolute inset-8 rounded-full bg-accent/20" />
      <span
        className="sc-l-tile3d flex size-16 items-center justify-center rounded-2xl"
        style={{ '--tile-a': '#F5B83D', '--tile-b': '#B45309' } as React.CSSProperties}
      >
        <Building2 className="size-8" aria-hidden />
      </span>
    </div>
  );
}

function BrandArt() {
  const sw = ['#2563EB', '#7C3AED', '#0F6B4F', '#E11D48', '#EA580C', '#0891B2'];
  return (
    <div className="mt-6 flex items-center gap-4">
      <AnimatedLogo mode="intro" className="size-16" />
      <div className="flex -space-x-2 rtl:space-x-reverse">
        {sw.map((c, i) => (
          <motion.span
            key={c}
            className="size-9 rounded-full border-2 border-surface shadow-md"
            style={{
              background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,.6), transparent 40%), ${c}`,
            }}
            whileHover={{ y: -6 }}
            initial={{ y: 0 }}
            animate={{ y: [0, -4, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.15 }}
          />
        ))}
      </div>
    </div>
  );
}

function SocialArt() {
  const t = useT();
  const reduce = useReducedMotion();
  const chips = [
    { icon: ListChecks, label: 'Approval needed', c: '#6366F1', r: -6 },
    { icon: Sparkles, label: 'New status', c: '#EC4899', r: 4 },
    { icon: Gamepad2, label: 'Your move', c: '#F43F5E', r: -3 },
    { icon: Flame, label: '12-day streak', c: '#F97316', r: 5 },
    { icon: Users, label: 'Community invite', c: '#12825C', r: -4 },
    { icon: AtSign, label: 'You were mentioned', c: '#0EA5E9', r: 3 },
  ];
  return (
    <div className="mt-6 flex flex-wrap gap-2.5">
      {chips.map((c, i) => (
        <motion.span
          key={c.label}
          initial={reduce ? false : { opacity: 0, y: 16, rotate: 0 }}
          whileInView={{ opacity: 1, y: 0, rotate: c.r }}
          whileHover={{ rotate: 0, scale: 1.06 }}
          viewport={{ once: true }}
          transition={{ delay: i * 0.08, type: 'spring', stiffness: 220, damping: 16 }}
          className="flex items-center gap-2 rounded-2xl border border-border bg-surface px-3 py-2 text-label text-text shadow-md"
        >
          <span
            className="sc-l-tile3d flex size-7 items-center justify-center rounded-lg"
            style={{ '--tile-a': c.c, '--tile-b': `${c.c}99` } as React.CSSProperties}
          >
            <c.icon className="size-3.5" aria-hidden />
          </span>
          {t(c.label)}
        </motion.span>
      ))}
    </div>
  );
}

/* ─── Features bento ──────────────────────────────────────────────────────── */

const BENTO = [
  {
    icon: CloudOff,
    a: '#06B6D4',
    b: '#12825C',
    title: 'Offline-first, with honest ticks',
    body: 'Every message is saved on the device before it is sent, then synced in order when the connection returns. Queued, sending, sent, delivered and read are shown only when the server has confirmed them.',
    art: OfflineArt,
    span: 'lg:col-span-2',
  },
  {
    icon: Video,
    a: '#12825C',
    b: '#34D399',
    title: 'Calls on your own servers',
    body: 'Voice and video calls, screen share, recordings and external guests, all on infrastructure you run.',
    art: CallArt,
    span: '',
  },
  {
    icon: Bot,
    a: '#8B5CF6',
    b: '#EC4899',
    title: 'A private AI assistant',
    body: 'Summaries, search and answers with sources from a model server you choose. Nothing leaves your setup.',
    art: AiArt,
    span: '',
  },
  {
    icon: Workflow,
    a: '#0EA5E9',
    b: '#6366F1',
    title: 'Built for the Sampledge suite',
    body: 'Samptrek, SampForce, SampBidX and the other modules post cards, tasks and approvals into chat.',
    art: SuiteArt,
    span: '',
  },
  {
    icon: ShieldCheck,
    a: '#F5B83D',
    b: '#EA580C',
    title: 'Tenant isolation',
    body: 'Each organization’s data is scoped on the server from the signed token, never from the client.',
    art: IsolationArt,
    span: '',
  },
  {
    icon: Smartphone,
    a: '#F43F5E',
    b: '#F59E0B',
    title: 'Work and social, one app',
    body: 'Tasks and approvals for work. Status, posts, communities and games for the social side. One inbox and one notification bell for both, on the web and on your phone.',
    art: SocialArt,
    span: 'lg:col-span-2',
  },
  {
    icon: Palette,
    a: '#7C3AED',
    b: '#2563EB',
    title: 'Your brand, not ours',
    body: 'Your name, logo and colors across the app, the sign-in page and guest emails.',
    art: BrandArt,
    span: '',
  },
];

export function FeaturesBento() {
  const t = useT();
  return (
    <section id="features" className="relative mx-auto max-w-7xl scroll-mt-24 px-5 py-24 sm:px-8">
      <SectionHead
        kicker={t('Everything in one place')}
        title={rich(t('One app for every {conversation}'), {
          conversation: <span className="sc-l-gradient-text">{t('conversation')}</span>,
        })}
        body={t(
          'Chat, calls, meetings, tasks and the Sampledge modules together, for your team and your clients, on servers you control.',
        )}
        center
      />
      <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {BENTO.map((f, i) => (
          <Reveal key={f.title} delay={(i % 3) * 0.08} className={f.span}>
            <SpotCard className="h-full p-6 sm:p-7">
              <span
                className="sc-l-tile3d flex size-12 items-center justify-center rounded-2xl transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110"
                style={{ '--tile-a': f.a, '--tile-b': f.b } as React.CSSProperties}
              >
                <f.icon className="size-6" aria-hidden />
              </span>
              <h3 className="mt-5 font-display text-h3 text-text">{t(f.title)}</h3>
              <p className="mt-2 text-label font-normal text-text-muted">{t(f.body)}</p>
              <f.art />
            </SpotCard>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ─── Make it yours (live theme playground) ───────────────────────────────── */

function LivePreview() {
  const t = useT();
  const { ref, step } = useLoopStep(3, 1400, 2);
  return (
    <div
      ref={ref}
      className="sc-l-sheen relative overflow-hidden rounded-3xl border border-border bg-surface shadow-[0_40px_90px_-35px_rgba(0,0,0,.6)]"
    >
      <div className="flex items-center gap-2 border-b border-border bg-surface-raised px-4 py-3">
        <Face name="DT" from="#22D3EE" to="#2563EB" className="size-8 text-[10px]" />
        <div className="flex-1">
          <p className="text-label text-text">{t('Design team')}</p>
          <p className="text-meta text-success">{t('3 online')}</p>
        </div>
        <span className="flex size-8 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Video className="size-4" aria-hidden />
        </span>
      </div>
      <div className="space-y-2.5 bg-[radial-gradient(circle_at_80%_0%,var(--sc-color-accent-soft),transparent_60%)] p-4">
        <div className="w-fit max-w-[80%] rounded-2xl rounded-es-sm bg-bubble-other px-3 py-2 text-label font-normal text-bubble-other-fg">
          {t('Try a palette, the whole page follows 🎨')}
        </div>
        {step >= 1 ? (
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="ms-auto w-fit max-w-[80%] rounded-2xl rounded-ee-sm bg-bubble-own px-3 py-2 text-label font-normal text-bubble-own-fg"
          >
            {t('Dark mode looks great too')}
            <CheckCheck className="ms-1 inline size-3.5" aria-hidden />
          </motion.div>
        ) : null}
        {step >= 2 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex w-fit gap-1"
          >
            {['🔥', '😍', '🎉'].map((e) => (
              <span
                key={e}
                className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-label"
              >
                {e}
              </span>
            ))}
          </motion.div>
        ) : null}
      </div>
      <div className="flex items-center gap-2 border-t border-border p-3">
        <span className="h-9 flex-1 rounded-full bg-surface-sunken" />
        <span className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg">
          <Send className="size-4 rtl:rotate-180" aria-hidden />
        </span>
      </div>
    </div>
  );
}

export function MakeItYours() {
  const t = useT();
  return (
    <section
      id="make-it-yours"
      className="relative mx-auto max-w-7xl scroll-mt-24 px-5 py-24 sm:px-8"
    >
      <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <SectionHead
            kicker={t('Make it yours')}
            title={rich(t('Light, dark and {count} colour palettes'), {
              count: <span className="sc-l-gradient-text">22</span>,
            })}
            body={t(
              'Try them right here: the whole page changes as you tap. Your pick is kept on this device and saved to your account when you sign in.',
            )}
          />
          <Reveal delay={0.1} className="mt-8 space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-label text-text">{t('Dark mode')}</span>
              <ModeToggle />
              <SignInThemePicker />
            </div>
            <PaletteStrip />
          </Reveal>
        </div>
        <Reveal delay={0.15}>
          <div className="relative">
            <div
              className="sc-l-aurora -inset-10 bg-accent/40"
              aria-hidden
              style={{ position: 'absolute' }}
            />
            <LivePreview />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ─── Stats ───────────────────────────────────────────────────────────────── */

const STATS = [
  {
    value: 37,
    label: 'languages, including right-to-left',
    icon: Languages,
    a: '#22C55E',
    b: '#0F6B4F',
  },
  {
    value: 22,
    label: 'colour palettes, light and dark',
    icon: Palette,
    a: '#8B5CF6',
    b: '#EC4899',
  },
  { value: 113, label: 'chat themes', icon: MessageCircle, a: '#0EA5E9', b: '#6366F1' },
  {
    value: 43,
    label: 'original games to play together',
    icon: Gamepad2,
    a: '#F43F5E',
    b: '#F59E0B',
  },
];

export function StatsBand() {
  const t = useT();
  return (
    <section className="relative mx-auto max-w-7xl px-5 py-10 sm:px-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map((s, i) => (
          <Reveal key={s.label} delay={i * 0.08}>
            <SpotCard className="flex items-center gap-4 p-5">
              <span
                className="sc-l-tile3d sc-l-float flex size-14 shrink-0 items-center justify-center rounded-2xl"
                style={
                  {
                    '--tile-a': s.a,
                    '--tile-b': s.b,
                    animationDelay: `${-i}s`,
                  } as React.CSSProperties
                }
              >
                <s.icon className="size-7" aria-hidden />
              </span>
              <div>
                <p className="font-display text-[34px] font-extrabold leading-none text-text">
                  <CountUp value={s.value} />
                </p>
                <p className="mt-1 text-meta text-text-muted">{t(s.label)}</p>
              </div>
            </SpotCard>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ─── Security ────────────────────────────────────────────────────────────── */

const SECURITY = [
  { icon: KeyRound, text: 'Two-step verification and single sign-on with any OIDC provider' },
  { icon: Smartphone, text: 'Every device listed, and any of them signed out in one click' },
  { icon: Lock, text: 'Integration secrets encrypted in the database with AES-256-GCM' },
  { icon: ScrollText, text: 'An audit log of every admin and security action, exportable to CSV' },
];

function ShieldArt() {
  const reduce = useReducedMotion();
  return (
    <div
      className="relative mx-auto flex size-[300px] items-center justify-center sm:size-[360px]"
      aria-hidden
    >
      <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,#F5B83D_30%,transparent),transparent_65%)] blur-xl" />
      <span className="sc-l-spin absolute inset-2 rounded-full border-2 border-dashed border-[#F5B83D]/40" />
      <span className="sc-l-spin-rev absolute inset-10 rounded-full border border-accent/40" />
      {[KeyRound, Lock, ScrollText, Smartphone].map((I, i) => (
        <span
          key={i}
          className="absolute left-1/2 top-1/2"
          style={{
            transform: `rotate(${i * 90 + 45}deg) translateY(-150px) rotate(${-(i * 90 + 45)}deg)`,
          }}
        >
          <span
            className="sc-l-tile3d sc-l-float -ms-6 -mt-6 flex size-12 items-center justify-center rounded-xl"
            style={
              {
                '--tile-a': i % 2 ? '#F5B83D' : '#12825C',
                '--tile-b': i % 2 ? '#B45309' : '#34D399',
                animationDelay: `${-i * 1.3}s`,
              } as React.CSSProperties
            }
          >
            <I className="size-5" />
          </span>
        </span>
      ))}
      <motion.svg
        viewBox="0 0 120 140"
        className="relative w-[150px] drop-shadow-[0_30px_40px_rgba(18,130,92,.45)]"
        initial={reduce ? false : { scale: 0.8, opacity: 0 }}
        whileInView={{ scale: 1, opacity: 1 }}
        viewport={{ once: true }}
        transition={{ type: 'spring', stiffness: 140, damping: 14 }}
      >
        <defs>
          <linearGradient id="sc-shield" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#34D399" />
            <stop offset=".55" stopColor="#12825C" />
            <stop offset="1" stopColor="#0B3D2E" />
          </linearGradient>
          <linearGradient id="sc-shield-hi" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M60 4 112 22v40c0 36-22 62-52 74C30 124 8 98 8 62V22Z"
          fill="url(#sc-shield)"
          stroke="#F5B83D"
          strokeWidth="3"
        />
        <path d="M60 12 104 27v20C80 40 40 40 16 47V27Z" fill="url(#sc-shield-hi)" />
        <motion.path
          d="M38 70 54 86 84 54"
          fill="none"
          stroke="#fff"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reduce ? false : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true }}
          transition={{ delay: 0.4, duration: 0.7 }}
        />
        <circle cx="96" cy="112" r="10" fill="#F5B83D" stroke="#fff" strokeWidth="3" />
      </motion.svg>
    </div>
  );
}

export function SecuritySection() {
  const t = useT();
  return (
    <section id="security" className="relative mx-auto max-w-7xl scroll-mt-24 px-5 py-24 sm:px-8">
      <div className="grid items-center gap-12 lg:grid-cols-2">
        <Reveal>
          <ShieldArt />
        </Reveal>
        <div>
          <SectionHead
            kicker={t('Security')}
            title={t('Security your admins can see')}
            body={t(
              'The Administration screen shows who has two-step on, which devices are signed in and every change made, in one place.',
            )}
          />
          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {SECURITY.map((s, i) => (
              <li key={s.text}>
                <Reveal delay={i * 0.08} className="h-full">
                  <div className="flex h-full gap-3 rounded-2xl border border-border bg-surface/70 p-4 backdrop-blur transition-colors hover:border-[#F5B83D]/50">
                    <span
                      className="sc-l-tile3d flex size-9 shrink-0 items-center justify-center rounded-xl"
                      style={
                        { '--tile-a': '#F5B83D', '--tile-b': '#B45309' } as React.CSSProperties
                      }
                    >
                      <s.icon className="size-4" aria-hidden />
                    </span>
                    <span className="text-label font-normal text-text">{t(s.text)}</span>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ─── Closing call to action ──────────────────────────────────────────────── */

export function CtaBand() {
  const t = useT();
  return (
    <section className="relative mx-auto max-w-7xl px-5 py-20 sm:px-8">
      <Reveal>
        <div className="sc-l-border rounded-[32px] p-[2px]">
          <div className="relative overflow-hidden rounded-[30px] bg-bg px-6 py-14 text-center sm:px-12">
            <div className="sc-l-aurora -left-20 -top-20 size-72 bg-accent" aria-hidden />
            <div
              className="sc-l-aurora -bottom-24 -right-10 size-80 bg-[#F5B83D]"
              style={{ animationDelay: '-8s' }}
              aria-hidden
            />
            <div className="relative">
              <AnimatedLogo mode="celebrate" className="mx-auto size-20" />
              <h2 className="mx-auto mt-6 max-w-2xl font-display text-[32px] font-extrabold leading-tight tracking-tight text-text sm:text-[44px]">
                {rich(t('Bring every conversation into {one}'), {
                  one: <span className="sc-l-gradient-text">{t('one workspace')}</span>,
                })}
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-body text-text-muted">
                {t(
                  'Set up your workspace, invite your team and keep talking, even when the network drops.',
                )}
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Button asChild size="lg" className="sc-cta-glow">
                  <Link href="/register">
                    {t('Create your workspace')} <ArrowRight className="rtl:rotate-180" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="secondary">
                  <Link href="/pricing">
                    <BarChart3 /> {t('See pricing')}
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
