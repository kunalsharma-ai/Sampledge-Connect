/**
 * Section colour identities. Each part of SampConnect has its own pair of colours so people
 * can tell where they are at a glance (the icon tile, the counter, the header accent). The
 * pairs are mid-tone so they read on both light and dark themes; text on them is white.
 */
export type SectionId =
  | 'home'
  | 'messages'
  | 'calls'
  | 'meetings'
  | 'tasks'
  | 'approvals'
  | 'notifications'
  | 'network'
  | 'statuses'
  | 'communities'
  | 'files'
  | 'inbox'
  | 'ai'
  | 'settings';

export interface SectionColor {
  /** Main colour: icon tiles, counters, active nav item. */
  from: string;
  /** Second stop for gradients. */
  to: string;
  /** Plain-words name for docs and the design guide. */
  label: string;
}

export const SECTION_COLORS: Record<SectionId, SectionColor> = {
  home: { from: '#0F6B4F', to: '#12A37A', label: 'SampConnect green' },
  messages: { from: '#0B7A54', to: '#22B07D', label: 'Logo green' },
  calls: { from: '#0F766E', to: '#14B8A6', label: 'Call teal' },
  meetings: { from: '#92400E', to: '#D97706', label: 'Meeting amber' },
  tasks: { from: '#B45309', to: '#F59E0B', label: 'Task honey' },
  approvals: { from: '#0D9488', to: '#14B8A6', label: 'Approval teal' },
  notifications: { from: '#BE123C', to: '#F43F5E', label: 'Alert rose' },
  network: { from: '#C2412D', to: '#F97316', label: 'Network sunset' },
  statuses: { from: '#C4400F', to: '#FFB020', label: 'Story gradient' },
  communities: { from: '#0A6A49', to: '#84CC16', label: 'Community leaf' },
  files: { from: '#3F5148', to: '#5B7A6C', label: 'Files sage' },
  inbox: { from: '#EA580C', to: '#F97316', label: 'Inbox orange' },
  ai: { from: '#0F766E', to: '#FFAB45', label: 'Assistant mint and gold' },
  settings: { from: '#4B5A52', to: '#6B7C73', label: 'Settings sage' },
};

/** CSS linear-gradient for a section, e.g. for an icon tile background. */
export function sectionGradient(id: SectionId, angle = 135): string {
  const c = SECTION_COLORS[id];
  return `linear-gradient(${angle}deg, ${c.from}, ${c.to})`;
}
