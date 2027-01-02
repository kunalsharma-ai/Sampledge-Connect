'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { PublicFooter } from '@/components/public/public-footer';
import { PublicHeader } from '@/components/public/public-header';
import { Closing } from './closing';
import { Film } from './film';
import { Command } from './home-command';
import { MotionStage } from './home-motion';
import { Pillar } from './home-pillar';
import { Showcase, WhoFor } from './home-spots';
import { Stories } from './home-stories';
import { HomeTour } from './home-tour';
import { Trust } from './trust';
import { Universe } from './universe';
import '@/app/home.css';
import '@/app/home-scenes.css';

/** The home page: the film, the universe of twelve screens, then Work, Connect and Business. */
export function HomePage({ games }: { games: number }) {
  const auth = useAuth();
  const router = useRouter();
  React.useEffect(() => {
    if (auth.status === 'signed-in') router.replace('/app');
  }, [auth.status, router]);
  return (
    <MotionStage className="sc-site hp relative min-h-dvh overflow-x-clip bg-bg">
      <PublicHeader />
      <main className="relative">
        <Film />
        <Universe />
        <HomeTour />
        <Pillar world="work" />
        <Stories />
        <Command />
        <Showcase games={games} />
        <WhoFor />
        <Trust />
        <Closing />
      </main>
      <PublicFooter />
    </MotionStage>
  );
}
