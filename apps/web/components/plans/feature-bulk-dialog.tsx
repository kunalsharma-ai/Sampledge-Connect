'use client';
import * as React from 'react';
import {
  FEATURE_ACCESS_INFO,
  FEATURE_ROLLOUTS,
  FEATURE_ROLLOUT_INFO,
  LIMIT_PERIODS,
  LIMIT_PERIOD_LABELS,
  type FeatureAccess,
  type FeatureBulkRequest,
  type FeatureControlRow,
  type FeatureControlView,
  type LimitPeriod,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Field, Input, cn } from '@sampledge/ui';
import { selectClass } from './feature-control';
import { SaveAsDraft } from './draft';

type Target = 'everyone' | 'plans' | 'clients';
/** One choice in the "what should change" list, as the request it makes. */
type Change = { id: string; label: string; hint: string; body: Partial<FeatureBulkRequest> };

const TARGETS: { id: Target; label: string; hint: string }[] = [
  { id: 'everyone', label: 'Everyone', hint: 'Every client and account' },
  { id: 'plans', label: 'Plans', hint: 'Everyone on the plans you pick' },
  { id: 'clients', label: 'Clients', hint: 'Only the clients you pick' },
];

const EVERYONE: Change[] = [
  ...FEATURE_ROLLOUTS.map((r) => ({
    id: `rollout-${r}`,
    label: FEATURE_ROLLOUT_INFO[r].label,
    hint: FEATURE_ROLLOUT_INFO[r].hint,
    body: { rollout: r },
  })),
  {
    id: 'hide',
    label: 'Hide',
    hint: 'Keeps working, but apps show no button or menu entry for it',
    body: { hidden: true },
  },
  {
    id: 'show',
    label: 'Show again',
    hint: 'Buttons and menu entries come back',
    body: { hidden: false },
  },
  {
    id: 'mandatory',
    label: 'Make mandatory',
    hint: 'Workspaces can’t switch it off for their people',
    body: { mandatory: true },
  },
  {
    id: 'optional',
    label: 'Make optional',
    hint: 'Workspaces decide who gets it',
    body: { mandatory: false },
  },
  {
    id: 'default-on',
    label: 'On unless a plan says otherwise',
    hint: 'Clients whose plan doesn’t mention it get it',
    body: { defaultAccess: 'on' },
  },
  {
    id: 'default-off',
    label: 'Off unless a plan includes it',
    hint: 'Only plans and clients you give it to get it',
    body: { defaultAccess: 'off' },
  },
];
const rules = (follow: string): Change[] => [
  ...(['on', 'locked', 'off'] as FeatureAccess[]).map((a) => ({
    id: a,
    label: FEATURE_ACCESS_INFO[a].label,
    hint: FEATURE_ACCESS_INFO[a].hint,
    body: { access: a },
  })),
  { id: 'follow', label: 'Remove the setting', hint: follow, body: { access: null } },
];

/** Changing several features at once: for whom, what, and why (kept in the history). */
export function FeatureBulkDialog({
  open,
  features,
  view,
  busy,
  onClose,
  onDrafted,
  onApply,
}: {
  open: boolean;
  features: FeatureControlRow[];
  view: FeatureControlView;
  busy: boolean;
  onClose: () => void;
  onDrafted: () => void;
  onApply: (body: FeatureBulkRequest, done: string) => Promise<void>;
}) {
  const [target, setTarget] = React.useState<Target>('everyone');
  const [ids, setIds] = React.useState<string[]>([]);
  const [change, setChange] = React.useState<string | null>(null);
  const [amount, setAmount] = React.useState('');
  const [period, setPeriod] = React.useState<LimitPeriod>('month');
  const [scope, setScope] = React.useState<'member' | 'workspace'>('member');
  const [note, setNote] = React.useState('');
  const [find, setFind] = React.useState('');
  React.useEffect(() => {
    if (!open) return;
    setTarget('everyone');
    setIds([]);
    setChange(null);
    setAmount('');
    setNote('');
    setFind('');
  }, [open]);

  const changes =
    target === 'everyone'
      ? EVERYONE
      : rules(
          target === 'plans' ? 'The plan stops mentioning it' : 'The client follows its plan again',
        );
  const chosen = changes.find((c) => c.id === change);
  const options =
    target === 'plans'
      ? view.plans.map((p) => ({ id: p.planId, name: p.name, note: `${p.subscribers} clients` }))
      : view.clients.map((c) => ({ id: c.tenantId, name: c.name, note: c.planName ?? 'No plan' }));
  const n = features.length;
  const what = n === 1 ? features[0]!.label : `${n} features`;
  const ready = !!chosen && (target === 'everyone' || ids.length > 0);
  const limited = target !== 'everyone' && change === 'on';

  const request = (): FeatureBulkRequest => ({
    keys: features.map((f) => f.key),
    target: target === 'everyone' ? { kind: 'everyone' } : { kind: target, ids },
    ...chosen!.body,
    ...(limited && Number(amount) > 0
      ? {
          limits: [{ unit: 'uses', period, amount: Math.floor(Number(amount)), scope }],
        }
      : {}),
    note,
  });

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent
        title={`Change ${what}`}
        description={
          n > 1
            ? `${features
                .slice(0, 4)
                .map((f) => f.label)
                .join(', ')}${n > 4 ? ` and ${n - 4} more` : ''}`
            : undefined
        }
        className="w-[min(640px,calc(100vw-2rem))]"
      >
        <div className="flex flex-col gap-5">
          <fieldset>
            <legend className="mb-2 text-label text-text">For</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {TARGETS.filter((t) => t.id !== 'plans' || view.plans.length).map((t) => (
                <Choice
                  key={t.id}
                  name="target"
                  checked={target === t.id}
                  label={t.label}
                  hint={t.hint}
                  onPick={() => {
                    setTarget(t.id);
                    setIds([]);
                    setChange(null);
                  }}
                />
              ))}
            </div>
          </fieldset>

          {target !== 'everyone' ? (
            <fieldset className="min-w-0">
              <legend className="mb-2 text-label text-text">
                {target === 'plans' ? 'Which plans' : 'Which clients'}
                {ids.length ? ` (${ids.length} picked)` : ''}
              </legend>
              {options.length > 8 ? (
                <Input
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  placeholder={`Search ${options.length} ${target}`}
                  aria-label={`Search ${target}`}
                  className="mb-2"
                />
              ) : null}
              <div className="max-h-44 overflow-y-auto rounded-lg border border-border">
                {options
                  .filter((o) => o.name.toLowerCase().includes(find.trim().toLowerCase()))
                  .map((o) => (
                    <label
                      key={o.id}
                      className="flex cursor-pointer items-center gap-3 border-b border-border px-3 py-2 text-label text-text last:border-b-0 hover:bg-surface-raised/60"
                    >
                      <input
                        type="checkbox"
                        checked={ids.includes(o.id)}
                        onChange={() =>
                          setIds((x) =>
                            x.includes(o.id) ? x.filter((y) => y !== o.id) : [...x, o.id],
                          )
                        }
                      />
                      <span className="min-w-0 flex-1 truncate">{o.name}</span>
                      <span className="text-meta text-text-subtle">{o.note}</span>
                    </label>
                  ))}
              </div>
            </fieldset>
          ) : null}

          <fieldset>
            <legend className="mb-2 text-label text-text">What should happen</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {changes.map((c) => (
                <Choice
                  key={c.id}
                  name="change"
                  checked={change === c.id}
                  label={c.label}
                  hint={c.hint}
                  onPick={() => setChange(c.id)}
                />
              ))}
            </div>
          </fieldset>

          {limited ? (
            <Field
              label="Limit (optional)"
              htmlFor="bulk-limit"
              hint="Leave empty to keep the limits each one already has."
            >
              <div className="flex flex-wrap gap-2">
                <Input
                  id="bulk-limit"
                  type="number"
                  min={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Times"
                  className="w-28"
                />
                <select
                  aria-label="Per"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as LimitPeriod)}
                  className={selectClass}
                >
                  {LIMIT_PERIODS.filter((p) => p !== 'custom').map((p) => (
                    <option key={p} value={p}>
                      {LIMIT_PERIOD_LABELS[p]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Counted for"
                  value={scope}
                  onChange={(e) => setScope(e.target.value as 'member' | 'workspace')}
                  className={selectClass}
                >
                  <option value="member">for each person</option>
                  <option value="workspace">shared by the workspace</option>
                </select>
              </div>
            </Field>
          ) : null}

          <Field label="Note (optional)" htmlFor="bulk-note" hint="Kept in the history.">
            <Input
              id="bulk-note"
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            {target === 'clients' ? null : (
              <SaveAsDraft
                size="md"
                disabled={!ready || busy}
                change={() => ({ kind: 'features', body: request() })}
                onSaved={onDrafted}
              />
            )}
            <Button
              loading={busy}
              disabled={!ready}
              onClick={() => void onApply(request(), `${what} changed`)}
            >
              Apply to {n === 1 ? 'this feature' : `${n} features`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Choice({
  name,
  checked,
  label,
  hint,
  onPick,
}: {
  name: string;
  checked: boolean;
  label: string;
  hint: string;
  onPick: () => void;
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition-colors focus-within:ring-2 focus-within:ring-accent',
        checked ? 'border-accent bg-accent-soft' : 'border-border hover:border-accent/50',
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onPick} className="mt-1" />
      <span className="min-w-0">
        <span className="block text-label text-text">{label}</span>
        <span className="block text-meta text-text-muted">{hint}</span>
      </span>
    </label>
  );
}
