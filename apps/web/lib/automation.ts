'use client';
import * as React from 'react';
import type {
  BroadcastChannel,
  ChannelStatus,
  WorkflowInput,
  Workflow,
  WorkflowLogEntry,
  WorkflowRun,
  WorkflowTestResult,
  WorkflowVersion,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';

const A = '/v1/business/automation';

export interface AutomationOptions {
  templates: { id: string; name: string; channel: BroadcastChannel; ready: boolean }[];
  audiences: { id: string; name: string; kind: 'list' | 'segment' | 'network' }[];
  stages: { id: string; name: string }[];
  team: { userId: string; displayName: string }[];
  broadcasts: { id: string; name: string }[];
  tags: string[];
  channels: ChannelStatus[];
  chatbots: { id: string; name: string; options: string[] }[];
  teams: { id: string; name: string }[];
  /** People who can open the Business Inbox. */
  agents: { userId: string; displayName: string }[];
  workflows: { id: string; name: string; status: Workflow['status'] }[];
  /** How many may be on at once (null = no limit) and how many are. */
  maxActive: number | null;
  active: number;
  webhooks: boolean;
  /** Managers only. */
  webhookSecret: string | null;
  everyoneAllowed: boolean;
}

export interface ContactWorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  status: WorkflowRun['status'];
  reason: string;
  startedAt: string;
  endedAt: string | null;
  note: string | null;
}

/** Business → Automation (docs/automation.md). */
export function useAutomationApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, `${A}${path}`, { token: await getAccessToken(), body });
    const enc = encodeURIComponent;
    return {
      options: () => req<AutomationOptions>('GET', '/options'),
      list: (status = '') =>
        req<Workflow[]>('GET', `/workflows${status ? `?status=${enc(status)}` : ''}`),
      get: (id: string) => req<Workflow>('GET', `/workflows/${enc(id)}`),
      create: (b: WorkflowInput) => req<Workflow>('POST', '/workflows', b),
      update: (id: string, b: WorkflowInput) => req<Workflow>('PATCH', `/workflows/${enc(id)}`, b),
      remove: (id: string) => req<unknown>('DELETE', `/workflows/${enc(id)}`),
      duplicate: (id: string) => req<Workflow>('POST', `/workflows/${enc(id)}/duplicate`),
      activate: (id: string) => req<Workflow>('POST', `/workflows/${enc(id)}/activate`),
      pause: (id: string) => req<Workflow>('POST', `/workflows/${enc(id)}/pause`),
      test: (
        id: string,
        b: {
          contactId: string;
          assumeReplied: boolean;
          assumeClicked: boolean;
          assumeFinished: boolean;
          assumeAnswer: string;
        },
      ) => req<WorkflowTestResult>('POST', `/workflows/${enc(id)}/test`, b),
      enrol: (id: string, b: { contactIds?: string[]; audienceId?: string | null }) =>
        req<{ entered: number; notEntered: Record<string, number> }>(
          'POST',
          `/workflows/${enc(id)}/enrol`,
          b,
        ),
      versions: (id: string) => req<WorkflowVersion[]>('GET', `/workflows/${enc(id)}/versions`),
      restore: (id: string, version: number) =>
        req<Workflow>('POST', `/workflows/${enc(id)}/versions/${version}/restore`),
      runs: (id: string, status = '', page = 0) =>
        req<{ items: WorkflowRun[]; total: number }>(
          'GET',
          `/workflows/${enc(id)}/runs?status=${enc(status)}&page=${page}`,
        ),
      stopRun: (id: string, runId: string) =>
        req<{ stopped: boolean }>('POST', `/workflows/${enc(id)}/runs/${enc(runId)}/stop`),
      log: (id: string, q: { runId?: string; problems?: boolean } = {}) =>
        req<WorkflowLogEntry[]>(
          'GET',
          `/workflows/${enc(id)}/log?${q.runId ? `runId=${enc(q.runId)}&` : ''}${q.problems ? 'outcome=problems' : ''}`,
        ),
      contacts: (q: string) =>
        req<{ id: string; name: string; detail: string; lifecycle: string }[]>(
          'GET',
          `/contacts?q=${enc(q)}`,
        ),
      forContact: (contactId: string) =>
        req<ContactWorkflowRun[]>('GET', `/contact/${enc(contactId)}`),
    };
  }, [getAccessToken]);
}
export type AutomationApi = ReturnType<typeof useAutomationApi>;
