'use client';
import { ProfileBadges, ProfileSectionsMain, ProfileSectionsSide } from './profile-sections-view';
import * as React from 'react';
import { motion } from 'motion/react';
import {
  Ban,
  Briefcase,
  Building2,
  Cake,
  CalendarDays,
  Clock,
  Copy,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Sparkles,
} from 'lucide-react';
import {
  PROFILE_FIELD_LABELS,
  SOCIAL_LABELS,
  daysUntilBirthday,
  socialLink,
  type RichProfile,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, Skeleton, cn, useToast } from '@sampledge/ui';
import { AchievementsTimeline } from '../celebrations/achievements';
import { BirthdayPage } from '../celebrations/birthday-page';
import { BirthdayBadge } from '../celebrations/effects';
import { avatarUrl } from '@/components/workspace/helpers';
import { ProfilePostsSection } from '@/components/posts/feed-screen';
import { birthdayText } from '@/lib/profile';
import { SocialIcon, socialTint } from './social-icon';

/** A soft gradient picked from the name, used when there is no cover photo. */

const DEGREE_LABEL = { 1: '1st', 2: '2nd', 3: '3rd' } as const;
export function bannerGradient(seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  const palettes = [
    ['#0f766e', '#22c55e', '#facc15'],
    ['#4338ca', '#7c3aed', '#ec4899'],
    ['#0369a1', '#06b6d4', '#a7f3d0'],
    ['#9a3412', '#f97316', '#fde047'],
    ['#be123c', '#f43f5e', '#fb923c'],
    ['#1e3a8a', '#3b82f6', '#22d3ee'],
    ['#14532d', '#16a34a', '#bef264'],
    ['#581c87', '#a855f7', '#f0abfc'],
  ];
  const [a, b, c] = palettes[h % palettes.length]!;
  return `radial-gradient(120% 140% at 10% 0%, ${c}cc 0%, transparent 45%), linear-gradient(120deg, ${a} 0%, ${b} 60%, ${c} 130%)`;
}

const fade = {
  hidden: { opacity: 0, y: 12 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.05 * i, duration: 0.35 } }),
};

/**
 * A person's profile, LinkedIn/Instagram style: cover photo, photo with mood, name, headline,
 * details, socials and bio. Parts the viewer may not see say who can see them.
 */
export function ProfilePage({
  profile,
  onEdit,
  onMessage,
  actions,
  onUnblock,
  compact,
}: {
  profile: RichProfile | null;
  onEdit?: () => void;
  onMessage?: () => void;
  /** Extra buttons beside Message (block and report in the personal space). */
  actions?: React.ReactNode;
  onUnblock?: () => void;
  /** Inside a dialog: no outer margin. */
  compact?: boolean;
}) {
  const { toast } = useToast();
  const [celebrating, setCelebrating] = React.useState(false);
  if (!profile)
    return (
      <div className="flex flex-col gap-4 p-4" aria-busy>
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-72" />
      </div>
    );
  const p = profile;
  const banner = avatarUrl(p.bannerUrl);
  const photo = avatarUrl(p.avatarUrl);
  const days = p.birthday ? daysUntilBirthday(p.birthday) : null;
  const copy = (v: string, what: string) =>
    void navigator.clipboard
      ?.writeText(v)
      .then(() => toast({ title: `${what} copied`, tone: 'success' }))
      .catch(() => undefined);

  const details: { icon: React.ReactNode; label: string; value: React.ReactNode }[] = [];
  if (p.title || p.department)
    details.push({
      icon: <Briefcase />,
      label: 'Role',
      value: [p.title, p.department].filter(Boolean).join(' · '),
    });
  if (p.organizationName)
    details.push({ icon: <Building2 />, label: 'Organization', value: p.organizationName });
  if (p.location) details.push({ icon: <MapPin />, label: 'Location', value: p.location });
  if (p.birthday)
    details.push({
      icon: <Cake />,
      label: 'Birthday',
      value: (
        <span>
          {birthdayText(p.birthday)}
          {days === 0 ? (
            <span className="ml-2 rounded-full bg-accent-2/20 px-2 py-0.5 text-meta font-semibold text-accent-2">
              🎉 Today!
            </span>
          ) : days !== null && days <= 7 ? (
            <span className="ml-2 text-meta text-text-muted">in {days} days</span>
          ) : null}
        </span>
      ),
    });
  if (p.timeZone)
    details.push({
      icon: <Clock />,
      label: 'Local time',
      value: `${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: p.timeZone })} · ${p.timeZone.replace(/_/g, ' ')}`,
    });
  if (p.joinedAt)
    details.push({
      icon: <CalendarDays />,
      label: 'Joined',
      value: new Date(p.joinedAt).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      }),
    });

  const hiddenNote = (f: keyof typeof PROFILE_FIELD_LABELS) =>
    p.hidden.includes(f) && !p.limited ? (
      <p className="flex items-center gap-1.5 text-meta text-text-subtle">
        <Lock className="size-3.5" aria-hidden /> {PROFILE_FIELD_LABELS[f].label} hidden by{' '}
        {p.displayName.split(' ')[0]}
      </p>
    ) : null;

  return (
    <article
      className={cn('mx-auto w-full max-w-4xl', compact ? '' : 'p-4 sm:p-6')}
      data-testid="profile-page"
      aria-label={`${p.displayName}'s profile`}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="relative overflow-hidden rounded-3xl border border-border bg-surface shadow-lg"
      >
        {/* Cover */}
        <div
          className="relative h-40 sm:h-56"
          style={banner ? undefined : { background: bannerGradient(p.displayName + p.userId) }}
          data-testid="profile-banner"
        >
          {banner ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={banner} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <>
              <motion.div
                aria-hidden
                className="absolute -left-10 top-6 size-40 rounded-full bg-white/15 blur-2xl"
                animate={{ x: [0, 40, 0], y: [0, 10, 0] }}
                transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
              />
              <motion.div
                aria-hidden
                className="absolute right-10 top-2 size-28 rounded-full bg-white/20 blur-xl"
                animate={{ x: [0, -30, 0], y: [0, 20, 0] }}
                transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
              />
            </>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
        </div>

        {/* Photo, name and actions */}
        <div className="relative px-5 pb-5 sm:px-8">
          <div className="-mt-14 flex flex-wrap items-end justify-between gap-3 sm:-mt-16">
            <div className="relative">
              <div className="rounded-full bg-gradient-to-tr from-accent via-accent-2 to-accent p-1 shadow-lg">
                <div className="rounded-full bg-surface p-1">
                  <Avatar
                    name={p.displayName}
                    src={photo}
                    size="lg"
                    className="[&>span:first-child]:size-24 [&>span:first-child]:text-h1 sm:[&>span:first-child]:size-28"
                  />
                </div>
              </div>
              {p.mood ? (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 14, delay: 0.2 }}
                  className="absolute -bottom-1 -right-1 flex size-10 items-center justify-center rounded-full border-2 border-surface bg-surface-raised text-[22px] shadow-md"
                  title={p.mood.text ?? 'Mood'}
                  data-testid="profile-mood"
                >
                  {p.mood.emoji}
                </motion.span>
              ) : null}
              {days === 0 ? (
                <BirthdayBadge className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap" />
              ) : null}
            </div>
            <div className="flex gap-2 pb-1">
              {days === 0 && !p.isSelf ? (
                <Button
                  onClick={() => setCelebrating(true)}
                  className="bg-gradient-to-r from-pink-500 via-fuchsia-500 to-amber-400 text-white"
                  data-testid="profile-celebrate"
                >
                  🎉 Celebrate
                </Button>
              ) : null}
              {onMessage && !p.isSelf && !p.blockedByMe && (!p.handle || p.isConnection) ? (
                <Button onClick={onMessage}>
                  <MessageCircle /> Message
                </Button>
              ) : null}
              {onEdit && p.isSelf ? (
                <Button variant="secondary" onClick={onEdit} data-testid="profile-edit">
                  <Pencil /> Edit profile
                </Button>
              ) : null}
              {actions}
            </div>
          </div>

          <motion.div variants={fade} initial="hidden" animate="show" custom={1} className="mt-3">
            <h2 className="flex flex-wrap items-center gap-2 text-h1 text-text">
              {p.displayName}
              {p.mood ? (
                <span className="rounded-full bg-surface-raised px-2.5 py-0.5 text-label font-normal text-text-muted">
                  {p.mood.emoji} {p.mood.text ?? ''}
                </span>
              ) : null}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-label font-normal text-text-muted">
              {p.handle ? (
                <button
                  className="hover:text-text"
                  onClick={() => copy(`@${p.handle}`, 'Connect ID')}
                  title="Copy Connect ID"
                >
                  @{p.handle} <Copy className="inline size-3" aria-hidden />
                </button>
              ) : null}
              {p.pronouns ? <span>· {p.pronouns}</span> : null}
              {p.degree ? (
                <span data-testid="profile-degree" className="font-semibold text-accent">
                  · {DEGREE_LABEL[p.degree]}
                  {p.degree === 2 && p.mutualConnections ? (
                    <span className="font-normal text-text-subtle">
                      {' '}
                      · {p.mutualConnections} mutual connection
                      {p.mutualConnections === 1 ? '' : 's'}
                    </span>
                  ) : null}
                </span>
              ) : null}
              <ProfileBadges p={p} />
            </p>
            {p.headline ? (
              <p className="mt-2 text-body text-text" data-testid="profile-headline">
                {p.headline}
              </p>
            ) : null}
          </motion.div>

          {p.blockedByMe ? (
            <div
              className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-4"
              data-testid="profile-blocked"
            >
              <Ban className="size-5 text-danger" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-label text-text">You blocked {p.displayName}</p>
                <p className="text-meta text-text-muted">
                  They can’t see your profile, status or posts, message or call you, or find you in
                  search.
                </p>
              </div>
              {onUnblock ? (
                <Button variant="secondary" size="sm" onClick={onUnblock}>
                  Unblock
                </Button>
              ) : null}
            </div>
          ) : p.limited ? (
            <div className="mt-5 flex items-center gap-3 rounded-2xl border border-border bg-surface-sunken p-4">
              <Lock className="size-5 text-text-muted" aria-hidden />
              <div>
                <p className="text-label text-text">
                  {p.privateAccount ? 'This account is private' : 'This profile is private'}
                </p>
                <p className="text-meta text-text-muted">
                  {p.privateAccount
                    ? `Follow ${p.displayName.split(' ')[0]} to see their profile, statuses and posts.`
                    : `${p.displayName.split(' ')[0]} shares their full profile only with some people.`}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </motion.div>

      {!p.limited ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="flex flex-col gap-4">
            <motion.section
              variants={fade}
              initial="hidden"
              animate="show"
              custom={2}
              className="rounded-3xl border border-border bg-surface p-5"
            >
              <h3 className="flex items-center gap-2 text-h3 text-text">
                <Sparkles className="size-4 text-accent-2" aria-hidden /> About
              </h3>
              {p.bio ? (
                <p
                  className="mt-2 whitespace-pre-wrap text-body text-text"
                  data-testid="profile-bio"
                >
                  {p.bio}
                </p>
              ) : (
                <p className="mt-2 text-label font-normal text-text-subtle">
                  {p.isSelf ? 'Add a bio so people know what you do.' : 'No bio yet.'}
                </p>
              )}
              {hiddenNote('about')}
            </motion.section>

            {details.length ? (
              <motion.section
                variants={fade}
                initial="hidden"
                animate="show"
                custom={3}
                className="grid gap-3 rounded-3xl border border-border bg-surface p-5 sm:grid-cols-2"
              >
                {details.map((d) => (
                  <div key={d.label} className="flex items-start gap-3">
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent [&>svg]:size-4">
                      {d.icon}
                    </span>
                    <div className="min-w-0">
                      <p className="text-meta text-text-muted">{d.label}</p>
                      <p className="truncate text-label text-text">{d.value}</p>
                    </div>
                  </div>
                ))}
              </motion.section>
            ) : null}
            {hiddenNote('birthday')}
            {hiddenNote('location')}
            <ProfileSectionsMain p={p} />
            <motion.div
              variants={fade}
              initial="hidden"
              animate="show"
              custom={4}
              className="rounded-3xl border border-border bg-surface p-5"
            >
              <AchievementsTimeline userId={p.userId} compact />
            </motion.div>
          </div>

          <div className="flex flex-col gap-4">
            <motion.section
              variants={fade}
              initial="hidden"
              animate="show"
              custom={3}
              className="rounded-3xl border border-border bg-surface p-5"
            >
              <h3 className="text-h3 text-text">Contact</h3>
              <div className="mt-3 flex flex-col gap-2">
                {p.email ? (
                  <a
                    href={`mailto:${p.email}`}
                    className="flex items-center gap-2 truncate text-label font-normal text-text hover:text-accent"
                  >
                    <Mail className="size-4 shrink-0 text-text-muted" aria-hidden /> {p.email}
                  </a>
                ) : null}
                {p.phone ? (
                  <a
                    href={`tel:${p.phone}`}
                    className="flex items-center gap-2 text-label font-normal text-text hover:text-accent"
                  >
                    <Phone className="size-4 shrink-0 text-text-muted" aria-hidden /> {p.phone}
                  </a>
                ) : null}
                {!p.email && !p.phone ? (
                  <p className="text-meta text-text-subtle">
                    {p.hidden.includes('contact') ? (
                      <>
                        <Lock className="mr-1 inline size-3.5" aria-hidden />
                        Contact details are private
                      </>
                    ) : (
                      'No contact details yet.'
                    )}
                  </p>
                ) : null}
              </div>
            </motion.section>

            <motion.section
              variants={fade}
              initial="hidden"
              animate="show"
              custom={4}
              className="rounded-3xl border border-border bg-surface p-5"
              data-testid="profile-socials"
            >
              <h3 className="text-h3 text-text">Social</h3>
              {p.socials.length ? (
                <ul className="mt-3 flex flex-col gap-2">
                  {p.socials.map((s) => {
                    const href = socialLink(s.network, s.value);
                    const inner = (
                      <>
                        <span
                          className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                          style={{ background: socialTint(s.network) }}
                        >
                          <SocialIcon network={s.network} className="size-[18px]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-meta text-text-muted">
                            {SOCIAL_LABELS[s.network].label}
                          </span>
                          <span className="block truncate text-label text-text">{s.value}</span>
                        </span>
                      </>
                    );
                    return (
                      <li key={s.network}>
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="flex items-center gap-3 rounded-xl p-1 transition hover:bg-surface-raised"
                          >
                            {inner}
                          </a>
                        ) : (
                          <div className="flex items-center gap-3 p-1">{inner}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-meta text-text-subtle">
                  {p.hidden.includes('socials') ? (
                    <>
                      <Lock className="mr-1 inline size-3.5" aria-hidden />
                      Social accounts are private
                    </>
                  ) : p.isSelf ? (
                    'Add Instagram, LinkedIn, GitHub and more.'
                  ) : (
                    'No social accounts added.'
                  )}
                </p>
              )}
            </motion.section>
            <ProfileSectionsSide p={p} />
          </div>
        </div>
      ) : null}
      {p.handle && !p.blockedByMe && !p.limited ? (
        <div className={cn('mt-4', compact ? '' : 'mx-auto w-full max-w-4xl px-4 pb-6')}>
          <ProfilePostsSection userId={p.userId} />
        </div>
      ) : null}
      {days === 0 && !p.isSelf ? (
        <Dialog open={celebrating} onOpenChange={setCelebrating}>
          <DialogContent
            title={`Celebrate ${p.displayName}`}
            className="w-[min(1000px,calc(100vw-2rem))]"
          >
            {celebrating ? (
              <BirthdayPage userId={p.userId} onMessage={() => onMessage?.()} />
            ) : null}
          </DialogContent>
        </Dialog>
      ) : null}
    </article>
  );
}
