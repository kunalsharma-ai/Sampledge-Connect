'use client';
import * as React from 'react';
import {
  Building2,
  Check,
  Copy,
  CreditCard,
  Mail,
  Plug,
  Rocket,
  ShieldCheck,
  UserRound,
  UserRoundPlus,
} from 'lucide-react';
import {
  COMPANY_SIZES,
  type BillingPlan,
  type CreateClientRequest,
  type CreatedClient,
  type OwnerInvite,
  type PlatformMe,
  type SignupPolicy,
  platformCan,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { errorText, usePlatformApi, usePlatformChange } from './api';
import { InviteLink } from '../workspace/invitations';
import { day, when } from './console';
import {
  AppPicker,
  ConnectChoice,
  SampAppNote,
  OwnAppSetup,
  connectBody,
  type ConnectDraft,
  noApp,
} from './client-apps';

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

const selectCls =
  'h-10 w-full rounded-md border border-border bg-surface-sunken px-3 text-label text-text';

/** What became of an invitation; the link is there only when it couldn't be emailed. */
export function InviteLinkCard({ invite, email }: { invite: OwnerInvite; email: string }) {
  return (
    <div
      className="rounded-xl border border-success/40 bg-success/10 p-4"
      data-testid="invite-link"
    >
      <p className="flex items-center gap-2 text-label text-text">
        <Mail className="size-4 text-success" aria-hidden />
        {invite.emailed
          ? `Invitation emailed to ${email}`
          : invite.link
            ? `The invitation wasn’t emailed. Share this link with ${email} yourself`
            : `The mail server is slow. The invitation to ${email} is still being sent`}
      </p>
      {invite.failureReason && !invite.emailed ? (
        <p className="mt-1 text-meta text-danger">{invite.failureReason}</p>
      ) : null}
      {invite.link ? <InviteLink link={invite.link} /> : null}
      <p className="mt-2 text-meta text-text-subtle">
        The link works once, until {when(invite.expiresAt)}. They choose their own password.
      </p>
    </div>
  );
}

const STEPS = [
  { id: 'company', label: 'Company', icon: Building2 },
  { id: 'owner', label: 'Super Admin & apps', icon: UserRound },
  { id: 'plan', label: 'Plan & users', icon: CreditCard },
  { id: 'app', label: 'Own website', icon: Plug },
] as const;

/**
 * New client: SampConnect's team sells SampConnect, captures the company, owner and plan here,
 * and SampConnect creates the client's workspace and invites the Super Admin (docs/console-admin.md).
 */
export function NewClientDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (c: CreatedClient) => void;
}) {
  const api = usePlatformApi();
  const blank = () => ({
    name: '',
    slug: '',
    legalName: '',
    industry: '',
    size: '' as string,
    country: '',
    website: '',
    address: '',
    taxId: '',
    notes: '',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
    ownerTitle: '',
    billName: '',
    billEmail: '',
    billPhone: '',
    planId: '',
    seats: '10',
    interval: 'month' as 'month' | 'year',
    trialDays: '0',
    sendInvite: true,
  });
  const [f, setF] = React.useState(blank);
  const [connect, setConnect] = React.useState<ConnectDraft>(noApp);
  const [apps, setApps] = React.useState<string[]>([]);
  const [step, setStep] = React.useState(0);
  const [plans, setPlans] = React.useState<BillingPlan[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<CreatedClient | null>(null);
  React.useEffect(() => {
    if (!open) return;
    setF(blank());
    setConnect(noApp);
    setApps([]);
    setStep(0);
    setError(null);
    setDone(null);
    void api
      .plans()
      .then((p) => setPlans(p.filter((x) => x.active)))
      .catch(() => setPlans([]));
  }, [open, api]);
  const set =
    (k: keyof ReturnType<typeof blank>) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setF((x) => ({
        ...x,
        [k]: e.target.value,
        ...(k === 'name' && (!x.slug || x.slug === slugify(x.name))
          ? { slug: slugify(e.target.value) }
          : {}),
      }));

  const stepOk = [
    f.name.trim().length >= 2 && f.slug.length >= 3,
    f.ownerName.trim().length > 0 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.ownerEmail.trim()),
    Number(f.seats) >= 1,
    connectBody(connect) !== undefined,
  ];
  const last = STEPS.length - 1;

  async function submit() {
    setBusy(true);
    setError(null);
    const body: CreateClientRequest = {
      company: {
        name: f.name,
        slug: f.slug,
        legalName: f.legalName,
        industry: f.industry,
        size: (f.size || null) as never,
        country: f.country.toUpperCase().slice(0, 2),
        website: f.website,
        address: f.address,
        taxId: f.taxId,
        notes: f.notes,
      },
      owner: { name: f.ownerName, email: f.ownerEmail, phone: f.ownerPhone, title: f.ownerTitle },
      billingContact: { name: f.billName, email: f.billEmail, phone: f.billPhone },
      plan: {
        planId: f.planId || null,
        seats: Number(f.seats),
        interval: f.interval,
        trialDays: Number(f.trialDays) || 0,
      },
      sendInvite: f.sendInvite,
      connect: connectBody(connect) ?? null,
      apps,
    };
    try {
      setDone(await api.createClient(body));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={done ? `${done.org.name} is ready` : 'New client'}
        description={
          done
            ? 'Their workspace is created. Their Super Admin activates the account from the invitation, then adds the members.'
            : 'Capture the company, its Super Admin and the plan. SampConnect creates the workspace and invites the Super Admin.'
        }
        className="w-[min(680px,calc(100vw-2rem))]"
      >
        {done ? (
          <div className="flex flex-col gap-4" data-testid="new-client-done">
            <div className="grid gap-3 sm:grid-cols-3">
              <Summary label="Workspace" value={done.org.name} note={done.org.slug} />
              <Summary label="Primary Super Admin" value={f.ownerName} note={f.ownerEmail} />
              <Summary
                label="Plan"
                value={plans.find((p) => p.planId === f.planId)?.name ?? 'No plan yet'}
                note={`${f.seats} users${Number(f.trialDays) ? ` · ${f.trialDays}-day trial` : ''}`}
              />
            </div>
            <InviteLinkCard invite={done.invite} email={f.ownerEmail} />
            {done.apps
              .filter((a) => a.kind === 'samp')
              .map((a) => (
                <SampAppNote key={a.id} app={a} email={f.ownerEmail} />
              ))}
            {done.app?.kind === 'own' ? (
              <OwnAppSetup
                tenantId={done.org.tenantId}
                app={done.app}
                email={f.ownerEmail}
                manage
              />
            ) : null}
            <div className="flex justify-end">
              <Button onClick={() => onCreated(done)}>Open the workspace</Button>
            </div>
          </div>
        ) : (
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!stepOk[step]) return;
              if (step < last) setStep(step + 1);
              else void submit();
            }}
          >
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Steps">
              {STEPS.map((s, i) => {
                const Icon = s.icon;
                const state = i < step ? 'done' : i === step ? 'now' : 'next';
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      disabled={i > step && !stepOk.slice(0, i).every(Boolean)}
                      onClick={() => setStep(i)}
                      aria-current={state === 'now' ? 'step' : undefined}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-label transition-colors',
                        state === 'now'
                          ? 'border-accent bg-accent/10 text-text'
                          : state === 'done'
                            ? 'border-border text-text'
                            : 'border-border text-text-subtle',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-6 shrink-0 place-items-center rounded-full',
                          state === 'done' ? 'bg-success text-bg' : 'bg-surface-sunken',
                        )}
                      >
                        {state === 'done' ? (
                          <Check className="size-3.5" />
                        ) : (
                          <Icon className="size-3.5" />
                        )}
                      </span>
                      <span className="truncate">{s.label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {step === 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Company name" htmlFor="nc-name">
                  <Input id="nc-name" required value={f.name} onChange={set('name')} autoFocus />
                </Field>
                <Field label="Workspace address" htmlFor="nc-slug" hint="Used to sign in.">
                  <Input id="nc-slug" required value={f.slug} onChange={set('slug')} />
                </Field>
                <Field label="Legal name (optional)" htmlFor="nc-legal">
                  <Input id="nc-legal" value={f.legalName} onChange={set('legalName')} />
                </Field>
                <Field label="Industry (optional)" htmlFor="nc-industry">
                  <Input id="nc-industry" value={f.industry} onChange={set('industry')} />
                </Field>
                <Field label="Company size (optional)" htmlFor="nc-size">
                  <select id="nc-size" value={f.size} onChange={set('size')} className={selectCls}>
                    <option value="">Not given</option>
                    {COMPANY_SIZES.map((s) => (
                      <option key={s} value={s}>
                        {s} people
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Country code (optional)" htmlFor="nc-country" hint="For example IN.">
                  <Input
                    id="nc-country"
                    maxLength={2}
                    value={f.country}
                    onChange={set('country')}
                  />
                </Field>
                <Field label="Website (optional)" htmlFor="nc-web">
                  <Input id="nc-web" value={f.website} onChange={set('website')} />
                </Field>
                <Field label="Tax ID / GST (optional)" htmlFor="nc-tax">
                  <Input id="nc-tax" value={f.taxId} onChange={set('taxId')} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Address (optional)" htmlFor="nc-address">
                    <Input id="nc-address" value={f.address} onChange={set('address')} />
                  </Field>
                </div>
              </div>
            ) : step === 1 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Super Admin’s name" htmlFor="nc-owner">
                  <Input
                    id="nc-owner"
                    required
                    value={f.ownerName}
                    onChange={set('ownerName')}
                    autoFocus
                  />
                </Field>
                <Field
                  label="Super Admin’s email"
                  htmlFor="nc-owner-email"
                  hint="The invitation goes here."
                >
                  <Input
                    id="nc-owner-email"
                    type="email"
                    required
                    value={f.ownerEmail}
                    onChange={set('ownerEmail')}
                  />
                </Field>
                <Field label="Super Admin’s phone (optional)" htmlFor="nc-owner-phone">
                  <Input id="nc-owner-phone" value={f.ownerPhone} onChange={set('ownerPhone')} />
                </Field>
                <Field label="Super Admin’s job title (optional)" htmlFor="nc-owner-title">
                  <Input id="nc-owner-title" value={f.ownerTitle} onChange={set('ownerTitle')} />
                </Field>
                <div className="sm:col-span-2">
                  <AppPicker value={apps} onChange={setApps} email={f.ownerEmail} />
                </div>
                <p className="mt-1 text-meta font-medium uppercase tracking-wide text-text-subtle sm:col-span-2">
                  Billing contact (optional)
                </p>
                <Field label="Name" htmlFor="nc-bill-name">
                  <Input id="nc-bill-name" value={f.billName} onChange={set('billName')} />
                </Field>
                <Field label="Email" htmlFor="nc-bill-email">
                  <Input
                    id="nc-bill-email"
                    type="email"
                    value={f.billEmail}
                    onChange={set('billEmail')}
                  />
                </Field>
              </div>
            ) : step === 3 ? (
              <ConnectChoice
                title={`Does ${f.name.trim() || 'this client'} also want the chat on its own website? (optional)`}
                value={connect}
                onChange={setConnect}
                samp={false}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Plan" htmlFor="nc-plan">
                  <select
                    id="nc-plan"
                    value={f.planId}
                    onChange={set('planId')}
                    className={selectCls}
                  >
                    <option value="">No plan yet (everything on)</option>
                    {plans.map((p) => (
                      <option key={p.planId} value={p.planId}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Total users"
                  htmlFor="nc-seats"
                  hint="Everyone together: Super Admins, admins and members, in any mix they choose."
                >
                  <Input
                    id="nc-seats"
                    type="number"
                    min={1}
                    required
                    value={f.seats}
                    onChange={set('seats')}
                  />
                </Field>
                <Field label="Billing" htmlFor="nc-interval">
                  <select
                    id="nc-interval"
                    value={f.interval}
                    onChange={set('interval')}
                    className={selectCls}
                  >
                    <option value="month">Monthly</option>
                    <option value="year">Yearly</option>
                  </select>
                </Field>
                <Field label="Free trial (days)" htmlFor="nc-trial" hint="0 starts billing now.">
                  <Input
                    id="nc-trial"
                    type="number"
                    min={0}
                    max={365}
                    value={f.trialDays}
                    onChange={set('trialDays')}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Notes for the SampConnect team (optional)" htmlFor="nc-notes">
                    <Textarea id="nc-notes" rows={2} value={f.notes} onChange={set('notes')} />
                  </Field>
                </div>
                <label className="flex items-center gap-2 text-label text-text sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={f.sendInvite}
                    onChange={(e) => setF((x) => ({ ...x, sendInvite: e.target.checked }))}
                    className="size-4 accent-[var(--sc-color-accent)]"
                  />
                  Email the Super Admin their invitation now
                </label>
              </div>
            )}
            {error ? (
              <p role="alert" className="text-label font-normal text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={step ? () => setStep(step - 1) : onClose}
              >
                {step ? 'Back' : 'Cancel'}
              </Button>
              <Button type="submit" loading={busy} disabled={!stepOk[step]}>
                {step < last ? (
                  'Next'
                ) : (
                  <>
                    <Rocket /> Create client
                  </>
                )}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Summary({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface-sunken/60 p-3">
      <p className="text-meta uppercase tracking-wide text-text-subtle">{label}</p>
      <p className="truncate text-label text-text">{value}</p>
      <p className="truncate text-meta text-text-muted">{note}</p>
    </div>
  );
}

/** Resend the owner's invitation from an organization's page. */
export function ResendOwnerInvite({ tenantId, email }: { tenantId: string; email: string }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [invite, setInvite] = React.useState<OwnerInvite | null>(null);
  const [busy, setBusy] = React.useState(false);
  return invite ? (
    <InviteLinkCard invite={invite} email={email} />
  ) : (
    <Button
      size="sm"
      variant="secondary"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          setInvite(await api.ownerInvite(tenantId));
        } catch (e) {
          toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
        } finally {
          setBusy(false);
        }
      }}
    >
      <UserRoundPlus /> Send the Super Admin a new invitation
    </Button>
  );
}

/** Who can create workspaces: the two-level model (console → client workspace → members). */
export function SignupTab({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [p, setP] = React.useState<SignupPolicy | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => {
    api
      .signupPolicy()
      .then((x) => (setP(x), setError(null)))
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  usePlatformChange(['orgs'], () => load());
  const canEdit = online && platformCan(me.role, 'orgs.manage');
  if (!p)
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
      <StateView state="loading" title="Loading sign-up settings" />
    );
  return (
    <div className="flex flex-col gap-5" data-testid="signup-policy">
      <ol className="grid gap-3 md:grid-cols-3">
        {[
          {
            icon: ShieldCheck,
            title: '1. SampConnect Console',
            text: 'Your team sells SampConnect and creates each client here with New client.',
            color: '#10b981',
          },
          {
            icon: Building2,
            title: '2. Client workspace',
            text: 'The Super Admin gets an invitation, sets a password and runs the workspace: billing, branding, admin.',
            color: '#3b82f6',
          },
          {
            icon: UserRound,
            title: '3. Members',
            text: 'The owner adds members. Members get their own sign-in and the features their role allows.',
            color: '#f59e0b',
          },
        ].map((s) => (
          <li key={s.title} className="rounded-xl border border-border bg-surface p-4">
            <span className="sc-console-tile size-10" style={{ ['--tile' as string]: s.color }}>
              <s.icon className="size-5" aria-hidden />
            </span>
            <p className="mt-3 text-label text-text">{s.title}</p>
            <p className="mt-1 text-meta text-text-muted">{s.text}</p>
          </li>
        ))}
      </ol>
      <section className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-surface p-5">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-label text-text">
            Companies can create their own workspace
            <Badge tone={p.workspaceSignup ? 'warning' : 'success'}>
              {p.workspaceSignup ? 'Open' : 'Closed'}
            </Badge>
          </p>
          <p className="mt-1 text-meta text-text-muted">
            {p.workspaceSignup
              ? 'Anyone can create a workspace at /register. Turn this off so only your team creates workspaces.'
              : 'Only your team creates workspaces, with New client. /register explains that the SampConnect team sets workspaces up.'}{' '}
            Members never create workspaces; personal Network accounts are not affected.
          </p>
          <p className="mt-1 text-meta text-text-subtle">
            {p.source === 'default'
              ? 'Default setting (closed on live servers).'
              : `Changed ${day(p.updatedAt)}${p.updatedByName ? ` by ${p.updatedByName}` : ''}.`}
          </p>
        </div>
        <Button
          variant={p.workspaceSignup ? 'primary' : 'secondary'}
          disabled={!canEdit}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              setP(await api.setSignupPolicy(!p.workspaceSignup));
              toast({
                title: p.workspaceSignup
                  ? 'Only your team creates workspaces now'
                  : 'Companies can create workspaces now',
                tone: 'success',
              });
            } catch (e) {
              toast({ title: 'That didn’t work', description: errorText(e), tone: 'danger' });
            } finally {
              setBusy(false);
            }
          }}
        >
          {p.workspaceSignup ? 'Close self sign-up' : 'Open self sign-up'}
        </Button>
      </section>
    </div>
  );
}
