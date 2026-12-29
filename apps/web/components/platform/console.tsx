'use client';
import { SectionsEditor } from '../plans/sections-editor';
import { IntegrationHealthTab } from './integration-health';
import { SystemHealthHistory } from './system-health';
import { PlanExpiryTab } from './plan-expiry-tab';
import { SystemNoticesTab } from './system-notices';
import { SystemConfigTab } from './system-config';
import { HealthAlertsCard, HealthProblems, useHealthAlerts } from './health-alerts';
import { StorageDefaultsTab } from './storage-console';
import { GameRewardsTab } from './game-rewards';
import { EngagementTab } from './engagement';
import { CalendarTab } from './calendar-tab';
import { JourneyTab } from './journey-tab';
import { CreativeLibraryTab } from './creative-library-tab';
import { SeasonsTab } from './seasons-tab';
import { LearningTab } from './learning-desk';
import * as React from 'react';
import {
  Activity,
  LifeBuoy,
  UserCog,
  LogOut,
  Sparkles,
  Menu,
  Building2,
  CheckCircle2,
  Cpu,
  Crown,
  Database,
  Fingerprint,
  LayoutDashboard,
  type LucideIcon,
  Plug,
  Server,
  Settings2,
  ShieldCheck,
  Bug,
  ShieldBan,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  PLATFORM_ROLE_INFO,
  platformCan,
  type PlatformMe,
  type SecurityIncidentQuery,
  type PlatformOverview,
  type FeatureCategory,
  type PlatformPermission,
} from '@sampledge/contracts';
import { Avatar, Badge, Button, StateView, cn } from '@sampledge/ui';
import { LogoMark } from '../brand';
import { toApiUrl } from '@/lib/config';
import { CatalogTab, PaymentsTab } from '../workspace/billing-screen';
import { IntegrationsScreen } from '../workspace/integrations-screen';
import { PartnersTab } from './partners-tab';
import { PlatformModeration } from '../network/moderation';
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { OrganizationsTab } from './orgs';
import { EmailTab } from './email-tab';
import { AdminsTab, AuditTab } from './people';
import { ActivityTab } from './controls';
import { ContentPolicyTab } from './content-policy';
import { SocialSignInTab } from './social-sign-in';
import { PlansStudio } from '../plans/plans-studio';
import { FeatureCatalogue } from '../plans/feature-catalogue';
import { FeatureControl } from '../plans/feature-control';
import { AddOnsTab } from '../plans/addons';
import { UsersTab } from './directory';
import { SignupTab } from './clients';
import { CommandCentre } from './command-centre';
import { PlatformInsights } from './dashboard';
import { ControlOverviewPanel, SignInSecurityTab } from './control-overview';
import { LegalTab } from './legal';
import {
  PlatformSecurityPolicyView,
  SecurityIncidentsView,
  SecurityOverviewView,
} from '../security/security-center';
import { SafetyAuditTab, SafetyCasesTab, SafetyDictionaryTab, SafetySettingsTab } from './safety';
import {
  SafetyAppealsTab,
  SafetyCategoriesTab,
  SafetyDashboardTab,
  SafetyLanguagesTab,
  SafetyLockedTab,
  SafetyNotificationsTab,
  SafetyReportsTab,
  SafetyViolationsTab,
} from './safety-center';
import { FeatureHelp } from '../feature-help';
import { NetworkTab } from './network-tab';
import { PlatformLiveTab } from './live-tab';
import { PlatformVoiceTab } from '../voice/voice-desk';
import { ConsoleAccountTab } from './account-tab';

export { usePlatformRole } from './api';

/** Old links to the in-app "Console Admin" page: the console now has its own address. */
export function ConsoleMoved() {
  React.useEffect(() => {
    window.location.assign('/console');
  }, []);
  return (
    <main className="grid flex-1 place-items-center p-6 text-center">
      <div className="flex flex-col items-center gap-3">
        <LogoMark className="size-12" />
        <p className="text-label text-text">The SampConnect Console has its own address now.</p>
        <a href="/console" className="text-label text-accent underline">
          Open the console
        </a>
      </div>
    </main>
  );
}

type Tab =
  | 'overview'
  | 'account'
  | 'orgs'
  | 'users'
  | 'activity'
  | 'billing'
  | 'plan-expiry'
  | 'features'
  | 'sections'
  | 'integration-health'
  | 'moderation'
  | 'content'
  | 'learning'
  | 'seasons'
  | 'creative'
  | 'live'
  | 'calendar'
  | 'journey'
  | 'network'
  | 'email'
  | 'integrations'
  | 'partners'
  | 'social'
  | 'admins'
  | 'audit'
  | 'sign-in-security'
  | 'support'
  | 'signup'
  | 'storage'
  | 'games'
  | 'engagement'
  | 'system'
  | 'notices'
  | 'config'
  | 'f-social'
  | 'f-communication'
  | 'f-professional'
  | 'f-workspace'
  | 'f-ai'
  | 'f-personalisation'
  | 'f-platform'
  | 'legal'
  | 'threats-overview'
  | 'threats-incidents'
  | 'threats-policy'
  | 'safety-overview'
  | 'safety-dictionary'
  | 'safety-languages'
  | 'safety-categories'
  | 'safety-cases'
  | 'safety-violations'
  | 'safety-suspended'
  | 'safety-banned'
  | 'safety-appeals'
  | 'safety-notifications'
  | 'safety-settings'
  | 'safety-audit'
  | 'safety-reports';
const TABS: { id: Tab; label: string; needs: PlatformPermission }[] = [
  { id: 'overview', label: 'Command centre', needs: 'overview.view' },
  { id: 'orgs', label: 'Client workspaces', needs: 'orgs.view' },
  { id: 'signup', label: 'Who creates workspaces', needs: 'orgs.view' },
  { id: 'storage', label: 'Storage', needs: 'orgs.view' },
  { id: 'system', label: 'System health', needs: 'overview.view' },
  { id: 'notices', label: 'Maintenance & announcements', needs: 'overview.view' },
  { id: 'config', label: 'Drafts & versions', needs: 'overview.view' },
  { id: 'users', label: 'Users & identity', needs: 'support.view' },
  { id: 'sign-in-security', label: 'Sign-in security', needs: 'orgs.view' },
  { id: 'activity', label: 'Activity', needs: 'activity.view' },
  { id: 'billing', label: 'Plans & billing', needs: 'billing.manage' },
  { id: 'plan-expiry', label: 'Plan expiry', needs: 'billing.manage' },
  { id: 'features', label: 'Feature management', needs: 'overview.view' },
  { id: 'sections', label: 'Sections & menus', needs: 'overview.view' },
  { id: 'support', label: 'Your Voice', needs: 'support.view' },
  { id: 'moderation', label: 'Network reports', needs: 'moderation' },
  { id: 'threats-overview', label: 'Threat overview', needs: 'security.review' },
  { id: 'threats-incidents', label: 'Incidents & quarantine', needs: 'security.review' },
  { id: 'threats-policy', label: 'Security rules & scanner', needs: 'security.review' },
  { id: 'safety-overview', label: 'Safety dashboard', needs: 'safety.review' },
  { id: 'safety-dictionary', label: 'Restricted keywords library', needs: 'safety.review' },
  { id: 'safety-languages', label: 'Multilingual moderation', needs: 'safety.review' },
  { id: 'safety-categories', label: 'Moderation categories', needs: 'safety.review' },
  { id: 'safety-cases', label: 'Review queue', needs: 'safety.review' },
  { id: 'safety-violations', label: 'Violation history', needs: 'safety.review' },
  { id: 'safety-suspended', label: 'Users and suspensions', needs: 'safety.review' },
  { id: 'safety-banned', label: 'Permanently disabled', needs: 'safety.review' },
  { id: 'safety-appeals', label: 'User appeals', needs: 'safety.review' },
  { id: 'safety-notifications', label: 'Security notifications', needs: 'safety.review' },
  { id: 'safety-settings', label: 'Enforcement settings', needs: 'safety.review' },
  { id: 'safety-audit', label: 'Audit logs', needs: 'safety.review' },
  { id: 'safety-reports', label: 'Safety reports', needs: 'safety.review' },
  { id: 'content', label: 'Content', needs: 'content.manage' },
  { id: 'live', label: 'Vibe Live', needs: 'content.manage' },
  { id: 'seasons', label: 'Occasion themes', needs: 'content.manage' },
  { id: 'creative', label: 'Creative library', needs: 'content.manage' },
  { id: 'calendar', label: 'Global calendar', needs: 'content.manage' },
  { id: 'email', label: 'Email (SMTP)', needs: 'integrations.manage' },
  { id: 'integrations', label: 'Integrations', needs: 'integrations.manage' },
  { id: 'partners', label: 'Connected apps', needs: 'integrations.manage' },
  { id: 'integration-health', label: 'Workspace integrations', needs: 'orgs.view' },
  { id: 'social', label: 'Social sign-in', needs: 'integrations.manage' },
  { id: 'admins', label: 'Console Admins', needs: 'overview.view' },
  { id: 'audit', label: 'Audit log', needs: 'audit.view' },
  { id: 'legal', label: 'Legal requests', needs: 'overview.view' },
  { id: 'f-social', label: 'Social features', needs: 'overview.view' },
  { id: 'f-communication', label: 'Chat, calls & alerts', needs: 'overview.view' },
  { id: 'f-professional', label: 'Professional features', needs: 'overview.view' },
  { id: 'f-workspace', label: 'Workspace features', needs: 'overview.view' },
  { id: 'f-ai', label: 'AI features', needs: 'overview.view' },
  { id: 'f-personalisation', label: 'Themes, icons & looks', needs: 'overview.view' },
  { id: 'f-platform', label: 'Storage & uploads', needs: 'overview.view' },
  { id: 'learning', label: 'My Learning Hub', needs: 'overview.view' },
  { id: 'games', label: 'Game rewards', needs: 'games.manage' },
  { id: 'engagement', label: 'Streaks & rewards', needs: 'engagement.manage' },
  { id: 'journey', label: 'My Journey', needs: 'engagement.manage' },
  { id: 'network', label: 'Network settings', needs: 'network.manage' },
  { id: 'account', label: 'My account', needs: 'overview.view' },
];

/** Feature catalogue sections: which categories each console group shows. */
const FEATURE_SECTIONS: Partial<Record<Tab, FeatureCategory[]>> = {
  'f-social': ['social'],
  'f-communication': ['messaging', 'calls', 'notifications'],
  'f-professional': ['professional'],
  'f-workspace': ['workspace'],
  'f-ai': ['ai'],
  'f-personalisation': ['personalisation'],
  'f-platform': ['storage'],
};

/**
 * Console navigation (docs/entitlements.md → Console layout): Kunal's sections A–H, with the
 * earlier product-area groups (social, communication, professional, AI, personalisation)
 * merged into "Features & modules". Every section has its own colour and 3D tile.
 */
const GROUPS: {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  color: string;
  tabs: Tab[];
}[] = [
  {
    id: 'overview',
    label: 'Overview',
    hint: 'Command centre',
    icon: LayoutDashboard,
    color: '#10b981',
    tabs: ['overview'],
  },
  {
    id: 'orgs',
    label: 'Organizations',
    hint: 'Clients and their workspaces',
    icon: Building2,
    color: '#3b82f6',
    tabs: ['orgs', 'signup', 'storage'],
  },
  {
    id: 'users',
    label: 'Users & access',
    hint: 'People, Console Admins, roles',
    icon: Fingerprint,
    color: '#8b5cf6',
    tabs: ['users', 'admins'],
  },
  {
    id: 'billing',
    label: 'Subscriptions & billing',
    hint: 'Plans, add-ons, prices, payments',
    icon: Wallet,
    color: '#22c55e',
    tabs: ['billing', 'plan-expiry'],
  },
  {
    id: 'modules',
    label: 'Features & modules',
    hint: 'Social, chat, calls, AI, looks',
    icon: Sparkles,
    color: '#ec4899',
    tabs: [
      'features',
      'sections',
      'f-social',
      'f-communication',
      'f-professional',
      'f-workspace',
      'f-ai',
      'f-personalisation',
      'learning',
      'games',
      'engagement',
      'network',
      'live',
      'journey',
    ],
  },
  {
    id: 'config',
    label: 'Platform configuration',
    hint: 'Email, integrations, content',
    icon: Settings2,
    color: '#0ea5e9',
    tabs: [
      'email',
      'integrations',
      'partners',
      'integration-health',
      'social',
      'content',
      'seasons',
      'creative',
      'calendar',
      'f-platform',
    ],
  },
  {
    id: 'security',
    label: 'Security & compliance',
    hint: 'Audit, activity, legal requests',
    icon: ShieldCheck,
    color: '#14b8a6',
    tabs: ['audit', 'sign-in-security', 'activity', 'legal'],
  },
  {
    id: 'threats',
    label: 'Security Command Center',
    hint: 'Viruses, dangerous links, quarantine, rules',
    icon: Bug,
    color: '#2f80ed',
    tabs: ['threats-overview', 'threats-incidents', 'threats-policy'],
  },
  {
    id: 'safety',
    label: 'Safety & Misconduct Control Center',
    hint: 'Warnings, suspensions, unblock, appeals',
    icon: ShieldBan,
    color: '#ef4444',
    tabs: [
      'safety-overview',
      'safety-dictionary',
      'safety-languages',
      'safety-categories',
      'safety-cases',
      'safety-violations',
      'safety-suspended',
      'safety-banned',
      'safety-appeals',
      'safety-notifications',
      'safety-settings',
      'safety-audit',
      'safety-reports',
      'moderation',
    ],
  },
  {
    id: 'system',
    label: 'System management',
    hint: 'Health, maintenance, announcements',
    icon: Server,
    color: '#f59e0b',
    tabs: ['system', 'notices', 'config'],
  },
  {
    id: 'support',
    label: 'Support & notifications',
    hint: 'Help requests from workspaces',
    icon: LifeBuoy,
    color: '#f43f5e',
    tabs: ['support'],
  },
  {
    id: 'account',
    label: 'My account',
    hint: 'Password, two-step verification',
    icon: UserCog,
    color: '#64748b',
    tabs: ['account'],
  },
];

export const gb = (b: number) =>
  b >= 1024 ** 4
    ? `${(b / 1024 ** 4).toFixed(1)} TB`
    : b >= 1024 ** 3
      ? `${(b / 1024 ** 3).toFixed(1)} GB`
      : `${Math.round(b / 1024 ** 2)} MB`;
export const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
export const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—';
const n = (v: number) => v.toLocaleString();

/**
 * The SampConnect Console: everything about running SampConnect itself, for Console Admins.
 * Tabs follow the person's platform role; every list updates live when another admin acts.
 */
export function PlatformConsole({
  me,
  online,
  account,
}: {
  me: PlatformMe;
  online: boolean;
  /** The signed-in operator, shown in the console's own sidebar. */
  account: { name: string; email: string; avatarUrl: string | null; onSignOut: () => void };
}) {
  const tabs = TABS.filter((t) => platformCan(me.role, t.needs));
  const [tab, setTab] = React.useState<Tab>('overview');
  const [safetyFilter, setSafetyFilter] = React.useState<string>();
  // Links in emails open their section (/console?tab=system).
  React.useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    if (TABS.some((t) => t.id === wanted)) setTab(wanted as Tab);
  }, []);
  const alerts = useHealthAlerts();
  const [orgFocus, setOrgFocus] = React.useState<string | null>(null);
  /** "New client" on the Command centre opens Organizations with the New client form open. */
  const [threats, setThreats] = React.useState<SecurityIncidentQuery>({});
  const [newClient, setNewClient] = React.useState(false);
  const [navOpen, setNavOpen] = React.useState(false);
  const current = tabs.some((t) => t.id === tab) ? tab : 'overview';
  const open = (t: Tab) => {
    setTab(t);
    setNavOpen(false);
    setSafetyFilter(undefined);
    if (t !== 'orgs') setOrgFocus(null);
  };
  const groups = GROUPS.map((g) => ({
    ...g,
    visible: g.tabs
      .map((id) => tabs.find((t) => t.id === id))
      .filter((t): t is (typeof tabs)[number] => !!t),
  })).filter((g) => g.visible.length);
  const group = groups.find((g) => g.tabs.includes(current));
  const GroupIcon = group?.icon ?? LayoutDashboard;
  return (
    <div className="flex h-dvh min-h-0 w-full overflow-hidden bg-bg" data-testid="platform-console">
      {navOpen ? (
        <button
          aria-label="Close menu"
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setNavOpen(false)}
        />
      ) : null}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-[272px] shrink-0 flex-col border-r border-border bg-surface/95 backdrop-blur-xl transition-transform duration-300 lg:static lg:translate-x-0',
          navOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-center gap-3 px-5 pb-4 pt-5">
          <LogoMark className="size-10 drop-shadow-sm" />
          <div className="min-w-0">
            <p className="font-display text-h3 leading-tight text-text">SampConnect</p>
            <p className="flex items-center gap-1 text-meta font-medium uppercase tracking-[0.14em] text-accent">
              <Crown className="size-3.5" aria-hidden /> Console
            </p>
          </div>
        </div>
        <nav aria-label="Console sections" className="flex-1 overflow-y-auto px-3 pb-3">
          <ul className="flex flex-col gap-0.5">
            {groups.map((g, i) => {
              const Icon = g.icon;
              const on = g.id === group?.id;
              return (
                <li
                  key={g.id}
                  style={{ animationDelay: `${i * 25}ms` }}
                  className="sc-console-item"
                >
                  <button
                    onClick={() => open(g.visible[0]!.id)}
                    aria-current={on ? 'page' : undefined}
                    className={cn(
                      'group relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-label transition-colors duration-200',
                      on
                        ? 'text-text'
                        : 'text-text-muted hover:bg-surface-raised/70 hover:text-text',
                    )}
                    style={on ? { background: `${g.color}1f` } : undefined}
                  >
                    {on ? (
                      <span
                        className="absolute inset-y-1.5 left-0 w-1 rounded-full"
                        style={{ background: g.color }}
                        aria-hidden
                      />
                    ) : null}
                    <span
                      className="sc-console-tile size-8 shrink-0 rounded-[10px]"
                      style={{ ['--tile' as string]: g.color }}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block">{g.label}</span>
                      <span className="block truncate text-[11px] font-normal text-text-subtle">
                        {g.hint}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-border p-3">
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
            <Avatar
              size="sm"
              name={account.name}
              src={account.avatarUrl ? toApiUrl(account.avatarUrl) : null}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-label text-text">{account.name}</p>
              <p className="truncate text-meta text-text-subtle">
                {PLATFORM_ROLE_INFO[me.role].label}
              </p>
            </div>
          </div>
          <div className="mt-2">
            <button
              onClick={account.onSignOut}
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-border text-meta text-text-muted hover:text-danger"
              data-testid="console-sign-out"
            >
              <LogOut className="size-3.5" aria-hidden /> Sign out
            </button>
          </div>
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="relative z-20 flex min-h-[64px] shrink-0 items-center gap-3 border-b border-border bg-surface/40 px-4 backdrop-blur-xl sm:px-6">
          <button
            className="grid size-9 place-items-center rounded-md border border-border text-text-muted lg:hidden"
            aria-label="Open menu"
            onClick={() => setNavOpen(true)}
          >
            <Menu className="size-4" />
          </button>
          <span
            className="sc-console-tile size-10 shrink-0"
            style={{ ['--tile' as string]: group?.color ?? '#10b981' }}
          >
            <GroupIcon className="size-5" />
          </span>
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate font-display text-h3 text-text">
              {group?.label ?? 'Overview'}
            </h1>
            <FeatureHelp id="platform" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <HealthProblems open={alerts.view?.open ?? []} onOpen={() => open('system')} />
            {!online ? <Badge tone="warning">Offline</Badge> : null}
            <Badge tone="accent" className="hidden sm:inline-flex">
              {PLATFORM_ROLE_INFO[me.role].label}
            </Badge>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div
            key={group?.id}
            className="sc-console-page mx-auto w-full max-w-6xl px-4 py-6 sm:px-6"
          >
            {group && group.visible.length > 1 ? (
              <div
                role="tablist"
                aria-label={group.label}
                className={cn(
                  'mb-5 flex w-fit max-w-full gap-1 rounded-lg border border-border bg-surface p-1',
                  // Thirteen sections: all in sight on a computer, one swipeable row on a phone.
                  group.id === 'safety'
                    ? 'overflow-x-auto max-md:scroll-fade-x md:flex-wrap'
                    : 'overflow-x-auto scroll-fade-x',
                )}
              >
                {group.visible.map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    aria-selected={current === t.id}
                    onClick={() => open(t.id)}
                    className={cn(
                      'h-8 shrink-0 rounded-md px-3 text-label transition-colors',
                      current === t.id
                        ? 'bg-surface-raised text-text shadow-sm'
                        : 'text-text-muted hover:text-text',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            ) : null}
            {!online && current !== 'overview' ? (
              <p className="mb-4 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-meta text-text">
                You’re offline. The console shows what it last loaded; changes need a connection.
              </p>
            ) : null}
            {current === 'overview' ? (
              <OverviewTab
                me={me}
                online={online}
                name={account.name}
                onOpen={(t, org) => {
                  if (t === 'orgs:new') {
                    setTab('orgs');
                    setOrgFocus(null);
                    setNewClient(true);
                    return;
                  }
                  setTab(t);
                  setOrgFocus(org ?? null);
                }}
              />
            ) : current === 'account' ? (
              <ConsoleAccountTab me={me} account={account} online={online} />
            ) : current === 'orgs' ? (
              <OrganizationsTab
                me={me}
                online={online}
                focus={orgFocus}
                onFocus={setOrgFocus}
                startNewClient={newClient}
                onNewClientStarted={() => setNewClient(false)}
              />
            ) : current === 'users' ? (
              <UsersTab
                me={me}
                online={online}
                onOpenOrg={
                  platformCan(me.role, 'orgs.view')
                    ? (id) => (setTab('orgs'), setOrgFocus(id))
                    : undefined
                }
              />
            ) : current === 'activity' ? (
              <ActivityTab
                me={me}
                online={online}
                onOpenOrg={(id) => (setTab('orgs'), setOrgFocus(id))}
              />
            ) : current === 'billing' ? (
              <PlansAndBilling
                canEdit={online && platformCan(me.role, 'billing.manage')}
                onOpenDraft={() => open('config')}
              />
            ) : current === 'integration-health' ? (
              <IntegrationHealthTab />
            ) : current === 'sections' ? (
              <SectionsEditor
                canEdit={online && platformCan(me.role, 'billing.manage')}
                onOpenDraft={() => open('config')}
              />
            ) : current === 'features' ? (
              <FeatureControl
                canEdit={online && platformCan(me.role, 'billing.manage')}
                onOpenDraft={() => open('config')}
              />
            ) : FEATURE_SECTIONS[current] ? (
              <FeatureCatalogue
                key={current}
                only={FEATURE_SECTIONS[current]}
                canEdit={online && platformCan(me.role, 'billing.manage')}
              />
            ) : current === 'support' ? (
              <PlatformVoiceTab manage={platformCan(me.role, 'content.manage')} />
            ) : current === 'threats-overview' ? (
              <SecurityOverviewView
                where="platform"
                onOpen={(q) => {
                  setThreats(q);
                  open('threats-incidents');
                }}
              />
            ) : current === 'threats-incidents' ? (
              <SecurityIncidentsView
                key={JSON.stringify(threats)}
                where="platform"
                start={threats}
              />
            ) : current === 'threats-policy' ? (
              <PlatformSecurityPolicyView />
            ) : current === 'safety-overview' ? (
              <SafetyDashboardTab
                me={me}
                online={online}
                onOpen={(t, f) => (setSafetyFilter(f), setTab(t as Tab))}
              />
            ) : current === 'safety-cases' ? (
              <SafetyCasesTab me={me} online={online} />
            ) : current === 'safety-suspended' || current === 'safety-banned' ? (
              <SafetyLockedTab
                key={current}
                view={current === 'safety-banned' ? 'banned' : 'suspended'}
                filter={safetyFilter}
                me={me}
                online={online}
              />
            ) : current === 'safety-violations' ? (
              <SafetyViolationsTab />
            ) : current === 'safety-notifications' ? (
              <SafetyNotificationsTab onOpen={(t) => setTab(t as Tab)} />
            ) : current === 'safety-reports' ? (
              <SafetyReportsTab />
            ) : current === 'safety-categories' ? (
              <SafetyCategoriesTab me={me} online={online} />
            ) : current === 'safety-appeals' ? (
              <SafetyAppealsTab me={me} online={online} />
            ) : current === 'safety-dictionary' ? (
              <SafetyDictionaryTab me={me} online={online} />
            ) : current === 'safety-languages' ? (
              <SafetyLanguagesTab me={me} online={online} />
            ) : current === 'safety-settings' ? (
              <SafetySettingsTab me={me} online={online} />
            ) : current === 'safety-audit' ? (
              <SafetyAuditTab />
            ) : current === 'moderation' ? (
              <PlatformModeration online={online} />
            ) : current === 'content' ? (
              <ContentPolicyTab me={me} online={online} />
            ) : current === 'live' ? (
              <PlatformLiveTab online={online} />
            ) : current === 'seasons' ? (
              <SeasonsTab online={online} />
            ) : current === 'creative' ? (
              <CreativeLibraryTab online={online} />
            ) : current === 'learning' ? (
              <LearningTab online={online} canEdit={platformCan(me.role, 'content.manage')} />
            ) : current === 'journey' ? (
              <JourneyTab online={online} />
            ) : current === 'network' ? (
              <NetworkTab online={online} />
            ) : current === 'calendar' ? (
              <CalendarTab online={online} />
            ) : current === 'integrations' ? (
              <div className="flex flex-col gap-3">
                <p className="text-meta text-text-muted">
                  Platform defaults: every organization without its own settings uses these. Stored
                  encrypted in the database; changes apply immediately.
                </p>
                <IntegrationsScreen online={online} platform />
              </div>
            ) : current === 'email' ? (
              <EmailTab online={online} />
            ) : current === 'partners' ? (
              <PartnersTab online={online} />
            ) : current === 'social' ? (
              <SocialSignInTab
                me={me}
                online={online}
                onOpenIntegrations={() => setTab('integrations')}
              />
            ) : current === 'sign-in-security' ? (
              <SignInSecurityTab
                me={me}
                online={online}
                onOpenOrg={(id) => (setTab('orgs'), setOrgFocus(id))}
              />
            ) : current === 'legal' ? (
              <LegalTab me={me} online={online} />
            ) : current === 'admins' ? (
              <AdminsTab me={me} online={online} />
            ) : current === 'games' ? (
              <GameRewardsTab online={online} />
            ) : current === 'engagement' ? (
              <EngagementTab online={online} />
            ) : current === 'storage' ? (
              <StorageDefaultsTab canEdit={platformCan(me.role, 'orgs.manage') && online} />
            ) : current === 'signup' ? (
              <SignupTab me={me} online={online} />
            ) : current === 'config' ? (
              <SystemConfigTab me={me} online={online} />
            ) : current === 'plan-expiry' ? (
              <PlanExpiryTab online={online} />
            ) : current === 'notices' ? (
              <SystemNoticesTab me={me} online={online} />
            ) : current === 'system' ? (
              <OverviewTab
                me={me}
                online={online}
                view="system"
                onOpen={(t) => open(t === 'orgs:new' ? 'orgs' : t)}
              />
            ) : (
              <AuditTab onOpenOrg={(id) => (setTab('orgs'), setOrgFocus(id))} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

// ─── plans & billing ────────────────────────────────────────────────────────

type PlansView = 'studio' | 'addons' | 'prices' | 'payments';

/** Plan studio (features and limits), add-ons, prices and seats, and online payments. */
function PlansAndBilling({ canEdit, onOpenDraft }: { canEdit: boolean; onOpenDraft: () => void }) {
  const [v, setV] = React.useState<PlansView>('studio');
  const views: { id: PlansView; label: string }[] = [
    { id: 'studio', label: 'Plan studio' },
    { id: 'addons', label: 'Add-ons' },
    { id: 'prices', label: 'Prices, seats and trials' },
    { id: 'payments', label: 'Online payments' },
  ];
  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        aria-label="Plans and billing"
        className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg border border-border bg-surface p-1 scroll-fade-x"
      >
        {views.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={v === x.id}
            onClick={() => setV(x.id)}
            className={cn(
              'h-8 shrink-0 rounded-md px-3 text-label transition-colors',
              v === x.id
                ? 'bg-surface-raised text-text shadow-sm'
                : 'text-text-muted hover:text-text',
            )}
          >
            {x.label}
          </button>
        ))}
      </div>
      {v === 'studio' ? (
        <PlansStudio canEdit={canEdit} onOpenDraft={onOpenDraft} />
      ) : v === 'addons' ? (
        <AddOnsTab canEdit={canEdit} />
      ) : v === 'prices' ? (
        <CatalogTab onChanged={async () => undefined} />
      ) : (
        <PaymentsTab onChanged={async () => undefined} />
      )}
    </div>
  );
}

// ─── overview ───────────────────────────────────────────────────────────────

function OverviewTab({
  me,
  online,
  onOpen,
  name,
  view = 'overview',
}: {
  me: PlatformMe;
  online: boolean;
  /** 'orgs:new' = Organizations with the New client form open. */
  onOpen: (t: Tab | 'orgs:new', org?: string) => void;
  /** The operator's name, for the greeting. */
  name?: string;
  /** 'system' shows the health board (System management). */
  view?: 'overview' | 'system';
}) {
  const api = usePlatformApi();
  const [o, setO] = React.useState<PlatformOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api
      .overview()
      .then((x) => {
        setO(x);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs', 'billing', 'admins'], () => load());
  // Health numbers move on their own: refresh every 30 seconds while open.
  React.useEffect(() => {
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  if (!o)
    return error ? (
      <StateView
        state={online ? 'error' : 'offline'}
        description={error}
        action={
          <Button variant="secondary" onClick={load}>
            Try again
          </Button>
        }
      />
    ) : (
      <StateView state="loading" title="Loading the platform" />
    );

  const maxSignup = Math.max(1, ...o.signups.map((s) => s.count));
  const maxPlan = Math.max(1, ...o.plans.map((p) => p.organizations));
  const h = o.health;
  const healthy = h.mongo.ok && h.redis.ok && h.migrations.pending.length === 0;

  if (view === 'system')
    return (
      <div className="flex flex-col gap-6" data-testid="platform-system">
        <HealthAlertsCard me={me} online={online} />
        <section
          className="rounded-xl border border-border bg-surface p-5"
          data-testid="platform-health"
        >
          <div className="flex items-center gap-2">
            <Server className="size-4 text-accent" aria-hidden />
            <h2 className="text-label text-text">Health</h2>
            <Badge tone={healthy ? 'success' : 'danger'}>
              {healthy ? 'All systems normal' : 'Attention needed'}
            </Badge>
            <span className="ml-auto text-meta text-text-subtle">
              API {h.api.version} · Node {h.api.node} · up {uptime(h.api.uptimeSeconds)}
            </span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <HealthItem
              icon={Database}
              label="Database"
              ok={h.mongo.ok}
              detail={h.mongo.ok ? `${h.mongo.latencyMs} ms` : 'unreachable'}
            />
            <HealthItem
              icon={Cpu}
              label="Cache and live updates"
              ok={h.redis.ok}
              detail={
                h.redis.ok
                  ? `${h.redis.latencyMs} ms · ${n(h.realtime.sockets)} live connection${h.realtime.sockets === 1 ? '' : 's'}`
                  : 'unreachable'
              }
            />
            <HealthItem
              icon={Server}
              label="Database migrations"
              ok={h.migrations.pending.length === 0}
              detail={
                h.migrations.pending.length
                  ? `${h.migrations.pending.length} waiting: ${h.migrations.pending.join(', ')}`
                  : `${h.migrations.applied} applied`
              }
            />
            <HealthItem
              icon={Activity}
              label="Requests since start"
              ok={h.http.requests === 0 || h.http.serverErrors / h.http.requests < 0.01}
              detail={`${n(h.http.requests)} · ${n(h.http.serverErrors)} server errors`}
            />
          </div>
          <h3 className="mt-5 flex items-center gap-2 text-meta font-medium uppercase tracking-wide text-text-subtle">
            <Plug className="size-3.5" aria-hidden /> Platform integrations
          </h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {h.integrations.map((i) => (
              <li key={i.providerId}>
                <Badge
                  tone={
                    !i.enabled ? 'neutral' : i.lastTest && !i.lastTest.ok ? 'danger' : 'success'
                  }
                  title={i.lastTest ? `Last test ${when(i.lastTest.at)}` : 'Not tested'}
                >
                  {i.name}
                  {!i.enabled ? ' · off' : i.lastTest && !i.lastTest.ok ? ' · failing' : ''}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
        <SystemHealthHistory />
        {me.bootstrap ? (
          <p className="text-meta text-text-subtle">
            You became the first Console Admin from the PLATFORM_ADMIN_EMAILS server setting. Add
            more Console Admins in Console Admins; the setting is only used while there is no
            Console Admin.
          </p>
        ) : null}
      </div>
    );

  return (
    <div className="flex flex-col gap-6" data-testid="platform-overview">
      <CommandCentre
        o={o}
        name={name ?? ''}
        healthy={healthy}
        can={(p) => platformCan(me.role, p)}
        onOpen={(t) => onOpen(t as Tab | 'orgs:new')}
      />
      <ControlOverviewPanel
        me={me}
        onOpenOrg={platformCan(me.role, 'orgs.view') ? (id) => onOpen('orgs', id) : undefined}
        onOpenAudit={platformCan(me.role, 'audit.view') ? () => onOpen('audit') : undefined}
        onOpenFeatures={() => onOpen('features')}
      />
      <PlatformInsights
        onOpenOrg={platformCan(me.role, 'orgs.view') ? (id) => onOpen('orgs', id) : undefined}
        onOpenUsers={platformCan(me.role, 'support.view') ? () => onOpen('users') : undefined}
      />
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-xl border border-border bg-surface p-5 lg:col-span-3">
          <h2 className="text-label text-text">New organizations, last 30 days</h2>
          <div
            className="mt-4 flex h-32 items-end gap-[3px]"
            role="img"
            aria-label={`${o.organizations.newLast30Days} new organizations in the last 30 days`}
          >
            {o.signups.map((s) => (
              <div
                key={s.day}
                title={`${day(s.day)}: ${s.count}`}
                className="flex-1 rounded-t-sm bg-accent/80"
                style={{
                  height: `${Math.max(3, (s.count / maxSignup) * 100)}%`,
                  opacity: s.count ? 1 : 0.25,
                }}
              />
            ))}
          </div>
          <div className="mt-2 flex justify-between text-meta text-text-subtle">
            <span>{day(o.signups[0]!.day)}</span>
            <span>Today</span>
          </div>
        </section>
        <section className="rounded-xl border border-border bg-surface p-5 lg:col-span-2">
          <h2 className="text-label text-text">Organizations by plan</h2>
          <ul className="mt-4 flex flex-col gap-3">
            {o.plans.map((p) => (
              <li key={p.planId ?? 'none'}>
                <div className="flex justify-between text-meta">
                  <span className="text-text">{p.name}</span>
                  <span className="text-text-muted">{n(p.organizations)}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-surface-sunken">
                  <div
                    className={cn('h-2 rounded-full', p.planId ? 'bg-accent' : 'bg-border-strong')}
                    style={{ width: `${(p.organizations / maxPlan) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

const uptime = (s: number) =>
  s >= 86_400
    ? `${Math.floor(s / 86_400)}d ${Math.floor((s % 86_400) / 3600)}h`
    : s >= 3600
      ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
      : `${Math.floor(s / 60)}m`;

function HealthItem({
  icon: Icon,
  label,
  ok,
  detail,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  ok: boolean;
  detail: string;
}) {
  return (
    <div className="flex gap-3 rounded-lg border border-border bg-surface-sunken/50 p-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-text-muted" />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-label text-text">
          {label}
          {ok ? (
            <CheckCircle2 className="size-3.5 text-success" aria-label="OK" />
          ) : (
            <XCircle className="size-3.5 text-danger" aria-label="Problem" />
          )}
        </p>
        <p className="break-words text-meta text-text-muted">{detail}</p>
      </div>
    </div>
  );
}
