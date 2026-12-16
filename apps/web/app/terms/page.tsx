import Link from 'next/link';
import type { Metadata } from 'next';
import { PublicBackdrop } from '@/components/public/public-backdrop';
import { PublicFooter } from '@/components/public/public-footer';
import { PublicHeader } from '@/components/public/public-header';

export const metadata: Metadata = { title: 'Terms and privacy' };

/**
 * Placeholder summary until Sampledge publishes the full legal text. Replace the sections
 * below with the official Terms of Service and Privacy Policy.
 */
export default function TermsPage() {
  return (
    <div className="relative min-h-dvh overflow-x-clip bg-bg">
      <PublicBackdrop />
      <PublicHeader />
      <main className="relative mx-auto my-12 max-w-2xl rounded-3xl border border-border bg-surface/80 px-6 py-10 backdrop-blur-xl sm:px-10">
        <h1 className="font-display text-h1 text-text">Terms of Service</h1>
        <p className="mt-3 text-body text-text-muted">
          The full SampConnect Terms of Service are published by Sampledge. In short: you use
          SampConnect to communicate lawfully and respectfully, you don’t share content you have no
          right to share, and organization admins manage their own workspace and members.
        </p>
        <h2 id="privacy" className="mt-10 font-display text-h2 text-text">
          Privacy Policy
        </h2>
        <p className="mt-3 text-body text-text-muted">
          Each organization’s data is kept in its own isolated space and is never shared with other
          organizations. Your phone number and email are used to sign you in, to let people you
          allow find you, and to send account emails such as password resets. Your profile privacy
          settings decide who sees each detail.
        </p>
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
