'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@sampledge/ui';
import { BrandLoader } from '@/components/brand';
import { WelcomeGreeting } from '@/components/welcome-greeting';
import { SeasonLayer } from '@/components/seasons/season-layer';
import { Account } from '@/components/workspace/account';
import { SideTransitionLayer } from '@/components/workspace/side-transition';
import { TwoStepGate } from '@/components/workspace/two-step-gate';
import { PlanExpiryGate } from '@/components/workspace/plan-expiry-gate';
import { ConnectApp } from '@/components/connect/connect-app';
import { useAuth } from '@/lib/auth';
import { isConnect } from '@/lib/connect';
import { browserSessionEnded } from '@/lib/remember-me';
import { OrganizationClosed } from '@/components/workspace/organization-closed';
import { clientFrame } from '@/lib/workplace';
import { keepRoomLink } from '@/lib/room-link';
import { clearReturnTo, rememberReturnTo } from '@/lib/section-url';

const noChange = () => () => {};

export default function AppPage() {
  // SampConnect in a panel's dashboard never shows sign-in, plans or the Work side.
  // The server can't know (the address part after # and storage are the browser's), so it draws the
  // neutral start screen.
  const connect = React.useSyncExternalStore(noChange, isConnect, () => null);
  if (connect === null) return <BrandLoader label="Opening…" />;
  return connect ? <ConnectApp /> : <FullApp />;
}

function FullApp() {
  const auth = useAuth();
  const router = useRouter();
  const endedChecked = React.useRef(false);
  // "Remember me" was off and the browser has been closed since: this session ends. Decided
  // before the workspace mounts, so a notification link (/app?c=…) isn't used up by it first
  // and still opens after signing in again.
  const [ended] = React.useState(() => typeof document !== 'undefined' && browserSessionEnded());
  React.useEffect(() => {
    // Signed out on /app?s=calls or a notification's /app?c=…: come back to it after signing in.
    if (auth.status === 'signed-out') {
      const frame = clientFrame();
      if (frame) return router.replace(frame);
      rememberReturnTo();
      keepRoomLink();
      router.replace('/login');
    }
    if (auth.status === 'signed-in' && !endedChecked.current) {
      endedChecked.current = true;
      if (ended) {
        rememberReturnTo();
        keepRoomLink();
        void auth.logout();
      } else clearReturnTo();
    }
  }, [auth, router, ended]);

  if (auth.status !== 'signed-in' || ended) return <BrandLoader label="Opening your workspace…" />;
  if (auth.closed) return <OrganizationClosed message={auth.closed} />;
  return (
    <>
      {auth.expired ? (
        <div className="fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-3 border-b border-warning/30 bg-surface px-4 py-2 text-label font-normal text-warning shadow-md">
          Your session needs to be renewed. Please sign in again. Messages you write are still saved
          on this device.
          <Button
            size="sm"
            variant="secondary"
            onClick={() => router.push(clientFrame() ?? '/login')}
          >
            Sign in again
          </Button>
        </div>
      ) : null}
      <TwoStepGate />
      {/* The organization's plan ending (docs/plan-expiry.md): reminders, expired card, welcome back. */}
      <PlanExpiryGate />
      <WelcomeGreeting />
      {/* Occasion themes (docs/occasion-themes.md): decoration over the whole app, once. */}
      <SeasonLayer />
      {/* One switch animation for the whole page, outside both accounts: tapping Work | Connect
          often hands the screen to the other account, which used to unmount the picture the
          moment it started (docs/navigation.md → Switch animation). */}
      <SideTransitionLayer />
      {/* One app, both accounts (docs/unified-app.md): your organization and, once linked,
          SampConnect Network load side by side. What you open decides which one shows it. */}
      <Account slot="current" />
      {!auth.personal && auth.linked ? <Account slot="network" /> : null}
    </>
  );
}
