'use client';
import { rich, useT } from '@sampledge/i18n/react';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CloudOff, Languages, ShieldCheck, Video } from 'lucide-react';
import { Button } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { HeroScene } from '@/components/public/hero-scene';
import {
  CtaBand,
  FeatureRibbon,
  FeaturesBento,
  MakeItYours,
  SecuritySection,
  StatsBand,
  SuiteStrip,
} from '@/components/public/landing-sections';
import { PricingSection } from '@/components/public/pricing';
import { PublicFooter } from '@/components/public/public-footer';
import { PublicHeader } from '@/components/public/public-header';
import { PublicBackdrop } from '@/components/public/public-backdrop';

const PROOF = [
  { icon: CloudOff, label: 'Works offline' },
  { icon: Video, label: 'Calls on your servers' },
  { icon: ShieldCheck, label: 'Two-step and SSO' },
  { icon: Languages, label: '37 languages' },
];

export default function Home() {
  const t = useT();
  const auth = useAuth();
  const router = useRouter();
  const reduce = useReducedMotion();
  React.useEffect(() => {
    if (auth.status === 'signed-in') router.replace('/app');
  }, [auth.status, router]);

  const up = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 24, filter: 'blur(8px)' },
          animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
          transition: { duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg">
      <PublicBackdrop />
      <PublicHeader />
      <main className="relative">
        <section className="mx-auto grid max-w-7xl items-center gap-10 px-5 pb-10 pt-10 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
          <div>
            <motion.p
              {...up(0)}
              className="sc-l-sheen inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent-soft px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent"
            >
              <span className="relative flex size-2">
                <span className="sc-l-pulse absolute inset-0 rounded-full bg-accent" />
                <span className="relative size-2 rounded-full bg-accent" />
              </span>
              {t('One Workspace. Every Conversation. Connected.')}
            </motion.p>
            <motion.h1
              {...up(0.08)}
              className="mt-6 font-display text-[40px] font-extrabold leading-[1.04] tracking-tight text-text sm:text-[54px] xl:text-[60px]"
            >
              {rich(t('Team and client communication that keeps working {when}'), {
                when: <span className="sc-l-gradient-text">{t('when the network doesn’t.')}</span>,
              })}
            </motion.h1>
            <motion.p
              {...up(0.16)}
              className="mt-6 max-w-xl text-[17px] leading-relaxed text-text-muted"
            >
              {t(
                'SampConnect is the secure messaging layer for research, sourcing and fieldwork teams. Chat, calls, meetings and the Sampledge modules in one place, on servers you control.',
              )}
            </motion.p>
            <motion.div {...up(0.24)} className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg" className="sc-cta-glow">
                <Link href="/register">
                  {t('Create your workspace')} <ArrowRight className="rtl:rotate-180" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <Link href="/login">{t('Sign in')}</Link>
              </Button>
            </motion.div>
            <motion.ul {...up(0.32)} className="mt-9 flex flex-wrap gap-2">
              {PROOF.map((p, i) => (
                <li
                  key={p.label}
                  className="flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-3 py-1.5 text-meta font-medium text-text backdrop-blur"
                >
                  <p.icon
                    className="size-3.5"
                    style={{ color: ['#12825C', '#0EA5E9', '#F5B83D', '#8B5CF6'][i] }}
                    aria-hidden
                  />
                  {t(p.label)}
                </li>
              ))}
            </motion.ul>
          </div>
          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.92, rotate: -2 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 1, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          >
            <HeroScene />
          </motion.div>
        </section>
        <FeatureRibbon />
        <FeaturesBento />
        <StatsBand />
        <SuiteStrip />
        <MakeItYours />
        <SecuritySection />
        <PricingSection />
        <CtaBand />
      </main>
      <PublicFooter />
    </div>
  );
}
