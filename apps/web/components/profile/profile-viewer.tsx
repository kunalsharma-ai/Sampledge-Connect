'use client';
import dynamic from 'next/dynamic';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import {
  ProfileOpenerProvider,
  closeDialogs,
  liftOverDialogs,
  useZoneSurface,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useMyProfile, useRichProfile } from '@/lib/profile';
import {
  STEP_OF_TAB,
  type CallMedia,
  type ProfileEditTab,
  type ProfilePeopleKind,
  type ProfileStep,
} from '@sampledge/contracts';
import type { StudioTarget } from './profile-studio';
import type { ProfileTab } from './profile-page';
import { useProfileSafety } from './profile-safety';
import { BlueTick } from './blue-tick';
import { useOnScreenEvent } from '@/lib/account-events';
import type { AvatarParts } from '@sampledge/contracts';
import type { ShareTarget } from '../avatar/share-avatar';
import type { CharacterArt } from '../look/character-studio';
import type { LookTab } from '../look/look-studio';
import { useCloseOnCallScreen } from '@/lib/call-screen';
import { onDemand } from '@/lib/on-demand';
import { AnimatedLogo } from '../brand';
import { CompletionMoment } from './completion';

const wait = () => (
  <div className="grid h-full min-h-[50vh] place-items-center" role="status" aria-label="Loading">
    <AnimatedLogo className="size-16" />
  </div>
);
const ProfilePage = dynamic(() => import('./profile-page').then((m) => m.ProfilePage), {
  loading: wait,
});
const PreviewDialog = dynamic(
  () => import('../network/profile-privacy').then((m) => m.PreviewDialog),
  { ssr: false },
);
const ProfileStudio = onDemand(
  () => import('./profile-studio').then((m) => m.ProfileStudio),
  (p) => !!p.target,
);
const PeopleListDialog = onDemand(
  () => import('./people-list').then((m) => m.PeopleListDialog),
  (p) => !!p.target,
);
const ProfilePreviewDialog = onDemand(
  () => import('./profile-preview').then((m) => m.ProfilePreviewDialog),
  (p) => !!p.userId,
);
/** Its artwork loads when somebody opens it, not with the app. */
const LookStudio = dynamic(() => import('../look/look-studio'), { ssr: false });
const Avatar3dDialog = dynamic(() => import('../avatar/studio-3d-dialog'), { ssr: false });
const ShareAvatarDialog = dynamic(
  () => import('../avatar/share-avatar').then((m) => m.ShareAvatarDialog),
  { ssr: false },
);
const CharacterStudio = dynamic(() => import('../look/character-studio'), { ssr: false });

export type EditProfile = (tab?: ProfileEditTab | ProfileStep) => void;

interface Viewer {
  /** Open anyone's full profile (your own opens with an Edit button). */
  openProfile(userId: string): void;
  /**
   * The first-glance profile card (tapping a photo or name in chat): status, bio, counts and
   * Message / Voice / Video / Share / Connect / Follow, with "View full profile".
   */
  previewProfile(userId: string): void;
  /** The profile studio: one part of it (the pencil), or every part when none is named. */
  editProfile: EditProfile;
  /** "Complete my profile", step by step. */
  completeProfile(step?: ProfileStep): void;
  /** Someone's followers, following or connections (a sheet over any screen). */
  openPeopleList(userId: string, kind: ProfilePeopleKind): void;
  /** The Avatar Studio. */
  openAvatar(): void;
  /** Your photo or cover: the Avatar & Cover Studio (docs/avatar-cover-studio.md). */
  openLook(tab: LookTab): void;
  /** The 2D character studio. */
  openCharacter(): void;
  /** A picture made in one of the studios, to see on your profile and apply. */
  openArt(art: CharacterArt): void;
  /** An avatar to start from, in the studio it belongs to. Nothing is saved yet. */
  openParts(parts: AvatarParts): void;
  /** Who sees an avatar, sending it, and keeping it as a picture. */
  openShare(target: ShareTarget): void;
  /** false outside a ProfileViewerProvider (the calls above do nothing there). */
  available: boolean;
}

const Ctx = React.createContext<Viewer | null>(null);

/** Profiles open from anywhere: names and photos in chats, people lists, the side bar. */
export function useProfileViewer(): Viewer {
  return (
    React.useContext(Ctx) ?? {
      openProfile: () => undefined,
      previewProfile: () => undefined,
      editProfile: () => undefined,
      completeProfile: () => undefined,
      openPeopleList: () => undefined,
      openAvatar: () => undefined,
      openLook: () => undefined,
      openCharacter: () => undefined,
      openArt: () => undefined,
      openParts: () => undefined,
      openShare: () => undefined,
      available: false,
    }
  );
}

/** What a profile's buttons do; the workspace wires these to chats, calls and statuses. */
interface ProfileHandlers {
  onMessage?: (userId: string) => void;
  /** Voice or video call this person (opens or creates your chat with them first). */
  onCall?: (userId: string, media: CallMedia) => void;
  /** Open this person's statuses (SampConnect Network). */
  onOpenStatus?: (userId: string) => void;
  /** Your own profile's Share button: open Scan Profile. */
  onShareProfile?: () => void;
  /** Your own photo or name anywhere: open your full profile screen (where you edit it). */
  onOpenMine?: () => void;
  onOpenAvatar?: () => void;
  /** Your chat with somebody, started when there is none yet. */
  directChat?: (userId: string) => Promise<string | null>;
  onOpenSettings?: () => void;
  /** Your user id, to tell your own photo from others'. */
  selfId?: string;
}
const HandlersCtx = React.createContext<ProfileHandlers>({});

const stepOf = (t: ProfileEditTab | ProfileStep): ProfileStep =>
  t in STEP_OF_TAB ? STEP_OF_TAB[t as ProfileEditTab] : (t as ProfileStep);

/**
 * Going from a profile to a chat, a call, a status or another screen also closes the window the
 * profile was opened from (Group info, message info...), which would cover where you went.
 */
const leaving = <A extends unknown[]>(go: ((...args: A) => void) | undefined) =>
  go &&
  ((...args: A) => {
    closeDialogs();
    go(...args);
  });

export function ProfileViewerProvider({
  children,
  directChat,
  selfId,
  ...go
}: {
  children: React.ReactNode;
} & ProfileHandlers) {
  const onMessage = leaving(go.onMessage);
  const onCall = leaving(go.onCall);
  const onOpenStatus = leaving(go.onOpenStatus);
  const onShareProfile = leaving(go.onShareProfile);
  const onOpenMine = leaving(go.onOpenMine);
  const onOpenAvatar = leaving(go.onOpenAvatar);
  const onOpenSettings = leaving(go.onOpenSettings);
  const [userId, setUserId] = React.useState<string | null>(null);
  const [previewId, setPreviewId] = React.useState<string | null>(null);
  const { session } = useAuth();
  // The chat header (outside this provider) asks for a card with an event.
  useOnScreenEvent<string>('sc:preview-profile', setPreviewId);
  // Shared profile links: /app?profile=<userId> opens that person's card.
  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = q.get('profile');
    if (id && /^[a-f0-9]{24}$/.test(id)) {
      setPreviewId(id);
      q.delete('profile');
      const rest = q.toString();
      window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
    }
  }, []);
  const [edit, setEdit] = React.useState<StudioTarget | null>(null);
  const [look, setLook] = React.useState<LookTab | null>(null);
  const [making, setMaking] = React.useState(false);
  const [making3d, setMaking3d] = React.useState(false);
  const [base, setBase] = React.useState<AvatarParts | null>(null);
  const [share, setShare] = React.useState<ShareTarget | null>(null);
  const [art, setArt] = React.useState<CharacterArt | null>(null);
  const mine = React.useRef({ selfId, onOpenMine, onOpenAvatar });
  mine.current = { selfId, onOpenMine, onOpenAvatar };
  const value = React.useMemo<Viewer>(
    () => ({
      openProfile: (id) => {
        const m = mine.current;
        if (id === m.selfId && m.onOpenMine) m.onOpenMine();
        else setUserId(id);
      },
      previewProfile: (id) => setPreviewId(id),
      editProfile: (tab) => setEdit(tab ? { mode: 'one', step: stepOf(tab) } : { mode: 'all' }),
      completeProfile: (step) => setEdit({ mode: 'guided', step }),
      openPeopleList: (id, kind) => setList({ userId: id, kind }),
      openAvatar: () => {
        setUserId(null);
        mine.current.onOpenAvatar?.();
      },
      openLook: (tab) => {
        setArt(null);
        setLook(tab);
      },
      openCharacter: () => {
        setBase(null);
        setLook(null);
        setMaking(true);
      },
      openParts: (parts) => {
        setBase(parts);
        setLook(null);
        setMaking(parts.kind === '2d');
        setMaking3d(parts.kind === '3d');
      },
      openShare: setShare,
      openArt: (a) => {
        setMaking(false);
        setMaking3d(false);
        setArt(a);
        setLook(a.kind);
      },
      available: true,
    }),
    [],
  );
  const [list, setList] = React.useState<{ userId: string; kind: ProfilePeopleKind } | null>(null);
  // A call screen came up: close every profile layer so none sits hidden under the call
  // (it would swallow the call's clicks and pop up again when the call ends).
  useCloseOnCallScreen(() => {
    setPreviewId(null);
    setUserId(null);
    setList(null);
    setEdit(null);
    setLook(null);
    setMaking(false);
    setMaking3d(false);
    setShare(null);
  });
  const handlers = React.useMemo<ProfileHandlers>(
    () => ({ onMessage, onCall, onOpenStatus, onShareProfile, onOpenSettings }),
    [onMessage, onCall, onOpenStatus, onShareProfile, onOpenSettings],
  );
  const to3d = onOpenAvatar
    ? () => {
        setBase(null);
        setLook(null);
        setMaking(false);
        setMaking3d(true);
      }
    : undefined;
  return (
    <Ctx.Provider value={value}>
      <HandlersCtx.Provider value={handlers}>
        {/* Every photo (Avatar with a userId) and PersonLink below opens that person's card. */}
        <ProfileOpenerProvider open={value.previewProfile} badge={BlueTick}>
          {children}
        </ProfileOpenerProvider>
        <CompletionMoment />
        <ProfilePreviewDialog
          userId={previewId}
          onClose={() => setPreviewId(null)}
          onMessage={onMessage}
          onCall={onCall}
          onFullProfile={(id) => setUserId(id)}
          onEdit={previewId === session?.user.userId ? () => setEdit({ mode: 'all' }) : undefined}
        />
        <ProfileSheet
          userId={userId}
          onClose={() => setUserId(null)}
          onEdit={value.editProfile}
          onMessage={onMessage && ((id) => (setUserId(null), onMessage(id)))}
          onCall={onCall && ((id, m) => (setUserId(null), onCall(id, m)))}
          onOpenStatus={onOpenStatus && ((id) => (setUserId(null), onOpenStatus(id)))}
          onShareProfile={onShareProfile && (() => (setUserId(null), onShareProfile()))}
        />
        <ProfileStudio target={edit} onClose={() => setEdit(null)} />
        {look ? (
          <LookStudio
            start={look}
            art={art}
            onClose={() => setLook(null)}
            onOpen2d={() => {
              setBase(null);
              setLook(null);
              setMaking(true);
            }}
            onOpen3d={to3d}
          />
        ) : null}
        {making ? (
          <CharacterStudio
            base={base?.kind === '2d' ? base.look : undefined}
            onClose={() => setMaking(false)}
            onUse={value.openArt}
            onOpen3d={to3d}
          />
        ) : null}
        {making3d ? (
          <Avatar3dDialog
            base={base?.kind === '3d' ? base.spec : undefined}
            onClose={() => setMaking3d(false)}
            onNo3d={() => {
              setMaking3d(false);
              setEdit(null);
              value.openAvatar();
            }}
          />
        ) : null}
        {share ? (
          <ShareAvatarDialog
            key={share.item?.id ?? 'new'}
            target={share}
            directChat={directChat}
            onClose={() => setShare(null)}
          />
        ) : null}
        <PeopleListDialog
          target={list}
          onClose={() => setList(null)}
          onOpenProfile={(id) => {
            setList(null);
            setUserId(id);
          }}
          onMessage={
            onMessage &&
            ((id) => {
              setList(null);
              setUserId(null);
              onMessage(id);
            })
          }
        />
      </HandlersCtx.Provider>
    </Ctx.Provider>
  );
}

function ProfileSheet({
  userId,
  onClose,
  onEdit,
  onMessage,
  onCall,
  onOpenStatus,
  onShareProfile,
}: {
  userId: string | null;
  onClose: () => void;
  onEdit: Viewer['editProfile'];
} & ProfileHandlers) {
  const zone = useZoneSurface();
  const { session } = useAuth();
  const { openPeopleList, openLook } = useProfileViewer();
  const { data, error, reload } = useRichProfile(userId);
  const safety = useProfileSafety(data, () => void reload());
  const self = userId === session!.user.userId;
  return (
    <DialogPrimitive.Root open={!!userId} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          ref={liftOverDialogs}
          className="fixed inset-0 z-[50] bg-black/55 backdrop-blur-sm data-[state=open]:animate-[sc-fade-in_var(--sc-duration-base)_var(--sc-ease-standard)]"
        />
        <DialogPrimitive.Content
          {...zone}
          ref={liftOverDialogs}
          className="fixed inset-x-0 bottom-0 top-[4vh] z-[51] mx-auto w-[min(1100px,100vw)] overflow-y-auto rounded-t-3xl bg-bg pt-14 shadow-lg focus:outline-none sm:top-[5vh] sm:bottom-[5vh] sm:rounded-3xl"
          aria-describedby={undefined}
        >
          <DialogPrimitive.Title className="sr-only">
            {data?.displayName ?? 'Profile'}
          </DialogPrimitive.Title>
          <DialogPrimitive.Close
            aria-label="Close profile"
            className="absolute end-3 top-3 z-10 grid size-10 place-items-center rounded-full border border-border bg-surface text-text-muted shadow-sm hover:text-text"
          >
            <X className="size-4" />
          </DialogPrimitive.Close>
          {error && !data ? (
            <p className="p-8 text-center text-label text-text-muted">{error}</p>
          ) : (
            <>
              <ProfilePage
                profile={data}
                onEdit={self ? onEdit : undefined}
                onEditCover={self ? () => openLook('cover') : undefined}
                onMessage={onMessage && userId ? () => onMessage(userId) : undefined}
                onCall={onCall && userId ? (m) => onCall(userId, m) : undefined}
                onOpenStatus={onOpenStatus && userId ? () => onOpenStatus(userId) : undefined}
                onShareProfile={self ? onShareProfile : undefined}
                onOpenList={(kind) => userId && openPeopleList(userId, kind)}
                actions={safety.actions}
                onUnblock={safety.onUnblock}
              />
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Your own profile as a full screen (the "My profile" section). */
export function MyProfileScreen({
  scanProfile,
  initialTab,
}: {
  /** Your Scan Profile, shown as a tab of your profile. */
  scanProfile?: React.ReactNode;
  initialTab?: ProfileTab;
} = {}) {
  const me = useMyProfile();
  const { editProfile, openPeopleList, openLook } = useProfileViewer();
  const { onOpenStatus, onShareProfile, onOpenSettings } = React.useContext(HandlersCtx);
  const { session } = useAuth();
  const [seen, setSeen] = React.useState(false);
  return (
    <div className="h-full overflow-y-auto" data-testid="my-profile-screen">
      <ProfilePage
        profile={me.data}
        onEdit={editProfile}
        onEditCover={() => openLook('cover')}
        onOpenStatus={onOpenStatus ? () => onOpenStatus(session!.user.userId) : undefined}
        onShareProfile={onShareProfile}
        onOpenList={(kind) => openPeopleList(session!.user.userId, kind)}
        scanProfile={scanProfile}
        initialTab={initialTab}
        onPreview={() => setSeen(true)}
        onSettings={onOpenSettings}
      />
      {seen ? <PreviewDialog onClose={() => setSeen(false)} /> : null}
    </div>
  );
}

/** Wraps a photo or name so a click opens that person's profile. */
export function ProfileButton({
  userId,
  children,
  className,
}: {
  userId: string | null | undefined;
  children: React.ReactNode;
  className?: string;
}) {
  const { previewProfile } = useProfileViewer();
  if (!userId) return <>{children}</>;
  return (
    <button
      type="button"
      className={
        className ??
        'rounded-full transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent'
      }
      onClick={() => previewProfile(userId)}
    >
      {children}
      <span className="sr-only">, open profile</span>
    </button>
  );
}
