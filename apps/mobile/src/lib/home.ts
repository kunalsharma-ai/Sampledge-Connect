import type { Approval, Task } from '@sampledge/contracts';
import { getActive, t } from '@sampledge/i18n';
import { isOverdue, isMyTurn } from './work';

/** Your open tasks, overdue first, then by due date, then newest. */
export function sortMyTasks<T extends Pick<Task, 'dueAt' | 'status' | 'createdAt'>>(
  tasks: readonly T[],
  now = Date.now(),
): T[] {
  return tasks
    .filter((t) => t.status !== 'done' && t.status !== 'cancelled')
    .sort((a, b) => {
      const ao = isOverdue(a, now) ? 0 : 1;
      const bo = isOverdue(b, now) ? 0 : 1;
      if (ao !== bo) return ao - bo;
      if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
      if (a.dueAt || b.dueAt) return a.dueAt ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

/** Approvals that need your decision now. */
export function waitingOnMe<T extends Approval>(approvals: readonly T[], selfId: string): T[] {
  return approvals.filter((a) => isMyTurn(a, selfId));
}

type SummaryCounts = { unread: number; forYou: number; meetingsToday: number; approvals: number };

/** The non-zero parts of the summary: ["3 unread", "2 meetings today"]. */
export function homeSummaryParts(n: SummaryCounts): string[] {
  return [
    n.unread ? t('{n} unread', { n: n.unread }) : null,
    n.forYou ? t('{n} new for you', { n: n.forYou }) : null,
    n.meetingsToday
      ? t('{n, plural, one {# meeting} other {# meetings}} today', { n: n.meetingsToday })
      : null,
    n.approvals
      ? t('{n, plural, one {# approval} other {# approvals}} waiting', { n: n.approvals })
      : null,
  ].filter((x): x is string => !!x);
}

/** "You have 3 unread, 1 new for you and 2 meetings today." or the all-caught-up line. */
export function homeSummary(n: SummaryCounts): string {
  const parts = homeSummaryParts(n);
  if (!parts.length) return t('You’re all caught up. Nothing needs you right now.');
  return t('You have {items}.', { items: getActive().fmt.list(parts) });
}
