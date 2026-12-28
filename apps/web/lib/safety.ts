'use client';
import * as React from 'react';
import type {
  SafetyPerson,
  SafetyAccountDetail,
  SafetyAccountPage,
  SafetyActionRequest,
  SafetyAnnouncementRequest,
  SafetyAllowEntry,
  SafetyAppealDecision,
  SafetyAppealRow,
  SafetyAppealView,
  SafetyAuditPage,
  SafetyCaseDetail,
  SafetyCasePage,
  SafetyCheckResult,
  SafetyImportResult,
  SafetyNotificationRow,
  SafetyOverview,
  SafetyPolicyVersion,
  SafetyReport,
  SafetyReportRequest,
  SafetyRule,
  SafetyRuleInput,
  SafetySettings,
  SafetySettingsView,
  SafetyStanding,
  SafetyTerm,
  SafetyTermInput,
  SafetyTermPage,
  SafetyViolationPage,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { API_URL } from './config';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

const qs = (q: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q))
    if (v !== undefined && v !== '' && v !== null) p.set(k, String(v));
  return p.toString();
};
const enc = encodeURIComponent;

/**
 * Platform safety on the web (docs/safety.md): your own standing, reports and appeals, and the
 * Console's Platform safety section. Every check runs on the server; nothing here decides.
 */
export function useSafetyApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const P = '/v1/platform/safety';
    const blob = async (path: string) => {
      const res = await fetch(API_URL + path, {
        headers: { authorization: `Bearer ${await getAccessToken()}` },
      });
      if (!res.ok) throw new Error('The download failed. Please try again.');
      return res.blob();
    };
    return {
      // ── the person themselves
      me: () => req<SafetyStanding>('GET', '/v1/safety/me'),
      report: (body: SafetyReportRequest) =>
        req<{ caseNo: string }>('POST', '/v1/safety/reports', body),
      acknowledge: (id: string) =>
        req<{ ok: true }>('POST', `/v1/safety/warnings/${enc(id)}/acknowledge`),
      appeal: (message: string, caseNo?: string) =>
        req<SafetyAppealView>('POST', '/v1/safety/appeals', { message, caseNo }),
      // ── console
      overview: () => req<SafetyOverview>('GET', `${P}/overview`),
      settings: () => req<SafetySettingsView>('GET', `${P}/settings`),
      saveSettings: (s: SafetySettings) => req<SafetySettingsView>('PUT', `${P}/settings`, s),
      versions: () => req<SafetyPolicyVersion[]>('GET', `${P}/versions`),
      terms: (q: Record<string, unknown>) => req<SafetyTermPage>('GET', `${P}/terms?${qs(q)}`),
      addTerm: (t: SafetyTermInput) => req<SafetyTerm>('POST', `${P}/terms`, t),
      editTerm: (id: string, t: Partial<SafetyTermInput>) =>
        req<SafetyTerm>('PUT', `${P}/terms/${enc(id)}`, t),
      deleteTerm: (id: string) => req<void>('DELETE', `${P}/terms/${enc(id)}`),
      importTerms: (format: 'csv' | 'json', data: string, mode: 'merge' | 'skip_existing') =>
        req<SafetyImportResult>('POST', `${P}/terms/import`, { format, data, mode }),
      exportTerms: (format: 'csv' | 'json') => blob(`${P}/terms/export?format=${format}`),
      rules: () => req<SafetyRule[]>('GET', `${P}/rules`),
      addRule: (r: SafetyRuleInput) => req<SafetyRule>('POST', `${P}/rules`, r),
      editRule: (id: string, r: Partial<SafetyRuleInput>) =>
        req<SafetyRule>('PUT', `${P}/rules/${enc(id)}`, r),
      deleteRule: (id: string) => req<void>('DELETE', `${P}/rules/${enc(id)}`),
      allow: () => req<SafetyAllowEntry[]>('GET', `${P}/allow`),
      addAllow: (a: { phrase: string; language: string; note: string }) =>
        req<void>('POST', `${P}/allow`, a),
      deleteAllow: (id: string) => req<void>('DELETE', `${P}/allow/${enc(id)}`),
      test: (text: string, surface: string, previous: string[] = []) =>
        req<SafetyCheckResult>('POST', `${P}/test`, { text, surface, previous }),
      cases: (q: Record<string, unknown>) => req<SafetyCasePage>('GET', `${P}/cases?${qs(q)}`),
      case: (id: string) => req<SafetyCaseDetail>('GET', `${P}/cases/${enc(id)}`),
      evidence: (id: string) => req<{ text: string }>('POST', `${P}/cases/${enc(id)}/evidence`),
      caseFile: (id: string) => blob(`${P}/cases/${enc(id)}/file`),
      actOnCase: (id: string, action: string, note: string, hours?: number) =>
        req<SafetyCaseDetail>('POST', `${P}/cases/${enc(id)}/action`, { action, note, hours }),
      accounts: (q: Record<string, unknown>) =>
        req<SafetyAccountPage>('GET', `${P}/accounts?${qs(q)}`),
      find: (email: string) => req<SafetyPerson[]>('GET', `${P}/accounts/find?${qs({ email })}`),
      account: (tenantId: string, userId: string) =>
        req<SafetyAccountDetail>('GET', `${P}/accounts/${enc(tenantId)}/${enc(userId)}`),
      announceAccount: (tenantId: string, userId: string, body: SafetyAnnouncementRequest) =>
        req<{ ok: true }>(
          'POST',
          `${P}/accounts/${enc(tenantId)}/${enc(userId)}/announcement`,
          body,
        ),
      actOnAccount: (tenantId: string, userId: string, body: SafetyActionRequest) =>
        req<SafetyAccountDetail>(
          'POST',
          `${P}/accounts/${enc(tenantId)}/${enc(userId)}/action`,
          body,
        ),
      appeals: (status: string) => req<SafetyAppealRow[]>('GET', `${P}/appeals?${qs({ status })}`),
      decide: (id: string, d: SafetyAppealDecision) =>
        req<SafetyAppealRow>('POST', `${P}/appeals/${enc(id)}/decision`, d),
      appealFile: (id: string) => blob(`${P}/appeals/files/${enc(id)}`),
      violations: (q: Record<string, unknown>) =>
        req<SafetyViolationPage>('GET', `${P}/violations?${qs(q)}`),
      violationText: (id: string) =>
        req<{ text: string }>('POST', `${P}/violations/${enc(id)}/evidence`),
      periodReport: (q: Record<string, unknown>) =>
        req<SafetyReport>('GET', `${P}/report?${qs(q)}`),
      exportReport: (kind: 'violations' | 'summary', q: Record<string, unknown>) =>
        blob(`${P}/report/export?${qs({ ...q, kind })}`),
      notifications: () => req<SafetyNotificationRow[]>('GET', `${P}/notifications`),
      audit: (q: Record<string, unknown>) => req<SafetyAuditPage>('GET', `${P}/audit?${qs(q)}`),
    };
  }, [getAccessToken]);
}

/** Banned or suspended people can't sign in, so the appeal form works signed out. */
export async function publicAppeal(email: string, caseNo: string, message: string) {
  await apiRequest<void>('POST', '/v1/safety/appeals/public', { body: { email, caseNo, message } });
}

/** Your standing, kept live (a block, a warning or a decision updates it on every device). */
export function useSafetyStanding() {
  const api = useSafetyApi();
  const [standing, setStanding] = React.useState<SafetyStanding | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.me().then(
      (s) => (setStanding(s), setError(null)),
      (e) => setError((e as Error).message),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useEngineChange(['safety'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'safety' && e.kind === 'standing')) load();
  });
  return { standing, error, reload: load };
}
