'use client';
import * as React from 'react';
import { GitMerge } from 'lucide-react';
import {
  CRM_REPORT_DAYS,
  LEAD_SOURCE_LABELS,
  LIFECYCLE_LABELS,
  LOST_REASONS,
  type CrmDuplicateGroup,
  type CrmReport,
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
  PersonLink,
} from '@sampledge/ui';
import { totals, type BusinessApi } from '@/lib/business';

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
const none = <span className="text-text-subtle">–</span>;
const sum = (m: Record<string, number>) => (Object.keys(m).length ? totals(m) : none);
const PERIOD: Record<number, string> = { 30: '30 days', 90: '90 days', 365: 'Year' };

function Card({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <h2 className="text-label font-semibold text-text">{title}</h2>
      {hint ? <p className="text-meta text-text-subtle">{hint}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-label">
        <thead className="text-meta text-text-subtle">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={cn('py-1.5 pe-3 font-medium', i ? 'text-end' : 'text-start')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border/70">
              {r.map((x, j) => (
                <td
                  key={j}
                  className={cn(
                    'py-2 pe-3',
                    j ? 'text-end tabular-nums text-text-muted' : 'text-text',
                  )}
                >
                  {x}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One row of a bar list: the longest is the whole width. */
function Bar({
  label,
  value,
  of,
  color,
  note,
}: {
  label: React.ReactNode;
  value: number;
  of: number;
  color?: string;
  note?: React.ReactNode;
}) {
  return (
    <li className="grid gap-1">
      <div className="flex items-baseline justify-between gap-3 text-label">
        <span className="truncate text-text">{label}</span>
        <span className="shrink-0 tabular-nums text-text-muted">{note ?? value}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-accent"
          style={{
            width: `${of ? Math.max(value ? 2 : 0, (value / of) * 100) : 0}%`,
            ...(color ? { background: color } : {}),
          }}
        />
      </div>
    </li>
  );
}

/** CRM → Reports (docs/business.md): everything is counted from the records when it opens. */
export function CrmReports({ api, tick }: { api: BusinessApi; tick: number }) {
  const [days, setDays] = React.useState<number>(30);
  const [r, setR] = React.useState<CrmReport | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    api.reports(days).then(
      (x) => live && (setR(x), setError(null)),
      (e: unknown) => live && setError(errText(e)),
    );
    return () => {
      live = false;
    };
  }, [api, days, tick]);
  if (!r)
    return error ? (
      <StateView state="error" description={error} className="m-8" />
    ) : (
      <StateView state="loading" title="Counting" className="m-8" />
    );
  const month = (m: string | null) =>
    m
      ? new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, {
          month: 'long',
          year: 'numeric',
        })
      : 'No closing date';
  const most = Math.max(...r.stages.map((s) => s.count), 1);
  const lost = Math.max(...r.lostReasons.map((x) => x.count), 1);
  return (
    <div className="grid gap-4 p-4 md:px-6" data-testid="crm-reports">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period">
        {CRM_REPORT_DAYS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={days === d}
            onClick={() => setDays(d)}
            className={cn(
              'h-8 rounded-full border px-3 text-meta',
              days === d
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border text-text-muted hover:text-text',
            )}
          >
            {PERIOD[d]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            ['New contacts', r.leads.added, `${r.leads.customers} already customers`],
            [
              'Deals won',
              r.deals.won,
              r.deals.winRate === null
                ? 'No deal was closed'
                : `${r.deals.winRate}% of ${r.deals.won + r.deals.lost} closed`,
            ],
            ['Won value', sum(r.deals.wonValue), `${r.deals.created} deals were made`],
            [
              'Days to win',
              r.deals.daysToWin ?? none,
              `${r.leads.repeat} repeat customer${r.leads.repeat === 1 ? '' : 's'}`,
            ],
          ] as const
        ).map(([label, value, hint]) => (
          <div key={label} className="rounded-xl border border-border bg-surface p-4">
            <div className="text-meta text-text-subtle">{label}</div>
            <div className="mt-1 font-display text-h2 tabular-nums text-text">{value}</div>
            <div className="text-meta text-text-subtle">{hint}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Forecast"
          hint="Open deals by closing month. Likely = value × the chance of the stage"
        >
          {r.forecast.length ? (
            <Table
              head={['Month', 'Deals', 'Value', 'Likely']}
              rows={r.forecast.map((f) => [
                month(f.month),
                f.count,
                sum(f.value),
                <b key="w" className="text-text">
                  {sum(f.weighted)}
                </b>,
              ])}
            />
          ) : (
            <p className="text-meta text-text-subtle">No open deals.</p>
          )}
        </Card>
        <Card title="Open deals by stage" hint="The chance is set in Pipeline → Stages">
          <ul className="grid gap-3">
            {r.stages.map((s) => (
              <Bar
                key={s.id}
                label={`${s.name} · ${s.probability}%`}
                value={s.count}
                of={most}
                color={s.color}
                note={
                  <>
                    {s.count}
                    {s.count ? <> · {sum(s.value)}</> : null}
                  </>
                }
              />
            ))}
          </ul>
        </Card>
        <Card title="Where contacts come from" hint="Added in this period">
          {r.sources.length ? (
            <Table
              head={['Source', 'Added', 'Customers now', 'Won value']}
              rows={r.sources.map((s) => [
                LEAD_SOURCE_LABELS[s.source],
                s.added,
                s.added ? `${s.customers} (${Math.round((s.customers / s.added) * 100)}%)` : none,
                sum(s.wonValue),
              ])}
            />
          ) : (
            <p className="text-meta text-text-subtle">Nobody was added in this period.</p>
          )}
        </Card>
        <Card title="Why deals were lost">
          {r.lostReasons.length ? (
            <ul className="grid gap-3">
              {r.lostReasons.map((x) => (
                <Bar key={x.reason} label={x.reason} value={x.count} of={lost} />
              ))}
            </ul>
          ) : (
            <p className="text-meta text-text-subtle">No deal was lost in this period.</p>
          )}
        </Card>
      </div>
      <Card title="Team" hint="Won and lost in this period; the rest is as it is now">
        <Table
          head={['', 'Contacts', 'Open deals', 'Won', 'Lost', 'Won value', 'Late follow-ups']}
          rows={r.team.map((m) => [
            m.person ? (
              <PersonLink key="p" userId={m.person.userId} name={m.person.displayName} />
            ) : (
              'Nobody'
            ),
            m.contacts,
            m.open,
            m.won,
            m.lost,
            sum(m.wonValue),
            m.overdue ? (
              <span key="o" className="font-semibold text-danger">
                {m.overdue}
              </span>
            ) : (
              0
            ),
          ])}
        />
      </Card>
    </div>
  );
}

const WHY: Record<CrmDuplicateGroup['why'], string> = {
  email: 'Same email',
  phone: 'Same phone number',
  name: 'Same name',
};

/** Contacts that may be the same person: pick the one that stays, the other moves into it. */
export function DuplicatesDialog({
  api,
  onClose,
  onMerged,
}: {
  api: BusinessApi;
  onClose: () => void;
  onMerged: () => void;
}) {
  const { toast } = useToast();
  const [groups, setGroups] = React.useState<CrmDuplicateGroup[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [keep, setKeep] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(
    () =>
      api.duplicates().then(
        (g) => (setGroups(g), setError(null)),
        (e: unknown) => setError(errText(e)),
      ),
    [api],
  );
  React.useEffect(() => void load(), [load]);
  const merge = async (g: CrmDuplicateGroup, keepId: string) => {
    const kept = g.contacts.find((c) => c.id === keepId)!;
    const others = g.contacts.filter((c) => c.id !== keepId);
    if (
      !window.confirm(
        `Merge ${others.map((c) => `“${c.name}”`).join(', ')} into “${kept.name}”? This can’t be undone.`,
      )
    )
      return;
    setBusy(true);
    try {
      for (const c of others) await api.merge(keepId, c.id);
      toast({ title: 'Merged', description: `Everything is with ${kept.name} now.`, tone: 'success' }); // prettier-ignore
    } catch (e) {
      toast({ title: 'Couldn’t merge', description: errText(e), tone: 'danger' });
    } finally {
      await load();
      onMerged();
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title="Possible duplicates"
        description="Deals, notes, lists and messages of the others move to the one you keep. If one of them said no to messages, it stays a no."
        className="max-w-2xl"
        bodyClassName="max-h-[70vh] overflow-y-auto pe-1"
      >
        {!groups ? (
          error ? (
            <StateView state="error" description={error} />
          ) : (
            <StateView state="loading" title="Looking for duplicates" />
          )
        ) : groups.length ? (
          <ul className="grid gap-3" data-testid="crm-duplicates">
            {groups.map((g) => {
              const key = `${g.why}:${g.contacts.map((c) => c.id).join()}`;
              const keepId = keep[key] ?? g.contacts[0]!.id;
              return (
                <li key={key} className="rounded-xl border border-border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={g.why === 'name' ? 'neutral' : 'warning'}>{WHY[g.why]}</Badge>
                    <span className="truncate text-meta text-text-subtle">{g.value}</span>
                    <div className="flex-1" />
                    <Button size="sm" disabled={busy} onClick={() => void merge(g, keepId)}>
                      <GitMerge /> Merge
                    </Button>
                  </div>
                  <div className="mt-2 grid gap-1" role="radiogroup" aria-label="Which one stays">
                    {g.contacts.map((c) => (
                      <label
                        key={c.id}
                        className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-label hover:bg-surface-2"
                      >
                        <input
                          type="radio"
                          name={key}
                          checked={keepId === c.id}
                          onChange={() => setKeep({ ...keep, [key]: c.id })}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-text">
                            {c.name}
                            {keepId === c.id ? (
                              <span className="ms-2 text-meta font-normal text-accent">stays</span>
                            ) : null}
                          </span>
                          <span className="block truncate text-meta text-text-subtle">
                            {[c.companyName, ...c.emails, ...c.phones].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <span className="text-meta text-text-muted">
                          {LIFECYCLE_LABELS[c.lifecycle]}
                        </span>
                      </label>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <StateView
            state="empty"
            title="No duplicates"
            description="No two contacts share an email, a phone number or their full name."
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Asked when a deal goes to Lost, so the report can compare reasons. */
export function LostDialog({
  title,
  onClose,
  onLost,
}: {
  title: string;
  onClose: () => void;
  onLost: (reason: string) => void;
}) {
  const [reason, setReason] = React.useState<string>(LOST_REASONS[0]);
  const [note, setNote] = React.useState('');
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent title={`Why was “${title}” lost?`} className="max-w-md">
        <div className="grid gap-3" data-testid="crm-lost">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reason">
            {LOST_REASONS.map((x) => (
              <button
                key={x}
                type="button"
                aria-pressed={reason === x}
                onClick={() => setReason(x)}
                className={cn(
                  'rounded-full border px-3 py-1 text-meta',
                  reason === x
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-text-muted',
                )}
              >
                {x}
              </button>
            ))}
          </div>
          <Field label="Note (optional)" htmlFor="lost-note">
            <Input
              id="lost-note"
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => onLost(note.trim() ? `${reason}: ${note.trim()}` : reason)}>
              Move to lost
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
