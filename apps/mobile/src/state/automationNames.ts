import type { AutomationNames } from '@sampledge/contracts';
import { useBusinessPath } from './useBusiness';

export interface AutomationOptions {
  templates: { id: string; name: string }[];
  audiences: { id: string; name: string; kind: string }[];
  stages: { id: string; name: string }[];
  team: { userId: string; displayName: string }[];
  broadcasts: { id: string; name: string }[];
  chatbots: { id: string; name: string }[];
  teams: { id: string; name: string }[];
  agents: { userId: string; displayName: string }[];
  workflows: { id: string; name: string }[];
}

export const useAutomationOptions = () =>
  useBusinessPath<AutomationOptions>('/v1/business/automation/options', [
    'workflows',
    'templates',
    'audiences',
  ]);

/** Names behind ids, for the shared step and trigger lines. */
export function namesOf(o: AutomationOptions | undefined): AutomationNames {
  return {
    stages: new Map(o?.stages.map((x) => [x.id, x.name])),
    broadcasts: new Map(o?.broadcasts.map((x) => [x.id, x.name])),
    templates: new Map(o?.templates.map((x) => [x.id, x.name])),
    audiences: new Map(o?.audiences.map((x) => [x.id, x.name])),
    people: new Map(
      [...(o?.agents ?? []), ...(o?.team ?? [])].map((x) => [x.userId, x.displayName]),
    ),
    bots: new Map(o?.chatbots?.map((x) => [x.id, x.name])),
    teams: new Map(o?.teams?.map((x) => [x.id, x.name])),
    workflows: new Map(o?.workflows?.map((x) => [x.id, x.name])),
  };
}
