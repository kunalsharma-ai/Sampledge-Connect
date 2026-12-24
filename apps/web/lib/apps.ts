'use client';
import * as React from 'react';
import type {
  AppAccessRule,
  AppActivityItem,
  AppCategory,
  AppClientSecret,
  AppLaunch,
  AppTestResult,
  ApplicationAdmin,
  ApplicationsAdmin,
  MyApplications,
  SaveApplicationRequest,
} from '@sampledge/contracts';
import { OPEN_MODULE_EVENT, apiRequest } from './api';
import { downloadBlob } from './scan-profile';
import { useAuth } from './auth';
import { API_URL } from './config';

/** My Applications (docs/applications.md): the hub, launch, and Settings → My Applications. */
export function useAppsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      mine: () => req<MyApplications>('GET', '/v1/apps'),
      launch: (id: string) => req<AppLaunch>('POST', `/v1/apps/${enc(id)}/launch`, {}),
      prefs: (body: { order?: string[]; favourite?: { appId: string; on: boolean } }) =>
        req<MyApplications>('PUT', '/v1/apps/prefs', body),
      signOut: (id: string) => req<{ revoked: number }>('POST', `/v1/apps/${enc(id)}/sign-out`),
      signOutAll: () => req<{ revoked: number }>('POST', '/v1/apps/sign-out'),
      admin: () => req<ApplicationsAdmin>('GET', '/v1/admin/apps'),
      create: (body: SaveApplicationRequest) =>
        req<ApplicationAdmin>('POST', '/v1/admin/apps', body),
      update: (id: string, body: Partial<SaveApplicationRequest>) =>
        req<ApplicationAdmin>('PUT', `/v1/admin/apps/${enc(id)}`, body),
      access: (id: string, body: AppAccessRule) =>
        req<ApplicationAdmin>('PUT', `/v1/admin/apps/${enc(id)}/access`, body),
      test: (id: string) => req<AppTestResult>('POST', `/v1/admin/apps/${enc(id)}/test`),
      secret: (id: string) => req<AppClientSecret>('POST', `/v1/admin/apps/${enc(id)}/oidc/secret`),
      disconnect: (id: string) =>
        req<ApplicationAdmin>('POST', `/v1/admin/apps/${enc(id)}/disconnect`),
      remove: (id: string) => req<{ ok: true }>('DELETE', `/v1/admin/apps/${enc(id)}`),
      activity: (q: { appId?: string; kind?: string } = {}) =>
        req<AppActivityItem[]>(
          'GET',
          `/v1/admin/apps/activity?${new URLSearchParams(q as Record<string, string>).toString()}`,
        ),
      /** "Details needed" for one app, as a PDF. */
      checklist: async (key: string) => {
        const token = await getAccessToken();
        const res = await fetch(`${API_URL}/v1/admin/apps/guides/${enc(key)}/checklist`, {
          headers: token ? { authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error(`Couldn’t make the checklist (HTTP ${res.status}).`);
        downloadBlob(await res.blob(), `${key}-details-needed.pdf`);
      },
      createCategory: (body: { name: string; color: string }) =>
        req<AppCategory>('POST', '/v1/admin/apps/categories', body),
      updateCategory: (id: string, body: { name: string; color: string }) =>
        req<AppCategory>('PATCH', `/v1/admin/apps/categories/${enc(id)}`, body),
      removeCategory: (id: string) =>
        req<{ ok: true }>('DELETE', `/v1/admin/apps/categories/${enc(id)}`),
    };
  }, [getAccessToken]);
}

/**
 * Opens a tab right away (inside the click, so pop-up blockers allow it), then points it at the
 * launch address once the server answered. The new tab can't reach back into SampConnect.
 */
export function openLaunchTab(): { go(url: string): void; close(): void } {
  const w = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
  if (w) w.opener = null;
  return {
    go(url) {
      if (w && !w.closed) w.location.replace(url);
      else window.open(url, '_blank', 'noopener,noreferrer');
    },
    close() {
      w?.close();
    },
  };
}

/** What Settings → My Applications should show first when it is opened from a card. */
export type AppSetupTarget = { kind: 'new' } | { kind: 'setup' | 'edit'; id: string };
let setupTarget: AppSetupTarget | null = null;
export function openAppSettings(target: AppSetupTarget | null) {
  setupTarget = target;
  window.dispatchEvent(new CustomEvent(OPEN_MODULE_EVENT, { detail: 'apps-admin' }));
}
export const peekSetupTarget = () => setupTarget;
export const clearSetupTarget = () => {
  setupTarget = null;
};
