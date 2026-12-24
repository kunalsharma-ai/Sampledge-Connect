'use client';
import * as React from 'react';
import type { SignupOptions } from '@sampledge/contracts';
import { apiRequest } from './api';

/**
 * May companies create their own workspace at /register? `null` while loading. When closed, the
 * SampConnect team creates workspaces in the console (New client) and invites the owner
 * (docs/console-admin.md → Two levels only).
 */
export function useWorkspaceSignupOpen(): boolean | null {
  const [open, setOpen] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let live = true;
    apiRequest<SignupOptions>('GET', '/v1/auth/signup-options')
      .then((o) => live && setOpen(o.workspaceSignup))
      .catch(() => live && setOpen(true));
    return () => {
      live = false;
    };
  }, []);
  return open;
}
