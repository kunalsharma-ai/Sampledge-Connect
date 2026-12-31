'use client';
import * as React from 'react';
import { HardDrive, Save } from 'lucide-react';
import { formatBytes, type StorageDefaults, type WorkspaceCapacity } from '@sampledge/contracts';
import { Badge, Button, Input, StateView, cn, useToast } from '@sampledge/ui';
import { fromUnit, toUnit, useStorageApi, type SizeUnit } from '@/lib/storage';
import { errorText, usePlatformChange } from './api';

function Size({
  bytes,
  onChange,
  id,
  placeholder = 'Unlimited',
}: {
  bytes: number | null;
  onChange: (b: number | null) => void;
  id: string;
  placeholder?: string;
}) {
  const init = toUnit(bytes);
  const [value, setValue] = React.useState(init.value);
  const [unit, setUnit] = React.useState<SizeUnit>(init.unit);
  return (
    <div className="flex items-center gap-1">
      <Input
        id={id}
        inputMode="decimal"
        className="h-9 w-28"
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          onChange(fromUnit(e.target.value, unit));
        }}
      />
      <select
        aria-label="Unit"
        value={unit}
        onChange={(e) => {
          setUnit(e.target.value as SizeUnit);
          onChange(fromUnit(value, e.target.value as SizeUnit));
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
 * Console → organization → Features & limits → Storage (docs/storage-quotas.md): how much this
 * super workspace may store in total. The workspace owner then shares it out to members.
 */
export function WorkspaceStorageCard({
  tenantId,
  canEdit,
}: {
  tenantId: string;
  canEdit: boolean;
}) {
  const api = useStorageApi();
  const { toast } = useToast();
  const [cap, setCap] = React.useState<WorkspaceCapacity | null>(null);
  const [draft, setDraft] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [k, setK] = React.useState(0);
  const load = React.useCallback(() => {
    api
      .orgCapacity(tenantId)
      .then((c) => {
        setCap(c);
        setDraft(c.capacityBytes);
        setK((x) => x + 1);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, tenantId]);
  React.useEffect(load, [load]);
  usePlatformChange(['storage'], (t) => (!t || t === tenantId ? load() : undefined));
  if (!cap)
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
  const save = async (useDefault: boolean) => {
    setBusy(true);
    try {
      const c = await api.setOrgCapacity(tenantId, draft, useDefault);
      setCap(c);
      setDraft(c.capacityBytes);
      setK((x) => x + 1);
      toast({
        title: 'Storage saved',
        description: 'It applies to every upload now.',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const p = cap.capacityBytes ? Math.min(100, (cap.usedBytes / cap.capacityBytes) * 100) : 0;
  return (
    <section
      className="rounded-xl border border-border bg-surface p-5"
      data-testid="workspace-storage"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-accent-soft text-accent">
          <HardDrive className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-label text-text">
            Storage
            <Badge tone={cap.source === 'workspace' ? 'accent' : 'neutral'}>
              {cap.source === 'workspace' ? 'Set for this workspace' : 'Console default'}
            </Badge>
          </h3>
          <p className="text-meta text-text-subtle">
            Everything this workspace may store (files, photos, videos, recordings). The owner
            shares it out to members. Leave empty for no limit.
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Size key={k} id={`ws-storage-${tenantId}`} bytes={draft} onChange={setDraft} />
        {canEdit ? (
          <>
            <Button
              size="sm"
              disabled={busy || draft === cap.capacityBytes}
              onClick={() => void save(false)}
            >
              <Save /> Save storage
            </Button>
            {cap.source === 'workspace' ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void save(true)}>
                Use console default
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-sunken">
        <span
          className={cn(
            'block h-full rounded-full',
            p >= 100 ? 'bg-danger' : p >= 80 ? 'bg-warning' : 'bg-accent',
          )}
          style={{ width: `${p}%` }}
        />
      </div>
      <p className="mt-2 text-meta text-text-muted">
        {formatBytes(cap.usedBytes)} used in {cap.files} files · {formatBytes(cap.allocatedBytes)}{' '}
        given out to {cap.members} members
        {cap.capacityBytes !== null
          ? ` · ${formatBytes(Math.max(0, cap.capacityBytes - cap.usedBytes))} free`
          : ''}
      </p>
    </section>
  );
}

/** Console → Organizations → Storage: sizes for new workspaces and every personal account. */
export function StorageDefaultsTab({ canEdit }: { canEdit: boolean }) {
  const api = useStorageApi();
  const { toast } = useToast();
  const [saved, setSaved] = React.useState<StorageDefaults | null>(null);
  const [draft, setDraft] = React.useState<StorageDefaults | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => {
    api
      .defaults()
      .then((d) => (setSaved(d), setDraft(d)))
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['storage'], (t) => (!t ? load() : undefined));
  if (!draft || !saved)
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
      <StateView state="loading" title="Loading" />
    );
  const save = async () => {
    setBusy(true);
    try {
      const d = await api.setDefaults(draft);
      setSaved(d);
      setDraft(d);
      toast({ title: 'Storage defaults saved', tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex max-w-3xl flex-col gap-4" data-testid="storage-defaults">
      <section className="rounded-xl border border-border bg-surface p-5">
        <h3 className="text-h3 text-text">Storage for workspaces and personal accounts</h3>
        <p className="mt-1 text-label font-normal text-text-muted">
          Files live in SampConnect’s file store, in one folder per workspace and per person, never
          in the database. Each workspace gets the size below unless you set its own under Client
          workspaces → Features & limits; its owner shares it out to members. Everyone checks
          against it on every upload, and Manage storage lets people download and clear files.
        </p>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <label className="space-y-2" htmlFor="sd-ws">
            <span className="block text-label text-text">Each new workspace</span>
            <Size
              id="sd-ws"
              bytes={draft.workspaceBytes}
              onChange={(b) => setDraft({ ...draft, workspaceBytes: b })}
            />
            <span className="block text-meta text-text-muted">For example 1 GB.</span>
          </label>
          <label className="space-y-2" htmlFor="sd-personal">
            <span className="block text-label text-text">Each personal (Network) account</span>
            <Size
              id="sd-personal"
              bytes={draft.personalBytes}
              onChange={(b) => setDraft({ ...draft, personalBytes: b })}
            />
            <span className="block text-meta text-text-muted">
              People who use SampConnect on their own.
            </span>
          </label>
        </div>
        {canEdit ? (
          <div className="mt-5 flex justify-end">
            <Button
              disabled={busy || JSON.stringify(draft) === JSON.stringify(saved)}
              onClick={() => void save()}
            >
              <Save /> Save
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
