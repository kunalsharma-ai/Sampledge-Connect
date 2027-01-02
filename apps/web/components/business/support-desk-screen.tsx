'use client';
import * as React from 'react';
import { ArrowLeft, BookOpen, Copy, ExternalLink, LifeBuoy, Plus, Search } from 'lucide-react';
import {
  HELP_KINDS,
  HELP_KIND_LABELS,
  HelpArticleSchema,
  SupportSettingsSchema,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABELS,
  TICKET_SOURCE_LABELS,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  TICKET_VIEWS,
  TICKET_VIEW_LABELS,
  TicketEscalateSchema,
  TicketInputSchema,
  TicketReplySchema,
  type HelpArticle,
  type HelpKind,
  type SupportHome,
  type Ticket,
  type TicketList,
  type TicketPatch,
  type TicketPriority,
  type TicketRow,
  type TicketStatus,
  type TicketView,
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
import { HelpText, Linked } from '@/components/enquiry/help-text';
import { FilePicker, TicketFiles, useTicketFiles } from '@/components/enquiry/ticket-files';
import { useBusinessChange } from '@/lib/business';
import { Problem, shopError } from '@/lib/shop';
import { useTicketsApi, type TicketsApi } from '@/lib/tickets';
import { Toggle } from './loyalty-setup';
import { selectClass } from './select-class';
import { Ask, CustomerPicker, SureButton } from './shop-parts';

type Tab = 'tickets' | 'help' | 'setup';
const TABS: Record<Tab, string> = { tickets: 'Tickets', help: 'Help articles', setup: 'Settings' };
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const box = 'rounded-xl border border-border bg-surface';
const STATUS_TONE = {
  new: 'accent',
  open: 'accent',
  waiting: 'warning',
  solved: 'success',
  closed: 'neutral',
} as const satisfies Record<TicketStatus, string>;
const dueText = (t: TicketRow) => {
  if (t.status === 'solved' || t.status === 'closed' || t.status === 'waiting') return null;
  const at = t.replyDueAt && t.replyDueAt < t.dueAt ? t.replyDueAt : t.dueAt;
  const h = Math.round((new Date(at).getTime() - Date.now()) / 3_600_000);
  const n = Math.abs(h) >= 48 ? `${Math.round(Math.abs(h) / 24)} days` : `${Math.abs(h)} h`;
  const what = at === t.replyDueAt ? 'Answer' : 'Solve';
  return h < 0 || t.late ? `${what}: ${n} late` : `${what} in ${n}`;
};

/** Business → Tickets & Help (docs/support-tickets.md). */
export function SupportDeskScreen({
  focusId,
  onFocusHandled,
  onOpenCrmContact,
}: {
  /** A ticket to open, or "articles". */
  focusId?: string | null;
  onFocusHandled?: () => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const api = useTicketsApi();
  const [home, setHome] = React.useState<SupportHome | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>('tickets');
  const [ticket, setTicket] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.home().then(
      (h) => (setHome(h), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['support'], load);
  React.useEffect(() => {
    if (!focusId) return;
    if (focusId === 'articles') setTab('help');
    else {
      setTab('tickets');
      setTicket(focusId);
    }
    onFocusHandled?.();
  }, [focusId, onFocusHandled]);
  const tabs = (Object.keys(TABS) as Tab[]).filter((t) => home?.canManage || t !== 'setup');
  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Tickets & Help"
      data-testid="support-desk-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,var(--sec-from),var(--sec-via))] text-white shadow-sm">
          <LifeBuoy className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-h3 text-text">Tickets & Help</h1>
          <p className="text-meta text-text-subtle">
            Questions that need work until they are solved, and answers customers find themselves
          </p>
        </div>
        {home?.settings.on ? (
          <Button asChild size="sm" variant="secondary">
            <a href={home.url} target="_blank" rel="noreferrer">
              <ExternalLink /> Support page
            </a>
          </Button>
        ) : null}
      </header>
      {!home ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : (
        <>
          <div
            className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2 md:px-6"
            role="tablist"
            aria-label="Tickets & Help"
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
              </button>
            ))}
          </div>
          {tab === 'tickets' ? (
            <Tickets
              api={api}
              home={home}
              open={ticket}
              onOpen={setTicket}
              onOpenCrmContact={onOpenCrmContact}
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
              <div className="mx-auto max-w-4xl">
                {tab === 'help' ? (
                  <Help api={api} home={home} onChanged={load} />
                ) : (
                  <Setup api={api} home={home} onHome={setHome} />
                )}
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}

// ─── tickets ──────────────────────────────────────────────────────────────

function Tickets({
  api,
  home,
  open,
  onOpen,
  onOpenCrmContact,
}: {
  api: TicketsApi;
  home: SupportHome;
  open: string | null;
  onOpen: (id: string | null) => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const [view, setView] = React.useState<TicketView>('open');
  const [categoryId, setCategoryId] = React.useState('');
  const [q, setQ] = React.useState('');
  const [list, setList] = React.useState<TicketList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const asked = React.useRef(0);
  const load = React.useCallback(() => {
    const n = ++asked.current;
    api.list({ view, categoryId, q: q.trim() }).then(
      (l) => {
        if (n !== asked.current) return;
        setList(l);
        setError(null);
      },
      (e) => n === asked.current && setError(shopError(e)),
    );
  }, [api, view, categoryId, q]);
  React.useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);
  useBusinessChange(['support'], load);
  const more = () =>
    list?.next &&
    void api.list({ view, categoryId, q: q.trim(), from: list.next }).then(
      (l) => setList({ ...l, tickets: [...list.tickets, ...l.tickets] }),
      (e) => setError(shopError(e)),
    );
  const name = (id: string | null) => home.people.find((p) => p.userId === id)?.name;
  return (
    <div className="flex min-h-0 flex-1">
      <section
        aria-label="Tickets"
        className={cn(
          'flex min-h-0 w-full flex-col border-border lg:w-[400px] lg:border-e',
          open && 'hidden lg:flex',
        )}
      >
        <div className="space-y-2 border-b border-border p-3">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
              <Input
                aria-label="Search tickets"
                placeholder="Number, subject or customer"
                className="ps-9"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <Button onClick={() => setAdding(true)}>
              <Plus /> New
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Which tickets">
            {TICKET_VIEWS.map((v) => {
              const n = v === 'done' || v === 'all' ? 0 : (list?.counts[v] ?? 0);
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    'h-7 rounded-full border px-2.5 text-meta',
                    view === v
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border text-text-muted',
                    v === 'late' && n && view !== v && 'border-danger/50 text-danger',
                  )}
                >
                  {TICKET_VIEW_LABELS[v]}
                  {n ? ` ${n}` : ''}
                </button>
              );
            })}
          </div>
          {home.settings.categories.length ? (
            <select
              aria-label="Category"
              className={selectClass}
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">All categories</option>
              {home.settings.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {!list ? (
            <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
          ) : list.tickets.length ? (
            <ul className="divide-y divide-border" data-testid="ticket-list">
              {list.tickets.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-current={open === t.id}
                    onClick={() => onOpen(t.id)}
                    className={cn(
                      'w-full px-4 py-3 text-start hover:bg-surface-raised',
                      open === t.id && 'bg-accent-soft',
                    )}
                  >
                    <span className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-label font-semibold text-text">
                        {t.subject}
                      </span>
                      <span className="text-meta text-text-subtle">#{t.number}</span>
                    </span>
                    <span className="block truncate text-meta text-text-muted">
                      {t.customer.name}, {name(t.assigneeId) ?? 'nobody has it'}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge tone={STATUS_TONE[t.status]}>{TICKET_STATUS_LABELS[t.status]}</Badge>
                      {t.priority === 'high' || t.priority === 'urgent' ? (
                        <Badge tone="danger">{TICKET_PRIORITY_LABELS[t.priority]}</Badge>
                      ) : null}
                      {t.escalated ? <Badge tone="warning">Escalated</Badge> : null}
                      <span
                        className={cn('text-meta', t.late ? 'text-danger' : 'text-text-subtle')}
                      >
                        {dueText(t)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
              {list.next ? (
                <li className="p-3 text-center">
                  <Button size="sm" variant="secondary" onClick={more}>
                    Show more
                  </Button>
                </li>
              ) : null}
            </ul>
          ) : (
            <StateView
              state="empty"
              title={q ? 'Nothing found' : 'No tickets here'}
              description={
                home.settings.on
                  ? 'Questions from your support page appear here.'
                  : 'Make one yourself, or open your support page in Settings.'
              }
            />
          )}
        </div>
      </section>
      <section className={cn('min-h-0 min-w-0 flex-1', !open && 'hidden lg:block')}>
        {open ? (
          <TicketView
            key={open}
            id={open}
            api={api}
            home={home}
            onOpen={onOpen}
            onOpenCrmContact={onOpenCrmContact}
          />
        ) : (
          <div className="grid h-full place-items-center">
            <StateView
              state="empty"
              title="Choose a ticket"
              description="What is due first stands on top."
            />
          </div>
        )}
      </section>
      {adding ? (
        <NewTicket
          api={api}
          home={home}
          onClose={() => setAdding(false)}
          onDone={(t) => {
            setAdding(false);
            load();
            onOpen(t.id);
          }}
        />
      ) : null}
    </div>
  );
}

function TicketView({
  id,
  api,
  home,
  onOpen,
  onOpenCrmContact,
}: {
  id: string;
  api: TicketsApi;
  home: SupportHome;
  onOpen: (id: string | null) => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [t, setT] = React.useState<Ticket | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [kind, setKind] = React.useState<'reply' | 'note'>('reply');
  const [text, setText] = React.useState('');
  const [bad, setBad] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [escalating, setEscalating] = React.useState(false);
  const key = React.useRef('');
  const end = React.useRef<HTMLDivElement>(null);
  const files = useTicketFiles((f) => api.file(id, f), setBad, shopError);
  const load = React.useCallback(() => {
    api.ticket(id).then(
      (x) => (setT(x), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api, id]);
  React.useEffect(load, [load]);
  useBusinessChange(['support'], load);
  const count = t?.messages.length;
  React.useEffect(() => {
    // In braces: new browsers answer with a promise, which React would take for a clean-up.
    void end.current?.scrollIntoView({ block: 'end' });
  }, [count]);
  if (!t) return <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />;
  const act = async (fn: () => Promise<Ticket>) => {
    setBusy(true);
    try {
      setT(await fn());
      return true;
    } catch (e) {
      toast({ title: shopError(e), tone: 'danger' });
      load();
      return false;
    } finally {
      setBusy(false);
    }
  };
  const patch = (p: TicketPatch) => void act(() => api.patch(id, p));
  const send = async (status: 'open' | 'waiting' | 'solved') => {
    key.current ||= crypto.randomUUID();
    const ok = TicketReplySchema.safeParse({
      key: key.current,
      text,
      status,
      files: files.files.map((f) => f.id),
    });
    if (!ok.success) return setBad(ok.error.issues[0]!.message);
    setBad(null);
    if (!(await act(() => api.write(id, kind, ok.data)))) return;
    key.current = '';
    setText('');
    files.clear();
  };
  const help = home.articles.filter((a) => a.url);
  const closed = t.status === 'closed';
  return (
    <div className="flex h-full min-h-0 flex-col xl:flex-row" data-testid="ticket-view">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-start gap-2 border-b border-border px-4 py-3">
          <Button
            size="sm"
            variant="ghost"
            className="lg:hidden"
            aria-label="Back to the list"
            onClick={() => onOpen(null)}
          >
            <ArrowLeft />
          </Button>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-h3 text-text">{t.subject}</h2>
            <p className="text-meta text-text-subtle">
              #{t.number}, {TICKET_SOURCE_LABELS[t.source].toLowerCase()}, {when(t.createdAt)}
              {t.reopened
                ? `, opened again ${t.reopened === 1 ? 'once' : `${t.reopened} times`}`
                : ''}
            </p>
          </div>
          <Badge tone={STATUS_TONE[t.status]}>{TICKET_STATUS_LABELS[t.status]}</Badge>
        </div>
        <ol className="min-h-0 flex-1 space-y-3 overflow-auto p-4" data-messages>
          {t.messages.map((m) =>
            m.kind === 'event' ? (
              <li key={m.id} className="text-center text-meta text-text-subtle">
                {m.name}: {m.text}, {when(m.at)}
              </li>
            ) : (
              <li
                key={m.id}
                className={cn(
                  'max-w-[85%] rounded-xl border p-3',
                  m.kind === 'note'
                    ? 'mx-auto border-dashed border-warning/60 bg-surface'
                    : m.kind === 'team'
                      ? 'ms-auto border-accent/30 bg-accent-soft'
                      : 'border-border bg-surface',
                )}
              >
                <p className="text-meta text-text-subtle">
                  {m.kind === 'note' ? 'Note for the team, ' : ''}
                  {m.name}, {when(m.at)}
                </p>
                {m.text ? (
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-body text-text">
                    <Linked text={m.text} />
                  </p>
                ) : null}
                <TicketFiles files={m.files} />
                {m.problem ? (
                  <p className="mt-1 text-meta text-danger">
                    The customer was not told: {m.problem}. They see it on the page of the ticket.
                  </p>
                ) : null}
              </li>
            ),
          )}
          <div ref={end} />
        </ol>
        {closed ? (
          <div className="flex items-center gap-3 border-t border-border p-4">
            <p className="flex-1 text-label text-text-muted">This ticket is closed.</p>
            <Button variant="secondary" disabled={busy} onClick={() => patch({ status: 'open' })}>
              Open it again
            </Button>
          </div>
        ) : (
          <div className="space-y-2 border-t border-border p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['reply', 'note'] as const).map((k) => (
                <Button
                  key={k}
                  size="sm"
                  variant={kind === k ? 'primary' : 'ghost'}
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                >
                  {k === 'reply' ? 'Answer' : 'Note for the team'}
                </Button>
              ))}
              {kind === 'reply' && help.length ? (
                <select
                  aria-label="Add a help article"
                  className={cn(selectClass, 'ms-auto w-auto max-w-48')}
                  value=""
                  onChange={(e) => {
                    const a = help.find((x) => x.id === e.target.value);
                    if (a) setText((x) => `${x}${x && !x.endsWith('\n') ? '\n' : ''}${a.title}: ${a.url}`); // prettier-ignore
                  }}
                >
                  <option value="">Add a help article</option>
                  {help.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <Textarea
              aria-label={kind === 'reply' ? 'Answer to the customer' : 'Note for the team'}
              rows={3}
              maxLength={5000}
              placeholder={
                kind === 'reply' ? `Write to ${t.customer.name}` : 'Only your team sees this'
              }
              className={kind === 'note' ? 'border-dashed border-warning/60' : undefined}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {bad ? (
              <p role="alert" className="text-label text-danger">
                {bad}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <FilePicker state={files} className="flex-1" />
              {kind === 'note' ? (
                <Button disabled={busy || files.busy} onClick={() => void send('open')}>
                  Save the note
                </Button>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    disabled={busy || files.busy}
                    onClick={() => void send('solved')}
                  >
                    Send and solve
                  </Button>
                  <Button disabled={busy || files.busy} onClick={() => void send('waiting')}>
                    Send
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <aside className="max-h-[40%] shrink-0 space-y-4 overflow-auto border-t border-border p-4 xl:max-h-none xl:w-72 xl:border-s xl:border-t-0">
        <div>
          <p className="text-label font-semibold text-text">{t.customer.name}</p>
          <p className="break-all text-meta text-text-muted">
            {[t.customer.email, t.customer.phone].filter(Boolean).join(', ') || 'No email or phone'}
          </p>
          {t.guess ? (
            <p className="mt-1 text-meta text-text-subtle">
              You know this address already. Nobody checked that it is really them.
            </p>
          ) : null}
          {t.contactId && onOpenCrmContact ? (
            <Button
              size="sm"
              variant="secondary"
              className="mt-2"
              onClick={() => onOpenCrmContact(t.contactId!)}
            >
              Open in the CRM
            </Button>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">
          <Field label="Status" htmlFor="tk-status">
            <select
              id="tk-status"
              className={selectClass}
              disabled={busy}
              value={t.status}
              onChange={(e) => patch({ status: e.target.value as Exclude<TicketStatus, 'new'> })}
            >
              {TICKET_STATUSES.map((s) => (
                <option key={s} value={s} disabled={s === 'new'}>
                  {TICKET_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority" htmlFor="tk-priority">
            <select
              id="tk-priority"
              className={selectClass}
              disabled={busy}
              value={t.priority}
              onChange={(e) => patch({ priority: e.target.value as TicketPriority })}
            >
              {TICKET_PRIORITIES.map((s) => (
                <option key={s} value={s}>
                  {TICKET_PRIORITY_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Who has it" htmlFor="tk-who">
            <PeopleSelect
              id="tk-who"
              home={home}
              value={t.assigneeId}
              onChange={(assigneeId) => patch({ assigneeId })}
            />
          </Field>
          {home.settings.categories.length ? (
            <Field label="Category" htmlFor="tk-cat">
              <select
                id="tk-cat"
                className={selectClass}
                disabled={busy}
                value={t.categoryId ?? ''}
                onChange={(e) => patch({ categoryId: e.target.value || null })}
              >
                <option value="">None</option>
                {home.settings.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label="Solve by" htmlFor="tk-due">
            <DueInput value={t.dueAt} onChange={(dueAt) => patch({ dueAt })} />
          </Field>
        </div>
        <p className={cn('text-meta', t.late ? 'text-danger' : 'text-text-subtle')}>{dueText(t)}</p>
        <div className="flex flex-wrap gap-2">
          {t.status !== 'solved' && !closed ? (
            <Button size="sm" variant="secondary" onClick={() => setEscalating(true)}>
              Escalate
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(t.url)
                .then(() => toast({ title: 'Link for the customer copied', tone: 'success' }))
            }
          >
            <Copy /> Customer’s link
          </Button>
          {home.canManage ? (
            <SureButton
              sure="Delete with all files?"
              onSure={() =>
                void api.remove(id).then(
                  () => onOpen(null),
                  (e) => toast({ title: shopError(e), tone: 'danger' }),
                )
              }
            >
              Delete
            </SureButton>
          ) : null}
        </div>
        {t.others.length ? (
          <div>
            <h3 className="text-meta font-semibold text-text-subtle">Other tickets</h3>
            <ul>
              {t.others.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    className="text-start text-label text-accent hover:underline"
                    onClick={() => onOpen(o.id)}
                  >
                    #{o.number} {o.subject}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>
      {escalating ? (
        <Escalate
          home={home}
          onClose={() => setEscalating(false)}
          onGo={async (toId, note) => {
            const ok = TicketEscalateSchema.safeParse({ toId, note });
            if (!ok.success) throw new Problem(ok.error.issues[0]!.message);
            setT(await api.escalate(id, ok.data));
            setEscalating(false);
          }}
        />
      ) : null}
    </div>
  );
}

function PeopleSelect({
  id,
  home,
  value,
  none = 'Nobody yet',
  onChange,
}: {
  id: string;
  home: SupportHome;
  value: string | null;
  none?: string;
  onChange: (id: string | null) => void;
}) {
  return (
    <select
      id={id}
      className={selectClass}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">{none}</option>
      {home.people.map((p) => (
        <option key={p.userId} value={p.userId}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

const localTime = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
/** Saved when the field is left: typing a date passes through many wrong ones. */
function DueInput({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [v, setV] = React.useState(localTime(value));
  React.useEffect(() => setV(localTime(value)), [value]);
  return (
    <Input
      id="tk-due"
      type="datetime-local"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const d = new Date(v);
        if (Number.isNaN(d.getTime())) setV(localTime(value));
        else if (v !== localTime(value)) onChange(d.toISOString());
      }}
    />
  );
}

function Escalate({
  home,
  onClose,
  onGo,
}: {
  home: SupportHome;
  onClose: () => void;
  onGo: (toId: string, note: string) => Promise<void>;
}) {
  const [toId, setToId] = React.useState<string | null>(home.settings.lateTo);
  const [note, setNote] = React.useState('');
  return (
    <Ask
      title="Escalate this ticket"
      description="Somebody else takes it, with high priority. The customer does not see this."
      button="Escalate"
      onClose={onClose}
      onGo={() => onGo(toId ?? '', note)}
    >
      <Field label="To" htmlFor="es-to">
        <PeopleSelect id="es-to" home={home} value={toId} none="Choose" onChange={setToId} />
      </Field>
      <Field label="Why" htmlFor="es-note">
        <Textarea
          id="es-note"
          rows={3}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </Ask>
  );
}

/** Also opened from a conversation of the Business Inbox. */
export function NewTicket({
  api,
  home,
  start,
  onClose,
  onDone,
}: {
  api: TicketsApi;
  home: SupportHome;
  start?: { name: string; email: string; phone: string; conversationId: string };
  onClose: () => void;
  onDone: (t: Ticket) => void;
}) {
  const [v, setV] = React.useState({
    name: start?.name ?? '',
    email: start?.email ?? '',
    phone: start?.phone ?? '',
    subject: '',
    text: '',
    categoryId: '',
    priority: 'normal' as TicketPriority,
    assigneeId: null as string | null,
    contactId: null as string | null,
    tell: true,
  });
  const set = (x: Partial<typeof v>) => setV((y) => ({ ...y, ...x }));
  return (
    <Ask
      title="New ticket"
      description="For something that takes longer than one answer."
      button="Make the ticket"
      onClose={onClose}
      onGo={async () => {
        const ok = TicketInputSchema.safeParse({
          ...v,
          categoryId: v.categoryId || null,
          conversationId: start?.conversationId ?? null,
        });
        if (!ok.success) throw new Problem(ok.error.issues[0]!.message);
        onDone(await api.create(ok.data));
      }}
    >
      {!start ? (
        <CustomerPicker
          onPick={(c) =>
            set({
              contactId: c.id,
              name: c.name,
              email: c.emails[0] ?? '',
              phone: c.phones[0] ?? '',
            })
          }
        />
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Customer" htmlFor="nt-name">
          <Input
            id="nt-name"
            value={v.name}
            onChange={(e) => set({ name: e.target.value, contactId: null })}
          />
        </Field>
        <Field label="Email" htmlFor="nt-email">
          <Input
            id="nt-email"
            type="email"
            value={v.email}
            onChange={(e) => set({ email: e.target.value })}
          />
        </Field>
        <Field label="Phone" htmlFor="nt-phone">
          <Input
            id="nt-phone"
            type="tel"
            value={v.phone}
            onChange={(e) => set({ phone: e.target.value })}
          />
        </Field>
      </div>
      <Field label="What is it about?" htmlFor="nt-subject">
        <Input
          id="nt-subject"
          maxLength={160}
          value={v.subject}
          onChange={(e) => set({ subject: e.target.value })}
        />
      </Field>
      <Field label="The question" htmlFor="nt-text" hint="The customer sees this on their page.">
        <Textarea
          id="nt-text"
          rows={4}
          maxLength={5000}
          value={v.text}
          onChange={(e) => set({ text: e.target.value })}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Category" htmlFor="nt-cat">
          <select
            id="nt-cat"
            className={selectClass}
            value={v.categoryId}
            onChange={(e) => set({ categoryId: e.target.value })}
          >
            <option value="">None</option>
            {home.settings.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority" htmlFor="nt-pr">
          <select
            id="nt-pr"
            className={selectClass}
            value={v.priority}
            onChange={(e) => set({ priority: e.target.value as TicketPriority })}
          >
            {TICKET_PRIORITIES.map((s) => (
              <option key={s} value={s}>
                {TICKET_PRIORITY_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Who takes it" htmlFor="nt-who">
          <PeopleSelect
            id="nt-who"
            home={home}
            value={v.assigneeId}
            onChange={(assigneeId) => set({ assigneeId })}
          />
        </Field>
      </div>
      <Toggle
        label="Send the customer the link"
        hint="In their chat on SampConnect, or by email."
        checked={v.tell}
        onChange={(tell) => set({ tell })}
      />
    </Ask>
  );
}

// ─── help ─────────────────────────────────────────────────────────────────

function Help({
  api,
  home,
  onChanged,
}: {
  api: TicketsApi;
  home: SupportHome;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [q, setQ] = React.useState('');
  const [editing, setEditing] = React.useState<HelpArticle | 'new' | null>(null);
  const [reading, setReading] = React.useState<HelpArticle | null>(null);
  const full = home.maxArticles !== null && home.articles.length >= home.maxArticles;
  const rows = home.articles.filter((a) =>
    `${a.title} ${a.section} ${a.body}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-label text-text-muted">
          Answers customers find on your support page, and notes for your own team.
          {home.canManage ? '' : ' You write drafts; a manager puts them online.'}
          {full ? ` All ${home.maxArticles} articles of your workspace are used.` : ''}
        </p>
        <Button disabled={full} onClick={() => setEditing('new')}>
          <Plus /> New article
        </Button>
      </div>
      {home.articles.length > 5 ? (
        <Input
          aria-label="Search articles"
          placeholder="Search articles"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      ) : null}
      {rows.length ? (
        <ul className={cn(box, 'divide-y divide-border')} data-testid="article-list">
          {rows.map((a) => {
            const mayEdit = home.canManage || !a.live;
            const votes = a.helped + a.notHelped;
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <BookOpen className="size-4 shrink-0 text-text-subtle" />
                <button
                  type="button"
                  className="min-w-0 flex-1 text-start"
                  onClick={() => (mayEdit ? setEditing(a) : setReading(a))}
                >
                  <span className="block truncate text-label font-semibold text-text">
                    {a.title}
                  </span>
                  <span className="block text-meta text-text-subtle">
                    {[
                      HELP_KIND_LABELS[a.kind],
                      a.section,
                      a.kind === 'article' && a.live && !a.team ? `read ${a.views} times` : '',
                      votes ? `${Math.round((a.helped / votes) * 100)}% say it helped` : '',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </button>
                <Badge tone={!a.live ? 'neutral' : a.team ? 'accent' : 'success'}>
                  {!a.live ? 'Draft' : a.team ? 'For the team' : 'Online'}
                </Badge>
                {mayEdit ? (
                  <SureButton
                    sure="Delete for good?"
                    onSure={() =>
                      void api
                        .removeArticle(a.id)
                        .then(onChanged, (e) => toast({ title: shopError(e), tone: 'danger' }))
                    }
                  >
                    Delete
                  </SureButton>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <StateView
          state="empty"
          title={q ? 'Nothing found' : 'No articles yet'}
          description="Start with the question your customers ask most."
        />
      )}
      {reading ? (
        <Dialog open onOpenChange={(o) => !o && setReading(null)}>
          <DialogContent title={reading.title} className="max-h-[92dvh]">
            <HelpText body={reading.body} />
          </DialogContent>
        </Dialog>
      ) : null}
      {editing ? (
        <ArticleDialog
          api={api}
          home={home}
          article={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            onChanged();
          }}
        />
      ) : null}
    </div>
  );
}

function ArticleDialog({
  api,
  home,
  article,
  onClose,
  onDone,
}: {
  api: TicketsApi;
  home: SupportHome;
  article: HelpArticle | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [v, setV] = React.useState({
    kind: (article?.kind ?? 'article') as HelpKind,
    title: article?.title ?? '',
    body: article?.body ?? '',
    section: article?.section ?? '',
    live: article?.live ?? false,
    team: article?.team ?? false,
    until: article?.until ?? null,
  });
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [look, setLook] = React.useState(false);
  const set = (x: Partial<typeof v>) => setV((y) => ({ ...y, ...x }));
  const save = async () => {
    const ok = HelpArticleSchema.safeParse(v);
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    try {
      await api.saveArticle(article?.id ?? null, ok.data);
      onDone();
    } catch (e) {
      setError(shopError(e));
      setBusy(false);
    }
  };
  const sections = [...new Set(home.articles.map((a) => a.section).filter(Boolean))];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={article ? 'Edit' : 'New article'}
        description="Start a line with ## for a heading, with - for a list."
        className="max-h-[92dvh] w-[min(760px,calc(100vw-2rem))]"
      >
        <div className="space-y-4" data-testid="article-dialog">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Kind" htmlFor="ar-kind">
              <select
                id="ar-kind"
                className={selectClass}
                value={v.kind}
                onChange={(e) => set({ kind: e.target.value as HelpKind })}
              >
                {HELP_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {HELP_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </Field>
            {v.kind === 'notice' ? (
              <Field label="Shown until" htmlFor="ar-until" hint="Empty: until you take it off">
                <Input
                  id="ar-until"
                  type="date"
                  value={v.until ?? ''}
                  onChange={(e) => set({ until: e.target.value || null })}
                />
              </Field>
            ) : (
              <Field label="Section" htmlFor="ar-section" hint="Optional, like “Delivery”">
                <Input
                  id="ar-section"
                  list="ar-sections"
                  maxLength={60}
                  value={v.section}
                  onChange={(e) => set({ section: e.target.value })}
                />
              </Field>
            )}
            <datalist id="ar-sections">
              {sections.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <Field label={v.kind === 'question' ? 'Question' : 'Title'} htmlFor="ar-title">
            <Input
              id="ar-title"
              maxLength={160}
              value={v.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          {look ? (
            <div className={cn(box, 'min-h-48 p-4')}>
              <HelpText body={v.body} />
            </div>
          ) : (
            <Field label={v.kind === 'question' ? 'Answer' : 'Text'} htmlFor="ar-body">
              <Textarea
                id="ar-body"
                rows={12}
                maxLength={20_000}
                value={v.body}
                onChange={(e) => set({ body: e.target.value })}
              />
            </Field>
          )}
          <Button size="sm" variant="ghost" onClick={() => setLook(!look)}>
            {look ? 'Go on writing' : 'See how it looks'}
          </Button>
          <Toggle
            label="Only for the team"
            hint="How you do things. Customers never see it."
            checked={v.team}
            onChange={(team) => set({ team })}
          />
          {home.canManage ? (
            <Toggle
              label={v.team ? 'Ready' : 'Online'}
              hint={v.team ? undefined : 'Customers see it on the support page.'}
              checked={v.live}
              onChange={(live) => set({ live })}
            />
          ) : (
            <p className="text-label text-text-muted">
              It is saved as a draft. A manager is told and puts it online.
            </p>
          )}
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

// ─── settings ─────────────────────────────────────────────────────────────

function Setup({
  api,
  home,
  onHome,
}: {
  api: TicketsApi;
  home: SupportHome;
  onHome: (h: SupportHome) => void;
}) {
  const { toast } = useToast();
  const [s, setS] = React.useState(home.settings);
  const [error, setError] = React.useState<string | null>(null);
  const set = (x: Partial<typeof s>) => setS((y) => ({ ...y, ...x }));
  const cat = (id: string, x: Partial<(typeof s)['categories'][number]>) =>
    set({ categories: s.categories.map((c) => (c.id === id ? { ...c, ...x } : c)) });
  const save = async () => {
    const ok = SupportSettingsSchema.safeParse(s);
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setError(null);
    try {
      const h = await api.saveSettings(ok.data);
      onHome(h);
      setS(h.settings);
      toast({ title: 'Saved', tone: 'success' });
    } catch (e) {
      setError(shopError(e));
    }
  };
  const hours = (p: TicketPriority, k: 'reply' | 'solve') => (
    <Input
      type="number"
      min={1}
      className="w-24"
      aria-label={`${TICKET_PRIORITY_LABELS[p]}: hours to ${k === 'reply' ? 'answer' : 'solve'}`}
      value={Number.isNaN(s.due[p][k]) ? '' : s.due[p][k]}
      onChange={(e) =>
        set({ due: { ...s.due, [p]: { ...s.due[p], [k]: e.target.valueAsNumber } } })
      }
    />
  );
  return (
    <div className="space-y-5" data-testid="support-setup">
      <section className={cn(box, 'space-y-4 p-4')}>
        <Toggle
          label="Support page for customers"
          hint={home.url.replace(/^https?:\/\//, '')}
          checked={s.on}
          onChange={(on) => set({ on })}
        />
        <Toggle
          label="Customers can send questions"
          hint="Off: the page only shows your articles."
          checked={s.tickets}
          onChange={(tickets) => set({ tickets })}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Address" htmlFor="su-slug">
            <Input id="su-slug" value={s.slug} onChange={(e) => set({ slug: e.target.value })} />
          </Field>
          <Field label="Title" htmlFor="su-title">
            <Input
              id="su-title"
              maxLength={120}
              value={s.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
        </div>
        <Field label="A few words" htmlFor="su-intro" hint="Optional">
          <Textarea
            id="su-intro"
            rows={2}
            maxLength={500}
            value={s.intro}
            onChange={(e) => set({ intro: e.target.value })}
          />
        </Field>
        <Field label="Colour" htmlFor="su-color">
          <input
            id="su-color"
            type="color"
            className="h-10 w-24 cursor-pointer rounded-lg border border-border bg-surface p-1"
            value={s.color}
            onChange={(e) => set({ color: e.target.value })}
          />
        </Field>
      </section>
      <section className={cn(box, 'space-y-3 p-4')}>
        <div className="flex items-center justify-between">
          <h2 className="text-label font-semibold text-text">Categories</h2>
          <Button
            size="sm"
            variant="secondary"
            disabled={s.categories.length >= 30}
            onClick={() =>
              set({
                categories: [
                  ...s.categories,
                  { id: crypto.randomUUID().slice(0, 8), name: '', ownerId: null },
                ],
              })
            }
          >
            <Plus /> Category
          </Button>
        </div>
        {s.categories.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2">
            <div className="min-w-40 flex-1">
              <Input
                aria-label="Name of the category"
                placeholder="Delivery"
                maxLength={60}
                value={c.name}
                onChange={(e) => cat(c.id, { name: e.target.value })}
              />
            </div>
            <div className="w-52">
              <label className="sr-only" htmlFor={`co-${c.id}`}>
                New tickets go to
              </label>
              <PeopleSelect
                id={`co-${c.id}`}
                home={home}
                none="Everybody"
                value={c.ownerId}
                onChange={(ownerId) => cat(c.id, { ownerId })}
              />
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => set({ categories: s.categories.filter((x) => x.id !== c.id) })}
            >
              Remove
            </Button>
          </div>
        ))}
        {!s.categories.length ? (
          <p className="text-meta text-text-subtle">
            With a category, new tickets go straight to the right person.
          </p>
        ) : null}
      </section>
      <section className={cn(box, 'space-y-3 p-4')}>
        <h2 className="text-label font-semibold text-text">Due times, in hours</h2>
        <p className="text-meta text-text-subtle">
          Hours of the clock, nights and weekends too. While you wait for the customer, a ticket is
          never late.
        </p>
        <table className="text-label text-text">
          <thead>
            <tr className="text-start text-meta text-text-subtle">
              <th className="pe-6 text-start font-normal">Priority</th>
              <th className="pe-6 text-start font-normal">Answer within</th>
              <th className="text-start font-normal">Solve within</th>
            </tr>
          </thead>
          <tbody>
            {TICKET_PRIORITIES.map((p) => (
              <tr key={p}>
                <td className="py-1 pe-6">{TICKET_PRIORITY_LABELS[p]}</td>
                <td className="py-1 pe-6">{hours(p, 'reply')}</td>
                <td className="py-1">{hours(p, 'solve')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Tell when a ticket is late"
            htmlFor="su-late"
            hint="Next to whoever has the ticket"
          >
            <PeopleSelect
              id="su-late"
              home={home}
              none="Only whoever has it"
              value={s.lateTo}
              onChange={(lateTo) => set({ lateTo })}
            />
          </Field>
          <Field
            label="Days until a solved ticket closes"
            htmlFor="su-close"
            hint="Until then the customer can open it again"
          >
            <Input
              id="su-close"
              type="number"
              min={1}
              max={90}
              value={Number.isNaN(s.closeDays) ? '' : s.closeDays}
              onChange={(e) => set({ closeDays: e.target.valueAsNumber })}
            />
          </Field>
        </div>
      </section>
      {error ? (
        <p role="alert" className="text-label text-danger">
          {error}
        </p>
      ) : null}
      <Button onClick={() => void save()}>Save</Button>
    </div>
  );
}
