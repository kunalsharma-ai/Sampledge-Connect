'use client';
import * as React from 'react';
import { DEFAULT_COVER_FRAMING, LEGACY_COVER_SIZE } from '@sampledge/contracts';
import { FramedImage } from '../profile/profile-cover';
import { motion } from 'motion/react';
import { AtSign, Building2, Mail, MapPin, Phone } from 'lucide-react';
import {
  SOCIAL_LABELS,
  socialLink,
  type PublicCard,
  type QrCardSvg,
  type QrFill,
} from '@sampledge/contracts';
import { Avatar, cn } from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { SocialIcon, socialTint } from '@/components/profile/social-icon';

export const fillCss = (f: QrFill) =>
  f.type === 'solid'
    ? f.colors[0]
    : f.type === 'radial'
      ? `radial-gradient(circle at 50% 40%, ${f.colors[0]}, ${f.colors[1]})`
      : `linear-gradient(${f.angle + 90}deg, ${f.colors[0]}, ${f.colors[1]})`;

/** The QR card picture, drawn inline (sharp at any size). */
export function QrCardView({
  svg,
  label,
  className,
}: {
  svg: QrCardSvg;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cn('[&>svg]:block [&>svg]:h-auto [&>svg]:w-full', className)}
      // Built by renderQrCard: every text value is XML-escaped there.
      dangerouslySetInnerHTML={{ __html: svg.svg }}
    />
  );
}

/**
 * The digital profile card people see after scanning: cover in the card's colours, photo,
 * name, designation, company, bio, contact and links. Used on the public page, in the
 * "how others see you" preview and in the in-app scanner.
 */
export function CardProfile({
  card,
  actions,
  compact,
}: {
  card: PublicCard;
  actions?: React.ReactNode;
  compact?: boolean;
}) {
  const banner = avatarUrl(card.bannerUrl);
  const photo = avatarUrl(card.avatarUrl);
  const role = [card.title, card.headline].filter(Boolean).join(' · ');
  const socials = card.socials
    .map((s) => ({ ...s, href: socialLink(s.network, s.value) }))
    .filter((s) => s.href);
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      className="overflow-hidden rounded-[28px] border border-border bg-surface shadow-xl"
    >
      <div
        className={cn(
          'relative overflow-hidden',
          banner ? 'aspect-[3/1]' : compact ? 'h-24' : 'h-36 sm:h-44',
        )}
        style={{ background: fillCss(card.design.canvas) }}
      >
        {banner ? (
          <FramedImage
            src={banner}
            framing={card.bannerFraming ?? { ...DEFAULT_COVER_FRAMING, ...LEGACY_COVER_SIZE }}
            size={card.bannerFraming ?? LEGACY_COVER_SIZE}
          />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(60%_80%_at_85%_10%,rgba(255,255,255,0.35),transparent_60%)]" />
        )}
      </div>
      <div className={cn('relative px-5 pb-5', compact ? '-mt-10' : '-mt-14 sm:px-7 sm:pb-7')}>
        <div className="flex items-end justify-between gap-3">
          <div className="relative rounded-full border-4 border-surface bg-surface shadow-lg">
            <Avatar
              name={card.displayName}
              who={card.code}
              src={photo ?? undefined}
              size="lg"
              className={
                compact
                  ? undefined
                  : 'size-24 [&>span:first-child]:size-full [&>span:first-child]:text-h2'
              }
            />
            {card.mood ? (
              <span
                className="absolute -bottom-1 -right-1 grid size-8 place-items-center rounded-full border-2 border-surface bg-surface text-[18px] shadow"
                title={card.mood.text ?? undefined}
                aria-label={`Mood: ${card.mood.text ?? card.mood.emoji}`}
              >
                {card.mood.emoji}
              </span>
            ) : null}
          </div>
          <span
            className="mb-2 rounded-full px-3 py-1 text-meta font-semibold text-white shadow"
            style={{ background: fillCss(card.design.canvas) }}
          >
            {card.kind === 'work' ? 'Work profile' : 'Personal profile'}
          </span>
        </div>
        <h1 className={cn('mt-3 font-display text-text', compact ? 'text-h3' : 'text-h1')}>
          {card.displayName}
        </h1>
        {role ? <p className="mt-1 text-body text-text">{role}</p> : null}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-label font-normal text-text-muted">
          {card.organizationName ? (
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="size-4" aria-hidden /> {card.organizationName}
            </span>
          ) : null}
          {card.location ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden /> {card.location}
            </span>
          ) : null}
          {card.handle ? (
            <span className="inline-flex items-center gap-1.5">
              <AtSign className="size-4" aria-hidden /> {card.handle}
            </span>
          ) : null}
        </div>
        {card.bio && !compact ? (
          <p className="mt-4 max-w-2xl whitespace-pre-line text-label font-normal text-text-muted">
            {card.bio}
          </p>
        ) : null}
        {actions ? <div className="mt-5 flex flex-wrap gap-2">{actions}</div> : null}
        {(card.email || card.phone) && !compact ? (
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {card.email ? (
              <a
                href={`mailto:${card.email}`}
                className="flex items-center gap-3 rounded-xl border border-border bg-bg/40 px-3 py-2.5 text-label text-text transition hover:border-accent"
              >
                <Mail className="size-4 text-accent" aria-hidden />
                <span className="truncate">{card.email}</span>
              </a>
            ) : null}
            {card.phone ? (
              <a
                href={`tel:${card.phone.replace(/\s/g, '')}`}
                className="flex items-center gap-3 rounded-xl border border-border bg-bg/40 px-3 py-2.5 text-label text-text transition hover:border-accent"
              >
                <Phone className="size-4 text-accent" aria-hidden />
                <span>{card.phone}</span>
              </a>
            ) : null}
          </div>
        ) : null}
        {socials.length && !compact ? (
          <ul className="mt-4 flex flex-wrap gap-2" aria-label="Links">
            {socials.map((s) => (
              <li key={s.network}>
                <a
                  href={s.href!}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-label text-text transition hover:-translate-y-0.5"
                  style={{ background: socialTint(s.network) }}
                >
                  <SocialIcon network={s.network} />
                  {SOCIAL_LABELS[s.network].label}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </motion.section>
  );
}
