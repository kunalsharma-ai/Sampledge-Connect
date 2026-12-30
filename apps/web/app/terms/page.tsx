import Link from 'next/link';
import type { Metadata } from 'next';
import { SAM_TERMS_TITLE, SAM_TERMS_VERSION } from '@sampledge/contracts';
import { TermsText } from '@/components/connect/terms';
import { PublicBackdrop } from '@/components/public/public-backdrop';
import { PublicFooter } from '@/components/public/public-footer';
import { PublicHeader } from '@/components/public/public-header';

export const metadata: Metadata = { title: 'Terms and privacy' };

/**
 * What applies to a workspace, then the whole SAM Network Terms (packages/contracts/src/sam-terms.ts),
 * the same words the panels show at sign-up. Change them there, never here.
 */
export default function TermsPage() {
  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg">
      <PublicBackdrop />
      <PublicHeader />
      <main className="relative mx-auto my-12 max-w-3xl rounded-3xl border border-border bg-surface/80 px-6 py-10 backdrop-blur-xl sm:px-10">
        <h1 className="font-display text-h1 text-text">Terms of Service</h1>
        <p className="mt-3 text-body text-text-muted">
          You use SampConnect to communicate lawfully and respectfully, you don’t share content you
          have no right to share, and organization admins manage their own workspace and members.
        </p>
        <h2 id="privacy" className="mt-10 font-display text-h2 text-text">
          Privacy in a workspace
        </h2>
        <p className="mt-3 text-body text-text-muted">
          Each organization’s data is kept in its own isolated space and is never shared with other
          organizations. Your phone number and email are used to sign you in, to let people you
          allow find you, and to send account emails such as password resets. Your profile privacy
          settings decide who sees each detail.
        </p>
        <h2 id="network" className="mt-10 font-display text-h2 text-text">
          {SAM_TERMS_TITLE}
        </h2>
        <p className="mb-6 mt-3 text-body text-text-muted">
          For the network, where members meet, write to each other and find jobs. Members of our
          survey panels agree to them before SampConnect opens. Version {SAM_TERMS_VERSION}.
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
    </div>
  );
}
