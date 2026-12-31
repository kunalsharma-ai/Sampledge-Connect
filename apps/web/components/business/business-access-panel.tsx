'use client';
import * as React from 'react';
import { Check, Search } from 'lucide-react';
import {
  BUSINESS_MODULES,
  type BusinessAccessView,
  type BusinessModuleKey,
  type BusinessPerson,
} from '@sampledge/contracts';
import { Button, Avatar, Badge, Input, StateView, cn, useToast, PersonLink } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useBusinessApi, useBusinessChange } from '@/lib/business';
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

  const set = async (p: BusinessPerson, seat: boolean, modules: BusinessModuleKey[]) => {
    setBusy(p.userId);
    try {
      setView(await api.setPerson(p.userId, { seat, modules }));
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
      <div className="mx-auto w-full max-w-3xl">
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
          <Body view={view} q={q} setQ={setQ} busy={busy} onSet={set} />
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
  onSet: (p: BusinessPerson, seat: boolean, modules: BusinessModuleKey[]) => void;
}) {
  const allowed = BUSINESS_MODULES.filter((m) => view.allowed.includes(m.key));
  const full = view.maxSeats !== null && view.seatsUsed >= view.maxSeats;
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
            {p.seat ? (
              <div className="flex flex-wrap gap-1.5" aria-label={`${p.displayName}'s modules`}>
                {allowed.map((m) => {
                  const on = p.modules.includes(m.key);
                  return (
                    <button
                      key={m.key}
                      type="button"
                      aria-pressed={on}
                      disabled={busy === p.userId || p.owner}
                      onClick={() =>
                        onSet(
                          p,
                          true,
                          on ? p.modules.filter((x) => x !== m.key) : [...p.modules, m.key],
                        )
                      }
                      className={cn(
                        'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-meta transition-colors',
                        on
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-dashed border-border text-text-subtle line-through',
                      )}
                    >
                      {on ? <Check className="size-3" aria-hidden /> : null}
                      {m.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <label className="flex items-center gap-2 text-meta text-text-muted">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-accent)]"
                checked={p.seat}
                disabled={busy === p.userId || p.owner || (!p.seat && full)}
                onChange={(e) => onSet(p, e.target.checked, e.target.checked ? view.allowed : [])}
                aria-label={`Business for ${p.displayName}`}
              />
              Business
            </label>
          </li>
        ))}
      </ul>
    </>
  );
}
