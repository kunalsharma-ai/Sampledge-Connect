'use client';
import * as React from 'react';
import type {
  BusinessReport,
  BusinessReportsHome,
  BusinessSavedReportInput,
  ReportQueryInput,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { API_URL } from './config';

const address = (q: ReportQueryInput & { id?: string; name?: string }) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    const text = Array.isArray(v) ? v.join(',') : v;
    if (text) p.set(k, String(text));
  }
  return p.toString();
};

/** Business → Analytics & Reports (docs/business-reports.md). */
export function useReportsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/business/reports${path}`, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      home: () => req<BusinessReportsHome>('GET', '/home'),
      report: (q: ReportQueryInput) => req<BusinessReport>('GET', `?${address(q)}`),
      save: (id: string | null, b: BusinessSavedReportInput) =>
        id
          ? req<BusinessReportsHome>('PUT', `/saved/${enc(id)}`, b)
          : req<BusinessReportsHome>('POST', '/saved', b),
      remove: (id: string) => req<BusinessReportsHome>('DELETE', `/saved/${enc(id)}`),
      sendNow: (id: string) => req<BusinessReportsHome>('POST', `/saved/${enc(id)}/send`, {}),
      download: async (format: 'pdf' | 'xlsx' | 'csv', q: ReportQueryInput, name: string) => {
        const res = await fetch(
          `${API_URL}/v1/business/reports/file/${format}?${address({ ...q, name })}`,
          { headers: { authorization: `Bearer ${await getAccessToken()}` } },
        );
        if (!res.ok) throw new Error(`The file could not be made (${res.status})`);
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a');
        a.href = url;
        a.download = decodeURIComponent(
          res.headers.get('content-disposition')?.split("UTF-8''")[1] ?? `${name}.${format}`,
        );
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    };
  }, [getAccessToken]);
}
export type ReportsApi = ReturnType<typeof useReportsApi>;
