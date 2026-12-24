import type { AuditEntry, OrgStanding, UserCapacity } from '@sampledge/contracts';

/** "12 of 20 user places in use · 2 invited · 1 archived". */
export function capacityText(c: UserCapacity): string {
  return [
    c.max === null
      ? `${c.used} ${c.used === 1 ? 'user' : 'users'}`
      : `${c.used} of ${c.max} user places in use`,
    c.invited ? `${c.invited} invited` : null,
    c.inactive ? `${c.inactive} inactive` : null,
    c.archived ? `${c.archived} archived` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "Role: Member → Admin" lines from an audit entry. */
export function fieldChanges(meta: Record<string, unknown>): string[] {
  const list = Array.isArray(meta.fields)
    ? (meta.fields as { label?: string; before?: unknown; after?: unknown }[])
    : [];
  const show = (x: unknown) => (x === null || x === undefined || x === '' ? 'nothing' : String(x));
  return list.map((f) => `${f.label}: ${show(f.before)} → ${show(f.after)}`);
}

/** "Sam Okafor changed a member: Lena Fischer" style line for an audit entry. */
export function auditLine(e: AuditEntry): string {
  const who = e.actor?.name ?? 'Someone';
  const target = e.target?.name ? `: ${e.target.name}` : '';
  return `${who} · ${e.label}${target}`;
}

/** What changed on a member, from the audit metadata of member.updated. */
export function memberChange(meta: Record<string, unknown>): string | null {
  const parts: string[] = [];
  if (typeof meta.role === 'string') parts.push(`role → ${meta.role}`);
  if (meta.status === 'deactivated') parts.push('deactivated');
  if (meta.status === 'active') parts.push('reactivated');
  return parts.length ? parts.join(', ') : null;
}

/** Share of active people with two-step verification on, as a whole percent. */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/** At least 12 characters, matching the server's password rule for a temporary password. */
export function temporaryPasswordProblem(pw: string): string | null {
  if (pw.length < 12) return 'Use at least 12 characters.';
  return null;
}

/** "1 Console Admin, 2 admins, 5 members" from counts by role; outside guests only if any. */
export function roleSummary(roles: Record<OrgStanding, number>): string {
  const n = (count: number, word: string) =>
    count === 0 ? `no ${word}s` : `${count} ${word}${count === 1 ? '' : 's'}`;
  return [
    n(roles.super_admin, 'Console Admin'),
    n(roles.admin, 'admin'),
    n(roles.member, 'member'),
    ...(roles.guest ? [n(roles.guest, 'outside guest')] : []),
  ].join(', ');
}
