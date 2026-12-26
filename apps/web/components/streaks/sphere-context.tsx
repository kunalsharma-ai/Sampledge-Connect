'use client';
import * as React from 'react';
import type { AchievementPerson, AchievementPost, StreakSocialConfig } from '@sampledge/contracts';
import { ProfileOpenerProvider } from '@sampledge/ui';
import { AchieverDialog, DuelDialog, ShareAchievementDialog } from './achiever';

interface Sphere {
  social: StreakSocialConfig;
  /** Someone's achievement profile. */
  openPerson(userId: string): void;
  challenge(person: AchievementPerson): void;
  share(post: AchievementPost): void;
}
const Ctx = React.createContext<Sphere | null>(null);
export function useSphere(): Sphere {
  const s = React.useContext(Ctx);
  if (!s) throw new Error('useSphere outside SphereProvider');
  return s;
}

/**
 * Everything StreakSphere opens on top of the screen. Inside it, every photo and name leads to
 * that person's achievements (and from there to their full profile).
 */
export function SphereProvider({
  social,
  onProfile,
  children,
}: {
  social: StreakSocialConfig;
  /** Open the full profile, on the side of the app it belongs to. */
  onProfile?: (p: AchievementPerson) => void;
  children: React.ReactNode;
}) {
  const [person, setPerson] = React.useState<string | null>(null);
  const [duel, setDuel] = React.useState<AchievementPerson | null>(null);
  const [post, setPost] = React.useState<AchievementPost | null>(null);
  const value = React.useMemo<Sphere>(
    () => ({ social, openPerson: setPerson, challenge: setDuel, share: setPost }),
    [social],
  );
  return (
    <Ctx.Provider value={value}>
      <ProfileOpenerProvider open={setPerson}>
        {children}
        <AchieverDialog
          userId={person}
          onClose={() => setPerson(null)}
          onChallenge={setDuel}
          onProfile={
            onProfile
              ? (p) => {
                  setPerson(null);
                  onProfile(p);
                }
              : undefined
          }
        />
      </ProfileOpenerProvider>
      <DuelDialog person={duel} onClose={() => setDuel(null)} />
      <ShareAchievementDialog post={post} onClose={() => setPost(null)} />
    </Ctx.Provider>
  );
}
