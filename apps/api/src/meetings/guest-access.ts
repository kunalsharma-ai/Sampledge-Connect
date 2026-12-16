import type { MeetingGuestLinkDoc } from '../database/documents.js';

export type LinkSettings = Required<Omit<MeetingGuestLinkDoc, 'updatedAt'>>;

/**
 * No email code by default (Kunal, 2026-12-16): Gmail, Zoho and Outlook often file the code
 * under spam, which left outsiders stuck. The lobby (or a passcode) protects the meeting.
 */
const DEFAULT_LINK: LinkSettings = {
  nonce: '',
  enabled: true,
  verifyEmail: false,
  admission: 'lobby',
  passcode: null,
  locked: false,
};

/** A meeting's (or series') guest access settings, with the defaults filled in. */
export function linkSettings(
  doc: { guestLink?: MeetingGuestLinkDoc } | null | undefined,
): Required<Omit<MeetingGuestLinkDoc, 'updatedAt'>> {
  const g = doc?.guestLink;
  return {
    nonce: g?.nonce ?? DEFAULT_LINK.nonce,
    enabled: g?.enabled ?? DEFAULT_LINK.enabled,
    verifyEmail: g?.verifyEmail ?? DEFAULT_LINK.verifyEmail,
    admission: g?.admission ?? DEFAULT_LINK.admission,
    passcode: g?.passcode ?? DEFAULT_LINK.passcode,
    locked: g?.locked ?? DEFAULT_LINK.locked,
  };
}
