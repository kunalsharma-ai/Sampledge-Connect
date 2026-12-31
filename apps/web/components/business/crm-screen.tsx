'use client';
import * as React from 'react';
import {
  BarChart3,
  Building2,
  CopyCheck,
  Download,
  Cake,
  CalendarClock,
  Check,
  Columns3,
  Handshake,
  ListChecks,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Settings2,
  Trash2,
  UserRound,
  UsersRound,
} from 'lucide-react';
import {
  CRM_FILTER_LABELS,
  CRM_LIST_FILTERS,
  CURRENCIES,
  LEAD_SOURCE_LABELS,
  LEAD_SOURCES,
  LIFECYCLE_LABELS,
  LIFECYCLE_STAGES,
  STAGE_COLORS,
  type CrmActivity,
  type CrmContact,
  type CrmContactDetail,
  type CrmContactInput,
  type CrmContactList,
  type CrmDeal,
  type CrmFollowUps,
  type CrmListFilter,
  type CrmPersonRef,
  type LifecycleStage,
  type PipelineView,
  type StageKind,
} from '@sampledge/contracts';
import {
  Avatar,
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
  PersonLink,
} from '@sampledge/ui';
import { money, totals, useBusinessApi, useBusinessChange, type BusinessApi } from '@/lib/business';
import { ContactBookings } from './booking-parts';
import { ContactPoints } from './loyalty-parts';
import { ContactTickets } from './ticket-parts';
import { ContactOrders } from './shop-parts';
import { CrmReports, DuplicatesDialog, LostDialog } from './crm-reports';
import { avatarUrl } from '@/components/workspace/helpers';

type Tab = 'pipeline' | 'contacts' | 'companies' | 'follow-ups' | 'reports';

const FILTER_LABELS = CRM_FILTER_LABELS;

const LIFECYCLE_TONE: Record<
  LifecycleStage,
  'neutral' | 'accent' | 'success' | 'warning' | 'danger'
> = {
  lead: 'accent',
  qualified: 'warning',
  customer: 'success',
  inactive: 'neutral',
  lost: 'danger',
};

const selectCls =
  'h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
const isOverdue = (iso: string | null) => !!iso && new Date(iso).getTime() < Date.now();

/**
 * CRM & Leads (docs/business.md): a Kanban sales pipeline, leads and contacts, companies and
 * follow-ups, all real records shared by everyone with CRM. Changes from any device show live.
 */
export function CrmScreen({
  me,
  focusContactId,
  showOrders,
  showPoints,
  showBookings,
  onOpenOrder,
  onOpenBooking,
  onOpenTicket,
  onFocusHandled,
}: {
  me: string;
  /** Open this contact (e.g. from Business Inbox). */
  focusContactId?: string | null;
  showOrders?: boolean;
  showPoints?: boolean;
  showBookings?: boolean;
  onOpenOrder?: (orderId: string) => void;
  onOpenBooking?: (bookingId: string) => void;
  /** For people with Tickets & Help. */
  onOpenTicket?: (ticketId: string) => void;
  onFocusHandled?: () => void;
}) {
  const api = useBusinessApi();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<Tab>('pipeline');
  const [team, setTeam] = React.useState<CrmPersonRef[]>([]);
  const [contactId, setContactId] = React.useState<string | null>(null);
  const [dealId, setDealId] = React.useState<string | null>(null);
  const [newContact, setNewContact] = React.useState<null | 'person' | 'company'>(null);
  const [newDeal, setNewDeal] = React.useState<{ contactId?: string; stageId?: string } | null>(
    null,
  );
  const [tick, setTick] = React.useState(0);
  const refresh = React.useCallback(() => setTick((t) => t + 1), []);
  useBusinessChange(['contacts', 'deals', 'pipeline', 'activities', 'access'], refresh);

  React.useEffect(() => {
    void api.team().then(setTeam, () => undefined);
  }, [api, tick]);
  React.useEffect(() => {
    if (!focusContactId) return;
    setTab('contacts');
    setContactId(focusContactId);
    onFocusHandled?.();
  }, [focusContactId, onFocusHandled]);

  const [follow, setFollow] = React.useState<
    (CrmFollowUps & { names: Record<string, string> }) | null
  >(null);
  React.useEffect(() => {
    void api.followUps().then(setFollow, () => undefined);
  }, [api, tick]);
  const [canManage, setCanManage] = React.useState(false);
  React.useEffect(() => {
    void api.me().then(
      (m) => setCanManage(m.canManage),
      () => undefined,
    );
  }, [api]);
  const dueCount = follow ? follow.overdue.length + follow.today.length : 0;

  const tabs: {
    id: Tab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'pipeline', label: 'Pipeline', icon: Columns3 },
    { id: 'contacts', label: 'Leads & contacts', icon: UsersRound },
    { id: 'companies', label: 'Companies', icon: Building2 },
    { id: 'follow-ups', label: 'Follow-ups', icon: ListChecks, badge: dueCount },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
  ];

  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="CRM & Leads"
      data-testid="crm-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,#0f766e,#1e3a8a)] text-white shadow-sm">
          <Handshake className="size-4" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">CRM &amp; Leads</h1>
          <p className="text-meta text-text-subtle">Leads, customers and deals your team shares</p>
        </div>
        <div className="flex-1" />
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setNewContact('person')}
          data-testid="crm-new-lead"
        >
          <UserRound /> New lead
        </Button>
        <Button size="sm" onClick={() => setNewDeal({})} data-testid="crm-new-deal">
          <Plus /> New deal
        </Button>
      </header>
      <nav
        className="scrollbar-none scroll-fade-x flex gap-1 overflow-x-auto border-b border-border px-3 md:px-5"
        aria-label="CRM sections"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
            data-testid={`crm-tab-${t.id}`}
            className={cn(
              'relative flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-label transition-colors',
              tab === t.id
                ? 'border-accent text-text'
                : 'border-transparent text-text-muted hover:text-text',
            )}
          >
            <t.icon className="size-4" />
            {t.label}
            {t.badge ? (
              <span className="ms-1 rounded-full bg-danger px-1.5 text-[10px] font-bold leading-4 text-white">
                {t.badge}
              </span>
            ) : null}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'pipeline' ? (
          <PipelineBoard
            api={api}
            me={me}
            tick={tick}
            onOpenDeal={setDealId}
            onNewDeal={(stageId) => setNewDeal({ stageId })}
            onChanged={refresh}
          />
        ) : tab === 'contacts' || tab === 'companies' ? (
          <ContactList
            key={tab}
            api={api}
            companies={tab === 'companies'}
            canExport={canManage}
            onChanged={refresh}
            tick={tick}
            onOpen={setContactId}
            onNew={() => setNewContact(tab === 'companies' ? 'company' : 'person')}
          />
        ) : tab === 'reports' ? (
          <CrmReports api={api} tick={tick} />
        ) : (
          <FollowUpsView
            data={follow}
            onDone={async (a) => {
              try {
                await api.setDone(a.id, true);
                toast({ title: 'Follow-up done', tone: 'success' });
                refresh();
              } catch (e) {
                toast({ title: 'Couldn’t update', description: errText(e), tone: 'danger' });
              }
            }}
            onOpen={(a) =>
              a.dealId ? setDealId(a.dealId) : a.contactId ? setContactId(a.contactId) : null
            }
          />
        )}
      </div>

      {contactId ? (
        <ContactDrawer
          api={api}
          id={contactId}
          team={team}
          tick={tick}
          onClose={() => setContactId(null)}
          onOpenDeal={(id) => setDealId(id)}
          onOpenContact={setContactId}
          onNewDeal={(cid) => setNewDeal({ contactId: cid })}
          onOpenOrder={showOrders ? onOpenOrder : undefined}
          showPoints={showPoints}
          onOpenBooking={showBookings ? onOpenBooking : undefined}
          onOpenTicket={onOpenTicket}
          onChanged={refresh}
        />
      ) : null}
      {dealId ? (
        <DealDrawer
          api={api}
          id={dealId}
          team={team}
          tick={tick}
          onClose={() => setDealId(null)}
          onOpenContact={(id) => (setDealId(null), setContactId(id))}
          onChanged={refresh}
        />
      ) : null}
      <ContactDialog
        open={!!newContact}
        kind={newContact ?? 'person'}
        api={api}
        team={team}
        me={me}
        onClose={() => setNewContact(null)}
        onSaved={(c) => {
          setNewContact(null);
          refresh();
          setContactId(c.id);
        }}
      />
      <DealDialog
        open={!!newDeal}
        initial={newDeal ?? {}}
        api={api}
        team={team}
        me={me}
        onClose={() => setNewDeal(null)}
        onSaved={(d) => {
          setNewDeal(null);
          refresh();
          setDealId(d.id);
        }}
      />
    </main>
  );
}

// ─── pipeline ─────────────────────────────────────────────────────────────

function PipelineBoard({
  api,
  me,
  tick,
  onOpenDeal,
  onNewDeal,
  onChanged,
}: {
  api: BusinessApi;
  me: string;
  tick: number;
  onOpenDeal: (id: string) => void;
  onNewDeal: (stageId: string) => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [mine, setMine] = React.useState(false);
  const [view, setView] = React.useState<PipelineView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const [editStages, setEditStages] = React.useState(false);
  const [losing, setLosing] = React.useState<{ dealId: string; stageId: string } | null>(null);
  React.useEffect(() => {
    api
      .pipeline(mine ? { owner: 'me' } : {})
      .then((v) => (setView(v), setError(null)))
      .catch((e) => setError(errText(e)));
  }, [api, mine, tick]);

  if (!view)
    return error ? (
      <StateView state="error" description={error} className="m-8" />
    ) : (
      <StateView state="loading" title="Loading the pipeline" className="m-8" />
    );

  const move = async (dealId: string, stageId: string, lostReason?: string) => {
    const deal = view.deals.find((d) => d.id === dealId);
    if (!deal || deal.stageId === stageId) return;
    if (!lostReason && view.stages.find((s) => s.id === stageId)?.kind === 'lost')
      return setLosing({ dealId, stageId });
    // Show it at once; the server confirms and every device follows.
    setView({ ...view, deals: view.deals.map((d) => (d.id === dealId ? { ...d, stageId } : d)) });
    try {
      await api.updateDeal(dealId, { stageId, ...(lostReason ? { lostReason } : {}) });
      const stage = view.stages.find((s) => s.id === stageId);
      toast({
        title: stage?.kind === 'won' ? 'Deal won' : `Moved to ${stage?.name ?? 'stage'}`,
        tone: 'success',
      });
      onChanged();
    } catch (e) {
      toast({ title: 'Couldn’t move the deal', description: errText(e), tone: 'danger' });
      onChanged();
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-3 px-4 pt-4 md:px-6">
        <Stat label="Open pipeline" value={totals(view.openTotal)} />
        <Stat label="Won this month" value={totals(view.wonThisMonth)} tone="success" />
        <Stat
          label="Open deals"
          value={String(view.deals.filter((d) => d.status === 'open').length)}
        />
        <div className="flex-1" />
        <label className="flex items-center gap-2 text-label text-text-muted">
          <input
            type="checkbox"
            checked={mine}
            onChange={(e) => setMine(e.target.checked)}
            className="size-4 accent-[var(--color-accent)]"
          />
          Only my deals
        </label>
        {view.canEditStages ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setEditStages(true)}
            data-testid="crm-edit-stages"
          >
            <Settings2 /> Stages
          </Button>
        ) : null}
      </div>
      <div
        className="scrollbar-thin flex min-h-0 flex-1 gap-3 overflow-x-auto p-4 md:px-6"
        data-testid="crm-board"
      >
        {view.stages.map((s) => {
          const deals = view.deals.filter((d) => d.stageId === s.id);
          return (
            <section
              key={s.id}
              aria-label={`${s.name}, ${deals.length} deals`}
              data-stage={s.name}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                setOver(s.id);
              }}
              onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/deal') || dragging;
                setOver(null);
                setDragging(null);
                if (id) void move(id, s.id);
              }}
              className={cn(
                'flex w-72 shrink-0 flex-col rounded-xl border bg-surface-sunken/60 transition-colors',
                over === s.id ? 'border-accent bg-accent-soft/40' : 'border-border',
              )}
            >
              <div className="flex items-center gap-2 px-3 pb-2 pt-3">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: s.color }}
                  aria-hidden
                />
                <h2 className="truncate text-label font-semibold text-text">{s.name}</h2>
                <Badge>{s.count}</Badge>
                <div className="flex-1" />
                {s.kind === 'open' ? (
                  <button
                    type="button"
                    aria-label={`Add a deal to ${s.name}`}
                    onClick={() => onNewDeal(s.id)}
                    className="rounded p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
                  >
                    <Plus className="size-4" />
                  </button>
                ) : null}
              </div>
              <p className="px-3 pb-2 text-meta text-text-subtle">{totals(s.total)}</p>
              <ul className="flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-3">
                {deals.length === 0 ? (
                  <li className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-meta text-text-subtle">
                    {s.kind === 'open'
                      ? 'Drag a deal here'
                      : s.kind === 'won'
                        ? 'Won deals land here'
                        : 'Lost deals land here'}
                  </li>
                ) : null}
                {deals.map((d) => (
                  <li key={d.id}>
                    <DealCard
                      deal={d}
                      me={me}
                      stages={view.stages}
                      onOpen={() => onOpenDeal(d.id)}
                      onMove={(to) => void move(d.id, to)}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/deal', d.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDragging(d.id);
                      }}
                      onDragEnd={() => (setDragging(null), setOver(null))}
                    />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {losing ? (
        <LostDialog
          title={view.deals.find((d) => d.id === losing.dealId)?.title ?? 'This deal'}
          onClose={() => setLosing(null)}
          onLost={(reason) => {
            setLosing(null);
            void move(losing.dealId, losing.stageId, reason);
          }}
        />
      ) : null}
      {editStages ? (
        <StagesDialog
          api={api}
          stages={view.stages}
          onClose={() => setEditStages(false)}
          onSaved={() => (setEditStages(false), onChanged())}
        />
      ) : null}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'success' }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-2.5 shadow-sm">
      <p className="text-meta text-text-subtle">{label}</p>
      <p className={cn('font-display text-h3', tone === 'success' ? 'text-success' : 'text-text')}>
        {value}
      </p>
    </div>
  );
}

function DealCard({
  deal: d,
  me,
  stages,
  onOpen,
  onMove,
  onDragStart,
  onDragEnd,
}: {
  deal: CrmDeal;
  me: string;
  stages: PipelineView['stages'];
  onOpen: () => void;
  onMove: (stageId: string) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}) {
  return (
    <article
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      data-testid="crm-deal-card"
      className="group cursor-grab rounded-lg border border-border bg-surface p-3 shadow-sm transition-[box-shadow,transform] hover:-translate-y-px hover:shadow-md active:cursor-grabbing"
    >
      <button type="button" onClick={onOpen} className="block w-full text-start">
        <p className="line-clamp-2 text-label font-semibold text-text">{d.title}</p>
        <p className="mt-0.5 truncate text-meta text-text-muted">
          {[d.contactName, d.companyName].filter(Boolean).join(' · ') || 'No contact yet'}
        </p>
        <div className="mt-2 flex items-center gap-2">
          <span className="text-label font-semibold text-text">{money(d.value, d.currency)}</span>
          <div className="flex-1" />
          {d.nextFollowUpAt ? (
            <span
              className={cn(
                'flex items-center gap-1 text-meta',
                isOverdue(d.nextFollowUpAt) ? 'text-danger' : 'text-text-subtle',
              )}
              title="Next follow-up"
            >
              <CalendarClock className="size-3.5" /> {shortDate(d.nextFollowUpAt)}
            </span>
          ) : d.expectedCloseAt ? (
            <span className="text-meta text-text-subtle" title="Expected close">
              {shortDate(d.expectedCloseAt)}
            </span>
          ) : null}
          {d.owner ? (
            <Avatar
              name={d.owner.displayName}
              src={avatarUrl(d.owner.avatarUrl)}
              size="xs"
              className={d.owner.userId === me ? 'ring-2 ring-accent' : undefined}
            />
          ) : null}
        </div>
      </button>
      <label className="sr-only" htmlFor={`move-${d.id}`}>
        Move {d.title} to
      </label>
      <select
        id={`move-${d.id}`}
        value={d.stageId}
        onChange={(e) => onMove(e.target.value)}
        className="mt-2 h-7 w-full rounded border border-border bg-surface-raised px-2 text-meta text-text-muted opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100"
      >
        {stages.map((s) => (
          <option key={s.id} value={s.id}>
            Move to {s.name}
          </option>
        ))}
      </select>
    </article>
  );
}

function StagesDialog({
  api,
  stages,
  onClose,
  onSaved,
}: {
  api: BusinessApi;
  stages: PipelineView['stages'];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [rows, setRows] = React.useState(
    stages.map((s) => ({
      id: s.id as string | undefined,
      name: s.name,
      color: s.color,
      kind: s.kind,
      count: s.count,
      probability: s.probability,
    })),
  );
  const [moveTo, setMoveTo] = React.useState<string>('');
  const [busy, setBusy] = React.useState(false);
  const removedWithDeals = stages.filter((s) => s.count > 0 && !rows.some((r) => r.id === s.id));
  const keepable = rows.filter((r) => r.id);
  const set = (i: number, p: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const swap = (i: number, j: number) => {
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setRows(next);
  };
  const save = async () => {
    setBusy(true);
    try {
      await api.setStages({
        stages: rows.map(({ id, name, color, kind, probability }) => ({
          ...(id ? { id } : {}),
          name,
          color,
          kind,
          probability,
        })),
        moveTo: moveTo || null,
      });
      toast({
        title: 'Pipeline saved',
        description: 'Everyone sees the new stages now.',
        tone: 'success',
      });
      onSaved();
    } catch (e) {
      toast({ title: 'Couldn’t save the stages', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title="Pipeline stages"
        description="Rename, reorder, add or remove stages. Keep one Won and one Lost stage. The chance of winning is used in the forecast."
      >
        <ul
          className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto"
          data-testid="crm-stage-rows"
        >
          {rows.map((r, i) => (
            <li key={r.id ?? `new-${i}`} className="flex items-center gap-2">
              <div className="flex flex-col">
                <button
                  type="button"
                  aria-label="Move up"
                  className="text-meta text-text-subtle hover:text-text"
                  onClick={() => swap(i, i - 1)}
                >
                  ▲
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  className="text-meta text-text-subtle hover:text-text"
                  onClick={() => swap(i, i + 1)}
                >
                  ▼
                </button>
              </div>
              <select
                aria-label="Colour"
                value={r.color}
                onChange={(e) => set(i, { color: e.target.value })}
                className="h-9 w-12 rounded border border-border bg-surface"
                style={{ color: r.color }}
              >
                {STAGE_COLORS.map((c) => (
                  <option key={c} value={c} style={{ color: c }}>
                    ●
                  </option>
                ))}
              </select>
              <Input
                aria-label="Stage name"
                value={r.name}
                onChange={(e) => set(i, { name: e.target.value })}
                className="flex-1"
              />
              <select
                aria-label="Kind"
                value={r.kind}
                onChange={(e) => set(i, { kind: e.target.value as StageKind })}
                className="h-9 rounded border border-border bg-surface px-2 text-label"
              >
                <option value="open">Open</option>
                <option value="won">Won</option>
                <option value="lost">Lost</option>
              </select>
              {r.kind === 'open' ? (
                <label className="flex items-center gap-1 text-meta text-text-subtle">
                  <Input
                    aria-label={`Chance of winning in ${r.name || 'this stage'}`}
                    type="number"
                    min={0}
                    max={100}
                    value={r.probability}
                    onChange={(e) =>
                      set(i, {
                        probability: Math.min(
                          100,
                          Math.max(0, Math.round(Number(e.target.value) || 0)),
                        ),
                      })
                    }
                    className="w-16"
                  />
                  %
                </label>
              ) : (
                <span className="w-20 text-meta text-text-subtle">
                  {r.kind === 'won' ? '100%' : '0%'}
                </span>
              )}
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Remove ${r.name}`}
                onClick={() => setRows(rows.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <Button
          size="sm"
          variant="link"
          className="mt-2"
          onClick={() =>
            setRows([
              ...rows,
              {
                id: undefined,
                name: '',
                color: '#64748b',
                kind: 'open',
                count: 0,
                probability: 50,
              },
            ])
          }
        >
          <Plus /> Add a stage
        </Button>
        {removedWithDeals.length ? (
          <Field
            label="Move their deals to"
            htmlFor="stage-move-to"
            hint={`${removedWithDeals.map((s) => `${s.name} (${s.count})`).join(', ')} still have deals.`}
          >
            <select
              id="stage-move-to"
              className={selectCls}
              value={moveTo}
              onChange={(e) => setMoveTo(e.target.value)}
            >
              <option value="">Pick a stage</option>
              {keepable.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => void save()}
            disabled={busy || (removedWithDeals.length > 0 && !moveTo)}
          >
            {busy ? 'Saving…' : 'Save stages'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── contacts ─────────────────────────────────────────────────────────────

function ContactList({
  api,
  companies,
  canExport,
  tick,
  onOpen,
  onNew,
  onChanged,
}: {
  api: BusinessApi;
  companies: boolean;
  canExport: boolean;
  tick: number;
  onOpen: (id: string) => void;
  onNew: () => void;
  onChanged: () => void;
}) {
  const [filter, setFilter] = React.useState<CrmListFilter>(companies ? 'companies' : 'all');
  const [q, setQ] = React.useState('');
  const { toast } = useToast();
  const [doubles, setDoubles] = React.useState(false);
  const [data, setData] = React.useState<CrmContactList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    const t = setTimeout(
      () => {
        api
          .contacts({ filter, q: q.trim() || undefined, ...(companies ? { kind: 'company' } : {}) })
          .then((r) => (setData(r), setError(null)))
          .catch((e) => setError(errText(e)));
      },
      q ? 200 : 0,
    );
    return () => clearTimeout(t);
  }, [api, filter, q, companies, tick]);
  const chips = companies
    ? (['companies'] as CrmListFilter[])
    : CRM_LIST_FILTERS.filter((f) => f !== 'companies');
  return (
    <div className="flex flex-col gap-3 p-4 md:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={companies ? 'Search companies' : 'Search name, email, phone or tag'}
            aria-label="Search contacts"
            className="ps-9"
          />
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setDoubles(true)}
          data-testid="crm-find-duplicates"
        >
          <CopyCheck /> Duplicates
        </Button>
        {canExport ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={!data?.total}
            onClick={() =>
              void api
                .exportContacts({
                  filter,
                  q: q.trim() || undefined,
                  ...(companies ? { kind: 'company' } : {}),
                })
                .catch((e: unknown) =>
                  toast({ title: 'Couldn’t export', description: errText(e), tone: 'danger' }),
                )
            }
          >
            <Download /> Export
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" onClick={onNew}>
          <Plus /> {companies ? 'New company' : 'New lead'}
        </Button>
      </div>
      {!companies ? (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter contacts">
          {chips.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'h-8 rounded-full border px-3 text-meta transition-colors',
                filter === f
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {FILTER_LABELS[f]}
              {data ? <span className="ms-1 opacity-70">{data.counts[f]}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      {!data ? (
        error ? (
          <StateView state="error" description={error} />
        ) : (
          <StateView state="loading" title="Loading contacts" />
        )
      ) : data.items.length === 0 ? (
        <StateView
          state="empty"
          title={q ? 'No matches' : companies ? 'No companies yet' : 'No contacts here yet'}
          description={
            q
              ? 'Try another name, email, phone number or tag.'
              : 'Add a lead by hand, or create one from a Business Inbox conversation.'
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table
            className="w-full min-w-[720px] text-start text-label"
            data-testid="crm-contacts-table"
          >
            <thead className="bg-surface-raised/60 text-meta text-text-subtle">
              <tr>
                <th className="px-4 py-2 text-start font-medium">Name</th>
                <th className="px-3 py-2 text-start font-medium">
                  {companies ? 'People' : 'Company'}
                </th>
                <th className="px-3 py-2 text-start font-medium">Stage</th>
                <th className="px-3 py-2 text-start font-medium">Owner</th>
                <th className="px-3 py-2 text-start font-medium">Score</th>
                <th className="px-3 py-2 text-start font-medium">Source</th>
                <th className="px-3 py-2 text-start font-medium">Follow-up</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((c) => (
                <ContactRow key={c.id} c={c} onOpen={() => onOpen(c.id)} />
              ))}
            </tbody>
          </table>
          {data.total > data.items.length ? (
            <p className="border-t border-border px-4 py-2 text-meta text-text-subtle">
              Showing {data.items.length} of {data.total}. Search to find the rest.
            </p>
          ) : null}
        </div>
      )}
      {doubles ? (
        <DuplicatesDialog api={api} onClose={() => setDoubles(false)} onMerged={onChanged} />
      ) : null}
    </div>
  );
}

function ContactRow({ c, onOpen }: { c: CrmContact; onOpen: () => void }) {
  return (
    <tr
      className="cursor-pointer border-t border-border/70 hover:bg-surface-raised/50"
      onClick={onOpen}
    >
      <td className="px-4 py-2.5">
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 items-center gap-2.5 text-start"
        >
          <span
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-full text-meta font-semibold',
              c.kind === 'company'
                ? 'rounded-md bg-accent2-soft text-accent2'
                : 'bg-accent-soft text-accent',
            )}
            aria-hidden
          >
            {c.kind === 'company' ? (
              <Building2 className="size-4" />
            ) : (
              c.name.slice(0, 1).toUpperCase()
            )}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold text-text">{c.name}</span>
            <span className="block truncate text-meta text-text-subtle">
              {c.title ?? c.emails[0] ?? c.phones[0] ?? ''}
            </span>
          </span>
        </button>
      </td>
      <td className="px-3 py-2.5 text-text-muted">
        {c.kind === 'company'
          ? `${c.openDeals} open deal${c.openDeals === 1 ? '' : 's'}`
          : (c.companyName ?? '')}
      </td>
      <td className="px-3 py-2.5">
        <Badge tone={LIFECYCLE_TONE[c.lifecycle]}>{LIFECYCLE_LABELS[c.lifecycle]}</Badge>
        {c.wonDeals > 1 ? (
          <Badge className="ms-1" title={`${c.wonDeals} deals won`}>
            Repeat
          </Badge>
        ) : null}
      </td>
      <td className="px-3 py-2.5 text-text-muted">
        {c.owner?.displayName ?? <span className="text-text-subtle">Unassigned</span>}
      </td>
      <td className="px-3 py-2.5">
        <span
          title={
            c.score.reasons.map((r) => `${r.label} (+${r.points})`).join('\n') || 'No signals yet'
          }
          className="inline-flex items-center gap-1.5"
        >
          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-raised">
            <span
              className="block h-full rounded-full bg-accent"
              style={{ width: `${c.score.value}%` }}
            />
          </span>
          <span className="text-meta text-text-muted">{c.score.value}</span>
        </span>
      </td>
      <td className="px-3 py-2.5 text-text-muted">{LEAD_SOURCE_LABELS[c.source]}</td>
      <td
        className={cn(
          'px-3 py-2.5',
          isOverdue(c.nextFollowUpAt) ? 'text-danger' : 'text-text-muted',
        )}
      >
        {shortDate(c.nextFollowUpAt)}
      </td>
    </tr>
  );
}

// ─── drawers ──────────────────────────────────────────────────────────────

function Drawer({
  title,
  onClose,
  children,
  testId,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={title}
        className="max-w-2xl"
        bodyClassName="max-h-[75vh] overflow-y-auto pe-1"
        data-testid={testId}
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

function ContactDrawer({
  api,
  id,
  team,
  tick,
  onClose,
  onOpenDeal,
  onOpenContact,
  onNewDeal,
  onOpenOrder,
  showPoints,
  onOpenBooking,
  onOpenTicket,
  onChanged,
}: {
  api: BusinessApi;
  id: string;
  team: CrmPersonRef[];
  tick: number;
  onClose: () => void;
  onOpenDeal: (id: string) => void;
  onOpenContact: (id: string) => void;
  onNewDeal: (contactId: string) => void;
  onOpenOrder?: (orderId: string) => void;
  showPoints?: boolean;
  onOpenBooking?: (bookingId: string) => void;
  onOpenTicket?: (ticketId: string) => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [c, setC] = React.useState<CrmContactDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState(false);
  React.useEffect(() => {
    api
      .contact(id)
      .then((r) => (setC(r), setError(null)))
      .catch((e) => setError(errText(e)));
  }, [api, id, tick]);
  const patch = async (body: Parameters<BusinessApi['updateContact']>[1], done: string) => {
    try {
      setC(await api.updateContact(id, body));
      toast({ title: done, tone: 'success' });
      onChanged();
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errText(e), tone: 'danger' });
    }
  };
  return (
    <Drawer title={c?.name ?? 'Contact'} onClose={onClose} testId="crm-contact-drawer">
      {!c ? (
        error ? (
          <StateView state="error" description={error} />
        ) : (
          <StateView state="loading" title="Loading" />
        )
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={LIFECYCLE_TONE[c.lifecycle]}>{LIFECYCLE_LABELS[c.lifecycle]}</Badge>
            <Badge>{c.kind === 'company' ? 'Company' : (c.companyName ?? 'Person')}</Badge>
            <Badge
              tone="accent2"
              title={c.score.reasons.map((r) => `${r.label} +${r.points}`).join(', ')}
            >
              Score {c.score.value}
            </Badge>
            <span className="text-meta text-text-subtle">
              Source: {LEAD_SOURCE_LABELS[c.source]}
            </span>
            {c.wonDeals > 1 ? <Badge>Repeat customer · {c.wonDeals} deals won</Badge> : null}
            <div className="flex-1" />
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Stage" htmlFor="c-life">
              <select
                id="c-life"
                className={selectCls}
                value={c.lifecycle}
                onChange={(e) =>
                  void patch({ lifecycle: e.target.value as LifecycleStage }, 'Stage updated')
                }
              >
                {LIFECYCLE_STAGES.map((l) => (
                  <option key={l} value={l}>
                    {LIFECYCLE_LABELS[l]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Owner" htmlFor="c-owner">
              <select
                id="c-owner"
                className={selectCls}
                value={c.owner?.userId ?? ''}
                onChange={(e) => void patch({ ownerId: e.target.value || null }, 'Owner updated')}
              >
                <option value="">Unassigned</option>
                {team.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    <PersonLink userId={p.userId} name={p.displayName} />
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <ul className="grid gap-1.5 text-label text-text-muted sm:grid-cols-2">
            {c.emails.map((e) => (
              <li key={e} className="flex items-center gap-2">
                <Mail className="size-4" />
                <a className="text-accent hover:underline" href={`mailto:${e}`}>
                  {e}
                </a>
              </li>
            ))}
            {c.phones.map((p) => (
              <li key={p} className="flex items-center gap-2">
                <Phone className="size-4" />
                <a className="text-accent hover:underline" href={`tel:${p.replace(/\s/g, '')}`}>
                  {p}
                </a>
              </li>
            ))}
            {(['birthday', 'anniversary'] as const).map((k) =>
              c[k] ? (
                <li key={k} className="flex items-center gap-2">
                  <Cake className="size-4" />
                  {k === 'birthday' ? 'Birthday' : 'Anniversary'}{' '}
                  {new Date(`${c[k]}T12:00:00`).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'long',
                  })}
                </li>
              ) : null,
            )}
            {c.tags.length ? (
              <li className="flex flex-wrap gap-1 sm:col-span-2">
                {c.tags.map((t) => (
                  <Badge key={t}>#{t}</Badge>
                ))}
              </li>
            ) : null}
            {Object.entries(c.customFields).map(([k, v]) => (
              <li key={k} className="sm:col-span-2">
                <span className="text-text-subtle">{k}:</span> {v}
              </li>
            ))}
          </ul>
          {c.kind === 'company' && c.people.length ? (
            <section>
              <h3 className="mb-1.5 text-meta font-semibold uppercase tracking-wider text-text-subtle">
                People
              </h3>
              <ul className="flex flex-wrap gap-2">
                {c.people.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onOpenContact(p.id)}
                      className="rounded-full border border-border px-3 py-1 text-meta text-text hover:bg-surface-raised"
                    >
                      {p.name}
                      {p.title ? <span className="text-text-subtle"> · {p.title}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section>
            <div className="mb-1.5 flex items-center gap-2">
              <h3 className="text-meta font-semibold uppercase tracking-wider text-text-subtle">
                Deals
              </h3>
              <div className="flex-1" />
              <Button size="sm" variant="link" onClick={() => onNewDeal(c.id)}>
                <Plus /> New deal
              </Button>
            </div>
            {c.deals.length ? (
              <ul className="flex flex-col gap-1.5">
                {c.deals.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => onOpenDeal(d.id)}
                      className="flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-start hover:bg-surface-raised"
                    >
                      <span className="flex-1 truncate text-label text-text">{d.title}</span>
                      <Badge
                        tone={
                          d.status === 'won'
                            ? 'success'
                            : d.status === 'lost'
                              ? 'danger'
                              : 'neutral'
                        }
                      >
                        {d.status === 'open' ? 'Open' : d.status === 'won' ? 'Won' : 'Lost'}
                      </Badge>
                      <span className="text-label font-semibold text-text">
                        {money(d.value, d.currency)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-meta text-text-subtle">No deals yet.</p>
            )}
          </section>
          {onOpenBooking ? <ContactBookings contactId={c.id} onOpen={onOpenBooking} /> : null}
          {onOpenOrder ? <ContactOrders contactId={c.id} onOpen={onOpenOrder} /> : null}
          {onOpenTicket ? <ContactTickets contactId={c.id} onOpen={onOpenTicket} /> : null}
          {showPoints && c.kind === 'person' ? <ContactPoints contactId={c.id} /> : null}
          <Timeline
            api={api}
            activities={c.activities}
            contactId={c.id}
            team={team}
            onChanged={onChanged}
          />
          <div className="flex justify-between border-t border-border pt-3">
            <span className="text-meta text-text-subtle">
              Added {when(c.createdAt)}
              {c.createdByName ? ` by ${c.createdByName}` : ''}
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="text-danger"
              onClick={async () => {
                if (
                  !window.confirm(
                    `Delete ${c.name} from the CRM? Their deals stay, without this contact.`,
                  )
                )
                  return;
                try {
                  await api.deleteContact(c.id);
                  toast({ title: 'Contact deleted', tone: 'success' });
                  onChanged();
                  onClose();
                } catch (e) {
                  toast({ title: 'Couldn’t delete', description: errText(e), tone: 'danger' });
                }
              }}
            >
              <Trash2 /> Delete
            </Button>
          </div>
          <ContactDialog
            open={editing}
            kind={c.kind}
            existing={c}
            api={api}
            team={team}
            me=""
            onClose={() => setEditing(false)}
            onSaved={(next) => (setEditing(false), setC(next), onChanged())}
          />
        </div>
      )}
    </Drawer>
  );
}

function DealDrawer({
  api,
  id,
  team,
  tick,
  onClose,
  onOpenContact,
  onChanged,
}: {
  api: BusinessApi;
  id: string;
  team: CrmPersonRef[];
  tick: number;
  onClose: () => void;
  onOpenContact: (id: string) => void;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [d, setD] = React.useState<(CrmDeal & { activities: CrmActivity[] }) | null>(null);
  const [stages, setStages] = React.useState<PipelineView['stages']>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<{
    title: string;
    value: string;
    currency: string;
    close: string;
  } | null>(null);
  React.useEffect(() => {
    api
      .deal(id)
      .then((r) => {
        setD(r);
        setDraft({
          title: r.title,
          value: String(r.value),
          currency: r.currency,
          close: r.expectedCloseAt ? r.expectedCloseAt.slice(0, 10) : '',
        });
        setError(null);
      })
      .catch((e) => setError(errText(e)));
    void api.pipeline().then(
      (p) => setStages(p.stages),
      () => undefined,
    );
  }, [api, id, tick]);
  const [losing, setLosing] = React.useState<string | null>(null);
  const patch = async (body: Parameters<BusinessApi['updateDeal']>[1], done: string) => {
    try {
      const next = await api.updateDeal(id, body);
      setD((cur) => (cur ? { ...cur, ...next } : cur));
      toast({ title: done, tone: 'success' });
      onChanged();
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errText(e), tone: 'danger' });
    }
  };
  return (
    <Drawer title={d?.title ?? 'Deal'} onClose={onClose} testId="crm-deal-drawer">
      {!d || !draft ? (
        error ? (
          <StateView state="error" description={error} />
        ) : (
          <StateView state="loading" title="Loading" />
        )
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              tone={d.status === 'won' ? 'success' : d.status === 'lost' ? 'danger' : 'accent'}
            >
              {d.status === 'open' ? 'Open' : d.status === 'won' ? 'Won' : 'Lost'}
            </Badge>
            {d.contactId || d.companyId ? (
              <button
                type="button"
                className="text-label text-accent hover:underline"
                onClick={() => onOpenContact((d.contactId ?? d.companyId)!)}
              >
                {[d.contactName, d.companyName].filter(Boolean).join(' · ')}
              </button>
            ) : (
              <span className="text-label text-text-subtle">No contact</span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Stage" htmlFor="d-stage">
              <select
                id="d-stage"
                className={selectCls}
                value={d.stageId}
                onChange={(e) => {
                  const to = e.target.value;
                  if (stages.find((s) => s.id === to)?.kind === 'lost') setLosing(to);
                  else void patch({ stageId: to }, 'Stage updated');
                }}
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Owner" htmlFor="d-owner">
              <select
                id="d-owner"
                className={selectCls}
                value={d.owner?.userId ?? ''}
                onChange={(e) => void patch({ ownerId: e.target.value || null }, 'Owner updated')}
              >
                <option value="">Unassigned</option>
                {team.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    <PersonLink userId={p.userId} name={p.displayName} />
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Deal name" htmlFor="d-title">
              <Input
                id="d-title"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </Field>
            <Field label="Expected close" htmlFor="d-close">
              <Input
                id="d-close"
                type="date"
                value={draft.close}
                onChange={(e) => setDraft({ ...draft, close: e.target.value })}
              />
            </Field>
            <Field label="Value" htmlFor="d-value">
              <div className="flex gap-2">
                <select
                  aria-label="Currency"
                  className={cn(selectCls, 'w-24')}
                  value={draft.currency}
                  onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <Input
                  id="d-value"
                  type="number"
                  min={0}
                  value={draft.value}
                  onChange={(e) => setDraft({ ...draft, value: e.target.value })}
                />
              </div>
            </Field>
            <div className="flex items-end">
              <Button
                variant="secondary"
                onClick={() =>
                  void patch(
                    {
                      title: draft.title,
                      value: Math.max(0, Number(draft.value) || 0),
                      currency: draft.currency as CrmDeal['currency'] as never,
                      expectedCloseAt: draft.close
                        ? new Date(`${draft.close}T12:00:00`).toISOString()
                        : null,
                    },
                    'Deal saved',
                  )
                }
              >
                <Check /> Save details
              </Button>
            </div>
          </div>
          {losing ? (
            <LostDialog
              title={d.title}
              onClose={() => setLosing(null)}
              onLost={(lostReason) => {
                setLosing(null);
                void patch({ stageId: losing, lostReason }, 'Moved to lost');
              }}
            />
          ) : null}
          {d.status === 'lost' && d.lostReason ? (
            <p className="text-label text-text-muted">Lost because: {d.lostReason}</p>
          ) : null}
          <Timeline
            api={api}
            activities={d.activities}
            dealId={d.id}
            team={team}
            onChanged={onChanged}
          />
          <div className="flex justify-end border-t border-border pt-3">
            <Button
              size="sm"
              variant="ghost"
              className="text-danger"
              onClick={async () => {
                if (!window.confirm(`Delete the deal “${d.title}”?`)) return;
                try {
                  await api.deleteDeal(d.id);
                  toast({ title: 'Deal deleted', tone: 'success' });
                  onChanged();
                  onClose();
                } catch (e) {
                  toast({ title: 'Couldn’t delete', description: errText(e), tone: 'danger' });
                }
              }}
            >
              <Trash2 /> Delete deal
            </Button>
          </div>
        </div>
      )}
    </Drawer>
  );
}

// ─── timeline (notes and follow-ups) ──────────────────────────────────────

const ACT_LABEL: Record<string, string> = {
  note: 'Note',
  follow_up: 'Follow-up',
  call: 'Call',
  meeting: 'Meeting',
  email: 'Email',
  created: 'Created',
  stage: 'Stage',
  won: 'Won',
  lost: 'Lost',
  assigned: 'Owner',
  conversation: 'Inbox',
  lifecycle: 'Stage',
};

function Timeline({
  api,
  activities,
  contactId,
  dealId,
  team,
  onChanged,
}: {
  api: BusinessApi;
  activities: CrmActivity[];
  contactId?: string;
  dealId?: string;
  team: CrmPersonRef[];
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [kind, setKind] = React.useState<'note' | 'follow_up' | 'call' | 'meeting' | 'email'>(
    'note',
  );
  const [text, setText] = React.useState('');
  const [due, setDue] = React.useState('');
  const [assignee, setAssignee] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const add = async () => {
    setBusy(true);
    try {
      await api.addActivity({
        kind,
        text,
        contactId: contactId ?? null,
        dealId: dealId ?? null,
        dueAt: kind === 'follow_up' && due ? new Date(due).toISOString() : null,
        assigneeId: kind === 'follow_up' && assignee ? assignee : null,
      });
      setText('');
      setDue('');
      toast({
        title: kind === 'follow_up' ? 'Follow-up set' : 'Added to the timeline',
        tone: 'success',
      });
      onChanged();
    } catch (e) {
      toast({ title: 'Couldn’t add', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section>
      <h3 className="mb-2 text-meta font-semibold uppercase tracking-wider text-text-subtle">
        Timeline
      </h3>
      <div className="rounded-xl border border-border bg-surface-raised/40 p-3">
        <div className="mb-2 flex flex-wrap gap-1" role="radiogroup" aria-label="What to add">
          {(['note', 'follow_up', 'call', 'meeting', 'email'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                'h-7 rounded-full border px-2.5 text-meta',
                kind === k
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted',
              )}
            >
              {ACT_LABEL[k]}
            </button>
          ))}
        </div>
        <Textarea
          aria-label="Timeline entry"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            kind === 'follow_up'
              ? 'What to do next'
              : kind === 'note'
                ? 'Internal note (customers never see it)'
                : `What happened on the ${ACT_LABEL[kind]!.toLowerCase()}`
          }
        />
        {kind === 'follow_up' ? (
          <div className="mt-2 flex flex-wrap gap-2">
            <Input
              aria-label="Follow up on"
              type="datetime-local"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              className="w-56"
            />
            <select
              aria-label="Who follows up"
              className={cn(selectCls, 'w-48')}
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">Me</option>
              {team.map((p) => (
                <option key={p.userId} value={p.userId}>
                  <PersonLink userId={p.userId} name={p.displayName} />
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="mt-2 flex justify-end">
          <Button
            size="sm"
            disabled={busy || !text.trim() || (kind === 'follow_up' && !due)}
            onClick={() => void add()}
          >
            Add
          </Button>
        </div>
      </div>
      <ol className="mt-3 flex flex-col gap-2" data-testid="crm-timeline">
        {activities.map((a) => (
          <li key={a.id} className="flex gap-3">
            <span
              className={cn(
                'mt-1.5 size-2 shrink-0 rounded-full',
                a.kind === 'won'
                  ? 'bg-success'
                  : a.kind === 'lost'
                    ? 'bg-danger'
                    : a.kind === 'follow_up'
                      ? 'bg-warning'
                      : 'bg-accent',
              )}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="text-label text-text">
                <span className="me-1.5 text-meta font-semibold uppercase text-text-subtle">
                  {ACT_LABEL[a.kind] ?? a.kind}
                </span>
                {a.text}
              </p>
              <p className="text-meta text-text-subtle">
                {when(a.at)}
                {a.actorName ? ` · ${a.actorName}` : ''}
                {a.kind === 'follow_up' && a.dueAt ? (
                  <span className={cn(!a.done && isOverdue(a.dueAt) ? 'text-danger' : '')}>
                    {' '}
                    · due {when(a.dueAt)}
                    {a.assignee ? ` for ${a.assignee.displayName}` : ''}
                  </span>
                ) : null}
              </p>
            </div>
            {a.kind === 'follow_up' ? (
              <label className="flex items-center gap-1 text-meta text-text-muted">
                <input
                  type="checkbox"
                  checked={a.done}
                  className="size-4 accent-[var(--color-accent)]"
                  onChange={async (e) => {
                    try {
                      await api.setDone(a.id, e.target.checked);
                      onChanged();
                    } catch (err) {
                      toast({
                        title: 'Couldn’t update',
                        description: errText(err),
                        tone: 'danger',
                      });
                    }
                  }}
                />
                Done
              </label>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

function FollowUpsView({
  data,
  onDone,
  onOpen,
}: {
  data: (CrmFollowUps & { names: Record<string, string> }) | null;
  onDone: (a: CrmActivity) => void;
  onOpen: (a: CrmActivity) => void;
}) {
  if (!data) return <StateView state="loading" title="Loading follow-ups" className="m-8" />;
  const groups: { title: string; list: CrmActivity[]; tone?: string }[] = [
    { title: 'Overdue', list: data.overdue, tone: 'text-danger' },
    { title: 'Today', list: data.today },
    { title: 'Coming up', list: data.upcoming },
  ];
  if (!groups.some((g) => g.list.length))
    return (
      <StateView
        state="empty"
        title="No follow-ups waiting"
        description="Set a follow-up on any lead or deal and it shows here on the day."
        className="m-8"
      />
    );
  return (
    <div className="flex flex-col gap-5 p-4 md:px-6" data-testid="crm-follow-ups">
      {groups.map((g) =>
        g.list.length ? (
          <section key={g.title}>
            <h2 className={cn('mb-2 text-label font-semibold', g.tone ?? 'text-text')}>
              {g.title} · {g.list.length}
            </h2>
            <ul className="flex flex-col gap-2">
              {g.list.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3"
                >
                  <button
                    type="button"
                    aria-label="Mark done"
                    onClick={() => onDone(a)}
                    className="grid size-6 place-items-center rounded-full border-2 border-border-strong text-transparent hover:border-success hover:text-success"
                  >
                    <Check className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpen(a)}
                    className="min-w-0 flex-1 text-start"
                  >
                    <p className="truncate text-label text-text">{a.text}</p>
                    <p className="truncate text-meta text-text-subtle">
                      {data.names[a.dealId ?? ''] ?? data.names[a.contactId ?? ''] ?? ''} ·{' '}
                      {a.dueAt ? when(a.dueAt) : ''}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </div>
  );
}

// ─── dialogs ──────────────────────────────────────────────────────────────

function ContactDialog({
  open,
  kind,
  existing,
  api,
  team,
  me,
  onClose,
  onSaved,
}: {
  open: boolean;
  kind: 'person' | 'company';
  existing?: CrmContactDetail;
  api: BusinessApi;
  team: CrmPersonRef[];
  me: string;
  onClose: () => void;
  onSaved: (c: CrmContactDetail) => void;
}) {
  const { toast } = useToast();
  const blank = React.useCallback(
    () => ({
      name: existing?.name ?? '',
      title: existing?.title ?? '',
      companyId: existing?.companyId ?? '',
      emails: existing?.emails.join(', ') ?? '',
      phones: existing?.phones.join(', ') ?? '',
      website: existing?.website ?? '',
      city: existing?.city ?? '',
      source: existing?.source ?? ('manual' as CrmContactInput['source']),
      lifecycle: existing?.lifecycle ?? ('lead' as LifecycleStage),
      ownerId: existing ? (existing.owner?.userId ?? '') : me,
      tags: existing?.tags.join(', ') ?? '',
      notes: existing?.notes ?? '',
      birthday: existing?.birthday ?? '',
      anniversary: existing?.anniversary ?? '',
      emailConsent: existing?.consent.email ?? 'unknown',
      whatsappConsent: existing?.consent.whatsapp ?? 'unknown',
      custom: Object.entries(existing?.customFields ?? {})
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n'),
    }),
    [existing, me],
  );
  const [f, setF] = React.useState(blank);
  const [companies, setCompanies] = React.useState<CrmContact[]>([]);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setF(blank());
    if (kind === 'person')
      void api.contacts({ filter: 'companies', limit: 200, sort: 'name' }).then(
        (r) => setCompanies(r.items),
        () => undefined,
      );
  }, [open, kind, api, blank]);
  const list = (s: string) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
  const save = async () => {
    setBusy(true);
    const customFields = Object.fromEntries(
      f.custom
        .split('\n')
        .map((l) => l.split(':'))
        .filter((p) => p.length >= 2 && p[0]!.trim())
        .map((p) => [p[0]!.trim(), p.slice(1).join(':').trim()]),
    );
    const body = {
      kind,
      name: f.name,
      title: f.title,
      companyId: kind === 'person' ? f.companyId || null : null,
      emails: list(f.emails),
      phones: list(f.phones),
      website: f.website,
      city: f.city,
      source: f.source,
      lifecycle: f.lifecycle,
      ownerId: f.ownerId || null,
      tags: list(f.tags).map((t) => t.replace(/^#/, '')),
      notes: f.notes,
      birthday: f.birthday || null,
      anniversary: f.anniversary || null,
      customFields,
      consent: {
        ...(f.emailConsent !== 'unknown' ? { email: f.emailConsent } : {}),
        ...(f.whatsappConsent !== 'unknown' ? { whatsapp: f.whatsappConsent } : {}),
      },
    } as CrmContactInput;
    try {
      const saved = existing
        ? await api.updateContact(existing.id, body)
        : await api.createContact(body);
      toast({
        title: existing ? 'Saved' : kind === 'company' ? 'Company added' : 'Lead added',
        tone: 'success',
      });
      onSaved(saved);
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const input = (
    key: keyof typeof f,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <Field label={label} htmlFor={`cf-${key}`}>
      <Input
        id={`cf-${key}`}
        value={f[key] as string}
        onChange={(e) => setF({ ...f, [key]: e.target.value })}
        {...props}
      />
    </Field>
  );
  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={existing ? `Edit ${existing.name}` : kind === 'company' ? 'New company' : 'New lead'}
        className="max-w-2xl"
        bodyClassName="max-h-[70vh] overflow-y-auto pe-1"
      >
        <div className="grid gap-3 sm:grid-cols-2" data-testid="crm-contact-form">
          {input('name', kind === 'company' ? 'Company name' : 'Full name', { autoFocus: true })}
          {kind === 'person'
            ? input('title', 'Job title')
            : input('website', 'Website', { placeholder: 'https://' })}
          {kind === 'person' ? (
            <Field label="Company" htmlFor="cf-company">
              <select
                id="cf-company"
                className={selectCls}
                value={f.companyId}
                onChange={(e) => setF({ ...f, companyId: e.target.value })}
              >
                <option value="">None</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {input('emails', 'Emails', { placeholder: 'Separate with commas' })}
          {input('phones', 'Phone numbers', { placeholder: '+91 98765 43210' })}
          {input('city', 'City')}
          {kind === 'person' ? input('birthday', 'Birthday', { type: 'date' }) : null}
          {input('anniversary', 'Anniversary', { type: 'date' })}
          <Field label="Source" htmlFor="cf-source">
            <select
              id="cf-source"
              className={selectCls}
              value={f.source}
              onChange={(e) => setF({ ...f, source: e.target.value as typeof f.source })}
            >
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {LEAD_SOURCE_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Stage" htmlFor="cf-life">
            <select
              id="cf-life"
              className={selectCls}
              value={f.lifecycle}
              onChange={(e) => setF({ ...f, lifecycle: e.target.value as LifecycleStage })}
            >
              {LIFECYCLE_STAGES.map((l) => (
                <option key={l} value={l}>
                  {LIFECYCLE_LABELS[l]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Owner" htmlFor="cf-owner">
            <select
              id="cf-owner"
              className={selectCls}
              value={f.ownerId}
              onChange={(e) => setF({ ...f, ownerId: e.target.value })}
            >
              <option value="">Unassigned</option>
              {team.map((p) => (
                <option key={p.userId} value={p.userId}>
                  <PersonLink userId={p.userId} name={p.displayName} />
                </option>
              ))}
            </select>
          </Field>
          {input('tags', 'Tags', { placeholder: 'vip, panel, q1' })}
          <Field
            label="Email marketing"
            htmlFor="cf-ec"
            hint="Only send marketing to people who opted in."
          >
            <select
              id="cf-ec"
              className={selectCls}
              value={f.emailConsent}
              onChange={(e) =>
                setF({ ...f, emailConsent: e.target.value as typeof f.emailConsent })
              }
            >
              <option value="unknown">Not asked</option>
              <option value="opted_in">Opted in</option>
              <option value="opted_out">Opted out</option>
            </select>
          </Field>
          <Field label="WhatsApp messages" htmlFor="cf-wc">
            <select
              id="cf-wc"
              className={selectCls}
              value={f.whatsappConsent}
              onChange={(e) =>
                setF({ ...f, whatsappConsent: e.target.value as typeof f.whatsappConsent })
              }
            >
              <option value="unknown">Not asked</option>
              <option value="opted_in">Opted in</option>
              <option value="opted_out">Opted out</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field
              label="Custom fields"
              htmlFor="cf-custom"
              hint="One per line, like “Budget: 5 lakh”."
            >
              <Textarea
                id="cf-custom"
                rows={2}
                value={f.custom}
                onChange={(e) => setF({ ...f, custom: e.target.value })}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Notes" htmlFor="cf-notes">
              <Textarea
                id="cf-notes"
                rows={2}
                value={f.notes}
                onChange={(e) => setF({ ...f, notes: e.target.value })}
              />
            </Field>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => void save()}
            disabled={busy || !f.name.trim()}
            data-testid="crm-contact-save"
          >
            {busy ? 'Saving…' : existing ? 'Save' : kind === 'company' ? 'Add company' : 'Add lead'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DealDialog({
  open,
  initial,
  api,
  team,
  me,
  onClose,
  onSaved,
}: {
  open: boolean;
  initial: { contactId?: string; stageId?: string };
  api: BusinessApi;
  team: CrmPersonRef[];
  me: string;
  onClose: () => void;
  onSaved: (d: CrmDeal) => void;
}) {
  const { toast } = useToast();
  const [contacts, setContacts] = React.useState<CrmContact[]>([]);
  const [stages, setStages] = React.useState<PipelineView['stages']>([]);
  const [f, setF] = React.useState({
    title: '',
    contactId: '',
    stageId: '',
    value: '',
    currency: 'INR',
    ownerId: me,
    close: '',
  });
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setF({
      title: '',
      contactId: initial.contactId ?? '',
      stageId: initial.stageId ?? '',
      value: '',
      currency: 'INR',
      ownerId: me,
      close: '',
    });
    void api.contacts({ limit: 200, sort: 'name' }).then(
      (r) => setContacts(r.items),
      () => undefined,
    );
    void api.pipeline().then(
      (p) => setStages(p.stages),
      () => undefined,
    );
  }, [open, api, initial.contactId, initial.stageId, me]);
  const save = async () => {
    setBusy(true);
    try {
      const d = await api.createDeal({
        title: f.title,
        contactId: f.contactId || null,
        stageId: f.stageId || null,
        value: Math.max(0, Number(f.value) || 0),
        currency: f.currency as CrmDeal['currency'] as never,
        ownerId: f.ownerId || null,
        expectedCloseAt: f.close ? new Date(`${f.close}T12:00:00`).toISOString() : null,
      });
      toast({ title: 'Deal added', tone: 'success' });
      onSaved(d);
    } catch (e) {
      toast({ title: 'Couldn’t add the deal', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent title="New deal" className="max-w-xl">
        <div className="grid gap-3 sm:grid-cols-2" data-testid="crm-deal-form">
          <div className="sm:col-span-2">
            <Field label="Deal name" htmlFor="df-title">
              <Input
                id="df-title"
                autoFocus
                value={f.title}
                onChange={(e) => setF({ ...f, title: e.target.value })}
                placeholder="e.g. Annual panel study"
              />
            </Field>
          </div>
          <Field label="Lead or company" htmlFor="df-contact">
            <select
              id="df-contact"
              className={selectCls}
              value={f.contactId}
              onChange={(e) => setF({ ...f, contactId: e.target.value })}
            >
              <option value="">None yet</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.kind === 'company' ? ' (company)' : c.companyName ? ` · ${c.companyName}` : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Stage" htmlFor="df-stage">
            <select
              id="df-stage"
              className={selectCls}
              value={f.stageId}
              onChange={(e) => setF({ ...f, stageId: e.target.value })}
            >
              <option value="">First stage</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Value" htmlFor="df-value">
            <div className="flex gap-2">
              <select
                aria-label="Currency"
                className={cn(selectCls, 'w-24')}
                value={f.currency}
                onChange={(e) => setF({ ...f, currency: e.target.value })}
              >
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <Input
                id="df-value"
                type="number"
                min={0}
                value={f.value}
                onChange={(e) => setF({ ...f, value: e.target.value })}
              />
            </div>
          </Field>
          <Field label="Expected close" htmlFor="df-close">
            <Input
              id="df-close"
              type="date"
              value={f.close}
              onChange={(e) => setF({ ...f, close: e.target.value })}
            />
          </Field>
          <Field label="Owner" htmlFor="df-owner">
            <select
              id="df-owner"
              className={selectCls}
              value={f.ownerId}
              onChange={(e) => setF({ ...f, ownerId: e.target.value })}
            >
              <option value="">Unassigned</option>
              {team.map((p) => (
                <option key={p.userId} value={p.userId}>
                  <PersonLink userId={p.userId} name={p.displayName} />
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => void save()}
            disabled={busy || !f.title.trim()}
            data-testid="crm-deal-save"
          >
            {busy ? 'Adding…' : 'Add deal'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
