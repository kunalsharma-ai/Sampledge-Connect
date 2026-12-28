import type { SafetyCategory } from './safety.js';

/**
 * What other people see of an account SampConnect restricted (docs/safety.md → Suspended by
 * SampConnect). Always read from the real lock, limit or ban, so it can't be only a badge. Never a
 * personal block, a complaint, evidence or a note.
 */
export const ACCOUNT_STATUSES = [
  'review',
  'restricted',
  'suspended',
  'disabled',
  'lifted',
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
export type AccountStatusTone = 'danger' | 'warning' | 'info' | 'success';

export const ACCOUNT_STATUS_INFO: Record<
  AccountStatus,
  {
    label: string;
    short: string;
    title: string;
    text: string;
    can: string;
    tone: AccountStatusTone;
  }
> = {
  review: {
    label: 'Under Security Review',
    short: 'Under review',
    title: 'Account under security review',
    text: 'SampConnect is checking this account. It can’t be used until the check is finished. This is not a decision about the person.',
    can: 'Can’t sign in, message or call for now',
    tone: 'info',
  },
  restricted: {
    label: 'Temporarily Restricted',
    short: 'Restricted',
    title: 'Account temporarily restricted',
    text: 'SampConnect has limited this account for a while. Some messages, posts or comments may not be possible.',
    can: 'Limited messaging or publishing',
    tone: 'warning',
  },
  suspended: {
    label: 'Suspended by SampConnect',
    short: 'Suspended',
    title: 'Account suspended by SampConnect',
    text: 'This account has been temporarily restricted by SampConnect due to a violation of platform security or communication policies. The account will remain restricted until further notice or an authorized administrative decision.',
    can: 'Can’t sign in, message or call',
    tone: 'danger',
  },
  disabled: {
    label: 'Permanently Disabled',
    short: 'Disabled',
    title: 'Account permanently disabled',
    text: 'SampConnect has permanently disabled this account after an administrative review. It can’t send or receive messages or calls.',
    can: 'Closed for messages and calls',
    tone: 'danger',
  },
  lifted: {
    label: 'Restriction Lifted',
    short: 'Restored',
    title: 'Restriction lifted',
    text: 'SampConnect has restored this account. You can message and call this person as usual.',
    can: 'Works as usual',
    tone: 'success',
  },
};

export interface AccountStatusCard {
  /** The person's accounts at work and in the personal network, as far as you can see them. */
  ids: string[];
  status: AccountStatus;
  since: string;
  /** Only shown when an end is fixed. */
  until: string | null;
  /** General reason, only when a Console Admin approved showing it. */
  reason: SafetyCategory | null;
}

/** The bell, for people who recently wrote with the person. */
export const accountStatusNews = (status: AccountStatus): string =>
  status === 'lifted'
    ? 'SampConnect has restored this account. You can message this person again.'
    : status === 'disabled'
      ? 'SampConnect has permanently disabled this account.'
      : status === 'review'
        ? 'This account is under a security review and can’t be used for now.'
        : 'This account has been temporarily restricted by SampConnect. If you feel affected, you can report or block the person.';

export const SECURITY_ANNOUNCEMENT_TITLE = 'SampConnect Security Announcement';
/** Suggested words; a Console Admin can change them before anything is sent. */
export const securityAnnouncementText = (name: string, status: AccountStatus): string =>
  status === 'lifted'
    ? `The account of ${name} has been restored by SampConnect and can be used as usual.`
    : `The account of ${name} has been ${
        status === 'disabled'
          ? 'permanently disabled'
          : status === 'review'
            ? 'placed under a security review'
            : 'temporarily restricted'
      } by SampConnect due to a violation of platform security or communication policies. Please don’t share personal information or respond to unusual messages from this account.`;
