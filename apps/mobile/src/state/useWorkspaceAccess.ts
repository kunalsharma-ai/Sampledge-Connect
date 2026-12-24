import {
  isWorkspaceOwner,
  type TenantPermission,
  type WorkspaceAccess,
} from '@sampledge/contracts';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from './AppProvider';
import { useInNetwork } from './useNetwork';

/**
 * What you may do as an admin here: super admin, admin with the powers they were
 * given, or nothing. Follows changes live (promotion, demotion, new limits) through
 * `tenant:updated` area `access`. The server still decides every call.
 */
export function useWorkspaceAccess(): WorkspaceAccess | null {
  const { workspace, session, sessionState } = useApp();
  const network = useInNetwork();
  const engine = workspace?.engine;
  const [access, setAccess] = useState<WorkspaceAccess | null>(null);
  const load = useCallback(() => {
    if (!engine || network || sessionState === 'demo') return;
    engine
      .adminLoad<WorkspaceAccess>('/v1/workspace/access')
      .then((a) => setAccess(a ?? null))
      .catch(() => undefined);
  }, [engine, network, sessionState]);
  useEffect(load, [load, session?.user.role]);
  useEffect(
    () => (engine ? engine.events.on('tenant', (e) => e.area === 'access' && load()) : undefined),
    [engine, load],
  );
  return network ? null : access;
}

/** Owner always; a super admin when their access holds any of `needs`. */
export function canAdmin(
  access: WorkspaceAccess | null,
  role: string | undefined,
  needs?: readonly TenantPermission[],
): boolean {
  if (isWorkspaceOwner(role as never)) return true;
  if (!access?.superAdmin) return false;
  if (!needs?.length) return access.permissions.length > 0;
  return needs.some((p) => access.permissions.includes(p));
}

/** Admins of chosen teams reach the user directory (for those teams) and nothing else extra. */
export const managesTeams = (access: WorkspaceAccess | null) => !!access?.teams;
