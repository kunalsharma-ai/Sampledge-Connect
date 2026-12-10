'use client';
import * as React from 'react';
import { Gauge, Lock, Save, ShieldAlert, Sparkles, Undo2, UserRound, Users } from 'lucide-react';
import type {
  EntitlementOverride,
  UserSummary,
  WorkspaceEntitlementsView,
} from '@sampledge/contracts';
import { Avatar, Badge, Button, StateView, cn, useToast } from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useEngineChange } from '@/lib/engine';
import { useEntitlementsApi } from './api';
import { RulesBoard, cleanDraft, type RulesDraft } from './rule-editor';
import { UsageMeter } from './usage';

type Subject = { kind: 'role'; id: 'admin' | 'member' | 'guest' } | { kind: 'member'; id: string };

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

  const load = React.useCallback(() => {
    api
      .workspace()
      .then((x) => {
        setD(x);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  React.useEffect(() => {
    (async () => apiRequest<UserSummary[]>('GET', '/v1/users', { token: await getAccessToken() }))()
      .then((u) => setPeople(u.filter((x) => x.role !== 'owner')))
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
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading your plan" />
    );

  const metered = Object.values(d.effective).filter((e) => e.limits.length && e.access === 'on');
  const blocked = Object.values(d.effective).filter((e) => e.access !== 'on');
  const label = (k: string) => d.features.find((f) => f.key === k)?.label ?? k;
  const dirty =
    JSON.stringify(cleanDraft(draft, 'restrict')) !==
    JSON.stringify(cleanDraft((current?.rules as RulesDraft) ?? {}, 'restrict'));
  const subjectName =
    subject.kind === 'role'
      ? ROLE_LABELS[subject.id]
      : (people.find((p) => p.userId === subject.id)?.displayName ?? 'This member');
  const count = (r: EntitlementOverride) => Object.keys(r.rules).length;

  const save = async () => {
    setSaving(true);
    try {
      const next = await api.restrict(subject.kind, subject.id, cleanDraft(draft, 'restrict'), '');
      setD(next);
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
        <div>
          <h3 className="text-label text-text">Who can use what</h3>
          <p className="text-meta text-text-muted">
            Turn features off or set lower limits for a role or one person. You can only narrow what
            your plan gives; to get more, change your plan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          <label className="flex items-center gap-2 text-meta text-text-muted">
            <UserRound className="size-4" aria-hidden />
            <select
              aria-label="One member"
              className="h-9 max-w-[240px] rounded-full border border-border bg-surface px-3 text-label text-text"
              value={subject.kind === 'member' ? subject.id : ''}
              onChange={(e) =>
                e.target.value
                  ? setSubject({ kind: 'member', id: e.target.value })
                  : setSubject({ kind: 'role', id: 'member' })
              }
            >
              <option value="">One member…</option>
              {people.map((p) => {
                const n = d.restrictions.find(
                  (x) => x.subject === 'member' && x.subjectId === p.userId,
                );
                return (
                  <option key={p.userId} value={p.userId}>
                    {p.displayName}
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
        <RulesBoard
          features={d.features}
          rules={draft}
          onChange={setDraft}
          audience="workspace"
          mode="restrict"
          readOnly={!canEdit}
        />
        {canEdit && dirty ? (
          <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-xl border border-accent/40 bg-surface-raised px-4 py-3 shadow-lg">
            <span className="flex-1 text-label text-text">Unsaved changes for {subjectName}</span>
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
