'use client';
import * as React from 'react';
import { ListOrdered } from 'lucide-react';
import { Button, Card, cn } from '@sampledge/ui';
import { MENU_ORDER_FEATURE, featureUsable } from '@sampledge/contracts';
import { openArrangeMenu } from '@/lib/menu-order';
import { ProfilePrivacy } from '../network/profile-privacy';
import { useT } from '@sampledge/i18n/react';
import { ProfileCard } from './profile-card';
import { PlanUsageCard, useMyEntitlements } from '../plans/usage';
import { LanguageCard } from '../language-picker';
import { ChatThemesCard } from './chat-themes';
import { BrowserNotificationsCard } from './browser-notifications';
import { NotificationSettingsCard } from './notification-settings';
import { CallDiagnosticsCard, CallSoundsCard } from './call-settings';
import { NoiseCancellationCard } from './call-noise';
import { CallVoicesCard } from './call-voice-effects';
import { useFeatures } from '@/lib/features';
import { featureShown } from '@sampledge/contracts';
import { PresencePrivacyCard, QuietHoursCard, StatusCard } from './status';
import { WorkingHoursCard } from './working-hours';
import { PasswordCard } from './password-card';
import { SignInMethodsCard } from './sign-in-methods-card';
import { TwoStepCard } from './two-step-card';
import { DevicesCard } from './devices-card';
import { MySafetyPanel } from '../safety/my-safety';
import { AccountStandingCard } from './safety-parts';
import { MyIntegrationsCard } from './my-integrations-card';
import { ShortcutsSettings } from '../shortcuts/shortcuts-settings';
import { TranslationSettings } from '../translation/translation-settings';
import { HelpBadge, openFeatureGuide } from '../feature-help';
import { ThreatProtectionPanel } from '../security/security-center';
import { useOrgBranding } from '@/lib/org-branding';
import { IconStudio } from '../iconverse/studio';
import type { PersonalPanelId } from './settings-frame';

const INTRO: Record<PersonalPanelId, [string, string]> = {
  settings: ['Account and profile', 'Your details, your plan and what you’ve used.'],
  'settings-privacy': [
    'Status and privacy',
    'Your status, working hours and time zone, quiet hours, and who sees when you’re online or last seen.',
  ],
  'settings-profile-privacy': [
    'Profile privacy & visibility',
    'Who sees each part of your profile, who can write to you, and how your profile looks to others.',
  ],
  'settings-safety': [
    'My Safety & Privacy',
    'What was hidden from you, the people you blocked, the reports you sent, and who can reach you.',
  ],
  'settings-security': [
    'Sign-in and security',
    'Your password, the accounts you sign in with, 2-step verification, your devices and sign-in history.',
  ],
  'settings-threats': [
    'Threat protection',
    'Every file and link is checked for viruses, phishing and hidden dangers before anyone gets it.',
  ],
  'settings-appearance': [
    'Appearance and language',
    'How SampConnect looks for you, chat themes, and the language it speaks.',
  ],
  'settings-icons': [
    'Iconverse Studio',
    'Design your own SampConnect: change every icon, its style, colours and movement.',
  ],
  'settings-notifications': [
    'Notifications and sounds',
    'What alerts you, how, and with which sound, also when the app is closed.',
  ],
  'settings-calls': [
    'Calls',
    'Ringtones, call sounds, noise cancellation, call voices and a quick test of your camera and mic.',
  ],
  'settings-apps': ['Connected apps', 'Apps your admin gave you and your own connection to each.'],
  'settings-translation': [
    'Translation',
    'The language messages are translated into, when Translate shows, and languages you never want translated.',
  ],
  'settings-shortcuts': [
    'Keyboard shortcuts & controls',
    'Pick your own keys for the app and for games. Saved to your account and used on every computer you sign in on.',
  ],
};

/** Settings → Appearance: your own order of the menu (docs/navigation.md). */
function MenuOrderCard() {
  const t = useT();
  const mine = useMyEntitlements({ skipUsage: true });
  if (!featureUsable(mine, MENU_ORDER_FEATURE)) return null;
  return (
    <Card className="mt-6 flex flex-wrap items-center gap-3 p-5" data-testid="menu-order-card">
      <ListOrdered className="size-5 shrink-0 text-accent" aria-hidden />
      <div className="min-w-0 flex-1 basis-48">
        <h3 className="text-label text-text">{t('Arrange menu')}</h3>
        <p className="mt-0.5 text-meta text-text-subtle">
          {t('Put the sections you use most at the top. Only your own menu changes.')}
        </p>
      </div>
      <Button size="sm" variant="secondary" onClick={openArrangeMenu}>
        {t('Arrange')}
      </Button>
    </Card>
  );
}

/** Your own settings, one tab at a time (what the old Settings dialog held, now grouped). */
export function SettingsPanel({ tab, callTest }: { tab: PersonalPanelId; callTest?: boolean }) {
  const t = useT();
  const { branding, themeLocked } = useOrgBranding();
  React.useEffect(() => {
    if (tab !== 'settings-calls' || !callTest) return;
    const id = setTimeout(
      () =>
        document
          .getElementById('call-test')
          ?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
      250,
    );
    return () => clearTimeout(id);
  }, [tab, callTest]);
  const features = useFeatures();
  const [title, description] = INTRO[tab];
  return (
    <main
      className="min-w-0 flex-1 overflow-y-auto px-4 pb-24 pt-5 sm:px-8 md:pb-10"
      data-testid={`settings-panel-${tab}`}
    >
      <div className={cn('mx-auto w-full', tab === 'settings-icons' ? 'max-w-7xl' : 'max-w-3xl')}>
        <h1 className="font-display text-h2 text-text">{t(title)}</h1>
        <p className="mt-1 text-label font-normal text-text-muted">{t(description)}</p>
        <div className="mt-2">
          {tab === 'settings' ? (
            <>
              <ProfileCard />
              <PlanUsageCard />
            </>
          ) : tab === 'settings-privacy' ? (
            <>
              <StatusCard />
              <WorkingHoursCard />
              <QuietHoursCard />
              <PresencePrivacyCard />
            </>
          ) : tab === 'settings-profile-privacy' ? (
            <div className="mt-4">
              <ProfilePrivacy />
            </div>
          ) : tab === 'settings-safety' ? (
            <MySafetyPanel />
          ) : tab === 'settings-security' ? (
            <>
              <PasswordCard />
              <SignInMethodsCard />
              <TwoStepCard />
              <DevicesCard />
              <AccountStandingCard />
            </>
          ) : tab === 'settings-threats' ? (
            <div className="mt-4">
              <ThreatProtectionPanel />
            </div>
          ) : tab === 'settings-appearance' ? (
            <>
              {themeLocked ? (
                <p className="mb-3 mt-4 rounded-lg border border-border bg-surface-sunken px-3 py-2 text-meta text-text-muted">
                  {branding?.organizationName ?? 'Your organization'} sets the theme colours for
                  everyone.
                </p>
              ) : null}
              <LanguageCard />
              <MenuOrderCard />
              <ChatThemesCard />
            </>
          ) : tab === 'settings-icons' ? (
            <IconStudio />
          ) : tab === 'settings-notifications' ? (
            <>
              <BrowserNotificationsCard />
              <NotificationSettingsCard />
            </>
          ) : tab === 'settings-calls' ? (
            <>
              <CallSoundsCard />
              <NoiseCancellationCard />
              {featureShown(features, 'calls.voice_effects') ? <CallVoicesCard /> : null}
              <CallDiagnosticsCard autoRun={!!callTest} />
            </>
          ) : tab === 'settings-shortcuts' ? (
            <ShortcutsSettings />
          ) : tab === 'settings-translation' ? (
            <TranslationSettings />
          ) : (
            <MyIntegrationsCard />
          )}
        </div>
        {tab === 'settings' ? <SupportFooter /> : null}
      </div>
    </main>
  );

  function SupportFooter() {
    return (
      <>
        <button
          type="button"
          onClick={() => openFeatureGuide()}
          className="mt-6 flex w-full items-center gap-3 rounded-xl border border-[#F5B83D]/50 bg-[linear-gradient(135deg,rgba(18,130,92,0.12),rgba(245,184,61,0.10))] p-4 text-left transition-colors hover:border-[#F5B83D]"
        >
          <HelpBadge />
          <span className="min-w-0 flex-1">
            <span className="block text-label text-text">{t('Feature guides')}</span>
            <span className="block text-meta text-text-subtle">
              {t('What each feature does, why it helps, where to find it and how to use it.')}
            </span>
          </span>
        </button>
        {branding?.supportEmail || branding?.supportUrl ? (
          <p className="mt-6 text-meta text-text-muted" data-testid="support-contact">
            Need help? Contact{' '}
            {branding.supportUrl ? (
              <a
                href={branding.supportUrl}
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                {branding.organizationName} support
              </a>
            ) : null}
            {branding.supportUrl && branding.supportEmail ? ' or ' : ''}
            {branding.supportEmail ? (
              <a href={`mailto:${branding.supportEmail}`} className="text-accent hover:underline">
                {branding.supportEmail}
              </a>
            ) : null}
            .
          </p>
        ) : null}
      </>
    );
  }
}
