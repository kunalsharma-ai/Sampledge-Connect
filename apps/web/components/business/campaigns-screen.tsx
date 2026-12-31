'use client';
import * as React from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  LayoutTemplate,
  Link2,
  Mail,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  Pause,
  Pencil,
  Play,
  Plus,
  QrCode,
  Target,
  Trash2,
  Workflow as WorkflowIcon,
  X,
  MessagesSquare,
} from 'lucide-react';
import {
  BROADCAST_STATUS_LABELS,
  CAMPAIGN_COLORS,
  CAMPAIGN_COLOR_HEX,
  CAMPAIGN_GOALS,
  CAMPAIGN_GOAL_LABELS,
  CAMPAIGN_KINDS,
  CAMPAIGN_KIND_LABELS,
  CAMPAIGN_PHASE_LABELS,
  UTM_MEDIUM_PRESETS,
  UTM_SOURCE_PRESETS,
  WORKFLOW_STATUS_LABELS,
  campaignPhase,
  goalValue,
  pct,
  utmSlug,
  withUtmTags,
  type BroadcastChannel,
  type BroadcastStatus,
  type Campaign,
  type CampaignCalendar,
  type CampaignColor,
  type CampaignGoal,
  type CampaignInput,
  type CampaignItem,
  type CampaignKind,
  type CampaignOptions,
  type CampaignPhase,
  type TrackedLink,
  type Utm,
  type WorkflowStatus,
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
  PersonLink,
} from '@sampledge/ui';
import { useBusinessChange } from '@/lib/business';
import { todayYmd, useCampaignsApi, type CampaignsApi } from '@/lib/campaigns';
import { qrSvg } from '@/components/workspace/calendar/share-calendar';

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
type Tab = 'campaigns' | 'calendar' | 'compare' | 'links' | 'templates';

const PHASE_TONE: Record<CampaignPhase, Tone> = {
  unscheduled: 'neutral',
  upcoming: 'accent',
  running: 'success',
  ended: 'neutral',
};
const CH_ICON: Record<BroadcastChannel, React.ComponentType<{ className?: string }>> = {
  sampconnect: MessagesSquare,
  whatsapp: MessageCircle,
  email: Mail,
  sms: MessageSquareText,
};
const CH_LABEL: Record<BroadcastChannel, string> = {
  sampconnect: 'SampConnect',
  whatsapp: 'WhatsApp',
  email: 'Email',
  sms: 'SMS',
};
const selectCls =
  'h-9 w-full rounded-md border border-border bg-surface px-2.5 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
const n = (v: number) => v.toLocaleString();
const dateText = (ymd: string | null) =>
  ymd
    ? new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';
const rangeText = (c: { startDate: string | null; endDate: string | null }) =>
  !c.startDate && !c.endDate
    ? 'No dates yet'
    : `${dateText(c.startDate) || '…'} – ${dateText(c.endDate) || 'open-ended'}`;
const itemStatus = (i: CampaignItem) =>
  i.kind === 'broadcast'
    ? (BROADCAST_STATUS_LABELS[i.status as BroadcastStatus] ?? i.status)
    : (WORKFLOW_STATUS_LABELS[i.status as WorkflowStatus] ?? i.status);
const money = (b: { amount: number; currency: string }) => {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: b.currency,
      maximumFractionDigits: 0,
    }).format(b.amount);
  } catch {
    return `${b.currency} ${n(b.amount)}`;
  }
};

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    fn().then(
      (d) => live && (setData(d), setError(null)),
      (e: unknown) => live && setError(errText(e)),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error };
}

const copyText = async (text: string, toast: ReturnType<typeof useToast>['toast']) => {
  try {
    await navigator.clipboard.writeText(text);
    toast({ title: 'Copied', tone: 'success' });
  } catch {
    toast({ title: 'Couldn’t copy', description: text, tone: 'danger' });
  }
};

/**
 * Business → Campaigns (docs/campaigns.md): campaigns that group broadcasts and workflows under
 * one goal, a calendar, a side-by-side comparison, reusable templates and tracked links with
 * QR codes. Every number here comes from real sends, clicks, replies, visits and scans.
 */
export function CampaignsScreen({
  onOpenBroadcast,
  onOpenWorkflow,
}: {
  onOpenBroadcast?: (id: string) => void;
  onOpenWorkflow?: (id: string) => void;
}) {
  const api = useCampaignsApi();
  const [tab, setTab] = React.useState<Tab>('campaigns');
  const [tick, setTick] = React.useState(0);
  const refresh = React.useCallback(() => setTick((t) => t + 1), []);
  useBusinessChange(['campaigns', 'links', 'broadcasts', 'workflows'], refresh);
  const { data: options } = useLoad<CampaignOptions>(() => api.options(), [api, tick]);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<Campaign | 'new' | null>(null);

  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'campaigns', label: 'Campaigns', icon: Target },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    { id: 'compare', label: 'Compare', icon: BarChart3 },
    { id: 'links', label: 'Tracked links & QR', icon: Link2 },
    { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  ];

  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Campaigns"
      data-testid="campaigns-screen"
    >
      {openId ? (
        <CampaignDetail
          api={api}
          id={openId}
          tick={tick}
          options={options}
          onBack={() => setOpenId(null)}
          onOpen={setOpenId}
          onEdit={(c) => setEditing(c)}
          onOpenBroadcast={onOpenBroadcast}
          onOpenWorkflow={onOpenWorkflow}
        />
      ) : (
        <>
          <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
            <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,#ea580c,#7c3aed)] text-white shadow-sm">
              <Target className="size-4" />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-h3 text-text">Campaigns</h1>
              <p className="text-meta text-text-subtle">
                Broadcasts and workflows under one goal, with dates, results and tracked links
              </p>
            </div>
            <div className="flex-1" />
            <Button size="sm" onClick={() => setEditing('new')} data-testid="campaign-new">
              <Plus /> New campaign
            </Button>
          </header>
          <nav
            className="scrollbar-none scroll-fade-x flex gap-1 overflow-x-auto border-b border-border px-3 md:px-5"
            aria-label="Campaign sections"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                data-testid={`campaigns-tab-${t.id}`}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-label',
                  tab === t.id
                    ? 'border-accent text-text'
                    : 'border-transparent text-text-muted hover:text-text',
                )}
              >
                <t.icon className="size-4" />
                {t.label}
              </button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-auto">
            <div className="mx-auto grid w-full max-w-6xl gap-4 p-4 md:p-6">
              {tab === 'campaigns' ? (
                <CampaignList
                  api={api}
                  tick={tick}
                  onOpen={setOpenId}
                  onNew={() => setEditing('new')}
                />
              ) : tab === 'calendar' ? (
                <CalendarView
                  api={api}
                  tick={tick}
                  onOpen={setOpenId}
                  onOpenBroadcast={onOpenBroadcast}
                />
              ) : tab === 'compare' ? (
                <CompareView api={api} tick={tick} />
              ) : tab === 'links' ? (
                <LinksView api={api} tick={tick} campaignId={null} />
              ) : (
                <TemplatesView api={api} tick={tick} onOpen={setOpenId} />
              )}
            </div>
          </div>
        </>
      )}
      {editing ? (
        <CampaignForm
          api={api}
          campaign={editing === 'new' ? null : editing}
          options={options}
          onClose={() => setEditing(null)}
          onSaved={(c) => {
            setEditing(null);
            setOpenId(c.id);
            refresh();
          }}
        />
      ) : null}
    </main>
  );
}

// ─── cards and list ────────────────────────────────────────────────────────

function GoalBar({ c }: { c: Campaign }) {
  if (c.goal.metric === 'none') return null;
  const v = goalValue(c.results, c.goal.metric);
  const p = Math.min(100, pct(v, c.goal.target));
  return (
    <div className="grid gap-1">
      <div className="flex justify-between text-meta text-text-subtle">
        <span>{CAMPAIGN_GOAL_LABELS[c.goal.metric]}</span>
        <span className="tabular-nums">
          {n(v)} / {n(c.goal.target)}
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-label={`Goal: ${CAMPAIGN_GOAL_LABELS[c.goal.metric]}`}
        aria-valuenow={Math.round(p)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full transition-[width] duration-700"
          style={{ width: `${p}%`, background: CAMPAIGN_COLOR_HEX[c.color] }}
        />
      </div>
    </div>
  );
}

function Channels({ list }: { list: BroadcastChannel[] }) {
  if (!list.length) return <span className="text-meta text-text-subtle">No messages</span>;
  return (
    <span className="flex items-center gap-1.5">
      {list.map((ch) => {
        const I = CH_ICON[ch];
        return (
          <span
            key={ch}
            className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-meta text-text-muted"
          >
            <I className="size-3" /> {CH_LABEL[ch]}
          </span>
        );
      })}
    </span>
  );
}

function CampaignCard({ c, onOpen }: { c: Campaign; onOpen: () => void }) {
  const phase = campaignPhase(c, todayYmd());
  const r = c.results;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative grid gap-3 overflow-hidden rounded-xl border border-border bg-surface p-4 text-start transition-all hover:-translate-y-0.5 hover:shadow-md"
      data-testid="campaign-card"
    >
      <span
        aria-hidden
        className="absolute inset-y-0 start-0 w-1"
        style={{ background: CAMPAIGN_COLOR_HEX[c.color] }}
      />
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-label font-semibold text-text">{c.name}</div>
          <div className="mt-0.5 text-meta text-text-subtle">
            {CAMPAIGN_KIND_LABELS[c.kind]} · {rangeText(c)}
          </div>
        </div>
        {c.archived ? <Badge>Archived</Badge> : null}
        {!c.isTemplate ? (
          <Badge tone={PHASE_TONE[phase]}>{CAMPAIGN_PHASE_LABELS[phase]}</Badge>
        ) : null}
      </div>
      <Channels list={c.channels} />
      <GoalBar c={c} />
      <div className="grid grid-cols-4 gap-2 text-center text-meta">
        {[
          ['Sent', n(r.sent)],
          ['Read', `${pct(r.read, r.sent)}%`],
          ['Clicked', `${pct(r.clicked, r.sent)}%`],
          ['Visits', n(r.visits + r.scans)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-surface-2 py-1.5">
            <div className="font-semibold tabular-nums text-text">{v}</div>
            <div className="text-text-subtle">{k}</div>
          </div>
        ))}
      </div>
      <div className="text-meta text-text-subtle">
        {c.items.filter((i) => i.kind === 'broadcast').length} broadcasts ·{' '}
        {c.items.filter((i) => i.kind === 'workflow').length} workflows · {c.links} links · owner{' '}
        {c.owner?.displayName ?? '—'}
      </div>
    </button>
  );
}

const PHASE_FILTERS: { id: '' | CampaignPhase | 'archived'; label: string }[] = [
  { id: '', label: 'All' },
  { id: 'running', label: 'Running' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'ended', label: 'Ended' },
  { id: 'unscheduled', label: 'No dates' },
  { id: 'archived', label: 'Archived' },
];

function CampaignList({
  api,
  tick,
  onOpen,
  onNew,
}: {
  api: CampaignsApi;
  tick: number;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [filter, setFilter] = React.useState<(typeof PHASE_FILTERS)[number]['id']>('');
  const archived = filter === 'archived';
  const { data, error } = useLoad<Campaign[]>(
    () => api.list(archived ? 'archived' : ''),
    [api, tick, archived],
  );
  const today = todayYmd();
  const shown = (data ?? []).filter(
    (c) => archived || !filter || campaignPhase(c, today) === filter,
  );
  const all = data ?? [];
  const sum = all.reduce(
    (a, c) => ({
      running: a.running + (campaignPhase(c, today) === 'running' ? 1 : 0),
      sent: a.sent + c.results.sent,
      clicked: a.clicked + c.results.clicked,
      replied: a.replied + c.results.replied,
      visits: a.visits + c.results.visits + c.results.scans,
    }),
    { running: 0, sent: 0, clicked: 0, replied: 0, visits: 0 },
  );
  return (
    <>
      {!archived && all.length ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ['Running now', sum.running],
            ['Messages sent', sum.sent],
            ['Clicks in messages', sum.clicked],
            ['Replies', sum.replied],
            ['Link visits and scans', sum.visits],
          ].map(([k, v]) => (
            <div key={k as string} className="rounded-xl border border-border bg-surface p-4">
              <div className="text-meta text-text-subtle">{k}</div>
              <div className="mt-1 font-display text-h2 tabular-nums text-text">
                {n(v as number)}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
        {PHASE_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              'rounded-full border px-3 py-1 text-meta',
              filter === f.id
                ? 'border-accent bg-accent/10 text-text'
                : 'border-border text-text-muted',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      {!data ? (
        error ? (
          <StateView state="error" description={error} />
        ) : (
          <StateView state="loading" title="Loading campaigns" />
        )
      ) : shown.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => (
            <CampaignCard key={c.id} c={c} onOpen={() => onOpen(c.id)} />
          ))}
        </div>
      ) : (
        <StateView
          state="empty"
          title={filter ? 'Nothing here' : 'No campaigns yet'}
          description="A campaign gathers the broadcasts and workflows for one goal (a festival sale, a product launch, an event), tags their links and adds up their results."
          action={
            filter ? undefined : (
              <Button size="sm" onClick={onNew}>
                <Plus /> New campaign
              </Button>
            )
          }
        />
      )}
    </>
  );
}

// ─── create / edit ─────────────────────────────────────────────────────────

interface FormState {
  name: string;
  kind: CampaignKind;
  description: string;
  startDate: string;
  endDate: string;
  metric: CampaignGoal;
  target: string;
  utmCampaign: string;
  budget: string;
  currency: string;
  color: CampaignColor;
  ownerId: string;
}

function CampaignForm({
  api,
  campaign,
  options,
  onClose,
  onSaved,
}: {
  api: CampaignsApi;
  campaign: Campaign | null;
  options: CampaignOptions | null;
  onClose: () => void;
  onSaved: (c: Campaign) => void;
}) {
  const { toast } = useToast();
  const [f, setF] = React.useState<FormState>(() => ({
    name: campaign?.name ?? '',
    kind: campaign?.kind ?? 'promotional',
    description: campaign?.description ?? '',
    startDate: campaign?.startDate ?? todayYmd(),
    endDate: campaign?.endDate ?? '',
    metric: campaign?.goal.metric ?? 'none',
    target: campaign?.goal.target ? String(campaign.goal.target) : '',
    utmCampaign: campaign?.utmCampaign ?? '',
    budget: campaign?.budget ? String(campaign.budget.amount) : '',
    currency: campaign?.budget?.currency ?? 'INR',
    color: campaign?.color ?? 'teal',
    ownerId: campaign?.owner?.userId ?? '',
  }));
  const [from, setFrom] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const { data: templates } = useLoad<Campaign[]>(
    () => (campaign ? Promise.resolve([]) : api.list('templates')),
    [api, campaign],
  );
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      let c: Campaign;
      if (!campaign && from) {
        c = await api.duplicate(from, { name: f.name.trim() || undefined, withItems: true });
        c = await api.update(c.id, {
          startDate: f.startDate || null,
          endDate: f.endDate || null,
        });
      } else {
        const body: CampaignInput = {
          name: f.name,
          kind: f.kind,
          description: f.description,
          startDate: f.startDate || null,
          endDate: f.endDate || null,
          goal: { metric: f.metric, target: f.metric === 'none' ? 0 : Number(f.target) || 0 },
          utmCampaign: f.utmCampaign,
          budget: f.budget ? { amount: Number(f.budget), currency: f.currency } : null,
          color: f.color,
          ownerId: f.ownerId || null,
        };
        c = campaign ? await api.update(campaign.id, body) : await api.create(body);
      }
      toast({ title: campaign ? 'Saved' : 'Campaign created', tone: 'success' });
      onSaved(c);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={campaign ? 'Edit campaign' : 'New campaign'}
        description="Its broadcasts and workflows tag their links with this campaign, and their results add up here."
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {!campaign && templates?.length ? (
            <Field label="Start from" htmlFor="cf-from">
              <select
                id="cf-from"
                className={selectCls}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              >
                <option value="">A blank campaign</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    Template: {t.name} ({t.items.length} items, copied as drafts)
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label="Name" htmlFor="cf-name">
            <Input
              id="cf-name"
              value={f.name}
              maxLength={100}
              placeholder="Diwali sale 2026"
              onChange={(e) => set('name', e.target.value)}
              required={!from}
            />
          </Field>
          {!from ? (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Kind" htmlFor="cf-kind">
                  <select
                    id="cf-kind"
                    className={selectCls}
                    value={f.kind}
                    onChange={(e) => set('kind', e.target.value as CampaignKind)}
                  >
                    {CAMPAIGN_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {CAMPAIGN_KIND_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Owner" htmlFor="cf-owner">
                  <select
                    id="cf-owner"
                    className={selectCls}
                    value={f.ownerId}
                    onChange={(e) => set('ownerId', e.target.value)}
                  >
                    <option value="">Me (whoever creates it)</option>
                    {options?.team.map((p) => (
                      <option key={p.userId} value={p.userId}>
                        <PersonLink userId={p.userId} name={p.displayName} />
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="What it’s about (optional)" htmlFor="cf-desc">
                <Textarea
                  id="cf-desc"
                  rows={2}
                  maxLength={1000}
                  value={f.description}
                  onChange={(e) => set('description', e.target.value)}
                />
              </Field>
            </>
          ) : null}
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Starts" htmlFor="cf-start">
              <Input
                id="cf-start"
                type="date"
                value={f.startDate}
                onChange={(e) => set('startDate', e.target.value)}
              />
            </Field>
            <Field label="Ends (optional)" htmlFor="cf-end">
              <Input
                id="cf-end"
                type="date"
                value={f.endDate}
                min={f.startDate || undefined}
                onChange={(e) => set('endDate', e.target.value)}
              />
            </Field>
          </div>
          {!from ? (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Goal" htmlFor="cf-goal">
                  <select
                    id="cf-goal"
                    className={selectCls}
                    value={f.metric}
                    onChange={(e) => set('metric', e.target.value as CampaignGoal)}
                  >
                    {CAMPAIGN_GOALS.map((g) => (
                      <option key={g} value={g}>
                        {CAMPAIGN_GOAL_LABELS[g]}
                      </option>
                    ))}
                  </select>
                </Field>
                {f.metric !== 'none' ? (
                  <Field label="Target" htmlFor="cf-target">
                    <Input
                      id="cf-target"
                      type="number"
                      min={1}
                      value={f.target}
                      onChange={(e) => set('target', e.target.value)}
                      required
                    />
                  </Field>
                ) : null}
              </div>
              <div className="grid gap-4 md:grid-cols-[1fr_auto]">
                <Field
                  label="Planned budget (optional)"
                  htmlFor="cf-budget"
                  hint="For your team’s reference. Ad spend comes from connected ad accounts later."
                >
                  <Input
                    id="cf-budget"
                    type="number"
                    min={0}
                    value={f.budget}
                    onChange={(e) => set('budget', e.target.value)}
                  />
                </Field>
                <Field label="Currency" htmlFor="cf-cur">
                  <select
                    id="cf-cur"
                    className={selectCls}
                    value={f.currency}
                    onChange={(e) => set('currency', e.target.value)}
                  >
                    {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field
                label="utm_campaign tag"
                htmlFor="cf-utm"
                hint={`Links in its messages get utm_campaign=${f.utmCampaign || utmSlug(f.name) || 'campaign'}`}
              >
                <Input
                  id="cf-utm"
                  value={f.utmCampaign}
                  placeholder={utmSlug(f.name) || 'made from the name'}
                  maxLength={80}
                  onChange={(e) => set('utmCampaign', e.target.value)}
                />
              </Field>
              <fieldset className="grid gap-1.5">
                <legend className="text-label text-text">Colour</legend>
                <div className="flex flex-wrap gap-2">
                  {CAMPAIGN_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={c}
                      aria-pressed={f.color === c}
                      onClick={() => set('color', c)}
                      className={cn(
                        'size-8 rounded-full ring-offset-2 ring-offset-surface transition-transform',
                        f.color === c ? 'scale-110 ring-2 ring-text' : 'hover:scale-105',
                      )}
                      style={{ background: CAMPAIGN_COLOR_HEX[c] }}
                    />
                  ))}
                </div>
              </fieldset>
            </>
          ) : null}
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} data-testid="campaign-save">
              {campaign ? 'Save' : 'Create campaign'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── one campaign ──────────────────────────────────────────────────────────

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3">
      <div className="text-meta text-text-subtle">{label}</div>
      <div className="mt-1 font-display text-h3 tabular-nums text-text">{value}</div>
      {sub ? <div className="text-meta text-text-subtle">{sub}</div> : null}
    </div>
  );
}

function CampaignDetail({
  api,
  id,
  tick,
  options,
  onBack,
  onOpen,
  onEdit,
  onOpenBroadcast,
  onOpenWorkflow,
}: {
  api: CampaignsApi;
  id: string;
  tick: number;
  options: CampaignOptions | null;
  onBack: () => void;
  onOpen: (id: string) => void;
  onEdit: (c: Campaign) => void;
  onOpenBroadcast?: (id: string) => void;
  onOpenWorkflow?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [own, setOwn] = React.useState(0);
  const { data: c, error } = useLoad<Campaign>(() => api.get(id), [api, id, tick, own]);
  const [busy, setBusy] = React.useState('');
  const [adding, setAdding] = React.useState(false);

  const act = async (key: string, f: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await f();
      if (done) toast({ title: done, tone: 'success' });
      setOwn((x) => x + 1);
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: errText(e), tone: 'danger' });
    } finally {
      setBusy('');
    }
  };

  if (!c)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading campaign" />
    );
  const r = c.results;
  const phase = campaignPhase(c, todayYmd());
  const canRun = c.items.some((i) => ['scheduled', 'sending', 'active'].includes(i.status));
  const canResume = c.items.some((i) => i.status === 'paused');

  return (
    <div className="min-h-0 flex-1 overflow-auto" data-testid="campaign-detail">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <Button size="icon-sm" variant="ghost" aria-label="Back to campaigns" onClick={onBack}>
          <ArrowLeft />
        </Button>
        <span
          className="size-3 shrink-0 rounded-full"
          style={{ background: CAMPAIGN_COLOR_HEX[c.color] }}
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-h3 text-text">{c.name}</h1>
          <p className="text-meta text-text-subtle">
            {CAMPAIGN_KIND_LABELS[c.kind]} · {rangeText(c)} · owner {c.owner?.displayName ?? '—'}
            {c.budget ? ` · budget ${money(c.budget)}` : ''}
          </p>
        </div>
        {c.isTemplate ? (
          <Badge tone="accent">Template</Badge>
        ) : (
          <Badge tone={PHASE_TONE[phase]}>{CAMPAIGN_PHASE_LABELS[phase]}</Badge>
        )}
        {c.can.edit ? (
          <div className="flex flex-wrap gap-1.5">
            {canRun ? (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'pause'}
                onClick={() =>
                  act(
                    'pause',
                    async () => {
                      const x = await api.control(c.id, 'pause');
                      if (x.failed.length)
                        toast({
                          title: `${x.failed.length} couldn’t pause`,
                          description: x.failed.map((f) => `${f.name}: ${f.error}`).join('\n'),
                          tone: 'danger',
                        });
                    },
                    'Paused everything running in it',
                  )
                }
              >
                <Pause /> Pause all
              </Button>
            ) : null}
            {canResume ? (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === 'resume'}
                onClick={() =>
                  act(
                    'resume',
                    async () => {
                      const x = await api.control(c.id, 'resume');
                      if (x.failed.length)
                        toast({
                          title: `${x.failed.length} couldn’t resume`,
                          description: x.failed.map((f) => `${f.name}: ${f.error}`).join('\n'),
                          tone: 'danger',
                        });
                    },
                    'Resumed',
                  )
                }
              >
                <Play /> Resume all
              </Button>
            ) : null}
            <Button size="sm" variant="secondary" onClick={() => onEdit(c)}>
              <Pencil /> Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              loading={busy === 'dup'}
              onClick={() =>
                act(
                  'dup',
                  async () => {
                    const x = await api.duplicate(c.id, { withItems: true });
                    onOpen(x.id);
                  },
                  'Copied, with its broadcasts and workflows as drafts',
                )
              }
            >
              <Copy /> Duplicate
            </Button>
            {!c.isTemplate ? (
              <Button
                size="sm"
                variant="ghost"
                loading={busy === 'tpl'}
                onClick={() =>
                  act(
                    'tpl',
                    () => api.duplicate(c.id, { withItems: true, template: true, name: c.name }),
                    'Saved as a template',
                  )
                }
              >
                <LayoutTemplate /> Save as template
              </Button>
            ) : null}
            {!c.isTemplate ? (
              <Button
                size="sm"
                variant="ghost"
                loading={busy === 'arch'}
                onClick={() =>
                  act(
                    'arch',
                    () => api.update(c.id, { archived: !c.archived }),
                    c.archived ? 'Restored' : 'Archived',
                  )
                }
              >
                {c.archived ? <ArchiveRestore /> : <Archive />}
                {c.archived ? 'Restore' : 'Archive'}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              aria-label="Delete campaign"
              onClick={() => {
                if (
                  !window.confirm(
                    `Delete “${c.name}”? Its broadcasts, workflows and tracked links stay (links keep working); they just leave the campaign.`,
                  )
                )
                  return;
                void act(
                  'del',
                  async () => {
                    await api.remove(c.id);
                    onBack();
                  },
                  'Deleted',
                );
              }}
            >
              <Trash2 />
            </Button>
          </div>
        ) : null}
      </header>
      <div className="mx-auto grid w-full max-w-6xl gap-4 p-4 md:p-6">
        {c.description ? <p className="text-label text-text-muted">{c.description}</p> : null}
        {c.goal.metric !== 'none' ? (
          <section className="rounded-xl border border-border bg-surface p-4">
            <GoalBar c={c} />
          </section>
        ) : null}
        <section
          aria-label="Results"
          className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8"
        >
          <Stat
            label="Sent"
            value={n(r.sent)}
            sub={r.queued ? `${n(r.queued)} waiting` : undefined}
          />
          <Stat label="Delivered" value={`${pct(r.delivered, r.sent)}%`} sub={n(r.delivered)} />
          <Stat label="Read" value={`${pct(r.read, r.sent)}%`} sub={n(r.read)} />
          <Stat label="Clicked" value={`${pct(r.clicked, r.sent)}%`} sub={n(r.clicked)} />
          <Stat label="Replied" value={`${pct(r.replied, r.sent)}%`} sub={n(r.replied)} />
          <Stat
            label="Unsubscribed"
            value={`${pct(r.unsubscribed, r.sent)}%`}
            sub={n(r.unsubscribed)}
          />
          <Stat label="Link visits" value={n(r.visits)} />
          <Stat label="QR scans" value={n(r.scans)} />
        </section>
        {r.failed || r.skipped ? (
          <p className="text-meta text-text-subtle">
            {n(r.failed)} failed · {n(r.skipped)} not sent (not opted in, unsubscribed or messaged
            too often). Each broadcast shows why.
          </p>
        ) : null}
        {Object.keys(r.byChannel).length ? (
          <section className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-label font-semibold text-text">By channel</h2>
            <table className="mt-2 w-full text-meta">
              <thead className="text-text-subtle">
                <tr>
                  <th className="py-1 text-start font-normal">Channel</th>
                  <th className="text-end font-normal">Sent</th>
                  <th className="text-end font-normal">Read</th>
                  <th className="text-end font-normal">Clicked</th>
                  <th className="text-end font-normal">Replied</th>
                </tr>
              </thead>
              <tbody>
                {(
                  Object.entries(r.byChannel) as [
                    BroadcastChannel,
                    NonNullable<(typeof r.byChannel)['email']>,
                  ][]
                ).map(([ch, v]) => (
                  <tr key={ch} className="border-t border-border tabular-nums text-text">
                    <td className="py-1.5">{CH_LABEL[ch]}</td>
                    <td className="text-end">{n(v.sent)}</td>
                    <td className="text-end">{pct(v.read, v.sent)}%</td>
                    <td className="text-end">{pct(v.clicked, v.sent)}%</td>
                    <td className="text-end">{pct(v.replied, v.sent)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}
        <section className="grid gap-2 rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex-1 text-label font-semibold text-text">Broadcasts and workflows</h2>
            {c.can.edit && (options?.canBroadcasts || options?.canWorkflows) ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAdding(true)}
                data-testid="campaign-add-item"
              >
                <Plus /> Add
              </Button>
            ) : null}
          </div>
          {c.items.length ? (
            c.items.map((i) => {
              const open = i.kind === 'broadcast' ? onOpenBroadcast : onOpenWorkflow;
              return (
                <div
                  key={`${i.kind}:${i.id}`}
                  className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-2.5"
                >
                  <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-accent">
                    {i.kind === 'broadcast' ? (
                      <Megaphone className="size-4" />
                    ) : (
                      <WorkflowIcon className="size-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-label text-text">{i.name}</div>
                    <div className="text-meta text-text-subtle">
                      {i.kind === 'broadcast' ? 'Broadcast' : 'Workflow'} · {itemStatus(i)}
                      {i.kind === 'broadcast' && i.sent ? ` · ${n(i.sent)} sent` : ''}
                      {i.at ? ` · ${new Date(i.at).toLocaleString()}` : ''}
                    </div>
                  </div>
                  <Channels list={i.channels} />
                  {open ? (
                    <Button size="sm" variant="ghost" onClick={() => open(i.id)}>
                      <ExternalLink /> Open
                    </Button>
                  ) : null}
                  {c.can.edit ? (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Take ${i.name} out of the campaign`}
                      onClick={() => act(`rm-${i.id}`, () => api.removeItem(c.id, i.kind, i.id))}
                    >
                      <X />
                    </Button>
                  ) : null}
                </div>
              );
            })
          ) : (
            <p className="text-meta text-text-subtle">
              Nothing in it yet. Add the broadcasts and workflows that serve this campaign; a draft
              broadcast or a workflow that’s off takes its utm_campaign tag.
            </p>
          )}
        </section>
        <section className="grid gap-2">
          <h2 className="text-label font-semibold text-text">Tracked links and QR codes</h2>
          <LinksView api={api} tick={tick + own} campaignId={c.id} utmCampaign={c.utmCampaign} />
        </section>
      </div>
      {adding && options ? (
        <AddItem
          campaign={c}
          options={options}
          onClose={() => setAdding(false)}
          onAdd={(kind, itemId) =>
            act(
              'add',
              async () => {
                await api.addItem(c.id, kind, itemId);
                setAdding(false);
              },
              'Added',
            )
          }
        />
      ) : null}
    </div>
  );
}

function AddItem({
  campaign,
  options,
  onClose,
  onAdd,
}: {
  campaign: Campaign;
  options: CampaignOptions;
  onClose: () => void;
  onAdd: (kind: 'broadcast' | 'workflow', id: string) => void;
}) {
  const inIt = new Set(campaign.items.map((i) => `${i.kind}:${i.id}`));
  const rows = [
    ...options.broadcasts.map((b) => ({
      kind: 'broadcast' as const,
      ...b,
      label: BROADCAST_STATUS_LABELS[b.status as BroadcastStatus] ?? b.status,
    })),
    ...options.workflows.map((w) => ({
      kind: 'workflow' as const,
      ...w,
      label: WORKFLOW_STATUS_LABELS[w.status as WorkflowStatus] ?? w.status,
    })),
  ].filter((x) => !inIt.has(`${x.kind}:${x.id}`));
  const [q, setQ] = React.useState('');
  const shown = rows.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title="Add to the campaign"
        description="A broadcast or workflow belongs to one campaign; adding one that is in another campaign moves it here."
        className="max-w-lg"
      >
        <Input
          aria-label="Search"
          placeholder="Search broadcasts and workflows"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="mt-3 grid max-h-[50vh] gap-1.5 overflow-auto">
          {shown.length ? (
            shown.map((x) => (
              <button
                key={`${x.kind}:${x.id}`}
                type="button"
                onClick={() => onAdd(x.kind, x.id)}
                className="flex items-center gap-2 rounded-lg border border-border p-2 text-start hover:bg-surface-2"
              >
                {x.kind === 'broadcast' ? (
                  <Megaphone className="size-4 text-accent" />
                ) : (
                  <WorkflowIcon className="size-4 text-accent" />
                )}
                <span className="min-w-0 flex-1 truncate text-label text-text">{x.name}</span>
                <span className="text-meta text-text-subtle">
                  {x.label}
                  {x.campaignId ? ' · in another campaign' : ''}
                </span>
              </button>
            ))
          ) : (
            <p className="text-meta text-text-subtle">
              Nothing to add. Create broadcasts in Broadcasts and workflows in Automation first.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── calendar ──────────────────────────────────────────────────────────────

function CalendarView({
  api,
  tick,
  onOpen,
  onOpenBroadcast,
}: {
  api: CampaignsApi;
  tick: number;
  onOpen: (id: string) => void;
  onOpenBroadcast?: (id: string) => void;
}) {
  const [month, setMonth] = React.useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  // Monday-first grid of 6 weeks.
  const first = new Date(month);
  first.setDate(1 - ((month.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(first);
    d.setDate(first.getDate() + i);
    return d;
  });
  const from = todayYmd(days[0]);
  const to = todayYmd(days[41]);
  const { data, error } = useLoad<CampaignCalendar>(
    () => api.calendar(from, to),
    [api, tick, from, to],
  );
  const today = todayYmd();
  const step = (k: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + k, 1));
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 font-display text-h3 text-text">
          {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </h2>
        <Button size="icon-sm" variant="ghost" aria-label="Previous month" onClick={() => step(-1)}>
          <ChevronLeft />
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
        >
          Today
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="Next month" onClick={() => step(1)}>
          <ChevronRight />
        </Button>
      </div>
      {error ? <StateView state="error" description={error} /> : null}
      <div className="overflow-x-auto">
        <div className="grid min-w-[720px] grid-cols-7 overflow-hidden rounded-xl border border-border bg-surface">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <div key={d} className="border-b border-border px-2 py-1.5 text-meta text-text-subtle">
              {d}
            </div>
          ))}
          {days.map((d) => {
            const ymd = todayYmd(d);
            const cs = (data?.campaigns ?? []).filter(
              (c) => c.startDate <= ymd && c.endDate >= ymd,
            );
            const ss = (data?.sends ?? []).filter((s) => todayYmd(new Date(s.at)) === ymd);
            const out = d.getMonth() !== month.getMonth();
            return (
              <div
                key={ymd}
                className={cn(
                  'min-h-24 border-b border-e border-border p-1.5',
                  out && 'bg-surface-2/50',
                )}
              >
                <div
                  className={cn(
                    'mb-1 grid size-6 place-items-center rounded-full text-meta',
                    ymd === today
                      ? 'bg-accent text-accent-fg'
                      : out
                        ? 'text-text-subtle'
                        : 'text-text',
                  )}
                >
                  {d.getDate()}
                </div>
                <div className="grid gap-0.5">
                  {cs.slice(0, 3).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onOpen(c.id)}
                      title={`${c.name} (${CAMPAIGN_KIND_LABELS[c.kind]})`}
                      className="truncate rounded px-1.5 py-0.5 text-start text-[11px] font-medium text-white"
                      style={{ background: CAMPAIGN_COLOR_HEX[c.color] }}
                    >
                      {c.startDate === ymd || d.getDay() === 1 ? c.name : ' '}
                    </button>
                  ))}
                  {cs.length > 3 ? (
                    <span className="text-[11px] text-text-subtle">+{cs.length - 3} more</span>
                  ) : null}
                  {ss.slice(0, 3).map((s) => (
                    <button
                      key={`${s.id}:${s.at}`}
                      type="button"
                      disabled={!onOpenBroadcast}
                      onClick={() => onOpenBroadcast?.(s.id)}
                      title={`${s.name}: ${BROADCAST_STATUS_LABELS[s.status as BroadcastStatus] ?? s.status}`}
                      className="flex items-center gap-1 truncate rounded px-1 text-start text-[11px] text-text-muted hover:bg-surface-2"
                    >
                      <Megaphone className="size-3 shrink-0" />
                      {new Date(s.at).toLocaleTimeString(undefined, {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}{' '}
                      <span className="truncate">{s.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-meta text-text-subtle">
        Bars are campaigns with dates; the megaphone lines are broadcasts scheduled or sent that day
        (in your time zone). Campaigns without dates and templates aren’t shown.
      </p>
    </section>
  );
}

// ─── compare ───────────────────────────────────────────────────────────────

function CompareView({ api, tick }: { api: CampaignsApi; tick: number }) {
  const { data, error } = useLoad<Campaign[]>(async () => {
    const [a, b] = await Promise.all([api.list(''), api.list('archived')]);
    return [...a, ...b];
  }, [api, tick]);
  const [picked, setPicked] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (data && !picked.length)
      setPicked(
        [...data]
          .sort(
            (a, b) =>
              b.results.sent +
              b.results.visits +
              b.results.scans -
              (a.results.sent + a.results.visits + a.results.scans),
          )
          .slice(0, 3)
          .map((c) => c.id),
      );
  }, [data, picked.length]);
  if (!data)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading campaigns" />
    );
  if (data.length < 2)
    return (
      <StateView
        state="empty"
        title="Two campaigns to compare"
        description="Once you have two or more campaigns, their results line up here side by side."
      />
    );
  const cs = picked.map((id) => data.find((c) => c.id === id)).filter((c): c is Campaign => !!c);
  const rows: {
    label: string;
    value: (c: Campaign) => number;
    fmt: (v: number) => string;
    best?: 'high' | 'low';
  }[] = [
    { label: 'Messages sent', value: (c) => c.results.sent, fmt: n, best: 'high' },
    {
      label: 'Delivered',
      value: (c) => pct(c.results.delivered, c.results.sent),
      fmt: (v) => `${v}%`,
      best: 'high',
    },
    {
      label: 'Read',
      value: (c) => pct(c.results.read, c.results.sent),
      fmt: (v) => `${v}%`,
      best: 'high',
    },
    {
      label: 'Click rate',
      value: (c) => pct(c.results.clicked, c.results.sent),
      fmt: (v) => `${v}%`,
      best: 'high',
    },
    {
      label: 'Reply rate',
      value: (c) => pct(c.results.replied, c.results.sent),
      fmt: (v) => `${v}%`,
      best: 'high',
    },
    {
      label: 'Unsubscribe rate',
      value: (c) => pct(c.results.unsubscribed, c.results.sent),
      fmt: (v) => `${v}%`,
      best: 'low',
    },
    { label: 'Failed', value: (c) => c.results.failed, fmt: n, best: 'low' },
    { label: 'Link visits', value: (c) => c.results.visits, fmt: n, best: 'high' },
    { label: 'QR scans', value: (c) => c.results.scans, fmt: n, best: 'high' },
    {
      label: 'Goal reached',
      value: (c) =>
        c.goal.metric === 'none' ? -1 : pct(goalValue(c.results, c.goal.metric), c.goal.target),
      fmt: (v) => (v < 0 ? '—' : `${v}%`),
      best: 'high',
    },
  ];
  return (
    <section className="grid gap-3">
      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label="Campaigns to compare (up to 4)"
      >
        {data.map((c) => {
          const on = picked.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              disabled={!on && picked.length >= 4}
              onClick={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))}
              className={cn(
                'flex items-center gap-1.5 rounded-full border px-3 py-1 text-meta disabled:opacity-40',
                on ? 'border-accent bg-accent/10 text-text' : 'border-border text-text-muted',
              )}
            >
              <span
                className="size-2 rounded-full"
                style={{ background: CAMPAIGN_COLOR_HEX[c.color] }}
              />
              {c.name}
            </button>
          );
        })}
      </div>
      {cs.length >= 2 ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[560px] text-label" data-testid="campaign-compare">
            <thead>
              <tr className="border-b border-border">
                <th className="p-3 text-start font-normal text-text-subtle">Result</th>
                {cs.map((c) => (
                  <th key={c.id} className="p-3 text-end font-semibold text-text">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="size-2.5 rounded-full"
                        style={{ background: CAMPAIGN_COLOR_HEX[c.color] }}
                      />
                      {c.name}
                    </span>
                    <div className="text-meta font-normal text-text-subtle">{rangeText(c)}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const vals = cs.map(row.value);
                const valid = vals.filter((v) => v >= 0);
                const best =
                  valid.length > 1 && new Set(valid).size > 1
                    ? row.best === 'low'
                      ? Math.min(...valid)
                      : Math.max(...valid)
                    : null;
                return (
                  <tr key={row.label} className="border-b border-border last:border-0">
                    <td className="p-3 text-text-muted">{row.label}</td>
                    {vals.map((v, i) => (
                      <td
                        key={cs[i]!.id}
                        className={cn(
                          'p-3 text-end tabular-nums',
                          v === best ? 'font-semibold text-success' : 'text-text',
                        )}
                      >
                        {row.fmt(v)}
                        {v === best ? <span className="sr-only"> (best)</span> : null}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-meta text-text-subtle">Pick two to four campaigns.</p>
      )}
    </section>
  );
}

// ─── templates ─────────────────────────────────────────────────────────────

function TemplatesView({
  api,
  tick,
  onOpen,
}: {
  api: CampaignsApi;
  tick: number;
  onOpen: (id: string) => void;
}) {
  const { toast } = useToast();
  const { data, error } = useLoad<Campaign[]>(() => api.list('templates'), [api, tick]);
  const use = async (t: Campaign) => {
    const name = window.prompt('Name the new campaign', t.name);
    if (!name?.trim()) return;
    try {
      const c = await api.duplicate(t.id, { name: name.trim(), withItems: true });
      toast({ title: 'Campaign created from the template', tone: 'success' });
      onOpen(c.id);
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: errText(e), tone: 'danger' });
    }
  };
  if (!data)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading templates" />
    );
  if (!data.length)
    return (
      <StateView
        state="empty"
        title="No campaign templates yet"
        description="Open a campaign and choose Save as template. A template keeps its broadcasts and workflows as drafts, so the next festival or launch starts ready to go."
      />
    );
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {data.map((t) => (
        <div key={t.id} className="grid gap-2 rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center gap-2">
            <span
              className="size-3 rounded-full"
              style={{ background: CAMPAIGN_COLOR_HEX[t.color] }}
            />
            <span className="flex-1 truncate text-label font-semibold text-text">{t.name}</span>
            <Badge tone="accent">Template</Badge>
          </div>
          <p className="text-meta text-text-subtle">
            {CAMPAIGN_KIND_LABELS[t.kind]} · {t.items.filter((i) => i.kind === 'broadcast').length}{' '}
            broadcasts · {t.items.filter((i) => i.kind === 'workflow').length} workflows
            {t.goal.metric !== 'none'
              ? ` · goal ${n(t.goal.target)} ${CAMPAIGN_GOAL_LABELS[t.goal.metric].toLowerCase()}`
              : ''}
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void use(t)}>
              <Plus /> Use template
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onOpen(t.id)}>
              Open
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── tracked links ─────────────────────────────────────────────────────────

function LinksView({
  api,
  tick,
  campaignId,
  utmCampaign,
}: {
  api: CampaignsApi;
  tick: number;
  campaignId: string | null;
  utmCampaign?: string;
}) {
  const [own, setOwn] = React.useState(0);
  const { data, error } = useLoad<TrackedLink[]>(
    () => api.links(campaignId ?? ''),
    [api, tick, own, campaignId],
  );
  const { data: campaigns } = useLoad<Campaign[]>(
    () => (campaignId ? Promise.resolve([]) : api.list('')),
    [api, tick, campaignId],
  );
  const [editing, setEditing] = React.useState<TrackedLink | 'new' | null>(null);
  const [qr, setQr] = React.useState<TrackedLink | null>(null);
  const names = new Map((campaigns ?? []).map((c) => [c.id, c.name]));
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-meta text-text-subtle">
          Short links with UTM tags for posts, ads, print and QR codes. Visits and QR scans are
          counted per day; nothing about the visitor is stored, and link-preview bots aren’t
          counted.
        </p>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setEditing('new')}
          data-testid="link-new"
        >
          <Plus /> New tracked link
        </Button>
      </div>
      {!data ? (
        error ? (
          <StateView state="error" description={error} />
        ) : (
          <StateView state="loading" title="Loading links" />
        )
      ) : data.length ? (
        <div className="grid gap-2">
          {data.map((l) => (
            <LinkRow
              key={l.id}
              l={l}
              campaignName={l.campaignId ? names.get(l.campaignId) : undefined}
              onQr={() => setQr(l)}
              onEdit={() => setEditing(l)}
              onRemoved={() => setOwn((x) => x + 1)}
              api={api}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-4 text-center text-meta text-text-subtle">
          No tracked links yet.
        </p>
      )}
      {editing ? (
        <LinkForm
          api={api}
          link={editing === 'new' ? null : editing}
          campaignId={campaignId}
          utmCampaign={utmCampaign}
          campaigns={campaigns ?? []}
          onClose={() => setEditing(null)}
          onSaved={(l) => {
            setEditing(null);
            setOwn((x) => x + 1);
            if (!editing || editing === 'new') setQr(l);
          }}
        />
      ) : null}
      {qr ? <QrDialog link={qr} onClose={() => setQr(null)} /> : null}
    </div>
  );
}

function Spark({ days }: { days: TrackedLink['days'] }) {
  const max = Math.max(1, ...days.map((d) => d.visits + d.scans));
  return (
    <div className="flex h-8 items-end gap-px" aria-hidden title="Last 30 days">
      {days.map((d) => (
        <span
          key={d.date}
          className="w-1 rounded-t-sm bg-accent/70"
          style={{
            height: `${Math.max(4, ((d.visits + d.scans) / max) * 100)}%`,
            opacity: d.visits + d.scans ? 1 : 0.25,
          }}
        />
      ))}
    </div>
  );
}

function LinkRow({
  l,
  campaignName,
  onQr,
  onEdit,
  onRemoved,
  api,
}: {
  l: TrackedLink;
  campaignName?: string;
  onQr: () => void;
  onEdit: () => void;
  onRemoved: () => void;
  api: CampaignsApi;
}) {
  const { toast } = useToast();
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3"
      data-testid="link-row"
    >
      <span className="grid size-10 place-items-center rounded-lg bg-surface-2 text-accent">
        <Link2 className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-label font-semibold text-text">{l.name}</span>
          {campaignName ? <Badge>{campaignName}</Badge> : null}
          {l.utm.source ? <Badge tone="accent">{l.utm.source}</Badge> : null}
        </div>
        <button
          type="button"
          className="block max-w-full truncate text-meta text-accent hover:underline"
          onClick={() => void copyText(l.shortUrl, toast)}
          title="Copy the short link"
        >
          {l.shortUrl}
        </button>
        <div className="truncate text-meta text-text-subtle" title={l.landingUrl}>
          → {l.landingUrl}
        </div>
      </div>
      <Spark days={l.days} />
      <div className="grid grid-cols-2 gap-3 text-center text-meta">
        <div>
          <div className="font-semibold tabular-nums text-text">{n(l.visits)}</div>
          <div className="text-text-subtle">Visits</div>
        </div>
        <div>
          <div className="font-semibold tabular-nums text-text">{n(l.scans)}</div>
          <div className="text-text-subtle">QR scans</div>
        </div>
      </div>
      <div className="flex gap-1">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`Copy ${l.name}`}
          onClick={() => void copyText(l.shortUrl, toast)}
        >
          <Copy />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label={`QR code for ${l.name}`} onClick={onQr}>
          <QrCode />
        </Button>
        {l.can.edit ? (
          <>
            <Button size="icon-sm" variant="ghost" aria-label={`Edit ${l.name}`} onClick={onEdit}>
              <Pencil />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Delete ${l.name}`}
              onClick={async () => {
                if (
                  !window.confirm(
                    `Delete “${l.name}”? The short link and its QR code stop working.`,
                  )
                )
                  return;
                try {
                  await api.removeLink(l.id);
                  onRemoved();
                } catch (e) {
                  toast({ title: 'Couldn’t delete', description: errText(e), tone: 'danger' });
                }
              }}
            >
              <Trash2 />
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function LinkForm({
  api,
  link,
  campaignId,
  utmCampaign,
  campaigns,
  onClose,
  onSaved,
}: {
  api: CampaignsApi;
  link: TrackedLink | null;
  campaignId: string | null;
  utmCampaign?: string;
  campaigns: Campaign[];
  onClose: () => void;
  onSaved: (l: TrackedLink) => void;
}) {
  const [name, setName] = React.useState(link?.name ?? '');
  const [url, setUrl] = React.useState(link?.url ?? 'https://');
  const [cid, setCid] = React.useState(link?.campaignId ?? campaignId ?? '');
  const [utm, setUtm] = React.useState<Utm>(
    link?.utm ?? { source: '', medium: '', campaign: utmCampaign ?? '', term: '', content: '' },
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const setU = (k: keyof Utm, v: string) => setUtm((u) => ({ ...u, [k]: v }));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = { name, url, campaignId: cid || null, utm };
      onSaved(link ? await api.updateLink(link.id, body) : await api.createLink(body));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const Presets = ({ k, list }: { k: keyof Utm; list: readonly string[] }) => (
    <div className="mt-1 flex flex-wrap gap-1">
      {list.map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={utm[k] === p}
          onClick={() => setU(k, p)}
          className={cn(
            'rounded-full border px-2 py-0.5 text-[11px]',
            utm[k] === p ? 'border-accent bg-accent/10 text-text' : 'border-border text-text-muted',
          )}
        >
          {p}
        </button>
      ))}
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={link ? 'Edit tracked link' : 'New tracked link'}
        description="People open the short link (or scan its QR code) and land on your page with these UTM tags, so your website analytics see where they came from too."
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Name" htmlFor="lf-name">
              <Input
                id="lf-name"
                value={name}
                maxLength={100}
                placeholder="Instagram bio"
                onChange={(e) => setName(e.target.value)}
                required
              />
            </Field>
            {campaignId ? null : (
              <Field label="Campaign" htmlFor="lf-campaign">
                <select
                  id="lf-campaign"
                  className={selectCls}
                  value={cid}
                  onChange={(e) => {
                    setCid(e.target.value);
                    const c = campaigns.find((x) => x.id === e.target.value);
                    if (c && !utm.campaign) setU('campaign', c.utmCampaign);
                  }}
                >
                  <option value="">None</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <Field label="Where it goes" htmlFor="lf-url">
            <Input
              id="lf-url"
              type="url"
              value={url}
              maxLength={2000}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Field label="utm_source" htmlFor="lf-src">
                <Input
                  id="lf-src"
                  value={utm.source}
                  maxLength={80}
                  onChange={(e) => setU('source', e.target.value)}
                />
              </Field>
              <Presets k="source" list={UTM_SOURCE_PRESETS} />
            </div>
            <div>
              <Field label="utm_medium" htmlFor="lf-med">
                <Input
                  id="lf-med"
                  value={utm.medium}
                  maxLength={80}
                  onChange={(e) => setU('medium', e.target.value)}
                />
              </Field>
              <Presets k="medium" list={UTM_MEDIUM_PRESETS} />
            </div>
            <Field label="utm_campaign" htmlFor="lf-camp">
              <Input
                id="lf-camp"
                value={utm.campaign}
                maxLength={80}
                onChange={(e) => setU('campaign', e.target.value)}
              />
            </Field>
            <Field label="utm_content (optional)" htmlFor="lf-content">
              <Input
                id="lf-content"
                value={utm.content}
                maxLength={80}
                placeholder="poster_a"
                onChange={(e) => setU('content', e.target.value)}
              />
            </Field>
            <Field label="utm_term (optional)" htmlFor="lf-term">
              <Input
                id="lf-term"
                value={utm.term}
                maxLength={80}
                onChange={(e) => setU('term', e.target.value)}
              />
            </Field>
          </div>
          <div className="rounded-lg bg-surface-2 p-3 text-meta">
            <div className="text-text-subtle">People land on</div>
            <div className="break-all text-text">{withUtmTags(url, utm)}</div>
          </div>
          {error ? (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} data-testid="link-save">
              {link ? 'Save' : 'Create link'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function QrDialog({ link, onClose }: { link: TrackedLink; onClose: () => void }) {
  const { toast } = useToast();
  const svg = React.useMemo(() => qrSvg(link.qrUrl, '#111827'), [link.qrUrl]);
  const file = utmSlug(link.name) || 'qr';
  const download = (href: string, ext: string) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = `${file}-qr.${ext}`;
    a.click();
  };
  const png = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 1024;
      c.getContext('2d')!.drawImage(img, 0, 0, 1024, 1024);
      download(c.toDataURL('image/png'), 'png');
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={`QR code: ${link.name}`}
        description="Scans of this code are counted apart from link visits. Print it on flyers, packaging, posters or event stands."
        className="max-w-md"
      >
        <div
          className="mx-auto w-64 overflow-hidden rounded-xl border border-border bg-white p-2"
          role="img"
          aria-label={`QR code that opens ${link.shortUrl}`}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <p className="mt-3 break-all text-center text-meta text-text-subtle">{link.qrUrl}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button size="sm" onClick={png}>
            <Download /> PNG
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              download(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, 'svg')
            }
          >
            <Download /> SVG
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void copyText(link.qrUrl, toast)}>
            <Copy /> Copy link
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
