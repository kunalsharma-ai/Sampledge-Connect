import type { Metadata } from 'next';
import { AuthProvider } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'Console',
  description: 'SampConnect Console: for the SampConnect team only.',
  robots: { index: false, follow: false },
};

/**
 * The SampConnect Console has its own address and its own sign-in: this provider keeps a
 * separate session, so the console never shares a sign-in with a workspace in the same browser.
 */
export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return <AuthProvider scope="console">{children}</AuthProvider>;
}
