'use client';
import * as React from 'react';
import { motion, useReducedMotion, type TargetAndTransition, type Transition } from 'motion/react';
import {
  BriefcaseBusiness,
  AlarmClock,
  AtSign,
  Bell,
  Cake,
  CalendarDays,
  CheckSquare,
  Flame,
  Gamepad2,
  Gift,
  Heart,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Newspaper,
  Headset,
  Phone,
  PhoneMissed,
  Radar,
  Radio,
  Repeat2,
  Send,
  ShieldAlert,
  Sparkles,
  Trophy,
  UserPlus,
  UserRoundPlus,
  Users,
  UsersRound,
  X,
  Infinity as InfinityIcon,
} from 'lucide-react';
import {
  NOTIFICATION_CORNER_RADIUS,
  NOTIFICATION_SIZE_SCALE,
  NOTIFICATION_SPEED_FACTOR,
  notificationCategoryInfo,
  type NotificationCategory,
  type NotificationLook,
} from '@sampledge/contracts';
import { Avatar } from '@sampledge/ui';

/** Icon and colours of each kind (stripe, badge, glow). */
export const KIND_META: Record<
  NotificationCategory,
  { icon: typeof Bell; from: string; to: string }
> = {
  messages: { icon: MessageCircle, from: '#10B981', to: '#14B8A6' },
  groups: { icon: Users, from: '#14B8A6', to: '#FDC943' },
  mentions: { icon: AtSign, from: '#F59E0B', to: '#F97316' },
  calls: { icon: Phone, from: '#22C55E', to: '#059669' },
  missed_calls: { icon: PhoneMissed, from: '#F43F5E', to: '#EF4444' },
  connections: { icon: UserPlus, from: '#63AB89', to: '#068456' },
  followers: { icon: UserRoundPlus, from: '#189060', to: '#63AB89' },
  reactions: { icon: Heart, from: '#EC4899', to: '#F43F5E' },
  community_posts: { icon: Megaphone, from: '#E11D48', to: '#A74F21' },
  support: { icon: Headset, from: '#0F6B4F', to: '#37A574' },
  jobs: { icon: BriefcaseBusiness, from: '#068456', to: '#0D9488' },
  comments: { icon: MessageSquare, from: '#BD6236', to: '#C4693D' },
  shares: { icon: Repeat2, from: '#189060', to: '#2B9C6B' },
  posts: { icon: Newspaper, from: '#0D8658', to: '#044B30' },
  stories: { icon: Sparkles, from: '#F472B6', to: '#F59E0B' },
  live: { icon: Radio, from: '#893601', to: '#E0245E' },
  live_stage: { icon: Radio, from: '#893601', to: '#E0245E' },
  live_events: { icon: Radio, from: '#075235', to: '#C2185B' },
  meetings: { icon: CalendarDays, from: '#2B9C6B', to: '#189060' },
  work: { icon: CheckSquare, from: '#84CC16', to: '#16A34A' },
  celebrations: { icon: Cake, from: '#FACC15', to: '#F59E0B' },
  reminders: { icon: AlarmClock, from: '#FB923C', to: '#F59E0B' },
  games: { icon: Gamepad2, from: '#D17549', to: '#A74F21' },
  loop: { icon: InfinityIcon, from: '#FDC943', to: '#189060' },
  online: { icon: Radar, from: '#34D399', to: '#63AB89' },
  publishing: { icon: Send, from: '#F43F5E', to: '#189060' },
  benefits: { icon: Gift, from: '#A74F21', to: '#DB2777' },
  benefit_offers: { icon: Gift, from: '#DB2777', to: '#F59E0B' },
  streaks: { icon: Flame, from: '#F97316', to: '#EF4444' },
  achievements: { icon: Trophy, from: '#F59E0B', to: '#EAB308' },
  communities: { icon: UsersRound, from: '#0D9488', to: '#068456' },
  announcements: { icon: Megaphone, from: '#12825C', to: '#0E6B4B' },
  security: { icon: ShieldAlert, from: '#F59E0B', to: '#DC2626' },
};

export interface PopupData {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  avatar: string | null;
  /** From the other account signed in on this browser. */
  otherSpace?: string;
  /** Grouped: how many arrived. */
  count?: number;
  priority?: 'high' | 'normal' | 'low';
  /** Its own icon, colours and name instead of its category's (a Work section). */
  tint?: { icon: typeof Bell; from: string; to: string; label: string };
}

export function lookScale(look: NotificationLook): number {
  return look.size === 'custom' ? look.scale : NOTIFICATION_SIZE_SCALE[look.size];
}

function accentOf(look: NotificationLook, meta: { from: string; to: string }): [string, string] {
  if (look.accent === 'category') return [meta.from, meta.to];
  if (look.accent === 'theme')
    return ['var(--color-accent, #12825C)', 'var(--color-accent, #12825C)'];
  return [look.accent, look.accent];
}

/** Background, text colour and blur for the chosen background and transparency. */
function surfaceOf(
  look: NotificationLook,
  from: string,
  to: string,
): { style: React.CSSProperties; onColor: boolean } {
  const a = look.opacity;
  const mix = (c: string, pct: number) => `color-mix(in srgb, ${c} ${pct}%, transparent)`;
  switch (look.background) {
    case 'glass':
      return {
        style: {
          background: mix('var(--color-surface, #fff)', Math.round(a * 0.72)),
          backdropFilter: 'blur(18px) saturate(1.6)',
          WebkitBackdropFilter: 'blur(18px) saturate(1.6)',
        },
        onColor: false,
      };
    case 'solid':
      return { style: { background: mix('var(--color-surface-raised, #fff)', a) }, onColor: false };
    case 'gradient':
      return {
        style: { background: `linear-gradient(135deg, ${mix(from, a)}, ${mix(to, a)})` },
        onColor: true,
      };
    case 'dark':
      return { style: { background: `rgba(15, 23, 42, ${a / 100})` }, onColor: true };
    case 'light':
      return {
        style: { background: `rgba(255, 255, 255, ${a / 100})`, color: '#0b1d16' },
        onColor: false,
      };
    case 'theme':
    default:
      return {
        style: {
          background: mix('var(--color-surface, #fff)', a),
          backdropFilter: a < 100 ? 'blur(10px)' : undefined,
        },
        onColor: false,
      };
  }
}

/** Enter / exit animation for the chosen effect, position and speed. */
export function popupMotion(
  look: NotificationLook,
  reduce: boolean,
): {
  initial: TargetAndTransition;
  animate: TargetAndTransition;
  exit: TargetAndTransition;
  transition: Transition;
} {
  const k = NOTIFICATION_SPEED_FACTOR[look.speed];
  const fromSide = look.position === 'bottom' ? 1 : -1;
  const sideX = look.align === 'left' ? -1 : look.align === 'right' ? 1 : 0;
  const animate = { opacity: 1, x: 0, y: 0, scale: 1, rotateX: 0, rotate: 0 };
  if (reduce || look.enter === 'none')
    return {
      initial: reduce ? { opacity: 0 } : { opacity: 1 },
      animate,
      exit:
        reduce || look.exit === 'none'
          ? { opacity: 0, transition: { duration: 0.01 } }
          : { opacity: 0 },
      transition: { duration: reduce ? 0.12 : 0 },
    };
  const enter: Record<string, TargetAndTransition> = {
    slide:
      look.position === 'middle' || sideX !== 0
        ? { opacity: 0, x: (sideX || 1) * 70 }
        : { opacity: 0, y: fromSide * 50 },
    fade: { opacity: 0 },
    pop: { opacity: 0, scale: 0.6 },
    bounce: { opacity: 0, y: fromSide * 90, scale: 0.9 },
    drop: { opacity: 0, y: fromSide * 140, rotate: -4 },
    flip: { opacity: 0, rotateX: fromSide * -80 },
  };
  const transitions: Record<string, Transition> = {
    slide: { type: 'spring', stiffness: 420 / k, damping: 32 },
    fade: { duration: 0.28 * k },
    pop: { type: 'spring', stiffness: 520 / k, damping: 22 },
    bounce: { type: 'spring', stiffness: 300 / k, damping: 9 },
    drop: { type: 'spring', stiffness: 260 / k, damping: 14 },
    flip: { duration: 0.45 * k, ease: [0.2, 0.8, 0.2, 1] },
  };
  const exitFx: Record<string, TargetAndTransition> = {
    slide:
      look.position === 'middle' || sideX !== 0
        ? { opacity: 0, x: (sideX || 1) * 70 }
        : { opacity: 0, y: fromSide * 40 },
    fade: { opacity: 0 },
    shrink: { opacity: 0, scale: 0.7 },
    none: { opacity: 0 },
  };
  return {
    initial: enter[look.enter] ?? enter.slide!,
    animate,
    exit: {
      ...(exitFx[look.exit] ?? exitFx.slide!),
      transition: { duration: look.exit === 'none' ? 0.01 : 0.2 * k },
    },
    transition: transitions[look.enter] ?? transitions.slide!,
  };
}

export interface PopupAction {
  label: string;
  onClick: () => void;
  icon?: typeof Bell;
}

/**
 * One notification pop-up drawn exactly as the person set it up in the Notification studio:
 * style, size, background, transparency, colour, corners, animation, progress bar, actions.
 * Used by the live pop-ups (notification-center.tsx) and the studio's preview.
 */
export function NotificationPopup({
  data,
  look,
  durationMs,
  onOpen,
  onClose,
  actions = [],
  paused: pausedProp,
  onPause,
  layoutAnimate = true,
  staticPreview = false,
  extraStyle,
}: {
  extraStyle?: React.CSSProperties & { scale?: number };
  data: PopupData;
  look: NotificationLook;
  /** Countdown for the progress bar; null = stays. */
  durationMs: number | null;
  onOpen?: () => void;
  onClose?: () => void;
  actions?: PopupAction[];
  paused?: boolean;
  onPause?: (paused: boolean) => void;
  layoutAnimate?: boolean;
  /** In the studio: no countdown, no motion on mount. */
  staticPreview?: boolean;
}) {
  const reduce = !!useReducedMotion();
  const meta = data.tint ?? KIND_META[data.category];
  const Icon = meta.icon;
  const [from, to] = accentOf(look, meta);
  const surface = surfaceOf(look, from, to);
  const radius = NOTIFICATION_CORNER_RADIUS[look.corners];
  const scale = lookScale(look) / 100;
  const m = popupMotion(look, reduce);
  const s = look.style;
  const compact = s === 'compact' || s === 'minimal';
  const expanded = s === 'expanded';
  const textMuted = surface.onColor
    ? 'rgba(255,255,255,0.82)'
    : // A style with its own ink (white) keeps it on dark themes and panels too.
      surface.style.color
      ? '#076340'
      : undefined;
  const avatarSize = s === 'compact' ? 'sm' : expanded ? 'lg' : 'md';
  const showAvatar = look.showAvatar && s !== 'minimal';
  const kindName = data.tint?.label ?? notificationCategoryInfo(data.category)?.name ?? '';
  const paused = !!pausedProp;
  const Main = staticPreview ? 'span' : 'button';

  return (
    <motion.div
      layout={layoutAnimate && !reduce}
      initial={staticPreview ? false : m.initial}
      animate={m.animate}
      exit={m.exit}
      transition={m.transition}
      onMouseEnter={() => onPause?.(true)}
      onMouseLeave={() => onPause?.(false)}
      className="pointer-events-auto relative overflow-hidden border shadow-xl"
      style={{
        ...surface.style,
        zoom: scale,
        // zoom scales the box: keep it as wide as its column.
        width: `${100 / scale}%`,
        borderRadius: radius,
        borderColor: surface.onColor ? 'rgba(255,255,255,0.18)' : 'var(--color-border, #ddece4)',
        color: surface.onColor ? '#fff' : (surface.style.color ?? 'var(--color-text, #0b1d16)'),
        boxShadow:
          s === 'floating'
            ? `0 14px 44px -10px ${typeof from === 'string' && from.startsWith('#') ? `${from}99` : 'rgba(0,0,0,.35)'}, 0 0 0 1px ${from.startsWith('#') ? `${from}55` : 'transparent'}`
            : undefined,
        transformPerspective: 800,
        ...extraStyle,
      }}
      data-testid="notification-banner"
      data-category={data.category}
      data-style={s}
    >
      {s === 'modern' || s === 'classic' ? (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0"
          style={{ width: s === 'modern' ? 4 : 0, background: `linear-gradient(${from}, ${to})` }}
        />
      ) : null}
      {expanded ? (
        <div
          className="flex items-center gap-2 pl-4 pr-9 pt-3 text-[11px] font-semibold uppercase tracking-wide"
          style={{
            color: surface.onColor
              ? 'rgba(255,255,255,.85)'
              : from.startsWith('#')
                ? from
                : undefined,
          }}
        >
          <Icon className="size-3.5" aria-hidden /> {kindName}
          <span className="ml-auto font-normal normal-case opacity-70">now</span>
        </div>
      ) : null}
      <Main
        {...(staticPreview ? {} : { type: 'button' as const, onClick: onOpen })}
        className="flex w-full items-start text-left"
        style={{
          gap: compact ? 8 : 12,
          padding: compact
            ? '7px 34px 7px 10px'
            : expanded
              ? '8px 36px 10px 16px'
              : '12px 36px 12px 16px',
          alignItems: compact ? 'center' : 'flex-start',
        }}
      >
        {s === 'minimal' ? (
          <span
            aria-hidden
            className="mt-0.5 size-2.5 shrink-0 rounded-full"
            style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
          />
        ) : showAvatar && data.avatar ? (
          <span className="relative shrink-0">
            <Avatar src={data.avatar} name={data.title} size={avatarSize} />
            {!compact ? (
              <span
                className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full text-white ring-2 ring-white/80"
                style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
              >
                <Icon className="size-3" aria-hidden />
              </span>
            ) : null}
          </span>
        ) : (
          <span
            className="flex shrink-0 items-center justify-center rounded-full text-white"
            style={{
              width: compact ? 26 : expanded ? 48 : 40,
              height: compact ? 26 : expanded ? 48 : 40,
              background: surface.onColor
                ? 'rgba(255,255,255,.2)'
                : `linear-gradient(135deg, ${from}, ${to})`,
            }}
          >
            <Icon className={compact ? 'size-3.5' : 'size-5'} aria-hidden />
          </span>
        )}
        <span className="min-w-0 flex-1">
          {s === 'minimal' || s === 'compact' ? (
            <span className="block truncate text-[13px]">
              <span className="font-semibold">{data.title}</span>
              {data.body ? (
                <span style={{ color: textMuted }} className={textMuted ? '' : 'text-text-muted'}>
                  {' · '}
                  {data.body}
                </span>
              ) : null}
            </span>
          ) : (
            <>
              <span className="flex items-center gap-2">
                <span className="truncate text-[14px] font-semibold">{data.title}</span>
                {data.count && data.count > 1 ? (
                  <span
                    // Dark pill with a ring in the kind colour: white text stays readable on any colour.
                    className="shrink-0 rounded-full bg-black/70 px-1.5 text-[11px] font-semibold text-white"
                    style={{ boxShadow: `inset 0 0 0 1.5px ${from}` }}
                    data-testid="banner-count"
                  >
                    {data.count} new
                  </span>
                ) : null}
                {!expanded ? (
                  <span className="ml-auto shrink-0 text-[11px] opacity-60">now</span>
                ) : null}
              </span>
              {data.otherSpace ? (
                <span className="block text-[12px] font-medium text-accent">{data.otherSpace}</span>
              ) : null}
              {data.body ? (
                <span
                  className={
                    expanded ? 'block whitespace-pre-wrap text-[13px]' : 'line-clamp-2 text-[13px]'
                  }
                  style={{ color: textMuted ?? 'var(--color-text-muted, #076340)' }}
                >
                  {data.body}
                </span>
              ) : null}
            </>
          )}
        </span>
      </Main>
      {look.showActions && actions.length && !compact ? (
        <div
          className="flex gap-1.5 px-4 pb-2.5"
          style={{ paddingLeft: expanded ? 16 : showAvatar ? 68 : 16 }}
        >
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={a.onClick}
              className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium hover:opacity-80"
              style={{
                borderColor: surface.onColor
                  ? 'rgba(255,255,255,.35)'
                  : 'var(--color-border, #ddece4)',
              }}
            >
              {a.icon ? <a.icon className="size-3" aria-hidden /> : null}
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
      {onClose ? (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={onClose}
          className="absolute right-2 top-2 rounded-full p-1.5 opacity-60 hover:opacity-100"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
      {look.showProgress && durationMs ? (
        <span
          aria-hidden
          className="absolute bottom-0 left-0 h-[3px] w-full origin-left"
          style={{
            background: `linear-gradient(90deg, ${from}, ${to})`,
            animation: staticPreview
              ? undefined
              : `sc-popup-progress ${durationMs}ms linear forwards`,
            animationPlayState: paused ? 'paused' : 'running',
            transform: staticPreview ? 'scaleX(0.6)' : undefined,
          }}
        />
      ) : null}
    </motion.div>
  );
}

/** Where the pop-up column sits on screen. */
export function popupContainerClass(look: NotificationLook): string {
  const v =
    look.position === 'top'
      ? 'top-16'
      : look.position === 'bottom'
        ? 'bottom-6 max-sm:bottom-20 flex-col-reverse'
        : 'top-1/2 -translate-y-1/2';
  const h =
    look.align === 'left'
      ? 'left-4'
      : look.align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'right-4';
  return `${v} ${h}`;
}
