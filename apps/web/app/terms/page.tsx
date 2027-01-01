import Link from 'next/link';
import { SAM_TERMS_TITLE, SAM_TERMS_VERSION } from '@sampledge/contracts';
import { TermsText } from '@/components/connect/terms';
import { LegalTextsView } from '@/components/public/legal-page';
import { PublicBackdrop } from '@/components/public/public-backdrop';
import { PublicFooter } from '@/components/public/public-footer';
import { PublicHeader } from '@/components/public/public-header';
import { SiteExtras } from '@/components/site/site-extras';
import { pageMetadata } from '@/lib/site/seo';

export const generateMetadata = pageMetadata('/terms');

/**
 * The published terms, Network offers and privacy policy (docs/legal-texts.md), then the terms of
 * the panels' members (packages/contracts/src/sam-terms.ts), the same words the panels show.
 */
export default function TermsPage() {
  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg">
      <PublicBackdrop />
      <PublicHeader />
      <main className="relative mx-auto my-12 max-w-3xl rounded-3xl border border-border bg-surface/80 px-6 py-10 backdrop-blur-xl sm:px-10">
        <LegalTextsView />
        <h2
          id="network"
          className="mt-14 border-t border-border pt-10 font-display text-h2 text-text"
        >
          {SAM_TERMS_TITLE}
        </h2>
        <p className="mb-6 mt-3 text-body text-text-muted">
          Only for members of our survey panels, who use SampConnect inside their panel. They agree
          to these before SampConnect opens, and businesses can’t write to them. Version{' '}
          {SAM_TERMS_VERSION}.
        </p>
        <TermsText />
        <p className="mt-10 text-label font-normal text-text-subtle">
          Questions? Contact your workspace administrator or SampConnect support.
        </p>
        <Link href="/" className="mt-6 inline-block text-label text-accent hover:underline">
          ← SampConnect
        </Link>
      </main>
      <PublicFooter />
      <SiteExtras path="/terms" />
    </div>
  );
}
