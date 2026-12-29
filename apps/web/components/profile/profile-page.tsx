'use client';
import { StatusAvatarCard } from '@/components/avatar/status';
import * as React from 'react';
import { isConnect } from '@/lib/connect-mode';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  Award,
  FolderKanban,
  Milestone,
  Ban,
  BadgeCheck,
  Briefcase,
  Building2,
  Cake,
  CalendarDays,
  Camera,
  Check,
  Copy,
  Expand,
  Eye,
  Globe2,
  Images,
  LayoutGrid,
  Link2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  QrCode,
  Share2,
  User,
  UserPlus,
  Video,
} from 'lucide-react';
import {
  PROFILE_FIELD_LABELS,
  SOCIAL_LABELS,
  companyHost,
  daysUntilBirthday,
  socialLink,
  socialSide,
  type CallMedia,
  type ProfilePeopleKind,
  type ProfileStats,
  type RichProfile,
  type SocialAccount,
  type SocialNetwork,
  type SocialSphere,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Skeleton, cn, useTheme, useToast } from '@sampledge/ui';
import { BirthdayPage } from '../celebrations/birthday-page';
import { BirthdayBadge } from '../celebrations/effects';
import { CountUp } from '../home/dashboard';
import { avatarUrl } from '@/components/workspace/helpers';
import { ProfilePostsSection } from '@/components/posts/feed-screen';
import { birthdayText } from '@/lib/profile';
import { ProfileBadges, SectionCard } from './profile-sections-view';
import { ImageLightbox, ProfileCover } from './profile-cover';
import { profileStrength, type StrengthTab } from './profile-strength';
import { SocialIcon, socialTint } from './social-icon';
import { NetworkBits, type NetworkInfo } from './profile-network';
import { IdentityToggle, lookStyle } from './identity-toggle';
import { CareerSpace, type CareerTab } from './career-space';
import { SOCIAL_TABS, SOCIAL_TAB_META, SocialSphereView, type SocialTab } from './social-sphere';
import { SIDE_LINKS } from './social-links-editor';
import { useSocialSphere } from '@/lib/social-sphere';
import { useProfileMode } from '@/lib/identity';
import { usePublicStreaks } from '@/lib/streaks';
import { FlairChip, frameGradient } from '../streaks/locker';
import { useCallChoices } from '@/lib/features';
import { useNetworkSection } from '@/lib/network-section';
import { MutualButton } from '../network/person-card';
import { AccountStatusCard } from '../safety/account-status';

export { bannerGradient } from './profile-cover';

const DEGREE_LABEL = { 1: '1st', 2: '2nd', 3: '3rd' } as const;

export type ProfileTab =
  | 'overview'
  | 'posts'
  | 'links'
  | 'achievements'
  | 'qr'
  | 'portfolio'
  | 'timeline'
  | 'credentials'
  | SocialTab;
type Tab = ProfileTab;
const CAREER_ONLY: Tab[] = ['portfolio', 'timeline', 'credentials'];
const SOCIAL_ONLY: Tab[] = ['posts', 'achievements', ...SOCIAL_TABS];
/** Older links to the Achievements tab open Streaks & badges (social achievements live there). */
const tabOf = (t: Tab): Tab => (t === 'achievements' ? 'streaks' : t);

const rise = {
  hidden: { opacity: 0, y: 16 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: 0.06 * i, duration: 0.45, ease: [0.22, 1, 0.36, 1] as const },
  }),
};

/**
 * A person's profile: Instagram, LinkedIn, X, Facebook and WhatsApp in one. Full-width cover
 * framed the way they chose (tap for the whole picture), a 3D photo with their status ring and
 * mood, name, Connect ID, headline, counts, quick facts, social links, and actions (message,
 * voice and video call, connect, follow, share). Below: Overview, Posts, Links and Achievements.
 * Reused everywhere a profile opens (people, chats, Network, Scan Profile).
 */
export function ProfilePage({
  profile,
  onEdit,
  onEditCover,
  onMessage,
  onCall,
  onOpenStatus,
  onShareProfile,
  onOpenList,
  actions,
  onUnblock,
  compact,
  scanProfile,
  initialTab,
  preview,
}: {
  profile: RichProfile | null;
  /** Your own profile with somebody else's eyes (privacy settings): nothing to press. */
  preview?: boolean;
  /** Your own profile: your Scan Profile (QR code, studio, sharing, insights) as a tab. */
  scanProfile?: React.ReactNode;
  /** Open on this tab (e.g. 'qr' from a Share link). */
  initialTab?: ProfileTab;
  /** The counts open the followers / following / connections lists. */
  onOpenList?: (kind: ProfilePeopleKind) => void;
  onEdit?: (tab?: StrengthTab) => void;
  /** Your own profile: change or reframe the cover right here. */
  onEditCover?: () => void;
  onMessage?: () => void;
  onCall?: (media: CallMedia) => void;
  /** Open this person's statuses (the ring around the photo). */
  onOpenStatus?: () => void;
  /** Your own profile: open Scan Profile (QR code). */
  onShareProfile?: () => void;
  /** Extra buttons beside Message (block and report in the personal space). */
  actions?: React.ReactNode;
  onUnblock?: () => void;
  /** Inside a dialog: no outer margin. */
  compact?: boolean;
}) {
  if (!profile)
    return (
      <div className="flex flex-col gap-4 p-4" aria-busy>
        <Skeleton className="aspect-[3/1] w-full rounded-3xl" />
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-72" />
      </div>
    );
  return (
    <NetworkBits
      userId={profile.userId}
      enabled={!!profile.handle && !profile.blockedByMe && !preview}
    >
      {(net) => (
        <ProfileBody
          p={profile}
          net={net}
          onEdit={onEdit}
          onEditCover={onEditCover}
          onMessage={onMessage}
          onCall={onCall}
          onOpenStatus={onOpenStatus}
          onShareProfile={onShareProfile}
          onOpenList={onOpenList}
          actions={actions}
          onUnblock={onUnblock}
          compact={compact}
          scanProfile={scanProfile}
          initialTab={initialTab}
          preview={preview}
        />
      )}
    </NetworkBits>
  );
}

function ProfileBody({
  p,
  net,
  onEdit,
  onEditCover,
  onMessage,
  onCall,
  onOpenStatus,
  onShareProfile,
  onOpenList,
  actions,
  onUnblock,
  compact,
  scanProfile,
  initialTab,
  preview: asOthers,
}: {
  p: RichProfile;
  preview?: boolean;
  scanProfile?: React.ReactNode;
  initialTab?: ProfileTab;
  onOpenList?: (kind: ProfilePeopleKind) => void;
  net: NetworkInfo | null;
  onEdit?: (tab?: StrengthTab) => void;
  onEditCover?: () => void;
  onMessage?: () => void;
  onCall?: (media: CallMedia) => void;
  onOpenStatus?: () => void;
  onShareProfile?: () => void;
  actions?: React.ReactNode;
  onUnblock?: () => void;
  compact?: boolean;
}) {
  const choices = useCallChoices();
  const { toast } = useToast();
  const [celebrating, setCelebrating] = React.useState(false);
  const [viewing, setViewing] = React.useState<'cover' | 'photo' | null>(null);
  const qr = p.isSelf && !!scanProfile;
  const [tab, setTabRaw] = React.useState<Tab>(
    initialTab === 'qr' && !qr ? 'overview' : tabOf(initialTab ?? 'overview'),
  );
  const setTab: React.Dispatch<React.SetStateAction<Tab>> = (v) =>
    setTabRaw((t) => tabOf(typeof v === 'function' ? v(t) : v));
  React.useEffect(() => {
    if (initialTab) setTabRaw(initialTab === 'qr' && !qr ? 'overview' : tabOf(initialTab));
  }, [initialTab, qr]);
  const [mode, setModeRaw] = useProfileMode(p);
  const showModes = !p.limited && !p.blockedByMe;
  const social = mode === 'social';
  // "Preview as visitor": your SocialSphere as someone with no tie to you sees it.
  const [preview, setPreview] = React.useState(false);
  const previewing = preview && !!p.isSelf && social;
  const sphere = useSocialSphere(showModes && social ? p.userId : null, previewing || !!asOthers);
  const sideOf = mode === 'career' ? 'career' : 'social';
  const socials = p.socials.filter(
    (a) => socialSide(a) === sideOf && (!previewing || !a.audience || a.audience === 'everyone'),
  );
  const { theme } = useTheme();
  const look = lookStyle(p.identity?.looks?.[mode], mode, theme);
  const setMode = (m: typeof mode) => {
    setModeRaw(m);
    // A tab that only exists in the other mode falls back to Overview.
    setTab((t) => ((m === 'career' ? SOCIAL_ONLY : CAREER_ONLY).includes(t) ? 'overview' : t));
  };
  const tabsRef = React.useRef<HTMLElement>(null);
  const showQr = () => {
    setTab('qr');
    tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const modeBanner = showModes ? p.identity?.banners?.[mode] : null;
  const banner = avatarUrl(modeBanner?.url ?? p.bannerUrl);
  const bannerFraming = modeBanner?.framing ?? p.bannerFraming;
  const modeLink = showModes ? p.identity?.links?.[mode] : null;
  const photo = avatarUrl((showModes ? p.identity?.photos[mode] : null) ?? p.avatarUrl);
  // Rewards locker (docs/streaks.md): their frame around the photo and flair beside the name.
  const streaks = usePublicStreaks(p.userId);
  const days = p.birthday ? daysUntilBirthday(p.birthday) : null;
  const first = p.displayName.split(' ')[0] ?? p.displayName;
  const copy = (v: string, what: string) =>
    void navigator.clipboard
      ?.writeText(v)
      .then(() => toast({ title: `${what} copied`, tone: 'success' }))
      .catch(() => undefined);
  const canTalk = !asOthers && !p.isSelf && !p.blockedByMe && (!p.handle || p.isConnection);
  const { parts } = useNetworkSection();
  const statuses = net?.statuses ?? [];
  const showPosts = !isConnect() && !asOthers && !!p.handle && !p.blockedByMe && !p.limited;
  const s = p.sections;
  const hasLinks =
    p.isSelf || !!(socials.length || p.email || p.phone || (!social && s?.websites.length));
  const job = s?.experience.find((e) => !e.end);
  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = !social
    ? [
        { id: 'overview', label: 'Overview', icon: <User /> },
        // Nobody opens an empty page: other people get a tab only when something is in it.
        ...(p.isSelf || s?.projects?.length
          ? [{ id: 'portfolio' as const, label: 'Portfolio', icon: <FolderKanban /> }]
          : []),
        ...(p.isSelf || s?.experience.length || s?.education.length
          ? [{ id: 'timeline' as const, label: 'Career timeline', icon: <Milestone /> }]
          : []),
        ...(p.isSelf || s?.certifications.length || s?.awards?.length
          ? [{ id: 'credentials' as const, label: 'Credentials', icon: <Award /> }]
          : []),
        ...(isConnect() || !hasLinks
          ? []
          : [{ id: 'links' as const, label: 'Contact & links', icon: <Link2 /> }]),
        ...(qr ? [{ id: 'qr' as const, label: 'Scan Profile', icon: <QrCode /> }] : []),
      ]
    : [
        { id: 'overview', label: 'Overview', icon: <User /> },
        ...(showPosts ? [{ id: 'posts' as const, label: 'Posts', icon: <LayoutGrid /> }] : []),
        ...SOCIAL_TABS.map((id) => ({ id, ...SOCIAL_TAB_META[id] })),
        ...(isConnect() || !hasLinks
          ? []
          : [{ id: 'links' as const, label: 'Social handles', icon: <Link2 /> }]),
        ...(qr && !previewing
          ? [{ id: 'qr' as const, label: 'Scan Profile', icon: <QrCode /> }]
          : []),
      ];

  const facts: { icon: React.ReactNode; text: React.ReactNode; key: string }[] = [];
  const role = [p.title, p.department].filter(Boolean).join(' · ');
  // What they put as their work themselves, unless the line under the name already says it.
  const work = [job?.title, job?.company].filter(Boolean).join(' at ');
  if (!social && (role || (work && work !== p.headline)))
    facts.push({ key: 'role', icon: <Briefcase />, text: role || work });
  if (!social && p.organizationName)
    facts.push({ key: 'org', icon: <Building2 />, text: p.organizationName });
  if (p.location) facts.push({ key: 'loc', icon: <MapPin />, text: p.location });
  if (!social && p.sections?.websites[0] && !p.hidden.includes('websites')) {
    const w = p.sections.websites[0];
    facts.push({
      key: 'web',
      icon: <Globe2 />,
      text: (
        <a
          href={w.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="text-accent hover:underline"
        >
          {w.label || host(w.url)}
        </a>
      ),
    });
  }
  if (social && p.birthday)
    facts.push({
      key: 'bday',
      icon: <Cake />,
      text: (
        <>
          {birthdayText(p.birthday)}
          {days === 0 ? ' 🎉' : days !== null && days <= 7 ? ` · in ${days} days` : ''}
        </>
      ),
    });
  if (p.joinedAt)
    facts.push({
      key: 'joined',
      icon: <CalendarDays />,
      text: `Joined ${new Date(p.joinedAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`,
    });

  return (
    <article
      className={cn('relative mx-auto w-full max-w-5xl', compact ? '' : 'p-3 sm:p-6')}
      data-testid="profile-page"
      data-mode={mode}
      aria-label={`${p.displayName}'s profile`}
      {...(showModes ? look.attrs : {})}
    >
      {showModes && look.look.pattern !== 'none' ? (
        <div aria-hidden className="sc-look-pattern pointer-events-none absolute inset-0 -z-10" />
      ) : null}
      {/* Soft colour wash behind everything, from the cover's palette. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] opacity-30 blur-3xl transition-[background] duration-700"
        style={{ background: look.wash }}
      />
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-3xl border border-border bg-surface shadow-md"
        data-testid="profile-hero"
      >
        <ProfileCover
          url={banner}
          framing={bannerFraming}
          seed={p.displayName + p.userId}
          rounded={false}
          onOpen={banner ? () => setViewing('cover') : undefined}
        >
          <div className="absolute left-3 top-3 flex gap-2">
            {banner ? (
              <button
                type="button"
                onClick={() => setViewing('cover')}
                className="flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-meta font-medium text-white backdrop-blur transition hover:bg-black/60"
                data-testid="cover-view"
              >
                <Expand className="size-3.5" aria-hidden /> View cover
              </button>
            ) : null}
            {p.isSelf && onEditCover ? (
              <button
                type="button"
                onClick={onEditCover}
                className="flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-meta font-medium text-white backdrop-blur transition hover:bg-black/60"
                data-testid="cover-edit"
              >
                <Camera className="size-3.5" aria-hidden /> {banner ? 'Edit cover' : 'Add cover'}
              </button>
            ) : null}
          </div>
        </ProfileCover>

        <div className="relative px-4 pb-5 sm:px-7">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-3 sm:-mt-16">
            <TiltPhoto
              name={p.displayName}
              src={photo}
              ring={
                statuses.length ? (statuses.some((s) => !s.viewedByMe) ? 'unseen' : 'seen') : 'none'
              }
              mood={p.mood}
              onClick={
                statuses.length && onOpenStatus
                  ? onOpenStatus
                  : photo
                    ? () => setViewing('photo')
                    : undefined
              }
              clickLabel={
                statuses.length && onOpenStatus ? `View ${first}’s status` : 'View profile photo'
              }
              birthday={days === 0}
              frame={frameGradient(streaks?.frame)}
            />
            <div className="ms-auto flex flex-wrap items-center justify-end gap-x-2 gap-y-1 pb-1">
              {days === 0 && !p.isSelf ? (
                <Button
                  onClick={() => setCelebrating(true)}
                  className="bg-gradient-to-r from-pink-500 via-fuchsia-500 to-amber-400 text-white"
                  data-testid="profile-celebrate"
                >
                  🎉 Celebrate
                </Button>
              ) : null}
              {onMessage && canTalk ? (
                <Button onClick={onMessage} className="shadow-md" data-testid="profile-message">
                  <MessageCircle /> Message
                </Button>
              ) : null}
              {onCall && canTalk ? (
                <>
                  {choices.voice ? (
                    <Button
                      size="icon"
                      variant="secondary"
                      aria-label={`Voice call ${first}`}
                      title="Voice call"
                      onClick={() => onCall('audio')}
                      data-testid="profile-voice-call"
                    >
                      <Phone />
                    </Button>
                  ) : null}
                  {choices.video ? (
                    <Button
                      size="icon"
                      variant="secondary"
                      aria-label={`Video call ${first}`}
                      title="Video call"
                      onClick={() => onCall('video')}
                      data-testid="profile-video-call"
                    >
                      <Video />
                    </Button>
                  ) : null}
                </>
              ) : null}
              {net?.actions}
              {onEdit && p.isSelf ? (
                <Button variant="secondary" onClick={() => onEdit()} data-testid="profile-edit">
                  <Pencil /> Edit profile
                </Button>
              ) : null}
              {p.isSelf && !isConnect() && !asOthers && (qr || onShareProfile) ? (
                <Button
                  variant="secondary"
                  onClick={qr ? showQr : onShareProfile}
                  data-testid="profile-share-qr"
                >
                  <QrCode /> Share profile
                </Button>
              ) : !p.isSelf &&
                p.handle &&
                !p.limited &&
                !asOthers &&
                parts?.shareProfile !== false ? (
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label="Copy profile link"
                  title="Copy profile link"
                  onClick={() => copy(`${window.location.origin}/n/${p.handle}`, 'Profile link')}
                >
                  <Share2 />
                </Button>
              ) : null}
              {actions}
            </div>
          </div>

          <motion.div variants={rise} initial="hidden" animate="show" custom={1} className="mt-3">
            <h2 className="flex flex-wrap items-center gap-2 text-[20px] font-semibold leading-tight tracking-tight text-text sm:text-[22px]">
              {p.displayName}
              {p.isConnection && !p.isSelf ? (
                <BadgeCheck className="size-[18px] text-accent" aria-label="Connected" />
              ) : null}
              <FlairChip id={streaks?.flair} />
              {p.mood && social ? (
                <span
                  className="rounded-full border border-border bg-surface-raised px-3 py-1 text-label font-normal text-text-muted"
                  data-testid="profile-mood-chip"
                >
                  {p.mood.emoji} {p.mood.text ?? ''}
                </span>
              ) : null}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-label font-normal text-text-muted">
              {p.handle ? (
                <button
                  className="font-medium text-text hover:text-accent"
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
                </span>
              ) : null}
              {net?.followsYou ? (
                <span className="rounded-full bg-surface-raised px-2 py-0.5 text-meta">
                  Follows you
                </span>
              ) : null}
              <ProfileBadges p={p} />
            </p>
            {p.headline && !social ? (
              <p
                className="mt-1.5 max-w-3xl text-label font-normal text-text"
                data-testid="profile-headline"
              >
                {p.headline}
              </p>
            ) : null}
            {p.bio && !p.limited ? <BioText text={p.bio} /> : null}
            {p.mutualConnections && !p.isSelf && !asOthers ? (
              <p className="mt-2 text-meta text-text-muted" data-testid="profile-mutual">
                <MutualButton person={p} count={p.mutualConnections} />
              </p>
            ) : null}
            {modeLink ? (
              <a
                href={modeLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-label font-semibold shadow-sm transition hover:brightness-110"
                style={{ background: look.gradient, color: look.ink }}
                data-testid="profile-mode-link"
              >
                <Link2 className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{modeLink.label || companyHost(modeLink.url)}</span>
              </a>
            ) : null}
            <AccountStatusCard userId={p.userId} className="mt-3 max-w-2xl" />
            {!p.limited ? <StatusAvatarCard userId={p.userId} className="mt-3 w-fit" /> : null}
          </motion.div>

          {facts.length && !p.limited ? (
            <motion.ul
              variants={rise}
              initial="hidden"
              animate="show"
              custom={2}
              className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-label font-normal text-text-muted"
              data-testid="profile-facts"
            >
              {facts.map((f) => (
                <li
                  key={f.key}
                  className="flex items-center gap-1.5 [&>svg]:size-4 [&>svg]:text-text-subtle"
                >
                  {f.icon}
                  {f.text}
                </li>
              ))}
            </motion.ul>
          ) : null}

          {!p.limited ? (
            <motion.div variants={rise} initial="hidden" animate="show" custom={3}>
              <StatsRow
                p={p}
                social={social ? sphere.data : undefined}
                stats={p.stats ?? null}
                onOpen={(k) =>
                  k === 'posts'
                    ? setTab('posts')
                    : k === 'friends' || k === 'mutual'
                      ? setTab('friends')
                      : onOpenList?.(k)
                }
                canOpen={!!onOpenList}
              />
            </motion.div>
          ) : null}

          {socials.length && !p.limited ? (
            <motion.div variants={rise} initial="hidden" animate="show" custom={4} className="mt-4">
              <SocialStrip p={p} socials={socials} side={sideOf} />
            </motion.div>
          ) : null}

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
              <span className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-slate-500 to-slate-700 text-white">
                <Lock className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-label text-text">
                  {p.privateAccount ? 'This account is private' : 'This profile is private'}
                </p>
                <p className="text-meta text-text-muted">
                  {p.privateAccount
                    ? `Follow ${first} to see their profile, statuses and posts.`
                    : `${first} shares their full profile only with some people.`}
                </p>
              </div>
            </div>
          ) : null}
        </div>

        {showModes ? (
          <div className="px-4 pb-4 sm:px-8">
            <IdentityToggle
              mode={mode}
              onChange={setMode}
              id={p.userId}
              looks={p.identity?.looks}
            />
            {p.isSelf && social ? (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <Button
                  size="sm"
                  variant={previewing ? 'primary' : 'secondary'}
                  onClick={() => setPreview((v) => !v)}
                  data-testid="social-preview"
                  aria-pressed={previewing}
                >
                  <Eye /> {previewing ? 'Exit visitor preview' : 'Preview as visitor'}
                </Button>
                {previewing ? (
                  <span className="text-meta text-text-muted" data-testid="social-preview-note">
                    This is what someone with no tie to you sees on your SocialSphere.
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        <div
          aria-hidden
          className="h-1 transition-all duration-700"
          style={{ background: look.bar }}
        />
        {!p.limited ? (
          <nav
            ref={tabsRef}
            className="relative flex scroll-mt-4 gap-1 overflow-x-auto border-t border-border px-3 sm:px-6 scroll-fade-x"
            role="tablist"
            aria-label="Profile sections"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  'relative flex shrink-0 items-center gap-2 px-4 py-3.5 text-label transition-colors [&>svg]:size-4',
                  tab === t.id ? 'text-text' : 'text-text-muted hover:text-text',
                )}
                data-testid={`profile-tab-${t.id}`}
              >
                {t.icon}
                {t.label}
                {tab === t.id ? (
                  <motion.span
                    layoutId={`profile-tab-${p.userId}`}
                    className="absolute inset-x-2 bottom-0 h-[3px] rounded-full bg-gradient-to-r from-accent to-accent-2"
                  />
                ) : null}
              </button>
            ))}
          </nav>
        ) : null}
      </motion.div>

      {p.isSelf && !asOthers && onEdit && tab !== 'qr' && !previewing ? (
        <StrengthCard p={p} onEdit={onEdit} />
      ) : null}

      {!p.limited ? (
        <AnimatePresence mode="wait">
          <motion.div
            key={`${mode}-${tab}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
            className="mt-4"
            data-testid={`profile-content-${mode}`}
          >
            {mode === 'career' && tab !== 'links' && tab !== 'qr' ? (
              <CareerSpace
                p={p}
                tab={(CAREER_ONLY.includes(tab) ? tab : 'overview') as CareerTab}
                onTab={(t) => setTab(t)}
                onEdit={p.isSelf ? onEdit : undefined}
                onMessage={canTalk ? onMessage : undefined}
              />
            ) : tab === 'overview' || (SOCIAL_TABS as readonly Tab[]).includes(tab) ? (
              <SocialSphereView
                p={p}
                tab={tab as SocialTab}
                onTab={(t) => setTab(t)}
                onOpenList={onOpenList}
                preview={previewing}
                sphere={sphere}
                streaks={streaks}
              />
            ) : tab === 'posts' ? (
              <ProfilePostsSection userId={p.userId} />
            ) : tab === 'qr' && qr ? (
              <div data-testid="profile-scan-profile">{scanProfile}</div>
            ) : tab === 'links' ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <SocialCard p={p} socials={socials} side={sideOf} />
                {previewing ? null : (
                  <div className="flex flex-col gap-4">
                    <ContactCard p={p} />
                  </div>
                )}
              </div>
            ) : null}
          </motion.div>
        </AnimatePresence>
      ) : null}

      <ImageLightbox
        src={viewing === 'cover' ? banner : viewing === 'photo' ? photo : null}
        title={
          viewing === 'cover'
            ? `${p.displayName}’s cover photo`
            : `${p.displayName}’s profile photo`
        }
        round={viewing === 'photo'}
        open={!!viewing}
        onOpenChange={(o) => !o && setViewing(null)}
      />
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

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

/** Bio under the name, Instagram style: three lines, then "more". */
function BioText({ text }: { text: string }) {
  const [open, setOpen] = React.useState(false);
  const long = text.length > 220 || text.split('\n').length > 3;
  return (
    <div className="mt-2 max-w-3xl">
      <p
        className={cn(
          'whitespace-pre-wrap text-label font-normal text-text',
          !open && long && 'line-clamp-3',
        )}
        data-testid="profile-bio"
      >
        {text}
      </p>
      {long ? (
        <button
          className="text-label text-text-muted hover:text-text"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'less' : '…more'}
        </button>
      ) : null}
    </div>
  );
}

/**
 * The profile photo as a 3D card: tilts toward the pointer, an animated gradient ring (status
 * colours when they have a status), mood badge that bobs, and the birthday badge on the day.
 */
function TiltPhoto({
  name,
  src,
  ring,
  mood,
  onClick,
  clickLabel,
  birthday,
  frame,
}: {
  /** Rewards locker frame (shown when there's no status ring). */
  frame?: string | null;
  name: string;
  src: string | null;
  ring: 'unseen' | 'seen' | 'none';
  mood: RichProfile['mood'];
  onClick?: () => void;
  clickLabel: string;
  birthday: boolean;
}) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [14, -14]), { stiffness: 200, damping: 18 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-14, 14]), { stiffness: 200, damping: 18 });
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const Tag = onClick ? 'button' : 'div';
  return (
    <div className="relative" style={{ perspective: 800 }}>
      <motion.div
        style={reduce ? undefined : { rotateX: rx, rotateY: ry, transformStyle: 'preserve-3d' }}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          mx.set((e.clientX - r.left) / r.width - 0.5);
          my.set((e.clientY - r.top) / r.height - 0.5);
        }}
        onPointerLeave={() => {
          mx.set(0);
          my.set(0);
        }}
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.15 }}
        className="relative"
      >
        <span
          aria-hidden
          className={cn(
            'absolute -inset-[3px] rounded-full',
            ring === 'none' ? 'opacity-90' : '',
            // Only a new status moves.
            !reduce && ring === 'unseen' && 'motion-safe:animate-[spin_7s_linear_infinite]',
          )}
          style={{
            background:
              ring === 'seen'
                ? 'conic-gradient(#9ca3af, #d1d5db, #9ca3af)'
                : ring === 'unseen'
                  ? 'conic-gradient(from 0deg, #f9ce34, #ee2a7b, #6228d7, #22c55e, #f9ce34)'
                  : (frame ?? 'transparent'),
            boxShadow:
              ring === 'unseen' ? '0 0 18px rgba(238,42,123,.35)' : '0 6px 20px rgba(0,0,0,.18)',
          }}
        />
        <Tag
          {...(Tag === 'button'
            ? { type: 'button' as const, onClick, 'aria-label': clickLabel }
            : {})}
          className="relative block rounded-full bg-surface p-[5px]"
          data-ring={ring}
          data-testid="profile-photo"
        >
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={name}
              className="size-24 rounded-full object-cover sm:size-32"
              style={{ transform: 'translateZ(30px)' }}
            />
          ) : (
            <span
              className="grid size-24 place-items-center rounded-full bg-gradient-to-br from-accent to-accent-2 text-[30px] font-semibold text-white sm:size-32 sm:text-[38px]"
              style={{ transform: 'translateZ(30px)' }}
            >
              {initials}
            </span>
          )}
        </Tag>
        {mood ? (
          <motion.span
            initial={{ scale: 0 }}
            animate={reduce ? { scale: 1 } : { scale: 1, y: [0, -4, 0] }}
            transition={{
              scale: { type: 'spring', stiffness: 300, damping: 14, delay: 0.4 },
              y: { duration: 2.4, repeat: Infinity, ease: 'easeInOut' },
            }}
            className="absolute bottom-0 end-0 flex size-9 items-center justify-center rounded-full border-2 border-surface bg-surface-raised text-[18px] shadow"
            title={mood.text ?? 'Mood'}
            data-testid="profile-mood"
          >
            {mood.emoji}
          </motion.span>
        ) : null}
      </motion.div>
      {birthday ? (
        <BirthdayBadge className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap" />
      ) : null}
    </div>
  );
}

/** Counts (Network: posts, followers, following, connections; work: experience at a glance). */
function StatsRow({
  p,
  social,
  stats,
  onOpen,
  canOpen,
}: {
  p: RichProfile;
  /** SocialSphere counts (followers, following, friends, mutual) on the social side. */
  social?: SocialSphere | null;
  stats: ProfileStats | null;
  onOpen: (k: 'posts' | 'friends' | 'mutual' | ProfilePeopleKind) => void;
  canOpen: boolean;
}) {
  const s = p.sections;
  const years = React.useMemo(() => {
    if (!s?.experience.length) return 0;
    const start = Math.min(...s.experience.map((e) => e.start.year));
    return Math.max(0, new Date().getFullYear() - start);
  }, [s]);
  const counts: { label: string; value: number; key: string }[] = social
    ? [
        { key: 'followers', label: 'Followers', value: social.followers },
        { key: 'following', label: 'Following', value: social.following },
        { key: 'friends', label: 'Friends', value: social.friends.count },
        social.isSelf
          ? { key: 'stories', label: 'Live stories', value: social.activeStories }
          : { key: 'mutual', label: 'Mutual friends', value: social.mutual.count },
      ]
    : stats
      ? [
          ...(isConnect() ? [] : [{ key: 'posts', label: 'Posts', value: stats.posts }]),
          { key: 'followers', label: 'Followers', value: stats.followers },
          { key: 'following', label: 'Following', value: stats.following },
          // Null: they keep their connections to themselves.
          ...(stats.connections === null
            ? []
            : [{ key: 'connections', label: 'Connections', value: stats.connections }]),
        ]
      : [
          { key: 'years', label: 'Years of experience', value: years },
          { key: 'skills', label: 'Skills', value: s?.skills.length ?? 0 },
          { key: 'certs', label: 'Certifications', value: s?.certifications.length ?? 0 },
          { key: 'langs', label: 'Languages', value: s?.languages.length ?? 0 },
        ];
  // Visitors aren't shown zeros, nor the mutual count twice (it has its own line above).
  const items = p.isSelf
    ? counts
    : counts.filter((i) => i.value && !(i.key === 'mutual' && p.mutualConnections));
  if (!items.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5" data-testid="profile-stats">
      {items.map((i) => {
        const opens =
          (!!stats || !!social) &&
          (['posts', 'friends', 'mutual'].includes(i.key) ||
            (canOpen && ['followers', 'following', 'connections'].includes(i.key)));
        return (
          <button
            type="button"
            disabled={!opens}
            onClick={() =>
              opens && onOpen(i.key as 'posts' | 'friends' | 'mutual' | ProfilePeopleKind)
            }
            aria-label={opens ? `${i.value} ${i.label}, open the list` : undefined}
            key={i.key}
            className="flex items-baseline gap-1 rounded-sm text-meta text-text-muted enabled:hover:text-accent enabled:hover:underline disabled:cursor-default"
            data-testid={`profile-stat-${i.key}`}
          >
            <span className="text-label font-semibold tabular-nums text-text">
              <CountUp value={i.value} />
            </span>
            <span>{i.label.toLowerCase()}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Round brand-coloured buttons for each social account (one tap opens it). */
function SocialStrip({
  socials,
  side,
}: {
  p: RichProfile;
  socials: SocialAccount[];
  side: 'career' | 'social';
}) {
  return (
    <ul
      className="flex flex-wrap gap-2"
      data-testid="profile-social-strip"
      aria-label={SIDE_LINKS[side].title}
    >
      {socials.map((s, i) => {
        const href = socialLink(s.network, s.value);
        const name = s.network === 'custom' && s.label ? s.label : SOCIAL_LABELS[s.network].label;
        const label = `${name}: ${s.value}${s.description ? ` (${s.description})` : ''}`;
        const icon = (
          <motion.span
            initial={{ opacity: 0, scale: 0.4, rotate: -20 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ delay: 0.35 + i * 0.05, type: 'spring', stiffness: 320, damping: 16 }}
            whileHover={{ y: -4, scale: 1.08 }}
            className="flex size-9 items-center justify-center rounded-full border border-border"
            style={{ background: socialTint(s.network) }}
          >
            <SocialIcon network={s.network} className="size-5" />
          </motion.span>
        );
        return (
          <li key={`${s.network}-${i}`}>
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                aria-label={label}
                title={label}
              >
                {icon}
              </a>
            ) : (
              <span title={label} aria-label={label}>
                {icon}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ContactCard({ p }: { p: RichProfile }) {
  const rows = [
    p.email ? { icon: <Mail />, label: 'Email', value: p.email, href: `mailto:${p.email}` } : null,
    p.phone ? { icon: <Phone />, label: 'Phone', value: p.phone, href: `tel:${p.phone}` } : null,
  ].filter(Boolean) as { icon: React.ReactNode; label: string; value: string; href: string }[];
  return (
    <SectionCard title="Contact" icon={<Mail />} tone="links" testId="profile-contact">
      {rows.length ? (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.label}>
              <a
                href={r.href}
                className="flex items-center gap-3 rounded-xl p-1.5 transition hover:bg-surface-raised"
              >
                <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent [&>svg]:size-4">
                  {r.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-meta text-text-muted">{r.label}</span>
                  <span className="block truncate text-label text-text">{r.value}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-meta text-text-subtle">
          {p.hidden.includes('contact') ? (
            <>
              <Lock className="mr-1 inline size-3.5" aria-hidden />
              {PROFILE_FIELD_LABELS.contact.label} are private
            </>
          ) : (
            'No contact details yet.'
          )}
        </p>
      )}
    </SectionCard>
  );
}

/** Every social account as a big tile (the Links tab). */
function SocialCard({
  p,
  socials,
  side,
}: {
  p: RichProfile;
  socials: SocialAccount[];
  side: 'career' | 'social';
}) {
  return (
    <SectionCard
      title={SIDE_LINKS[side].title}
      icon={<Images />}
      tone={side === 'career' ? 'links' : 'featured'}
      testId="profile-socials"
    >
      {socials.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {socials.map((s, i) => {
            const href = socialLink(s.network, s.value);
            const inner = (
              <>
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: socialTint(s.network as SocialNetwork) }}
                >
                  <SocialIcon network={s.network} className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-meta text-text-muted">
                    {s.network === 'custom' && s.label ? s.label : SOCIAL_LABELS[s.network].label}
                  </span>
                  <span className="block truncate text-label text-text">{s.value}</span>
                  {s.description ? (
                    <span className="block truncate text-meta text-text-subtle">
                      {s.description}
                    </span>
                  ) : null}
                </span>
              </>
            );
            return (
              <li key={`${s.network}-${i}`}>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="flex items-center gap-3 rounded-2xl border border-border p-2.5 transition hover:-translate-y-0.5 hover:border-accent hover:shadow-md"
                  >
                    {inner}
                  </a>
                ) : (
                  <div className="flex items-center gap-3 rounded-2xl border border-border p-2.5">
                    {inner}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-meta text-text-subtle">
          {p.hidden.includes('socials') ? (
            <>
              <Lock className="mr-1 inline size-3.5" aria-hidden />
              Social accounts are private
            </>
          ) : p.isSelf ? (
            SIDE_LINKS[side].empty
          ) : (
            'Nothing added here yet.'
          )}
        </p>
      )}
      {side === 'career' && p.sections?.websites.length ? (
        <ul className="mt-3 flex flex-col gap-1.5">
          {p.sections.websites.map((w) => (
            <li key={w.url}>
              <a
                href={w.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="flex items-center gap-2 truncate text-label font-normal text-accent hover:underline"
              >
                <Globe2 className="size-4 shrink-0" />
                {w.label ? `${w.label} · ` : ''}
                {host(w.url)}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </SectionCard>
  );
}

/** Your own profile: how complete it is, with one-tap fixes (LinkedIn's profile strength). */
function StrengthCard({ p, onEdit }: { p: RichProfile; onEdit: (tab?: StrengthTab) => void }) {
  const { score, missing } = profileStrength(p);
  if (score >= 100) return null;
  const level =
    score >= 85 ? 'All-star' : score >= 60 ? 'Advanced' : score >= 35 ? 'Intermediate' : 'Beginner';
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3 }}
      className="mt-4 flex flex-col gap-3 rounded-3xl border border-border bg-surface p-5 shadow-sm sm:flex-row sm:items-center"
      data-testid="profile-strength"
    >
      <div className="relative grid size-20 shrink-0 place-items-center">
        <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
          <circle
            cx="18"
            cy="18"
            r="15.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            className="text-surface-sunken"
          />
          <motion.circle
            cx="18"
            cy="18"
            r="15.5"
            fill="none"
            stroke="url(#strength)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={97.4}
            initial={{ strokeDashoffset: 97.4 }}
            animate={{ strokeDashoffset: 97.4 * (1 - score / 100) }}
            transition={{ duration: 1.2, ease: 'easeOut' }}
          />
          <defs>
            <linearGradient id="strength" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#22c55e" />
              <stop offset="100%" stopColor="#f5b700" />
            </linearGradient>
          </defs>
        </svg>
        <span className="font-display text-h3 font-bold text-text">{score}%</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">
          Profile strength: <span className="font-semibold text-accent">{level}</span>
        </p>
        <p className="text-meta text-text-muted">
          Complete profiles get more visits, follows and connections.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {missing.slice(0, 5).map((m) => (
            <button
              key={m.label}
              onClick={() => onEdit(m.tab)}
              className="flex items-center gap-1 rounded-full border border-dashed border-border-strong px-3 py-1 text-meta text-text transition hover:border-accent hover:text-accent"
            >
              <UserPlus className="size-3" aria-hidden /> {m.label}
            </button>
          ))}
        </div>
      </div>
      <Check className="hidden" aria-hidden />
    </motion.section>
  );
}
