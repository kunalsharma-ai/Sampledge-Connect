import {
  loginErrorMessage,
  loginFailureReason,
  type LoginWorkspaceChoice,
} from '@sampledge/contracts';
import { ApiFailure } from './api';

/**
 * The words to show after a failed sign-in (wrong password, no account, offline, server…).
 * Never says "incorrect password" for a network or server problem.
 */
export function signInErrorText(err: unknown): string {
  if (err instanceof ApiFailure)
    return loginErrorMessage({
      status: err.status,
      code: err.error.code,
      message: err.error.message,
      details: err.error.details,
      timeout: err.timedOut,
    });
  return loginErrorMessage({ code: 'INTERNAL' });
}

/** When one email and password fit several workspaces: the ones to choose from. */
export function workspaceChoices(err: unknown): LoginWorkspaceChoice[] | null {
  if (!(err instanceof ApiFailure)) return null;
  if (loginFailureReason(err.error.details) !== 'choose_workspace') return null;
  return (err.error.details as { workspaces?: LoginWorkspaceChoice[] }).workspaces ?? null;
}
