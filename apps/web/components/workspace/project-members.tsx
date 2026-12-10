'use client';
import * as React from 'react';
import { UserPlus, X } from 'lucide-react';
import { PROJECT_ROLES, type Project, type ProjectRole } from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { useWorkApi } from '@/lib/work';
import { PeoplePicker, selectClass } from './work-ui';
import { avatarUrl } from './helpers';

export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = {
  admin: 'Admin',
  member: 'Member',
  guest: 'Guest',
};
const ROLE_HINT: Record<ProjectRole, string> = {
  admin: 'Manages the project and its people',
  member: 'Works in the project and its channel',
  guest: 'Can read, can’t post',
};

/**
 * Who is in a project and their roles (issue #144). Project admins and organization admins
 * add and remove people and change roles at any time, including handing the admin role to
 * someone else; everyone else sees the list. Changes reach everyone straight away.
 */
export function ProjectMembersDialog({
  project,
  me,
  directory,
  onOpenChange,
  onChanged,
}: {
  project: Project | null;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpenChange: (open: boolean) => void;
  onChanged: (p: Project) => void;
}) {
  const api = useWorkApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState<string[]>([]);
  const [addRole, setAddRole] = React.useState<ProjectRole>('member');
  React.useEffect(() => {
    setAdding([]);
    setAddRole('member');
  }, [project?.projectId]);
  if (!project) return null;

  const manage = project.canManage;
  const admins = project.members.filter((m) => m.role === 'admin').length;
  const run = async (key: string, fn: () => Promise<Project>, done?: string) => {
    setBusy(key);
    try {
      const p = await fn();
      onChanged(p);
      if (done) toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t change that', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const nameOf = (id: string) => directory.get(id)?.displayName ?? 'Someone';
  const members = [...project.members].sort(
    (a, b) =>
      PROJECT_ROLES.indexOf(a.role) - PROJECT_ROLES.indexOf(b.role) ||
      nameOf(a.userId).localeCompare(nameOf(b.userId)),
  );
  const inProject = new Set(project.members.map((m) => m.userId));

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        title={`People in ${project.name}`}
        description="Only the people in a project, and organization admins, can see it and its channel."
        className="w-[min(600px,calc(100vw-2rem))]"
      >
        <ul
          className="max-h-[42dvh] divide-y divide-border overflow-y-auto rounded-lg border border-border"
          aria-label="Project members"
        >
          {members.map((m) => {
            const u = directory.get(m.userId);
            const lastAdmin = m.role === 'admin' && admins <= 1;
            return (
              <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
                <Avatar name={nameOf(m.userId)} src={avatarUrl(u?.avatarUrl)} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">
                    {nameOf(m.userId)}
                    {m.userId === me ? <span className="text-text-subtle"> (you)</span> : null}
                  </span>
                  <span className="block truncate text-meta text-text-subtle">
                    {ROLE_HINT[m.role]}
                  </span>
                </span>
                {manage ? (
                  <select
                    aria-label={`Role for ${nameOf(m.userId)}`}
                    className={cn(selectClass, 'h-9 w-32')}
                    value={m.role}
                    disabled={busy !== null}
                    title={lastAdmin ? 'Make someone else an admin first' : undefined}
                    onChange={(e) =>
                      void run(
                        m.userId,
                        () =>
                          api.setProjectMember(
                            project.projectId,
                            m.userId,
                            e.target.value as ProjectRole,
                          ),
                        `${nameOf(m.userId)} is now ${PROJECT_ROLE_LABEL[e.target.value as ProjectRole].toLowerCase()}`,
                      )
                    }
                  >
                    {PROJECT_ROLES.map((r) => (
                      <option key={r} value={r} disabled={lastAdmin && r !== 'admin'}>
                        {PROJECT_ROLE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-meta text-text-muted">{PROJECT_ROLE_LABEL[m.role]}</span>
                )}
                {(manage || m.userId === me) && !lastAdmin ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={
                      m.userId === me ? 'Leave project' : `Remove ${nameOf(m.userId)} from project`
                    }
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        `rm-${m.userId}`,
                        () => api.removeProjectMember(project.projectId, m.userId),
                        m.userId === me ? 'You left the project' : `${nameOf(m.userId)} removed`,
                      )
                    }
                  >
                    <X />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>

        {manage ? (
          <div className="mt-4 rounded-lg border border-border p-3">
            <p className="mb-2 flex items-center gap-2 text-label text-text">
              <UserPlus className="size-4 text-accent" /> Add people
            </p>
            <PeoplePicker
              label="Add people"
              candidates={[...directory.keys()].filter((id) => !inProject.has(id))}
              picked={adding}
              onChange={setAdding}
              directory={directory}
              emptyText="Everyone here is already in this project."
            />
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              <label className="flex items-center gap-2 text-meta text-text-muted">
                Add as
                <select
                  aria-label="Role for new people"
                  className={cn(selectClass, 'h-9 w-32')}
                  value={addRole}
                  onChange={(e) => setAddRole(e.target.value as ProjectRole)}
                >
                  {PROJECT_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {PROJECT_ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                size="sm"
                disabled={!adding.length || busy !== null}
                loading={busy === 'add'}
                onClick={() =>
                  void run(
                    'add',
                    async () => {
                      let p = project;
                      for (const id of adding)
                        p = await api.setProjectMember(project.projectId, id, addRole);
                      setAdding([]);
                      return p;
                    },
                    adding.length === 1
                      ? `${nameOf(adding[0]!)} added`
                      : `${adding.length} people added`,
                  )
                }
              >
                Add {adding.length ? adding.length : ''}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
