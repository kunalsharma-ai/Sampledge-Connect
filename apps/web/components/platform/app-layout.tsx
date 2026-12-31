'use client';
import * as React from 'react';
import { LayoutGrid, RotateCcw } from 'lucide-react';
import {
  APP_LAYOUT_SECTIONS,
  FULL_LAYOUT,
  hiddenCount,
  type AppLayout,
  type AppLayoutView,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  StateView,
  Switch,
  cn,
  useToast,
  LogoLoader,
} from '@sampledge/ui';
import { errorText, usePlatformApi, usePlatformChange } from './api';

/**
 * What "Open full SampConnect" shows for one connected app (docs/app-layout.md): everything, until a Console Admin
 * hides a section or the Connect side. `tenantId` fixes it to one client; a client's own app has one setting.
 */
export function AppLayoutButton({
  app,
  name,
  tenantId,
  canEdit,
  size,
}: {
  app: string;
  name: string;
  tenantId?: string;
  canEdit: boolean;
  size?: 'sm';
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button
        type="button"
        size={size}
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-label={`Choose what the full SampConnect shows in ${name}`}
      >
        <LayoutGrid /> Features
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title={`${name}: full SampConnect`}
          description={`What people see after “Open full SampConnect” in ${name}. Opened on its own, SampConnect still shows everything.`}
          className="w-[min(820px,calc(100vw-2rem))]"
        >
          {open ? <Editor app={app} name={name} fixed={tenantId} canEdit={canEdit} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Editor({
  app,
  name,
  fixed,
  canEdit,
}: {
  app: string;
  name: string;
  fixed?: string;
  canEdit: boolean;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [client, setClient] = React.useState(fixed ?? '');
  const [view, setView] = React.useState<AppLayoutView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const asked = React.useRef(0);
  const load = React.useCallback(() => {
    const n = ++asked.current;
    api.appLayout(app, client || undefined).then(
      (v) => {
        if (n !== asked.current) return;
        setView(v);
        setError(null);
      },
      (e) => n === asked.current && setError(errorText(e)),
    );
  }, [api, app, client]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs'], () => {
    if (!saving) load();
  });

  const run = async (f: () => Promise<AppLayoutView>) => {
    const n = ++asked.current;
    setSaving(true);
    try {
      const v = await f();
      if (n === asked.current) setView(v);
    } catch (e) {
      toast({ title: 'That didn’t save', description: errorText(e), tone: 'danger' });
      load();
    } finally {
      setSaving(false);
    }
  };
  if (error)
    return (
      <StateView
        state="error"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!view) return <LogoLoader label="Loading…" size="sm" row />;

  const { layout } = view;
  const off = !canEdit || saving;
  const save = (next: Partial<AppLayout>) => {
    const to = { ...layout, ...next };
    setView({ ...view, layout: to });
    void run(() => api.saveAppLayout(app, { ...to, ...(client ? { tenantId: client } : {}) }));
  };
  const hidden = hiddenCount(layout);
  const side = (id: 'work' | 'social', title: string) => {
    const shown = id === 'work' || layout.connect;
    return (
      <section className="rounded-xl border border-border px-4 pb-2" aria-label={title}>
        <div className="flex min-h-12 items-center justify-between border-b border-border">
          <h3 className="text-label font-semibold text-text">{title}</h3>
          {id === 'social' ? (
            <Switch
              label={`${title} side`}
              checked={layout.connect}
              disabled={off || !layout.open}
              onChange={(connect) => save({ connect })}
            />
          ) : null}
        </div>
        <ul className={cn(!shown && 'opacity-50')}>
          {APP_LAYOUT_SECTIONS.filter((s) => s.side === id).map((s) => {
            const on = shown && !layout.hidden.includes(s.id);
            return (
              <li key={s.id} className="flex min-h-9 items-center justify-between gap-3">
                <span
                  className={cn('text-label font-normal', on ? 'text-text' : 'text-text-muted')}
                >
                  {s.label}
                </span>
                {s.required ? (
                  <span className="text-meta text-text-muted">
                    {shown ? 'Always on' : 'Hidden'}
                  </span>
                ) : (
                  <Switch
                    size="sm"
                    label={s.label}
                    checked={on}
                    disabled={off || !layout.open || !shown}
                    onChange={(show) =>
                      save({
                        hidden: show
                          ? layout.hidden.filter((x) => x !== s.id)
                          : [...layout.hidden, s.id],
                      })
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );
  };
  return (
    <div className="flex flex-col gap-4" data-testid="app-layout">
      <div className="flex items-center justify-between gap-3">
        <p className="text-label font-normal text-text">
          People can open the full SampConnect from {name}
        </p>
        <Switch
          label={`Open full SampConnect from ${name}`}
          checked={layout.open}
          disabled={off}
          onChange={(open) => save({ open })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-sunken p-3">
        {!fixed && view.clients.length ? (
          <label className="flex items-center gap-2 text-label font-normal text-text">
            For
            <select
              className="h-9 max-w-64 rounded-lg border border-border bg-surface px-2 text-label font-normal text-text"
              value={client}
              onChange={(e) => {
                setView(null);
                setClient(e.target.value);
              }}
            >
              <option value="">All clients</option>
              {view.clients.map((c) => (
                <option key={c.tenantId} value={c.tenantId}>
                  {c.name}
                  {c.own ? ' (own setting)' : ''}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {client ? (
          <span className="text-meta text-text-muted">
            {view.inherited ? 'Same as all clients' : 'Own setting for this client'}
          </span>
        ) : null}
        {client && !view.inherited ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={off}
            onClick={() => void run(() => api.followAppLayout(app, client))}
          >
            Same as all clients
          </Button>
        ) : null}
        <span className="ml-auto text-meta text-text-muted" role="status">
          {hidden ? `${hidden} hidden` : 'Everything shows'}
        </span>
        <Button
          type="button"
          size="sm"
          disabled={off || !hidden}
          onClick={() => save({ ...FULL_LAYOUT, open: layout.open })}
        >
          <RotateCcw /> Bring everything back
        </Button>
      </div>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {side('work', 'Work')}
        {side('social', 'Connect')}
      </div>
      <p className="text-meta text-text-muted">
        Changes show at once. Hiding deletes nothing: people find everything as they left it.
      </p>
    </div>
  );
}
