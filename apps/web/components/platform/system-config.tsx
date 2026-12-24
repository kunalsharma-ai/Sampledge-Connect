'use client';
import * as React from 'react';
import { ArrowRight, Eye, FilePen, History, Lock, Rocket, Save, Trash2, Undo2 } from 'lucide-react';
import {
  CONFIG_PARTS,
  CONFIG_PART_INFO,
  PLATFORM_ROLE_INFO,
  TENANT_ROLES,
  movedIds,
  platformCan,
  type ConfigChange,
  type ConfigCompare,
  type ConfigDraft,
  type ConfigPart,
  type ConfigPreview,
  type ConfigVersion,
  type ConfigVersionReason,
  type ConfigView,
  type NavSectionSide,
  type PlatformMe,
  type PreviewSection,
  type TenantRole,
} from '@sampledge/contracts';
import { Badge, Button, Input, cn, useToast } from '@sampledge/ui';
import { ConfirmDialog } from '@/components/games/confirm-dialog';
import { useEntitlementsApi } from '../plans/api';
import { errorText, usePlatformApi, usePlatformChange } from './api';

const CARD = 'rounded-xl border border-border bg-surface p-5';
const SELECT =
  'h-9 min-w-0 rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Drafts, preview, saved versions and rollback (docs/configuration.md). */
export function SystemConfigTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = usePlatformApi();
  const [view, setView] = React.useState<ConfigView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api
      .config()
      .then((v) => {
        setView(v);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  // A setting changed on its own page can put a draft in conflict.
  usePlatformChange(['system', 'entitlements', 'billing'], load);

  if (!view)
    return error ? (
      <p role="alert" className="text-meta text-danger">
        This couldn’t load: {error}
      </p>
    ) : (
      <div className="h-40 animate-pulse rounded-xl border border-border bg-surface" />
    );
  return (
    <div className="flex flex-col gap-6" data-testid="platform-config">
      {view.draft ? (
        <DraftCard
          draft={view.draft}
          online={online}
          onDraft={(draft) => setView({ ...view, draft })}
          onPublished={setView}
        />
      ) : null}
      <VersionsCard view={view} me={me} online={online} onChanged={(v) => (setView(v), load())} />
    </div>
  );
}

/** Every changed setting, now and after. */
function Changes({ fields }: { fields: ConfigChange['fields'] }) {
  const [all, setAll] = React.useState(false);
  const shown = all ? fields : fields.slice(0, 6);
  return (
    <>
      <ul className="mt-1 flex flex-col gap-1">
        {shown.map((f, i) => (
          <li
            key={`${f.field}${i}`}
            className="flex flex-wrap items-baseline gap-x-2 text-meta text-text-muted"
          >
            <span className="text-text">{f.field}:</span>
            <span className="break-words">{f.before}</span>
            <ArrowRight className="size-3 shrink-0 self-center" aria-label="becomes" />
            <span className="break-words font-medium text-text">{f.after}</span>
            {f.opens ? <Badge tone="warning">Gives access</Badge> : null}
          </li>
        ))}
      </ul>
      {fields.length > 6 ? (
        <button
          type="button"
          className="mt-1 text-meta text-accent hover:underline"
          onClick={() => setAll(!all)}
        >
          {all ? 'Show less' : `Show ${fields.length - 6} more`}
        </button>
      ) : null}
    </>
  );
}

function OpensWarning({ changes }: { changes: ConfigChange[] }) {
  const n = changes.flatMap((c) => c.fields).filter((f) => f.opens).length;
  return n ? (
    <p className="mt-3 text-meta text-warning">
      {n === 1 ? 'One change gives' : `${n} changes give`} people access they don’t have now. Check
      that nobody turned it off for a reason.
    </p>
  ) : null;
}

function DraftCard({
  draft,
  online,
  onDraft,
  onPublished,
}: {
  draft: ConfigDraft;
  online: boolean;
  onDraft: (d: ConfigDraft) => void;
  onPublished: (v: ConfigView) => void;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [asking, setAsking] = React.useState<'publish' | 'clear' | null>(null);
  const [note, setNote] = React.useState('');
  const [previewing, setPreviewing] = React.useState(false);
  const { items } = draft;
  const blocked = items.filter((i) => i.conflict || i.gone).length;
  const run = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (e) {
      toast({ tone: 'danger', title: errorText(e) });
    }
  };
  return (
    <section className={CARD} data-testid="config-draft">
      <div className="flex flex-wrap items-center gap-2">
        <FilePen className="size-4 text-accent" aria-hidden />
        <h2 className="text-label text-text">Draft</h2>
        {items.length ? <Badge tone="accent">{count(items.length, 'change')}</Badge> : null}
      </div>
      <p className="mt-1 max-w-3xl text-meta text-text-muted">
        {items.length
          ? 'Nobody sees these changes until you publish them. Publishing first saves a version of today’s settings, so you can go back.'
          : 'Nothing is waiting. Choose “Save as draft” in Plans & billing, Feature management or Sections & menus to prepare changes here, look at them as a workspace, and publish them together.'}
      </p>

      {items.length ? (
        <>
          <ul className="mt-4 flex flex-col divide-y divide-border">
            {items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-label text-text">
                    {i.label}{' '}
                    <span className="text-meta font-normal text-text-subtle">
                      {CONFIG_PART_INFO[i.part].label}
                    </span>
                  </p>
                  {i.gone ? (
                    <p className="text-meta text-danger">
                      It was deleted since. Remove it from the draft.
                    </p>
                  ) : i.fields.length ? (
                    <Changes fields={i.fields} />
                  ) : (
                    <p className="text-meta text-text-muted">Already set this way.</p>
                  )}
                  {i.conflict ? (
                    <p className="mt-1 text-meta text-warning">
                      Someone changed this after it was drafted. Publishing would replace that with
                      what you see here.
                    </p>
                  ) : null}
                  <p className="mt-1 text-meta text-text-subtle">
                    {i.byName ? `${i.byName}, ` : ''}
                    {when(i.at)}
                  </p>
                </div>
                <div className="flex gap-2">
                  {i.conflict ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!online}
                      onClick={() => void run(async () => onDraft(await api.keepDraft(i.id)))}
                    >
                      Use the draft’s
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!online}
                    aria-label={`Remove ${i.label} from the draft`}
                    onClick={() => void run(async () => onDraft(await api.removeDraft(i.id)))}
                  >
                    <Trash2 /> Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={!online || !!blocked} onClick={() => setAsking('publish')}>
              <Rocket /> Publish
            </Button>
            <Button
              variant="secondary"
              aria-expanded={previewing}
              onClick={() => setPreviewing(!previewing)}
            >
              <Eye /> {previewing ? 'Close the preview' : 'Preview as a workspace'}
            </Button>
            <Button variant="ghost" disabled={!online} onClick={() => setAsking('clear')}>
              Remove all
            </Button>
          </div>
          {blocked ? (
            <p className="mt-2 text-meta text-warning">
              Decide about the {blocked === 1 ? 'setting' : `${blocked} settings`} marked above
              before publishing.
            </p>
          ) : null}
          {previewing ? <PreviewPanel refresh={draft.stamp} /> : null}
        </>
      ) : null}

      <ConfirmDialog
        open={asking === 'publish'}
        title={`Publish ${count(items.length, 'change')}?`}
        description="Everyone affected gets them on web and phone straight away."
        confirm="Publish"
        onClose={() => setAsking(null)}
        onConfirm={() =>
          run(async () => {
            onPublished(await api.publishDraft({ stamp: draft.stamp, note }));
            setNote('');
            toast({
              tone: 'success',
              title: 'Published',
              description: 'The settings from before are saved below.',
            });
          }).then(() => setAsking(null))
        }
      >
        <OpensWarning changes={items} />
        <NoteField value={note} onChange={setNote} />
      </ConfirmDialog>
      <ConfirmDialog
        open={asking === 'clear'}
        title="Remove everything from the draft?"
        description="Nothing changes for anyone. The drafted changes are gone."
        confirm="Remove all"
        tone="danger"
        onClose={() => setAsking(null)}
        onConfirm={() =>
          run(async () => onDraft(await api.removeDraft(null))).then(() => setAsking(null))
        }
      />
    </section>
  );
}

const NoteField = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <label className="mt-4 flex flex-col gap-1.5">
    <span className="text-label text-text">Note (optional)</span>
    <Input value={value} maxLength={200} onChange={(e) => onChange(e.target.value)} />
    <span className="text-meta text-text-muted">Kept in the console’s history.</span>
  </label>
);

// ─── preview ────────────────────────────────────────────────────────────────

const SIDES: Record<NavSectionSide, string> = {
  work: 'Work',
  social: 'Connect',
  business: 'Business (with a seat)',
};
const ROLES: Record<TenantRole, string> = {
  owner: 'Console Admin',
  admin: 'Admin',
  member: 'Member',
  guest: 'Guest',
};

/** The menu and features one workspace has now, and would have. */
function PreviewPanel({
  versionId,
  parts,
  refresh,
}: {
  versionId?: string;
  parts?: ConfigPart[];
  refresh: string;
}) {
  const api = usePlatformApi();
  const plans = useEntitlementsApi();
  const [who, setWho] = React.useState('');
  const [role, setRole] = React.useState<TenantRole>('owner');
  const [choices, setChoices] = React.useState<{
    workspaces: { id: string; name: string }[];
    plans: { id: string; name: string }[];
  } | null>(null);
  const [shown, setShown] = React.useState<ConfigPreview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    Promise.all([api.notices(), plans.plans()])
      .then(([n, p]) => {
        const workspaces = n.workspaces.map((w) => ({ id: `w:${w.tenantId}`, name: w.name }));
        const personal = p
          .filter((x) => x.audience === 'personal')
          .map((x) => ({ id: `p:${x.planId}`, name: x.name }));
        setChoices({ workspaces, plans: personal });
        setWho((w) => w || workspaces[0]?.id || personal[0]?.id || '');
      })
      .catch((e) => setError(errorText(e)));
  }, [api, plans]);
  const chosen = parts?.join(',');
  React.useEffect(() => {
    if (!who) return;
    let current = true;
    const id = who.slice(2);
    api
      .previewConfig({
        ...(who.startsWith('w:') ? { tenantId: id, role } : { planId: id }),
        ...(versionId ? { versionId, parts: chosen } : {}),
      })
      .then((p) => {
        if (!current) return;
        setShown(p);
        setError(null);
      })
      .catch((e) => current && setError(errorText(e)));
    return () => {
      current = false;
    };
  }, [api, who, role, versionId, chosen, refresh]);

  return (
    <div className="mt-4 rounded-xl border border-border bg-bg/40 p-4" data-testid="config-preview">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 basis-52 flex-col gap-1.5 sm:max-w-xs">
          <span className="text-meta text-text-subtle">Look at it as</span>
          <select className={SELECT} value={who} onChange={(e) => setWho(e.target.value)}>
            <optgroup label="Workspaces">
              {choices?.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </optgroup>
            {choices?.plans.length ? (
              <optgroup label="Personal accounts on">
                {choices.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
        </label>
        {who.startsWith('w:') ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-meta text-text-subtle">Role</span>
            <select
              className={SELECT}
              value={role}
              onChange={(e) => setRole(e.target.value as TenantRole)}
            >
              {TENANT_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLES[r]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <p className="mt-2 text-meta text-text-subtle">
        Worked out from plans, rules and menu settings. Nothing people wrote is opened. Rules for
        one person or group can still differ.
      </p>
      {error ? (
        <p role="alert" className="mt-3 text-meta text-danger">
          {error}
        </p>
      ) : shown ? (
        <PreviewResult p={shown} />
      ) : (
        <div className="mt-3 h-32 animate-pulse rounded-lg bg-surface" />
      )}
    </div>
  );
}

function PreviewResult({ p }: { p: ConfigPreview }) {
  const ids = (list: PreviewSection[]) => list.map((x) => x.id);
  const moved = movedIds(ids(p.menu.before), ids(p.menu.after));
  const differs = (s: PreviewSection, other: PreviewSection[]) => {
    const o = other.find((x) => x.id === s.id);
    return !o || o.label !== s.label || o.state !== s.state || moved.has(s.id);
  };
  const same = !p.features.length && JSON.stringify(p.menu.before) === JSON.stringify(p.menu.after);
  return (
    <div className="mt-4 flex flex-col gap-4">
      {p.plan.before !== p.plan.after ? (
        <p className="text-label text-text">
          Plan: {p.plan.before ?? 'None'} becomes {p.plan.after ?? 'None'}
        </p>
      ) : null}
      {same ? (
        <p className="text-label text-text">
          Nothing changes for {p.name}
          {p.role ? ` (${ROLES[p.role].toLowerCase()})` : ''}.
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {(['before', 'after'] as const).map((side) => {
          const list = p.menu[side];
          const other = p.menu[side === 'before' ? 'after' : 'before'];
          return (
            <div
              key={side}
              data-testid={`preview-${side}`}
              className={cn(
                'rounded-xl border bg-surface p-4',
                side === 'after' ? 'border-accent/50' : 'border-border',
              )}
            >
              <h3 className="text-label text-text">
                {side === 'before' ? 'Menu now' : 'Menu after'}
              </h3>
              <div className="mt-2 grid grid-cols-2 gap-3">
                {(['work', 'social', 'business'] as const)
                  .filter((s) => list.some((x) => x.side === s))
                  .map((s) => (
                    <div key={s} className="min-w-0">
                      <p className="text-meta text-text-subtle">{SIDES[s]}</p>
                      <ul className="mt-1 flex flex-col gap-0.5">
                        {list
                          .filter((x) => x.side === s)
                          .map((x) => {
                            const changed = differs(x, other);
                            const gone = side === 'before' && !other.some((o) => o.id === x.id);
                            const fresh = side === 'after' && !other.some((o) => o.id === x.id);
                            return (
                              <li
                                key={x.id}
                                className={cn(
                                  'flex items-center gap-1.5 rounded-md px-2 py-1 text-meta text-text',
                                  changed &&
                                    (side === 'after' ? 'bg-accent-soft' : 'bg-surface-raised'),
                                  gone && 'text-text-muted line-through',
                                )}
                              >
                                <span className="min-w-0 truncate">{x.label}</span>
                                {x.state === 'locked' ? (
                                  <Lock className="size-3 shrink-0" aria-label="Locked" />
                                ) : null}
                                {gone ? <span className="sr-only">disappears</span> : null}
                                {fresh ? <Badge tone="success">New</Badge> : null}
                              </li>
                            );
                          })}
                      </ul>
                    </div>
                  ))}
              </div>
            </div>
          );
        })}
      </div>
      {p.features.length ? (
        <div>
          <h3 className="text-label text-text">
            {count(p.features.length, 'feature')} {p.features.length === 1 ? 'changes' : 'change'}
          </h3>
          <ul className="mt-2 flex max-h-80 flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border bg-surface">
            {p.features.map((f) => (
              <li key={f.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="min-w-0 flex-1 basis-40 text-label text-text">{f.label}</span>
                <span className="flex flex-wrap items-center gap-1.5 text-meta text-text-muted">
                  {f.before} <ArrowRight className="size-3" aria-label="becomes" /> {f.after}
                </span>
                <Badge
                  tone={
                    f.effect === 'gained' ? 'success' : f.effect === 'lost' ? 'danger' : 'neutral'
                  }
                >
                  {f.effect === 'gained' ? 'Gets it' : f.effect === 'lost' ? 'Loses it' : 'Changes'}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

// ─── versions ───────────────────────────────────────────────────────────────

const REASONS: Record<ConfigVersionReason, string> = {
  manual: 'Saved by hand',
  publish: 'Automatic, before publishing',
  restore: 'Automatic, before going back',
};

function VersionsCard({
  view,
  me,
  online,
  onChanged,
}: {
  view: ConfigView;
  me: PlatformMe;
  online: boolean;
  onChanged: (v: ConfigView) => void;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [name, setName] = React.useState('');
  const [open, setOpen] = React.useState<string | null>(null);
  const [removing, setRemoving] = React.useState<ConfigVersion | null>(null);
  const [busy, setBusy] = React.useState(false);
  const canSave = online && platformCan(me.role, 'system.manage');
  const run = async (work: () => Promise<ConfigView>, done: string) => {
    setBusy(true);
    try {
      onChanged(await work());
      toast({ tone: 'success', title: done });
      return true;
    } catch (e) {
      toast({ tone: 'danger', title: errorText(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={CARD} data-testid="config-versions">
      <div className="flex items-center gap-2">
        <History className="size-4 text-accent" aria-hidden />
        <h2 className="text-label text-text">Saved versions</h2>
      </div>
      <p className="mt-1 max-w-3xl text-meta text-text-muted">
        The console’s settings at one moment, to compare with today and go back to. Passwords, keys,
        prices, people and each client’s own settings are never part of a version.
      </p>
      {canSave ? (
        <form
          className="mt-4 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api.saveVersion(name.trim()), 'Version saved').then(
              (ok) => ok && setName(''),
            );
          }}
        >
          <div className="min-w-0 flex-1 basis-52 sm:max-w-sm">
            <Input
              value={name}
              maxLength={80}
              aria-label="Name for this version"
              placeholder="Name, for example Before the summer offer"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" loading={busy} disabled={!name.trim()}>
            <Save /> Save today’s settings
          </Button>
        </form>
      ) : null}
      {view.versions.length ? (
        <ul className="mt-4 flex flex-col divide-y divide-border">
          {view.versions.map((v) => (
            <li key={v.id} className="py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="break-words text-label text-text">{v.name}</p>
                  <p className="text-meta text-text-subtle">
                    {[when(v.at), v.byName, REASONS[v.reason]].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {' '}
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-expanded={open === v.id}
                    onClick={() => setOpen(open === v.id ? null : v.id)}
                  >
                    {open === v.id ? 'Close' : 'Compare with now'}
                  </Button>
                  {canSave ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${v.name}`}
                      onClick={() => setRemoving(v)}
                    >
                      <Trash2 />
                    </Button>
                  ) : null}
                </div>{' '}
              </div>
              {open === v.id ? (
                <Compare
                  id={v.id}
                  me={me}
                  online={online}
                  refresh={view}
                  onRestored={(next) => {
                    onChanged(next);
                    setOpen(null);
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-meta text-text-muted">
          No versions yet. One is saved by itself each time a draft is published.
        </p>
      )}
      <ConfirmDialog
        open={!!removing}
        title={`Delete “${removing?.name}”?`}
        description="Today’s settings stay as they are. You can’t go back to this version any more."
        confirm="Delete"
        tone="danger"
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          await run(() => api.deleteVersion(removing!.id), 'Version deleted');
          setRemoving(null);
        }}
      />
    </section>
  );
}

function Compare({
  id,
  me,
  online,
  refresh,
  onRestored,
}: {
  id: string;
  me: PlatformMe;
  online: boolean;
  /** Loads again when the settings may have changed. */
  refresh: unknown;
  onRestored: (v: ConfigView) => void;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [c, setC] = React.useState<ConfigCompare | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [skipped, setSkipped] = React.useState<ReadonlySet<ConfigPart>>(new Set());
  const [asking, setAsking] = React.useState(false);
  const [previewing, setPreviewing] = React.useState(false);
  const [note, setNote] = React.useState('');
  React.useEffect(() => {
    api
      .compareVersion(id)
      .then((x) => {
        setC(x);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api, id, refresh]);
  if (!c)
    return error ? (
      <p role="alert" className="mt-3 text-meta text-danger">
        {error}
      </p>
    ) : (
      <div className="mt-3 h-24 animate-pulse rounded-lg bg-bg/40" />
    );

  const different = c.parts.filter((p) => p.changes.length || p.missing.length);
  const hidden = c.parts.filter((p) => !p.allowed);
  const chosen = different.filter(
    (p) => CONFIG_PART_INFO[p.part].restorable && p.changes.length && !skipped.has(p.part),
  );
  const seen = chosen.map((p) => p.part).filter((p) => CONFIG_PARTS.indexOf(p) < 3);
  return (
    <div className="mt-3 rounded-xl border border-border bg-bg/40 p-4" data-testid="config-compare">
      {different.length ? (
        <>
          <p className="text-meta text-text-muted">
            What would change if you go back: today’s setting, then the one from this version.
          </p>
          <ul className="mt-3 flex flex-col gap-4">
            {different.map((p) => {
              const info = CONFIG_PART_INFO[p.part];
              return (
                <li key={p.part}>
                  {info.restorable && p.changes.length ? (
                    <label className="flex items-center gap-2 text-label text-text">
                      <input
                        type="checkbox"
                        checked={!skipped.has(p.part)}
                        onChange={() =>
                          setSkipped((s) => {
                            const next = new Set(s);
                            if (!next.delete(p.part)) next.add(p.part);
                            return next;
                          })
                        }
                      />
                      {info.label}
                    </label>
                  ) : (
                    <p className="flex flex-wrap items-center gap-2 text-label text-text">
                      {info.label}
                      {info.restorable ? null : (
                        <span className="text-meta font-normal text-text-subtle">
                          Only to compare. Change it on its own page if you want it back.
                        </span>
                      )}
                    </p>
                  )}
                  <div className="ml-6 mt-1 flex flex-col gap-2">
                    {p.changes.map((x) => (
                      <div key={x.key}>
                        {x.key === 'all' ? null : (
                          <p className="text-meta font-medium text-text">{x.label}</p>
                        )}
                        <Changes fields={x.fields} />
                      </div>
                    ))}
                    {p.missing.length ? (
                      <p className="text-meta text-text-subtle">
                        No longer there, so not brought back: {p.missing.join(', ')}.
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" disabled={!online || !chosen.length} onClick={() => setAsking(true)}>
              <Undo2 /> Go back to{' '}
              {chosen.length === different.length ? 'this version' : 'the ticked parts'}
            </Button>
            {seen.length ? (
              <Button
                size="sm"
                variant="secondary"
                aria-expanded={previewing}
                onClick={() => setPreviewing(!previewing)}
              >
                <Eye /> {previewing ? 'Close the preview' : 'Preview as a workspace'}
              </Button>
            ) : null}
          </div>
          {previewing && seen.length ? (
            <PreviewPanel versionId={id} parts={seen} refresh={c.stamp} />
          ) : null}
        </>
      ) : (
        <p className="text-label font-normal text-text">Everything is the same as today.</p>
      )}
      {hidden.length ? (
        <p className="mt-3 text-meta text-text-subtle">
          Not shown, because your role ({PLATFORM_ROLE_INFO[me.role].label}) can’t change them:{' '}
          {hidden.map((p) => CONFIG_PART_INFO[p.part].label).join(', ')}.
        </p>
      ) : null}
      <ConfirmDialog
        open={asking}
        title={`Go back to “${c.version.name}”?`}
        description={`This changes ${chosen.map((p) => CONFIG_PART_INFO[p.part].label).join(' and ')} for everyone affected, on web and phone, straight away. Today’s settings are saved first.`}
        confirm="Go back"
        onClose={() => setAsking(false)}
        onConfirm={async () => {
          try {
            onRestored(
              await api.restoreVersion(id, {
                stamp: c.stamp,
                parts: chosen.map((p) => p.part),
                note,
              }),
            );
            toast({ tone: 'success', title: `Back to “${c.version.name}”` });
          } catch (e) {
            toast({ tone: 'danger', title: errorText(e) });
          }
          setAsking(false);
        }}
      >
        <OpensWarning changes={chosen.flatMap((p) => p.changes)} />
        <NoteField value={note} onChange={setNote} />
      </ConfirmDialog>
    </div>
  );
}
