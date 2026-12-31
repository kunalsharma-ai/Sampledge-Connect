'use client';
import * as React from 'react';
import { BadgeCheck, FileLock2, Gavel, Scale, UserCog } from 'lucide-react';
import {
  PLATFORM_LEGAL_ROLES,
  type ComplianceScope,
  type PlatformLegalRole,
  type PlatformMe,
  type PlatformOrg,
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
import { ApiFailure } from '@/lib/api';
import {
  useComplianceApi,
  useComplianceChange,
  type LegalPerson,
  type LegalRequestView,
} from '@/lib/compliance';
import { usePlatformApi } from './api';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;
const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const ROLE_LABEL: Record<PlatformLegalRole, string> = {
  legal_intake: 'Legal intake',
  legal_approver: 'Legal approver',
};
const STATUS: Record<
  LegalRequestView['status'],
  { label: string; tone: 'warning' | 'accent' | 'success' | 'danger' | 'neutral' }
> = {
  received: { label: 'Received · needs checking', tone: 'warning' },
  validated: { label: 'Checked · needs approval', tone: 'accent' },
  approved: { label: 'Approved · generating', tone: 'accent' },
  exported: { label: 'Pack ready', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  closed: { label: 'Closed', tone: 'neutral' },
};
const CHECKS = [
  'Authority and officer verified through an official channel (not the sender’s own contact details)',
  'The order or notice is genuine and cites a legal provision',
  'The requested scope is specific and proportionate',
  'Non-disclosure instructions (if any) are in the order itself',
];

/**
 * Console → Legal requests (docs/compliance.md → Requests from authorities). Separate from
 * platform roles: the Console Admin grants "Legal intake" and "Legal approver". A request is
 * recorded, checked, and approved by a different person before any customer data is produced.
 */
export function LegalTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = useComplianceApi();
  const { toast } = useToast();
  const [roles, setRoles] = React.useState<PlatformLegalRole[] | null>(null);
  const [rows, setRows] = React.useState<LegalRequestView[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [checking, setChecking] = React.useState<LegalRequestView | null>(null);
  const load = React.useCallback(() => {
    api.legalMe().then(
      (r) => {
        setRoles(r.roles);
        if (r.roles.length) api.legalRequests().then(setRows, (e) => setError(errorText(e)));
      },
      (e) => setError(errorText(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useComplianceChange(['exports', 'holds'], load);
  React.useEffect(() => {
    if (!rows?.some((r) => r.status === 'approved')) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [rows, load]);
  const act = (p: Promise<unknown>, ok: string) =>
    p
      .then(() => (toast({ title: ok, tone: 'success' }), load()))
      .catch((e) => toast({ title: errorText(e), tone: 'danger' }));

  return (
    <div className="grid gap-6" data-testid="legal-requests">
      <div className="flex flex-wrap items-start gap-3 rounded-xl border border-accent/30 bg-accent-soft/40 p-4">
        <Scale className="mt-0.5 size-5 text-accent" />
        <div className="min-w-0 flex-1 text-meta text-text-muted">
          <p className="text-label text-text">
            Customer records are released only through a documented legal process.
          </p>
          Someone claiming to represent an authority is not enough. Record the request, verify it
          through official channels, and have a different person approve it. Every step is logged
          here and, unless an order forbids it, in the customer’s own audit log. A pack does not
          make records admissible by itself; involve your legal team.
        </div>
        {roles?.includes('legal_intake') ? (
          <Button onClick={() => setCreating(true)}>Record a request</Button>
        ) : null}
      </div>
      {me.role === 'owner' ? <LegalPeople /> : null}
      {roles === null ? (
        error ? (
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
        )
      ) : !roles.length ? (
        <StateView
          state="empty"
          title="You don’t have a legal role"
          description="The Console Admin can give you Legal intake or Legal approver under People with legal roles."
        />
      ) : !rows ? (
        <StateView state="loading" title="Loading" />
      ) : !rows.length ? (
        <StateView state="empty" title="No legal requests" />
      ) : (
        <div className="grid gap-3">
          {rows.map((r) => {
            const st = STATUS[r.status];
            return (
              <div
                key={r.id}
                className="rounded-xl border border-border bg-surface p-4"
                data-testid="legal-row"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Gavel className="size-4 text-accent" />
                  <p className="text-label text-text">
                    {r.legalBasis.authority} · {r.legalBasis.referenceNumber}
                  </p>
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {!r.notifyOwner ? <Badge tone="warning">Customer not told (order)</Badge> : null}
                  <div className="ml-auto flex gap-2">
                    {r.status === 'received' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!online}
                        onClick={() => setChecking(r)}
                      >
                        Check request
                      </Button>
                    ) : null}
                    {r.status === 'validated' && roles.includes('legal_approver') ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void act(api.decideLegalRequest(r.id, false, 'Declined'), 'Declined')
                          }
                        >
                          Decline
                        </Button>
                        <Button
                          size="sm"
                          onClick={() =>
                            void act(
                              api.decideLegalRequest(r.id, true, 'Approved after review'),
                              'Approved. Generating the pack.',
                            )
                          }
                        >
                          Approve
                        </Button>
                      </>
                    ) : null}
                    {r.export?.status === 'ready' ? (
                      <Button
                        size="sm"
                        onClick={() =>
                          void api
                            .downloadLegal(r.id)
                            .catch((e) => toast({ title: errorText(e), tone: 'danger' }))
                        }
                      >
                        Download pack
                      </Button>
                    ) : null}
                    {r.status !== 'closed' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void act(
                            api.closeLegalRequest(r.id, 'Closed'),
                            'Closed; preservation hold released',
                          )
                        }
                      >
                        Close
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="mt-2 grid gap-x-8 gap-y-0.5 text-meta text-text-muted md:grid-cols-2">
                  <p>
                    Organization: <span className="text-text">{r.orgName}</span>
                  </p>
                  <p>
                    Provision: <span className="text-text">{r.legalBasis.provision || '—'}</span>
                  </p>
                  <p>
                    Served by:{' '}
                    <span className="text-text">
                      {r.requesterName}
                      {r.requesterDesignation ? `, ${r.requesterDesignation}` : ''}
                    </span>
                  </p>
                  <p>
                    Received:{' '}
                    <span className="text-text">
                      {when(r.receivedAt)}
                      {r.receivedVia ? ` via ${r.receivedVia}` : ''}
                    </span>
                  </p>
                  <p>
                    Recorded by: <span className="text-text">{r.createdBy.name}</span>
                  </p>
                  <p>
                    Preservation hold:{' '}
                    <span className="text-text">{r.holdId ? 'placed' : 'none'}</span>
                  </p>
                  {r.validation ? (
                    <p className="md:col-span-2">
                      Checked by <span className="text-text">{r.validation.name}</span>:{' '}
                      {r.validation.checks.join('; ')}
                    </p>
                  ) : null}
                  {r.decision ? (
                    <p className="md:col-span-2">
                      {r.decision.approve ? 'Approved' : 'Declined'} by{' '}
                      <span className="text-text">{r.decision.name}</span> on {when(r.decision.at)}
                    </p>
                  ) : null}
                  {r.export?.status === 'ready' ? (
                    <p className="flex items-center gap-1 md:col-span-2">
                      <BadgeCheck className="size-3.5 text-success" /> {r.export.counts.messages}{' '}
                      messages, {r.export.counts.attachments} files · SHA-256{' '}
                      <code className="break-all text-[11px]">{r.export.packageSha256}</code>
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <NewRequestDialog open={creating} onClose={() => setCreating(false)} onDone={load} />
      <CheckDialog request={checking} onClose={() => setChecking(null)} onDone={load} />
    </div>
  );
}

function LegalPeople() {
  const api = useComplianceApi();
  const { toast } = useToast();
  const [people, setPeople] = React.useState<LegalPerson[] | null>(null);
  React.useEffect(() => {
    api.legalPeople().then(setPeople, () => setPeople([]));
  }, [api]);
  if (!people?.length) return null;
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <p className="mb-2 flex items-center gap-2 text-label text-text">
        <UserCog className="size-4 text-accent" /> People with legal roles
      </p>
      {people.map((p) => (
        <div
          key={p.userId}
          className="flex flex-wrap items-center gap-2 border-t border-border py-2 first:border-0"
        >
          <span className="min-w-0 flex-1 text-meta text-text">
            {p.name} <span className="text-text-subtle">{p.email}</span>
          </span>
          {PLATFORM_LEGAL_ROLES.map((r) => (
            <button
              key={r}
              onClick={() =>
                void api
                  .setLegalPerson(
                    p.tenantId,
                    p.userId,
                    p.legalRoles.includes(r)
                      ? p.legalRoles.filter((x) => x !== r)
                      : [...p.legalRoles, r],
                  )
                  .then(setPeople, (e) => toast({ title: errorText(e), tone: 'danger' }))
              }
              className={cn(
                'rounded-full border px-2.5 py-1 text-meta',
                p.legalRoles.includes(r)
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted',
              )}
            >
              {ROLE_LABEL[r]}
            </button>
          ))}
        </div>
      ))}
    </section>
  );
}

function NewRequestDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const api = useComplianceApi();
  const papi = usePlatformApi();
  const [orgs, setOrgs] = React.useState<PlatformOrg[]>([]);
  const [f, setF] = React.useState({
    tenantId: '',
    authority: '',
    ref: '',
    provision: '',
    requester: '',
    designation: '',
    via: '',
    emails: '',
    notify: true,
    ndo: '',
  });
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open)
      void papi.orgs({ limit: 200 } as never).then(
        (p) => setOrgs(p.items),
        () => undefined,
      );
  }, [open, papi]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({
      ...f,
      [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value,
    });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Record a legal request"
        description="Nothing is produced yet. The workspace’s records in scope are preserved while you check it."
        className="w-[min(680px,calc(100vw-2rem))]"
      >
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              const scope: ComplianceScope = {
                all: !f.emails.trim(),
                userIds: [],
                conversationIds: [],
                from: null,
                to: null,
              };
              await api.createLegalRequest({
                tenantId: f.tenantId,
                legalBasis: {
                  authority: f.authority,
                  referenceNumber: f.ref,
                  provision: f.provision,
                  documentDate: null,
                  documentDescription: '',
                },
                requesterName: f.requester,
                requesterDesignation: f.designation,
                receivedVia: f.via,
                receivedAt: new Date().toISOString(),
                scope,
                notifyOwner: f.notify,
                nonDisclosureNote: f.ndo,
              });
              onDone();
              onClose();
            } catch (x) {
              setErr(errorText(x));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Organization" htmlFor="lr-org">
            <select
              id="lr-org"
              required
              value={f.tenantId}
              onChange={set('tenantId')}
              className="h-10 rounded-md border border-border bg-surface px-3 text-body text-text"
            >
              <option value="">Choose…</option>
              {orgs.map((o) => (
                <option key={o.tenantId} value={o.tenantId}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Authority" htmlFor="lr-auth">
              <Input id="lr-auth" required value={f.authority} onChange={set('authority')} />
            </Field>
            <Field label="Order / notice number" htmlFor="lr-ref">
              <Input id="lr-ref" required value={f.ref} onChange={set('ref')} />
            </Field>
            <Field label="Legal provision" htmlFor="lr-prov">
              <Input
                id="lr-prov"
                value={f.provision}
                onChange={set('provision')}
                placeholder="BNSS 2023 s.94"
              />
            </Field>
            <Field label="Received via" htmlFor="lr-via">
              <Input
                id="lr-via"
                value={f.via}
                onChange={set('via')}
                placeholder="Registered post, official email…"
              />
            </Field>
            <Field label="Served by" htmlFor="lr-req">
              <Input id="lr-req" required value={f.requester} onChange={set('requester')} />
            </Field>
            <Field label="Designation" htmlFor="lr-des">
              <Input id="lr-des" value={f.designation} onChange={set('designation')} />
            </Field>
          </div>
          <p className="text-meta text-text-subtle">
            Scope: the whole organization (narrow it after checking, or ask the authority to specify
            people or dates).
          </p>
          <label className="flex items-center gap-2 text-meta text-text">
            <input type="checkbox" checked={f.notify} onChange={set('notify')} /> Tell the workspace
            owner (turn off only if the order forbids it)
          </label>
          {!f.notify ? (
            <Input
              value={f.ndo}
              onChange={set('ndo')}
              placeholder="Which part of the order forbids telling the customer"
              aria-label="Non-disclosure note"
            />
          ) : null}
          {err ? <p className="text-meta text-danger">{err}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              <FileLock2 className="mr-1.5 size-4" />
              Record and preserve
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CheckDialog({
  request,
  onClose,
  onDone,
}: {
  request: LegalRequestView | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const api = useComplianceApi();
  const [checked, setChecked] = React.useState<string[]>([]);
  const [note, setNote] = React.useState('');
  const [err, setErr] = React.useState<string | null>(null);
  const submit = async (valid: boolean) => {
    try {
      await api.validateLegalRequest(request!.id, {
        checks: valid ? checked : ['Could not be verified'],
        valid,
        note,
      });
      onDone();
      onClose();
      setChecked([]);
    } catch (x) {
      setErr(errorText(x));
    }
  };
  return (
    <Dialog open={!!request} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Check this request"
        description="Tick what you verified. An invalid request is rejected and its preservation hold released."
      >
        <div className="grid gap-2">
          {CHECKS.map((c) => (
            <label key={c} className="flex items-start gap-2 text-meta text-text">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={checked.includes(c)}
                onChange={() =>
                  setChecked(checked.includes(c) ? checked.filter((x) => x !== c) : [...checked, c])
                }
              />
              {c}
            </label>
          ))}
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Notes (who you called, reference numbers)"
            aria-label="Notes"
          />
          {err ? <p className="text-meta text-danger">{err}</p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => void submit(false)}>
              Not valid
            </Button>
            <Button disabled={checked.length < CHECKS.length} onClick={() => void submit(true)}>
              Valid, send for approval
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
