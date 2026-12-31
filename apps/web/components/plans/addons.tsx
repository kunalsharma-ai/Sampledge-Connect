'use client';
import * as React from 'react';
import { PackagePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  formatMoney,
  type AddOn,
  type CatalogueFeature,
  type PlanAudience,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  cn,
  useToast,
} from '@sampledge/ui';
import { errorText, usePlatformChange } from '../platform/api';
import { useEntitlementsApi } from './api';
import { RulesBoard, cleanDraft, limitText, type RulesDraft } from './rule-editor';

/** Add-ons: paid extras on top of a plan (more call minutes, AI credits, premium icons…). */
export function AddOnsTab({ canEdit }: { canEdit: boolean }) {
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [list, setList] = React.useState<AddOn[] | null>(null);
  const [features, setFeatures] = React.useState<CatalogueFeature[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<AddOn | 'new' | null>(null);
  const load = React.useCallback(() => {
    Promise.all([api.addOns(), api.features()])
      .then(([a, f]) => {
        setList(a);
        setFeatures(f);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['entitlements'], () => load());
  if (!list)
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
      <StateView state="loading" title="Loading add-ons" />
    );
  const label = (key: string) => features.find((f) => f.key === key)?.label ?? key;
  return (
    <div className="flex flex-col gap-4" data-testid="addons">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-meta text-text-muted">
          Extras people or workspaces buy on top of their plan. An add-on can unlock a locked
          feature or add to a limit (for example 500 more video call minutes a month).
        </p>
        {canEdit ? (
          <Button onClick={() => setEditing('new')}>
            <Plus /> New add-on
          </Button>
        ) : null}
      </div>
      {list.length === 0 ? (
        <div className="grid place-items-center rounded-xl border border-dashed border-border-strong p-10 text-center">
          <PackagePlus className="size-8 text-accent" />
          <p className="mt-2 text-label text-text">No add-ons yet</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((a) => (
            <article
              key={a.addOnId}
              className={cn(
                'flex flex-col gap-2 rounded-xl border border-border bg-surface p-4 transition-all hover:-translate-y-0.5 hover:shadow-md',
                !a.active && 'opacity-60',
              )}
            >
              <div className="flex items-center gap-2">
                <PackagePlus className="size-4 text-accent" />
                <h3 className="min-w-0 flex-1 truncate text-label text-text">{a.name}</h3>
                <Badge>{a.audience === 'workspace' ? 'Enterprise' : 'Social'}</Badge>
              </div>
              <p className="text-h3 font-bold tabular-nums text-text">
                {formatMoney(a.price, a.currency)}
                <span className="text-meta font-normal text-text-subtle">
                  {a.interval === 'once' ? ' once' : ` / ${a.interval}`}
                </span>
              </p>
              {a.description ? <p className="text-meta text-text-muted">{a.description}</p> : null}
              <ul className="flex flex-col gap-1 text-meta text-text">
                {Object.entries(a.rules).map(([k, r]) => (
                  <li key={k}>
                    <b>{label(k)}</b>
                    {r.limits.length ? ` +${r.limits.map(limitText).join(', +')}` : ' unlocked'}
                  </li>
                ))}
              </ul>
              {canEdit ? (
                <div className="mt-auto flex gap-2 pt-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(a)}>
                    <Pencil /> Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      if (!window.confirm(`Remove ${a.name}? Accounts that have it lose it.`))
                        return;
                      try {
                        await api.removeAddOn(a.addOnId);
                        load();
                      } catch (e) {
                        toast({
                          title: 'Couldn’t remove',
                          description: errorText(e),
                          tone: 'danger',
                        });
                      }
                    }}
                  >
                    <Trash2 /> Remove
                  </Button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
      {editing ? (
        <AddOnDialog
          addOn={editing === 'new' ? null : editing}
          features={features}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      ) : null}
    </div>
  );
}

function AddOnDialog({
  addOn,
  features,
  onClose,
  onSaved,
}: {
  addOn: AddOn | null;
  features: CatalogueFeature[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useEntitlementsApi();
  const { toast } = useToast();
  const [name, setName] = React.useState(addOn?.name ?? '');
  const [description, setDescription] = React.useState(addOn?.description ?? '');
  const [audience, setAudience] = React.useState<PlanAudience>(addOn?.audience ?? 'workspace');
  const [currency, setCurrency] = React.useState(addOn?.currency ?? 'usd');
  const [price, setPrice] = React.useState(addOn ? String(addOn.price / 100) : '');
  const [interval, setInterval] = React.useState<'month' | 'year' | 'once'>(
    addOn?.interval ?? 'month',
  );
  const [active, setActive] = React.useState(addOn?.active ?? true);
  const [rules, setRules] = React.useState<RulesDraft>(addOn?.rules ?? {});
  const save = async () => {
    try {
      await api.saveAddOn(addOn?.addOnId ?? null, {
        name,
        description,
        audience,
        currency,
        price: Math.round(Number(price || 0) * 100),
        interval,
        rules: cleanDraft(rules, 'addon'),
        active,
      });
      toast({ title: `${name} saved`, tone: 'success' });
      onSaved();
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errorText(e), tone: 'danger' });
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent
        title={addOn ? `Edit ${addOn.name}` : 'New add-on'}
        className="w-[min(980px,calc(100vw-2rem))]"
      >
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Name" htmlFor="ao-name">
              <Input
                id="ao-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
              />
            </Field>
            <Field label="Price" htmlFor="ao-price" hint="In normal amounts, e.g. 4.99">
              <div className="flex gap-1">
                <Input
                  id="ao-cur"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toLowerCase())}
                  maxLength={3}
                  className="w-16"
                  aria-label="Currency"
                />
                <Input
                  id="ao-price"
                  value={price}
                  inputMode="decimal"
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>
            </Field>
            <Field label="Billed" htmlFor="ao-int">
              <select
                id="ao-int"
                value={interval}
                onChange={(e) => setInterval(e.target.value as typeof interval)}
                className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text"
              >
                <option value="month">Every month</option>
                <option value="year">Every year</option>
                <option value="once">Once</option>
              </select>
            </Field>
            <Field label="For" htmlFor="ao-aud">
              <select
                id="ao-aud"
                value={audience}
                onChange={(e) => setAudience(e.target.value as PlanAudience)}
                className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text"
              >
                <option value="workspace">Enterprise workspaces</option>
                <option value="personal">Social accounts</option>
              </select>
            </Field>
          </div>
          <Field label="Description" htmlFor="ao-desc">
            <Input
              id="ao-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={240}
            />
          </Field>
          <label className="flex items-center gap-2 text-label text-text">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />{' '}
            Active
          </label>
          <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-border p-3">
            <RulesBoard
              features={features}
              rules={rules}
              onChange={setRules}
              audience={audience}
              mode="addon"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={save} disabled={!name.trim() || !Object.keys(rules).length}>
              Save add-on
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
