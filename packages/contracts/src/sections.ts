import { z } from 'zod';

/**
 * Sections & menus (docs/feature-allocation.md → Sections and menus): the console names, orders
 * and hides the app's menu sections for everyone, and each section follows the features it
 * needs, so a feature SampConnect turned off takes its menu entry with it (locked features
 * show a lock). Web and phone read both from GET /v1/me/entitlements.
 */
export type NavSectionSide = 'work' | 'social' | 'business';

export interface NavSectionDef {
  /** The web menu id (apps/web modules.ts); the phone maps its tabs and More rows to it. */
  id: string;
  label: string;
  side: NavSectionSide;
  /** Features the section is for: hidden when every one is off, locked when none is on. */
  features: string[];
  /** Where a side opens: can be renamed and moved, never hidden. */
  required?: boolean;
  /** Registered ahead of its screen; the console says so. Remove when the section ships. */
  planned?: boolean;
}

export const NAV_SECTIONS: NavSectionDef[] = [
  { id: 'messages', label: 'Messages', side: 'work', features: ['messaging.chat'], required: true },
  {
    id: 'calls',
    label: 'Calls',
    side: 'work',
    features: ['calls.voice', 'calls.video', 'calls.group_voice', 'calls.group_video'],
  },
  { id: 'contacts', label: 'Contacts', side: 'work', features: ['professional.contacts'] },
  { id: 'team-status', label: 'Team status', side: 'work', features: ['social.team_status'] },
  { id: 'channels', label: 'Community Hub', side: 'work', features: [] },
  { id: 'meetings', label: 'Calendar & Meetings', side: 'work', features: ['meetings.schedule'] },
  { id: 'projects', label: 'Projects', side: 'work', features: ['workspace.projects'] },
  { id: 'tasks', label: 'Tasks', side: 'work', features: ['workspace.tasks'] },
  { id: 'approvals', label: 'Approvals', side: 'work', features: ['workspace.approvals'] },
  // Work's own figures; Insights on the Connect side has the social ones (docs/insights.md).
  { id: 'analytics', label: 'Work Analytics', side: 'work', features: ['workspace.analytics'] },
  { id: 'knowledge', label: 'Knowledge Hub', side: 'work', features: ['knowledge.hub'] },
  // Vault (docs/vault.md) replaced the Files section.
  { id: 'vault', label: 'Vault', side: 'work', features: ['vault.hub'] },
  { id: 'apps', label: 'My Applications', side: 'work', features: ['apps.hub'] },
  { id: 'home', label: 'MySpace', side: 'social', features: [], required: true },
  { id: 'my-calendy', label: 'My Calendar', side: 'social', features: ['calendar.personal'] },
  // My Journey (docs/my-journey.md): habits, goals, journal and growth.
  { id: 'journey', label: 'My Journey', side: 'social', features: ['journey.hub'] },
  { id: 'feed', label: 'Feed', side: 'social', features: ['social.posts'] },
  { id: 'streaks', label: 'Streaks & Rewards', side: 'social', features: ['streaks.rewards'] },
  // Rankings of every section (docs/rankings.md).
  { id: 'rankings', label: 'Rankings', side: 'social', features: ['streaks.rewards'] },
  // Rewards & Benefits (docs/rewards-benefits.md): what points can be used for, run from MADP.
  { id: 'benefits', label: 'Rewards & Benefits', side: 'social', features: ['streaks.rewards'] },
  { id: 'avatar', label: '3D Avatar Studio', side: 'social', features: ['avatar.studio'] },
  { id: 'publishing', label: 'Social Studio', side: 'social', features: ['social.publishing'] },
  {
    id: 'celebrations',
    label: 'Celebrations',
    side: 'social',
    features: ['workspace.celebrations'],
  },
  { id: 'insights', label: 'Insights', side: 'social', features: ['professional.insights'] },
  { id: 'communities', label: 'Communities', side: 'social', features: ['social.communities'] },
  { id: 'games', label: 'Games', side: 'social', features: ['games.hub'] },
  { id: 'brain', label: 'Brain Arena', side: 'social', features: ['brain.arena'] },
  { id: 'people', label: 'Network', side: 'social', features: ['professional.discovery'] },
  // LIVE NOW (docs/live-now.md): who is online. The Console's Network settings switch it.
  { id: 'live-now', label: 'LIVE NOW', side: 'social', features: ['professional.discovery'] },
  // Community Posts (docs/community-posts.md): written in MADP, read by every adult.
  {
    id: 'community-posts',
    label: 'Community Posts',
    side: 'social',
    features: ['professional.discovery'],
  },
  // Jobs (docs/jobs.md): post, find, apply. MADP holds its switches.
  { id: 'jobs', label: 'Jobs', side: 'social', features: ['professional.discovery'] },
  // My Library (docs/learning-hub.md): four sections, one switch in the plans.
  { id: 'reading', label: 'Knowledge Hub', side: 'social', features: ['learning.hub'] },
  { id: 'my-notes', label: 'My Notes', side: 'social', features: ['learning.hub'] },
  { id: 'learning', label: 'Discovery Hub', side: 'social', features: ['learning.hub'] },
  // docs/language-universe.md: language courses, run from MADP.
  { id: 'languages', label: 'Language Universe', side: 'social', features: ['learning.hub'] },
  // Your Voice (docs/your-voice.md): feedback, questions, ideas and their answers.
  { id: 'voice', label: 'Your Voice', side: 'social', features: ['voice.hub'] },
  // Business shows only to people with a Business seat; these can hide a module for everyone.
  {
    id: 'business-inbox',
    label: 'Business Inbox',
    side: 'business',
    features: ['business.inbox'],
    required: true,
  },
  { id: 'chatbot', label: 'Chatbot', side: 'business', features: ['business.chatbot'] },
  { id: 'webchat', label: 'Website Chat', side: 'business', features: ['business.webchat'] },
  { id: 'catalog', label: 'Catalogue & Shop', side: 'business', features: ['business.catalog'] },
  { id: 'orders', label: 'Orders', side: 'business', features: ['business.orders'] },
  { id: 'bookings', label: 'Bookings', side: 'business', features: ['business.bookings'] },
  {
    id: 'business-reports',
    label: 'Analytics & Reports',
    side: 'business',
    features: ['business.analytics'],
  },
  { id: 'loyalty', label: 'Loyalty & Feedback', side: 'business', features: ['business.loyalty'] },
  {
    id: 'business-integrations',
    label: 'Integrations',
    side: 'business',
    features: ['business.integrations'],
  },
  { id: 'support-desk', label: 'Tickets & Help', side: 'business', features: ['business.support'] },
  { id: 'crm', label: 'CRM & Leads', side: 'business', features: ['business.crm'] },
  { id: 'campaigns', label: 'Campaigns', side: 'business', features: ['business.campaigns'] },
  { id: 'broadcasts', label: 'Broadcasts', side: 'business', features: ['business.broadcasts'] },
  { id: 'automation', label: 'Automation', side: 'business', features: ['business.automation'] },
  {
    id: 'business-profile',
    label: 'Business profile',
    side: 'business',
    features: ['business.profile'],
  },
];

export const navSection = (id: string) => NAV_SECTIONS.find((s) => s.id === id) ?? null;

/** What the console set for one section (absent fields: the built-in value). */
export interface SectionSetting {
  label: string | null;
  order: number | null;
  hidden: boolean;
}

/** GET /v1/platform/sections: every section with the console's settings. */
export interface SectionLayoutView {
  sections: (NavSectionDef & {
    /** The console's name (null = the built-in `label`). */
    customLabel: string | null;
    order: number | null;
    hidden: boolean;
    updatedAt: string | null;
    /** In one workspace's menu: set for that workspace itself (else the menu for everyone). */
    own?: boolean;
  })[];
  updatedAt: string | null;
  updatedByName: string | null;
  /** One workspace's own menu on top of the menu for everyone; absent = the menu for everyone. */
  tenantId?: string;
}

/** PUT /v1/platform/sections */
export const SaveSectionLayoutSchema = z.object({
  sections: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        label: z.string().trim().max(40).nullable().default(null),
        order: z.number().int().min(0).max(999).nullable().default(null),
        hidden: z.boolean().default(false),
      }),
    )
    .max(100),
});
export type SaveSectionLayoutRequest = z.input<typeof SaveSectionLayoutSchema>;

export type SectionState = 'shown' | 'locked' | 'hidden';

/**
 * How one section shows for one person: the console's hide wins, then the features it needs
 * (`features` holds only those that are not plainly on, as GET /v1/me/entitlements returns).
 */
export function sectionState(
  id: string,
  features: Record<string, { access: 'on' | 'locked' | 'off'; hidden?: boolean } | undefined>,
  setting: Partial<SectionSetting> | undefined,
): SectionState {
  const def = navSection(id);
  if (setting?.hidden && !def?.required) return 'hidden';
  if (!def || !def.features.length || def.required) return 'shown';
  const access = def.features.map((k) =>
    features[k]?.hidden ? 'off' : (features[k]?.access ?? 'on'),
  );
  if (access.includes('on')) return 'shown';
  return access.includes('locked') ? 'locked' : 'hidden';
}

/** GET /v1/platform/integration-health: every workspace's integrations at a glance (console). */
export interface PlatformIntegrationHealth {
  workspaces: {
    tenantId: string;
    name: string;
    /** Only integrations that are set up, in use, given to people, or not allowed. */
    integrations: {
      id: string;
      name: string;
      status: 'connected' | 'pending' | 'failed' | 'available' | 'off' | 'locked';
      statusText: string;
      lastSync: { at: string; ok: boolean; message: string | null } | null;
      /** People who may use it (null = everyone). */
      assignedCount: number | null;
      personalConnections: number;
    }[];
  }[];
  totals: { connected: number; failed: number; pending: number; locked: number };
  checkedAt: string;
}
