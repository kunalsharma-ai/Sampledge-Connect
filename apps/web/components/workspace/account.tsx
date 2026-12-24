'use client';
import * as React from 'react';
import { BrandLoader } from '@/components/brand';
import { AccountScope, useAccountView } from '@/lib/auth';
import { EngineProvider } from '@/lib/engine';
import { NotificationPrefsProvider } from '@/lib/notification-prefs';
import { PresenceLayer } from '@/lib/presence';
import { CallsProvider } from '@/lib/calls';
import { OrgBrandingProvider } from '@/lib/org-branding';
import { SeasonsSync } from '@/lib/seasons';
import { Workspace } from './workspace';

/** One account's whole app: the workspace page shows one or two, the console's preview one. */
export function Account({ slot }: { slot: 'current' | 'network' }) {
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
