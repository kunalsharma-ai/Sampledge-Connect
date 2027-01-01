'use client';
import * as React from 'react';
import { Plus, Search } from 'lucide-react';
import {
  BUSINESS_LEVELS,
  BUSINESS_LEVEL_HINTS,
  BUSINESS_LEVEL_LABELS,
  BUSINESS_MODULES,
  BusinessRoleInputSchema,
  businessModule,
  sectionsNotGiven,
  type BusinessAccessView,
  type BusinessLevel,
  type BusinessLevels,
  type BusinessModuleKey,
  type BusinessPerson,
  type BusinessRole,
  type BusinessRoleInput,
  type SetBusinessPersonRequest,
} from '@sampledge/contracts';
import {
  Button,
  Avatar,
  Badge,
  Field,
  Input,
  StateView,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useBusinessApi, useBusinessChange } from '@/lib/business';
import { Problem } from '@/lib/shop';
import { selectClass } from './select-class';
import { Ask, SureButton } from './shop-parts';
import { avatarUrl } from '@/components/workspace/helpers';

const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.message : 'Something went wrong. Try again.';

/**
 * Settings → Workspace → Business access (owner, or a super admin with business.manage).
 * Gives Business to selected people, inside what SampConnect allowed this workspace.
 */
export function BusinessAccessPanel() {
  const api = useBusinessApi();
  const { toast } = useToast();
  const [view, setView] = React.useState<BusinessAccessView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    api
      .access()
      .then((r) => {
        setView(r);
        setError(null);
      })
      .catch((e) => setError(errText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['access'], load);

  const set = async (p: BusinessPerson, body: SetBusinessPersonRequest) => {
    setBusy(p.userId);
    try {
      setView(await api.setPerson(p.userId, body));
    } catch (e) {
      toast({ title: 'Couldn’t change Business access', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <main
      className="min-w-0 flex-1 overflow-y-auto px-4 pb-24 pt-5 sm:px-8 md:pb-10"
      data-testid="settings-panel-business-access"
    >
      <div className="mx-auto w-full max-w-5xl">
        <h1 className="font-display text-h2 text-text">Business access</h1>
        <p className="mt-1 text-label font-normal text-text-muted">
          Choose who gets the Business side and which of its modules. Only these people see the
          Business switch.
        </p>
        {!view ? (
          error ? (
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
            <StateView state="loading" title="Loading people" />
          )
        ) : !view.enabled ? (
          <div className="mt-6">
            <StateView
              state="empty"
              title="Business isn’t on for this workspace"
              description="SampConnect turns Business on for a workspace. Ask your SampConnect contact if you want it."
            />
          </div>
        ) : (
          <>
            <Body view={view} q={q} setQ={setQ} busy={busy} onSet={set} />
            <Roles view={view} onView={setView} />
          </>
        )}
      </div>
    </main>
  );
}

function Body({
  view,
  q,
  setQ,
  busy,
  onSet,
}: {
  view: BusinessAccessView;
  q: string;
  setQ: (v: string) => void;
  busy: string | null;
  onSet: (p: BusinessPerson, body: SetBusinessPersonRequest) => void;
}) {
  const allowed = BUSINESS_MODULES.filter((m) => view.allowed.includes(m.key));
  const full = view.maxSeats !== null && view.seatsUsed >= view.maxSeats;
  const lacking = view.people.filter((p) => sectionsNotGiven(p, view.allowed).length > 0);
  const needle = q.trim().toLowerCase();
  const people = view.people
    .filter(
      (p) =>
        !needle ||
        p.displayName.toLowerCase().includes(needle) ||
        p.email.toLowerCase().includes(needle),
    )
    .sort((a, b) => Number(b.owner) - Number(a.owner) || Number(b.seat) - Number(a.seat));

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Badge tone={full ? 'warning' : 'success'}>
          {view.seatsUsed} of {view.maxSeats ?? 'unlimited'} people have Business
        </Badge>
        <span className="text-meta text-text-subtle">
          Modules allowed: {allowed.map((m) => m.label).join(', ') || 'none'}
        </span>
      </div>
      {full ? (
        <p className="mt-2 rounded-lg border border-border bg-surface-sunken px-3 py-2 text-meta text-text-muted">
          All Business seats are in use. Remove someone, or ask SampConnect for more.
        </p>
      ) : null}
      {lacking.length ? (
        <p
          className="mt-2 rounded-lg border border-border bg-surface-sunken px-3 py-2 text-meta text-text-muted"
          data-testid="business-lacking"
        >
          {lacking.length === 1 ? '1 person doesn’t' : `${lacking.length} people don’t`} have every
          section that is on. When SampConnect turns on a new section, only the owner and people
          with a role that includes it get it at once. Give it to the others below.
        </p>
      ) : null}
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
        <Input
          aria-label="Search people"
          placeholder="Search people"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="pl-9"
        />
      </div>
      <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-surface">
        {people.map((p) => (
          <li key={p.userId} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Avatar
              profileId={p.userId}
              name={p.displayName}
              src={avatarUrl(p.avatarUrl)}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-label text-text">
                <PersonLink userId={p.userId} name={p.displayName} />
                {p.owner ? <span className="ml-2 text-meta text-text-subtle">Owner</span> : null}
              </p>
              <p className="truncate text-meta text-text-subtle">{p.title ?? p.email}</p>
            </div>
            {p.seat && !p.owner ? (
              <select
                aria-label={`Role of ${p.displayName}`}
                className={cn(selectClass, 'w-52')}
                disabled={busy === p.userId}
                value={p.roleId ?? ''}
                onChange={(e) =>
                  onSet(
                    p,
                    e.target.value
                      ? { seat: true, roleId: e.target.value }
                      : { seat: true, modules: p.modules, levels: p.levels },
                  )
                }
              >
                <option value="">Section by section</option>
                {view.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            ) : null}
            <label className="flex items-center gap-2 text-meta text-text-muted">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-accent)]"
                checked={p.seat}
                disabled={busy === p.userId || p.owner || (!p.seat && full)}
                onChange={(e) =>
                  onSet(p, {
                    seat: e.target.checked,
                    modules: e.target.checked ? view.allowed : [],
                  })
                }
                aria-label={`Business for ${p.displayName}`}
              />
              Business
            </label>
            {sectionsNotGiven(p, view.allowed).length ? (
              <div className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-surface-sunken px-3 py-2">
                <p className="min-w-0 flex-1 text-meta text-text-muted">
                  Not in their menu:{' '}
                  {sectionsNotGiven(p, view.allowed)
                    .map((k) => businessModule(k).label)
                    .join(', ')}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy === p.userId}
                  aria-label={`Give ${p.displayName} all sections`}
                  onClick={() => onSet(p, giveAll(p, view.allowed))}
                >
                  Give all sections
                </Button>
              </div>
            ) : null}
            {p.seat && !p.owner ? (
              <LevelGrid
                allowed={allowed}
                levels={p.levels}
                who={p.displayName}
                disabled={busy === p.userId || p.roleId !== null}
                onChange={(levels) =>
                  onSet(p, {
                    seat: true,
                    modules: Object.keys(levels) as BusinessModuleKey[],
                    levels,
                  })
                }
              />
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Every section that is on; what they have keeps its level, the rest is "work". */
const giveAll = (p: BusinessPerson, allowed: BusinessModuleKey[]): SetBusinessPersonRequest => ({
  seat: true,
  modules: allowed,
  levels: Object.fromEntries(allowed.map((m) => [m, p.levels[m] ?? 'work'])),
});

/** One choice for each section. A role is shown the same way, but changed at the role. */
function LevelGrid({
  allowed,
  levels,
  who,
  disabled,
  onChange,
  narrow,
}: {
  allowed: { key: BusinessModuleKey; label: string }[];
  levels: BusinessLevels;
  who: string;
  disabled?: boolean;
  onChange: (l: BusinessLevels) => void;
  /** In a dialog: two columns at most. */
  narrow?: boolean;
}) {
  return (
    <div
      className={cn('grid w-full gap-x-6 gap-y-1.5 sm:grid-cols-2', !narrow && 'lg:grid-cols-3')}
    >
      {allowed.map((m) => (
        <label key={m.key} className="flex items-center gap-2 text-meta text-text-muted">
          <span className="min-w-0 flex-1 truncate">{m.label}</span>
          <select
            aria-label={`${m.label} for ${who}`}
            className={cn(selectClass, 'h-7 w-24 px-1.5 text-meta')}
            disabled={disabled}
            value={levels[m.key] ?? ''}
            onChange={(e) => {
              const next = { ...levels };
              if (e.target.value) next[m.key] = e.target.value as BusinessLevel;
              else delete next[m.key];
              onChange(next);
            }}
          >
            <option value="">No</option>
            {BUSINESS_LEVELS.map((l) => (
              <option key={l} value={l}>
                {BUSINESS_LEVEL_LABELS[l]}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

/** Ready roles, and roles of the workspace's own (docs/business-roles.md). */
function Roles({
  view,
  onView,
}: {
  view: BusinessAccessView;
  onView: (v: BusinessAccessView) => void;
}) {
  const api = useBusinessApi();
  const { toast } = useToast();
  const [editing, setEditing] = React.useState<BusinessRole | 'new' | null>(null);
  const allowed = BUSINESS_MODULES.filter((m) => view.allowed.includes(m.key));
  const text = (r: BusinessRole) =>
    BUSINESS_LEVELS.slice()
      .reverse()
      .map((l) => {
        const of = allowed.filter((m) => r.levels[m.key] === l).map((m) => m.label);
        return of.length ? `${BUSINESS_LEVEL_LABELS[l]}: ${of.join(', ')}` : '';
      })
      .filter(Boolean)
      .join('. ');
  return (
    <section className="mt-8" data-testid="business-roles">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-h3 text-text">Roles</h2>
          <p className="text-label font-normal text-text-muted">
            {BUSINESS_LEVELS.map(
              (l) => `${BUSINESS_LEVEL_LABELS[l]}: ${BUSINESS_LEVEL_HINTS[l]}`,
            ).join('. ')}
            .
          </p>
        </div>
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus /> New role
        </Button>
      </div>
      <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-surface">
        {view.roles.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-label text-text">
                {r.name}
                <span className="ms-2 text-meta text-text-subtle">
                  {r.people === 1 ? '1 person' : `${r.people} people`}
                </span>
              </p>
              {r.hint ? <p className="text-meta text-text-muted">{r.hint}</p> : null}
              <p className="text-meta text-text-subtle">{text(r) || 'Nothing in this workspace'}</p>
            </div>
            {r.ready ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setEditing({ ...r, id: '', name: `${r.name} 2`, ready: false })}
              >
                Copy
              </Button>
            ) : (
              <>
                <Button size="sm" variant="secondary" onClick={() => setEditing(r)}>
                  Edit
                </Button>
                <SureButton
                  sure="Delete the role?"
                  onSure={() =>
                    void api
                      .deleteRole(r.id)
                      .then(onView, (e) => toast({ title: errText(e), tone: 'danger' }))
                  }
                >
                  Delete
                </SureButton>
              </>
            )}
          </li>
        ))}
      </ul>
      {editing ? (
        <RoleDialog
          role={editing === 'new' ? null : editing}
          allowed={allowed}
          onClose={() => setEditing(null)}
          onGo={async (id, b) => {
            onView(await api.saveRole(id, b));
            setEditing(null);
          }}
        />
      ) : null}
    </section>
  );
}

function RoleDialog({
  role,
  allowed,
  onClose,
  onGo,
}: {
  role: BusinessRole | null;
  allowed: { key: BusinessModuleKey; label: string }[];
  onClose: () => void;
  onGo: (id: string | null, b: BusinessRoleInput) => Promise<void>;
}) {
  const [name, setName] = React.useState(role?.name ?? '');
  const [hint, setHint] = React.useState(role?.hint ?? '');
  const [levels, setLevels] = React.useState<BusinessLevels>(role?.levels ?? {});
  return (
    <Ask
      title={role?.id ? 'Edit role' : 'New role'}
      description={
        role?.people
          ? 'It changes at once for everybody who has it.'
          : 'Give it to people in the list above.'
      }
      button="Save"
      onClose={onClose}
      onGo={async () => {
        const ok = BusinessRoleInputSchema.safeParse({ name, hint, levels });
        if (!ok.success) throw new Problem(ok.error.issues[0]!.message);
        await onGo(role?.id || null, ok.data);
      }}
    >
      <Field label="Name" htmlFor="r-name">
        <Input id="r-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="What it is for" htmlFor="r-hint" hint="Optional">
        <Input id="r-hint" maxLength={160} value={hint} onChange={(e) => setHint(e.target.value)} />
      </Field>
      <LevelGrid narrow allowed={allowed} levels={levels} who="this role" onChange={setLevels} />
    </Ask>
  );
}
