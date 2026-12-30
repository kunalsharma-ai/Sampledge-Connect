'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  BarChart3,
  Building2,
  CalendarClock,
  Camera,
  CheckCheck,
  Hash,
  Heart,
  Inbox,
  MessageCircle,
  Phone,
  Plus,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Video,
} from 'lucide-react';
import { cn } from '@sampledge/ui';
import { msg } from '@sampledge/i18n';
import { rich, useT } from '@sampledge/i18n/react';

/**
 * The two sign-in identities. They share the SampConnect logo and form logic but nothing
 * else: palette, background motion, graphics, icons, card shape and copy all differ.
 *
 * - organization: deep navy with emerald and gold, a live network of nodes passing data,
 *   3D glass panels over a moving perspective grid. Calm, precise, slow.
 * - personal: a vibrant, shifting colour mesh, glossy 3D bubbles, reactions floating up and
 *   friends' story rings orbiting. Bright, bouncy, social.
 *
 * Everything is CSS/SVG transforms and opacity (no canvas, no WebGL), and holds still under
 * prefers-reduced-motion.
 */
export type AuthIdentity = 'organization' | 'personal';

// ─── Organization ─────────────────────────────────────────────────────────────

const NODES: [number, number][] = [
  [80, 120],
  [230, 60],
  [380, 150],
  [160, 290],
  [330, 330],
  [520, 90],
  [610, 250],
  [470, 430],
  [720, 120],
  [820, 300],
  [680, 470],
  [900, 160],
  [930, 480],
  [260, 520],
  [100, 460],
  [560, 600],
  [800, 620],
  [400, 640],
];
const LINKS: [number, number][] = [
  [0, 1],
  [1, 2],
  [0, 3],
  [3, 4],
  [2, 4],
  [2, 5],
  [5, 6],
  [4, 7],
  [6, 7],
  [5, 8],
  [8, 9],
  [6, 9],
  [9, 10],
  [8, 11],
  [11, 9],
  [10, 12],
  [3, 13],
  [13, 14],
  [7, 15],
  [15, 16],
  [10, 16],
  [13, 17],
  [17, 15],
  [4, 17],
  [9, 12],
];
const PULSES = [0, 3, 6, 9, 12, 15, 18, 21, 24];

function OrgNetwork({ animate, dark }: { animate: boolean; dark: boolean }) {
  const link = dark ? '#34D399' : '#0F6B4F';
  return (
    <svg
      viewBox="0 0 1000 700"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 size-full"
    >
      <defs>
        <radialGradient id="org-node">
          <stop offset="0" stopColor="#F5B83D" />
          <stop offset="0.5" stopColor="#F5B83D" stopOpacity="0.35" />
          <stop offset="1" stopColor="#F5B83D" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="org-link" x1="0" x2="1">
          <stop offset="0" stopColor={link} stopOpacity="0.05" />
          <stop offset="0.5" stopColor={link} stopOpacity={dark ? 0.4 : 0.3} />
          <stop offset="1" stopColor={link} stopOpacity="0.05" />
        </linearGradient>
      </defs>
      {LINKS.map(([a, b], i) => (
        <line
          key={i}
          x1={NODES[a]![0]}
          y1={NODES[a]![1]}
          x2={NODES[b]![0]}
          y2={NODES[b]![1]}
          stroke="url(#org-link)"
          strokeWidth="1.2"
        />
      ))}
      {NODES.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="16" fill="url(#org-node)" opacity="0.5">
            {animate ? (
              <animate
                attributeName="opacity"
                values="0.25;0.7;0.25"
                dur={`${3 + (i % 4)}s`}
                begin={`${(i * 0.37) % 3}s`}
                repeatCount="indefinite"
              />
            ) : null}
          </circle>
          <circle
            cx={x}
            cy={y}
            r={i % 3 === 0 ? 4 : 2.6}
            fill={i % 3 === 0 ? '#F5B83D' : dark ? '#6EE7B7' : '#12825C'}
          />
        </g>
      ))}
      {animate
        ? PULSES.map((li, k) => {
            const [a, b] = LINKS[li]!;
            const path = `M${NODES[a]![0]} ${NODES[a]![1]} L${NODES[b]![0]} ${NODES[b]![1]}`;
            return (
              <circle key={k} r="3" fill={dark ? '#A7F3D0' : '#0F6B4F'}>
                <animateMotion
                  path={path}
                  dur={`${2.4 + (k % 3) * 0.7}s`}
                  begin={`${k * 0.45}s`}
                  repeatCount="indefinite"
                />
                <animate
                  attributeName="opacity"
                  values="0;1;1;0"
                  dur={`${2.4 + (k % 3) * 0.7}s`}
                  begin={`${k * 0.45}s`}
                  repeatCount="indefinite"
                />
              </circle>
            );
          })
        : null}
    </svg>
  );
}

export function OrgBackdrop({ dark }: { dark: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden',
        dark
          ? 'bg-[radial-gradient(120%_90%_at_80%_0%,#0E2A3B_0%,#07121F_45%,#030812_100%)]'
          : 'bg-[radial-gradient(120%_90%_at_80%_0%,#E3F1EC_0%,#EEF2F7_50%,#E2E8F0_100%)]',
      )}
      aria-hidden
      data-identity="organization"
    >
      {/* aurora sweep */}
      <div className="sc-org-aurora absolute -inset-x-1/4 -top-1/3 h-[80%] bg-[conic-gradient(from_200deg_at_50%_50%,transparent_0deg,#12825C55_60deg,#F5B83D33_110deg,transparent_160deg)] blur-3xl" />
      {/* perspective grid floor */}
      <div className="absolute inset-x-[-20%] bottom-[-10%] h-[55%] [perspective:700px]">
        <div
          className={cn(
            'sc-org-floor absolute inset-0 origin-bottom [transform:rotateX(68deg)]',
            dark ? 'opacity-50' : 'opacity-40',
          )}
          style={{
            backgroundImage: `linear-gradient(${dark ? 'rgba(52,211,153,0.35)' : 'rgba(15,107,79,0.25)'} 1px, transparent 1px), linear-gradient(90deg, ${dark ? 'rgba(52,211,153,0.35)' : 'rgba(15,107,79,0.25)'} 1px, transparent 1px)`,
            backgroundSize: '64px 64px',
            maskImage: 'linear-gradient(to top, black 10%, transparent 90%)',
          }}
        />
      </div>
      <div className={dark ? 'opacity-90' : 'opacity-80'}>
        <OrgNetwork animate={!reduce} dark={dark} />
      </div>
      {/* 3D glass prisms */}
      {[
        { cls: 'right-[6%] top-[14%] size-28', d: '0s', r: 'rotateX(55deg) rotateZ(45deg)' },
        { cls: 'left-[4%] bottom-[18%] size-20', d: '-3s', r: 'rotateX(60deg) rotateZ(30deg)' },
        { cls: 'right-[38%] bottom-[8%] size-16', d: '-5s', r: 'rotateX(50deg) rotateZ(60deg)' },
      ].map((c, i) => (
        <div
          key={i}
          className={cn('sc-float absolute', c.cls)}
          style={{ animationDelay: c.d, animationDuration: '9s' }}
        >
          <div
            className="sc-org-prism size-full rounded-2xl border border-[#F5B83D]/40 bg-[linear-gradient(135deg,rgba(52,211,153,0.55),rgba(18,130,92,0.25)_45%,rgba(245,184,61,0.45))] shadow-[0_30px_60px_-20px_rgba(18,130,92,0.7),inset_0_1px_0_rgba(255,255,255,0.5)] backdrop-blur-md"
            style={{ transform: `perspective(600px) ${c.r}` }}
          />
        </div>
      ))}
      <div className="sc-noise absolute inset-0 opacity-60" />
    </div>
  );
}

const ORG_CHIPS = [
  { icon: Hash, label: msg('Teams & channels') },
  { icon: Video, label: msg('Meetings') },
  { icon: Inbox, label: msg('Client inbox') },
  { icon: BarChart3, label: msg('Analytics') },
  { icon: ShieldCheck, label: msg('Enterprise security') },
];

/** 3D tilted glass dashboard: KPIs, a live bar chart, a meeting and the org network. */
function OrgShowcase() {
  const bars = [42, 64, 51, 78, 60, 88, 72];
  return (
    <div
      className="relative mx-auto mt-10 h-[340px] w-full max-w-[480px] [perspective:1400px]"
      aria-hidden
      // A picture of a sample English dashboard: keep its layout left-to-right in RTL languages.
      dir="ltr"
    >
      <motion.div
        initial={{ opacity: 0, rotateY: -28, rotateX: 14, y: 30 }}
        animate={{ opacity: 1, rotateY: -16, rotateX: 8, y: 0 }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-x-6 top-4 rounded-[20px] border border-white/15 bg-[linear-gradient(160deg,rgba(15,42,59,0.85),rgba(5,14,26,0.85))] p-5 text-white shadow-[0_40px_90px_-30px_rgba(0,0,0,0.8)] backdrop-blur-xl [transform-style:preserve-3d]"
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#F5B83D]">
            Northwind Research
          </span>
          <span className="flex items-center gap-1 rounded-full bg-[#12825C]/30 px-2 py-0.5 text-[10px] text-[#A7F3D0]">
            <span className="size-1.5 animate-pulse rounded-full bg-[#34D399]" /> Live
          </span>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {[
            { k: 'Active today', v: '1,284', d: '+12%' },
            { k: 'Meetings', v: '46', d: '+5' },
            { k: 'Response', v: '3m', d: '-18%' },
          ].map((s, i) => (
            <motion.div
              key={s.k}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 + i * 0.1 }}
              className="rounded-xl border border-white/10 bg-white/5 p-2.5"
            >
              <p className="text-[10px] text-white/60">{s.k}</p>
              <p className="font-display text-[18px] font-bold">{s.v}</p>
              <p className="flex items-center gap-0.5 text-[10px] text-[#6EE7B7]">
                <TrendingUp className="size-3" /> {s.d}
              </p>
            </motion.div>
          ))}
        </div>
        <div className="mt-4 flex h-24 items-end gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
          {bars.map((h, i) => (
            <motion.span
              key={i}
              initial={{ height: 0 }}
              animate={{ height: `${h}%` }}
              transition={{ delay: 0.7 + i * 0.07, type: 'spring', stiffness: 120, damping: 16 }}
              className="flex-1 rounded-t-md bg-[linear-gradient(to_top,#0F6B4F,#34D399)]"
              style={
                i === 5 ? { background: 'linear-gradient(to top,#B7791F,#F5B83D)' } : undefined
              }
            />
          ))}
        </div>
      </motion.div>
      {[
        {
          icon: CalendarClock,
          title: 'Board review · 10:30',
          sub: '8 people · Room 4',
          cls: 'left-[-10px] bottom-2',
          d: 1.2,
          f: '0s',
        },
        {
          icon: Users,
          title: '12 teams connected',
          sub: 'Across 4 offices',
          cls: 'right-[-30px] top-[150px]',
          d: 1.45,
          f: '-3s',
        },
      ].map((n) => (
        <motion.div
          key={n.title}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: n.d, type: 'spring', stiffness: 200, damping: 22 }}
          className={`absolute ${n.cls}`}
        >
          <div
            className="sc-float flex items-center gap-2.5 rounded-xl border border-[#F5B83D]/25 bg-[#07121F]/85 py-2 pl-2 pr-3.5 text-white shadow-xl backdrop-blur-xl"
            style={{ animationDelay: n.f, animationDuration: '8s' }}
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-[linear-gradient(135deg,#12825C,#0F6B4F)]">
              <n.icon className="size-4 text-[#F5B83D]" />
            </span>
            <span>
              <span className="block text-[12px] font-semibold">{n.title}</span>
              <span className="block text-[11px] text-white/60">{n.sub}</span>
            </span>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

export function OrgHero({ dark }: { dark: boolean }) {
  const t = useT();
  return (
    <>
      <motion.p
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          'inline-flex items-center gap-2 rounded-md border border-[#F5B83D]/30 bg-[#F5B83D]/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em]',
          dark ? 'text-[#F5B83D]' : 'text-[#92600E]',
        )}
      >
        <Building2 className="size-3.5" aria-hidden /> {t('For organizations')}
      </motion.p>
      <motion.h2
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08 }}
        className="mt-5 max-w-xl font-display text-[46px] font-extrabold leading-[1.06] tracking-tight text-text"
      >
        {rich(t('Your whole organization, {connected}'), {
          connected: (
            <span className="bg-[linear-gradient(100deg,#12825C,#34D399_45%,#F5B83D)] bg-clip-text text-transparent">
              {t('connected.')}
            </span>
          ),
        })}
      </motion.h2>
      <p className="mt-4 max-w-lg text-body text-text-muted">
        {t(
          'Secure messaging, meetings, client conversations and analytics for every team, in one professional workspace.',
        )}
      </p>
      <ul className="mt-6 flex flex-wrap gap-2">
        {ORG_CHIPS.map((c, i) => (
          <motion.li
            key={c.label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 + i * 0.06 }}
            className="flex items-center gap-1.5 rounded-md border border-border bg-surface-glass px-3 py-1.5 text-label text-text backdrop-blur"
          >
            <c.icon className="size-3.5 text-[#12825C]" aria-hidden />
            {t(c.label)}
          </motion.li>
        ))}
      </ul>
      <OrgShowcase />
    </>
  );
}

// ─── Personal ─────────────────────────────────────────────────────────────────

const REACTIONS = ['❤️', '😂', '🎉', '👍', '🔥', '😍', '✨', '🥳', '💬', '🙌'];
const SPHERES = [
  { c: '#F472B6', cls: 'left-[6%] top-[16%] size-24', d: '0s' },
  { c: '#FB923C', cls: 'right-[10%] top-[8%] size-16', d: '-2s' },
  { c: '#A78BFA', cls: 'right-[4%] bottom-[22%] size-28', d: '-4s' },
  { c: '#22D3EE', cls: 'left-[30%] bottom-[6%] size-14', d: '-1s' },
  { c: '#FACC15', cls: 'left-[46%] top-[6%] size-10', d: '-5s' },
];

export function PersonalBackdrop({ dark }: { dark: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden',
        dark ? 'bg-[#12061F]' : 'bg-[#FFF5FB]',
      )}
      aria-hidden
      data-identity="personal"
    >
      {/* shifting colour mesh */}
      <div
        className={cn(
          'sc-personal-mesh absolute -inset-1/2 blur-3xl',
          dark ? 'opacity-70' : 'opacity-55',
        )}
        style={{
          background:
            'conic-gradient(from 0deg at 50% 50%, #EC4899, #F97316, #FACC15, #22D3EE, #8B5CF6, #EC4899)',
        }}
      />
      <div
        className={cn(
          'absolute inset-0',
          dark
            ? 'bg-[radial-gradient(70%_60%_at_50%_50%,transparent,#12061FCC_70%)]'
            : 'bg-[radial-gradient(70%_60%_at_50%_50%,transparent,#FFF5FBDD_75%)]',
        )}
      />
      {/* glossy 3D bubbles */}
      {SPHERES.map((s, i) => (
        <div
          key={i}
          className={cn('sc-float absolute rounded-full', s.cls)}
          style={{
            animationDelay: s.d,
            animationDuration: `${6 + i}s`,
            background: `radial-gradient(circle at 32% 28%, #ffffff 0%, ${s.c}CC 22%, ${s.c} 55%, ${s.c}88 100%)`,
            boxShadow: `0 25px 50px -12px ${s.c}99, inset -8px -10px 20px rgba(0,0,0,0.18)`,
          }}
        />
      ))}
      {/* reactions floating up */}
      {reduce
        ? null
        : REACTIONS.map((e, i) => (
            <span
              key={i}
              className="sc-react-rise absolute bottom-[-40px] text-[26px] drop-shadow-lg"
              style={{
                left: `${6 + ((i * 9.7) % 88)}%`,
                animationDelay: `${(i * 1.3) % 9}s`,
                animationDuration: `${8 + (i % 4) * 1.5}s`,
                fontSize: `${20 + (i % 3) * 8}px`,
              }}
            >
              {e}
            </span>
          ))}
      <div className="sc-noise absolute inset-0 opacity-50" />
    </div>
  );
}

const PERSONAL_CHIPS = [
  { icon: MessageCircle, label: msg('Chats'), c: '#22C55E' },
  { icon: Camera, label: msg('Stories'), c: '#EC4899' },
  { icon: Heart, label: msg('Posts & likes'), c: '#F43F5E' },
  { icon: Phone, label: msg('Calls'), c: '#06B6D4' },
  { icon: Users, label: msg('Communities'), c: '#8B5CF6' },
];

const FRIENDS = [
  { i: 'AP', c: ['#F59E0B', '#EC4899'] },
  { i: 'BC', c: ['#22D3EE', '#8B5CF6'] },
  { i: 'ZM', c: ['#F97316', '#F43F5E'] },
  { i: 'RM', c: ['#22C55E', '#06B6D4'] },
  { i: 'LK', c: ['#A78BFA', '#EC4899'] },
  { i: 'JT', c: ['#FACC15', '#F97316'] },
];

/** Friends' story rings orbiting your profile, a post getting likes, and a chat pop-up. */
function PersonalShowcase() {
  const reduce = useReducedMotion();
  return (
    <div className="relative mx-auto mt-8 h-[360px] w-full max-w-[460px]" aria-hidden>
      {/* orbit */}
      <div className="absolute left-[18px] top-[10px] size-[300px]">
        <div className="absolute inset-[30px] rounded-full border border-dashed border-white/40" />
        <div className={cn('absolute inset-0', !reduce && 'sc-orbit')}>
          {FRIENDS.map((f, k) => {
            const a = (k / FRIENDS.length) * Math.PI * 2;
            return (
              <span
                key={f.i}
                className="absolute"
                style={{ left: 150 + Math.cos(a) * 120 - 24, top: 150 + Math.sin(a) * 120 - 24 }}
              >
                <span
                  className={cn(
                    'flex size-12 items-center justify-center rounded-full p-[3px] shadow-lg',
                    !reduce && 'sc-orbit-counter',
                  )}
                  style={{ background: `conic-gradient(${f.c[0]}, ${f.c[1]}, ${f.c[0]})` }}
                >
                  <span className="flex size-full items-center justify-center rounded-full border-2 border-white bg-[linear-gradient(135deg,#fff,#f5f5f5)] text-[12px] font-bold text-[#7C2D92]">
                    {f.i}
                  </span>
                </span>
              </span>
            );
          })}
        </div>
        {/* you, in the middle */}
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 220, damping: 14, delay: 0.2 }}
          className="absolute left-1/2 top-1/2 flex size-24 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full p-1 shadow-2xl"
          style={{ background: 'conic-gradient(#EC4899,#F97316,#FACC15,#22D3EE,#8B5CF6,#EC4899)' }}
        >
          <span className="flex size-full items-center justify-center rounded-full border-4 border-white bg-[linear-gradient(135deg,#FDF2F8,#EDE9FE)] font-display text-[22px] font-extrabold text-[#9D174D]">
            You
          </span>
          <span className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full border-2 border-white bg-[#22C55E] text-white">
            <Plus className="size-4" />
          </span>
        </motion.div>
      </div>
      {/* post card */}
      <motion.div
        initial={{ opacity: 0, x: 30, rotate: 6 }}
        animate={{ opacity: 1, x: 0, rotate: 4 }}
        transition={{ delay: 0.6, type: 'spring', stiffness: 160, damping: 18 }}
        className="absolute right-0 top-[40px] w-[180px] overflow-hidden rounded-3xl border border-white/40 bg-white/85 shadow-2xl backdrop-blur-xl"
      >
        <div className="h-24 bg-[linear-gradient(135deg,#F472B6,#FB923C,#FACC15)]">
          <div className="flex h-full items-center justify-center text-[38px]">🏖️</div>
        </div>
        <div className="flex items-center gap-2 p-3 text-[#1F1033]">
          <Heart className="sc-heart-beat size-5 fill-[#F43F5E] text-[#F43F5E]" />
          <span className="text-[12px] font-semibold">2,481 likes</span>
        </div>
      </motion.div>
      {/* chat pop */}
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: 1.1, type: 'spring', stiffness: 260, damping: 18 }}
        className="absolute bottom-0 right-6"
      >
        <div className="sc-float flex items-center gap-2 rounded-[22px] rounded-br-md bg-[linear-gradient(135deg,#22C55E,#16A34A)] px-4 py-2.5 text-[13px] font-medium text-white shadow-xl">
          Dinner on Saturday? 🍕 <CheckCheck className="size-4 text-sky-100" />
        </div>
      </motion.div>
      <motion.span
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ delay: 1.4, type: 'spring' }}
        className="absolute bottom-16 left-2 flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[12px] font-semibold text-[#7C2D92] shadow-lg"
      >
        <Sparkles className="size-3.5 text-[#F59E0B]" /> 5 new stories
      </motion.span>
    </div>
  );
}

export function PersonalHero() {
  const t = useT();
  return (
    <>
      <motion.p
        initial={{ opacity: 0, y: 8, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="inline-flex items-center gap-2 rounded-full bg-[linear-gradient(90deg,#EC4899,#F97316)] px-3.5 py-1.5 text-meta font-semibold text-white shadow-lg"
      >
        <Sparkles className="size-3.5" aria-hidden /> {t('For you and your people')}
      </motion.p>
      <motion.h2
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08 }}
        className="mt-5 max-w-xl font-display text-[48px] font-extrabold leading-[1.04] tracking-tight text-text"
      >
        {rich(t('Your people. Your moments. {highlight}'), {
          highlight: <span className="sc-personal-text">{t('All in one place.')}</span>,
        })}
      </motion.h2>
      <ul className="mt-6 flex flex-wrap gap-2">
        {PERSONAL_CHIPS.map((c, i) => (
          <motion.li
            key={c.label}
            initial={{ opacity: 0, y: 10, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.15 + i * 0.07, type: 'spring', stiffness: 300, damping: 16 }}
            className="flex items-center gap-1.5 rounded-full bg-surface/80 py-1.5 pl-1.5 pr-3.5 text-label font-semibold text-text shadow-md backdrop-blur"
          >
            <span
              className="flex size-6 items-center justify-center rounded-full text-white"
              style={{ background: c.c }}
            >
              <c.icon className="size-3.5" aria-hidden />
            </span>
            {t(c.label)}
          </motion.li>
        ))}
      </ul>
      <PersonalShowcase />
    </>
  );
}

/** Small-screen strip above the card, so phones also get each identity's personality. */
export function MobileIdentityStrip({ identity }: { identity: AuthIdentity }) {
  const t = useT();
  if (identity === 'personal')
    return (
      <div className="mb-4 flex justify-center gap-2.5 lg:hidden" aria-hidden>
        {FRIENDS.slice(0, 5).map((f, k) => (
          <motion.span
            key={f.i}
            initial={{ scale: 0, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            transition={{ delay: 0.1 + k * 0.07, type: 'spring', stiffness: 320, damping: 15 }}
            className="flex size-12 items-center justify-center rounded-full p-[3px] shadow-lg"
            style={{ background: `conic-gradient(${f.c[0]}, ${f.c[1]}, ${f.c[0]})` }}
          >
            <span className="flex size-full items-center justify-center rounded-full border-2 border-white bg-white text-[12px] font-bold text-[#7C2D92]">
              {f.i}
            </span>
          </motion.span>
        ))}
      </div>
    );
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-4 flex justify-center lg:hidden"
      aria-hidden
    >
      <span className="inline-flex items-center gap-2 rounded-md border border-[#F5B83D]/30 bg-[#07121F]/70 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F5B83D] backdrop-blur">
        <Building2 className="size-3.5" /> {t('For organizations')}
        <span className="size-1.5 animate-pulse rounded-full bg-[#34D399]" />
      </span>
    </motion.div>
  );
}
