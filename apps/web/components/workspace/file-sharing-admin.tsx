'use client';
import * as React from 'react';
import { FileUp, Save, ShieldCheck, X } from 'lucide-react';
import {
  FILE_GROUPS,
  FILE_GROUP_INFO,
  MAX_UPLOAD_CEILING_BYTES,
  formatLimit,
  type FileSharingPolicy,
} from '@sampledge/contracts';
import { Button, Input, Switch, cn, useToast } from '@sampledge/ui';
import { useFileSharing } from '@/lib/file-sharing';

const CEILING_MB = MAX_UPLOAD_CEILING_BYTES / 1024 / 1024;
const PRESETS = [25, 100, 500, 1000, CEILING_MB];

/**
 * Settings → Storage → File sharing rules (docs/file-sharing.md): the size limit, which kinds
 * of files may be shared in chats, extra blocked extensions and the virus scanner. Only people
 * with storage access (the owner, or a super admin given storage) can change them.
 */
export function FileSharingRules() {
  const { policy, canManage, online, save, testScanner } = useFileSharing();
  const { toast } = useToast();
  const [draft, setDraft] = React.useState<FileSharingPolicy>(policy);
  const [ext, setExt] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [test, setTest] = React.useState<{ ok: boolean; message: string } | null>(null);
  React.useEffect(() => setDraft(policy), [policy]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(policy);
  const locked = !canManage || !online;

  const addExt = () => {
    const e = ext.trim().toLowerCase().replace(/^\.+/, '');
    if (!/^[a-z0-9]{1,12}$/.test(e)) return;
    if (!draft.blockedExtensions.includes(e))
      setDraft({ ...draft, blockedExtensions: [...draft.blockedExtensions, e] });
    setExt('');
  };

  const onSave = async () => {
    setBusy(true);
    try {
      await save(draft);
      toast({ title: 'File sharing rules saved', tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t save', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="space-y-4 rounded-2xl border border-border bg-surface p-5"
      data-testid="file-sharing-rules"
    >
      <div>
        <h3 className="flex items-center gap-2 text-h3 text-text">
          <FileUp className="size-5" /> File sharing rules
        </h3>
        <p className="mt-1 text-label font-normal text-text-muted">
          What people can drag, drop or attach in any chat. Programs and scripts (.exe, .bat, .apk…)
          are always refused.
          {!canManage ? ' Only the owner or an admin with storage access can change these.' : ''}
        </p>
      </div>

      <div>
        <p className="text-label text-text">Largest file</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {PRESETS.map((mb) => (
            <button
              key={mb}
              type="button"
              disabled={locked}
              aria-pressed={draft.maxFileMb === mb}
              onClick={() => setDraft({ ...draft, maxFileMb: mb })}
              className={cn(
                'rounded-full border px-3 py-1 text-meta font-medium disabled:opacity-60',
                draft.maxFileMb === mb
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted hover:border-border-strong',
              )}
            >
              {formatLimit(mb)}
            </button>
          ))}
          <label className="flex items-center gap-1.5 text-meta text-text-muted">
            or
            <Input
              aria-label="Largest file in MB"
              inputMode="numeric"
              disabled={locked}
              className="h-8 w-24"
              value={String(draft.maxFileMb)}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxFileMb: Math.min(
                    CEILING_MB,
                    Math.max(1, Math.floor(Number(e.target.value) || 1)),
                  ),
                })
              }
            />
            MB (up to {CEILING_MB})
          </label>
        </div>
        <p className="mt-1.5 text-meta text-text-subtle">
          Big files are sent in pieces, so they can be paused and pick up where they stopped. They
          still count towards each person’s storage.
        </p>
      </div>

      <div>
        <p className="text-label text-text">Kinds of files people can share</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {FILE_GROUPS.map((g) => (
            <li
              key={g}
              className="flex items-center gap-3 rounded-lg border border-border px-3 py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-label text-text">{FILE_GROUP_INFO[g].label}</span>
                <span className="block truncate text-meta text-text-subtle">
                  {FILE_GROUP_INFO[g].examples}
                </span>
              </span>
              <Switch
                checked={draft.allowed[g]}
                disabled={locked}
                label={`Allow ${FILE_GROUP_INFO[g].label}`}
                onChange={(on) => setDraft({ ...draft, allowed: { ...draft.allowed, [g]: on } })}
              />
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="text-label text-text">Also block these extensions</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {draft.blockedExtensions.map((e) => (
            <span
              key={e}
              className="flex items-center gap-1 rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-meta text-text"
            >
              .{e}
              {!locked ? (
                <button
                  type="button"
                  aria-label={`Allow .${e} again`}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      blockedExtensions: draft.blockedExtensions.filter((x) => x !== e),
                    })
                  }
                  className="rounded-full text-text-subtle hover:text-text"
                >
                  <X className="size-3" />
                </button>
              ) : null}
            </span>
          ))}
          {!locked ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                addExt();
              }}
            >
              <Input
                aria-label="Extension to block"
                placeholder="e.g. iso"
                value={ext}
                onChange={(e) => setExt(e.target.value)}
                className="h-8 w-28"
              />
              <Button type="submit" size="sm" variant="secondary" disabled={!ext.trim()}>
                Block
              </Button>
            </form>
          ) : null}
        </div>
      </div>

      <div className="rounded-xl border border-border p-4">
        <p className="flex items-center gap-2 text-label text-text">
          <ShieldCheck className="size-4 text-success" /> Security checks
        </p>
        <p className="mt-1 text-meta text-text-muted">
          Built-in checks always run: a program or script is refused whatever it is called. You can
          also have every file scanned by your own ClamAV server (nothing leaves your network).
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Switch
            checked={draft.scanner.mode === 'clamav'}
            disabled={locked}
            label="Scan files with ClamAV"
            onChange={(on) =>
              setDraft({ ...draft, scanner: { ...draft.scanner, mode: on ? 'clamav' : 'basic' } })
            }
          />
          <span className="text-label text-text">Scan files with ClamAV</span>
        </div>
        {draft.scanner.mode === 'clamav' ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_7rem]">
            <Input
              aria-label="ClamAV server address"
              placeholder="clamav or 10.0.0.5"
              disabled={locked}
              value={draft.scanner.host}
              onChange={(e) =>
                setDraft({ ...draft, scanner: { ...draft.scanner, host: e.target.value } })
              }
            />
            <Input
              aria-label="ClamAV port"
              inputMode="numeric"
              disabled={locked}
              value={String(draft.scanner.port)}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  scanner: { ...draft.scanner, port: Math.max(1, Number(e.target.value) || 3310) },
                })
              }
            />
            <label className="flex items-center gap-2 text-meta text-text sm:col-span-2">
              <Switch
                size="sm"
                checked={draft.scanner.onUnavailable === 'block'}
                disabled={locked}
                label="Refuse files when the scanner can’t be reached"
                onChange={(on) =>
                  setDraft({
                    ...draft,
                    scanner: { ...draft.scanner, onUnavailable: on ? 'block' : 'allow' },
                  })
                }
              />
              Refuse files when the scanner can’t be reached (off: they are shared after the
              built-in checks)
            </label>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={locked || !draft.scanner.host}
                onClick={() =>
                  void testScanner(draft.scanner).then(setTest, (e: Error) =>
                    setTest({ ok: false, message: e.message }),
                  )
                }
              >
                Test connection
              </Button>
              {test ? (
                <span className={cn('text-meta', test.ok ? 'text-success' : 'text-danger')}>
                  {test.message}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {dirty && canManage ? (
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => setDraft(policy)}>
            Undo changes
          </Button>
          <Button disabled={busy || !online} onClick={() => void onSave()}>
            <Save className="size-4" /> Save rules
          </Button>
        </div>
      ) : null}
    </section>
  );
}
