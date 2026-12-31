'use client';
import * as React from 'react';
import {
  Gauge,
  History,
  Info,
  Lock,
  Save,
  Share2,
  ShieldAlert,
  Sparkles,
  Undo2,
  UserRound,
  Users,
  UsersRound,
} from 'lucide-react';
import type {
  EntitlementOverride,
  UserSummary,
  WorkspaceEntitlementsView,
} from '@sampledge/contracts';
import { Avatar, Badge, Button, StateView, cn, useToast, PersonLink } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useEngineChange } from '@/lib/engine';
import { useEntitlementsApi } from './api';
import { RulesBoard, cleanDraft, type RulesDraft } from './rule-editor';
import { UsageMeter } from './usage';
import { AllocationHistoryList } from './allocation-history';

type Subject =
  | { kind: 'role'; id: 'admin' | 'member' | 'guest' }
  | { kind: 'member'; id: string }
  | { kind: 'group'; id: string };
const INHERIT: Record<Subject['kind'], string> = {
  role: 'As allocated',
  group: 'As role',
  member: 'As group / role',
};

const ROLE_LABELS = { admin: 'Admins', member: 'Members', guest: 'Guests' } as const;
const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;

/**
 * Administration → Plan & features: the workspace's plan and usage, and the owner's own rules
 * that narrow features for a role or one member. Owners can only take away within the plan;
 * SampConnect's plan decides the ceiling (docs/entitlements.md).
 */
export function WorkspacePlanAdmin({ canEdit }: { canEdit: boolean }) {
  const api = useEntitlementsApi();
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [d, setD] = React.useState<WorkspaceEntitlementsView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [people, setPeople] = React.useState<UserSummary[]>([]);
  const [subject, setSubject] = React.useState<Subject>({ kind: 'role', id: 'member' });
  const [draft, setDraft] = React.useState<RulesDraft>({});
  const [saving, setSaving] = React.useState(false);
  const [tab, setTab] = React.useState<'share' | 'history'>('share');
  const [version, setVersion] = React.useState(0);
  const loadHistory = React.useCallback((before: string | null) => api.history(before), [api]);

  const load = React.useCallback(() => {
    api
      .workspace()
      .then((x) => {
        setD(x);
        setError(null);
        setVersion((v) => v + 1);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  React.useEffect(() => {
    (async () => apiRequest<UserSummary[]>('GET', '/v1/users', { token: await getAccessToken() }))()
      .then((u) => setPeople(u.filter((x) => x.role !== 'owner' && x.status === 'active')))
      .catch(() => undefined);
  }, [getAccessToken]);
  useEngineChange(['entitlements'], () => load());

  const current = React.useMemo(
    () =>
      d?.restrictions.find((r) => r.subject === subject.kind && r.subjectId === subject.id) ?? null,
    [d, subject],
  );
  React.useEffect(() => setDraft((current?.rules as RulesDraft) ?? {}), [current]);

  if (!d)
    return error ? (
      <StateView
        state="error"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    ) : (
      <StateView state="loading" title="Loading your plan" />
    );

  const metered = Object.values(d.effective).filter((e) => e.limits.length && e.access === 'on');
  const blocked = Object.values(d.effective).filter((e) => e.access !== 'on');
  const label = (k: string) => d.features.find((f) => f.key === k)?.label ?? k;
  const dirty =
    JSON.stringify(cleanDraft(draft, 'share')) !==
    JSON.stringify(cleanDraft((current?.rules as RulesDraft) ?? {}, 'share'));
  const editable = canEdit && d.canEdit;
  const subjectName =
    subject.kind === 'role'
      ? ROLE_LABELS[subject.id]
      : subject.kind === 'group'
        ? (d.groups.find((g) => g.groupId === subject.id)?.name ?? 'This group')
        : (people.find((p) => p.userId === subject.id)?.displayName ?? 'This member');
  const count = (r: EntitlementOverride) => Object.keys(r.rules).length;

  const save = async () => {
    setSaving(true);
    try {
      const next = await api.restrict(subject.kind, subject.id, cleanDraft(draft, 'share'), '');
      setD(next);
      setVersion((v) => v + 1);
      toast({ title: `Saved for ${subjectName}`, tone: 'success' });
    } catch (e) {
      toast({ title: 'That didn’t save', description: errorText(e), tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5" data-testid="workspace-plan">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-surface p-5">
        <div
          className="pointer-events-none absolute -right-10 -top-16 size-56 rounded-full opacity-25 blur-3xl"
          style={{ background: d.plan?.color ?? 'var(--sc-color-accent)' }}
          aria-hidden
        />
        <div className="relative flex flex-wrap items-center gap-4">
          <span
            className="grid size-12 place-items-center rounded-xl text-white shadow-sm"
            style={{ background: d.plan?.color ?? 'var(--sc-color-accent)' }}
          >
            <Sparkles className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-meta uppercase tracking-wide text-text-subtle">Your plan</p>
            <p className="font-display text-h2 text-text">
              {d.plan?.name ?? 'No plan: everything is on'}
            </p>
            <p className="text-meta text-text-muted">
              Applies to every member automatically. Personal accounts keep their own plan.
            </p>
          </div>
          <div className="flex gap-2">
            <Pill icon={Gauge} value={metered.length} label="with limits" />
            <Pill icon={Lock} value={blocked.length} label="locked or off" />
            <Pill
              icon={ShieldAlert}
              value={d.restrictions.length}
              label={d.restrictions.length === 1 ? 'rule of yours' : 'rules of yours'}
            />
          </div>
        </div>
      </div>

      {metered.length ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-3 text-label text-text">Usage this period</h3>
          <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
            {metered.map((e) => (
              <div key={e.key}>
                <p className="mb-1 truncate text-label font-normal text-text">{label(e.key)}</p>
                <div className="flex flex-col gap-2">
                  {e.limits.map((l, i) => (
                    <UsageMeter key={i} l={l} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1 basis-72">
            <h3 className="text-label text-text">Who can use what</h3>
            <p className="text-meta text-text-muted">
              Share what SampConnect allocated to your workspace with roles, groups and people. A
              person’s own setting wins, then their groups, then their role. Nothing outside your
              allocation can be shared, and you and Super Admins with full access always get all of
              it.
            </p>
            {d.yours ? (
              <p className="mt-2 flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-meta text-text-muted">
                <Info className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                <span>
                  You can share only the features you have yourself, and you can’t change your own
                  access or that of admins with more powers than you.
                </span>
              </p>
            ) : null}
          </div>
          <div role="tablist" className="flex shrink-0 rounded-full border border-border p-0.5">
            {(
              [
                ['share', 'Share features', Share2],
                ['history', 'History', History],
              ] as const
            ).map(([id, text, Icon]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-full px-3 text-label',
                  tab === id ? 'bg-accent-soft text-accent' : 'text-text-muted hover:text-text',
                )}
              >
                <Icon className="size-4" aria-hidden />
                {text}
              </button>
            ))}
          </div>
        </div>
        {tab === 'history' ? (
          <AllocationHistoryList load={loadHistory} refreshKey={version} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-meta uppercase tracking-wide text-text-subtle">Roles</span>
              {(Object.keys(ROLE_LABELS) as (keyof typeof ROLE_LABELS)[]).map((r) => {
                const rule = d.restrictions.find((x) => x.subject === 'role' && x.subjectId === r);
                const on = subject.kind === 'role' && subject.id === r;
                return (
                  <button
                    key={r}
                    onClick={() => setSubject({ kind: 'role', id: r })}
                    aria-pressed={on}
                    className={cn(
                      'flex h-9 items-center gap-2 rounded-full border px-3 text-label transition-colors',
                      on
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border text-text-muted hover:text-text',
                    )}
                  >
                    <Users className="size-4" aria-hidden />
                    {ROLE_LABELS[r]}
                    {rule ? <Badge tone="warning">{count(rule)}</Badge> : null}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-meta uppercase tracking-wide text-text-subtle">Groups</span>
              {d.groups.length ? (
                d.groups.map((g) => {
                  const rule = d.restrictions.find(
                    (x) => x.subject === 'group' && x.subjectId === g.groupId,
                  );
                  const on = subject.kind === 'group' && subject.id === g.groupId;
                  return (
                    <button
                      key={g.groupId}
                      onClick={() => setSubject({ kind: 'group', id: g.groupId })}
                      aria-pressed={on}
                      className={cn(
                        'flex h-9 max-w-[16rem] items-center gap-2 rounded-full border px-3 text-label transition-colors',
                        on
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border text-text-muted hover:text-text',
                      )}
                    >
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: g.color }}
                        aria-hidden
                      />
                      <UsersRound className="size-4 shrink-0" aria-hidden />
                      <span className="truncate">{g.name}</span>
                      <span className="shrink-0 text-meta text-text-subtle">{g.memberCount}</span>
                      {rule ? <Badge tone="warning">{count(rule)}</Badge> : null}
                    </button>
                  );
                })
              ) : (
                <span className="text-meta text-text-subtle">
                  No groups yet. Make them in Administration → Groups & teams.
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-meta uppercase tracking-wide text-text-subtle">People</span>
              <label className="flex items-center gap-2 text-meta text-text-muted">
                <UserRound className="size-4" aria-hidden />
                <select
                  aria-label="One person"
                  className="h-9 max-w-[240px] rounded-full border border-border bg-surface px-3 text-label text-text"
                  value={subject.kind === 'member' ? subject.id : ''}
                  onChange={(e) =>
                    e.target.value
                      ? setSubject({ kind: 'member', id: e.target.value })
                      : setSubject({ kind: 'role', id: 'member' })
                  }
                >
                  <option value="">One person…</option>
                  {people
                    .filter((p) => p.userId !== d.selfId)
                    .map((p) => {
                      const n = d.restrictions.find(
                        (x) => x.subject === 'member' && x.subjectId === p.userId,
                      );
                      return (
                        <option key={p.userId} value={p.userId}>
                          <PersonLink userId={p.userId} name={p.displayName} />
                          {n ? ` (${count(n)} rules)` : ''}
                        </option>
                      );
                    })}
                </select>
              </label>
            </div>
            {d.restrictions.some((r) => r.subject === 'member') ? (
              <div className="flex flex-wrap gap-1.5">
                {d.restrictions
                  .filter((r) => r.subject === 'member')
                  .map((r) => {
                    const p = people.find((x) => x.userId === r.subjectId);
                    return (
                      <button
                        key={r.subjectId}
                        onClick={() => setSubject({ kind: 'member', id: r.subjectId! })}
                        className="flex items-center gap-1.5 rounded-full border border-border px-2 py-1 text-meta text-text-muted hover:text-text"
                      >
                        <Avatar size="xs" name={p?.displayName ?? '?'} />
                        {p?.displayName ?? 'Former member'} · {count(r)}
                      </button>
                    );
                  })}
              </div>
            ) : null}
            <p className="flex items-start gap-2 rounded-lg bg-accent-soft/50 px-3 py-2 text-meta text-text-muted">
              <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
              <span>
                Editing <strong className="text-text">{subjectName}</strong>.{' '}
                {subject.kind === 'role'
                  ? 'Everyone with this role follows these settings unless a group or their own setting says otherwise.'
                  : subject.kind === 'group'
                    ? 'Members of this group get these settings over their role. Someone in several groups gets the most generous one.'
                    : 'This person’s own settings win over their groups and role.'}{' '}
                Changes reach everyone’s devices straight away.
              </span>
            </p>
            <RulesBoard
              features={d.features}
              rules={draft}
              onChange={setDraft}
              audience="workspace"
              mode="share"
              ceiling={d.effective}
              yours={d.yours}
              inheritLabel={INHERIT[subject.kind]}
              readOnly={!editable}
            />
            {editable && dirty ? (
              <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-surface-raised px-4 py-3 shadow-lg">
                <span className="min-w-0 flex-1 text-label text-text">
                  Unsaved changes for {subjectName}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDraft((current?.rules as RulesDraft) ?? {})}
                >
                  <Undo2 /> Discard
                </Button>
                <Button size="sm" onClick={save} disabled={saving}>
                  <Save /> Save
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

function Pill({
  icon: Icon,
  value,
  label,
}: {
  icon: React.ComponentType<{ className?: string }>;
  value: number;
  label: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-raised/60 px-3 py-2 text-center">
      <p className="flex items-center justify-center gap-1 font-display text-h3 text-text">
        <Icon className="size-4 text-accent" aria-hidden />
        {value}
      </p>
      <p className="text-meta text-text-subtle">{label}</p>
    </div>
  );
}
