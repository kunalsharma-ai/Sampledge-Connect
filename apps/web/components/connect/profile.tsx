'use client';
import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  BriefcaseBusiness,
  Camera,
  Eye,
  Lock,
  MapPin,
  MessageCircle,
  Pencil,
  QrCode,
  Settings,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  PROFILE_PEOPLE_KINDS,
  countryByCode,
  completionPercent,
  type ProfilePeopleKind,
  type RichProfile,
} from '@sampledge/contracts';
import { Button } from '@sampledge/ui';
import { avatarUrl } from '@/components/workspace/helpers';
import { MutualButton } from '../network/person-card';
import { AboutCards } from '../profile/about-cards';
import { BlueTick } from '../profile/blue-tick';
import { CompletionCard, useCompletion } from '../profile/completion';
import {
  CoverButton,
  IdentityCard,
  Portrait,
  ProfileLayout,
  Shortcuts,
} from '../profile/identity-card';
import { ImageLightbox } from '../profile/profile-cover';
import { BioText, StatsRow } from '../profile/profile-header';
import type { NetworkInfo } from '../profile/profile-network';
import { useProfileViewer, type EditProfile } from '../profile/profile-viewer';
import { ShareProfileDialog } from '../profile/share-profile';
import { AttributeTags, StatusBadge, badgeRing } from '../profile/status-badge';

/** Its artwork loads with it, not with the app. */
const AvatarShowcase = dynamic(() => import('../avatar/gallery').then((m) => m.AvatarShowcase), {
  ssr: false,
});

const PEOPLE: readonly ProfilePeopleKind[] = PROFILE_PEOPLE_KINDS;

/** Your own card shows how much of the profile is done, around the photo. */
export function MyPortrait(props: Omit<React.ComponentProps<typeof Portrait>, 'percent'>) {
  const { data } = useCompletion();
  return (
    <Portrait {...props} percent={data?.parts.length ? completionPercent(data.parts) : null} />
  );
}

/** The profile of a member in a panel (docs/profiles.md → The page). */
export function ConnectProfile({
  p,
  net,
  onEdit,
  onEditCover,
  onMessage,
  onOpenList,
  onPreview,
  onSettings,
  actions,
  onUnblock,
  compact,
  preview,
}: {
  p: RichProfile;
  net: NetworkInfo | null;
  onEdit?: EditProfile;
  onEditCover?: () => void;
  onMessage?: () => void;
  onOpenList?: (kind: ProfilePeopleKind) => void;
  /** Your own profile with somebody else's eyes. */
  onPreview?: () => void;
  onSettings?: () => void;
  actions?: React.ReactNode;
  onUnblock?: () => void;
  compact?: boolean;
  preview?: boolean;
}) {
  const [viewing, setViewing] = React.useState<'cover' | 'photo' | null>(null);
  const [sharing, setSharing] = React.useState(false);
  const { openLook } = useProfileViewer();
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
  const place =
    p.location || [s.place?.city, countryByCode(s.place?.country)?.name].filter(Boolean).join(', ');
  const closed = p.limited || p.blockedByMe;
  const face = {
    name: p.displayName,
    src: photo,
    seed: p.userId,
    frame: badgeRing(p.badge),
    motion: p.photoMotion,
    onOpen: photo ? () => setViewing('photo') : undefined,
    openLabel: 'View profile photo',
  };
  return (
    <ProfileLayout
      compact={compact}
      testId="connect-profile-page"
      aria-label={`${p.displayName}, profile`}
      card={
        <IdentityCard
          cover={{
            url: cover,
            framing: oldCover?.framing ?? p.bannerFraming,
            seed: p.userId,
            onOpen:
              mine && onEditCover ? onEditCover : cover ? () => setViewing('cover') : undefined,
          }}
          coverActions={
            mine && onEditCover ? (
              <CoverButton
                label={cover ? 'Edit cover' : 'Add a cover'}
                onClick={onEditCover}
                data-testid="cover-edit"
              >
                <Camera aria-hidden />
              </CoverButton>
            ) : null
          }
          portrait={
            edit ? (
              <MyPortrait
                {...face}
                onOpen={() => openLook('photo')}
                openLabel="Change your photo"
                onChange={() => openLook('photo')}
              />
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
              ) : null}
            </>
          }
          under={
            <>
              {p.handle ? <span className="truncate">@{p.handle}</span> : null}
              {s.category ? (
                <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11.5px] text-accent">
                  {s.category}
                </span>
              ) : null}
              {p.mood ? (
                <span title="Mood">
                  {p.mood.emoji} {p.mood.text}
                </span>
              ) : null}
            </>
          }
          badge={p.badge ? <StatusBadge badge={p.badge} /> : null}
          tags={p.attributes?.length ? <AttributeTags items={p.attributes} /> : null}
          headline={
            line ? (
              <p
                data-testid="profile-headline"
                className="break-words text-label font-normal text-text"
              >
                {line}
              </p>
            ) : edit ? (
              <button
                type="button"
                onClick={() => edit('basics')}
                className="text-label font-normal text-accent hover:underline"
              >
                Say who you are in one line
              </button>
            ) : null
          }
          about={p.bio ? <BioText text={p.bio} /> : null}
          facts={[
            ...(place ? [{ key: 'place', icon: <MapPin />, text: place }] : []),
            ...(s.industry
              ? [{ key: 'industry', icon: <BriefcaseBusiness />, text: s.industry }]
              : []),
            ...(p.mutualConnections && !p.isSelf && !preview
              ? [
                  {
                    key: 'mutual',
                    icon: null,
                    text: <MutualButton person={p} count={p.mutualConnections} />,
                  },
                ]
              : []),
          ]}
          counts={
            closed ? null : (
              <StatsRow
                p={p}
                stats={p.stats ?? null}
                canOpen={!!onOpenList && !preview}
                onOpen={(k) =>
                  PEOPLE.includes(k as ProfilePeopleKind) && onOpenList?.(k as ProfilePeopleKind)
                }
              />
            )
          }
          buttons={
            preview ? null : (
              <>
                {onMessage && !p.isSelf && !p.blockedByMe && p.isConnection ? (
                  <Button onClick={onMessage} data-testid="profile-message">
                    <MessageCircle /> Message
                  </Button>
                ) : null}
                {net?.actions}
                {edit ? (
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={() => edit()}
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
            edit ? (
              <Shortcuts
                items={[
                  ...(onPreview
                    ? [{ id: 'preview', label: 'Preview', icon: <Eye />, onClick: onPreview }]
                    : []),
                  {
                    id: 'privacy',
                    label: 'Privacy',
                    icon: <ShieldCheck />,
                    onClick: () => edit('privacy'),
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
                  ...(p.handle
                    ? [
                        {
                          id: 'share',
                          label: 'My code',
                          icon: <QrCode />,
                          onClick: () => setSharing(true),
                        },
                      ]
                    : []),
                ]}
              />
            ) : null
          }
        >
          <ClosedNote p={p} onUnblock={onUnblock} />
        </IdentityCard>
      }
    >
      {edit ? <CompletionCard /> : null}
      {closed ? null : <AboutCards p={p} onEdit={edit} />}
      {closed ? null : <AvatarShowcase userId={p.userId} mine={!!edit} />}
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
    </ProfileLayout>
  );
}

/** Why there is no more to see: you blocked them, or they keep their profile to some people. */
export function ClosedNote({ p, onUnblock }: { p: RichProfile; onUnblock?: () => void }) {
  if (p.blockedByMe)
    return (
      <div
        data-testid="profile-blocked"
        className="mt-3.5 flex flex-wrap items-center gap-3 rounded-2xl bg-danger/10 p-3.5"
      >
        <p className="min-w-0 flex-1 text-meta text-text">
          You blocked {p.displayName}. You don’t see each other here, and they can’t write to you.
        </p>
        {onUnblock ? (
          <Button size="sm" variant="secondary" onClick={onUnblock}>
            Unblock
          </Button>
        ) : null}
      </div>
    );
  if (!p.limited) return null;
  const first = p.displayName.split(' ')[0];
  return (
    <p className="mt-3.5 flex items-center gap-2.5 rounded-2xl bg-surface-raised p-3.5 text-meta text-text-muted">
      <Lock className="size-4 shrink-0" aria-hidden />
      {p.privateAccount
        ? `This account is private. Follow ${first} to see more.`
        : `${first} shares the rest of this profile only with some people.`}
    </p>
  );
}
