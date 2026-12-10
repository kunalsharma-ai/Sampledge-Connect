'use client';
import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { PersonalSignupForm } from '@/components/auth/personal-signup-form';

/** Free personal SampConnect Network account (not tied to an organization). */
export default function SignupPage() {
  return (
    <AuthShell
      wide
      identity="personal"
      title="Create your free account"
      subtitle="Connect, message and call people in any organization on SampConnect. Share status updates and join communities."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            Sign in
          </Link>
          <span className="mx-2 text-text-subtle">·</span>
          Setting up your company?{' '}
          <Link href="/register" className="font-semibold text-accent hover:underline">
            Create an organization
          </Link>
        </>
      }
    >
      <PersonalSignupForm />
    </AuthShell>
  );
}
