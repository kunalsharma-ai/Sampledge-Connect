'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useRichProfile } from '@/lib/profile';
import { ProfileEditor } from './profile-editor';
import { ProfilePage } from './profile-page';
import { useProfileSafety } from './profile-safety';
import { ProfilePreviewDialog } from './profile-preview';

interface Viewer {
  /** Open anyone's full profile (your own opens with an Edit button). */
  openProfile(userId: string): void;
  /**
   * The first-glance profile card (tapping a photo or name in chat): status, bio, counts and
   * Message / Voice / Video / Share / Connect / Follow, with "View full profile".
   */
  previewProfile(userId: string): void;
  /** Open the profile editor (optionally on a tab). */
  editProfile(tab?: 'basics' | 'photos' | 'contact' | 'social' | 'privacy'): void;
}

const Ctx = React.createContext<Viewer | null>(null);

/** Profiles open from anywhere: names and photos in chats, people lists, the side bar. */
export function useProfileViewer(): Viewer {
  return (
    React.useContext(Ctx) ?? {
      openProfile: () => undefined,
      previewProfile: () => undefined,
      editProfile: () => undefined,
    }
  );
}

export function ProfileViewerProvider({
  children,
  onMessage,
  onCall,
}: {
  children: React.ReactNode;
  onMessage?: (userId: string) => void;
  /** Voice or video call with this person (opens or starts your chat with them first). */
  onCall?: (userId: string, media: 'audio' | 'video') => void;
}) {
  const [userId, setUserId] = React.useState<string | null>(null);
  const [previewId, setPreviewId] = React.useState<string | null>(null);
  const { session } = useAuth();
  // The chat header (outside this provider) asks for a card with an event.
  React.useEffect(() => {
    const h = (e: Event) => setPreviewId((e as CustomEvent<string>).detail);
    window.addEventListener('sc:preview-profile', h);
    return () => window.removeEventListener('sc:preview-profile', h);
  }, []);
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
  const value = React.useMemo<Viewer>(
    () => ({
      openProfile: (id) => setUserId(id),
      previewProfile: (id) => setPreviewId(id),
      editProfile: (tab) => setEdit({ tab }),
    }),
    [],
  );
  return (
    <Ctx.Provider value={value}>
      {children}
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
        onEdit={() => setEdit({ tab: 'basics' })}
        onMessage={
          onMessage
            ? (id) => {
                setUserId(null);
                onMessage(id);
              }
            : undefined
        }
      />
      <ProfileEditor
        open={!!edit}
        initialTab={edit?.tab ?? 'basics'}
        onOpenChange={(o) => !o && setEdit(null)}
      />
    </Ctx.Provider>
  );
}

function ProfileSheet({
  userId,
  onClose,
  onEdit,
  onMessage,
}: {
  userId: string | null;
  onClose: () => void;
  onEdit: () => void;
  onMessage?: (userId: string) => void;
}) {
  const { session } = useAuth();
  const { data, error, reload } = useRichProfile(userId);
  const safety = useProfileSafety(data, () => void reload());
  return (
    <DialogPrimitive.Root open={!!userId} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[50] bg-black/55 backdrop-blur-sm data-[state=open]:animate-[sc-fade-in_var(--sc-duration-base)_var(--sc-ease-standard)]" />
        <DialogPrimitive.Content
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
            <ProfilePage
              profile={data}
              onEdit={userId === session!.user.userId ? onEdit : undefined}
              onMessage={onMessage && userId ? () => onMessage(userId) : undefined}
              actions={safety.actions}
              onUnblock={safety.onUnblock}
            />
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Your own profile as a full screen (the "My profile" section). */
export function MyProfileScreen() {
  const { session } = useAuth();
  const { data } = useRichProfile(session!.user.userId);
  const { editProfile } = useProfileViewer();
  return (
    <div className="h-full overflow-y-auto">
      <ProfilePage profile={data} onEdit={() => editProfile('basics')} />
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
