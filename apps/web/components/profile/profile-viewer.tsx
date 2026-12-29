'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { ProfileOpenerProvider, useZoneSurface } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useMyProfile, useRichProfile } from '@/lib/profile';
import type { CallMedia, ProfileEditTab, ProfilePeopleKind } from '@sampledge/contracts';
import { PeopleListDialog } from './people-list';
import { PreviewDialog } from '../network/profile-privacy';
import { useCoverFlow } from './cover-editor';
import { ProfileEditor } from './profile-editor';
import { ProfilePage, type ProfileTab } from './profile-page';
import { useProfileSafety } from './profile-safety';
import { ProfilePreviewDialog } from './profile-preview';
import { useOnScreenEvent } from '@/lib/account-events';
import { useCloseOnCallScreen } from '@/lib/call-screen';

interface Viewer {
  /** Open anyone's full profile (your own opens with an Edit button). */
  openProfile(userId: string): void;
  /**
   * The first-glance profile card (tapping a photo or name in chat): status, bio, counts and
   * Message / Voice / Video / Share / Connect / Follow, with "View full profile".
   */
  previewProfile(userId: string): void;
  /** Open the profile editor (optionally on a tab). */
  editProfile(tab?: ProfileEditTab): void;
  /** Someone's followers, following or connections (a sheet over any screen). */
  openPeopleList(userId: string, kind: ProfilePeopleKind): void;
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
      openPeopleList: () => undefined,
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
  /** Your user id, to tell your own photo from others'. */
  selfId?: string;
}
const HandlersCtx = React.createContext<ProfileHandlers>({});

export function ProfileViewerProvider({
  children,
  onMessage,
  onCall,
  onOpenStatus,
  onShareProfile,
  onOpenMine,
  selfId,
}: {
  children: React.ReactNode;
} & ProfileHandlers) {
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
  const [edit, setEdit] = React.useState<{ tab: Parameters<Viewer['editProfile']>[0] } | null>(
    null,
  );
  const mine = React.useRef({ selfId, onOpenMine });
  mine.current = { selfId, onOpenMine };
  const value = React.useMemo<Viewer>(
    () => ({
      openProfile: (id) => {
        const m = mine.current;
        if (id === m.selfId && m.onOpenMine) m.onOpenMine();
        else setUserId(id);
      },
      previewProfile: (id) => setPreviewId(id),
      editProfile: (tab) => setEdit({ tab }),
      openPeopleList: (id, kind) => setList({ userId: id, kind }),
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
  });
  const handlers = React.useMemo<ProfileHandlers>(
    () => ({ onMessage, onCall, onOpenStatus, onShareProfile }),
    [onMessage, onCall, onOpenStatus, onShareProfile],
  );
  return (
    <Ctx.Provider value={value}>
      <HandlersCtx.Provider value={handlers}>
        {/* Every photo (Avatar with a userId) and PersonLink below opens that person's card. */}
        <ProfileOpenerProvider open={value.previewProfile}>{children}</ProfileOpenerProvider>
        <ProfilePreviewDialog
          userId={previewId}
          onClose={() => setPreviewId(null)}
          onMessage={onMessage}
          onCall={onCall}
          onFullProfile={(id) => setUserId(id)}
          onEdit={previewId === session?.user.userId ? () => setEdit({ tab: 'basics' }) : undefined}
        />
        <ProfileSheet
          userId={userId}
          onClose={() => setUserId(null)}
          onEdit={(tab) => setEdit({ tab: tab ?? 'basics' })}
          onMessage={onMessage && ((id) => (setUserId(null), onMessage(id)))}
          onCall={onCall && ((id, m) => (setUserId(null), onCall(id, m)))}
          onOpenStatus={onOpenStatus && ((id) => (setUserId(null), onOpenStatus(id)))}
          onShareProfile={onShareProfile && (() => (setUserId(null), onShareProfile()))}
        />
        <ProfileEditor
          open={!!edit}
          initialTab={edit?.tab ?? 'basics'}
          onOpenChange={(o) => !o && setEdit(null)}
        />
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
  onEdit: (tab?: ProfileEditTab) => void;
} & ProfileHandlers) {
  const zone = useZoneSurface();
  const { session } = useAuth();
  const { openPeopleList } = useProfileViewer();
  const { data, error, reload } = useRichProfile(userId);
  const safety = useProfileSafety(data, () => void reload());
  const self = userId === session!.user.userId;
  return (
    <DialogPrimitive.Root open={!!userId} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[50] bg-black/55 backdrop-blur-sm data-[state=open]:animate-[sc-fade-in_var(--sc-duration-base)_var(--sc-ease-standard)]" />
        <DialogPrimitive.Content
          {...zone}
          className="fixed inset-x-0 bottom-0 top-[4vh] z-[51] mx-auto w-[min(980px,100vw)] overflow-y-auto rounded-t-3xl bg-bg shadow-lg focus:outline-none sm:top-[5vh] sm:bottom-[5vh] sm:rounded-3xl"
          aria-describedby={undefined}
        >
          <DialogPrimitive.Title className="sr-only">
            {data?.displayName ?? 'Profile'}
          </DialogPrimitive.Title>
          <DialogPrimitive.Close
            aria-label="Close profile"
            className="absolute right-4 top-4 z-10 rounded-full bg-black/40 p-2 text-white backdrop-blur hover:bg-black/60"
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
                onEditCover={self ? () => onEdit('photos') : undefined}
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
  const { editProfile, openPeopleList } = useProfileViewer();
  const { onOpenStatus, onShareProfile } = React.useContext(HandlersCtx);
  const { session } = useAuth();
  const cover = useCoverFlow(me);
  const [seen, setSeen] = React.useState(false);
  return (
    <div className="h-full overflow-y-auto" data-testid="my-profile-screen">
      <ProfilePage
        profile={me.data}
        onEdit={(tab) => editProfile(tab ?? 'basics')}
        onEditCover={me.data?.bannerUrl ? cover.reframe : cover.pick}
        onOpenStatus={onOpenStatus ? () => onOpenStatus(session!.user.userId) : undefined}
        onShareProfile={onShareProfile}
        onOpenList={(kind) => openPeopleList(session!.user.userId, kind)}
        scanProfile={scanProfile}
        initialTab={initialTab}
        onPreview={() => setSeen(true)}
      />
      {seen ? <PreviewDialog onClose={() => setSeen(false)} /> : null}
      {cover.element}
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
