import type {
  AccountStatus,
  AccountStatusCard,
  SafetyAccountStatus,
  SafetyEnforcement,
  SafetyLockView,
  SafetyRestriction,
} from '@sampledge/contracts';
import type { SafetyAccountDoc, SafetyLockDoc } from './store.js';

/**
 * The three stages as plain functions (docs/safety.md → Enforcement): what a counted violation
 * leads to, and whether an account is locked right now.
 */
const DAY = 86_400_000;

/** Still locked: until its time is over, or until a Console Admin approves. */
export const lockActive = (l: SafetyLockDoc | null | undefined, now = Date.now()): boolean =>
  !!l && (l.restore === 'console' || !l.until || l.until.getTime() > now);

/** The time is over and only the approval is missing. */
export const lockDue = (l: SafetyLockDoc | null | undefined, now = Date.now()): boolean =>
  !!l && l.restore === 'console' && !!l.until && l.until.getTime() <= now;

/** Suspensions that still count. */
export const recentSuspensions = (
  a: Pick<SafetyAccountDoc, 'suspendedAt'> | null,
  e: SafetyEnforcement,
  now = Date.now(),
): number => (a?.suspendedAt ?? []).filter((d) => d.getTime() > now - e.windowDays * DAY).length;

export interface NextStep {
  action: 'warn' | 'suspend';
  /** null = no end date: the Console decides. */
  hours: number | null;
}

/** What the violation that brings the count to `strikes` leads to. */
export function stepFor(strikes: number, suspensions: number, e: SafetyEnforcement): NextStep {
  if (suspensions + 1 >= e.reviewAfterSuspensions) return { action: 'suspend', hours: null };
  if (suspensions > 0) return { action: 'suspend', hours: e.repeatSuspendHours };
  return strikes > e.warnings
    ? { action: 'suspend', hours: e.suspendHours }
    : { action: 'warn', hours: null };
}

/** Warnings left before the next suspension. */
export const warningsLeft = (strikes: number, suspensions: number, e: SafetyEnforcement) =>
  suspensions > 0 ? 0 : Math.max(0, e.warnings - strikes);

/** How long the next suspension would last; null = until the Console decides. */
export const nextSuspension = (suspensions: number, e: SafetyEnforcement): number | null =>
  stepFor(Infinity, suspensions, e).hours;

export function statusOf(a: SafetyAccountDoc): SafetyAccountStatus {
  const now = Date.now();
  const live = (d: Date | null) => !!d && d.getTime() > now;
  if (a.banned) return 'banned';
  if (lockActive(a.lock, now) || live(a.restrictions.suspendedUntil)) return 'suspended';
  if (a.appealPending) return 'appeal_pending';
  if (a.underReview) return 'under_review';
  if (live(a.restrictions.messageUntil) || live(a.restrictions.publishUntil)) return 'restricted';
  if (a.reactivatedAt && (!a.lastViolationAt || a.lastViolationAt < a.reactivatedAt))
    return 'reactivated';
  if (a.points > 0 && a.lastViolationAt) return 'warned';
  return 'active';
}

export function restrictionsOf(a: SafetyAccountDoc): SafetyRestriction[] {
  const now = Date.now();
  const out: SafetyRestriction[] = [];
  if (a.banned) out.push({ kind: 'banned', until: null });
  const r = a.restrictions;
  if (lockActive(a.lock, now))
    out.push({
      kind: 'suspended',
      until: a.lock!.until?.toISOString() ?? null,
      needsApproval: a.lock!.restore === 'console' || !a.lock!.until,
    });
  else if (r.suspendedUntil && r.suspendedUntil.getTime() > now)
    out.push({ kind: 'suspended', until: r.suspendedUntil.toISOString() });
  if (r.messageUntil && r.messageUntil.getTime() > now)
    out.push({ kind: 'messaging', until: r.messageUntil.toISOString() });
  else if (r.publishUntil && r.publishUntil.getTime() > now)
    out.push({ kind: 'publishing', until: r.publishUntil.toISOString() });
  return out;
}

/** What other people see. Read from what is really in force, so it is never only a badge. */
export function shownStatus(
  a: SafetyAccountDoc,
  liftedDays: number,
  now = Date.now(),
): Omit<AccountStatusCard, 'ids'> | null {
  const live = (d: Date | null | undefined) => !!d && d.getTime() > now;
  const card = (status: AccountStatus, since: Date | null | undefined, until: Date | null) => ({
    status,
    since: (since ?? a.updatedAt).toISOString(),
    until: until && until.getTime() > now ? until.toISOString() : null,
    reason: status === 'lifted' ? null : (a.disclosed ?? null),
  });
  if (a.banned) return card('disabled', a.banned.at, null);
  if (lockActive(a.lock, now)) {
    const l = a.lock!;
    return l.kind === 'critical' || l.kind === 'review'
      ? card('review', l.at, null)
      : card('suspended', l.at, l.until);
  }
  const r = a.restrictions;
  if (live(r.suspendedUntil)) return card('suspended', null, r.suspendedUntil);
  if (live(r.messageUntil) || live(r.publishUntil))
    return card(
      'restricted',
      a.restrictedAt,
      live(r.messageUntil) ? r.messageUntil : r.publishUntil,
    );
  if (a.restoredAt && live(new Date(a.restoredAt.getTime() + liftedDays * DAY)))
    return card('lifted', a.restoredAt, null);
  return null;
}

export function lockView(l: SafetyLockDoc | null | undefined): SafetyLockView | null {
  return l && lockActive(l)
    ? {
        kind: l.kind,
        at: l.at.toISOString(),
        until: l.until?.toISOString() ?? null,
        needsApproval: l.restore === 'console' || !l.until,
        category: l.category,
        caseNo: l.caseNo,
        by: l.by,
      }
    : null;
}
