import type { Milestone, Project, ProjectRole } from '@sampledge/contracts';

/** Projects on the phone (docs/work.md → Projects): the same words and rules as the web. */
export const PROJECT_STATUS_LABEL: Record<Project['status'], string> = {
  active: 'Active',
  on_hold: 'On hold',
  at_risk: 'At risk',
  completed: 'Completed',
  cancelled: 'Cancelled',
};
export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = {
  admin: 'Admin',
  member: 'Member',
  guest: 'Guest',
};
export const PROJECT_ROLE_HINT: Record<ProjectRole, string> = {
  admin: 'Manages the project and its people',
  member: 'Works in the project',
  guest: 'Can read, can’t post',
};
export const MILESTONE_LABEL: Record<Milestone['status'], string> = {
  upcoming: 'Upcoming',
  due: 'Due',
  reached: 'Reached',
  missed: 'Missed',
};

export const PROJECT_FILTERS = [
  { key: 'open', label: 'In progress' },
  { key: 'samptrek', label: 'From Samptrek' },
  { key: 'connect', label: 'Made in Connect' },
  { key: 'all', label: 'All' },
] as const;
export type ProjectFilter = (typeof PROJECT_FILTERS)[number]['key'];

export const isClosed = (p: Pick<Project, 'status'>) =>
  p.status === 'completed' || p.status === 'cancelled';

export function filterProjects(
  all: readonly Project[],
  filter: ProjectFilter,
  query: string,
): Project[] {
  const q = query.trim().toLowerCase();
  return all.filter(
    (p) =>
      (filter !== 'open' || !isClosed(p)) &&
      (filter === 'open' || filter === 'all' || p.source === filter) &&
      (!q || `${p.name} ${p.description}`.toLowerCase().includes(q)),
  );
}

/** Samptrek projects are changed in Samptrek; the server decides again either way. */
export const canEditProject = (p: Project, me: string, isAdmin: boolean): boolean =>
  p.source === 'connect' && (p.ownerIds.includes(me) || isAdmin);

/** Everyone but the last admin can leave or be changed. */
export const isLastAdmin = (p: Project, userId: string): boolean =>
  p.members.filter((m) => m.role === 'admin').length <= 1 &&
  p.members.some((m) => m.userId === userId && m.role === 'admin');
