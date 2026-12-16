'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  CheckCheck,
  Clock3,
  CloudOff,
  Gamepad2,
  Hash,
  Languages,
  Mic,
  Paperclip,
  PhoneOff,
  ShieldCheck,
  Sparkles,
  Video,
  Wifi,
} from 'lucide-react';
import { cn } from '@sampledge/ui';
import { AnimatedLogo } from '@/components/brand';
import { Face, useLoopStep } from './motion-bits';

const TILES = [
  { icon: Video, a: '#12825C', b: '#34D399', cls: 'left-[2%] top-[4%] size-16', z: 160, d: '0s' },
  {
    icon: ShieldCheck,
    a: '#F5B83D',
    b: '#EA580C',
    cls: 'right-[6%] top-[0%] size-14',
    z: 120,
    d: '-2s',
  },
  {
    icon: Sparkles,
    a: '#8B5CF6',
    b: '#EC4899',
    cls: 'right-[-2%] top-[34%] size-12',
    z: 200,
    d: '-4s',
  },
  {
    icon: Languages,
    a: '#0EA5E9',
    b: '#6366F1',
    cls: 'left-[-3%] top-[52%] size-12',
    z: 180,
    d: '-1s',
  },
  {
    icon: Gamepad2,
    a: '#F43F5E',
    b: '#F59E0B',
    cls: 'left-[38%] bottom-[-2%] size-12',
    z: 140,
    d: '-5s',
  },
  {
    icon: CloudOff,
    a: '#06B6D4',
    b: '#12825C',
    cls: 'left-[44%] top-[-4%] size-11',
    z: 100,
    d: '-3s',
  },
];

const STARS = Array.from({ length: 16 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  top: `${(i * 53) % 100}%`,
  d: `${-(i % 7) * 0.5}s`,
  s: i % 3 === 0 ? 4 : 2,
}));

/** The animated chat in the desktop window: messages arrive, ticks turn read, then it loops. */
function ChatLoop() {
  const t = useT();
  const { ref, step } = useLoopStep(6, 1300, 3);
  const msgs = [
    {
      own: false,
      who: 'AR',
      body: t('Site visit photos are up 📸'),
      c: ['#F472B6', '#8B5CF6'] as const,
    },
    { own: true, body: t('No signal here, sending when I’m back online') },
    { file: true },
    {
      own: false,
      who: 'MK',
      body: t('Got all three. Approving now ✅'),
      c: ['#F59E0B', '#EF4444'],
    },
  ];
  return (
    <div ref={ref} className="flex h-full flex-col gap-2 p-3">
      {msgs.map((m, i) =>
        step >= i ? (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            className={cn('flex items-end gap-1.5', 'own' in m && m.own ? 'justify-end' : '')}
          >
            {'file' in m ? (
              <div className="ms-auto flex items-center gap-2 rounded-xl rounded-ee-sm bg-bubble-own px-2.5 py-1.5 text-[10px] text-bubble-own-fg">
                <span className="flex size-6 items-center justify-center rounded-md bg-white/20">
                  <Paperclip className="size-3" />
                </span>
                site-visit.zip · 3 {t('photos')}
                <Status step={step} at={4} />
              </div>
            ) : m.own ? (
              <div className="max-w-[78%] rounded-xl rounded-ee-sm bg-bubble-own px-2.5 py-1.5 text-[10px] leading-snug text-bubble-own-fg">
                {m.body}
                <Status step={step} at={4} />
              </div>
            ) : (
              <>
                <Face name={m.who!} from={m.c![0]} to={m.c![1]} className="size-5 text-[8px]" />
                <div className="max-w-[78%] rounded-xl rounded-es-sm bg-bubble-other px-2.5 py-1.5 text-[10px] leading-snug text-bubble-other-fg">
                  {m.body}
                </div>
              </>
            )}
          </motion.div>
        ) : null,
      )}
      {step < 3 ? (
        <div className="sc-l-typing mt-auto flex w-fit gap-1 rounded-full bg-bubble-other px-2.5 py-1.5 text-text-muted">
          <span className="size-1.5 rounded-full bg-current" />
          <span className="size-1.5 rounded-full bg-current" />
          <span className="size-1.5 rounded-full bg-current" />
        </div>
      ) : null}
    </div>
  );
}

function Status({ step, at }: { step: number; at: number }) {
  return step >= at ? (
    <CheckCheck className="ms-1 inline size-3 text-sky-300" aria-hidden />
  ) : (
    <Clock3 className="ms-1 inline size-3 opacity-70" aria-hidden />
  );
}

/** Offline → back online toast. */
function SyncToast() {
  const t = useT();
  const { ref, step } = useLoopStep(2, 2600, 0);
  return (
    <div
      ref={ref}
      className="rounded-2xl border border-white/15 bg-[#0B1220]/85 px-3 py-2 text-white shadow-2xl backdrop-blur-xl"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          className="flex items-center gap-2 text-[11px] font-medium"
        >
          {step === 0 ? (
            <>
              <CloudOff className="size-3.5 text-amber-300" />
              {t('Offline · 3 messages saved on device')}
            </>
          ) : (
            <>
              <Wifi className="size-3.5 text-emerald-300" />
              {t('Back online · all sent in order')}
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/**
 * The hero's 3D scene: a desktop chat window, a phone on a video call, floating glossy icon
 * tiles, orbit rings and the official logo. Tilts with the pointer (mouse only); holds still
 * under reduced motion. Pure SVG/CSS, no images to download.
 */
export function HeroScene() {
  const t = useT();
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [10, -10]), { stiffness: 120, damping: 18 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-14, 14]), { stiffness: 120, damping: 18 });
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width - 0.5);
    my.set((e.clientY - r.top) / r.height - 0.5);
  };
  return (
    <div
      className="relative mx-auto h-[440px] w-full max-w-[600px] [perspective:1400px] sm:h-[540px]"
      onPointerMove={onMove}
      onPointerLeave={() => {
        mx.set(0);
        my.set(0);
      }}
      aria-hidden
    >
      {/* sky */}
      <div className="absolute inset-[6%] rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--sc-color-accent)_35%,transparent),transparent_65%)] blur-2xl" />
      {STARS.map((s, i) => (
        <span
          key={i}
          className="sc-l-twinkle absolute rounded-full bg-[#F5B83D]"
          style={{ left: s.left, top: s.top, width: s.s, height: s.s, animationDelay: s.d }}
        />
      ))}
      <svg viewBox="0 0 600 600" className="absolute inset-0 size-full opacity-70">
        <g className="sc-l-spin" style={{ transformOrigin: '300px 300px' }}>
          <ellipse
            cx="300"
            cy="300"
            rx="280"
            ry="120"
            fill="none"
            stroke="var(--sc-color-accent)"
            strokeOpacity=".35"
            strokeDasharray="4 10"
            transform="rotate(-18 300 300)"
          />
          <circle cx="566" cy="214" r="7" fill="#F5B83D" />
        </g>
        <g className="sc-l-spin-rev" style={{ transformOrigin: '300px 300px' }}>
          <ellipse
            cx="300"
            cy="300"
            rx="250"
            ry="200"
            fill="none"
            stroke="#F5B83D"
            strokeOpacity=".25"
            transform="rotate(24 300 300)"
          />
          <circle cx="78" cy="330" r="5" fill="var(--sc-color-accent)" />
        </g>
      </svg>

      <motion.div
        className="absolute inset-0 [transform-style:preserve-3d]"
        style={{ rotateX: rx, rotateY: ry }}
      >
        {/* Desktop window */}
        <div
          className="sc-l-sheen absolute left-[4%] top-[14%] w-[80%] overflow-hidden rounded-2xl border border-white/15 bg-surface/90 shadow-[0_50px_100px_-30px_rgba(0,0,0,.6)] backdrop-blur-xl"
          style={{ transform: 'translateZ(0px) rotateY(-10deg) rotateX(6deg)' }}
        >
          <div className="flex items-center gap-1.5 border-b border-border bg-surface-raised/80 px-3 py-2">
            <span className="size-2.5 rounded-full bg-[#FF5F57]" />
            <span className="size-2.5 rounded-full bg-[#FEBC2E]" />
            <span className="size-2.5 rounded-full bg-[#28C840]" />
            <span className="ms-3 flex items-center gap-1 text-[10px] font-semibold text-text-muted">
              <Hash className="size-3" />
              {t('field-team')}
            </span>
          </div>
          <div className="grid h-[250px] grid-cols-[34%_1fr] sm:h-[290px]">
            <div className="space-y-1.5 border-e border-border bg-surface-sunken/60 p-2">
              {[
                ['AR', '#F472B6', '#8B5CF6', 2],
                ['MK', '#F59E0B', '#EF4444', 0],
                ['SJ', '#22D3EE', '#2563EB', 5],
                ['PN', '#34D399', '#0F6B4F', 0],
              ].map(([n, a, b, u], i) => (
                <div
                  key={n as string}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg p-1.5',
                    i === 0 && 'bg-accent-soft',
                  )}
                >
                  <Face
                    name={n as string}
                    from={a as string}
                    to={b as string}
                    className="size-6 text-[8px]"
                  />
                  <span className="flex-1 space-y-1">
                    <span className="block h-1.5 w-3/4 rounded bg-text/25" />
                    <span className="block h-1.5 w-1/2 rounded bg-text/10" />
                  </span>
                  {u ? (
                    <span className="rounded-full bg-accent px-1.5 text-[8px] font-bold text-accent-fg">
                      {u as number}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
            <ChatLoop />
          </div>
        </div>

        {/* Phone on a video call */}
        <div
          className="absolute bottom-[4%] right-[1%] w-[32%] max-w-[180px]"
          style={{ transform: 'translateZ(60px) rotateY(-12deg)' }}
        >
          <div
            className="sc-l-float rounded-[30px] border-[5px] border-[#0B1220] bg-[#0B1220] shadow-[0_40px_80px_-20px_rgba(0,0,0,.7)]"
            style={{ animationDelay: '-2s' }}
          >
            <div className="relative overflow-hidden rounded-[24px] bg-[linear-gradient(160deg,#0F172A,#12304A)] p-2 pb-3">
              <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-white/20" />
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['AR', '#F472B6', '#8B5CF6'],
                    ['MK', '#F59E0B', '#EF4444'],
                    ['SJ', '#22D3EE', '#2563EB'],
                    ['PN', '#34D399', '#0F6B4F'],
                  ] as const
                ).map(([n, a, b], i) => (
                  <div
                    key={n}
                    className="relative flex aspect-[3/4] items-center justify-center rounded-xl bg-white/5"
                  >
                    {i === 0 ? (
                      <span className="sc-l-pulse absolute size-10 rounded-full border-2 border-emerald-400" />
                    ) : null}
                    <Face
                      name={n}
                      from={a}
                      to={b}
                      className={cn('size-10 text-[11px]', i === 0 && 'ring-2 ring-emerald-400')}
                    />
                    {i === 0 ? (
                      <span className="absolute bottom-1.5 left-1.5 flex h-3 items-end gap-[2px]">
                        {[0, 1, 2, 3].map((k) => (
                          <span
                            key={k}
                            className="sc-l-bar w-[3px] rounded-full bg-emerald-400"
                            style={{
                              height: `${6 + (k % 2) * 6}px`,
                              animationDelay: `${k * 0.15}s`,
                            }}
                          />
                        ))}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
              <div className="mt-2.5 flex justify-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-full bg-white/15 text-white">
                  <Mic className="size-3.5" />
                </span>
                <span className="flex size-7 items-center justify-center rounded-full bg-white/15 text-white">
                  <Video className="size-3.5" />
                </span>
                <span className="flex size-7 items-center justify-center rounded-full bg-[#EF4444] text-white">
                  <PhoneOff className="size-3.5" />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Toast */}
        <div className="absolute left-[10%] top-[70%]" style={{ transform: 'translateZ(130px)' }}>
          <SyncToast />
        </div>

        {/* Official logo */}
        <div className="absolute right-[22%] top-[2%]" style={{ transform: 'translateZ(170px)' }}>
          <div className="sc-l-float" style={{ animationDelay: '-3s' }}>
            <AnimatedLogo
              mode="intro"
              className="size-20 drop-shadow-[0_20px_30px_rgba(18,130,92,.45)]"
            />
          </div>
        </div>

        {/* Floating 3D icon tiles */}
        {TILES.map((tile, i) => (
          <div
            key={i}
            className={cn('absolute', tile.cls)}
            style={{ transform: `translateZ(${tile.z}px)` }}
          >
            <span
              className="sc-l-tile3d sc-l-float flex size-full items-center justify-center rounded-2xl"
              style={
                {
                  '--tile-a': tile.a,
                  '--tile-b': tile.b,
                  animationDelay: tile.d,
                } as React.CSSProperties
              }
            >
              <tile.icon className="size-1/2" />
            </span>
          </div>
        ))}
      </motion.div>
    </div>
  );
}
