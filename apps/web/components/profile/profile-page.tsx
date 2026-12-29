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
  UserCheck,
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
  Settings,
  ShieldCheck,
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
  type RichProfile,
  type SocialAccount,
  type SocialNetwork,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Skeleton, cn, useTheme, useToast } from '@sampledge/ui';
import { BlueTick } from './blue-tick';
import { CompletionCard } from './completion';
import { BirthdayPage } from '../celebrations/birthday-page';
import { BirthdayBadge } from '../celebrations/effects';
import { avatarUrl } from '@/components/workspace/helpers';
import { ClosedNote, ConnectProfile, MyPortrait } from '../connect/profile';
import { AboutCards } from './about-cards';
import { CoverButton, IdentityCard, Portrait, ProfileLayout, Shortcuts } from './identity-card';
import type { EditProfile } from './profile-viewer';
import { ProfilePostsSection } from '@/components/posts/feed-screen';
import { birthdayText } from '@/lib/profile';
import { BioText, StatsRow } from './profile-header';
import { ProfileBadges, SectionCard } from './profile-sections-view';
import { ImageLightbox, ProfileCover } from './profile-cover';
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
import { MutualButton } from '../network/person-card';
import { AccountStatusCard } from '../safety/account-status';

export { bannerGradient } from './profile-cover';

const DEGREE_LABEL = { 1: '1st', 2: '2nd', 3: '3rd' } as const;

export type ProfileTab =
  | 'about'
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
const tabOf = (t: Tab): Tab => (t === 'achievements' ? 'streaks' : t === 'links' ? 'about' : t);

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
  onPreview,
  onSettings,
}: {
  profile: RichProfile | null;
  /** Your own profile: open it with somebody else's eyes. */
  onPreview?: () => void;
  onSettings?: () => void;
  /** Your own profile with somebody else's eyes (privacy settings): nothing to press. */
  preview?: boolean;
  /** Your own profile: your Scan Profile (QR code, studio, sharing, insights) as a tab. */
  scanProfile?: React.ReactNode;
  /** Open on this tab (e.g. 'qr' from a Share link). */
  initialTab?: ProfileTab;
  /** The counts open the followers / following / connections lists. */
  onOpenList?: (kind: ProfilePeopleKind) => void;
  onEdit?: EditProfile;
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
      <div className="grid gap-4 p-4 lg:grid-cols-[312px_1fr]" aria-busy>
        <Skeleton className="h-72 w-full rounded-3xl" />
        <Skeleton className="h-72 w-full rounded-3xl" />
      </div>
    );
  return (
    <NetworkBits
      userId={profile.userId}
      enabled={!!profile.handle && !profile.blockedByMe && !preview}
    >
      {(net) =>
        isConnect() ? (
          <ConnectProfile
            p={profile}
            net={net}
            onEdit={onEdit}
            onEditCover={onEditCover}
            onMessage={onMessage}
            onOpenList={onOpenList}
            onPreview={onPreview}
            onSettings={onSettings}
            actions={actions}
            onUnblock={onUnblock}
            compact={compact}
            preview={preview}
          />
        ) : (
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
            onPreview={onPreview}
            onSettings={onSettings}
          />
        )
      }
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
  onPreview,
  onSettings,
}: {
  p: RichProfile;
  preview?: boolean;
  onPreview?: () => void;
  onSettings?: () => void;
  scanProfile?: React.ReactNode;
  initialTab?: ProfileTab;
  onOpenList?: (kind: ProfilePeopleKind) => void;
  net: NetworkInfo | null;
  onEdit?: EditProfile;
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
    initialTab === 'qr' && !qr ? 'about' : tabOf(initialTab ?? 'about'),
  );
  const setTab: React.Dispatch<React.SetStateAction<Tab>> = (v) =>
    setTabRaw((t) => tabOf(typeof v === 'function' ? v(t) : v));
  React.useEffect(() => {
    if (initialTab) setTabRaw(initialTab === 'qr' && !qr ? 'about' : tabOf(initialTab));
  }, [initialTab, qr]);
  const [mode, setModeRaw] = useProfileMode(p);
  const showModes = !p.limited && !p.blockedByMe;
  const social = mode === 'social';
  // "Preview as visitor": your SocialSphere as someone with no tie to you sees it.
  const [preview, setPreview] = React.useState(false);
  const previewing = preview && !!p.isSelf && social;
  const mine = p.isSelf && !asOthers;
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
    setTab((t) => ((m === 'career' ? SOCIAL_ONLY : CAREER_ONLY).includes(t) ? 'about' : t));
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
  const statuses = net?.statuses ?? [];
  const showPosts = !isConnect() && !asOthers && !!p.handle && !p.blockedByMe && !p.limited;
  const s = p.sections;
  const job = s?.experience.find((e) => !e.end);
  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = !social
    ? [
        { id: 'about', label: 'About', icon: <User /> },
        { id: 'overview', label: 'Career', icon: <Briefcase /> },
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
        ...(qr ? [{ id: 'qr' as const, label: 'Scan Profile', icon: <QrCode /> }] : []),
      ]
    : [
        ...(previewing ? [] : [{ id: 'about' as const, label: 'About', icon: <User /> }]),
        { id: 'overview', label: 'Overview', icon: <LayoutGrid /> },
        ...(showPosts ? [{ id: 'posts' as const, label: 'Posts', icon: <LayoutGrid /> }] : []),
        ...SOCIAL_TABS.map((id) => ({ id, ...SOCIAL_TAB_META[id] })),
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

  const place = facts.filter((f) => f.key !== 'joined' || !p.isSelf);
  const face = {
    name: p.displayName,
    src: photo,
    ring: statuses.length
      ? statuses.some((x) => !x.viewedByMe)
        ? ('unseen' as const)
        : ('seen' as const)
      : ('none' as const),
    frame: frameGradient(streaks?.frame),
    onOpen:
      statuses.length && onOpenStatus
        ? onOpenStatus
        : photo
          ? () => setViewing('photo')
          : undefined,
    openLabel: statuses.length && onOpenStatus ? `View ${first}’s status` : 'View profile photo',
    badge:
      days === 0 ? (
        <BirthdayBadge className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap" />
      ) : null,
  };
  return (
    <ProfileLayout
      compact={compact}
      testId="profile-page"
      data-mode={mode}
      aria-label={`${p.displayName}, profile`}
      {...(showModes ? look.attrs : {})}
      card={
        <IdentityCard
          cover={{
            url: banner,
            framing: bannerFraming,
            seed: p.displayName + p.userId,
            onOpen: banner ? () => setViewing('cover') : undefined,
          }}
          coverActions={
            mine && onEditCover ? (
              <CoverButton
                label={banner ? 'Edit cover' : 'Add a cover'}
                onClick={onEditCover}
                data-testid="cover-edit"
              >
                <Camera aria-hidden />
              </CoverButton>
            ) : null
          }
          portrait={
            mine && onEdit ? (
              <MyPortrait {...face} onChange={() => onEdit('photos')} />
            ) : (
              <Portrait {...face} mood={p.mood} />
            )
          }
          name={
            <>
              {p.displayName}
              <BlueTick userId={p.userId} />
              {p.isConnection && !p.isSelf ? (
                <UserCheck
                  className="ms-1.5 inline size-[18px] align-[-3px] text-accent"
                  aria-label="Connected"
                />
              ) : null}{' '}
              <FlairChip id={streaks?.flair} />
            </>
          }
          under={
            <>
              {p.handle ? (
                <button
                  type="button"
                  className="truncate hover:text-accent"
                  onClick={() => copy(`@${p.handle}`, 'Connect ID')}
                  title="Copy Connect ID"
                >
                  @{p.handle}
                </button>
              ) : null}
              {p.pronouns ? <span>{p.pronouns}</span> : null}
              {p.degree ? (
                <span data-testid="profile-degree" className="font-semibold text-accent">
                  {DEGREE_LABEL[p.degree]}
                </span>
              ) : null}
              {net?.followsYou ? (
                <span className="rounded-full bg-surface-raised px-2 py-0.5">Follows you</span>
              ) : null}
              <ProfileBadges p={p} />
              {p.mood ? (
                <span data-testid="profile-mood-chip">
                  {p.mood.emoji} {p.mood.text ?? ''}
                </span>
              ) : null}
            </>
          }
          headline={
            p.headline ? (
              <p
                className="break-words text-label font-normal text-text"
                data-testid="profile-headline"
              >
                {p.headline}
              </p>
            ) : mine && onEdit ? (
              <button
                type="button"
                onClick={() => onEdit('basics')}
                className="text-label font-normal text-accent hover:underline"
              >
                Say who you are in one line
              </button>
            ) : null
          }
          about={p.bio && !p.limited ? <BioText text={p.bio} /> : null}
          facts={p.limited ? [] : place}
          counts={
            p.limited ? null : (
              <StatsRow
                p={p}
                social={social ? sphere.data : undefined}
                stats={p.stats ?? null}
                onOpen={(k) =>
                  k === 'posts'
                    ? (setMode('social'), setTab('posts'))
                    : k === 'friends' || k === 'mutual'
                      ? setTab('friends')
                      : onOpenList?.(k)
                }
                canOpen={!!onOpenList}
              />
            )
          }
          buttons={
            asOthers ? null : (
              <>
                {days === 0 && !p.isSelf ? (
                  <Button onClick={() => setCelebrating(true)} data-testid="profile-celebrate">
                    🎉 Celebrate
                  </Button>
                ) : null}
                {onMessage && canTalk ? (
                  <Button onClick={onMessage} data-testid="profile-message">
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
                {onEdit && mine ? (
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={() => onEdit()}
                    data-testid="profile-edit"
                  >
                    <Pencil /> Edit profile
                  </Button>
                ) : null}
                {actions}
              </>
            )
          }
          shortcuts={
            mine && onEdit ? (
              <Shortcuts
                items={[
                  ...(onPreview
                    ? [{ id: 'preview', label: 'Preview', icon: <Eye />, onClick: onPreview }]
                    : []),
                  {
                    id: 'privacy',
                    label: 'Privacy',
                    icon: <ShieldCheck />,
                    onClick: () => onEdit('privacy'),
                  },
                  ...(onSettings
                    ? [
                        {
                          id: 'settings',
                          label: 'Settings',
                          icon: <Settings />,
                          onClick: onSettings,
                        },
                      ]
                    : []),
                  ...(qr || onShareProfile
                    ? [
                        {
                          id: 'share-qr',
                          label: 'Share',
                          icon: <QrCode />,
                          onClick: qr ? showQr : onShareProfile!,
                        },
                      ]
                    : []),
                ]}
              />
            ) : null
          }
        >
          {p.mutualConnections && !p.isSelf && !asOthers ? (
            <p
              className="mt-3 text-meta text-text-muted @4xl:text-center"
              data-testid="profile-mutual"
            >
              <MutualButton person={p} count={p.mutualConnections} />
            </p>
          ) : null}
          {modeLink ? (
            <a
              href={modeLink.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex max-w-full items-center justify-center gap-1.5 rounded-full px-3 py-2 text-meta font-semibold transition hover:brightness-110"
              style={{ background: look.gradient, color: look.ink }}
              data-testid="profile-mode-link"
            >
              <Link2 className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{modeLink.label || companyHost(modeLink.url)}</span>
            </a>
          ) : null}
          {socials.length && !p.limited ? (
            <div className="mt-3 @4xl:[&_ul]:justify-center">
              <SocialStrip socials={socials} side={sideOf} />
            </div>
          ) : null}
          <AccountStatusCard userId={p.userId} className="mt-3" />
          {!p.limited ? <StatusAvatarCard userId={p.userId} className="mt-3 w-fit" /> : null}
          <ClosedNote p={p} onUnblock={onUnblock} />
        </IdentityCard>
      }
    >
      {mine && onEdit && tab !== 'qr' && !previewing ? <CompletionCard /> : null}
      {showModes ? (
        <IdentityToggle mode={mode} onChange={setMode} id={p.userId} looks={p.identity?.looks} />
      ) : null}
      {!p.limited ? (
        <nav
          ref={tabsRef}
          className="flex scroll-mt-4 gap-1 overflow-x-auto scroll-fade-x"
          role="tablist"
          aria-label="Profile sections"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-meta transition-colors [&>svg]:size-4',
                tab === t.id
                  ? 'bg-accent-soft font-semibold text-text [&>svg]:text-accent'
                  : 'text-text-muted hover:bg-surface hover:text-text',
              )}
              data-testid={`profile-tab-${t.id}`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
          {mine && social ? (
            <button
              type="button"
              onClick={() => (setPreview((v) => !v), setTab('overview'))}
              data-testid="social-preview"
              aria-pressed={previewing}
              className="ms-auto flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border px-3.5 text-meta text-text-muted hover:text-text"
            >
              <Eye className="size-4" aria-hidden />
              {previewing ? 'Exit visitor view' : 'As a visitor'}
            </button>
          ) : null}
        </nav>
      ) : null}
      {previewing ? (
        <p className="text-meta text-text-muted" data-testid="social-preview-note">
          This is what someone with no tie to you sees on your SocialSphere.
        </p>
      ) : null}
      {!p.limited ? (
        <AnimatePresence mode="wait">
          <motion.div
            key={`${mode}-${tab}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
            data-testid={`profile-content-${mode}`}
          >
            {tab === 'about' ? (
              <AboutCards p={p} onEdit={mine ? onEdit : undefined} />
            ) : mode === 'career' && tab !== 'qr' ? (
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
    </ProfileLayout>
  );
}

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

/** Round brand-coloured buttons for each social account (one tap opens it). */
function SocialStrip({ socials, side }: { socials: SocialAccount[]; side: 'career' | 'social' }) {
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
