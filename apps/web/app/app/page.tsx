'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@sampledge/ui';
import { BrandLoader } from '@/components/brand';
import { WelcomeGreeting } from '@/components/welcome-greeting';
import { SeasonLayer } from '@/components/seasons/season-layer';
import { SideTransitionLayer } from '@/components/workspace/side-transition';
import { Workspace } from '@/components/workspace/workspace';
import { TwoStepGate } from '@/components/workspace/two-step-gate';
import { PlanExpiryGate } from '@/components/workspace/plan-expiry-gate';
import { AccountScope, useAccountView, useAuth } from '@/lib/auth';
import { EngineProvider } from '@/lib/engine';
import { NotificationPrefsProvider } from '@/lib/notification-prefs';
import { PresenceLayer } from '@/lib/presence';
import { CallsProvider } from '@/lib/calls';
import { OrgBrandingProvider } from '@/lib/org-branding';
import { browserSessionEnded } from '@/lib/remember-me';
import { SeasonsSync } from '@/lib/seasons';
import { clearReturnTo, rememberReturnTo } from '@/lib/section-url';

export default function AppPage() {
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
      rememberReturnTo();
      router.replace('/login');
    }
    if (auth.status === 'signed-in' && !endedChecked.current) {
      endedChecked.current = true;
      if (ended) {
        rememberReturnTo();
        void auth.logout();
      } else clearReturnTo();
    }
  }, [auth, router, ended]);

  if (auth.status !== 'signed-in' || ended) return <BrandLoader label="Opening your workspace…" />;
  return (
    <>
      {auth.expired ? (
        <div className="fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-3 border-b border-warning/30 bg-surface px-4 py-2 text-label font-normal text-warning shadow-md">
          Your session needs to be renewed. Please sign in again. Messages you write are still saved
          on this device.
          <Button size="sm" variant="secondary" onClick={() => router.push('/login')}>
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

function Account({ slot }: { slot: 'current' | 'network' }) {
  return (
    <AccountScope slot={slot}>
      <AccountFrame>
        <EngineProvider fallback={<BrandLoader label="Loading messages from this device…" />}>
          {slot === 'current' ? <SeasonsSync /> : null}
          <PresenceLayer>
            <CallsProvider>
              <OrgBrandingProvider>
                <NotificationPrefsProvider>
                  <Workspace />
                </NotificationPrefsProvider>
              </OrgBrandingProvider>
            </CallsProvider>
          </PresenceLayer>
        </EngineProvider>
      </AccountFrame>
    </AccountScope>
  );
}

/**
 * The account that isn't on screen stays loaded (live messages, calls, notifications) but out
 * of sight: only its pop-ups (`data-account-overlay`: banners, incoming calls) show through.
 */
function AccountFrame({ children }: { children: React.ReactNode }) {
  const { visible, space } = useAccountView();
  return (
    <div data-account={space} className={visible ? undefined : 'sc-account-hidden'}>
      {children}
    </div>
  );
}
