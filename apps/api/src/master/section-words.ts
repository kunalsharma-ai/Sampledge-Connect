import {
  LINK_ACTION_LABELS,
  PARTNER_APP_SOUNDS,
  SAFETY_ACCOUNT_STATUS_LABELS,
  SAFETY_APPEAL_STATUS_LABELS,
  SAFETY_CATEGORIES,
  SAFETY_CATEGORY_INFO,
  SAFETY_LANGUAGE_LABELS,
  SAFETY_SEVERITY_LABELS,
  SECURITY_ACTION_LABELS,
  type PartnerAppSound,
  type ReportStatus,
  type SafetyCaseSource,
  type SafetyCaseStatus,
  type SafetyCategory,
  type WorldPublish,
  type WorldStatus,
} from '@sampledge/contracts';

/** What the Master Console reads and chooses from for the sections after the first ones. */
export const CATEGORY = Object.fromEntries(
  SAFETY_CATEGORIES.map((c) => [c, SAFETY_CATEGORY_INFO[c].label]),
) as Record<SafetyCategory, string>;
export const SEVERITY = SAFETY_SEVERITY_LABELS;
export const LANGUAGE = SAFETY_LANGUAGE_LABELS;
export const ACCOUNT = SAFETY_ACCOUNT_STATUS_LABELS;
export const APPEAL = SAFETY_APPEAL_STATUS_LABELS;
export const CASE: Record<SafetyCaseStatus, string> = {
  open: 'Open',
  in_review: 'In review',
  actioned: 'Action taken',
  dismissed: 'Dismissed',
  escalated: 'Escalated',
};
export const CASE_SOURCE: Record<SafetyCaseSource, string> = {
  auto: 'Found automatically',
  report: 'Reported by someone',
  escalation: 'Passed on by a workspace',
  ban_review: 'Account to review',
  support: 'Asked for help',
  held: 'Waits to be allowed',
  suspension: 'Suspension',
  targeting: 'Aimed at one person',
};
export const REPORT: Record<ReportStatus, string> = {
  open: 'Open',
  actioned: 'Action taken',
  dismissed: 'Dismissed',
};
export const EVENT: Record<WorldStatus, string> = {
  review: 'Waits for approval',
  live: 'Public',
  cancelled: 'Cancelled',
  refused: 'Refused',
  removed: 'Taken down',
};
export const PUBLISH: Record<WorldPublish, string> = {
  direct: 'At once',
  review: 'After approval',
  off: 'Not at all',
};
export const IDEA = { review: 'Waits for approval', live: 'Public', hidden: 'Hidden' };
export const FILE_ACTION = SECURITY_ACTION_LABELS;
export const LINK_ACTION = LINK_ACTION_LABELS;
export const QUALITY = { '480p': '480p', '720p': '720p', '1080p': '1080p' };
export const SOUND: Record<PartnerAppSound, string> = PARTNER_APP_SOUNDS;
export const GB = 1024 ** 3;
