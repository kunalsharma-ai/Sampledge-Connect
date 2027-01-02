'use client';
import * as React from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  LayoutDashboard,
  ListFilter,
  Mail,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  MessagesSquare,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  ShieldOff,
  Trash2,
  Upload,
  UsersRound,
  X,
} from 'lucide-react';
import {
  BROADCAST_STATUS_LABELS,
  CHANNEL_GUIDES,
  CONSENT_CHANNELS,
  EMPTY_NETWORK_RULES,
  LIFECYCLE_LABELS,
  LIFECYCLE_STAGES,
  MESSAGE_VARIABLES,
  MarketingTemplateSchema,
  REMINDER_WHO_LABELS,
  SKIP_LABELS,
  SUPPRESSION_LABELS,
  TEMPLATE_LANGUAGES,
  WA_STATUS_LABELS,
  fillVariables,
  networkUserIdOf,
  type AudienceRules,
  type Broadcast,
  type BroadcastChannel,
  type BroadcastEstimate,
  type BroadcastInput,
  type BroadcastRecipient,
  type BroadcastStatus,
  type ChannelStatus,
  type ContactImportResult,
  type MarketingAudience,
  type MarketingOverview,
  type MarketingSettingsView,
  type MarketingTemplate,
  type MarketingTemplateInput,
  type NetworkAudienceRules,
  type NetworkReachOptions,
  type Suppression,
  type ConsentChannel,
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
  TimeSelect,
} from '@sampledge/ui';
import { useBusinessChange } from '@/lib/business';
import { useBroadcastsApi, type BroadcastsApi } from '@/lib/broadcasts';
import { NetworkRulesEditor } from './network-audience';
import { AnswerBars, DeliveryEditor, afterLabel, batchLabel } from './broadcast-delivery';

type Tab = 'overview' | 'broadcasts' | 'audiences' | 'templates' | 'channels';
type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const CHANNELS: BroadcastChannel[] = ['sampconnect', 'whatsapp', 'email', 'sms'];
const CH_ICON: Record<BroadcastChannel, React.ComponentType<{ className?: string }>> = {
  sampconnect: MessagesSquare,
  whatsapp: MessageCircle,
  email: Mail,
  sms: MessageSquareText,
};
const STATUS_TONE: Record<BroadcastStatus, Tone> = {
  draft: 'neutral',
  pending_approval: 'warning',
  scheduled: 'accent',
  sending: 'accent',
  paused: 'warning',
  completed: 'success',
  cancelled: 'neutral',
};
const selectCls =
  'h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '—';
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const SEND_LABELS: Record<BroadcastRecipient['status'], string> = {
  asked: 'Asked first',
  queued: 'Waiting',
  sending: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Failed',
  skipped: 'Skipped',
  paused: 'Paused',
  cancelled: 'Cancelled',
};
const SAMPLE: Record<string, string> = Object.fromEntries(
  MESSAGE_VARIABLES.map((v) => [v.key, v.example]),
);

/**
 * Business → Broadcasts (docs/broadcasts.md): messages to the people of your network
 * inside SampConnect, and to opted-in customers on WhatsApp (Meta's Cloud API), email (your own mail server) and SMS (your provider). Everything here is
 * live data; channels that are not connected say so and link to where they are set up.
 */
export function BroadcastsScreen({
  canManage,
  onOpenCrmContact,
  onOpenIntegrations,
  focusId,
  onFocusHandled,
}: {
  canManage: boolean;
  onOpenCrmContact?: (id: string) => void;
  onOpenIntegrations?: () => void;
  /** Opens this broadcast (e.g. from a campaign). */
  focusId?: string | null;
  onFocusHandled?: () => void;
}) {
  const api = useBroadcastsApi();
  const [tab, setTab] = React.useState<Tab>('overview');
  const [tick, setTick] = React.useState(0);
  const refresh = React.useCallback(() => setTick((t) => t + 1), []);
  useBusinessChange(['broadcasts', 'audiences', 'templates', 'marketing', 'contacts'], refresh);
  const [compose, setCompose] = React.useState<Broadcast | 'new' | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!focusId) return;
    setTab('broadcasts');
    setOpenId(focusId);
    onFocusHandled?.();
  }, [focusId, onFocusHandled]);

  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'broadcasts', label: 'Broadcasts', icon: Megaphone },
    { id: 'audiences', label: 'Audiences', icon: UsersRound },
    { id: 'templates', label: 'Templates', icon: FileText },
    { id: 'channels', label: 'Channels & rules', icon: Settings2 },
  ];

  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Broadcasts"
      data-testid="broadcasts-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,var(--sec-from),var(--sec-via))] text-white shadow-sm">
          <Megaphone className="size-4" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">Broadcasts</h1>
          <p className="text-meta text-text-subtle">
            Announcements, surveys and offers on SampConnect, WhatsApp, email and SMS, with
            approvals and live tracking
          </p>
        </div>
        <div className="flex-1" />
        <Button size="sm" onClick={() => setCompose('new')} data-testid="broadcast-new">
          <Plus /> New broadcast
        </Button>
      </header>
      <nav
        className="scrollbar-none scroll-fade-x flex gap-1 overflow-x-auto border-b border-border px-3 md:px-5"
        aria-label="Broadcast sections"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
            data-testid={`broadcasts-tab-${t.id}`}
            className={cn(
              'relative flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-label transition-colors',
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
        {tab === 'overview' ? (
          <Overview
            api={api}
            tick={tick}
            onOpen={setOpenId}
            onTab={setTab}
            onOpenIntegrations={onOpenIntegrations}
          />
        ) : tab === 'broadcasts' ? (
          <BroadcastList api={api} tick={tick} onOpen={setOpenId} />
        ) : tab === 'audiences' ? (
          <Audiences api={api} tick={tick} onOpenCrmContact={onOpenCrmContact} />
        ) : tab === 'templates' ? (
          <Templates api={api} tick={tick} />
        ) : (
          <Channels
            api={api}
            tick={tick}
            canManage={canManage}
            onOpenIntegrations={onOpenIntegrations}
          />
        )}
      </div>
      {compose ? (
        <Composer
          api={api}
          initial={compose === 'new' ? null : compose}
          tick={tick}
          canManage={canManage}
          onOpenIntegrations={onOpenIntegrations}
          onClose={() => setCompose(null)}
          onSaved={(b) => {
            setCompose(null);
            setOpenId(b.id);
            refresh();
          }}
        />
      ) : null}
      {openId ? (
        <BroadcastDetail
          api={api}
          id={openId}
          tick={tick}
          onClose={() => setOpenId(null)}
          onEdit={(b) => {
            setOpenId(null);
            setCompose(b);
          }}
          onOpen={setOpenId}
          onOpenCrmContact={onOpenCrmContact}
        />
      ) : null}
    </main>
  );
}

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

function Loading({ data, error, label }: { data: unknown; error: string | null; label: string }) {
  if (data) return null;
  return error ? (
    <StateView state="error" description={error} />
  ) : (
    <StateView state="loading" title={label} />
  );
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="text-meta text-text-subtle">{label}</div>
      <div className="mt-1 font-display text-h2 tabular-nums text-text">{value}</div>
      {hint ? <div className="text-meta text-text-muted">{hint}</div> : null}
    </div>
  );
}

function ChannelChip({ ch }: { ch: BroadcastChannel }) {
  const Icon = CH_ICON[ch];
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-meta text-text-muted">
      <Icon className="size-3.5" /> {CHANNEL_GUIDES[ch].label}
    </span>
  );
}

// ─── overview ──────────────────────────────────────────────────────────────

function Overview({
  api,
  tick,
  onOpen,
  onTab,
  onOpenIntegrations,
}: {
  api: BroadcastsApi;
  tick: number;
  onOpen: (id: string) => void;
  onTab: (t: Tab) => void;
  onOpenIntegrations?: () => void;
}) {
  const { data, error } = useLoad<MarketingOverview>(() => api.overview(), [api, tick]);
  if (!data) return <Loading data={data} error={error} label="Loading broadcasts" />;
  const l = data.last30;
  return (
    <div
      className="mx-auto grid w-full max-w-6xl gap-5 p-4 md:p-6"
      data-testid="broadcasts-overview"
    >
      {data.waitingForYou ? (
        <button
          type="button"
          onClick={() => onTab('broadcasts')}
          className="flex items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-start text-label text-text"
        >
          <CheckCircle2 className="size-4 text-warning" />
          {data.waitingForYou} broadcast{data.waitingForYou === 1 ? '' : 's'} waiting for your
          approval
        </button>
      ) : null}
      <section>
        <h2 className="mb-2 text-label font-semibold text-text">Last 30 days</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
          <Stat label="Broadcasts" value={l.broadcasts} />
          <Stat label="Sent" value={l.sent} />
          <Stat
            label="Delivered"
            value={l.delivered}
            hint={l.delivered ? pct(l.delivered, l.sent) : 'SampConnect and WhatsApp receipts'}
          />
          <Stat
            label="Read / opened"
            value={l.read}
            hint={l.read ? pct(l.read, l.sent) : 'Receipts, or email opens if on'}
          />
          <Stat label="Clicked" value={l.clicked} hint={pct(l.clicked, l.sent)} />
          <Stat label="Replied" value={l.replied} />
          <Stat
            label="Unsubscribed"
            value={l.unsubscribed}
            hint={l.failed ? `${l.failed} failed` : undefined}
          />
        </div>
      </section>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {data.channels.map((c) => {
          const Icon = CH_ICON[c.channel];
          return (
            <div
              key={c.channel}
              className="rounded-xl border border-border bg-surface p-4"
              data-testid={`channel-${c.channel}`}
            >
              <div className="flex items-center gap-2">
                <Icon className="size-4 text-text-muted" />
                <span className="text-label font-semibold text-text">
                  {CHANNEL_GUIDES[c.channel].label}
                </span>
                <div className="flex-1" />
                <Badge tone={c.connected ? 'success' : 'warning'}>
                  {c.connected ? 'Ready' : 'Not set up'}
                </Badge>
              </div>
              <div className="mt-2 text-meta text-text-muted">
                {c.channel === 'sampconnect'
                  ? `${data.optedIn[c.channel]} people said yes to offers`
                  : `${data.optedIn[c.channel]} of ${data.contacts} contacts opted in`}
              </div>
              {c.connected ? (
                c.sender ? (
                  <div className="mt-1 text-meta text-text-subtle">Sends as {c.sender}</div>
                ) : null
              ) : (
                <p className="mt-2 text-meta text-text-muted">{c.problem}</p>
              )}
              {!c.connected && c.channel === 'sampconnect' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-3"
                  onClick={() => onTab('channels')}
                >
                  Turn on
                </Button>
              ) : !c.connected && onOpenIntegrations ? (
                <Button size="sm" variant="secondary" className="mt-3" onClick={onOpenIntegrations}>
                  Open Integrations
                </Button>
              ) : null}
            </div>
          );
        })}
      </section>
      <section>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-label font-semibold text-text">Recent broadcasts</h2>
          <div className="flex-1" />
          <Button size="sm" variant="ghost" onClick={() => onTab('broadcasts')}>
            See all
          </Button>
        </div>
        {data.recent.length ? (
          <div className="grid gap-2">
            {data.recent.map((b) => (
              <BroadcastRow key={b.id} b={b} onOpen={onOpen} />
            ))}
          </div>
        ) : (
          <StateView
            state="empty"
            title="No broadcasts yet"
            description="Pick an audience, write a template, then create a broadcast."
          />
        )}
        <p className="mt-3 text-meta text-text-subtle">
          {data.suppressed === 1
            ? '1 address on your opt-out list never gets'
            : `${data.suppressed} addresses on your opt-out list never get`}{' '}
          marketing.
        </p>
      </section>
    </div>
  );
}

function BroadcastRow({ b, onOpen }: { b: Broadcast; onOpen: (id: string) => void }) {
  const s = b.stats;
  return (
    <button
      type="button"
      onClick={() => onOpen(b.id)}
      className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3 text-start hover:bg-surface-2"
      data-testid="broadcast-row"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-label font-semibold text-text">{b.name}</span>
          <Badge tone={STATUS_TONE[b.status]}>{BROADCAST_STATUS_LABELS[b.status]}</Badge>
          {b.problem ? <Badge tone="danger">Needs attention</Badge> : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {b.content.map((c) => (
            <ChannelChip key={c.channel} ch={c.channel} />
          ))}
          <span className="text-meta text-text-subtle">
            {b.status === 'scheduled' && b.nextRunAt
              ? `Sends ${when(b.nextRunAt)}`
              : `Updated ${when(b.updatedAt)}`}{' '}
            · by {b.createdBy?.displayName}
          </span>
        </div>
      </div>
      {s.recipients ? (
        <div className="grid grid-cols-4 gap-4 text-center text-meta">
          {[
            ['Sent', s.sent],
            ['Read', s.read],
            ['Clicked', s.clicked],
            ['Failed', s.failed],
          ].map(([k, v]) => (
            <div key={k as string}>
              <div className="font-semibold tabular-nums text-text">{v}</div>
              <div className="text-text-subtle">{k}</div>
            </div>
          ))}
        </div>
      ) : null}
    </button>
  );
}

// ─── broadcasts ────────────────────────────────────────────────────────────

function BroadcastList({
  api,
  tick,
  onOpen,
}: {
  api: BroadcastsApi;
  tick: number;
  onOpen: (id: string) => void;
}) {
  const [filter, setFilter] = React.useState('');
  const { data, error } = useLoad<Broadcast[]>(() => api.list(filter), [api, tick, filter]);
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-3 p-4 md:p-6">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
        {[
          ['', 'All'],
          ['active', 'Waiting & sending'],
          ['drafts', 'Drafts'],
          ['done', 'Finished'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id!)}
            className={cn(
              'rounded-full border px-3 py-1 text-meta',
              filter === id
                ? 'border-accent bg-accent/10 text-text'
                : 'border-border text-text-muted',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {!data ? (
        <Loading data={data} error={error} label="Loading broadcasts" />
      ) : data.length ? (
        data.map((b) => <BroadcastRow key={b.id} b={b} onOpen={onOpen} />)
      ) : (
        <StateView
          state="empty"
          title="Nothing here"
          description="New broadcasts start as drafts."
        />
      )}
    </div>
  );
}

/**
 * One channel of a broadcast: which saved message goes out on it. Without a message to pick or
 * with a channel that cannot send yet, it says so with the way forward instead of an empty list.
 */
function ChannelChoice({
  ch,
  status,
  templates,
  picked,
  canManage,
  onPick,
  onWrite,
  onTurnOn,
  onSetUp,
}: {
  ch: BroadcastChannel;
  status: ChannelStatus | undefined;
  templates: MarketingTemplate[] | null;
  picked: string;
  canManage: boolean;
  onPick: (templateId: string | null) => void;
  onWrite: () => void;
  onTurnOn: () => void;
  onSetUp?: () => void;
}) {
  const label = CHANNEL_GUIDES[ch].label;
  const opts = (templates ?? []).filter((t) => t.channel === ch);
  const off = status && !status.connected;
  if (!templates || !status)
    return <span className="min-w-0 flex-1 text-meta text-text-subtle">Loading…</span>;
  return (
    <div className="grid min-w-0 flex-1 gap-1.5" data-testid={`channel-choice-${ch}`}>
      {off ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-40 flex-1 text-meta text-text-muted">
            {ch === 'sampconnect' ? 'SampConnect is switched off for broadcasts.' : status.problem}
            {ch === 'sampconnect'
              ? canManage
                ? ''
                : ' Ask the owner or a Business manager to switch it on in Channels & rules.'
              : onSetUp
                ? ''
                : '. Ask your workspace owner to do this.'}
          </p>
          {ch === 'sampconnect' && canManage ? (
            <Button size="sm" variant="secondary" onClick={onTurnOn}>
              Turn on
            </Button>
          ) : ch !== 'sampconnect' && onSetUp ? (
            <Button size="sm" variant="secondary" onClick={onSetUp}>
              Set up {label}
            </Button>
          ) : null}
        </div>
      ) : null}
      {off && !picked ? null : opts.length ? (
        <>
          <select
            aria-label={`${label} message`}
            className={cn(selectCls, 'min-w-0')}
            value={picked}
            onChange={(e) =>
              e.target.value === WRITE_NEW ? onWrite() : onPick(e.target.value || null)
            }
          >
            <option value="">Don’t use {label}</option>
            {opts.map((t) => (
              <option key={t.id} value={t.id} disabled={!t.usable}>
                {t.name}
                {t.usable
                  ? ''
                  : ` (${t.whatsapp ? WA_STATUS_LABELS[t.whatsapp.status] : 'not ready'})`}
              </option>
            ))}
            <option value={WRITE_NEW}>Write a new message…</option>
          </select>
          {opts.some((t) => t.usable) ? null : (
            <p className="text-meta text-text-muted">
              {ch === 'whatsapp'
                ? 'Meta has to approve a WhatsApp message before you can pick it. Send it for review in the Templates tab.'
                : 'None of these messages is ready to send.'}
            </p>
          )}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-40 flex-1 text-meta text-text-muted">
            No {label} message yet. Write one to use this channel.
          </p>
          <Button size="sm" onClick={onWrite} data-testid={`channel-write-${ch}`}>
            <Plus /> Write message
          </Button>
        </div>
      )}
    </div>
  );
}
const WRITE_NEW = '__new__';

function Composer({
  api,
  initial,
  tick,
  canManage,
  onOpenIntegrations,
  onClose,
  onSaved,
}: {
  api: BroadcastsApi;
  initial: Broadcast | null;
  tick: number;
  canManage: boolean;
  onOpenIntegrations?: () => void;
  onClose: () => void;
  onSaved: (b: Broadcast) => void;
}) {
  const { toast } = useToast();
  const { data: audiences } = useLoad<MarketingAudience[]>(() => api.audiences(), [api]);
  const [own, setOwn] = React.useState(0);
  const { data: templates, error: templatesError } = useLoad<MarketingTemplate[]>(
    () => api.templates(),
    [api, tick, own],
  );
  const { data: channels, error: channelsError } = useLoad<ChannelStatus[]>(
    () => api.channels(),
    [api, tick, own],
  );
  const [write, setWrite] = React.useState<BroadcastChannel | null>(null);
  const [d, setD] = React.useState<
    BroadcastInput & { schedule: NonNullable<BroadcastInput['schedule']> }
  >(() => ({
    name: initial?.name ?? '',
    audienceIds: initial?.audienceIds ?? [],
    excludeAudienceIds: initial?.excludeAudienceIds ?? [],
    content: initial?.content ?? [],
    schedule: initial?.schedule ?? { kind: 'now' },
    fallback: initial?.fallback ?? 'there',
    utmCampaign: initial?.utmCampaign ?? '',
    batch: initial?.batch ?? null,
    reminders: initial?.reminders ?? [],
    askFirst: initial?.askFirst ?? false,
    trackDone: initial?.trackDone ?? false,
  }));
  const [busy, setBusy] = React.useState(false);
  const toggle = (k: 'audienceIds' | 'excludeAudienceIds', id: string) =>
    setD({ ...d, [k]: d[k]!.includes(id) ? d[k]!.filter((x) => x !== id) : [...d[k]!, id] });
  const content = d.content ?? [];
  const setChannel = (ch: BroadcastChannel, templateId: string | null) => {
    const rest = content.filter((c) => c.channel !== ch);
    setD({ ...d, content: templateId ? [...rest, { channel: ch, templateId }] : rest });
  };
  const turnOn = async () => {
    try {
      const {
        whatsappWebhookUrl: _u,
        canEdit: _c,
        doneUrl: _d,
        dailyLimit: _l,
        ...settings
      } = await api.settings();
      await api.saveSettings({ ...settings, sampconnect: true });
      toast({ title: 'SampConnect is on', tone: 'success' });
      setOwn((x) => x + 1);
    } catch (e) {
      toast({ title: 'Couldn’t turn it on', description: errText(e), tone: 'danger' });
    }
  };
  const [prio, setPrio] = React.useState<BroadcastChannel[]>(() => [
    ...content.map((c) => c.channel),
    ...CHANNELS.filter((c) => !content.some((x) => x.channel === c)),
  ]);
  const order = (ch: BroadcastChannel) => prio.indexOf(ch);
  const s = d.schedule;
  const localDt = (iso: string | null | undefined) => {
    if (!iso) return '';
    const x = new Date(iso);
    return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  const save = async (then: (b: Broadcast) => void = onSaved) => {
    setBusy(true);
    try {
      const body = {
        ...d,
        name: d.name.trim() || 'Untitled broadcast',
        reminders:
          d.schedule.kind === 'repeat'
            ? []
            : (d.reminders ?? []).map((r) => ({
                ...r,
                content: r.content?.filter((c) => content.some((x) => x.channel === c.channel)),
              })),
        content: [...content].sort((a, b) => order(a.channel) - order(b.channel)),
      };
      const b = initial ? await api.update(initial.id, body) : await api.create(body);
      toast({ title: 'Draft saved', tone: 'success' });
      then(b);
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={initial ? 'Edit broadcast' : 'New broadcast'}
        description="Saved as a draft. You check who it reaches before it goes out."
        className="w-[min(720px,calc(100vw-2rem))]"
      >
        <div
          className="grid max-h-[70vh] gap-4 overflow-y-auto pe-1"
          data-testid="broadcast-composer"
        >
          <Field label="Name" htmlFor="bc-name">
            <Input
              id="bc-name"
              value={d.name}
              onChange={(e) => setD({ ...d, name: e.target.value })}
              placeholder="Diwali offer 2026"
            />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-label text-text">Send to</legend>
            {audiences?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {audiences.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={d.audienceIds!.includes(a.id)}
                    onClick={() => toggle('audienceIds', a.id)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-meta',
                      d.audienceIds!.includes(a.id)
                        ? 'border-accent bg-accent/10 text-text'
                        : 'border-border text-text-muted',
                    )}
                  >
                    {a.name} · {a.size}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-meta text-text-muted">Make an audience first (Audiences tab).</p>
            )}
            {audiences && audiences.length > 1 ? (
              <details className="mt-2 text-meta text-text-muted">
                <summary className="cursor-pointer">Leave out people in…</summary>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {audiences
                    .filter((a) => !d.audienceIds!.includes(a.id))
                    .map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={d.excludeAudienceIds!.includes(a.id)}
                        onClick={() => toggle('excludeAudienceIds', a.id)}
                        className={cn(
                          'rounded-full border px-3 py-1',
                          d.excludeAudienceIds!.includes(a.id)
                            ? 'border-danger bg-danger/10 text-text'
                            : 'border-border',
                        )}
                      >
                        {a.name}
                      </button>
                    ))}
                </div>
              </details>
            ) : null}
          </fieldset>
          <fieldset>
            <legend className="mb-1 text-label text-text">Channels, in order</legend>
            <p className="mb-2 text-meta text-text-muted">
              Each person gets the first channel they opted in to and can be reached on. Nobody gets
              more than one. SampConnect reaches “From SampConnect” audiences, the others your CRM
              contacts.
            </p>
            {templatesError || channelsError ? (
              <p className="mb-2 text-meta text-danger">
                Couldn’t load your channels: {templatesError ?? channelsError}
              </p>
            ) : null}
            <div className="grid gap-2">
              {prio.map((ch, i) => {
                const picked = content.find((c) => c.channel === ch)?.templateId ?? '';
                return (
                  <div
                    key={ch}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2"
                  >
                    <span className="w-5 text-center text-meta text-text-subtle">{i + 1}</span>
                    <ChannelChip ch={ch} />
                    <ChannelChoice
                      ch={ch}
                      status={channels?.find((x) => x.channel === ch)}
                      templates={templates}
                      picked={picked}
                      canManage={canManage}
                      onPick={(id) => setChannel(ch, id)}
                      onWrite={() => setWrite(ch)}
                      onTurnOn={() => void turnOn()}
                      onSetUp={
                        // Keeps what was filled in: the draft is saved before leaving.
                        onOpenIntegrations ? () => void save(onOpenIntegrations) : undefined
                      }
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={i === 0}
                      aria-label={`Move ${CHANNEL_GUIDES[ch].label} up`}
                      onClick={() =>
                        setPrio(prio.map((x, j) => (j === i - 1 ? ch : j === i ? prio[i - 1]! : x)))
                      }
                    >
                      ↑
                    </Button>
                  </div>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-label text-text">When</legend>
            <select
              aria-label="When"
              className={selectCls}
              value={s.kind}
              onChange={(e) => setD({ ...d, schedule: { ...s, kind: e.target.value as 'now' } })}
            >
              <option value="now">As soon as it is approved</option>
              <option value="at">At a set time</option>
              <option value="local">At a time in each contact’s own time zone</option>
              <option value="repeat">Repeat</option>
            </select>
            {s.kind === 'at' || s.kind === 'repeat' ? (
              <Input
                type="datetime-local"
                aria-label="Send at"
                value={localDt(s.at)}
                onChange={(e) =>
                  setD({
                    ...d,
                    schedule: {
                      ...s,
                      at: e.target.value ? new Date(e.target.value).toISOString() : null,
                    },
                  })
                }
              />
            ) : null}
            {s.kind === 'local' ? (
              <div className="flex gap-2">
                <Input
                  type="date"
                  aria-label="Day"
                  value={s.localDate ?? ''}
                  onChange={(e) =>
                    setD({ ...d, schedule: { ...s, localDate: e.target.value || null } })
                  }
                />
                <TimeSelect
                  aria-label="Time"
                  value={s.localTime ?? ''}
                  onChange={(e) =>
                    setD({ ...d, schedule: { ...s, localTime: e.target.value || null } })
                  }
                />
              </div>
            ) : null}
            {s.kind === 'repeat' ? (
              <div className="flex gap-2">
                <select
                  aria-label="Every"
                  className={selectCls}
                  value={s.every ?? ''}
                  onChange={(e) =>
                    setD({ ...d, schedule: { ...s, every: (e.target.value || null) as 'day' } })
                  }
                >
                  <option value="">How often…</option>
                  <option value="day">Every day</option>
                  <option value="week">Every week</option>
                  <option value="month">Every month</option>
                </select>
                <Input
                  type="number"
                  min={2}
                  max={52}
                  aria-label="Times"
                  placeholder="Times"
                  value={s.times ?? ''}
                  onChange={(e) =>
                    setD({
                      ...d,
                      schedule: { ...s, times: e.target.value ? Number(e.target.value) : null },
                    })
                  }
                />
              </div>
            ) : null}
            {s.kind === 'local' ? (
              <p className="text-meta text-text-muted">
                Uses each contact’s time zone from the CRM, else your business profile’s.
              </p>
            ) : null}
          </fieldset>
          <DeliveryEditor
            batch={d.batch ?? null}
            reminders={(d.reminders ?? []) as Broadcast['reminders']}
            channels={content.map((c) => c.channel)}
            templates={templates ?? []}
            repeating={s.kind === 'repeat'}
            onBatch={(batch) => setD({ ...d, batch })}
            onReminders={(reminders) => setD({ ...d, reminders })}
          />
          {content.some((c) => c.channel === 'sampconnect') ? (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-label text-text">On SampConnect</legend>
              <label className="flex items-start gap-2 text-label text-text">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={!!d.askFirst}
                  onChange={(e) => setD({ ...d, askFirst: e.target.checked })}
                />
                <span>
                  Ask first
                  <span className="block text-meta text-text-muted">
                    For offers: people who never answered get one question, “Do you want offers from
                    us?”. The offer follows only when they say Yes.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-label text-text">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={!!d.trackDone}
                  onChange={(e) => setD({ ...d, trackDone: e.target.checked })}
                />
                <span>
                  See who finished
                  <span className="block text-meta text-text-muted">
                    For surveys on your own page: links carry a reference that your end page sends
                    back (Channels & rules has the address).
                  </span>
                </span>
              </label>
            </fieldset>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="When a value is missing, write"
              htmlFor="bc-fallback"
              hint="e.g. Hi {{first_name}} → Hi there"
            >
              <Input
                id="bc-fallback"
                value={d.fallback}
                onChange={(e) => setD({ ...d, fallback: e.target.value })}
              />
            </Field>
            <Field label="UTM campaign for links (optional)" htmlFor="bc-utm">
              <Input
                id="bc-utm"
                value={d.utmCampaign}
                onChange={(e) => setD({ ...d, utmCampaign: e.target.value })}
                placeholder="diwali26"
              />
            </Field>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !d.name.trim()}
            onClick={() => void save()}
            data-testid="broadcast-save"
          >
            {busy ? 'Saving…' : 'Save draft'}
          </Button>
        </div>
        {write ? (
          <TemplateDialog
            api={api}
            initial={null}
            channel={write}
            onClose={() => setWrite(null)}
            onSaved={(t) => {
              setWrite(null);
              setOwn((x) => x + 1);
              if (t.usable) setChannel(t.channel, t.id);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function BroadcastDetail({
  api,
  id,
  tick,
  onClose,
  onEdit,
  onOpen,
  onOpenCrmContact,
}: {
  api: BroadcastsApi;
  id: string;
  tick: number;
  onClose: () => void;
  onEdit: (b: Broadcast) => void;
  onOpen: (id: string) => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [own, setOwn] = React.useState(0);
  const { data: b, error } = useLoad<Broadcast>(() => api.get(id), [api, id, tick, own]);
  const { data: est } = useLoad<BroadcastEstimate | null>(
    () =>
      b && ['draft', 'pending_approval', 'scheduled'].includes(b.status)
        ? api.estimate(id)
        : Promise.resolve(null),
    [api, id, b?.status, b?.updatedAt],
  );
  const [rf, setRf] = React.useState('');
  const { data: rec } = useLoad<{ items: BroadcastRecipient[]; total: number }>(
    () => api.recipients(id, rf),
    [api, id, rf, tick, own],
  );
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      const r = await fn();
      toast({ title: done, tone: 'success' });
      setOwn((x) => x + 1);
      return r;
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const st = b?.stats;
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent title={b?.name ?? 'Broadcast'} className="w-[min(980px,calc(100vw-2rem))]">
        {!b || !st ? (
          <Loading data={b} error={error} label="Loading" />
        ) : (
          <div
            className="grid max-h-[72vh] gap-4 overflow-y-auto pe-1"
            data-testid="broadcast-detail"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={STATUS_TONE[b.status]}>{BROADCAST_STATUS_LABELS[b.status]}</Badge>
              {b.content.map((c) => (
                <ChannelChip key={c.channel} ch={c.channel} />
              ))}
              <span className="text-meta text-text-subtle">
                by {b.createdBy?.displayName}
                {b.approvedBy ? ` · approved by ${b.approvedBy.displayName}` : ''}
                {b.nextRunAt && b.status === 'scheduled' ? ` · next send ${when(b.nextRunAt)}` : ''}
                {b.schedule.kind === 'repeat' ? ` · send ${b.run} of ${b.schedule.times}` : ''}
              </span>
            </div>
            {b.rejectedNote ? (
              <p className="rounded-lg border border-warning/40 bg-warning/10 p-2 text-meta text-text">
                Sent back: {b.rejectedNote}
              </p>
            ) : null}
            {b.problem ? (
              <p className="rounded-lg border border-danger/40 bg-danger/10 p-2 text-meta text-text">
                {b.status === 'paused' ? 'Paused: ' : ''}
                {b.problem}
              </p>
            ) : null}
            {est ? (
              <section className="rounded-xl border border-border p-3">
                <h3 className="text-label font-semibold text-text">Who it reaches</h3>
                <p className="text-meta text-text-muted">
                  {est.audience} people in the audiences.{' '}
                  {CHANNELS.filter((c) => est.perChannel[c])
                    .map((c) => `${est.perChannel[c]} on ${CHANNEL_GUIDES[c].label}`)
                    .join(', ') || 'Nobody can get it yet.'}
                </p>
                {Object.keys(est.skipped).length ? (
                  <p className="text-meta text-text-subtle">
                    Left out:{' '}
                    {Object.entries(est.skipped)
                      .map(
                        ([k, v]) =>
                          `${v} ${SKIP_LABELS[k as keyof typeof SKIP_LABELS].toLowerCase()}`,
                      )
                      .join(', ')}
                  </p>
                ) : null}
                {est.ask ? (
                  <p className="text-meta text-text-muted">
                    {est.ask} {est.ask === 1 ? 'person is' : 'people are'} asked first whether they
                    want offers.
                  </p>
                ) : null}
                {est.blockers.map((x) => (
                  <p key={x} className="text-meta text-danger">
                    {x}
                  </p>
                ))}
              </section>
            ) : null}
            {b.batch || b.reminders.length ? (
              <ul className="grid gap-1 text-meta text-text-muted" data-testid="broadcast-plan">
                {b.batch ? (
                  <li>
                    Batches: {batchLabel(b.batch)}
                    {st.batches.total
                      ? ` · ${st.batches.started} of ${st.batches.total} started`
                      : ''}
                  </li>
                ) : null}
                {b.reminders.map((r, i) => (
                  <li key={i}>
                    Reminder {i + 1}: after {afterLabel(r.afterHours)}, to who{' '}
                    {REMINDER_WHO_LABELS[r.who].toLowerCase()}
                  </li>
                ))}
                {b.reminders.length && st.recipients ? (
                  <li>
                    {st.reminders.sent} reminders sent, {st.reminders.waiting} waiting,{' '}
                    {st.reminders.notNeeded} no longer needed
                    {st.reminders.failed ? `, ${st.reminders.failed} failed` : ''}
                  </li>
                ) : null}
              </ul>
            ) : null}
            {st.recipients ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                <Stat label="Targeted" value={st.recipients} />
                <Stat
                  label="Sent"
                  value={st.sent}
                  hint={st.queued ? `${st.queued} waiting` : undefined}
                />
                {b.content.some((c) => c.channel === 'whatsapp' || c.channel === 'sampconnect') ? (
                  <>
                    <Stat
                      label="Delivered"
                      value={st.delivered}
                      hint={pct(st.delivered, st.sent)}
                    />
                    <Stat label="Read" value={st.read} hint={pct(st.read, st.sent)} />
                  </>
                ) : null}
                <Stat label="Clicked" value={st.clicked} hint={pct(st.clicked, st.sent)} />
                <Stat label="Replied" value={st.replied} />
                <Stat label="Engaged" value={st.engaged} hint={pct(st.engaged, st.sent)} />
                {st.done || b.trackDone ? (
                  <Stat label="Finished" value={st.done} hint={pct(st.done, st.sent)} />
                ) : null}
                {st.asked ? (
                  <Stat label="Asked first" value={st.asked} hint="no answer yet" />
                ) : null}
                <Stat label="Opted out" value={st.unsubscribed} />
                <Stat label="Failed" value={st.failed} />
                <Stat label="Skipped" value={st.skipped} />
              </div>
            ) : null}
            <AnswerBars stats={st} />
            <div className="flex flex-wrap gap-2">
              {b.can.edit ? (
                <>
                  <Button size="sm" variant="secondary" onClick={() => onEdit(b)}>
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy || !!est?.blockers.length}
                    onClick={() => void act(() => api.submit(id), 'Sent on its way')}
                    data-testid="broadcast-submit"
                  >
                    <Send /> Submit
                  </Button>
                </>
              ) : null}
              {b.can.approve ? (
                <>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => void act(() => api.review(id, true), 'Approved')}
                    data-testid="broadcast-approve"
                  >
                    <CheckCircle2 /> Approve
                  </Button>
                  <Input
                    className="h-8 w-56"
                    placeholder="What to change"
                    aria-label="What to change"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !note.trim()}
                    onClick={() => void act(() => api.review(id, false, note), 'Sent back')}
                  >
                    Send back
                  </Button>
                </>
              ) : null}
              {b.can.control && (b.status === 'scheduled' || b.status === 'sending') ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void act(() => api.control(id, 'pause'), 'Paused')}
                >
                  <Pause /> Pause
                </Button>
              ) : null}
              {b.can.control && b.status === 'paused' ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void act(() => api.control(id, 'resume'), 'Resumed')}
                >
                  <Play /> Resume
                </Button>
              ) : null}
              {b.can.control ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void act(() => api.control(id, 'cancel'), 'Cancelled')}
                >
                  <X /> Cancel
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void act(() => api.duplicate(id), 'Copied as a draft').then(
                    (c) => c && onOpen((c as Broadcast).id),
                  )
                }
              >
                <Copy /> Duplicate
              </Button>
              {b.can.edit ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void act(() => api.remove(id), 'Deleted').then(onClose)}
                >
                  <Trash2 /> Delete
                </Button>
              ) : null}
            </div>
            {rec && (rec.total || rf) ? (
              <section>
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <ListFilter className="size-4 text-text-subtle" />
                  {[
                    ['', 'Everyone'],
                    ['waiting', 'Waiting'],
                    ...(st.asked ? [['asked', 'Asked first']] : []),
                    ['sent', 'Sent'],
                    ['delivered', 'Delivered'],
                    ['clicked', 'Clicked'],
                    ['replied', 'Replied'],
                    ...(st.done ? [['done', 'Finished']] : []),
                    ['failed', 'Failed'],
                    ['skipped', 'Skipped'],
                    ...(b.reminders.length ? [['reminders', 'Reminders']] : []),
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={rf === k}
                      onClick={() => setRf(k!)}
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 text-meta',
                        rf === k
                          ? 'border-accent bg-accent/10 text-text'
                          : 'border-border text-text-muted',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                  <span className="text-meta text-text-subtle">{rec.total}</span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-meta">
                    <thead className="bg-surface-2 text-start text-text-subtle">
                      <tr>
                        <th className="p-2 text-start font-medium">Contact</th>
                        <th className="p-2 text-start font-medium">Channel</th>
                        <th className="p-2 text-start font-medium">Status</th>
                        <th className="p-2 text-start font-medium">Sent</th>
                        <th className="p-2 text-start font-medium">Reaction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rec.items.map((r) => (
                        <tr key={r.id} className="border-t border-border">
                          <td className="p-2">
                            {onOpenCrmContact && !networkUserIdOf(r.contactId) ? (
                              <button
                                type="button"
                                className="text-text underline-offset-2 hover:underline"
                                onClick={() => onOpenCrmContact(r.contactId)}
                              >
                                {r.contactName}
                              </button>
                            ) : (
                              r.contactName
                            )}
                            <div className="text-text-subtle">{r.to}</div>
                          </td>
                          <td className="p-2">{CHANNEL_GUIDES[r.channel].label}</td>
                          <td className="p-2">
                            {r.status === 'skipped' && r.skipReason
                              ? SKIP_LABELS[r.skipReason]
                              : SEND_LABELS[r.status]}
                            {r.reminder ? (
                              <span className="text-text-subtle"> · reminder {r.reminder}</span>
                            ) : null}
                            {r.error ? (
                              <div className="max-w-[16rem] text-danger">{r.error}</div>
                            ) : null}
                          </td>
                          <td className="p-2">{when(r.sentAt)}</td>
                          <td className="p-2">
                            {r.answer ? <div className="text-text">“{r.answer}”</div> : null}
                            {r.doneAt ? <div>Finished {when(r.doneAt)}</div> : null}
                            {r.clickedAt
                              ? when(r.clickedAt)
                              : r.repliedAt
                                ? `Replied ${when(r.repliedAt)}`
                                : r.answer || r.doneAt
                                  ? null
                                  : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── audiences ─────────────────────────────────────────────────────────────

function Audiences({
  api,
  tick,
  onOpenCrmContact,
}: {
  api: BroadcastsApi;
  tick: number;
  onOpenCrmContact?: (id: string) => void;
}) {
  const { toast } = useToast();
  const { data, error } = useLoad<MarketingAudience[]>(() => api.audiences(), [api, tick]);
  const [make, setMake] = React.useState<'list' | 'segment' | 'network' | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [open, setOpen] = React.useState<string | null>(null);
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-3 p-4 md:p-6">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setMake('network')} data-testid="audience-network">
          <MessagesSquare /> From SampConnect
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setMake('list')}>
          <Plus /> New list
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setMake('segment')}>
          <ListFilter /> New segment
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setImporting(true)}
          data-testid="audience-import"
        >
          <Upload /> Import CSV
        </Button>
      </div>
      <p className="text-meta text-text-muted">
        “From SampConnect” uses your connections, followers, communities and colleagues without
        copying anyone. Lists hold the contacts you add; segments fill themselves from CRM details.
        Only people who opted in on a channel get messages there.
      </p>
      {!data ? (
        <Loading data={data} error={error} label="Loading audiences" />
      ) : data.length ? (
        <div className="grid gap-2 md:grid-cols-2">
          {data.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setOpen(a.id)}
              className="rounded-xl border border-border bg-surface p-4 text-start hover:bg-surface-2"
              data-testid="audience-card"
            >
              <div className="flex items-center gap-2">
                <span className="text-label font-semibold text-text">{a.name}</span>
                <Badge
                  tone={
                    a.kind === 'network' ? 'success' : a.kind === 'segment' ? 'accent' : 'neutral'
                  }
                >
                  {a.kind === 'network' ? 'SampConnect' : a.kind === 'segment' ? 'Segment' : 'List'}
                </Badge>
                <div className="flex-1" />
                <span className="font-display text-h3 tabular-nums text-text">{a.size}</span>
              </div>
              {a.description ? (
                <p className="mt-1 text-meta text-text-muted">{a.description}</p>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-3 text-meta text-text-subtle">
                {a.kind === 'network' ? (
                  <>
                    <span>Updates: {a.reachable.sampconnect}</span>
                    <span>Offers: {a.offersReachable ?? 0}</span>
                  </>
                ) : (
                  CONSENT_CHANNELS.map((c) => (
                    <span key={c}>
                      {CHANNEL_GUIDES[c].label}: {a.reachable[c]}
                    </span>
                  ))
                )}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <StateView
          state="empty"
          title="No audiences yet"
          description="Use your SampConnect network, import a CSV of people who agreed to hear from you, or make a segment from your CRM."
        />
      )}
      {make ? (
        <AudienceDialog
          api={api}
          kind={make}
          onClose={() => setMake(null)}
          onDone={(id) => {
            setMake(null);
            setOpen(id);
          }}
        />
      ) : null}
      {importing ? (
        <ImportDialog
          api={api}
          lists={(data ?? []).filter((a) => a.kind === 'list')}
          onClose={() => setImporting(false)}
        />
      ) : null}
      {open ? (
        <AudienceDetail
          api={api}
          id={open}
          tick={tick}
          onClose={() => setOpen(null)}
          onOpenCrmContact={onOpenCrmContact}
          onDeleted={() => {
            setOpen(null);
            toast({ title: 'Audience deleted', tone: 'success' });
          }}
        />
      ) : null}
    </div>
  );
}

const EMPTY_RULES: AudienceRules = {
  lifecycle: [],
  sources: [],
  tagsAny: [],
  tagsNone: [],
  countries: [],
  cities: [],
  ownerIds: [],
  addedWithinDays: null,
};
const splitList = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

function RulesEditor({
  rules,
  onChange,
}: {
  rules: AudienceRules;
  onChange: (r: AudienceRules) => void;
}) {
  return (
    <div className="grid gap-3">
      <fieldset>
        <legend className="mb-1 text-label text-text">Stage</legend>
        <div className="flex flex-wrap gap-1.5">
          {LIFECYCLE_STAGES.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={rules.lifecycle.includes(l)}
              onClick={() =>
                onChange({
                  ...rules,
                  lifecycle: rules.lifecycle.includes(l)
                    ? rules.lifecycle.filter((x) => x !== l)
                    : [...rules.lifecycle, l],
                })
              }
              className={cn(
                'rounded-full border px-3 py-1 text-meta',
                rules.lifecycle.includes(l)
                  ? 'border-accent bg-accent/10 text-text'
                  : 'border-border text-text-muted',
              )}
            >
              {LIFECYCLE_LABELS[l]}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Has any of these tags" htmlFor="r-tags" hint="Comma separated">
          <Input
            id="r-tags"
            defaultValue={rules.tagsAny.join(', ')}
            onBlur={(e) => onChange({ ...rules, tagsAny: splitList(e.target.value) })}
          />
        </Field>
        <Field label="Has none of these tags" htmlFor="r-notags">
          <Input
            id="r-notags"
            defaultValue={rules.tagsNone.join(', ')}
            onBlur={(e) => onChange({ ...rules, tagsNone: splitList(e.target.value) })}
          />
        </Field>
        <Field label="City" htmlFor="r-city">
          <Input
            id="r-city"
            defaultValue={rules.cities.join(', ')}
            onBlur={(e) => onChange({ ...rules, cities: splitList(e.target.value) })}
          />
        </Field>
        <Field label="Country" htmlFor="r-country">
          <Input
            id="r-country"
            defaultValue={rules.countries.join(', ')}
            onBlur={(e) => onChange({ ...rules, countries: splitList(e.target.value) })}
          />
        </Field>
        <Field label="Added in the last … days" htmlFor="r-days">
          <Input
            id="r-days"
            type="number"
            min={1}
            defaultValue={rules.addedWithinDays ?? ''}
            onBlur={(e) =>
              onChange({
                ...rules,
                addedWithinDays: e.target.value ? Number(e.target.value) : null,
              })
            }
          />
        </Field>
      </div>
    </div>
  );
}

function AudienceDialog({
  api,
  kind,
  onClose,
  onDone,
}: {
  api: BroadcastsApi;
  kind: 'list' | 'segment' | 'network';
  onClose: () => void;
  onDone: (id: string) => void;
}) {
  const { toast } = useToast();
  const [name, setName] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [rules, setRules] = React.useState<AudienceRules>(EMPTY_RULES);
  const [network, setNetwork] = React.useState<NetworkAudienceRules>(EMPTY_NETWORK_RULES);
  const { data: options } = useLoad<NetworkReachOptions | null>(
    () => (kind === 'network' ? api.network() : Promise.resolve(null)),
    [api, kind],
  );
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const a = await api.createAudience({
        name,
        description: desc,
        kind,
        rules,
        ...(kind === 'network' ? { network } : {}),
      });
      onDone(a.id);
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={
          kind === 'network'
            ? 'People from SampConnect'
            : kind === 'list'
              ? 'New list'
              : 'New segment'
        }
        className="w-[min(620px,calc(100vw-2rem))]"
      >
        <div className="grid max-h-[70vh] gap-3 overflow-y-auto pe-1">
          <Field label="Name" htmlFor="a-name">
            <Input id="a-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Description (optional)" htmlFor="a-desc">
            <Input id="a-desc" value={desc} onChange={(e) => setDesc(e.target.value)} />
          </Field>
          {kind === 'segment' ? <RulesEditor rules={rules} onChange={setRules} /> : null}
          {kind === 'network' ? (
            <NetworkRulesEditor rules={network} options={options} onChange={setNetwork} />
          ) : null}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !name.trim() || (kind === 'network' && !network.sources.length)}
            onClick={() => void save()}
            data-testid="audience-create"
          >
            Create
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({
  api,
  lists,
  onClose,
}: {
  api: BroadcastsApi;
  lists: MarketingAudience[];
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [csv, setCsv] = React.useState('');
  const [file, setFile] = React.useState('');
  const [audienceId, setAudienceId] = React.useState(lists[0]?.id ?? '');
  const [optIn, setOptIn] = React.useState<ConsentChannel[]>([]);
  const [source, setSource] = React.useState('');
  const [tags, setTags] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<ContactImportResult | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      setResult(
        await api.importContacts({
          csv,
          audienceId: audienceId || null,
          optIn,
          consentSource: source,
          tags: splitList(tags),
        }),
      );
    } catch (e) {
      toast({ title: 'Import failed', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title="Import contacts (CSV)"
        description="Columns: name, email, phone (+country), title, company, city, country, timezone, tags. Other columns become custom fields. Up to 20,000 rows."
        className="w-[min(620px,calc(100vw-2rem))]"
      >
        {result ? (
          <div className="grid gap-2" data-testid="import-result">
            <p className="text-label text-text">
              {result.created} added, {result.updated} updated, {result.duplicates} duplicates
              skipped.
            </p>
            {result.errors.length ? (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-border p-2 text-meta text-text-muted">
                {result.errors.map((e) => (
                  <div key={e.row}>
                    Row {e.row}: {e.reason}
                  </div>
                ))}
              </div>
            ) : null}
            <div className="flex justify-end">
              <Button onClick={onClose}>Done</Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border p-4 text-label text-text-muted hover:bg-surface-2">
              <Upload className="size-4" />
              {file || 'Choose a .csv file (Excel: Save as → CSV UTF-8)'}
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 5_000_000)
                    return toast({ title: 'Files up to 5 MB', tone: 'danger' });
                  setFile(f.name);
                  void f.text().then(setCsv);
                }}
              />
            </label>
            <Field label="Add them to list" htmlFor="i-list">
              <select
                id="i-list"
                className={selectCls}
                value={audienceId}
                onChange={(e) => setAudienceId(e.target.value)}
              >
                <option value="">Only to the CRM</option>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tag them (optional)" htmlFor="i-tags">
              <Input
                id="i-tags"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="trade-fair-2026"
              />
            </Field>
            <fieldset>
              <legend className="mb-1 text-label text-text">They agreed to get marketing by</legend>
              <div className="flex flex-wrap gap-3">
                {CONSENT_CHANNELS.map((c) => (
                  <label key={c} className="flex items-center gap-1.5 text-label text-text">
                    <input
                      type="checkbox"
                      checked={optIn.includes(c)}
                      onChange={() =>
                        setOptIn(optIn.includes(c) ? optIn.filter((x) => x !== c) : [...optIn, c])
                      }
                    />
                    {CHANNEL_GUIDES[c].label}
                  </label>
                ))}
              </div>
              <p className="mt-1 text-meta text-text-muted">
                Tick only what these people really agreed to. People who opted out stay opted out.
              </p>
            </fieldset>
            {optIn.length ? (
              <Field
                label="How did they agree?"
                htmlFor="i-src"
                hint="Kept as proof of consent on each contact"
              >
                <Input
                  id="i-src"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  placeholder="Signed form at our stall, 12 Dec 2026"
                />
              </Field>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button
                disabled={busy || !csv || (optIn.length > 0 && !source.trim())}
                onClick={() => void run()}
              >
                {busy ? 'Importing…' : 'Import'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AudienceDetail({
  api,
  id,
  tick,
  onClose,
  onDeleted,
  onOpenCrmContact,
}: {
  api: BroadcastsApi;
  id: string;
  tick: number;
  onClose: () => void;
  onDeleted: () => void;
  onOpenCrmContact?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [own, setOwn] = React.useState(0);
  const { data, error } = useLoad(() => api.audience(id), [api, id, tick, own]);
  const [rules, setRules] = React.useState<AudienceRules | null>(null);
  const [network, setNetwork] = React.useState<NetworkAudienceRules | null>(null);
  const { data: options } = useLoad<NetworkReachOptions | null>(
    () => (data?.audience.kind === 'network' ? api.network() : Promise.resolve(null)),
    [api, data?.audience.kind],
  );
  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    try {
      await fn();
      setOwn((x) => x + 1);
      after?.();
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: errText(e), tone: 'danger' });
    }
  };
  const a = data?.audience;
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent title={a?.name ?? 'Audience'} className="w-[min(720px,calc(100vw-2rem))]">
        {!data || !a ? (
          <Loading data={data} error={error} label="Loading" />
        ) : (
          <div className="grid max-h-[70vh] gap-3 overflow-y-auto pe-1">
            <p className="text-meta text-text-muted">
              {a.kind === 'network'
                ? `${a.size} people now · updates can reach ${a.reachable.sampconnect} · offers can reach ${a.offersReachable ?? 0}`
                : `${a.size} contacts · ${CONSENT_CHANNELS.map((c) => `${a.reachable[c]} on ${CHANNEL_GUIDES[c].label}`).join(' · ')}`}
            </p>
            {a.kind === 'network' ? (
              <section className="grid gap-3 rounded-xl border border-border p-3">
                <NetworkRulesEditor
                  key={a.id}
                  rules={network ?? a.network}
                  options={options && { ...options, counts: { ...options.counts, ...a.sources } }}
                  onChange={setNetwork}
                />
                <p className="text-meta text-text-muted">
                  Based on the network of {a.createdByName ?? 'its author'}, who alone can change
                  it. People are counted here, not listed: you see who someone is once they write or
                  answer.
                </p>
                <Button
                  size="sm"
                  className="w-fit"
                  disabled={!network?.sources.length}
                  onClick={() =>
                    void run(
                      () => api.updateAudience(id, { network: network! }),
                      () => setNetwork(null),
                    )
                  }
                >
                  Save
                </Button>
              </section>
            ) : null}
            {a.kind === 'segment' ? (
              <section className="rounded-xl border border-border p-3">
                <RulesEditor rules={rules ?? a.rules} onChange={setRules} />
                <Button
                  size="sm"
                  className="mt-3"
                  disabled={!rules}
                  onClick={() =>
                    void run(
                      () => api.updateAudience(id, { rules: rules! }),
                      () => setRules(null),
                    )
                  }
                >
                  Save rules
                </Button>
              </section>
            ) : null}
            {a.kind !== 'network' ? (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {data.members.map((m) => (
                  <li key={m.id} className="flex items-center gap-2 p-2 text-meta">
                    <div className="min-w-0 flex-1">
                      {onOpenCrmContact ? (
                        <button
                          type="button"
                          className="text-label text-text hover:underline"
                          onClick={() => onOpenCrmContact(m.id)}
                        >
                          {m.name}
                        </button>
                      ) : (
                        <span className="text-label text-text">{m.name}</span>
                      )}
                      <div className="truncate text-text-subtle">
                        {[...m.emails, ...m.phones].join(' · ')}
                      </div>
                    </div>
                    {CONSENT_CHANNELS.map((c) => (
                      <Badge
                        key={c}
                        tone={
                          m.consent[c] === 'opted_in'
                            ? 'success'
                            : m.consent[c] === 'opted_out'
                              ? 'danger'
                              : 'neutral'
                        }
                      >
                        {CHANNEL_GUIDES[c].label}
                      </Badge>
                    ))}
                    {a.kind === 'list' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Remove ${m.name}`}
                        onClick={() => void run(() => api.setMembers(id, { remove: [m.id] }))}
                      >
                        <X />
                      </Button>
                    ) : null}
                  </li>
                ))}
                {!data.members.length ? (
                  <li className="p-3 text-meta text-text-muted">Nobody yet.</li>
                ) : null}
              </ul>
            ) : null}
            {data.more ? <p className="text-meta text-text-subtle">and {data.more} more</p> : null}
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void run(() => api.deleteAudience(id), onDeleted)}
              >
                <Trash2 /> Delete audience
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── templates ─────────────────────────────────────────────────────────────

function Templates({ api, tick }: { api: BroadcastsApi; tick: number }) {
  const { toast } = useToast();
  const [own, setOwn] = React.useState(0);
  const { data, error } = useLoad<MarketingTemplate[]>(() => api.templates(), [api, tick, own]);
  const [edit, setEdit] = React.useState<MarketingTemplate | BroadcastChannel | null>(null);
  const [test, setTest] = React.useState<MarketingTemplate | null>(null);
  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast({ title: done, tone: 'success' });
      setOwn((x) => x + 1);
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: errText(e), tone: 'danger' });
    }
  };
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-3 p-4 md:p-6">
      <div className="flex flex-wrap gap-2">
        {CHANNELS.map((c) => {
          const Icon = CH_ICON[c];
          return (
            <Button
              key={c}
              size="sm"
              variant={c === 'sampconnect' ? 'primary' : 'secondary'}
              data-testid={`template-new-${c}`}
              onClick={() => setEdit(c)}
            >
              <Icon /> New {CHANNEL_GUIDES[c].label} template
            </Button>
          );
        })}
        {data?.some((t) => t.whatsapp && t.whatsapp.status !== 'not_submitted') ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void run(() => api.syncTemplates(), 'Checked with Meta')}
          >
            <RefreshCw /> Check Meta review
          </Button>
        ) : null}
      </div>
      {!data ? (
        <Loading data={data} error={error} label="Loading templates" />
      ) : data.length ? (
        <div className="grid gap-2 md:grid-cols-2">
          {data.map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-border bg-surface p-4"
              data-testid="template-card"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-label font-semibold text-text">{t.name}</span>
                <ChannelChip ch={t.channel} />
                {t.whatsapp ? (
                  <Badge
                    tone={
                      t.whatsapp.status === 'approved'
                        ? 'success'
                        : t.whatsapp.status === 'rejected'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {WA_STATUS_LABELS[t.whatsapp.status]}
                  </Badge>
                ) : null}
                <span className="text-meta text-text-subtle">
                  {TEMPLATE_LANGUAGES.find((l) => l.code === t.language)?.label}
                </span>
              </div>
              {t.subject ? (
                <div className="mt-2 text-label text-text">{fillVariables(t.subject, SAMPLE)}</div>
              ) : null}
              <p className="mt-1 line-clamp-3 whitespace-pre-line text-meta text-text-muted">
                {fillVariables(t.body, SAMPLE)}
              </p>
              {t.whatsapp?.reason ? (
                <p className="mt-1 text-meta text-danger">Meta: {t.whatsapp.reason}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => setEdit(t)}>
                  Edit
                </Button>
                {t.whatsapp &&
                (t.whatsapp.status === 'not_submitted' || t.whatsapp.status === 'rejected') ? (
                  <Button
                    size="sm"
                    onClick={() =>
                      void run(() => api.submitTemplate(t.id), 'Sent to Meta for review')
                    }
                  >
                    <Send /> Send to Meta
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" disabled={!t.usable} onClick={() => setTest(t)}>
                  Test send
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete ${t.name}`}
                  onClick={() => void run(() => api.deleteTemplate(t.id), 'Template deleted')}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <StateView
          state="empty"
          title="No templates yet"
          description="WhatsApp templates are reviewed by Meta before they can be sent; SampConnect, email and SMS ones are ready at once."
        />
      )}
      {edit ? (
        <TemplateDialog
          api={api}
          initial={typeof edit === 'string' ? null : edit}
          channel={typeof edit === 'string' ? edit : edit.channel}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            setOwn((x) => x + 1);
          }}
        />
      ) : null}
      {test ? <TestDialog api={api} t={test} onClose={() => setTest(null)} /> : null}
    </div>
  );
}

function TemplateDialog({
  api,
  initial,
  channel,
  onClose,
  onSaved,
}: {
  api: BroadcastsApi;
  initial: MarketingTemplate | null;
  channel: BroadcastChannel;
  onClose: () => void;
  onSaved: (t: MarketingTemplate) => void;
}) {
  const { toast } = useToast();
  const [d, setD] = React.useState<MarketingTemplateInput>(() => ({
    name: initial?.name ?? '',
    channel,
    language: initial?.language ?? 'en',
    category: initial?.category ?? 'marketing',
    subject: initial?.subject ?? '',
    body: initial?.body ?? '',
    footer: initial?.footer ?? (channel === 'whatsapp' ? 'Reply STOP to opt out' : ''),
    imageUrl: initial?.imageUrl ?? '',
    buttons: initial?.buttons ?? [],
  }));
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const bodyRef = React.useRef<HTMLTextAreaElement>(null);
  const insert = (k: string) => {
    const el = bodyRef.current;
    const at = el?.selectionStart ?? d.body.length;
    setD({ ...d, body: `${d.body.slice(0, at)}{{${k}}}${d.body.slice(at)}` });
  };
  const save = async () => {
    const p = MarketingTemplateSchema.safeParse(d);
    if (!p.success) {
      const e: Record<string, string> = {};
      for (const i of p.error.issues) e[String(i.path[0])] ??= i.message;
      return setErrs(e);
    }
    setErrs({});
    setBusy(true);
    try {
      const saved = initial ? await api.updateTemplate(initial.id, d) : await api.createTemplate(d);
      toast({
        title: initial?.whatsapp ? 'Saved: send it to Meta again for review' : 'Template saved',
        tone: 'success',
      });
      onSaved(saved);
    } catch (e) {
      toast({ title: 'Couldn’t save', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const buttons = d.buttons ?? [];
  const sc = channel === 'sampconnect';
  const maxButtons = sc ? 10 : 3;
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={`${initial ? 'Edit' : 'New'} ${CHANNEL_GUIDES[channel].label} template`}
        className="w-[min(980px,calc(100vw-2rem))]"
      >
        <div className="grid max-h-[72vh] gap-5 overflow-y-auto pe-1 md:grid-cols-[1fr_300px]">
          <div className="grid content-start gap-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Name" htmlFor="t-name" error={errs.name}>
                <Input
                  id="t-name"
                  value={d.name}
                  onChange={(e) => setD({ ...d, name: e.target.value })}
                />
              </Field>
              <Field label="Language" htmlFor="t-lang">
                <select
                  id="t-lang"
                  className={selectCls}
                  value={d.language}
                  onChange={(e) => setD({ ...d, language: e.target.value as 'en' })}
                >
                  {TEMPLATE_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Kind" htmlFor="t-cat">
                <select
                  id="t-cat"
                  className={selectCls}
                  value={d.category}
                  onChange={(e) => setD({ ...d, category: e.target.value as 'marketing' })}
                >
                  <option value="marketing">{sc ? 'Offer or promotion' : 'Marketing'}</option>
                  <option value="utility">
                    {sc ? 'Update, survey or event' : 'Update (order, booking…)'}
                  </option>
                </select>
              </Field>
            </div>
            {channel === 'email' || sc ? (
              <Field
                label={sc ? 'Title (optional)' : 'Subject'}
                htmlFor="t-subj"
                error={errs.subject}
              >
                <Input
                  id="t-subj"
                  value={d.subject}
                  onChange={(e) => setD({ ...d, subject: e.target.value })}
                />
              </Field>
            ) : null}
            <Field label="Message" htmlFor="t-body" error={errs.body}>
              <Textarea
                id="t-body"
                ref={bodyRef}
                rows={7}
                value={d.body}
                onChange={(e) => setD({ ...d, body: e.target.value })}
              />
            </Field>
            <div className="flex flex-wrap gap-1.5">
              {MESSAGE_VARIABLES.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => insert(v.key)}
                  className="rounded-full border border-border px-2.5 py-0.5 text-meta text-text-muted hover:text-text"
                >
                  + {v.label}
                </button>
              ))}
            </div>
            {channel !== 'sms' ? (
              <Field label="Footer" htmlFor="t-foot">
                <Input
                  id="t-foot"
                  value={d.footer}
                  onChange={(e) => setD({ ...d, footer: e.target.value })}
                />
              </Field>
            ) : null}
            {channel === 'email' ? (
              <Field label="Picture link (https, optional)" htmlFor="t-img" error={errs.imageUrl}>
                <Input
                  id="t-img"
                  value={d.imageUrl}
                  onChange={(e) => setD({ ...d, imageUrl: e.target.value })}
                />
              </Field>
            ) : null}
            {channel !== 'sms' ? (
              <fieldset className="grid gap-2">
                <legend className="text-label text-text">{`Buttons (up to ${maxButtons})`}</legend>
                {buttons.map((b, i) => (
                  <div key={i} className="flex flex-wrap gap-2">
                    <select
                      aria-label="Button kind"
                      className={cn(selectCls, 'w-36')}
                      value={b.kind}
                      onChange={(e) =>
                        setD({
                          ...d,
                          buttons: buttons.map((x, j) =>
                            j === i ? { ...x, kind: e.target.value as 'url' } : x,
                          ),
                        })
                      }
                    >
                      <option value="url">Link</option>
                      {channel === 'whatsapp' || sc ? (
                        <option value="quick_reply">{sc ? 'Answer' : 'Quick reply'}</option>
                      ) : null}
                      {sc ? <option value="done">Finished</option> : null}
                      <option value="phone">Call</option>
                    </select>
                    <Input
                      className="w-40"
                      aria-label="Button text"
                      value={b.label}
                      onChange={(e) =>
                        setD({
                          ...d,
                          buttons: buttons.map((x, j) =>
                            j === i ? { ...x, label: e.target.value } : x,
                          ),
                        })
                      }
                    />
                    {b.kind === 'url' || b.kind === 'phone' ? (
                      <Input
                        className="min-w-0 flex-1"
                        aria-label="Button link or number"
                        placeholder={b.kind === 'url' ? 'https://…' : '+91…'}
                        value={b.value}
                        onChange={(e) =>
                          setD({
                            ...d,
                            buttons: buttons.map((x, j) =>
                              j === i ? { ...x, value: e.target.value } : x,
                            ),
                          })
                        }
                      />
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Remove button"
                      onClick={() => setD({ ...d, buttons: buttons.filter((_, j) => j !== i) })}
                    >
                      <X />
                    </Button>
                  </div>
                ))}
                {errs.buttons ? <p className="text-meta text-danger">{errs.buttons}</p> : null}
                {buttons.length < maxButtons ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-fit"
                    onClick={() =>
                      setD({
                        ...d,
                        buttons: [
                          ...buttons,
                          { kind: sc ? 'quick_reply' : 'url', label: '', value: '' },
                        ],
                      })
                    }
                  >
                    <Plus /> Add button
                  </Button>
                ) : null}
              </fieldset>
            ) : null}
            {sc ? (
              <p className="text-meta text-text-muted">
                “Answer” buttons send that answer back to you with one tap, and “Finished” ends the
                reminders for that person. Offers reach only people who said yes to offers. Stop is
                added to every message. Text and buttons only: no files or pictures.
              </p>
            ) : channel === 'whatsapp' ? (
              <p className="text-meta text-text-muted">
                After saving, send it to Meta. WhatsApp only delivers it once Meta approves it
                (usually minutes, up to 24 hours). Editing an approved template needs a new review.
              </p>
            ) : channel === 'sms' ? (
              <p className="text-meta text-text-muted">
                An opt-out link is added to every SMS. India: use your DLT-approved text exactly.
              </p>
            ) : (
              <p className="text-meta text-text-muted">
                Your business name, postal address and an unsubscribe link are added at the bottom.
              </p>
            )}
          </div>
          <Preview d={d} />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()} data-testid="template-save">
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Preview({ d }: { d: MarketingTemplateInput }) {
  const body = fillVariables(d.body, SAMPLE, 'there');
  return (
    <aside aria-label="Preview" className="rounded-xl bg-surface-2 p-3">
      <div className="mb-2 text-meta text-text-subtle">Preview with sample values</div>
      {d.channel === 'sampconnect' ? (
        <div className="overflow-hidden rounded-xl border border-border bg-bubble-other text-[13px] leading-snug text-bubble-other-fg shadow-sm">
          <div className="p-3">
            {d.subject ? (
              <p className="mb-1 font-semibold">{fillVariables(d.subject, SAMPLE, 'there')}</p>
            ) : null}
            <p className="whitespace-pre-line">{body || 'Your message'}</p>
            {d.footer ? <p className="mt-1 text-[11px] opacity-70">{d.footer}</p> : null}
          </div>
          <div className="grid gap-1.5 px-3 pb-3">
            {(d.buttons ?? []).map((b, i) => (
              <span
                key={i}
                className="rounded-lg border border-accent/40 px-2 py-1.5 text-center font-semibold text-accent"
              >
                {b.label || 'Button'}
              </span>
            ))}
          </div>
        </div>
      ) : d.channel === 'whatsapp' ? (
        <div className="rounded-xl bg-[#e7f8d8] p-3 text-[13px] leading-snug text-[#111b21] shadow-sm dark:bg-[#005c4b] dark:text-white">
          <p className="whitespace-pre-line">{body || 'Your message'}</p>
          {d.footer ? <p className="mt-1 text-[11px] opacity-70">{d.footer}</p> : null}
          {(d.buttons ?? []).map((b, i) => (
            <div
              key={i}
              className="mt-1 border-t border-black/10 pt-1 text-center text-[#027eb5] dark:text-[#53bdeb]"
            >
              {b.label || 'Button'}
            </div>
          ))}
        </div>
      ) : d.channel === 'sms' ? (
        <div className="rounded-2xl bg-surface p-3 text-[13px] text-text shadow-sm">
          <p className="whitespace-pre-line">{body || 'Your message'}</p>
          <p className="mt-1 text-text-subtle">Opt out: https://…/m/u/…</p>
          <p className="mt-2 text-meta text-text-subtle">
            {body.length + 40} characters · {Math.ceil((body.length + 40) / 153)} SMS part(s)
          </p>
        </div>
      ) : (
        <div className="rounded-lg bg-surface p-3 text-[13px] text-text shadow-sm">
          <p className="font-semibold">
            {fillVariables(d.subject ?? '', SAMPLE, 'there') || 'Subject'}
          </p>
          {d.imageUrl ? (
            <div className="mt-2 rounded bg-surface-2 p-6 text-center text-meta text-text-subtle">
              Picture
            </div>
          ) : null}
          <p className="mt-2 whitespace-pre-line">{body || 'Your message'}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {(d.buttons ?? []).map((b, i) => (
              <span
                key={i}
                className="rounded-md bg-accent px-3 py-1 text-[12px] font-semibold text-white"
              >
                {b.label || 'Button'}
              </span>
            ))}
          </div>
          <p className="mt-3 text-center text-[11px] text-text-subtle">{d.footer}</p>
          <p className="text-center text-[11px] text-text-subtle underline">Unsubscribe</p>
        </div>
      )}
    </aside>
  );
}

function TestDialog({
  api,
  t,
  onClose,
}: {
  api: BroadcastsApi;
  t: MarketingTemplate;
  onClose: () => void;
}) {
  const self = t.channel === 'sampconnect';
  const [to, setTo] = React.useState(self ? 'you' : '');
  const [busy, setBusy] = React.useState(false);
  const [res, setRes] = React.useState<{ to: string; ok: boolean; error: string | null }[] | null>(
    null,
  );
  const [err, setErr] = React.useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      setRes((await api.testTemplate(t.id, { channel: t.channel, to: splitList(to) })).results);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        title={`Test “${t.name}”`}
        description={
          self
            ? 'It arrives as a chat in your own SampConnect account.'
            : t.channel === 'email'
              ? 'Up to 5 email addresses of people in your workspace.'
              : 'Up to 5 of your team’s numbers in +country format.'
        }
      >
        <div className="grid gap-3">
          {!self ? (
            <Input
              aria-label="Send to"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder={
                t.channel === 'email' ? 'you@company.com, colleague@company.com' : '+919800000000'
              }
            />
          ) : null}
          {err ? <p className="text-meta text-danger">{err}</p> : null}
          {res?.map((r) => (
            <p key={r.to} className={cn('text-meta', r.ok ? 'text-success' : 'text-danger')}>
              {self ? 'You' : r.to}: {r.ok ? 'sent' : r.error}
            </p>
          ))}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button disabled={busy || !to.trim()} onClick={() => void send()}>
              <Send /> Send test
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── channels, rules, opt-outs ─────────────────────────────────────────────

function Channels({
  api,
  tick,
  canManage,
  onOpenIntegrations,
}: {
  api: BroadcastsApi;
  tick: number;
  canManage: boolean;
  onOpenIntegrations?: () => void;
}) {
  const { toast } = useToast();
  const [own, setOwn] = React.useState(0);
  const { data: channels } = useLoad(() => api.channels(), [api, tick]);
  const { data: settings, error } = useLoad<MarketingSettingsView>(
    () => api.settings(),
    [api, tick, own],
  );
  const [draft, setDraft] = React.useState<MarketingSettingsView | null>(null);
  React.useEffect(() => setDraft(settings), [settings]);
  const [q, setQ] = React.useState('');
  const { data: sup } = useLoad<Suppression[]>(() => api.suppressions(q), [api, tick, own, q]);
  const [add, setAdd] = React.useState({ channel: 'email', address: '' });
  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast({ title: done, tone: 'success' });
      setOwn((x) => x + 1);
    } catch (e) {
      toast({ title: 'Couldn’t do that', description: errText(e), tone: 'danger' });
    }
  };
  if (!settings || !draft) return <Loading data={settings} error={error} label="Loading" />;
  const edit = settings.canEdit && canManage;
  const input = ({
    whatsappWebhookUrl: _u,
    canEdit: _c,
    doneUrl: _d,
    dailyLimit: _l,
    ...s
  }: MarketingSettingsView) => s;
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5 p-4 md:p-6">
      <section className="grid gap-3 md:grid-cols-2">
        {CHANNELS.map((c) => {
          const g = CHANNEL_GUIDES[c];
          const st = channels?.find((x) => x.channel === c);
          const Icon = CH_ICON[c];
          return (
            <div key={c} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center gap-2">
                <Icon className="size-4" />
                <span className="text-label font-semibold text-text">{g.label}</span>
                <div className="flex-1" />
                {st ? (
                  <Badge tone={st.connected ? 'success' : 'warning'}>
                    {st.connected ? 'Ready' : 'Not set up'}
                  </Badge>
                ) : null}
              </div>
              {st?.problem ? <p className="mt-2 text-meta text-warning">{st.problem}</p> : null}
              <ul className="mt-2 grid list-disc gap-1 ps-4 text-meta text-text-muted">
                {g.facts.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              {c === 'sampconnect' ? (
                <div className="mt-3 grid gap-2">
                  <label className="flex items-center gap-2 text-label text-text">
                    <input
                      type="checkbox"
                      disabled={!edit}
                      checked={settings.sampconnect}
                      data-testid="sampconnect-switch"
                      onChange={(e) =>
                        void run(
                          () =>
                            api.saveSettings(input({ ...settings, sampconnect: e.target.checked })),
                          e.target.checked ? 'SampConnect is on' : 'SampConnect is off',
                        )
                      }
                    />
                    Write to people on SampConnect
                  </label>
                  <p className="text-meta text-text-subtle">
                    {settings.dailyLimit === null
                      ? 'No daily limit is set for your workspace.'
                      : `Up to ${settings.dailyLimit.toLocaleString()} messages a day, set by SampConnect.`}
                  </p>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {onOpenIntegrations && canManage ? (
                    <Button size="sm" variant="secondary" onClick={onOpenIntegrations}>
                      Integrations
                    </Button>
                  ) : null}
                  <a
                    href={g.setupUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-meta text-accent hover:underline"
                  >
                    Official guide <ExternalLink className="size-3" />
                  </a>
                </div>
              )}
            </div>
          );
        })}
      </section>
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-label font-semibold text-text">WhatsApp webhook</h2>
        <p className="mt-1 text-meta text-text-muted">
          In Meta’s app dashboard → WhatsApp → Configuration, set this callback address with your
          verify token and subscribe to “messages” and “message_template_status_update”. It brings
          delivery and read receipts, replies and STOP opt-outs.
        </p>
        <div className="mt-2 flex gap-2">
          <Input readOnly value={settings.whatsappWebhookUrl} aria-label="Webhook address" />
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(settings.whatsappWebhookUrl)
                .then(() => toast({ title: 'Copied', tone: 'success' }))
            }
          >
            <Copy /> Copy
          </Button>
        </div>
      </section>
      {settings.sampconnect ? (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-label font-semibold text-text">Finished surveys</h2>
          <p className="mt-1 text-meta text-text-muted">
            With “See who finished” on, links in a broadcast carry <code>sc_ref</code>. Send people
            to this address at the end of your survey, with that value in place of {'{ref}'}. They
            are counted as finished and get no more reminders.
          </p>
          <Input
            readOnly
            className="mt-2"
            value={settings.doneUrl}
            aria-label="Address for finished surveys"
            onFocus={(e) => e.target.select()}
          />
        </section>
      ) : null}
      <section
        className="rounded-xl border border-border bg-surface p-4"
        data-testid="broadcast-rules"
      >
        <h2 className="text-label font-semibold text-text">Rules</h2>
        {!edit ? (
          <p className="text-meta text-text-subtle">
            Only the owner or a Business manager can change these.
          </p>
        ) : null}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              disabled={!edit}
              checked={draft.requireApproval}
              onChange={(e) => setDraft({ ...draft, requireApproval: e.target.checked })}
            />
            Broadcasts need a manager’s approval
          </label>
          <label className="flex items-center gap-2 text-label text-text">
            <input
              type="checkbox"
              disabled={!edit}
              checked={draft.trackOpens}
              onChange={(e) => setDraft({ ...draft, trackOpens: e.target.checked })}
            />
            Count email opens (tiny picture; off for privacy)
          </label>
          <Field label="Most messages per contact" htmlFor="s-cap" hint="Empty = no limit">
            <div className="flex items-center gap-2">
              <Input
                id="s-cap"
                type="number"
                min={1}
                disabled={!edit}
                value={draft.capPerContact ?? ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    capPerContact: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
              <span className="shrink-0 text-meta text-text-muted">in</span>
              <Input
                type="number"
                min={1}
                max={30}
                aria-label="Days"
                disabled={!edit}
                value={draft.capDays}
                onChange={(e) => setDraft({ ...draft, capDays: Number(e.target.value) || 7 })}
              />
              <span className="shrink-0 text-meta text-text-muted">days</span>
            </div>
          </Field>
          <Field label="Speed (messages a second)" htmlFor="s-wa">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CHANNELS.map((c) => (
                <label key={c} className="text-meta text-text-subtle">
                  {CHANNEL_GUIDES[c].label}
                  <Input
                    id={c === 'whatsapp' ? 's-wa' : undefined}
                    type="number"
                    min={1}
                    aria-label={`${CHANNEL_GUIDES[c].label} speed`}
                    title={CHANNEL_GUIDES[c].label}
                    disabled={!edit}
                    value={draft.rate[c]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        rate: { ...draft.rate, [c]: Number(e.target.value) || 1 },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </Field>
          <Field
            label="Postal address in emails"
            htmlFor="s-addr"
            hint="Required for marketing email in many countries"
          >
            <Input
              id="s-addr"
              disabled={!edit}
              value={draft.postalAddress}
              onChange={(e) => setDraft({ ...draft, postalAddress: e.target.value })}
            />
          </Field>
        </div>
        {edit ? (
          <Button
            size="sm"
            className="mt-3"
            disabled={JSON.stringify(draft) === JSON.stringify(settings)}
            onClick={() => {
              void run(() => api.saveSettings(input(draft)), 'Rules saved');
            }}
          >
            Save rules
          </Button>
        ) : null}
      </section>
      <section className="rounded-xl border border-border bg-surface p-4" data-testid="optout-list">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldOff className="size-4" />
          <h2 className="text-label font-semibold text-text">Opt-out list</h2>
          <div className="flex-1" />
          <Input
            className="h-8 w-48"
            placeholder="Search"
            aria-label="Search opt-outs"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <p className="mt-1 text-meta text-text-muted">
          These addresses never get marketing again, whatever list they are on. Unsubscribes, STOP
          replies and spam reports land here by themselves.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <select
            aria-label="Channel"
            className={cn(selectCls, 'w-32')}
            value={add.channel}
            onChange={(e) => setAdd({ ...add, channel: e.target.value })}
          >
            {CONSENT_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_GUIDES[c].label}
              </option>
            ))}
          </select>
          <Input
            className="min-w-0 flex-1"
            placeholder="Email or +phone"
            aria-label="Address to block"
            value={add.address}
            onChange={(e) => setAdd({ ...add, address: e.target.value })}
          />
          <Button
            size="sm"
            disabled={!add.address.trim()}
            onClick={() =>
              void run(() => api.suppress(add), 'Added to the opt-out list').then(() =>
                setAdd({ ...add, address: '' }),
              )
            }
          >
            Add
          </Button>
        </div>
        <ul className="mt-3 divide-y divide-border">
          {(sup ?? []).map((s) => (
            <li key={s.id} className="flex items-center gap-2 py-2 text-meta">
              <ChannelChip ch={s.channel} />
              <span className="min-w-0 flex-1 truncate text-text">
                {s.address}
                {s.contactName ? (
                  <span className="text-text-subtle"> · {s.contactName}</span>
                ) : null}
              </span>
              <span className="text-text-subtle">
                {SUPPRESSION_LABELS[s.reason]} · {when(s.at)}
              </span>
              {edit ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Take ${s.address} off the list`}
                  onClick={() =>
                    void run(
                      () => api.unsuppress(s.id),
                      'Taken off the list (they stay opted out in the CRM)',
                    )
                  }
                >
                  <X />
                </Button>
              ) : null}
            </li>
          ))}
          {sup && !sup.length ? (
            <li className="py-2 text-meta text-text-muted">Nobody has opted out.</li>
          ) : null}
        </ul>
      </section>
      <p className="text-meta text-text-subtle">
        Replies to WhatsApp broadcasts are added to each contact’s CRM timeline. Replies on
        SampConnect arrive in the Business Inbox.
      </p>
    </div>
  );
}
