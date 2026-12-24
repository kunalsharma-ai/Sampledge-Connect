'use client';
import * as React from 'react';
import { Megaphone, Pencil, Plus, Save, Trash2, Wrench } from 'lucide-react';
import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  ANNOUNCEMENT_TONES,
  AnnouncementInputSchema,
  MaintenanceSettingsSchema,
  announcementPhase,
  maintenancePhase,
  platformCan,
  type AnnouncementInput,
  type AnnouncementTone,
  type ConsoleAnnouncement,
  type ConsoleNotices,
  type MaintenanceSettings,
  type PlatformMe,
} from '@sampledge/contracts';
import { Badge, Button, Input, Switch, useToast } from '@sampledge/ui';
import { ConfirmDialog } from '@/components/games/confirm-dialog';
import { AnnouncementBar, MaintenanceBar } from '@/components/system-notices';
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { Row } from './health-alerts';

const FIELD =
  'w-full rounded-md border border-border bg-surface px-3 py-2 text-body text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

const TONE_LABELS: Record<AnnouncementTone, string> = {
  info: 'Information',
  success: 'Good news',
  warning: 'Important',
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** The browser's date and time field speaks local time without a zone. */
const toField = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromField = (v: string) => (v ? new Date(v).toISOString() : null);

const firstProblem = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? null : (r.error?.issues[0]?.message ?? 'Something is missing');

/** Maintenance mode and announcements (docs/maintenance.md); live when another admin changes it. */
export function SystemNoticesTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = usePlatformApi();
  const [view, setView] = React.useState<ConsoleNotices | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api
      .notices()
      .then((v) => {
        setView(v);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['system'], load);
  // Things start and end by themselves.
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, []);

  if (!view)
    return error ? (
      <p role="alert" className="text-meta text-danger">
        This couldn’t load: {error}
      </p>
    ) : (
      <div className="h-40 animate-pulse rounded-xl border border-border bg-surface" />
    );
  const canEdit = online && platformCan(me.role, 'system.manage');
  return (
    <div className="flex flex-col gap-6" data-testid="platform-notices">
      <MaintenanceCard view={view} canEdit={canEdit} onSaved={setView} />
      <AnnouncementsCard view={view} canEdit={canEdit} onSaved={setView} />
    </div>
  );
}

function MaintenanceCard({
  view,
  canEdit,
  onSaved,
}: {
  view: ConsoleNotices;
  canEdit: boolean;
  onSaved: (v: ConsoleNotices) => void;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const m = view.maintenance;
  const phase = m.on ? maintenancePhase(m) : 'off';
  const [draft, setDraft] = React.useState<MaintenanceSettings | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const put = (x: Partial<MaintenanceSettings>) => setDraft((d) => d && { ...d, ...x });
  const problem = draft ? firstProblem(MaintenanceSettingsSchema.safeParse(draft)) : null;

  const save = async (next: MaintenanceSettings, done: string) => {
    setBusy(true);
    try {
      onSaved(await api.setMaintenance(next));
      setDraft(null);
      setConfirming(false);
      toast({ tone: 'success', title: done });
    } catch (e) {
      toast({ tone: 'danger', title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  const names = view.workspaces.filter((w) => m.allowTenants.includes(w.tenantId));

  return (
    <section
      className="rounded-xl border border-border bg-surface p-5"
      data-testid="console-maintenance"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Wrench className="size-4 text-accent" aria-hidden />
        <h2 className="text-label text-text">Maintenance mode</h2>
        <Badge tone={phase === 'on' ? 'warning' : phase === 'planned' ? 'accent' : 'neutral'}>
          {phase === 'on' ? 'On now' : phase === 'planned' ? 'Planned' : 'Off'}
        </Badge>
        {canEdit && !draft ? (
          <div className="ml-auto flex flex-wrap gap-2">
            {phase === 'off' ? null : (
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void save(
                    { ...m, on: false, startsAt: null, endsAt: null, autoEnd: false },
                    phase === 'on' ? 'SampConnect is open again' : 'Maintenance cancelled',
                  )
                }
              >
                {phase === 'on' ? 'Open again now' : 'Cancel it'}
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setDraft(
                  phase === 'off'
                    ? { ...m, on: true, startsAt: null, endsAt: null, autoEnd: false }
                    : m,
                )
              }
            >
              {phase === 'off' ? 'Set up maintenance' : 'Change'}
            </Button>
          </div>
        ) : null}
      </div>
      <p className="mt-1 text-meta text-text-muted">
        {phase === 'off'
          ? 'Pauses SampConnect for everyone while you update it. People can still sign in and read their saved chats, and what they write is sent afterwards. The console keeps working.'
          : [
              phase === 'planned' ? `Starts ${when(m.startsAt!)}.` : null,
              m.endsAt
                ? m.autoEnd
                  ? `Opens again by itself ${when(m.endsAt)}.`
                  : `Expected to end ${when(m.endsAt)}, but stays on until you open it again.`
                : 'Stays on until you open it again.',
              names.length ? `Still working: ${names.map((w) => w.name).join(', ')}.` : null,
              view.maintenanceChanged?.by ? `Set by ${view.maintenanceChanged.by}.` : null,
            ]
              .filter(Boolean)
              .join(' ')}
      </p>

      {draft ? (
        <div
          className="mt-4 flex flex-col gap-5 rounded-lg border border-border bg-surface-sunken/50 p-4"
          data-testid="maintenance-form"
        >
          <Row
            label="Starts"
            hint="Empty: straight away. With a time, people see it coming from now on."
            control={
              <Input
                type="datetime-local"
                aria-label="Starts"
                className="h-9 w-56"
                value={toField(draft.startsAt)}
                onChange={(e) => put({ startsAt: fromField(e.target.value) })}
              />
            }
          />
          <Row
            label="Expected end"
            hint="Shown to people as the time you expect to be back."
            control={
              <Input
                type="datetime-local"
                aria-label="Expected end"
                className="h-9 w-56"
                value={toField(draft.endsAt)}
                onChange={(e) => put({ endsAt: fromField(e.target.value) })}
              />
            }
          />
          <Row
            label="Open again by itself at that time"
            hint="Off: it stays on until you press Open again now."
            control={
              <Switch
                checked={draft.autoEnd}
                label="Open again by itself at that time"
                onChange={(autoEnd) => put({ autoEnd })}
              />
            }
          />
          <label className="flex flex-col gap-1.5">
            <span className="text-label text-text">Message (optional)</span>
            <textarea
              className={FIELD}
              rows={2}
              maxLength={300}
              value={draft.message}
              onChange={(e) => put({ message: e.target.value })}
            />
            <span className="text-meta text-text-muted">
              Shown as you type it. The standard text around it appears in each person’s language.
            </span>
          </label>
          <Picker
            legend="Workspaces that keep working"
            hint="To check everything yourself before you open again."
            items={view.workspaces.map((w) => ({ id: w.tenantId, name: w.name }))}
            chosen={draft.allowTenants}
            onChange={(allowTenants) => put({ allowTenants })}
          />
          <Preview>
            <MaintenanceBar
              m={draft}
              phase={maintenancePhase({ ...draft, autoEnd: false })}
              signedIn
              className="rounded-lg border"
            />
          </Preview>
          {problem ? (
            <p role="alert" className="text-meta text-danger">
              {problem}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || !!problem} onClick={() => setConfirming(true)}>
              <Save className="size-4" aria-hidden />
              {maintenancePhase(draft) === 'planned' ? 'Plan maintenance' : 'Turn on maintenance'}
            </Button>
            <Button variant="secondary" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
          <ConfirmDialog
            open={confirming}
            title={
              maintenancePhase(draft) === 'planned'
                ? 'Tell everyone about this maintenance?'
                : 'Pause SampConnect for everyone now?'
            }
            description={
              maintenancePhase(draft) === 'planned'
                ? `Everyone sees the notice now, and SampConnect pauses ${when(draft.startsAt!)}.`
                : 'Everyone sees the notice within seconds. Nobody can load or change anything new until you open it again; what they write is kept and sent then. Calls already running go on.'
            }
            confirm={
              maintenancePhase(draft) === 'planned' ? 'Plan maintenance' : 'Pause SampConnect'
            }
            tone={maintenancePhase(draft) === 'planned' ? undefined : 'danger'}
            onConfirm={() =>
              save(
                draft,
                maintenancePhase(draft) === 'planned' ? 'Maintenance planned' : 'Maintenance is on',
              )
            }
            onClose={() => setConfirming(false)}
          />
        </div>
      ) : null}
    </section>
  );
}

const EMPTY: AnnouncementInput = {
  title: '',
  text: '',
  tone: 'info',
  link: null,
  audience: 'everyone',
  tenantIds: [],
  planIds: [],
  startsAt: null,
  endsAt: null,
  dismissible: true,
};

function AnnouncementsCard({
  view,
  canEdit,
  onSaved,
}: {
  view: ConsoleNotices;
  canEdit: boolean;
  onSaved: (v: ConsoleNotices) => void;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [editing, setEditing] = React.useState<{
    id: string | null;
    draft: AnnouncementInput;
  } | null>(null);
  const [removing, setRemoving] = React.useState<ConsoleAnnouncement | null>(null);

  const reach = (a: AnnouncementInput) => {
    const named = (ids: string[], list: { id: string; name: string }[]) =>
      list
        .filter((x) => ids.includes(x.id))
        .map((x) => x.name)
        .join(', ');
    if (a.audience === 'workspaces')
      return named(
        a.tenantIds,
        view.workspaces.map((w) => ({ id: w.tenantId, name: w.name })),
      );
    if (a.audience === 'plans')
      return `Plans: ${named(
        a.planIds,
        view.plans.map((p) => ({ id: p.planId, name: p.name })),
      )}`;
    return ANNOUNCEMENT_AUDIENCE_LABELS[a.audience];
  };

  return (
    <section
      className="rounded-xl border border-border bg-surface p-5"
      data-testid="console-announcements"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Megaphone className="size-4 text-accent" aria-hidden />
        <h2 className="text-label text-text">Announcements</h2>
        {canEdit && !editing ? (
          <Button
            size="sm"
            variant="secondary"
            className="ml-auto"
            onClick={() => setEditing({ id: null, draft: EMPTY })}
          >
            <Plus className="size-4" aria-hidden /> New announcement
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-meta text-text-muted">
        A strip at the top of the web, desktop and phone apps, for the people you choose.
      </p>

      {editing ? (
        <AnnouncementForm
          key={editing.id ?? 'new'}
          view={view}
          id={editing.id}
          initial={editing.draft}
          onCancel={() => setEditing(null)}
          onSaved={(v, done) => {
            onSaved(v);
            setEditing(null);
            toast({ tone: 'success', title: done });
          }}
        />
      ) : null}

      {view.announcements.length ? (
        <ul className="mt-4 flex flex-col divide-y divide-border">
          {view.announcements.map((a) => {
            const phase = announcementPhase(a);
            return (
              <li key={a.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="flex flex-wrap items-center gap-2 text-label text-text">
                    {a.title}
                    <Badge
                      tone={
                        phase === 'showing' ? 'success' : phase === 'planned' ? 'accent' : 'neutral'
                      }
                    >
                      {phase === 'showing' ? 'Showing' : phase === 'planned' ? 'Planned' : 'Over'}
                    </Badge>
                  </p>
                  {a.text ? (
                    <p className="line-clamp-2 text-meta text-text-muted">{a.text}</p>
                  ) : null}
                  <p className="text-meta text-text-subtle">
                    {[
                      reach(a),
                      `${a.startsAt ? when(a.startsAt) : when(a.createdAt)} to ${a.endsAt ? when(a.endsAt) : 'no end'}`,
                      a.dismissible
                        ? `closed by ${a.dismissed.toLocaleString()}`
                        : 'can’t be closed',
                      a.createdBy ? `by ${a.createdBy}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {canEdit ? (
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Change ${a.title}`}
                      onClick={() => {
                        const { id, createdAt: _c, createdBy: _b, dismissed: _d, ...draft } = a;
                        setEditing({ id, draft });
                      }}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${a.title}`}
                      onClick={() => setRemoving(a)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : editing ? null : (
        <p className="mt-4 text-body text-text-muted">No announcements yet.</p>
      )}
      <ConfirmDialog
        open={!!removing}
        title="Delete this announcement?"
        description={`“${removing?.title ?? ''}” disappears for everyone at once.`}
        confirm="Delete"
        tone="danger"
        onConfirm={async () => {
          try {
            onSaved(await api.deleteAnnouncement(removing!.id));
          } catch (e) {
            toast({ tone: 'danger', title: errorText(e) });
          }
          setRemoving(null);
        }}
        onClose={() => setRemoving(null)}
      />
    </section>
  );
}

function AnnouncementForm({
  view,
  id,
  initial,
  onSaved,
  onCancel,
}: {
  view: ConsoleNotices;
  id: string | null;
  initial: AnnouncementInput;
  onSaved: (v: ConsoleNotices, done: string) => void;
  onCancel: () => void;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [d, setD] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const put = (x: Partial<AnnouncementInput>) => setD((p) => ({ ...p, ...x }));
  const problem = firstProblem(AnnouncementInputSchema.safeParse(d));

  const save = () => {
    setBusy(true);
    api
      .saveAnnouncement(id, d)
      .then((v) => onSaved(v, id ? 'Announcement saved' : 'Announcement added'))
      .catch((e) => toast({ tone: 'danger', title: errorText(e) }))
      .finally(() => setBusy(false));
  };

  return (
    <div
      className="mt-4 flex flex-col gap-5 rounded-lg border border-border bg-surface-sunken/50 p-4"
      data-testid="announcement-form"
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-label text-text">Title</span>
        <Input value={d.title} maxLength={80} onChange={(e) => put({ title: e.target.value })} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-label text-text">Text (optional)</span>
        <textarea
          className={FIELD}
          rows={3}
          maxLength={500}
          value={d.text}
          onChange={(e) => put({ text: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-label text-text">“Read more” link (optional)</span>
        <Input
          type="url"
          placeholder="https://"
          value={d.link ?? ''}
          onChange={(e) => put({ link: e.target.value.trim() || null })}
        />
      </label>
      <Row
        label="Kind"
        control={
          <Choice
            label="Kind"
            value={d.tone}
            options={ANNOUNCEMENT_TONES.map((t) => ({ id: t, name: TONE_LABELS[t] }))}
            onChange={(tone) => put({ tone })}
          />
        }
      />
      <Row
        label="Who sees it"
        control={
          <Choice
            label="Who sees it"
            value={d.audience}
            options={ANNOUNCEMENT_AUDIENCES.map((a) => ({
              id: a,
              name: ANNOUNCEMENT_AUDIENCE_LABELS[a],
            }))}
            onChange={(audience) => put({ audience })}
          />
        }
      />
      {d.audience === 'workspaces' ? (
        <Picker
          legend="Workspaces"
          items={view.workspaces.map((w) => ({ id: w.tenantId, name: w.name }))}
          chosen={d.tenantIds}
          onChange={(tenantIds) => put({ tenantIds })}
        />
      ) : null}
      {d.audience === 'plans' ? (
        <Picker
          legend="Plans"
          items={view.plans.map((p) => ({ id: p.planId, name: p.name }))}
          chosen={d.planIds}
          onChange={(planIds) => put({ planIds })}
        />
      ) : null}
      <Row
        label="From"
        hint="Empty: straight away."
        control={
          <Input
            type="datetime-local"
            aria-label="From"
            className="h-9 w-56"
            value={toField(d.startsAt)}
            onChange={(e) => put({ startsAt: fromField(e.target.value) })}
          />
        }
      />
      <Row
        label="Until"
        hint="Empty: until you delete it."
        control={
          <Input
            type="datetime-local"
            aria-label="Until"
            className="h-9 w-56"
            value={toField(d.endsAt)}
            onChange={(e) => put({ endsAt: fromField(e.target.value) })}
          />
        }
      />
      <Row
        label="People can close it"
        hint="Closed once, it stays closed on all their devices. New words show it again."
        control={
          <Switch
            checked={d.dismissible}
            label="People can close it"
            onChange={(dismissible) => put({ dismissible })}
          />
        }
      />
      <Preview>
        <AnnouncementBar a={{ ...d, title: d.title || 'Title' }} className="rounded-lg border" />
      </Preview>
      {problem && d.title ? (
        <p role="alert" className="text-meta text-danger">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || !!problem} onClick={save}>
          <Save className="size-4" aria-hidden /> {id ? 'Save announcement' : 'Announce'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function Preview({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-label text-text">What people see</p>
      {children}
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; name: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="h-9 w-56 rounded-md border border-border bg-surface px-2 text-label text-text"
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

/** Tick some of a list that can be long. */
function Picker({
  legend,
  hint,
  items,
  chosen,
  onChange,
}: {
  legend: string;
  hint?: string;
  items: { id: string; name: string }[];
  chosen: string[];
  onChange: (ids: string[]) => void;
}) {
  const [q, setQ] = React.useState('');
  const shown = items.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <fieldset>
      <legend className="text-label text-text">
        {legend}
        {chosen.length ? ` (${chosen.length})` : ''}
      </legend>
      {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
      {items.length > 8 ? (
        <Input
          aria-label={`Find in ${legend}`}
          placeholder="Find"
          className="mt-2 h-9"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      ) : null}
      <div className="mt-2 grid max-h-52 gap-1 overflow-y-auto rounded-lg border border-border bg-surface p-2 sm:grid-cols-2">
        {shown.map((i) => (
          <label
            key={i.id}
            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-surface-raised"
          >
            <input
              type="checkbox"
              className="size-4 accent-accent"
              checked={chosen.includes(i.id)}
              onChange={(e) =>
                onChange(e.target.checked ? [...chosen, i.id] : chosen.filter((x) => x !== i.id))
              }
            />
            <span className="truncate text-body text-text">{i.name}</span>
          </label>
        ))}
        {shown.length ? null : <p className="p-2 text-meta text-text-muted">Nothing found</p>}
      </div>
    </fieldset>
  );
}
