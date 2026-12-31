'use client';
import * as React from 'react';
import type { KhPolicy } from '@sampledge/contracts';
import { Button, Input, Switch, useToast, LogoLoader } from '@sampledge/ui';
import { useKhApi } from '@/lib/knowledge';

/** Settings → Knowledge Hub rules (owner and admins given `knowledge.manage`). */
export function KnowledgePolicyPanel() {
  const api = useKhApi();
  const { toast } = useToast();
  const [p, setP] = React.useState<KhPolicy | null>(null);
  const [types, setTypes] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    api.policy().then(
      (v) => {
        setP(v);
        setTypes(v.fileTypes.join(', '));
      },
      () => undefined,
    );
  }, [api]);
  if (!p) return <LogoLoader label="Loading rules…" size="sm" row />;
  const num = (k: keyof KhPolicy, label: string, hint: string, min: number, max: number) => (
    <label className="flex flex-wrap items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block text-label font-semibold text-text">{label}</span>
        <span className="block text-meta text-text-muted">{hint}</span>
      </span>
      <Input
        type="number"
        min={min}
        max={max}
        value={p[k] as number}
        onChange={(e) =>
          setP({ ...p, [k]: Math.max(min, Math.min(max, Number(e.target.value) || min)) })
        }
        className="h-9 w-28"
        aria-label={label}
      />
    </label>
  );
  const sw = (
    k: 'enabled' | 'notebooks' | 'sharing' | 'shareEveryone',
    label: string,
    hint: string,
  ) => (
    <div className="flex items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block text-label font-semibold text-text">{label}</span>
        <span className="block text-meta text-text-muted">{hint}</span>
      </span>
      <Switch checked={p[k]} onChange={(v) => setP({ ...p, [k]: v })} label={label} />
    </div>
  );
  return (
    <section className="rounded-2xl border border-border bg-surface p-5" data-testid="kh-policy">
      <h2 className="font-display text-h3 text-text">Knowledge Hub rules for this workspace</h2>
      <p className="mb-3 text-meta text-text-muted">
        These rules never give owners or admins access to other people’s notes.
      </p>
      <div className="divide-y divide-border">
        {sw(
          'enabled',
          'Knowledge Hub',
          'Off: people can still read, download and delete what they wrote.',
        )}
        {sw('notebooks', 'Notebooks', 'People may create notebooks with sections and pages.')}
        {sw(
          'sharing',
          'Sharing',
          'People may share their notes and notebooks. Off: existing shares pause until it is on again.',
        )}
        {sw(
          'shareEveryone',
          'Sharing with everyone',
          'People may share with the whole workspace at once.',
        )}
        {num('maxNotebooksPerPerson', 'Notebooks per person', '0 = no limit', 0, 10000)}
        {num(
          'maxAttachmentMb',
          'Largest attachment (MB)',
          'The workspace storage quota applies too.',
          1,
          2048,
        )}
        <label className="block py-2">
          <span className="block text-label font-semibold text-text">Allowed file types</span>
          <span className="block text-meta text-text-muted">
            File extensions, separated by commas.
          </span>
          <Input
            value={types}
            onChange={(e) => setTypes(e.target.value)}
            className="mt-1.5"
            aria-label="Allowed file types"
          />
        </label>
        {num(
          'trashDays',
          'Recently deleted (days)',
          'How long deleted items can be restored.',
          1,
          3650,
        )}
        {num('versionsKept', 'Versions kept per page', 'Oldest versions go first.', 5, 500)}
      </div>
      <div className="mt-4 flex justify-end">
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const fileTypes = types
                .split(/[\s,]+/)
                .map((t) => t.replace(/^\./, '').toLowerCase())
                .filter(Boolean);
              const v = await api.setPolicy({ ...p, fileTypes });
              setP(v);
              setTypes(v.fileTypes.join(', '));
              toast({ title: 'Rules saved', tone: 'success' });
            } catch (e) {
              toast({ title: 'Couldn’t save', description: (e as Error).message, tone: 'danger' });
            } finally {
              setBusy(false);
            }
          }}
        >
          Save rules
        </Button>
      </div>
    </section>
  );
}
