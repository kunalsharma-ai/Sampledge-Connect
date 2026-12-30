'use client';
import * as React from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type Variants,
} from 'motion/react';
import { Camera } from 'lucide-react';
import type { CoverInfo, RichProfile } from '@sampledge/contracts';
import { avatarGradient, cn, initials } from '@sampledge/ui';
import { ProfileCover } from './profile-cover';

/**
 * The page of a profile, the same in the whole app and in a panel (docs/profiles.md → The page):
 * who somebody is on one compact card, and everything else beside it. The card stays in view on a
 * wide screen; on a phone it is a short block on top. Sizes follow the room there is (container
 * queries), so a dialog and a preview at phone width look like the real thing.
 */
export function ProfileLayout({
  card,
  children,
  compact,
  testId,
  ...rest
}: {
  card: React.ReactNode;
  children: React.ReactNode;
  /** Inside a dialog: no outer margin. */
  compact?: boolean;
  testId: string;
} & Omit<React.HTMLAttributes<HTMLElement>, 'children'>) {
  return (
    <article
      {...rest}
      data-testid={testId}
      className={cn(
        '@container relative w-full',
        compact ? 'p-1' : 'p-3 pb-24 md:p-5',
        rest.className,
      )}
    >
      <div className="mx-auto grid max-w-[1240px] items-start gap-4 @4xl:grid-cols-[312px_minmax(0,1fr)] @4xl:gap-5">
        <div className={cn('min-w-0', compact ? '' : '@4xl:sticky @4xl:top-0')}>{card}</div>
        <div className="@container flex min-w-0 flex-col gap-4">{children}</div>
      </div>
    </article>
  );
}

const CIRCLE = 2 * Math.PI * 48;

/** The photo: a status ring, a frame they won, or how much of your own profile is done. */
export function Portrait({
  name,
  src,
  ring = 'none',
  frame,
  percent = null,
  mood,
  onOpen,
  openLabel,
  onChange,
  badge,
  motion: moves,
}: {
  name: string;
  src: string | null;
  ring?: 'unseen' | 'seen' | 'none';
  /** Rewards frame, shown when there is no status. */
  frame?: string | null;
  /** Your own profile: 0 to 100, drawn around the photo. */
  percent?: number | null;
  mood?: RichProfile['mood'];
  onOpen?: () => void;
  openLabel?: string;
  onChange?: () => void;
  badge?: React.ReactNode;
  /** How the photo moves (docs/avatar-cover-studio.md). */
  motion?: RichProfile['photoMotion'];
}) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [10, -10]), { stiffness: 200, damping: 18 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-10, 10]), { stiffness: 200, damping: 18 });
  const showPercent = ring === 'none' && percent !== null && percent < 100;
  const Tag = onOpen ? 'button' : 'div';
  return (
    <div className="relative size-[92px] shrink-0 @4xl:size-[112px]" style={{ perspective: 700 }}>
      <motion.div
        className="relative size-full"
        style={reduce ? undefined : { rotateX: rx, rotateY: ry }}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          mx.set((e.clientX - r.left) / r.width - 0.5);
          my.set((e.clientY - r.top) / r.height - 0.5);
        }}
        onPointerLeave={() => (mx.set(0), my.set(0))}
      >
        <span
          aria-hidden
          className={cn(
            'absolute inset-0 rounded-full',
            !reduce && ring === 'unseen' && 'motion-safe:animate-[spin_7s_linear_infinite]',
            !showPercent && ring === 'none' && !frame && 'bg-surface',
          )}
          style={{
            background:
              ring === 'unseen'
                ? 'conic-gradient(from 0deg, #f9ce34, #ee2a7b, #6228d7, #22c55e, #f9ce34)'
                : ring === 'seen'
                  ? '#c4c9d4'
                  : showPercent
                    ? 'var(--sc-color-surface)'
                    : (frame ?? undefined),
          }}
        />
        {showPercent ? (
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle
              cx="50"
              cy="50"
              r="48"
              fill="none"
              strokeWidth="4"
              className="stroke-surface-sunken"
            />
            <motion.circle
              cx="50"
              cy="50"
              r="48"
              fill="none"
              strokeWidth="4"
              strokeLinecap="round"
              className="stroke-accent"
              strokeDasharray={CIRCLE}
              initial={reduce ? false : { strokeDashoffset: CIRCLE }}
              animate={{ strokeDashoffset: CIRCLE * (1 - percent! / 100) }}
              transition={{ duration: 1.1, ease: 'easeOut' }}
              opacity={percent ? 1 : 0}
            />
          </svg>
        ) : null}
        <Tag
          {...(Tag === 'button'
            ? { type: 'button' as const, onClick: onOpen, 'aria-label': openLabel }
            : {})}
          data-testid="profile-photo"
          data-ring={ring}
          className={cn(
            'absolute inset-[4px] overflow-hidden rounded-full border-[3px] border-surface bg-surface @4xl:inset-[5px]',
            moves && moves !== 'none' && `sc-look-${moves}`,
          )}
        >
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={name} className="size-full rounded-full object-cover" />
          ) : (
            <span
              className="grid size-full place-items-center rounded-full font-display text-[26px] font-extrabold text-white @4xl:text-[32px]"
              style={{ backgroundImage: avatarGradient(name) }}
            >
              {initials(name)}
            </span>
          )}
        </Tag>
      </motion.div>
      {onChange ? (
        <button
          type="button"
          onClick={onChange}
          aria-label="Change your photo"
          className="absolute bottom-0 end-0 grid size-8 place-items-center rounded-full border-2 border-surface bg-accent text-accent-fg transition-transform hover:scale-105"
        >
          <Camera className="size-3.5" aria-hidden />
        </button>
      ) : mood ? (
        <span
          title={mood.text ?? 'Mood'}
          data-testid="profile-mood"
          className="absolute bottom-0 end-0 grid size-8 place-items-center rounded-full border-2 border-surface bg-surface-raised text-[16px]"
        >
          {mood.emoji}
        </span>
      ) : null}
      {badge}
    </div>
  );
}

const rise: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } },
};

/** Who somebody is, on one card: a slim cover, the photo, the name and what matters first. */
export function IdentityCard({
  cover,
  coverActions,
  portrait,
  name,
  under,
  badge,
  tags,
  headline,
  about,
  facts,
  counts,
  buttons,
  shortcuts,
  children,
}: {
  cover: { url: string | null; framing?: CoverInfo | null; seed: string; onOpen?: () => void };
  /** Small round buttons in the corner of the cover. */
  coverActions?: React.ReactNode;
  portrait: React.ReactNode;
  name: React.ReactNode;
  /** @name, pronouns, badges. */
  under?: React.ReactNode;
  /** The status badge, below the photo and never on it. */
  badge?: React.ReactNode;
  /** Attributes. */
  tags?: React.ReactNode;
  headline?: React.ReactNode;
  about?: React.ReactNode;
  facts?: { key: string; icon: React.ReactNode; text: React.ReactNode }[];
  counts?: React.ReactNode;
  buttons?: React.ReactNode;
  shortcuts?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <motion.section
      initial="hidden"
      animate="show"
      transition={{ staggerChildren: 0.05 }}
      data-testid="profile-hero"
      aria-label="Profile"
      className="overflow-hidden rounded-3xl border border-border bg-surface shadow-sm"
    >
      <ProfileCover
        url={cover.url}
        framing={cover.framing}
        seed={cover.seed}
        rounded={false}
        className="aspect-auto h-[84px] @2xl:h-[104px] @4xl:h-[96px]"
        onOpen={cover.onOpen}
      >
        {coverActions ? (
          <span className="absolute end-2.5 top-2.5 flex gap-1.5">{coverActions}</span>
        ) : null}
      </ProfileCover>
      <div className="px-4 pb-4 @4xl:px-5 @4xl:pb-5">
        <div className="flex flex-wrap items-end gap-x-3.5 gap-y-2.5 @4xl:flex-col @4xl:flex-nowrap @4xl:items-center @4xl:gap-2.5 @4xl:text-center">
          <div className="-mt-9 @4xl:-mt-14">{portrait}</div>
          <motion.div
            variants={rise}
            className="order-2 min-w-0 flex-1 pt-2.5 @4xl:order-3 @4xl:w-full @4xl:pt-0"
          >
            <h2 className="break-words font-display text-[19px] font-bold leading-6 text-text @4xl:text-[21px] @4xl:leading-7">
              {name}
            </h2>
            {under ? (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-meta text-text-muted @4xl:justify-center">
                {under}
              </div>
            ) : null}
          </motion.div>
          {badge ? (
            <div className="order-3 flex w-full @4xl:order-2 @4xl:justify-center">{badge}</div>
          ) : null}
        </div>
        <motion.div variants={rise} className="mt-2.5 @4xl:text-center">
          {headline}
          {about}
          {tags ? <div className="mt-2.5 @4xl:[&_ul]:justify-center">{tags}</div> : null}
        </motion.div>
        {facts?.length ? (
          <motion.ul
            variants={rise}
            data-testid="profile-facts"
            className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1 text-meta text-text-muted @4xl:justify-center"
          >
            {facts.map((f) => (
              <li
                key={f.key}
                className="flex min-w-0 max-w-full items-center gap-1.5 [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-text-subtle"
              >
                {f.icon}
                <span className="min-w-0 break-words">{f.text}</span>
              </li>
            ))}
          </motion.ul>
        ) : null}
        {counts ? (
          <motion.div
            variants={rise}
            className="mt-3 border-t border-border pt-3 empty:hidden @4xl:[&>div]:justify-center"
          >
            {counts}
          </motion.div>
        ) : null}
        {buttons ? (
          <motion.div
            variants={rise}
            className="mt-3.5 flex flex-wrap items-center gap-2 empty:hidden @4xl:justify-center"
          >
            {buttons}
          </motion.div>
        ) : null}
        {shortcuts ? (
          <motion.div variants={rise} className="mt-2">
            {shortcuts}
          </motion.div>
        ) : null}
        {children}
      </div>
    </motion.section>
  );
}

/** A small round button on the cover. */
export function CoverButton({
  label,
  children,
  ...rest
}: { label: string; children: React.ReactNode } & Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'children'
>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className="grid size-9 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65 [&>svg]:size-4"
    >
      {children}
    </button>
  );
}

/** Settings, privacy, what others see: a row of quiet buttons under your own card. */
export function Shortcuts({
  items,
}: {
  items: { id: string; label: string; icon: React.ReactNode; onClick: () => void }[];
}) {
  return (
    <ul className="flex rounded-2xl bg-surface-sunken p-1">
      {items.map((i) => (
        <li key={i.id} className="min-w-0 flex-1">
          <button
            type="button"
            onClick={i.onClick}
            data-testid={`profile-${i.id}`}
            className="flex min-h-[52px] w-full flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11.5px] text-text-muted transition-colors hover:bg-surface hover:text-text [&>svg]:size-[18px]"
          >
            {i.icon}
            <span className="max-w-full truncate">{i.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
