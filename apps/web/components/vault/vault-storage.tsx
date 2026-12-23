'use client';
import * as React from 'react';
import {
  Archive,
  Check,
  CopyCheck,
  Download,
  HardDrive,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import {
  STORAGE_KIND_INFO,
  VAULT_BACKUP_DAYS,
  type MyStorage,
  type VaultBackup,
  type VaultBackupLinks,
  type VaultDuplicates,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { saveExport, useStorageApi, useStorageChange } from '@/lib/storage';
import { formatBytes, formatBytesLong } from '@/lib/uploads';
import { useVault, type VaultApi } from '@/lib/vault';
import { KIND_COLOR, openManageStorage } from '../workspace/storage-screen';
import { FileCollection, type FileActions } from './vault-parts';

export function useMyStorage(): MyStorage | null {
  const api = useStorageApi();
  const [d, setD] = React.useState<MyStorage | null>(null);
  const load = React.useCallback(() => {
    api
      .me()
      .then(setD)
      .catch(() => undefined);
  }, [api]);
  React.useEffect(load, [load]);
  useStorageChange(load);
  return d;
}

/** Your own limit, or the workspace pool when nothing is set for you. */
export function room(s: MyStorage) {
  const limit = s.me.limitBytes ?? s.workspace?.capacityBytes ?? null;
  const used = s.me.limitBytes === null && s.workspace ? s.workspace.usedBytes : s.me.usedBytes;
  return {
    used,
    limit,
    free: limit === null ? null : Math.max(0, limit - used),
    percent: limit ? Math.min(100, (used / limit) * 100) : 0,
    pooled: s.me.limitBytes === null && !!s.workspace,
  };
}

/** Nearly full or full: says so, and that nothing is ever removed for you. */
export function StorageNotice({ storage, onBackup }: { storage: MyStorage; onBackup: () => void }) {
  const { percent } = room(storage);
  const full = storage.blockedBy !== null || percent >= 100;
  if (!full && percent < 80) return null;
  return (
    <div
      role="status"
      data-testid="vault-storage-notice"
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-xl border p-4',
        full ? 'border-danger/40 bg-danger/10' : 'border-warning/40 bg-warning/10',
      )}
    >
      <TriangleAlert className={cn('size-5 shrink-0', full ? 'text-danger' : 'text-warning')} />
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-label text-text">
          {full
            ? storage.blockedBy === 'workspace'
              ? 'Your workspace’s storage is full'
              : 'Your storage is full'
            : `Your storage is ${Math.floor(percent)}% full`}
        </p>
        <p className="text-meta text-text-muted">
          {full
            ? 'New files can’t be added until there is room. Nothing you have is deleted: back it up, then choose what to remove.'
            : 'Back up your files and clear what you don’t need. Nothing is ever deleted for you.'}
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={onBackup}>
          Back up
        </Button>
        <Button size="sm" onClick={openManageStorage}>
          Free up space
        </Button>
      </div>
    </div>
  );
}

const EVERY: Record<(typeof VAULT_BACKUP_DAYS)[number], string> = {
  0: 'Never',
  7: 'Every week',
  30: 'Every month',
  90: 'Every 3 months',
};

export function StoragePane({
  storage,
  backup,
  api,
  onDuplicates,
  onChanged,
}: {
  storage: MyStorage | null;
  backup: VaultBackup | undefined;
  api: VaultApi;
  onDuplicates: () => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const [links, setLinks] = React.useState<VaultBackupLinks | null>(null);
  const [started, setStarted] = React.useState<Set<number>>(new Set());
  const fail = (e: unknown) =>
    toast({
      title: 'Couldn’t do that',
      description: e instanceof Error ? e.message : undefined,
      tone: 'danger',
    });
  const start = (l: VaultBackupLinks, i: number) => {
    saveExport(l.parts[i]!);
    setStarted((s) => new Set(s).add(i));
  };
  const run = async () => {
    setBusy(true);
    try {
      const l = await api.backup();
      setLinks(l);
      setStarted(new Set());
      if (!l.parts.length)
        toast({ title: 'Nothing to back up yet', description: 'Your Vault has no files.' });
      else start(l, 0);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  if (!storage) return <StateView state="loading" />;
  const r = room(storage);
  const free = r.limit === null ? 0 : (r.free ?? 0);
  const scale = r.limit ?? Math.max(1, storage.me.usedBytes);
  return (
    <div className="space-y-5" data-testid="vault-storage">
      <section className="rounded-2xl border border-border bg-surface p-5">
        <dl className="grid gap-4 sm:grid-cols-3">
          {(
            [
              ['Used', formatBytesLong(r.used)],
              ['Available', r.limit === null ? 'No limit' : formatBytesLong(free)],
              ['Total', r.limit === null ? 'No limit' : formatBytesLong(r.limit)],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="text-meta text-text-muted">{k}</dt>
              <dd className="font-display text-h2 tabular-nums text-text">{v}</dd>
            </div>
          ))}
        </dl>
        <div
          role="img"
          aria-label={`${formatBytes(r.used)} used${r.limit ? ` of ${formatBytes(r.limit)}` : ''}`}
          className="mt-4 flex h-3 gap-px overflow-hidden rounded-full bg-surface-sunken"
        >
          {storage.byKind.map((k) => (
            <span
              key={k.kind}
              title={`${STORAGE_KIND_INFO[k.kind].label}: ${formatBytes(k.bytes)}`}
              style={{
                width: `${(k.bytes / scale) * 100}%`,
                minWidth: k.bytes ? 3 : 0,
                background: KIND_COLOR[k.kind],
              }}
            />
          ))}
        </div>
        <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {storage.byKind.map((k) => (
            <li key={k.kind} className="flex items-center gap-2 text-label font-normal text-text">
              <span className="size-2.5 rounded-full" style={{ background: KIND_COLOR[k.kind] }} />
              <span className="flex-1">{STORAGE_KIND_INFO[k.kind].label}</span>
              <span className="tabular-nums text-text-muted">{formatBytes(k.bytes)}</span>
            </li>
          ))}
        </ul>
        {r.pooled ? (
          <p className="mt-3 text-meta text-text-muted">
            This space is shared by everyone in {storage.workspace!.name}. You use{' '}
            {formatBytes(storage.me.usedBytes)} of it.
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={openManageStorage}>
            <HardDrive className="size-4" /> Review and clear files
          </Button>
          <Button variant="secondary" size="sm" onClick={onDuplicates}>
            <CopyCheck className="size-4" /> Find duplicates
          </Button>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center gap-4">
          <span
            className="grid size-11 place-items-center rounded-xl text-white"
            style={{ background: 'var(--sec-gradient)' }}
          >
            <Archive className="size-5" />
          </span>
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-h3 text-text">Back up your Vault</h2>
            <p className="text-label font-normal text-text-muted">
              {backup?.lastAt
                ? `Last backup ${new Date(backup.lastAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}${backup.due ? '. Time for a new one.' : ''}`
                : 'No backup yet. Download everything, in your folders, as ZIP files.'}
            </p>
          </div>
          <Button loading={busy} onClick={() => void run()} data-testid="vault-backup">
            <Download className="size-4" /> Back up everything
          </Button>
        </div>
        {links?.parts.length ? (
          <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
            {links.parts.map((p, i) => (
              <li key={p.fileName} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-label font-normal text-text">
                  {p.fileName}
                  <span className="text-text-muted">
                    {' '}
                    · {p.files} file{p.files === 1 ? '' : 's'}, {formatBytesLong(p.bytes)}
                  </span>
                </span>
                {started.has(i) ? <Check className="size-4 text-success" aria-hidden /> : null}
                <Button size="sm" variant="ghost" onClick={() => start(links, i)}>
                  {started.has(i) ? 'Download again' : 'Download'}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <label className="mt-4 flex flex-wrap items-center gap-3 text-label text-text">
          Remind me to back up
          <select
            value={backup?.everyDays ?? 30}
            onChange={(e) => void api.setBackup(Number(e.target.value)).then(onChanged).catch(fail)}
            className="h-9 rounded-md border border-border bg-surface-sunken px-2 text-label font-normal text-text"
          >
            {VAULT_BACKUP_DAYS.map((d) => (
              <option key={d} value={d}>
                {EVERY[d]}
              </option>
            ))}
          </select>
        </label>
      </section>
    </div>
  );
}

export function DuplicatesPane({
  actions,
  online,
  canEdit,
  selected,
  onToggle,
}: {
  actions: FileActions;
  online: boolean;
  canEdit: boolean;
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  const { data, error } = useVault<VaultDuplicates>('/v1/vault/duplicates');
  if (error) return <StateView state="error" title="Couldn’t check" description={error} />;
  if (!data) return <StateView state="loading" />;
  if (!data.groups.length)
    return (
      <StateView
        state="success"
        title="No duplicates"
        description="None of the files that use your space is stored twice."
      />
    );
  return (
    <div className="space-y-6" data-testid="vault-duplicates">
      <p className="flex items-center gap-2 text-label font-normal text-text-muted">
        <Sparkles className="size-4" aria-hidden />
        {data.wastedBytes
          ? `Keeping one of each would free ${formatBytes(data.wastedBytes)}.`
          : 'These are the same file more than once.'}
      </p>
      {data.groups.map((g) => (
        <FileCollection
          key={g.files[0]!.attachmentId}
          files={g.files}
          layout="list"
          selected={selected}
          onToggle={onToggle}
          actions={actions}
          online={online}
          canEdit={canEdit}
        />
      ))}
    </div>
  );
}
