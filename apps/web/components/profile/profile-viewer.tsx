'use client';
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useRichProfile } from '@/lib/profile';
import { ProfileEditor } from './profile-editor';
import { ProfilePage } from './profile-page';
import { useProfileSafety } from './profile-safety';

interface Viewer {
  /** Open anyone's profile (your own opens with an Edit button). */
  openProfile(userId: string): void;
  /** Open the profile editor (optionally on a tab). */
  editProfile(tab?: 'basics' | 'photos' | 'contact' | 'social' | 'privacy'): void;
}

const Ctx = React.createContext<Viewer | null>(null);

/** Profiles open from anywhere: names and photos in chats, people lists, the side bar. */
export function useProfileViewer(): Viewer {
  return (
    React.useContext(Ctx) ?? {
      openProfile: () => undefined,
      editProfile: () => undefined,
    }
  );
}

export function ProfileViewerProvider({
  children,
  onMessage,
}: {
  children: React.ReactNode;
  onMessage?: (userId: string) => void;
}) {
  const [userId, setUserId] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState<{ tab: Parameters<Viewer['editProfile']>[0] } | null>(
    null,
  );
  const value = React.useMemo<Viewer>(
    () => ({
      openProfile: (id) => setUserId(id),
      editProfile: (tab) => setEdit({ tab }),
    }),
    [],
  );
  return (
    <Ctx.Provider value={value}>
      {children}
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
  const { openProfile } = useProfileViewer();
  if (!userId) return <>{children}</>;
  return (
    <button
      type="button"
      className={
        className ??
        'rounded-full transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent'
      }
      onClick={() => openProfile(userId)}
    >
      {children}
      <span className="sr-only">, open profile</span>
    </button>
  );
}
