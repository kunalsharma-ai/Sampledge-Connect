import type { Project } from '@sampledge/contracts';
import { useEffect } from 'react';
import { useWorkspace } from './AppProvider';
import { useWorkList } from './hooks';

/**
 * The projects you can see: from the server when online, else the copy on this phone. Reloads
 * when one changes here or on any other device.
 */
export function useProjects() {
  const { engine } = useWorkspace();
  const list = useWorkList<Project>(
    async () => (await engine.workLoad<Project[]>('/v1/projects')) ?? [],
    [],
  );
  const { reload } = list;
  useEffect(() => engine.events.on('project', () => reload()), [engine]); // eslint-disable-line react-hooks/exhaustive-deps
  return list;
}

export const projectPath = (projectId: string, member?: string) =>
  `/v1/projects/${encodeURIComponent(projectId)}${member ? `/members/${encodeURIComponent(member)}` : ''}`;
