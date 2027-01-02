'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import {
  MakeItYours,
  SecuritySection,
  StatsBand,
  SuiteStrip,
  type SiteNumbers,
} from '@/components/public/landing-sections';
import { PricingSection } from '@/components/public/pricing';
import { PublicFooter } from '@/components/public/public-footer';
import { PublicHeader } from '@/components/public/public-header';
import { Closing } from './closing';
import { HomeHero, Ribbon } from './home-hero';
import { MotionStage } from './home-motion';
import { Pillar } from './home-pillar';
import { Spots, WhoFor } from './home-spots';
import { HomeTour } from './home-tour';
import '@/app/home.css';

/** The home page: Work, Connect and Business, each in its own colours, letters and real screens. */
export function HomePage({ numbers }: { numbers: SiteNumbers }) {
  const auth = useAuth();
  const router = useRouter();
  React.useEffect(() => {
    if (auth.status === 'signed-in') router.replace('/app');
  }, [auth.status, router]);
  return (
    <MotionStage className="sc-site hp relative min-h-dvh overflow-x-clip bg-bg">
      <PublicHeader solid />
      <main className="relative">
        <HomeHero />
        <Ribbon />
        <HomeTour />
        <Pillar world="work" />
        <Pillar world="connect" />
        <Pillar world="business" />
        <Spots games={numbers.games} />
        <WhoFor />
        <div className="hp-stats">
          <StatsBand numbers={numbers} />
        </div>
        <SuiteStrip />
        <MakeItYours />
        <SecuritySection />
        <PricingSection />
        <Closing />
      </main>
      <PublicFooter />
    </MotionStage>
  );
}
