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
  home: { from: '#3B82F6', to: '#7C3AED', label: 'Brand blue to violet' },
  messages: { from: '#2563EB', to: '#06B6D4', label: 'Ocean blue' },
  calls: { from: '#16A34A', to: '#22C55E', label: 'Call green' },
  meetings: { from: '#7C3AED', to: '#A855F7', label: 'Meeting violet' },
  tasks: { from: '#D97706', to: '#F59E0B', label: 'Task amber' },
  approvals: { from: '#0D9488', to: '#14B8A6', label: 'Approval teal' },
  notifications: { from: '#E11D48', to: '#F43F5E', label: 'Alert rose' },
  network: { from: '#DB2777', to: '#F97316', label: 'Network sunset' },
  statuses: { from: '#C026D3', to: '#F59E0B', label: 'Story gradient' },
  communities: { from: '#0891B2', to: '#6366F1', label: 'Community indigo' },
  files: { from: '#475569', to: '#64748B', label: 'Files slate' },
  inbox: { from: '#EA580C', to: '#F97316', label: 'Inbox orange' },
  ai: { from: '#6366F1', to: '#EC4899', label: 'Assistant aurora' },
  settings: { from: '#52525B', to: '#71717A', label: 'Settings graphite' },
};

/** CSS linear-gradient for a section, e.g. for an icon tile background. */
export function sectionGradient(id: SectionId, angle = 135): string {
  const c = SECTION_COLORS[id];
  return `linear-gradient(${angle}deg, ${c.from}, ${c.to})`;
}
