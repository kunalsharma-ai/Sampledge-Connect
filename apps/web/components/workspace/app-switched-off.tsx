'use client';
import * as React from 'react';
import { MonitorX } from 'lucide-react';
import { Button } from '@sampledge/ui';
import { useI18n } from '@sampledge/i18n/react';
import { useAuth } from '@/lib/auth';
import { desktopApp } from '@/lib/desktop';
import { useFeatures } from '@/lib/features';

/**
 * SampConnect switched the desktop app off for this organization, plan or person
 * (docs/console-control.md → Apps). The server refuses everything else; this says so, and goes
 * away by itself when it is switched on again. Never shows in a browser.
 */
export function AppSwitchedOff() {
  const { t } = useI18n();
  const { logout } = useAuth();
  const access = useFeatures()?.features['apps.desktop']?.access ?? 'on';
  if (access === 'on' || !desktopApp()) return null;
  return (
    <div
      role="alert"
      data-testid="app-switched-off"
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-4 bg-bg p-6 text-center"
    >
      <MonitorX className="size-12 text-accent" aria-hidden />
      <h1 className="font-display text-h2 text-text">{t('The desktop app is switched off')}</h1>
      <p className="max-w-md text-label font-normal text-text-muted">
        {t(
          'SampConnect has switched the desktop app off for your account. Nothing was deleted. You can still use SampConnect in a browser.',
        )}
      </p>
      <Button variant="secondary" onClick={() => void logout()}>
        {t('Sign out')}
      </Button>
    </div>
  );
}
