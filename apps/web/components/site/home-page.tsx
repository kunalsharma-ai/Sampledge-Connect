'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import {
  FeaturesBento,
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
import { OpeningFilm } from './film';
import { Together } from './together';
import { Worlds } from './worlds';

/** The home page: the film of one day, then what is inside and why it is different. */
export function HomePage({ numbers }: { numbers: SiteNumbers }) {
  const auth = useAuth();
  const router = useRouter();
  React.useEffect(() => {
    if (auth.status === 'signed-in') router.replace('/app');
  }, [auth.status, router]);
  return (
    <div className="sc-site relative min-h-dvh overflow-x-clip bg-bg">
      <PublicHeader solid />
      <main className="relative">
        <OpeningFilm />
        <Together />
        <Worlds />
        <StatsBand numbers={numbers} />
        <FeaturesBento />
        <SuiteStrip />
        <MakeItYours />
        <SecuritySection />
        <PricingSection />
        <Closing />
      </main>
      <PublicFooter />
    </div>
  );
}
