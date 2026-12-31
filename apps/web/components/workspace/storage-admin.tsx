'use client';
import * as React from 'react';
import { Divide, HardDrive, Lock, Save, Timer } from 'lucide-react';
import {
  STORAGE_KINDS,
  STORAGE_KIND_INFO,
  STORAGE_RETENTION_MIN_DAYS,
  formatBytes,
  type AdminStorage,
  type StorageKind,
  type StorageMemberRow,
} from '@sampledge/contracts';
import { Avatar, Badge, Button, Input, StateView, cn, useToast, PersonLink } from '@sampledge/ui';
import { useTenantChange } from '@/lib/engine';
import { fromUnit, toUnit, useStorageApi, type SizeUnit } from '@/lib/storage';
import { KIND_COLOR } from './storage-screen';
import { avatarUrl } from './helpers';
import { FileSharingRules } from './file-sharing-admin';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function SizeInput({
  bytes,
  onChange,
  placeholder,
  label,
}: {
  bytes: number | null;
  onChange: (b: number | null) => void;
  placeholder: string;
  label: string;
}) {
  const init = toUnit(bytes);
  const [value, setValue] = React.useState(init.value);
  const [unit, setUnit] = React.useState<SizeUnit>(init.unit);
  React.useEffect(() => {
    const u = toUnit(bytes);
    setValue(u.value);
    setUnit(u.unit);
  }, [bytes]);
  return (
    <div className="flex items-center gap-1">
      <Input
        aria-label={label}
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        className="h-9 w-24"
        onChange={(e) => {
          setValue(e.target.value);
          onChange(fromUnit(e.target.value, unit));
        }}
      />
      <select
        aria-label={`${label} unit`}
        value={unit}
        onChange={(e) => {
          const u = e.target.value as SizeUnit;
          setUnit(u);
          onChange(fromUnit(value, u));
        }}
        className="h-9 rounded-md border border-border bg-surface-sunken px-2 text-label text-text"
      >
        <option>MB</option>
        <option>GB</option>
      </select>
    </div>
  );
}

/**
 * Administration → Storage (docs/storage-quotas.md). SampConnect sets the workspace’s capacity;
 * the owner (or a super admin with storage powers) gives everyone a share, gives chosen people
 * their own, and can turn on retention. Shares can never add up to more than the capacity.
 */
export function StorageAdmin() {
  const api = useStorageApi();
  const { toast } = useToast();
  const [data, setData] = React.useState<AdminStorage | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [def, setDef] = React.useState<number | null>(null);
  const [retention, setRetention] = React.useState<AdminStorage['retention'] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [q, setQ] = React.useState('');

  const apply = (d: AdminStorage) => {
    setData(d);
    setDef(d.memberDefaultBytes);
    setRetention(d.retention);
    setError(null);
  };
  const load = React.useCallback(() => {
    api
      .admin()
      .then(apply)
      .catch((e) => setError(msg(e)));
  }, [api]);
  React.useEffect(load, [load]);
  useTenantChange('storage', load);

  if (!data || !retention)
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
      <StateView state="loading" title="Loading storage" />
    );

  const cap = data.capacity;
  const run = async (fn: () => Promise<AdminStorage>, ok: string) => {
    setBusy(true);
    try {
      apply(await fn());
      toast({ title: ok, tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t save', description: msg(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const dirty =
    def !== data.memberDefaultBytes || JSON.stringify(retention) !== JSON.stringify(data.retention);
  const usedPct = cap.capacityBytes ? Math.min(100, (cap.usedBytes / cap.capacityBytes) * 100) : 0;
  const givenPct = cap.capacityBytes
    ? Math.min(100, (cap.allocatedBytes / cap.capacityBytes) * 100)
    : 0;
  const rows = data.members.filter(
    (m) => !q || `${m.displayName} ${m.email}`.toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <div className="space-y-6" data-testid="storage-admin">
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid size-12 place-items-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-500 text-white shadow">
            <HardDrive className="size-6" />
          </span>
          <div className="flex-1">
            <p className="text-h2 text-text">
              {cap.capacityBytes === null
                ? 'Unlimited storage'
                : `${formatBytes(cap.capacityBytes)} workspace storage`}
            </p>
            <p className="text-meta text-text-muted">
              {cap.source === 'workspace'
                ? 'Set for this workspace by SampConnect.'
                : 'SampConnect’s standard size for workspaces.'}{' '}
              To get more, contact SampConnect.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-6 text-center">
            <Stat label="Used" value={formatBytes(cap.usedBytes)} />
            <Stat label="Given out" value={formatBytes(cap.allocatedBytes)} />
            <Stat
              label="Not given out"
              value={
                data.unallocatedBytes === null
                  ? '—'
                  : formatBytes(Math.max(0, data.unallocatedBytes))
              }
            />
          </div>
        </div>
        {cap.capacityBytes !== null ? (
          <div className="mt-4 space-y-1.5">
            <div className="relative h-3 overflow-hidden rounded-full bg-surface-sunken">
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-accent/25"
                style={{ width: `${givenPct}%` }}
                title="Given out"
              />
              <span
                className={cn(
                  'absolute inset-y-0 left-0 rounded-full',
                  usedPct >= 100 ? 'bg-danger' : usedPct >= 80 ? 'bg-warning' : 'bg-accent',
                )}
                style={{ width: `${usedPct}%` }}
                title="Used"
              />
            </div>
            <p className="text-meta text-text-muted">
              {Math.round(usedPct)}% used · {Math.round(givenPct)}% given out to {cap.members}{' '}
              member
              {cap.members === 1 ? '' : 's'}
            </p>
          </div>
        ) : null}
        {data.byKind.length ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {data.byKind.map((k) => (
              <span
                key={k.kind}
                className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-meta text-text"
              >
                <span className="size-2 rounded-full" style={{ background: KIND_COLOR[k.kind] }} />
                {STORAGE_KIND_INFO[k.kind].label} {formatBytes(k.bytes)}
              </span>
            ))}
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-5">
          <h3 className="text-h3 text-text">Everyone’s share</h3>
          <p className="mt-1 text-label font-normal text-text-muted">
            How much each member may store, unless you give them their own amount below. Leave it
            empty to let everyone use the shared pool.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SizeInput
              bytes={def}
              onChange={setDef}
              placeholder="Shared"
              label="Everyone’s share"
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={busy || cap.capacityBytes === null}
              onClick={() => void run(() => api.splitEvenly(), 'Shared out equally')}
            >
              <Divide className="size-4" /> Share equally
            </Button>
          </div>
          {def !== null && cap.capacityBytes !== null ? (
            <p className="mt-2 text-meta text-text-muted">
              {formatBytes(def)} × members without their own share. Shares can’t add up to more than{' '}
              {formatBytes(cap.capacityBytes)}.
            </p>
          ) : null}
        </div>
        <div className="rounded-2xl border border-border bg-surface p-5">
          <h3 className="flex items-center gap-2 text-h3 text-text">
            <Timer className="size-5" /> Delete old files automatically
          </h3>
          <p className="mt-1 text-label font-normal text-text-muted">
            Off by default. When on, files older than this are deleted every day. Files under a
            legal hold are always kept.
          </p>
          <label className="mt-4 flex items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              checked={retention.enabled}
              onChange={(e) => setRetention({ ...retention, enabled: e.target.checked })}
              className="size-4 accent-[var(--sc-accent)]"
            />
            Turn on
          </label>
          <div
            className={cn('mt-3 space-y-3', !retention.enabled && 'pointer-events-none opacity-50')}
          >
            <div className="flex items-center gap-2 text-label text-text">
              After
              <Input
                aria-label="Days to keep files"
                inputMode="numeric"
                className="h-9 w-24"
                value={String(retention.days)}
                onChange={(e) =>
                  setRetention({
                    ...retention,
                    days: Math.max(
                      STORAGE_RETENTION_MIN_DAYS,
                      Math.floor(Number(e.target.value) || 0),
                    ),
                  })
                }
              />
              days
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STORAGE_KINDS.map((k: StorageKind) => {
                const on = !retention.kinds.length || retention.kinds.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      const all = retention.kinds.length ? retention.kinds : [...STORAGE_KINDS];
                      const next = on ? all.filter((x) => x !== k) : [...all, k];
                      setRetention({
                        ...retention,
                        kinds: next.length === STORAGE_KINDS.length ? [] : next,
                      });
                    }}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-meta',
                      on ? 'border-accent bg-accent/10 text-text' : 'border-border text-text-muted',
                    )}
                  >
                    {STORAGE_KIND_INFO[k].label}
                  </button>
                );
              })}
            </div>
          </div>
          {data.holdActive ? (
            <p className="mt-3 flex items-center gap-2 text-meta text-text-muted">
              <Lock className="size-3.5" /> A legal hold is active: held files are never deleted.
            </p>
          ) : null}
        </div>
      </section>
      {dirty ? (
        <div className="flex justify-end">
          <Button
            disabled={busy}
            onClick={() =>
              void run(
                () => api.setPolicy({ memberDefaultBytes: def, retention }),
                'Storage settings saved',
              )
            }
          >
            <Save className="size-4" /> Save
          </Button>
        </div>
      ) : null}

      <FileSharingRules />

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 text-h3 text-text">Members</h3>
          <Input
            aria-label="Search members"
            placeholder="Search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-9 w-56"
          />
        </div>
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {rows.map((m) => (
            <MemberRow
              key={m.userId}
              m={m}
              busy={busy}
              onSave={(bytes) =>
                void run(() => api.setMember(m.userId, bytes), `${m.displayName}’s share saved`)
              }
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-h3 text-text">{value}</p>
      <p className="text-meta text-text-muted">{label}</p>
    </div>
  );
}

function MemberRow({
  m,
  busy,
  onSave,
}: {
  m: StorageMemberRow;
  busy: boolean;
  onSave: (bytes: number | null) => void;
}) {
  const [own, setOwn] = React.useState<number | null>(m.allocationBytes);
  React.useEffect(() => setOwn(m.allocationBytes), [m.allocationBytes]);
  const p = m.limitBytes ? Math.min(100, (m.usedBytes / m.limitBytes) * 100) : 0;
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <Avatar name={m.displayName} src={avatarUrl(m.avatarUrl)} size="sm" userId={m.userId} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate text-label text-text">
          <PersonLink userId={m.userId} name={m.displayName} />
          {m.role === 'owner' ? <Badge tone="accent">Super Admin</Badge> : null}
          {m.status === 'deactivated' ? <Badge>Deactivated</Badge> : null}
          {m.level === 'full' ? (
            <Badge tone="danger">Full</Badge>
          ) : m.level === 'near' ? (
            <Badge tone="warning">Almost full</Badge>
          ) : null}
        </p>
        <div className="mt-1 flex items-center gap-2">
          <div className="h-1.5 w-40 overflow-hidden rounded-full bg-surface-sunken">
            <span
              className={cn(
                'block h-full rounded-full',
                m.level === 'full' ? 'bg-danger' : m.level === 'near' ? 'bg-warning' : 'bg-accent',
              )}
              style={{ width: `${m.limitBytes ? p : m.usedBytes ? 8 : 0}%` }}
            />
          </div>
          <span className="text-meta text-text-muted">
            {formatBytes(m.usedBytes)} of{' '}
            {m.limitBytes === null ? 'shared pool' : formatBytes(m.limitBytes)}
            {m.allocationBytes === null && m.limitBytes !== null ? ' (everyone’s share)' : ''}
          </span>
        </div>
      </div>
      <SizeInput
        bytes={own}
        onChange={setOwn}
        placeholder="Default"
        label={`Share for ${m.displayName}`}
      />
      <Button
        size="sm"
        variant="secondary"
        disabled={busy || own === m.allocationBytes}
        onClick={() => onSave(own)}
      >
        Save
      </Button>
      {m.allocationBytes !== null ? (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onSave(null)}>
          Use default
        </Button>
      ) : null}
    </li>
  );
}
