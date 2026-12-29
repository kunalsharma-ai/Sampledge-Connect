'use client';
import * as React from 'react';
import { DEFAULT_APP_NAME, type BrandingView } from '@sampledge/contracts';
import { THEME_STORAGE_KEY, useTheme } from '@sampledge/ui';
import { apiRequest } from './api';
import { isNetworkSession, useAccountView, useAuth } from './auth';
import { desktopApp } from './desktop';
import { useTenantChange } from '@/lib/engine';

interface OrgBrandingValue {
  /** This account's own organization branding (null in SampConnect Network). */
  branding: BrandingView | null;
  /**
   * The workspace shown in the side menu: your organization's brand on every side of the app,
   * also while SampConnect Network is on screen (it has no brand of its own).
   */
  workspace: BrandingView | null;
  displayName: string;
  /** Members can't change the theme (the organization enforces its own). */
  themeLocked: boolean;
  refresh(): Promise<void>;
  /** After a save, use the saved settings at once. */
  replace(b: BrandingView): void;
}

const Ctx = React.createContext<OrgBrandingValue>({
  branding: null,
  workspace: null,
  displayName: DEFAULT_APP_NAME,
  themeLocked: false,
  refresh: async () => {},
  replace: () => {},
});
export const useOrgBranding = () => React.useContext(Ctx);

const cacheKey = (tenantId: string) => `sampledge.orgBranding.${tenantId}`;
const appliedKey = (tenantId: string) => `sampledge.orgBrandingApplied.${tenantId}`;
function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
/** True once the person picked a theme on this device (or one came from their account). */
function hasChosenTheme(): boolean {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage blocked */
  }
}

/*
 * One brand per organization, shared by everything on this device: both accounts of the
 * unified app (the Social side shows the company too), every open tab (storage events) and the
 * next start (offline). A save, a live change or a refresh anywhere updates all of them at once.
 */
const listeners = new Map<string, Set<() => void>>();
function publishBrand(tenantId: string, b: BrandingView) {
  const before = rawBrand(tenantId);
  write(cacheKey(tenantId), b);
  if (rawBrand(tenantId) !== before) listeners.get(tenantId)?.forEach((f) => f());
}
function rawBrand(tenantId: string): string | null {
  if (!tenantId) return null;
  try {
    return localStorage.getItem(cacheKey(tenantId));
  } catch {
    return null;
  }
}
function subscribeBrand(tenantId: string, fn: () => void) {
  let set = listeners.get(tenantId);
  if (!set) listeners.set(tenantId, (set = new Set()));
  set.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === cacheKey(tenantId)) fn();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    set.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
}
/** The last brand seen for this organization on this device; follows every change live. */
export function useStoredBrand(tenantId: string): BrandingView | null {
  const subscribe = React.useCallback((fn: () => void) => subscribeBrand(tenantId, fn), [tenantId]);
  const raw = React.useSyncExternalStore(
    subscribe,
    () => rawBrand(tenantId),
    () => null,
  );
  return React.useMemo(() => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as BrandingView;
    } catch {
      return null;
    }
  }, [raw]);
}

/**
 * White-label for the signed-in organization: name, logo and theme. Cached on the device so
 * the brand shows offline and before the network answers, and shared live with the other
 * account and other tabs (docs/white-label.md → "One brand everywhere").
 */
export function OrgBrandingProvider({ children }: { children: React.ReactNode }) {
  const { session, primary, getAccessToken, renameOrganization } = useAuth();
  const { visible, dual } = useAccountView();
  const { setBrand, setTheme, themeId } = useTheme();
  // SampConnect Network is not an organization: no branding there (it must not repaint the app).
  const tenantId = session && !isNetworkSession(session) ? session.tenant.tenantId : '';
  // …but its side menu still names your company, so it shows your company's logo too.
  const workspaceId =
    tenantId || (dual && primary && !isNetworkSession(primary) ? primary.tenant.tenantId : '');
  const workspace = useStoredBrand(workspaceId);
  const branding = tenantId ? workspace : null;

  const replace = React.useCallback(
    (b: BrandingView) => {
      if (tenantId) publishBrand(tenantId, b);
    },
    [tenantId],
  );
  const refresh = React.useCallback(async () => {
    // SampConnect Network is not an organization: it has no branding of its own.
    if (!tenantId) return;
    try {
      replace(
        await apiRequest<BrandingView>('GET', '/v1/branding', { token: await getAccessToken() }),
      );
    } catch {
      /* offline: keep the cached brand */
    }
  }, [getAccessToken, replace, tenantId]);
  React.useEffect(() => {
    void refresh();
  }, [refresh]);
  // An owner changed the brand or the company name (or SampConnect renamed it in the console)
  // on another device: every member's app follows at once.
  useTenantChange('branding', () => void refresh());

  // The company's name lives in the session too (switchers, account labels): keep it current.
  const orgName = workspace?.organizationName;
  React.useEffect(() => {
    if (workspaceId && orgName) renameOrganization(workspaceId, orgName);
  }, [workspaceId, orgName, renameOrganization]);

  // Apply the organization theme: always when enforced; once per change when offered.
  React.useEffect(() => {
    if (!branding || !tenantId) return;
    const brand = { primary: branding.primary, secondary: branding.secondary, mode: branding.mode };
    if (branding.enforceTheme) {
      setBrand(brand);
      if (themeId !== 'custom-brand') setTheme('custom-brand');
      return;
    }
    if (!branding.useBrandTheme) return;
    // Offered, not enforced: it is one of the choices in the theme picker. It is put on only
    // once, for someone who never picked a look; after that nothing changes the theme but you
    // (an admin saving the branding again must not repaint everyone's app).
    setBrand(brand);
    if (read<string>(appliedKey(tenantId))) return;
    write(appliedKey(tenantId), `${branding.updatedAt}`);
    if (hasChosenTheme()) return;
    setTheme('custom-brand');
  }, [branding, tenantId, themeId, setBrand, setTheme]);

  const displayName = workspace?.displayName ?? DEFAULT_APP_NAME;
  // Both accounts stay mounted: only the one on screen names the tab (and the desktop window).
  React.useEffect(() => {
    if (!visible) return;
    document.title = displayName;
    desktopApp()?.setWorkspace?.(workspace ? workspace.organizationName : null);
  }, [displayName, visible, workspace]);

  // Its own app name, or no "with SampConnect": the logo's signature stays off panels and pop-ups.
  const ownBrand = !!workspace && (workspace.hidePoweredBy || !!workspace.appName);
  React.useEffect(() => {
    if (!visible) return;
    const root = document.documentElement;
    root.toggleAttribute('data-own-brand', ownBrand);
    return () => root.removeAttribute('data-own-brand');
  }, [ownBrand, visible]);

  const value = React.useMemo(
    () => ({
      branding,
      workspace,
      displayName,
      themeLocked: !!branding?.enforceTheme,
      refresh,
      replace,
    }),
    [branding, workspace, displayName, refresh, replace],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The organization's logo, or the product mark. Rendered as an image: SVG scripts never run. */
export function OrgLogo({
  className,
  fallback,
}: {
  className?: string;
  fallback: React.ReactNode;
}) {
  // The company's logo wherever its name shows (both sides of the app); the product mark
  // only when the company has none.
  const { workspace } = useOrgBranding();
  if (!workspace?.logo) return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={workspace.logo} alt="" className={className} />;
}
