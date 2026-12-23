'use client';
import * as React from 'react';
import type {
  AdminStorage,
  ClearStorageResult,
  MyStorage,
  StorageDefaults,
  StorageExportLink,
  StorageExportRequest,
  StorageFilePage,
  StoragePolicyRequest,
  StorageSelection,
  WorkspaceCapacity,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { toApiUrl } from './config';
import { useEngineChange } from './engine';

/** Storage quotas and Manage storage (docs/storage-quotas.md). */
export function useStorageApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      me: () => req<MyStorage>('GET', '/v1/storage/me'),
      files: (q: Record<string, string | number | undefined>) => {
        const p = new URLSearchParams();
        for (const [k, v] of Object.entries(q))
          if (v !== undefined && v !== '') p.set(k, String(v));
        return req<StorageFilePage>('GET', `/v1/storage/me/files?${p}`);
      },
      clear: (selection: StorageSelection, dryRun: boolean) =>
        req<ClearStorageResult>('POST', '/v1/storage/me/clear', { selection, dryRun }),
      export: (body: StorageExportRequest) =>
        req<StorageExportLink>('POST', '/v1/storage/me/export', {
          ...body,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      admin: () => req<AdminStorage>('GET', '/v1/admin/storage'),
      setPolicy: (body: StoragePolicyRequest) =>
        req<AdminStorage>('PUT', '/v1/admin/storage/policy', body),
      setMember: (userId: string, bytes: number | null) =>
        req<AdminStorage>('PUT', `/v1/admin/storage/members/${enc(userId)}`, { bytes }),
      splitEvenly: () => req<AdminStorage>('POST', '/v1/admin/storage/split-evenly'),
      orgCapacity: (tenantId: string) =>
        req<WorkspaceCapacity>('GET', `/v1/platform/orgs/${enc(tenantId)}/storage`),
      setOrgCapacity: (tenantId: string, capacityBytes: number | null, useDefault = false) =>
        req<WorkspaceCapacity>('PUT', `/v1/platform/orgs/${enc(tenantId)}/storage`, {
          capacityBytes,
          useDefault,
        }),
      defaults: () => req<StorageDefaults>('GET', '/v1/platform/storage/defaults'),
      setDefaults: (d: StorageDefaults) =>
        req<StorageDefaults>('PUT', '/v1/platform/storage/defaults', d),
    };
  }, [getAccessToken]);
}

export type StorageApi = ReturnType<typeof useStorageApi>;

/** Refetch when this person's storage changes on any device, a share changes, or on reconnect. */
export function useStorageChange(fn: () => void) {
  useEngineChange(['storage', 'tenant'], (e) => {
    if (e.type === 'reconnected' || e.type === 'storage') fn();
    else if (e.type === 'tenant' && e.area === 'storage') fn();
  });
}

/** Starts a ZIP download from an export link (the browser's own downloader shows progress). */
export function saveExport(link: Pick<StorageExportLink, 'url' | 'fileName'>) {
  const a = document.createElement('a');
  a.href = new URL(toApiUrl(link.url), window.location.origin).toString();
  a.download = link.fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Byte amounts in the admin inputs: a number plus MB or GB. */
export type SizeUnit = 'MB' | 'GB';
export function toUnit(bytes: number | null): { value: string; unit: SizeUnit } {
  if (bytes === null) return { value: '', unit: 'GB' };
  if (bytes >= 1024 ** 3 && bytes % (1024 ** 3 / 10) === 0)
    return { value: String(+(bytes / 1024 ** 3).toFixed(1)), unit: 'GB' };
  return { value: String(Math.round(bytes / 1024 ** 2)), unit: 'MB' };
}
export function fromUnit(value: string, unit: SizeUnit): number | null {
  const n = Number(value);
  if (value.trim() === '' || !Number.isFinite(n) || n < 0) return null;
  return Math.round(n * (unit === 'GB' ? 1024 ** 3 : 1024 ** 2));
}
