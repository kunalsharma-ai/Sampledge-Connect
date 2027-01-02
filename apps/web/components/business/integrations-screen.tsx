'use client';
import * as React from 'react';
import { Check, Copy, KeyRound, Plug, Plus, RefreshCw, X } from 'lucide-react';
import {
  API_PER_MINUTE,
  API_SCOPES,
  ASK_FOR,
  ApiKeyInputSchema,
  EnquiryFormSchema,
  FORM_FIELD_KINDS,
  FORM_FIELD_LABELS,
  HOOK_EVENTS,
  HookInputSchema,
  LinksPageSchema,
  type ApiScope,
  type AskFor,
  type BusinessHook,
  type EnquiryForm,
  type FormAnswerList,
  type FormField,
  type HookDelivery,
  type HookEvent,
  type IntegrationsHome,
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
import { useBusinessChange } from '@/lib/business';
import { useIntegrationsApi, type IntegrationsApi } from '@/lib/business-integrations';
import { Problem, shopError } from '@/lib/shop';
import { Toggle } from './loyalty-setup';
import { selectClass } from './select-class';
import { Ask, SureButton } from './shop-parts';

type Tab = 'enquiries' | 'forms' | 'keys' | 'events' | 'page';
const TABS: Record<Tab, string> = {
  enquiries: 'Enquiries',
  forms: 'Forms',
  keys: 'API keys',
  events: 'Events',
  page: 'Links page',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const box = 'rounded-xl border border-border bg-surface p-4';
const check = 'size-4 accent-[var(--color-accent)]';
const newId = () => crypto.randomUUID().slice(0, 8);

function useCopy() {
  const { toast } = useToast();
  return (text: string, title = 'Copied') =>
    void navigator.clipboard.writeText(text).then(() => toast({ title, tone: 'success' }));
}
/** Runs a change, shows the new state, and says what went wrong. */
function useDo(onHome: (h: IntegrationsHome) => void) {
  const { toast } = useToast();
  return (fn: () => Promise<IntegrationsHome>, title?: string) =>
    void fn().then(
      (h) => {
        onHome(h);
        if (title) toast({ title, tone: 'success' });
      },
      (e) => toast({ title: shopError(e), tone: 'danger' }),
    );
}

interface Part {
  api: IntegrationsApi;
  home: IntegrationsHome;
  onHome: (h: IntegrationsHome) => void;
}

/** Business → Integrations (docs/business-integrations.md). */
export function IntegrationsScreen({
  focusId,
  onFocusHandled,
  onOpenCrmContact,
}: {
  /** An enquiry to open, or "events". */
  focusId?: string | null;
  onFocusHandled?: () => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const api = useIntegrationsApi();
  const [home, setHome] = React.useState<IntegrationsHome | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>('enquiries');
  const [lit, setLit] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.home().then(
      (h) => (setHome(h), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['integrations'], load);
  React.useEffect(() => {
    if (!focusId) return;
    setTab(focusId === 'events' ? 'events' : 'enquiries');
    setLit(focusId);
    onFocusHandled?.();
  }, [focusId, onFocusHandled]);
  const tabs = (Object.keys(TABS) as Tab[]).filter(
    (t) => home?.canManage || t === 'enquiries' || t === 'forms',
  );
  const p = home ? { api, home, onHome: setHome } : null;
  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Integrations"
      data-testid="business-integrations-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,var(--sec-from),var(--sec-via))] text-white shadow-sm">
          <Plug className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">Integrations</h1>
          <p className="text-meta text-text-subtle">
            Your website and your other systems, connected with your Business
          </p>
        </div>
      </header>
      {!p ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : (
        <>
          <div
            className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2 md:px-6"
            role="tablist"
            aria-label="Integrations"
          >
            {tabs.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  'h-8 rounded-full border px-3 text-label',
                  tab === t
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-text-muted',
                )}
              >
                {TABS[t]}
                {t === 'enquiries' && p.home.open ? (
                  <span className="ms-1.5 rounded-full bg-accent px-1.5 text-meta text-on-accent">
                    {p.home.open}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
            <div className="mx-auto max-w-5xl">
              {tab === 'enquiries' ? (
                <Enquiries
                  api={api}
                  home={p.home}
                  lit={lit}
                  onForms={() => setTab('forms')}
                  onOpenCrmContact={onOpenCrmContact}
                />
              ) : tab === 'forms' ? (
                <Forms {...p} />
              ) : tab === 'keys' ? (
                <Keys {...p} />
              ) : tab === 'events' ? (
                <Events {...p} />
              ) : (
                <LinksForm {...p} />
              )}
            </div>
          </div>
        </>
      )}
    </main>
  );
}

// ─── enquiries ────────────────────────────────────────────────────────────

function Enquiries({
  api,
  home,
  lit,
  onForms,
  onOpenCrmContact,
}: {
  api: IntegrationsApi;
  home: IntegrationsHome;
  lit: string | null;
  onForms: () => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = React.useState(!lit);
  const [list, setList] = React.useState<FormAnswerList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.answers(open).then(
      (l) => (setList(l), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api, open]);
  React.useEffect(load, [load]);
  useBusinessChange(['integrations'], load);
  if (!list)
    return <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />;
  return (
    <div className="space-y-4">
      <div className="flex gap-1.5" role="group" aria-label="Which enquiries">
        {[true, false].map((x) => (
          <Button
            key={String(x)}
            size="sm"
            variant={open === x ? 'primary' : 'secondary'}
            aria-pressed={open === x}
            onClick={() => setOpen(x)}
          >
            {x ? `To answer (${list.open})` : 'All'}
          </Button>
        ))}
      </div>
      {list.answers.length ? (
        <ul className="space-y-3" data-testid="enquiry-list">
          {list.answers.map((a) => (
            <li
              key={a.id}
              className={cn(box, a.id === lit && 'border-accent ring-2 ring-accent/30')}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-label font-semibold text-text">{a.name}</span>
                <Badge>{a.formName}</Badge>
                <span className="text-meta text-text-subtle">{when(a.at)}</span>
                {a.offers ? <Badge tone="success">Wants offers</Badge> : null}
              </div>
              <p className="mt-1 flex flex-wrap gap-x-4 text-label">
                {a.email ? (
                  <a className="text-accent hover:underline" href={`mailto:${a.email}`}>
                    {a.email}
                  </a>
                ) : null}
                {a.phone ? (
                  <a
                    className="text-accent hover:underline"
                    href={`tel:${a.phone.replace(/[^+\d]/g, '')}`}
                  >
                    {a.phone}
                  </a>
                ) : null}
              </p>
              {a.answers.length ? (
                <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(8rem,auto)_1fr]">
                  {a.answers.map((x, i) => (
                    <React.Fragment key={i}>
                      <dt className="text-meta text-text-subtle">{x.label}</dt>
                      <dd className="whitespace-pre-wrap text-label text-text">{x.value}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              ) : null}
              {a.guess ? (
                <p className="mt-2 text-meta text-text-subtle">
                  You know this email or phone already. Nobody checked that it is really them.
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {a.done ? (
                  <span className="text-meta text-text-subtle">
                    Answered by {a.done.byName}, {when(a.done.at)}
                  </span>
                ) : null}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void api
                      .done(a.id, !a.done)
                      .then(load, (e) => toast({ title: shopError(e), tone: 'danger' }))
                  }
                >
                  {a.done ? 'Open again' : 'Mark as answered'}
                </Button>
                {a.contactId && onOpenCrmContact ? (
                  <Button size="sm" variant="ghost" onClick={() => onOpenCrmContact(a.contactId!)}>
                    Open in the CRM
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <StateView
          state="empty"
          title={open ? 'Nothing to answer' : 'No enquiries yet'}
          description={
            home.forms.length
              ? 'What people send with your forms appears here.'
              : 'Make a form for your website: what people send appears here and in the CRM.'
          }
          action={home.forms.length ? undefined : <Button onClick={onForms}>Go to Forms</Button>}
        />
      )}
    </div>
  );
}

// ─── forms ────────────────────────────────────────────────────────────────

function Forms({ api, home, onHome }: Part) {
  const [editing, setEditing] = React.useState<EnquiryForm | 'new' | null>(null);
  const [code, setCode] = React.useState<EnquiryForm | null>(null);
  const run = useDo(onHome);
  const copy = useCopy();
  const { maxForms } = home.limits;
  const full = maxForms !== null && home.forms.length >= maxForms;
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-label text-text-muted">
          A form for your website or as a link. Every enquiry becomes a contact in the CRM, and
          nobody is added twice.
          {full ? ` All ${maxForms} forms of your workspace are used.` : ''}
        </p>
        {home.canManage ? (
          <Button disabled={full} onClick={() => setEditing('new')}>
            <Plus /> New form
          </Button>
        ) : null}
      </div>
      <ul className="space-y-3" data-testid="form-list">
        {home.forms.map((f) => (
          <li key={f.id} className={box}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-label font-semibold text-text">{f.name}</span>
              <Badge tone={f.on ? 'success' : 'neutral'}>{f.on ? 'Open' : 'Closed'}</Badge>
              <span className="text-meta text-text-subtle">
                {f.answers === 1 ? '1 enquiry' : `${f.answers} enquiries`}
              </span>
            </div>
            <a
              href={f.url}
              target="_blank"
              rel="noreferrer"
              className="block truncate text-label text-accent hover:underline"
            >
              {f.url.replace(/^https?:\/\//, '')}
            </a>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => copy(f.url, 'Link copied')}>
                <Copy /> Copy link
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setCode(f)}>
                Put on your website
              </Button>
              {home.canManage ? (
                <>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(f)}>
                    Edit
                  </Button>
                  <SureButton
                    sure="Delete for good?"
                    onSure={() => run(() => api.removeForm(f.id), 'Form deleted')}
                  >
                    Delete
                  </SureButton>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {!home.forms.length ? (
        <StateView
          state="empty"
          title="No forms yet"
          description={
            home.canManage
              ? 'Start with a name, an email and one question.'
              : 'A Business manager can make one.'
          }
        />
      ) : null}
      {code ? (
        <EmbedDialog
          title={code.name}
          code={code.embed}
          domains={code.domains}
          onClose={() => setCode(null)}
        />
      ) : null}
      {editing ? (
        <FormDialog
          api={api}
          home={home}
          form={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={(h) => (onHome(h), setEditing(null))}
        />
      ) : null}
    </div>
  );
}

function EmbedDialog({
  title,
  code,
  domains,
  onClose,
}: {
  title: string;
  code: string;
  domains: string[];
  onClose: () => void;
}) {
  const copy = useCopy();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`Put “${title}” on your website`}
        description="Paste this where it should appear."
      >
        <pre className="overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface-sunken p-3 text-meta text-text">
          {code}
        </pre>
        <p className="mt-3 text-label text-text-muted">
          {domains.length
            ? `It shows on ${domains.join(', ')}, and nowhere else.`
            : 'Add your website to it first (Edit, Websites). Until then other sites can’t show it.'}
        </p>
        <Button className="mt-3" onClick={() => copy(code)}>
          <Copy /> Copy
        </Button>
      </DialogContent>
    </Dialog>
  );
}

const lines = (s: string) =>
  s
    .split(/[\n,]/)
    .map((x) => x.trim())
    .filter(Boolean);
const ASK: Record<AskFor, string> = {
  no: 'Don’t ask',
  optional: 'Ask, may stay empty',
  required: 'Must be filled in',
};

function FormDialog({
  api,
  home,
  form,
  onClose,
  onDone,
}: {
  api: IntegrationsApi;
  home: IntegrationsHome;
  form: EnquiryForm | null;
  onClose: () => void;
  onDone: (h: IntegrationsHome) => void;
}) {
  const [f, setF] = React.useState(() =>
    form
      ? { ...form }
      : EnquiryFormSchema.parse({
          name: 'Website',
          fields: [{ id: newId(), label: 'How can we help?', kind: 'long', required: true }],
        }),
  );
  const [sites, setSites] = React.useState(f.domains.join('\n'));
  // Typed as text, so a new line can be started.
  const [options, setOptions] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(f.fields.map((x) => [x.id, x.options.join('\n')])),
  );
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const field = (id: string, p: Partial<FormField>) =>
    set({ fields: f.fields.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const save = async () => {
    const ok = EnquiryFormSchema.safeParse({
      ...f,
      domains: lines(sites),
      fields: f.fields.map((x) => ({
        ...x,
        options: x.kind === 'choice' ? lines(options[x.id] ?? '') : [],
      })),
    });
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      onDone(await api.saveForm(form?.id ?? null, ok.data));
    } catch (e) {
      setError(shopError(e));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={form ? 'Edit form' : 'New form'}
        description="The name is always asked for."
        className="max-h-[92dvh] w-[min(720px,calc(100vw-2rem))]"
      >
        <div className="space-y-4" data-testid="form-dialog">
          <Toggle label="Open for everybody" checked={f.on} onChange={(on) => set({ on })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name for your team" htmlFor="e-name">
              <Input id="e-name" value={f.name} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field label="Title on the page" htmlFor="e-title">
              <Input
                id="e-title"
                value={f.title}
                onChange={(e) => set({ title: e.target.value })}
              />
            </Field>
          </div>
          <Field label="A few words above the form" htmlFor="e-intro" hint="Optional">
            <Textarea
              id="e-intro"
              rows={2}
              maxLength={500}
              value={f.intro}
              onChange={(e) => set({ intro: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['email', 'phone'] as const).map((k) => (
              <Field key={k} label={k === 'email' ? 'Email' : 'Phone'} htmlFor={`e-${k}`}>
                <select
                  id={`e-${k}`}
                  className={selectClass}
                  value={f[k]}
                  onChange={(e) => set({ [k]: e.target.value as AskFor })}
                >
                  {ASK_FOR.map((a) => (
                    <option key={a} value={a}>
                      {ASK[a]}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-label font-semibold text-text">Your questions</h3>
              <Button
                size="sm"
                variant="secondary"
                disabled={f.fields.length >= 15}
                onClick={() =>
                  set({
                    fields: [
                      ...f.fields,
                      { id: newId(), label: '', kind: 'text', required: false, options: [] },
                    ],
                  })
                }
              >
                <Plus /> Question
              </Button>
            </div>
            {f.fields.map((x) => (
              <div key={x.id} className="space-y-3 rounded-lg border border-border p-3">
                <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto]">
                  <Field label="Question" htmlFor={`x-${x.id}`}>
                    <Input
                      id={`x-${x.id}`}
                      maxLength={120}
                      value={x.label}
                      onChange={(e) => field(x.id, { label: e.target.value })}
                    />
                  </Field>
                  <Field label="Answer" htmlFor={`k-${x.id}`}>
                    <select
                      id={`k-${x.id}`}
                      className={selectClass}
                      value={x.kind}
                      onChange={(e) => field(x.id, { kind: e.target.value as FormField['kind'] })}
                    >
                      {FORM_FIELD_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {FORM_FIELD_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="self-end"
                    aria-label={`Remove ${x.label || 'this question'}`}
                    onClick={() => set({ fields: f.fields.filter((y) => y.id !== x.id) })}
                  >
                    <X />
                  </Button>
                </div>
                {x.kind === 'choice' ? (
                  <Field label="Answers to choose from, one per line" htmlFor={`o-${x.id}`}>
                    <Textarea
                      id={`o-${x.id}`}
                      rows={3}
                      value={options[x.id] ?? ''}
                      onChange={(e) => setOptions({ ...options, [x.id]: e.target.value })}
                    />
                  </Field>
                ) : null}
                <label className="flex items-center gap-2 text-label text-text">
                  <input
                    type="checkbox"
                    className={check}
                    checked={x.required}
                    onChange={(e) => field(x.id, { required: e.target.checked })}
                  />
                  Must be answered
                </label>
              </div>
            ))}
          </div>
          <Field
            label="Box to tick for news and offers by email"
            htmlFor="e-offers"
            hint="Empty for none. It is never ticked beforehand, and only a tick counts as a yes."
          >
            <Input
              id="e-offers"
              maxLength={200}
              placeholder="Yes, send me news and offers by email"
              value={f.offers}
              onChange={(e) => set({ offers: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Thank you message" htmlFor="e-thanks">
              <Input
                id="e-thanks"
                maxLength={500}
                value={f.thanks}
                onChange={(e) => set({ thanks: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Button" htmlFor="e-button">
                <Input
                  id="e-button"
                  maxLength={40}
                  value={f.button}
                  onChange={(e) => set({ button: e.target.value })}
                />
              </Field>
              <Colour value={f.color} onChange={(color) => set({ color })} />
            </div>
            <Field label="New contacts go to" htmlFor="e-owner" hint="They get the notification.">
              <select
                id="e-owner"
                className={selectClass}
                value={f.ownerId ?? ''}
                onChange={(e) => set({ ownerId: e.target.value || null })}
              >
                <option value="">Everybody with Integrations</option>
                {home.people.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tag for new contacts" htmlFor="e-tag" hint="Optional">
              <Input
                id="e-tag"
                maxLength={40}
                value={f.tag}
                onChange={(e) => set({ tag: e.target.value })}
              />
            </Field>
          </div>
          <Sites value={sites} onChange={setSites} />
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Not now
            </Button>
            <Button disabled={busy} onClick={() => void save()}>
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const Colour = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <Field label="Colour" htmlFor="e-color">
    <input
      id="e-color"
      type="color"
      className="h-10 w-full cursor-pointer rounded-lg border border-border bg-surface p-1"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </Field>
);
const Sites = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <Field
    label="Websites that may show it inside their page"
    htmlFor="e-sites"
    hint="One per line, like example.com. The link works everywhere."
  >
    <Textarea id="e-sites" rows={2} value={value} onChange={(e) => onChange(e.target.value)} />
  </Field>
);

// ─── keys ─────────────────────────────────────────────────────────────────

function Keys({ api, home, onHome }: Part) {
  const [adding, setAdding] = React.useState(false);
  const [fresh, setFresh] = React.useState<string | null>(null);
  const run = useDo(onHome);
  const copy = useCopy();
  const max = home.limits.maxApiKeys;
  const full = max !== null && home.keys.length >= max;
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-label text-text-muted">
          A key lets another system read or add records of your Business. Whoever has it can use it,
          so treat it like a password and give it only what it needs.
          {full ? ` All ${max} keys of your workspace are used.` : ''}
        </p>
        <Button disabled={full || !home.scopes.length} onClick={() => setAdding(true)}>
          <Plus /> New key
        </Button>
      </div>
      <ul className="space-y-3" data-testid="key-list">
        {home.keys.map((k) => {
          const over = !!k.endsAt && new Date(k.endsAt) <= new Date();
          return (
            <li key={k.id} className={cn(box, 'flex flex-wrap items-center gap-3')}>
              <KeyRound className="size-5 text-text-subtle" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-label font-semibold text-text">
                  {k.name}
                  <span className="font-mono text-meta font-normal text-text-subtle">
                    {k.prefix}…
                  </span>
                  {over ? <Badge tone="danger">Ended</Badge> : null}
                </p>
                <p className="text-meta text-text-subtle">
                  {k.scopes.map((s) => API_SCOPES[s].label).join(', ')}
                </p>
                <p className="text-meta text-text-subtle">
                  Made by {k.byName},{' '}
                  {k.lastUsedAt ? `last used ${when(k.lastUsedAt)}` : 'never used'}
                  {k.endsAt && !over ? `, ends ${when(k.endsAt)}` : ''}
                </p>
              </div>
              <SureButton
                sure="Stop it now?"
                onSure={() => run(() => api.removeKey(k.id), 'The key does not work any more')}
              >
                Remove
              </SureButton>
            </li>
          );
        })}
      </ul>
      {!home.keys.length ? (
        <StateView
          state="empty"
          title="No keys yet"
          description="Only needed to connect another system."
        />
      ) : null}
      <section className={box}>
        <h2 className="text-label font-semibold text-text">For the developer</h2>
        <p className="mt-1 text-label text-text-muted">
          Address: <code className="break-all text-text">{home.apiUrl}</code>
          <br />
          Every request sends the key as{' '}
          <code className="text-text">Authorization: Bearer scb_…</code>. Up to {API_PER_MINUTE}{' '}
          requests a minute. Lists take <code>limit</code>, <code>since</code> and{' '}
          <code>cursor</code>.
        </p>
        <table className="mt-3 w-full text-start text-meta">
          <tbody className="[&_td]:py-1 [&_td]:pe-3">
            {(
              [
                ['GET /me', 'Which key this is'],
                ['GET /contacts', 'Contacts, also by email or phone'],
                ['POST /contacts', 'Add one, or complete the one with this email or phone'],
                ['PATCH /contacts/{id}', 'Change one'],
                ['GET /deals', 'Deals with their stage'],
                ['GET /products', 'Products and services with stock'],
                ['GET /orders', 'Orders with lines and payment'],
                ['GET /bookings', 'Bookings'],
                ['GET /tickets', 'Tickets with their status'],
              ] as const
            ).map(([a, b]) => (
              <tr key={a}>
                <td className="whitespace-nowrap font-mono text-text">{a}</td>
                <td className="text-text-muted">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Button
          size="sm"
          variant="secondary"
          className="mt-3"
          onClick={() =>
            copy(`curl -H "Authorization: Bearer YOUR_KEY" "${home.apiUrl}/contacts?limit=10"`)
          }
        >
          <Copy /> Copy an example
        </Button>
      </section>
      {adding ? (
        <KeyDialog
          home={home}
          onClose={() => setAdding(false)}
          onGo={async (b) => {
            const r = await api.addKey(b);
            onHome(r.home);
            setAdding(false);
            setFresh(r.key);
          }}
        />
      ) : null}
      {fresh ? (
        <Dialog open onOpenChange={(o) => !o && setFresh(null)}>
          <DialogContent
            title="Your new key"
            description="Copy it now. It is shown only this one time."
          >
            <code
              data-testid="new-key"
              className="block break-all rounded-lg bg-surface-sunken p-3 text-label text-text"
            >
              {fresh}
            </code>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => copy(fresh)}>
                <Copy /> Copy
              </Button>
              <Button onClick={() => setFresh(null)}>I have it</Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** Boxes to tick; what the workspace has not is not offered. */
function Choices<T extends string>({
  label,
  all,
  name,
  value,
  onChange,
}: {
  label: string;
  all: T[];
  name: (x: T) => string;
  value: T[];
  onChange: (v: T[]) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-label text-text">{label}</legend>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {all.map((x) => (
          <label key={x} className="flex items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              className={check}
              checked={value.includes(x)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, x] : value.filter((y) => y !== x))
              }
            />
            {name(x)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function KeyDialog({
  home,
  onClose,
  onGo,
}: {
  home: IntegrationsHome;
  onClose: () => void;
  onGo: (b: { name: string; scopes: ApiScope[]; days: number | null }) => Promise<void>;
}) {
  const [name, setName] = React.useState('');
  const [scopes, setScopes] = React.useState<ApiScope[]>([]);
  const [days, setDays] = React.useState('365');
  return (
    <Ask
      title="New key"
      description="For one system. Make another one for the next."
      button="Make the key"
      onClose={onClose}
      onGo={async () => {
        const ok = ApiKeyInputSchema.safeParse({ name, scopes, days: Number(days) || null });
        if (!ok.success) throw new Problem(ok.error.issues[0]!.message);
        await onGo(ok.data);
      }}
    >
      <Field label="What is it for" htmlFor="k-name">
        <Input
          id="k-name"
          maxLength={80}
          placeholder="Accounting"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Choices
        label="It may"
        all={home.scopes}
        name={(s) => API_SCOPES[s].label}
        value={scopes}
        onChange={setScopes}
      />
      <Field label="It ends after" htmlFor="k-days">
        <select
          id="k-days"
          className={selectClass}
          value={days}
          onChange={(e) => setDays(e.target.value)}
        >
          <option value="30">30 days</option>
          <option value="90">90 days</option>
          <option value="365">A year</option>
          <option value="">Never, until you remove it</option>
        </select>
      </Field>
    </Ask>
  );
}

// ─── events ───────────────────────────────────────────────────────────────

function Events({ api, home, onHome }: Part) {
  const [editing, setEditing] = React.useState<BusinessHook | 'new' | null>(null);
  const [seeing, setSeeing] = React.useState<BusinessHook | null>(null);
  const run = useDo(onHome);
  const copy = useCopy();
  const max = home.limits.maxHooks;
  const full = max !== null && home.hooks.length >= max;
  if (!home.webhooks)
    return (
      <StateView
        state="empty"
        title="Sending events is switched off"
        description="SampConnect switched this off for your workspace. Ask SampConnect to change it."
      />
    );
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-label text-text-muted">
          When something happens here, your other system hears of it at once. Every message is
          signed, so it can check that it comes from SampConnect.
          {full ? ` All ${max} addresses of your workspace are used.` : ''}
        </p>
        <Button disabled={full} onClick={() => setEditing('new')}>
          <Plus /> New address
        </Button>
      </div>
      <ul className="space-y-3" data-testid="hook-list">
        {home.hooks.map((h) => (
          <li key={h.id} className={box}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-label font-semibold text-text">{h.name}</span>
              <Badge
                tone={h.stopped ? 'danger' : !h.on ? 'neutral' : h.problem ? 'warning' : 'success'}
              >
                {h.stopped
                  ? 'Switched off, nothing arrived for days'
                  : !h.on
                    ? 'Off'
                    : h.problem
                      ? 'Has a problem'
                      : 'On'}
              </Badge>
            </div>
            <p className="truncate text-label text-text-muted">{h.url}</p>
            <p className="text-meta text-text-subtle">
              {h.events.map((e) => HOOK_EVENTS[e].label).join(', ')}
            </p>
            {h.problem ? (
              <p className="mt-1 text-label text-danger">Last try: {h.problem}</p>
            ) : h.lastOkAt ? (
              <p className="mt-1 text-meta text-text-subtle">Arrived last {when(h.lastOkAt)}</p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setSeeing(h)}>
                What was sent
              </Button>
              {h.secret ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => copy(h.secret!, 'Secret copied')}
                >
                  <Copy /> Signing secret
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={() => setEditing(h)}>
                Edit
              </Button>
              <SureButton
                sure="Delete for good?"
                onSure={() => run(() => api.removeHook(h.id), 'Address deleted')}
              >
                Delete
              </SureButton>
            </div>
          </li>
        ))}
      </ul>
      {!home.hooks.length ? (
        <StateView
          state="empty"
          title="No addresses yet"
          description="Your developer gives you the address of the other system."
        />
      ) : null}
      {editing ? (
        <HookDialog
          home={home}
          hook={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onGo={async (b) => {
            onHome(await api.saveHook(editing === 'new' ? null : editing.id, b));
            setEditing(null);
          }}
        />
      ) : null}
      {seeing ? <Deliveries api={api} hook={seeing} onClose={() => setSeeing(null)} /> : null}
    </div>
  );
}

function HookDialog({
  home,
  hook,
  onClose,
  onGo,
}: {
  home: IntegrationsHome;
  hook: BusinessHook | null;
  onClose: () => void;
  onGo: (b: { name: string; url: string; events: HookEvent[]; on: boolean }) => Promise<void>;
}) {
  const [name, setName] = React.useState(hook?.name ?? '');
  const [url, setUrl] = React.useState(hook?.url ?? '');
  const [events, setEvents] = React.useState<HookEvent[]>(hook?.events ?? []);
  const [on, setOn] = React.useState(hook?.on ?? true);
  return (
    <Ask
      title={hook ? 'Edit address' : 'New address'}
      description="It gets the records of these events, with names and addresses of customers. Use only a system you trust."
      button="Save"
      onClose={onClose}
      onGo={async () => {
        const ok = HookInputSchema.safeParse({ name, url: url.trim(), events, on });
        if (!ok.success) throw new Problem(ok.error.issues[0]!.message);
        await onGo(ok.data);
      }}
    >
      <Toggle label="On" checked={on} onChange={setOn} />
      <Field label="Name" htmlFor="h-name">
        <Input id="h-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Address" htmlFor="h-url">
        <Input
          id="h-url"
          inputMode="url"
          placeholder="https://…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </Field>
      <Choices
        label="Send when"
        all={home.events}
        name={(e) => HOOK_EVENTS[e].label}
        value={events}
        onChange={setEvents}
      />
    </Ask>
  );
}

function Deliveries({
  api,
  hook,
  onClose,
}: {
  api: IntegrationsApi;
  hook: BusinessHook;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [list, setList] = React.useState<HookDelivery[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const show = React.useCallback(
    (p: Promise<{ deliveries: HookDelivery[] }>) => {
      setBusy(true);
      void p
        .then(
          (r) => setList(r.deliveries),
          (e) => toast({ title: shopError(e), tone: 'danger' }),
        )
        .finally(() => setBusy(false));
    },
    [toast],
  );
  React.useEffect(() => show(api.deliveries(hook.id)), [api, hook.id, show]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`Sent to ${hook.name}`}
        description="The last 50. After a month they are deleted."
        className="max-h-[92dvh] w-[min(640px,calc(100vw-2rem))]"
      >
        <Button size="sm" disabled={busy} onClick={() => show(api.test(hook.id))}>
          <RefreshCw /> Send a test
        </Button>
        {!list ? (
          <StateView state="loading" />
        ) : list.length ? (
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
            {list.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-label text-text">
                    {d.event === 'test' ? 'Test' : HOOK_EVENTS[d.event].label}
                  </span>
                  <span className="block text-meta text-text-subtle">
                    {when(d.at)}
                    {d.problem ? `, ${d.problem}` : ''}
                    {d.nextAt && d.tries ? `, next try ${when(d.nextAt)}` : ''}
                  </span>
                </span>
                <Badge
                  tone={
                    d.state === 'sent' ? 'success' : d.state === 'failed' ? 'danger' : 'warning'
                  }
                >
                  {d.state === 'sent' ? (
                    <>
                      <Check className="size-3" /> Arrived
                    </>
                  ) : d.state === 'failed' ? (
                    'Given up'
                  ) : (
                    'Waiting'
                  )}
                </Badge>
                {d.state === 'failed' && d.event !== 'test' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => show(api.again(hook.id, d.id))}
                  >
                    Send again
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-label text-text-muted">Nothing was sent yet.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── the links page ───────────────────────────────────────────────────────

function LinksForm({ api, home, onHome }: Part) {
  const { toast } = useToast();
  const [p, setP] = React.useState(home.page);
  const [sites, setSites] = React.useState(home.page.domains.join('\n'));
  const [error, setError] = React.useState<string | null>(null);
  const [code, setCode] = React.useState(false);
  const copy = useCopy();
  const set = (x: Partial<typeof p>) => setP((y) => ({ ...y, ...x }));
  const save = async () => {
    const ok = LinksPageSchema.safeParse({ ...p, domains: lines(sites) });
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setError(null);
    try {
      const h = await api.savePage(ok.data);
      onHome(h);
      setP(h.page);
      toast({ title: 'Saved', tone: 'success' });
    } catch (e) {
      setError(shopError(e));
    }
  };
  return (
    <div className="space-y-5" data-testid="links-form">
      <section className={box}>
        <h2 className="text-label font-semibold text-text">What is open now</h2>
        {home.links.length ? (
          <ul className="mt-2 divide-y divide-border">
            {home.links.map((l) => (
              <li key={l.url} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-label text-text">{l.label}</span>
                  <span className="block truncate text-meta text-text-subtle">
                    {l.url.replace(/^https?:\/\//, '')}
                  </span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => copy(l.url, 'Link copied')}>
                  <Copy /> Copy
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-label text-text-muted">
            Nothing yet. Your shop, bookings, chat, points and forms appear here once they are on.
          </p>
        )}
      </section>
      <section className={cn(box, 'space-y-4')}>
        <Toggle
          label="One page with all of them"
          hint="For your social media profile, a sign or a corner of your website. It always shows what is open now."
          checked={p.on}
          onChange={(on) => set({ on })}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Address" htmlFor="p-slug" hint={p.url.replace(/^https?:\/\//, '')}>
            <Input id="p-slug" value={p.slug} onChange={(e) => set({ slug: e.target.value })} />
          </Field>
          <Field label="Title" htmlFor="p-title" hint="Empty for the name of your business">
            <Input
              id="p-title"
              maxLength={120}
              value={p.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
        </div>
        <Field label="A few words" htmlFor="p-text" hint="Optional">
          <Textarea
            id="p-text"
            rows={2}
            maxLength={500}
            value={p.text}
            onChange={(e) => set({ text: e.target.value })}
          />
        </Field>
        <div className="w-28">
          <Colour value={p.color} onChange={(color) => set({ color })} />
        </div>
        <Sites value={sites} onChange={setSites} />
        {error ? (
          <p role="alert" className="text-label text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void save()}>Save</Button>
          {home.page.on ? (
            <>
              <Button asChild variant="secondary">
                <a href={home.page.url} target="_blank" rel="noreferrer">
                  Open it
                </a>
              </Button>
              <Button variant="secondary" onClick={() => copy(home.page.url, 'Link copied')}>
                <Copy /> Copy link
              </Button>
              <Button variant="secondary" onClick={() => setCode(true)}>
                Put on your website
              </Button>
            </>
          ) : null}
        </div>
      </section>
      {code ? (
        <EmbedDialog
          title="Links page"
          code={home.page.embed}
          domains={home.page.domains}
          onClose={() => setCode(false)}
        />
      ) : null}
    </div>
  );
}
