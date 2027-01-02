'use client';
import * as React from 'react';
import { Button } from '@sampledge/ui';
import { AnimatedLogo } from '@/components/brand';
import { useAuth } from '@/lib/auth';

/** How often it looks by itself whether the organization is active again. */
const AGAIN_MS = 60_000;

/**
 * Instead of the workspace while the organization is suspended, locked or closed, or SampConnect is
 * switched off for everybody or for this person (docs/master-console.md).
 * Nothing on this device is removed: once it is active again, work goes on without signing in.
 */
export function OrganizationClosed({ message }: { message: string }) {
  const { renewFor, logout } = useAuth();
  const [busy, setBusy] = React.useState(false);
  const check = React.useCallback(() => renewFor('current').catch(() => null), [renewFor]);
  React.useEffect(() => {
    const id = setInterval(() => void check(), AGAIN_MS);
    return () => clearInterval(id);
  }, [check]);
  return (
    <main
      data-testid="organization-closed"
      className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <AnimatedLogo mode="intro" className="size-16" />
      <p role="alert" className="max-w-sm text-body text-text">
        {message}
      </p>
      <p className="max-w-sm text-meta text-text-muted">
        Messages you wrote and did not send yet are kept on this device.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void check().finally(() => setBusy(false));
          }}
        >
          Try again
        </Button>
        <Button variant="secondary" onClick={() => void logout()}>
          Sign out
        </Button>
      </div>
    </main>
  );
}
