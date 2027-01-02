import { LOGIN_MESSAGES, type SessionEndedReason } from '@sampledge/contracts';

/** Why this device was signed out, for the sign-in page that opens next. Said once, in this tab. */
const KEY = 'sc.sessionEnded';

export function rememberEnded(reason: SessionEndedReason) {
  try {
    sessionStorage.setItem(KEY, reason);
  } catch {
    /* storage blocked: the page just doesn't say why */
  }
}

/** Only a suspension needs words: after signing out elsewhere the sign-in page speaks for itself. */
export function takeEndedMessage(): string | null {
  try {
    const reason = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return reason === 'sampledge_suspended' ? LOGIN_MESSAGES.sampledge_suspended : null;
  } catch {
    return null;
  }
}
