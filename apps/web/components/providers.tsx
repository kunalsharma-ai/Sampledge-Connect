'use client';
import * as React from 'react';
import { ThemeProvider, ToastProvider, TooltipProvider } from '@sampledge/ui';
import { AuthProvider } from '@/lib/auth';
import { isWorkplace } from '@/lib/workplace';
import { AppUpdate } from './app-update';
import { AutoTooltips } from './auto-tooltips';
import { BrokenImages } from './broken-images';
import { CopyGuard } from './copy-guard';
import { ClientErrorReporter } from './error-boundary';
import { Preferences } from './preferences';
import { SecurityLayer } from './security/security-layer';
import { SafetyLayer } from './safety/safety-layer';
import { MotionRest } from './motion-rest';
import { SelectAllManager } from './select-all';
import { WebI18nProvider } from '@/lib/i18n';

export function Providers({ children }: { children: React.ReactNode }) {
  React.useEffect(() => {
    // PWA: cache the app shell so previously visited screens open offline.
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);
  return (
    <WebI18nProvider>
      <ThemeProvider>
        <Preferences>
          <TooltipProvider delayDuration={250}>
            <ToastProvider>
              <AuthProvider scope={isWorkplace() ? 'workplace' : 'app'}>
                {children}
                <ClientErrorReporter />
                <AppUpdate />
                <SecurityLayer />
                <SafetyLayer />
              </AuthProvider>
              <AutoTooltips />
              <SelectAllManager />
              <CopyGuard />
              <MotionRest />
              <BrokenImages />
            </ToastProvider>
          </TooltipProvider>
        </Preferences>
      </ThemeProvider>
    </WebI18nProvider>
  );
}
