'use client';
import { BrandFoot } from '../brand';
import * as React from 'react';
import { ListOrdered, Search } from 'lucide-react';
import { Button, Card, cn, ZonePanel } from '@sampledge/ui';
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
import { MenuGlyph } from '../iconverse/icon-view';
import { IconStudio } from '../iconverse/studio';
import { settingsTabs, type ModuleDef, type ModuleId } from './modules';

/**
 * The one Settings area (docs/settings.md): a grouped side list of every settings tab the person
 * may open (their own settings, app and communication, and the workspace areas the owner or a
 * delegated admin manages), with the open tab on the right. On a phone-width window the groups
 * become a row of chips on top. Each tab is a section id, so the address bar (?s=<tab>), Back,
 * refresh and links keep the tab.
 */
export function SettingsFrame({
  active,
  menu,
  onSelect,
  children,
}: {
  /** The open Settings tab, or null when the open section isn't part of Settings. */
  active: ModuleId | null;
  /** The menu the person sees (already filtered by who may open what). */
  menu: ModuleDef[];
  onSelect: (id: ModuleId) => void;
  children: React.ReactNode;
}) {
  const t = useT();
  const [q, setQ] = React.useState('');
  const groups = React.useMemo(() => settingsTabs(menu), [menu]);
  // Narrow windows: bring the open tab's chip into view (links can open any tab).
  React.useEffect(() => {
    if (!active) return;
    document
      .querySelector(`[data-testid="settings-chip-${active}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [active]);
  if (!active) return <>{children}</>;
  const needle = q.trim().toLowerCase();
  const shown = groups
    .map((g) => ({
      ...g,
      tabs: needle
        ? g.tabs.filter((m) =>
            `${t(m.tabLabel ?? m.label)} ${m.hint ? t(m.hint) : ''} ${t(g.group.label)}`
              .toLowerCase()
              .includes(needle),
          )
        : g.tabs,
    }))
    .filter((g) => g.tabs.length);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:flex-row" data-testid="settings-area">
      {/* Wide screens: grouped side list */}
      <ZonePanel
        as="nav"
        zone="list"
        aria-label={t('Settings')}
        className="hidden w-[272px] shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-surface-glass p-3 backdrop-blur-xl lg:flex"
      >
        <label className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-meta text-text-muted focus-within:border-accent">
          <Search className="size-4 shrink-0" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Find a setting')}
            aria-label={t('Find a setting')}
            data-testid="settings-find"
            className="min-w-0 flex-1 bg-transparent text-label text-text outline-none placeholder:text-text-subtle"
          />
        </label>
        {shown.map((g) => (
          <div key={g.group.id} data-testid={`settings-group-${g.group.id}`}>
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
              {t(g.group.label)}
            </p>
            <ul className="flex flex-col gap-0.5">
              {g.tabs.map((m) => {
                const on = m.id === active;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(m.id)}
                      aria-current={on ? 'page' : undefined}
                      data-testid={`settings-tab-${m.id}`}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors',
                        on ? 'bg-accent/12 text-text' : 'text-text-muted hover:bg-surface-raised',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-md border',
                          on
                            ? 'border-accent/40 bg-accent/15 text-accent'
                            : 'border-border bg-surface text-text-muted',
                        )}
                      >
                        <MenuGlyph section={m.id} icon={m.icon} className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-label text-text">
                          {t(m.tabLabel ?? m.label)}
                        </span>
                        {m.hint ? (
                          <span className="block truncate text-meta text-text-subtle">
                            {t(m.hint)}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {!shown.length ? (
          <p className="px-2 text-meta text-text-subtle">{t('No setting matches that.')}</p>
        ) : null}
        <BrandFoot className="mt-auto" />
      </ZonePanel>
      {/* Narrow screens: one scrolling row of chips */}
      <ZonePanel
        as="div"
        zone="list"
        role="tablist"
        aria-label={t('Settings')}
        className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-surface-glass px-3 py-2 backdrop-blur-xl scroll-fade-x scrollbar-none lg:hidden"
      >
        {groups.flatMap((g, gi) => [
          gi > 0 ? (
            <span key={`sep-${g.group.id}`} className="mx-1 h-5 w-px shrink-0 bg-border" />
          ) : null,
          ...g.tabs.map((m) => {
            const on = m.id === active;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => onSelect(m.id)}
                data-testid={`settings-chip-${m.id}`}
                className={cn(
                  'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta',
                  on
                    ? 'border-accent bg-accent/15 text-text'
                    : 'border-border bg-surface text-text-muted',
                )}
              >
                <MenuGlyph
                  section={m.id}
                  icon={m.icon}
                  size={14}
                  className={cn('size-3.5', on && 'text-accent')}
                />
                {t(m.tabLabel ?? m.label)}
              </button>
            );
          }),
        ])}
      </ZonePanel>
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
}

/** The Settings tabs that are your own settings (the workspace tabs are their own screens). */
export const PERSONAL_PANEL_IDS = [
  'settings',
  'settings-appearance',
  'settings-icons',
  'settings-notifications',
  'settings-calls',
  'settings-privacy',
  'settings-profile-privacy',
  'settings-security',
  'settings-safety',
  'settings-threats',
  'settings-apps',
  'settings-shortcuts',
  'settings-translation',
] as const;
export type PersonalPanelId = (typeof PERSONAL_PANEL_IDS)[number];
export const isPersonalPanel = (id: string): id is PersonalPanelId =>
  (PERSONAL_PANEL_IDS as readonly string[]).includes(id);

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
