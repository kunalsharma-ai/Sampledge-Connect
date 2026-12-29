'use client';
import * as React from 'react';
import {
  BadgeCheck,
  BriefcaseBusiness,
  Camera,
  Eye,
  GraduationCap,
  Heart,
  Languages,
  Lock,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  QrCode,
  Sparkles,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import {
  PROFILE_PEOPLE_KINDS,
  type MonthYear,
  type ProfilePeopleKind,
  type RichProfile,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { MutualButton } from '../network/person-card';
import { ImageLightbox, ProfileCover } from '../profile/profile-cover';
import { BioText, StatsRow } from '../profile/profile-header';
import { ShareProfileDialog } from '../profile/share-profile';
import type { NetworkInfo } from '../profile/profile-network';
import { profileStrength, type StrengthTab } from '../profile/profile-strength';

const monthYear = (d: MonthYear) =>
  d.month
    ? new Date(Date.UTC(d.year, d.month - 1, 1)).toLocaleDateString(undefined, {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : String(d.year);

/** One part of the profile. Your own empty part says what belongs there; others never see it. */
function Part({
  title,
  icon: Icon,
  tab,
  onEdit,
  empty,
  children,
}: {
  title: string;
  icon: LucideIcon;
  tab: StrengthTab;
  onEdit?: (tab: StrengthTab) => void;
  /** What to add, shown on your own profile while there is nothing. */
  empty: string;
  children: React.ReactNode;
}) {
  if (!children && !onEdit) return null;
  return (
    <section
      aria-label={title}
      data-testid={`profile-part-${title.toLowerCase().replace(/\W+/g, '-')}`}
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
    >
      <header className="flex items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <Icon className="size-4" aria-hidden />
        </span>
        <h3 className="min-w-0 flex-1 text-body font-semibold text-text">{title}</h3>
        {onEdit ? (
          <Button
            size="icon-sm"
            variant="ghost"
            className="rounded-full"
            aria-label={`${children ? 'Edit' : 'Add'}: ${title}`}
            onClick={() => onEdit(tab)}
          >
            {children ? <Pencil /> : <Plus />}
          </Button>
        ) : null}
      </header>
      <div className="mt-3">
        {children || <p className="text-label font-normal text-text-subtle">{empty}</p>}
      </div>
    </section>
  );
}

const Chips = ({ items, strong = [] }: { items: string[]; strong?: string[] }) => (
  <ul className="flex flex-wrap gap-1.5">
    {items.map((x) => (
      <li
        key={x}
        className={cn(
          'max-w-full truncate rounded-full border px-3 py-1 text-meta',
          strong.includes(x)
            ? 'border-accent/30 bg-accent-soft font-medium text-text'
            : 'border-border bg-surface-raised text-text-muted',
        )}
      >
        {x}
      </li>
    ))}
  </ul>
);

/** Jobs and schools: a thin line down the side joins them, newest first. */
function Steps({
  items,
}: {
  items: { id: string; title: string; place: string; time: string; text: string | null }[];
}) {
  return (
    <ol className="flex flex-col">
      {items.map((x, i) => (
        <li key={x.id} className="relative ps-6 [&:not(:last-child)]:pb-5">
          <span
            aria-hidden
            className="absolute start-0 top-1.5 size-2.5 rounded-full border-2 border-accent bg-surface"
          />
          {i < items.length - 1 ? (
            <span aria-hidden className="absolute bottom-0 start-[4px] top-5 w-px bg-border" />
          ) : null}
          <p className="break-words text-label font-semibold text-text">{x.title}</p>
          {x.place ? (
            <p className="break-words text-label font-normal text-text-muted">{x.place}</p>
          ) : null}
          {x.time ? <p className="text-meta text-text-subtle">{x.time}</p> : null}
          {x.text ? (
            <p className="mt-1.5 whitespace-pre-wrap break-words text-label font-normal text-text-muted">
              {x.text}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

type TabId = 'overview' | 'experience' | 'education' | 'skills' | 'interests' | 'achievements';
const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'experience', label: 'Experience' },
  { id: 'education', label: 'Education' },
  { id: 'skills', label: 'Skills' },
  { id: 'interests', label: 'Interests' },
  { id: 'achievements', label: 'Achievements' },
];
const PEOPLE: readonly ProfilePeopleKind[] = PROFILE_PEOPLE_KINDS;

/**
 * A profile in SampConnect as members see it (docs/panel-network.md → Profile): cover, photo,
 * who they are and their counts on top, then one page per kind of thing. The data and the editor are the same as everywhere else.
 */
export function ConnectProfile({
  p,
  net,
  onEdit,
  onEditCover,
  onMessage,
  onOpenList,
  onPreview,
  actions,
  onUnblock,
  compact,
  preview,
}: {
  p: RichProfile;
  net: NetworkInfo | null;
  onEdit?: (tab?: StrengthTab) => void;
  onEditCover?: () => void;
  onMessage?: () => void;
  onOpenList?: (kind: ProfilePeopleKind) => void;
  /** Your own profile with somebody else's eyes. */
  onPreview?: () => void;
  actions?: React.ReactNode;
  onUnblock?: () => void;
  compact?: boolean;
  preview?: boolean;
}) {
  const [viewing, setViewing] = React.useState<'cover' | 'photo' | null>(null);
  const [sharing, setSharing] = React.useState(false);
  const [picked, setPicked] = React.useState<TabId>('overview');
  const mine = p.isSelf && !preview;
  const edit = mine && onEdit ? onEdit : undefined;
  const s = p.sections;
  // Photos chosen for one side of an older profile still show.
  const old = p.identity;
  const oldCover = p.bannerUrl ? null : (old?.banners?.career ?? old?.banners?.social ?? null);
  const cover = avatarUrl(p.bannerUrl ?? oldCover?.url ?? null);
  const photo = avatarUrl(p.avatarUrl ?? old?.photos.career ?? old?.photos.social ?? null);
  const job = s.experience.find((e) => !e.end) ?? s.experience[0];
  const line = p.headline || [job?.title, job?.company].filter(Boolean).join(' at ');
  const place = p.location || [s.place?.city, s.place?.country].filter(Boolean).join(', ');
  const about = p.bio || s.careerSummary;
  const strength = mine ? profileStrength(p) : null;
  const skills = [...new Set([...s.topSkills, ...s.skills])];
  const nothing = !mine && !p.limited && !s.experience.length && !s.education.length;
  const bare =
    nothing &&
    ![skills, s.interests, s.languages, s.awards, s.certifications].some((x) => x.length);
  const experience = (
    <Part
      title="Experience"
      icon={BriefcaseBusiness}
      tab="work"
      onEdit={edit}
      empty="Where you work, or worked before."
    >
      {s.experience.length ? (
        <Steps
          items={s.experience.map((e) => ({
            id: e.id,
            title: e.title,
            place: [e.company, e.location].filter(Boolean).join(' · '),
            time: `${monthYear(e.start)} to ${e.end ? monthYear(e.end) : 'now'}`,
            text: e.description,
          }))}
        />
      ) : null}
    </Part>
  );
  const education = (
    <Part
      title="Education"
      icon={GraduationCap}
      tab="education"
      onEdit={edit}
      empty="Your school, college or courses."
    >
      {s.education.length ? (
        <Steps
          items={s.education.map((e) => ({
            id: e.id,
            title: e.school,
            place: [e.degree, e.field].filter(Boolean).join(', '),
            time: [e.startYear, e.endYear].filter(Boolean).join(' to '),
            text: e.description,
          }))}
        />
      ) : null}
    </Part>
  );
  const interests = (
    <Part
      title="Interests"
      icon={Heart}
      tab="more"
      onEdit={edit}
      empty="What do you enjoy? People with the same interests are suggested to you."
    >
      {s.interests.length ? <Chips items={s.interests} /> : null}
    </Part>
  );
  const skillsPart = (
    <Part title="Skills" icon={Sparkles} tab="more" onEdit={edit} empty="What are you good at?">
      {skills.length ? <Chips items={skills} strong={s.topSkills} /> : null}
    </Part>
  );
  const languages = (
    <Part
      title="Languages"
      icon={Languages}
      tab="more"
      onEdit={edit}
      empty="Which languages do you speak?"
    >
      {s.languages.length ? <Chips items={s.languages.map((l) => l.name)} /> : null}
    </Part>
  );
  const awards = (
    <Part
      title="Awards and certificates"
      icon={Trophy}
      tab="career"
      onEdit={edit}
      empty="Awards, certificates and courses you are proud of."
    >
      {s.awards.length || s.certifications.length ? (
        <ul className="flex flex-col gap-2.5">
          {[
            ...s.awards.map((a) => ({ id: a.id, name: a.title, by: a.issuer })),
            ...s.certifications.map((c) => ({ id: c.id, name: c.name, by: c.issuer })),
          ].map((x) => (
            <li key={x.id} className="break-words text-label font-normal text-text">
              {x.name}
              {x.by ? <span className="text-text-muted"> · {x.by}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </Part>
  );
  // One page per kind of thing, and none that is empty (your own say what belongs there).
  const has = {
    overview: true,
    experience: !!edit || !!s.experience.length,
    education: !!edit || !!s.education.length,
    skills: !!edit || !!skills.length || !!s.languages.length,
    interests: !!edit || !!s.interests.length,
    achievements: !!edit || !!s.awards.length || !!s.certifications.length,
  } satisfies Record<TabId, boolean>;
  const tabs = TABS.filter((t) => has[t.id]);
  const tab = has[picked] ? picked : 'overview';
  const parts: Record<TabId, React.ReactNode> = {
    overview: (
      <>
        {s.experience.length ? experience : null}
        {interests}
        {skillsPart}
        {s.experience.length ? null : education}
      </>
    ),
    experience,
    education,
    skills: (
      <>
        {skillsPart}
        {languages}
      </>
    ),
    interests,
    achievements: awards,
  };
  const initials = p.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <article
      data-testid="connect-profile-page"
      className={cn(
        'mx-auto w-full max-w-5xl',
        compact ? 'p-1 sm:p-2' : 'p-3 pb-24 sm:p-6 md:pb-8',
      )}
    >
      <div
        data-testid="profile-hero"
        className="overflow-hidden rounded-3xl border border-border bg-surface shadow-md"
      >
        <ProfileCover
          url={cover}
          framing={oldCover?.framing ?? p.bannerFraming}
          seed={p.displayName + p.userId}
          rounded={false}
          className="sm:aspect-[4/1]"
          onOpen={cover ? () => setViewing('cover') : undefined}
        >
          {mine && onEditCover ? (
            <button
              type="button"
              onClick={onEditCover}
              data-testid="cover-edit"
              className="absolute end-3 top-3 flex min-h-9 items-center gap-1.5 rounded-full bg-black/50 px-3.5 text-meta font-medium text-white backdrop-blur hover:bg-black/65"
            >
              <Camera className="size-4" aria-hidden /> {cover ? 'Edit cover' : 'Add cover'}
            </button>
          ) : null}
        </ProfileCover>
        <div className="px-4 pb-5 sm:px-7 sm:pb-6">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
            <div className="relative -mt-12 shrink-0 sm:-mt-16">
              <button
                type="button"
                data-testid="profile-photo"
                disabled={!photo}
                aria-label={photo ? 'View profile photo' : `${p.displayName}, no photo yet`}
                onClick={() => setViewing('photo')}
                className="block rounded-full bg-surface p-1 shadow-md disabled:cursor-default"
              >
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photo}
                    alt=""
                    className="size-24 rounded-full object-cover sm:size-32"
                  />
                ) : (
                  <span className="grid size-24 place-items-center rounded-full bg-gradient-to-br from-accent to-accent-2 font-display text-[30px] font-bold text-white sm:size-32 sm:text-[40px]">
                    {initials}
                  </span>
                )}
              </button>
              {edit ? (
                <button
                  type="button"
                  aria-label="Change your photo"
                  onClick={() => edit('photos')}
                  className="absolute bottom-0.5 end-0.5 grid size-9 place-items-center rounded-full border-2 border-surface bg-accent text-accent-fg sm:bottom-2 sm:end-1"
                >
                  <Camera className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>
            <div className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2 pt-3">
              {onMessage && !preview && !p.isSelf && !p.blockedByMe && p.isConnection ? (
                <Button onClick={onMessage} data-testid="profile-message">
                  <MessageCircle /> Message
                </Button>
              ) : null}
              {preview ? null : net?.actions}
              {edit ? (
                <Button onClick={() => edit()} data-testid="profile-edit">
                  <Pencil /> Edit profile
                </Button>
              ) : null}
              {mine && p.handle ? (
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label="Share your profile"
                  title="Share your profile"
                  onClick={() => setSharing(true)}
                  data-testid="profile-share"
                >
                  <QrCode />
                </Button>
              ) : null}
              {mine && onPreview ? (
                <Button variant="secondary" onClick={onPreview} data-testid="profile-preview">
                  <Eye /> <span className="hidden sm:inline">View as others</span>
                  <span className="sm:hidden">Preview</span>
                </Button>
              ) : null}
              {preview ? null : actions}
            </div>
          </div>
          <h2 className="mt-3 flex flex-wrap items-center gap-2 break-words font-display text-h2 leading-tight text-text">
            {p.displayName}
            {p.isConnection && !p.isSelf ? (
              <BadgeCheck className="size-5 text-accent" aria-label="Connected" />
            ) : null}
          </h2>
          {p.handle ? (
            <p className="truncate text-label font-normal text-text-subtle">@{p.handle}</p>
          ) : null}
          {line ? (
            <p
              data-testid="profile-headline"
              className="mt-1 max-w-3xl break-words text-body text-text"
            >
              {line}
            </p>
          ) : edit ? (
            <button
              type="button"
              onClick={() => edit('basics')}
              className="mt-1 text-label font-normal text-accent hover:underline"
            >
              Add a headline
            </button>
          ) : null}
          {about ? <BioText text={about} /> : null}
          <ul className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-label font-normal text-text-muted">
            {place ? (
              <li className="flex items-center gap-1.5">
                <MapPin className="size-4 text-text-subtle" aria-hidden /> {place}
              </li>
            ) : null}
            {s.industry ? (
              <li className="flex items-center gap-1.5">
                <BriefcaseBusiness className="size-4 text-text-subtle" aria-hidden /> {s.industry}
              </li>
            ) : null}
            {p.mutualConnections && !p.isSelf && !preview ? (
              <li>
                <MutualButton person={p} count={p.mutualConnections} />
              </li>
            ) : null}
          </ul>
          {p.limited || p.blockedByMe ? null : (
            <StatsRow
              p={p}
              stats={p.stats ?? null}
              canOpen={!!onOpenList && !preview}
              onOpen={(k) =>
                PEOPLE.includes(k as ProfilePeopleKind) && onOpenList?.(k as ProfilePeopleKind)
              }
            />
          )}
          {p.blockedByMe ? (
            <div
              data-testid="profile-blocked"
              className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-danger/10 p-4"
            >
              <p className="min-w-0 flex-1 text-label font-normal text-text">
                You blocked {p.displayName}. You don’t see each other here.
              </p>
              {onUnblock ? (
                <Button size="sm" variant="secondary" onClick={onUnblock}>
                  Unblock
                </Button>
              ) : null}
            </div>
          ) : p.limited ? (
            <p className="mt-4 flex items-center gap-2.5 rounded-2xl bg-surface-raised p-4 text-label font-normal text-text-muted">
              <Lock className="size-4 shrink-0" aria-hidden /> Only some people see the rest of this
              profile.
            </p>
          ) : null}
        </div>
        {p.limited || p.blockedByMe || tabs.length < 2 ? null : (
          <div
            role="tablist"
            aria-label="Profile"
            className="flex gap-1 overflow-x-auto border-t border-border px-2 scroll-fade-x sm:px-5"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                data-testid={`profile-tab-${t.id}`}
                onClick={() => setPicked(t.id)}
                className={cn(
                  'relative min-h-12 shrink-0 px-3.5 text-label transition-colors',
                  tab === t.id
                    ? 'text-text after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-full after:bg-gradient-to-r after:from-accent after:to-accent-2'
                    : 'font-normal text-text-muted hover:text-text',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {strength && strength.score < 100 && edit ? (
        <section
          aria-label="Complete your profile"
          className="mt-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
        >
          <div className="flex items-center gap-4">
            <p className="min-w-0 flex-1 text-label text-text">
              Your profile is {strength.score}% complete.{' '}
              <span className="font-normal text-text-muted">
                Interests and skills bring better suggestions.
              </span>
            </p>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
            <div
              className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2"
              style={{ width: `${strength.score}%` }}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {strength.missing
              .filter((m) => m.tab !== 'social' && m.tab !== 'modes')
              .slice(0, 3)
              .map((m) => (
                <Button key={m.label} size="sm" variant="secondary" onClick={() => edit(m.tab)}>
                  <Plus /> {m.label}
                </Button>
              ))}
          </div>
        </section>
      ) : null}

      {p.limited || p.blockedByMe ? null : bare ? (
        <p className="mt-4 rounded-2xl border border-dashed border-border px-4 py-10 text-center text-label font-normal text-text-muted">
          {p.displayName.split(' ')[0]} has not added more to this profile yet.
        </p>
      ) : (
        <div
          role="tabpanel"
          aria-label={tabs.find((t) => t.id === tab)?.label}
          className="mt-4 grid items-start gap-4 lg:grid-cols-2"
          data-testid={`profile-panel-${tab}`}
        >
          {parts[tab]}
        </div>
      )}
      {sharing && p.handle ? (
        <ShareProfileDialog
          mine
          person={{ displayName: p.displayName, handle: p.handle }}
          onClose={() => setSharing(false)}
        />
      ) : null}
      <ImageLightbox
        src={viewing === 'cover' ? cover : viewing === 'photo' ? photo : null}
        title={`${p.displayName}, ${viewing === 'cover' ? 'cover' : 'profile'} photo`}
        round={viewing === 'photo'}
        open={!!viewing}
        onOpenChange={(o) => !o && setViewing(null)}
      />
    </article>
  );
}
