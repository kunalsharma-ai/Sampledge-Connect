'use client';
import { SAMP_APP_KEYS } from '@sampledge/contracts';
import { SampAppLogo } from '@/components/samp-app-logo';
import { rich, useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AtSign,
  Bot,
  Building2,
  CheckCheck,
  CheckCircle2,
  Clock3,
  CloudOff,
  Flame,
  Gamepad2,
  ListChecks,
  Palette,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Video,
  Workflow,
} from 'lucide-react';
import { cn } from '@sampledge/ui';
import { AnimatedLogo } from '@/components/brand';
import { SignInThemePicker } from '@/components/workspace/appearance/sign-in-theme-picker';
import { Face, Reveal, SpotCard, useLoopStep } from './motion-bits';
import { useSignedOutLook } from './signed-out-look';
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
      <p className="text-label font-normal text-accent">{kicker}</p>
      <h2 className="sc-h2 mt-3">{title}</h2>
      {body ? <p className="mt-4 text-body text-text-muted">{body}</p> : null}
    </Reveal>
  );
}

/* ─── Bento illustrations ─────────────────────────────────────────────────── */

const STATES = [
  { label: 'Queued', icon: Clock3, c: '#94A3B8' },
  { label: 'Sending', icon: Send, c: '#F59E0B' },
  { label: 'Sent', icon: CheckCircle2, c: '#0B7A54' },
  { label: 'Delivered', icon: CheckCheck, c: '#0B7A54' },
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
          ['AR', '#FFCB45', '#0B7A54'],
          ['MK', '#F59E0B', '#EF4444'],
          ['SJ', '#34D399', '#0B7A54'],
          ['PN', '#34D399', '#0F6B4F'],
          ['DL', '#FFAB45', '#0A6A49'],
          ['YT', '#FB7185', '#F97316'],
        ] as const
      ).map(([n, a, b], i) => (
        <div
          key={n}
          className="relative flex aspect-video items-center justify-center rounded-xl bg-[linear-gradient(160deg,#0a6a49,#063324)]"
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
          <Bot className="size-4 text-[#0B7A54]" aria-hidden /> {t('Assistant')}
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
    { icon: ListChecks, label: 'Approval needed', c: '#0A6A49', r: -6 },
    { icon: Sparkles, label: 'New status', c: '#C4400F', r: 4 },
    { icon: Gamepad2, label: 'Your move', c: '#C4400F', r: -3 },
    { icon: Flame, label: '12-day streak', c: '#F97316', r: 5 },
    { icon: Users, label: 'Community invite', c: '#12825C', r: -4 },
    { icon: AtSign, label: 'You were mentioned', c: '#0B7A54', r: 3 },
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
    a: '#34D399',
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
    a: '#FFAB45',
    b: '#C4400F',
    title: 'A private AI assistant',
    body: 'Summaries, search and answers with sources from a model server you choose. Nothing leaves your setup.',
    art: AiArt,
    span: '',
  },
  {
    icon: Workflow,
    a: '#0B7A54',
    b: '#0A6A49',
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
    a: '#C4400F',
    b: '#F59E0B',
    title: 'Work and social, one app',
    body: 'Tasks and approvals for work. Status, posts, communities and games for the social side. One inbox and one notification bell for both, on the web and on your phone.',
    art: SocialArt,
    span: 'lg:col-span-2',
  },
  {
    icon: Palette,
    a: '#F5B83D',
    b: '#0B7A54',
    title: 'Your brand, not ours',
    body: 'Your name, logo and colors across the app, the sign-in page and guest emails.',
    art: BrandArt,
    span: '',
  },
];

export function FeaturesBento() {
  const t = useT();
  return (
    <section
      id="teams"
      className="relative mx-auto max-w-[1600px] scroll-mt-24 px-5 py-24 sm:px-[clamp(20px,4vw,56px)]"
    >
      <SectionHead
        kicker={t('For teams and companies')}
        title={t('A workspace your company controls')}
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
        <Face name="DT" from="#A9F0CD" to="#0B7A54" className="size-8 text-[10px]" />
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
  useSignedOutLook();
  return (
    <section
      id="make-it-yours"
      className="relative mx-auto max-w-[1600px] scroll-mt-24 px-5 py-24 sm:px-[clamp(20px,4vw,56px)]"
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
