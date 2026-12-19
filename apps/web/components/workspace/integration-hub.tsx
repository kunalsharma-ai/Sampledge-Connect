'use client';
import * as React from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CalendarSync,
  Check,
  CircleAlert,
  CircleCheck,
  CircleX,
  ClipboardPaste,
  Copy,
  Database,
  KeyRound,
  ListChecks,
  Lock,
  Plug,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  UsersRound,
  Zap,
} from 'lucide-react';
import {
  HUB_STATUS_LABELS,
  INTEGRATION_ACCESS_MODE_LABELS,
  INTEGRATION_CATEGORY_LABELS,
  SAMPFORCE_PROVIDER_ID,
  type CalendarAdminOverview,
  type CalendarApiKeyIssued,
  type HubStatus,
  type IntegrationAccessMode,
  type IntegrationActivity,
  type IntegrationCatalogEntry,
  type IntegrationHub,
  type IntegrationHubCard,
  type IntegrationTestResult,
  type UserSummary,
  sampAppKey,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Field,
  Input,
  StateView,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCalendarApi } from '@/lib/calendar';
import { useEngineChange, useTenantChange } from '@/lib/engine';
import { useWorkspaceAdminApi } from '@/lib/workspace-access';
import { FeatureHelp } from '../feature-help';
import { SampAppLogo, SampConnectLink } from '../samp-app-logo';
import { SectionIcon } from '../section/section-identity';
import { IntegrationDetail, useIntegrationsApi } from './integrations-screen';
import { SampforcePanel } from './calendar/sampforce-panel';
import { avatarUrl } from './helpers';

const errorText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : (e as Error).message;
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const STATUS_TONE: Record<
  HubStatus,
  'success' | 'warning' | 'danger' | 'neutral' | 'accent' | 'planned'
> = {
  connected: 'success',
  pending: 'warning',
  failed: 'danger',
  available: 'accent',
  off: 'neutral',
  locked: 'planned',
};
const FILTERS: { id: 'all' | HubStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'connected', label: 'Connected' },
  { id: 'pending', label: 'Pending' },
  { id: 'failed', label: 'Needs attention' },
  { id: 'available', label: 'Available' },
  { id: 'off', label: 'Off' },
];

export function StatusPill({ status }: { status: HubStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]} className="gap-1.5 whitespace-nowrap">
      <span
        className={cn(
          'inline-block size-1.5 rounded-full',
          status === 'connected'
            ? 'bg-success'
            : status === 'pending'
              ? 'bg-warning'
              : status === 'failed'
                ? 'bg-danger'
                : status === 'available'
                  ? 'bg-accent'
                  : 'bg-text-subtle',
        )}
      />
      {HUB_STATUS_LABELS[status]}
    </Badge>
  );
}

export function BrandTile({ entry, size = 48 }: { entry: IntegrationCatalogEntry; size?: number }) {
  const b = entry.brand;
  // Sampledge apps (SampForce...) show their official animated logo.
  if (sampAppKey(entry.name)) return <SampAppLogo app={entry.name} size={size} tile decorative />;
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-2xl font-display font-semibold text-white shadow-md ring-1 ring-white/10"
      style={{
        width: size,
        height: size,
        background: b.logo
          ? (b.logoBackground ?? '#0b1220')
          : `linear-gradient(135deg, ${b.color}, ${b.color}cc)`,
        fontSize: size * 0.34,
      }}
      aria-hidden
    >
      {b.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={b.logo} alt="" className="h-auto w-[86%] object-contain" />
      ) : (
        b.mark
      )}
    </span>
  );
}

function useHub() {
  const api = useWorkspaceAdminApi();
  const [hub, setHub] = React.useState<IntegrationHub | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(
    () =>
      api
        .hub()
        .then((h) => (setHub(h), setError(null)))
        .catch((e) =>
          setError(e instanceof ApiFailure && e.status === 403 ? 'forbidden' : errorText(e)),
        ),
    [api],
  );
  React.useEffect(() => void load(), [load]);
  useTenantChange('integrations', () => void load());
  useTenantChange('access', () => void load());
  useEngineChange(['calendar'], (e) => {
    if (e.type === 'calendar' && e.area === 'sync') void load();
  });
  return { hub, setHub, error, load };
}

/**
 * Administration → Integrations (docs/integration-hub.md): every integration as a card with its
 * status, who uses it and when it last synced; a guided connection; and access per person,
 * group or team.
 */
export function IntegrationHubScreen({ online }: { online: boolean }) {
  const { hub, setHub, error, load } = useHub();
  const [filter, setFilter] = React.useState<'all' | HubStatus>('all');
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState<string | null>(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('integration')
      : null,
  );

  if (error === 'forbidden')
    return (
      <main className="flex flex-1 items-center justify-center pb-16 md:pb-0">
        <StateView
          state="permission-denied"
          description="Ask your primary super admin for integration access."
        />
      </main>
    );
  const current = hub?.cards.find((c) => c.entry.id === open) ?? null;

  return (
    <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0" data-testid="integrations-screen">
      <header className="sc-screen-header flex h-[60px] shrink-0 items-center gap-3 border-b border-border bg-surface/40 px-4 backdrop-blur-xl sm:px-6">
        <SectionIcon section="admin" icon={Plug} size={32} />
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="font-display text-h3 text-text">Integrations</h1>
          <FeatureHelp id="integrations" />
        </div>
        <p className="hidden truncate text-meta text-text-subtle lg:block">
          Connect apps once, then choose exactly who can use them.
        </p>
      </header>
      {!hub && !error ? (
        <StateView state="loading" className="flex-1" />
      ) : error ? (
        <StateView
          state={online ? 'error' : 'offline'}
          description={error}
          className="flex-1"
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          }
        />
      ) : current ? (
        <HubDetail
          key={current.entry.id}
          card={current}
          hub={hub!}
          online={online}
          onBack={() => setOpen(null)}
          onHub={setHub}
          onReload={() => void load()}
        />
      ) : (
        <HubGrid
          hub={hub!}
          filter={filter}
          setFilter={setFilter}
          query={query}
          setQuery={setQuery}
          onOpen={setOpen}
        />
      )}
    </main>
  );
}

function HubGrid({
  hub,
  filter,
  setFilter,
  query,
  setQuery,
  onOpen,
}: {
  hub: IntegrationHub;
  filter: 'all' | HubStatus;
  setFilter: (f: 'all' | HubStatus) => void;
  query: string;
  setQuery: (q: string) => void;
  onOpen: (id: string) => void;
}) {
  const count = (s: HubStatus) => hub.cards.filter((c) => c.status === s).length;
  const q = query.trim().toLowerCase();
  const shown = hub.cards.filter(
    (c) =>
      (filter === 'all' || c.status === filter) &&
      (!q || `${c.entry.name} ${c.entry.tagline}`.toLowerCase().includes(q)),
  );
  const featured = shown.filter((c) => c.entry.assignable);
  const rest = shown.filter((c) => !c.entry.assignable);
  const cats = [...new Set(rest.map((c) => c.entry.category))];
  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-testid="integration-hub">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
        <section className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-accent/20 via-surface to-accent2/10 p-6">
          <div
            className="absolute -right-10 -top-10 size-48 rounded-full bg-accent/20 blur-3xl"
            aria-hidden
          />
          <h2 className="font-display text-h2 text-text">Your connected apps</h2>
          <p className="mt-1 max-w-2xl text-label font-normal text-text-muted">
            Pick an app, follow the steps, test it, then choose who can use it. Settings are stored
            encrypted in your workspace and apply at once on web and phone.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ['connected', 'Connected', CircleCheck, 'text-success'],
                ['pending', 'Pending', RefreshCw, 'text-warning'],
                ['failed', 'Need attention', CircleAlert, 'text-danger'],
                ['available', 'Available', Sparkles, 'text-accent'],
              ] as const
            ).map(([s, label, Icon, color]) => (
              <button
                key={s}
                onClick={() => setFilter(filter === s ? 'all' : s)}
                className={cn(
                  'flex items-center gap-3 rounded-2xl border bg-surface/80 p-3 text-left backdrop-blur transition hover:-translate-y-0.5 hover:shadow-md',
                  filter === s ? 'border-accent' : 'border-border',
                )}
              >
                <Icon className={cn('size-5', color)} />
                <span>
                  <span className="block font-display text-h3 leading-none text-text">
                    {count(s)}
                  </span>
                  <span className="text-meta text-text-subtle">{label}</span>
                </span>
              </button>
            ))}
          </div>
          {hub.limits.maxIntegrations !== null || hub.limits.allowedIntegrations ? (
            <p className="mt-4 flex items-center gap-2 text-meta text-text-muted">
              <Lock className="size-3.5" />
              {hub.limits.maxIntegrations !== null
                ? `${hub.usage.integrations} of ${hub.limits.maxIntegrations} integrations switched on (set by SampConnect).`
                : 'SampConnect chose which integrations your workspace can use.'}
            </p>
          ) : null}
        </section>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Search integrations</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search integrations"
              className="pl-9"
            />
          </label>
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  'h-8 rounded-full px-3 text-meta transition',
                  filter === f.id
                    ? 'bg-accent text-accent-fg'
                    : 'border border-border bg-surface text-text-muted hover:text-text',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {featured.length ? (
          <section aria-labelledby="hub-apps">
            <h3
              id="hub-apps"
              className="mb-3 text-meta font-medium uppercase tracking-wide text-text-subtle"
            >
              Apps people use · choose who gets them
            </h3>
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {featured.map((c) => (
                <HubCard key={c.entry.id} card={c} onOpen={() => onOpen(c.entry.id)} />
              ))}
            </ul>
          </section>
        ) : null}
        {cats.map((cat) => (
          <section key={cat} aria-labelledby={`hub-${cat}`}>
            <h3
              id={`hub-${cat}`}
              className="mb-3 text-meta font-medium uppercase tracking-wide text-text-subtle"
            >
              {INTEGRATION_CATEGORY_LABELS[cat]} · for the whole workspace
            </h3>
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {rest
                .filter((c) => c.entry.category === cat)
                .map((c) => (
                  <HubCard key={c.entry.id} card={c} onOpen={() => onOpen(c.entry.id)} />
                ))}
            </ul>
          </section>
        ))}
        {!shown.length ? <StateView state="empty" title="No integrations match" /> : null}
      </div>
    </div>
  );
}

function HubCard({ card, onOpen }: { card: IntegrationHubCard; onOpen: () => void }) {
  const e = card.entry;
  return (
    <li>
      <button
        onClick={onOpen}
        data-testid={`hub-card-${e.id}`}
        className="group flex h-full w-full flex-col gap-3 rounded-2xl border border-border bg-surface p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-border-strong hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <div className="flex items-start gap-3">
          <BrandTile entry={e} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-body font-semibold text-text">{e.name}</p>
            <div className="mt-1">
              <StatusPill status={card.status} />
            </div>
          </div>
        </div>
        <p className="line-clamp-2 text-meta text-text-muted">{e.tagline}</p>
        <p className="line-clamp-2 min-h-[2.4em] text-meta text-text-subtle">{card.statusText}</p>
        <div className="mt-auto flex items-center gap-3 border-t border-border pt-3 text-meta text-text-subtle">
          {e.assignable ? (
            <span className="flex items-center gap-1">
              <Users className="size-3.5" />
              {card.assignedCount === null
                ? 'Everyone'
                : `${card.assignedCount} ${card.assignedCount === 1 ? 'person' : 'people'}`}
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <UsersRound className="size-3.5" /> Whole workspace
            </span>
          )}
          {card.lastSync ? (
            <span className="flex items-center gap-1 truncate">
              <CalendarSync className="size-3.5" /> {when(card.lastSync.at)}
            </span>
          ) : null}
          <span className="ml-auto flex items-center gap-1 font-medium text-accent group-hover:gap-2">
            Manage <ArrowRight className="size-3.5" />
          </span>
        </div>
      </button>
    </li>
  );
}

type DetailTab = 'overview' | 'connect' | 'people' | 'groups' | 'sync' | 'permissions' | 'activity';

function HubDetail({
  card,
  hub,
  online,
  onBack,
  onHub,
  onReload,
}: {
  card: IntegrationHubCard;
  hub: IntegrationHub;
  online: boolean;
  onBack: () => void;
  onHub: (h: IntegrationHub) => void;
  onReload: () => void;
}) {
  const e = card.entry;
  const [tab, setTab] = React.useState<DetailTab>(
    card.status === 'available' ? 'connect' : 'overview',
  );
  const tabs: { id: DetailTab; label: string; icon: typeof Plug }[] = [
    { id: 'overview', label: 'Overview', icon: Sparkles },
    {
      id: 'connect',
      label: e.assignable && !e.settingsProviderId ? 'Set up' : 'Connect',
      icon: Plug,
    },
    ...(e.assignable
      ? ([
          { id: 'people', label: 'People access', icon: Users },
          { id: 'groups', label: 'Group access', icon: UsersRound },
        ] as const)
      : []),
    { id: 'sync', label: 'Synchronization', icon: CalendarSync },
    ...(e.features.length
      ? ([{ id: 'permissions', label: 'Permissions', icon: ShieldCheck }] as const)
      : []),
    { id: 'activity', label: 'Activity log', icon: Activity },
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="hub-detail">
      <div className="border-b border-border bg-surface/60 px-4 pt-4 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-col gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onBack}
              aria-label="Back to integrations"
            >
              <ArrowLeft />
            </Button>
            {sampAppKey(e.name) ? (
              <SampAppLogo app={e.name} variant="logo" size={56} hover={false} />
            ) : (
              <BrandTile entry={e} size={56} />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className={cn('font-display text-h2 text-text', sampAppKey(e.name) && 'sr-only')}
                >
                  {e.name}
                </h2>
                <StatusPill status={card.status} />
              </div>
              <p className="text-label font-normal text-text-muted">{card.statusText}</p>
            </div>
          </div>
          <nav
            className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]"
            aria-label={`${e.name} sections`}
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={cn(
                  'flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-label transition',
                  tab === t.id
                    ? 'border-accent text-text'
                    : 'border-transparent text-text-muted hover:text-text',
                )}
              >
                <t.icon className="size-4" /> {t.label}
              </button>
            ))}
          </nav>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
          {!card.allowed ? (
            <p className="mb-4 flex items-start gap-2 rounded-xl border border-border bg-surface-raised p-4 text-label font-normal text-text-muted">
              <Lock className="mt-0.5 size-4 shrink-0" /> SampConnect hasn’t included {e.name} for
              your workspace. Ask your SampConnect contact to allow it.
            </p>
          ) : null}
          {tab === 'overview' ? (
            <OverviewTab card={card} onGo={setTab} />
          ) : tab === 'connect' ? (
            e.id === SAMPFORCE_PROVIDER_ID ? (
              <SampforceWizard card={card} online={online} onReload={onReload} onGo={setTab} />
            ) : e.settingsProviderId && card.view ? (
              <GenericConnect card={card} online={online} onReload={onReload} />
            ) : (
              <GuideOnly entry={e} />
            )
          ) : tab === 'people' || tab === 'groups' || tab === 'permissions' ? (
            <AccessEditor card={card} hub={hub} tab={tab} onHub={onHub} online={online} />
          ) : tab === 'sync' ? (
            <SyncTab card={card} online={online} />
          ) : (
            <ActivityTab id={e.id} />
          )}
        </div>
      </div>
    </div>
  );
}

function InfoList({
  title,
  icon: Icon,
  items,
}: {
  title: string;
  icon: typeof Plug;
  items: string[];
}) {
  if (!items.length) return null;
  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <h3 className="flex items-center gap-2 text-label text-text">
        <Icon className="size-4 text-accent" /> {title}
      </h3>
      <ul className="mt-3 grid gap-2">
        {items.map((t) => (
          <li key={t} className="flex items-start gap-2 text-label font-normal text-text-muted">
            <Check className="mt-0.5 size-4 shrink-0 text-success" /> {t}
          </li>
        ))}
      </ul>
    </section>
  );
}

function OverviewTab({ card, onGo }: { card: IntegrationHubCard; onGo: (t: DetailTab) => void }) {
  const e = card.entry;
  return (
    <div className="grid gap-4" data-testid="hub-overview">
      <p className="text-body text-text">{e.tagline}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Status" value={HUB_STATUS_LABELS[card.status]} />
        <Stat
          label="Who can use it"
          value={
            !e.assignable
              ? 'Whole workspace'
              : card.assignedCount === null
                ? 'Everyone'
                : `${card.assignedCount} ${card.assignedCount === 1 ? 'person' : 'people'}`
          }
        />
        <Stat
          label={e.personal ? 'Own accounts connected' : 'Last sync'}
          value={
            e.personal
              ? String(card.personalConnections)
              : card.lastSync
                ? when(card.lastSync.at)
                : '—'
          }
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <InfoList title="What it does" icon={Sparkles} items={e.whatItDoes} />
        <InfoList title="What data it uses" icon={Database} items={e.dataAccess} />
        <InfoList title="What you’ll need" icon={ListChecks} items={e.needs} />
        <section className="rounded-2xl border border-border bg-surface p-5">
          <h3 className="flex items-center gap-2 text-label text-text">
            <KeyRound className="size-4 text-accent" /> How it signs in
          </h3>
          <p className="mt-3 text-label font-normal text-text-muted">{e.authNote}</p>
          {e.features.length ? (
            <>
              <h4 className="mt-4 text-meta uppercase tracking-wide text-text-subtle">Features</h4>
              <ul className="mt-2 grid gap-1.5">
                {e.features.map((f) => (
                  <li key={f.key} className="text-label font-normal text-text-muted">
                    <b className="text-text">{f.label}</b> · {f.description}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => onGo('connect')}>
          <Plug /> {card.status === 'connected' ? 'Connection settings' : `Connect ${e.name}`}
        </Button>
        {e.assignable ? (
          <Button variant="secondary" onClick={() => onGo('people')}>
            <Users /> Choose who can use it
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <p className="text-meta uppercase tracking-wide text-text-subtle">{label}</p>
      <p className="mt-1 truncate font-display text-h3 text-text">{value}</p>
    </div>
  );
}

function GuideOnly({ entry }: { entry: IntegrationCatalogEntry }) {
  return (
    <div className="grid gap-4">
      <p className="rounded-xl border border-success/30 bg-success/10 p-4 text-label font-normal text-text">
        Nothing to set up for the workspace. Each person you give {entry.name} to adds their own
        calendar in <b>Calendar & Meetings → Other calendars</b> (or Settings → My integrations).
      </p>
      <Steps steps={entry.setupGuide} />
    </div>
  );
}

function Steps({
  steps,
  done = [],
}: {
  steps: { title: string; body: string }[];
  done?: boolean[];
}) {
  return (
    <ol className="grid gap-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-3 rounded-2xl border border-border bg-surface p-4">
          <span
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-full text-label font-semibold',
              done[i] ? 'bg-success text-bg' : 'bg-accent-soft text-accent',
            )}
          >
            {done[i] ? <Check className="size-4" /> : i + 1}
          </span>
          <span>
            <span className="block text-label text-text">{s.title}</span>
            <span className="block text-label font-normal text-text-muted">{s.body}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function GenericConnect({
  card,
  online,
  onReload,
}: {
  card: IntegrationHubCard;
  online: boolean;
  onReload: () => void;
}) {
  const api = useIntegrationsApi();
  return (
    <div className="grid gap-4">
      {card.entry.needs.length ? (
        <div className="rounded-2xl border border-border bg-surface p-5">
          <h3 className="flex items-center gap-2 text-label text-text">
            <ListChecks className="size-4 text-accent" /> Have these ready
          </h3>
          <ul className="mt-2 grid gap-1 text-label font-normal text-text-muted">
            {card.entry.needs.map((n) => (
              <li key={n}>• {n}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="rounded-2xl border border-border bg-surface">
        <IntegrationDetail
          key={card.view!.saved?.updatedAt ?? 'new'}
          view={card.view!}
          api={api}
          online={online}
          onBack={() => undefined}
          onSaved={onReload}
          onReload={onReload}
        />
      </div>
    </div>
  );
}

export function CopyRow({
  label,
  value,
  secret,
}: {
  label: string;
  value: string;
  secret?: boolean;
}) {
  const [copied, setCopied] = React.useState(false);
  return (
    <div>
      <p className="mb-1 text-meta uppercase tracking-wide text-text-subtle">{label}</p>
      <div className="flex items-center gap-2">
        <code
          className={cn(
            'min-w-0 flex-1 truncate rounded-lg border border-border bg-surface-sunken px-3 py-2.5 font-mono text-meta text-text',
            secret && 'text-success',
          )}
          aria-label={label}
        >
          {value}
        </code>
        <Button
          size="sm"
          variant="secondary"
          aria-label={`Copy ${label}`}
          onClick={() => {
            void navigator.clipboard?.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

/** Pulls a webhook address and a secret out of whatever was pasted (one or both). */
export function splitWebhookPaste(text: string): { url?: string; secret?: string } {
  const url = /https?:\/\/[^\s"'<>]+/i.exec(text)?.[0];
  const rest = url ? text.replace(url, ' ') : text;
  const secret =
    /\b(whsec_[A-Za-z0-9_\-]{8,})\b/.exec(rest)?.[1] ??
    /(?:secret|signing)[^A-Za-z0-9]{0,20}([A-Za-z0-9_\-+/=]{16,})/i.exec(rest)?.[1] ??
    undefined;
  return { url, secret };
}

/** The SampForce connection, one clear step at a time. */
function SampforceWizard({
  card,
  online,
  onReload,
  onGo,
}: {
  card: IntegrationHubCard;
  online: boolean;
  onReload: () => void;
  onGo: (t: DetailTab) => void;
}) {
  const cal = useCalendarApi();
  const settings = useIntegrationsApi();
  const admin = useWorkspaceAdminApi();
  const { toast } = useToast();
  const [o, setO] = React.useState<CalendarAdminOverview | null>(null);
  const [issued, setIssued] = React.useState<CalendarApiKeyIssued | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const saved = card.view?.saved?.values ?? {};
  const [hook, setHook] = React.useState(String(saved.webhookUrl ?? ''));
  const [secret, setSecret] = React.useState('');
  const [result, setResult] = React.useState<IntegrationTestResult | null>(
    card.view?.lastTest ?? null,
  );
  const [owner, setOwner] = React.useState(String(saved.calendarOwner ?? ''));
  const [invites, setInvites] = React.useState(String(saved.invitations ?? 'sampforce'));
  const [scope, setScope] = React.useState(String(saved.syncScope ?? 'clients'));
  const [titles, setTitles] = React.useState(saved.shareBusyTitles === true);

  const load = React.useCallback(
    () =>
      cal.admin
        .overview()
        .then(setO)
        .catch((e) => setError(errorText(e))),
    [cal],
  );
  React.useEffect(() => void load(), [load]);

  const run = async (k: string, fn: () => Promise<void>) => {
    setBusy(k);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
      void load();
      onReload();
    }
  };
  if (!o) return <StateView state="loading" title="Checking SampForce" />;

  const browserApi = typeof window !== 'undefined' ? `${window.location.origin}/api` : '';
  const differs = browserApi && o.apiBaseUrl !== browserApi;
  const activeKeys = o.keys.filter((k) => !k.revokedAt && !k.personal);
  const secretStored = card.view?.saved?.secretsSet.includes('signingSecret') ?? false;
  const done = [
    activeKeys.length > 0,
    o.sampforceCalledIn,
    o.webhookSaved,
    !!result?.ok,
    !!card.access.updatedAt && card.assignedCount !== 0,
  ];
  const step = Math.max(
    0,
    done.findIndex((d) => !d),
  );

  const values = () => ({
    webhookUrl: hook.trim(),
    ...(secret.trim() ? { signingSecret: secret.trim() } : {}),
    calendarOwner: owner.trim() || null,
    invitations: invites,
    syncScope: scope,
    shareBusyTitles: titles,
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[240px_1fr]" data-testid="sampforce-wizard">
      <SampConnectLink app="sampforce" connected={done.every(Boolean)} className="lg:col-span-2" />
      <ol className="flex gap-2 overflow-x-auto lg:flex-col" aria-label="Setup steps">
        {[
          'Create connection key',
          'Paste into SampForce',
          'SampForce’s webhook details',
          'Test the connection',
          'Choose who uses it',
        ].map((t, i) => (
          <li
            key={t}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-label',
              i === step ? 'bg-accent-soft text-text' : 'text-text-muted',
            )}
          >
            <span
              className={cn(
                'grid size-6 place-items-center rounded-full text-meta font-semibold',
                done[i]
                  ? 'bg-success text-bg'
                  : i === step
                    ? 'bg-accent text-accent-fg'
                    : 'bg-surface-raised',
              )}
            >
              {done[i] ? <Check className="size-3.5" /> : i + 1}
            </span>
            {t}
          </li>
        ))}
      </ol>

      <div className="grid gap-5">
        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-label text-danger"
          >
            <CircleX className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        ) : null}

        <WizardStep n={1} title="Create the connection key" done={done[0]!}>
          <p className="text-label font-normal text-text-muted">
            SampForce needs two things from SampConnect: the <b>API address</b> and a <b>key</b>.
            Press the button: SampConnect makes the key and checks that the address works from
            outside, exactly as SampForce will call it.
          </p>
          {o.addressProblem ? (
            <p
              className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-label font-normal text-text"
              data-testid="address-problem"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>
                {o.addressProblem}
                {differs ? (
                  <>
                    {' '}
                    You are using SampConnect at{' '}
                    <code className="font-mono">{browserApi.replace(/\/api$/, '')}</code>; that is
                    usually the right value.
                  </>
                ) : null}
              </span>
            </p>
          ) : null}
          {issued ? (
            <div
              className="grid gap-3 rounded-2xl border border-success/40 bg-success/5 p-4"
              data-testid="issued-key"
            >
              <p className="flex items-center gap-2 text-label text-text">
                <CircleCheck className="size-4 text-success" /> Your connection details. Copy the
                key now: it is shown only once.
              </p>
              <CopyRow label="API address (base URL)" value={issued.apiBaseUrl} />
              <CopyRow label="API key" value={issued.key} secret />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(
                      `SampConnect API address: ${issued.apiBaseUrl}\nSampConnect API key: ${issued.key}`,
                    );
                    toast({ title: 'Both copied', tone: 'success' });
                  }}
                >
                  <ClipboardPaste /> Copy both
                </Button>
              </div>
              {issued.check ? (
                <p
                  className={cn(
                    'flex items-start gap-2 rounded-lg p-3 text-label font-normal',
                    issued.check.ok ? 'bg-success/10 text-success' : 'bg-warning/10 text-text',
                  )}
                  data-testid="address-check"
                >
                  {issued.check.ok ? (
                    <CircleCheck className="mt-0.5 size-4 shrink-0" />
                  ) : (
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                  )}
                  {issued.check.message}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                loading={busy === 'key'}
                disabled={!online || !!busy || !card.allowed}
                onClick={() =>
                  void run('key', async () => setIssued(await admin.issueWorkspaceKey('SampForce')))
                }
              >
                <KeyRound /> {activeKeys.length ? 'Create a new key' : 'Create connection key'}
              </Button>
              {activeKeys.length ? (
                <span className="text-meta text-text-subtle">
                  {activeKeys.length} key{activeKeys.length === 1 ? '' : 's'} already active
                  {activeKeys[0]?.lastUsedAt
                    ? ` · last used ${when(activeKeys[0].lastUsedAt)}`
                    : ' · not used by SampForce yet'}
                </span>
              ) : null}
            </div>
          )}
        </WizardStep>

        <WizardStep n={2} title="Paste them into SampForce" done={done[1]!}>
          <Steps
            steps={[
              {
                title: 'Open SampForce',
                body: 'Sign in to SampForce as an admin and open Settings → Integrations → SampConnect calendar.',
              },
              {
                title: 'Paste the address and key',
                body: 'Paste the API address into “SampConnect URL” and the key into “API key”, then press Save or Connect.',
              },
              {
                title: 'SampForce checks it',
                body: 'SampForce calls SampConnect once. This step turns green here as soon as that call arrives.',
              },
            ]}
          />
          {!o.sampforceCalledIn ? (
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              <RefreshCw /> I’ve done this, check again
            </Button>
          ) : (
            <p className="flex items-center gap-2 text-label text-success">
              <CircleCheck className="size-4" /> SampForce has called SampConnect.
            </p>
          )}
        </WizardStep>

        <WizardStep n={3} title="Copy SampForce’s webhook details back" done={done[2]!}>
          <p className="text-label font-normal text-text-muted">
            After saving, SampForce shows a <b>webhook address</b> and a <b>signing secret</b>.
            Paste them here (you can paste both at once into either box).
          </p>
          <Field
            label="Webhook address"
            htmlFor="sf-hook"
            hint="Starts with https:// and ends in something like /hooks/sampconnect-calendar/…"
          >
            <Input
              id="sf-hook"
              value={hook}
              placeholder="https://sampforce.yourcompany.com/api/v1/hooks/sampconnect-calendar/…"
              onChange={(e) => setHook(e.target.value)}
              onPaste={(e) => {
                const p = splitWebhookPaste(e.clipboardData.getData('text'));
                if (p.url && p.secret) {
                  e.preventDefault();
                  setHook(p.url);
                  setSecret(p.secret);
                }
              }}
            />
          </Field>
          <Field
            label="Signing secret"
            htmlFor="sf-secret"
            hint={
              secretStored
                ? 'A secret is stored securely. Paste a new one only to replace it.'
                : 'Often starts with whsec_. Stored encrypted, never shown again.'
            }
          >
            <Input
              id="sf-secret"
              type="password"
              autoComplete="new-password"
              value={secret}
              placeholder={secretStored ? '•••••••• stored' : 'Paste the signing secret'}
              onChange={(e) => setSecret(e.target.value)}
              onPaste={(e) => {
                const p = splitWebhookPaste(e.clipboardData.getData('text'));
                if (p.url && p.secret) {
                  e.preventDefault();
                  setHook(p.url);
                  setSecret(p.secret);
                }
              }}
            />
          </Field>
          <details className="rounded-xl border border-border bg-surface-raised p-3">
            <summary className="cursor-pointer text-label text-text">
              More settings (optional)
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field
                label="Company calendar"
                htmlFor="sf-owner"
                hint="Meetings with no matching organizer go here. Empty: the primary super admin."
              >
                <Input
                  id="sf-owner"
                  type="email"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  placeholder="kunal@company.com"
                />
              </Field>
              <Field label="Who emails attendees" htmlFor="sf-inv">
                <select
                  id="sf-inv"
                  value={invites}
                  onChange={(e) => setInvites(e.target.value)}
                  className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text"
                >
                  <option value="sampforce">SampForce (it already sends calendar files)</option>
                  <option value="sampconnect">SampConnect (invite with join link)</option>
                </select>
              </Field>
              <Field label="Meetings sent to SampForce" htmlFor="sf-scope">
                <select
                  id="sf-scope"
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text"
                >
                  <option value="clients">Client meetings</option>
                  <option value="all">Every meeting</option>
                </select>
              </Field>
              <label className="flex items-center gap-2 pt-6 text-label text-text">
                <input
                  type="checkbox"
                  checked={titles}
                  onChange={(e) => setTitles(e.target.checked)}
                />{' '}
                Show meeting titles in busy times
              </label>
            </div>
          </details>
          <div className="flex flex-wrap gap-2">
            <Button
              loading={busy === 'save'}
              disabled={!online || !!busy || !hook.trim() || (!secret.trim() && !secretStored)}
              onClick={() =>
                void run('save', async () => {
                  await settings.save(SAMPFORCE_PROVIDER_ID, true, values());
                  setSecret('');
                  toast({ title: 'SampForce details saved', tone: 'success' });
                  setResult(await settings.test(SAMPFORCE_PROVIDER_ID));
                })
              }
            >
              <Check /> Save and test
            </Button>
          </div>
        </WizardStep>

        <WizardStep n={4} title="Test the connection" done={done[3]!}>
          {result ? (
            <div
              role="status"
              data-testid="test-result"
              className={cn(
                'flex items-start gap-3 rounded-xl border p-4',
                result.ok ? 'border-success/30 bg-success/10' : 'border-danger/30 bg-danger/10',
              )}
            >
              {result.ok ? (
                <CircleCheck className="mt-0.5 size-5 text-success" />
              ) : (
                <CircleX className="mt-0.5 size-5 text-danger" />
              )}
              <span>
                <span
                  className={cn('block text-label', result.ok ? 'text-success' : 'text-danger')}
                >
                  {result.ok ? 'Connection works' : 'Connection failed'}
                </span>
                <span className="block text-label font-normal text-text">{result.message}</span>
                <span className="block text-meta text-text-subtle">
                  {when(result.testedAt)}
                  {result.latencyMs !== null ? ` · ${result.latencyMs} ms` : ''}
                </span>
              </span>
            </div>
          ) : (
            <p className="text-label font-normal text-text-muted">
              Save SampForce’s details first, then test.
            </p>
          )}
          <Button
            variant="secondary"
            loading={busy === 'test'}
            disabled={!online || !!busy || !o.webhookSaved}
            onClick={() =>
              void run('test', async () => setResult(await settings.test(SAMPFORCE_PROVIDER_ID)))
            }
          >
            <Zap /> Test connection
          </Button>
        </WizardStep>

        <WizardStep n={5} title="Choose who uses SampForce" done={done[4]!}>
          <p className="text-label font-normal text-text-muted">
            {card.assignedCount === null
              ? 'Right now everyone in the workspace can use SampForce. Choose people or groups to limit it.'
              : card.assignedCount === 0
                ? 'Nobody has SampForce yet: it stays hidden from everyone until you choose people, groups or everyone.'
                : `${card.assignedCount} ${card.assignedCount === 1 ? 'person' : 'people'} can use SampForce. Everyone else doesn’t see it.`}{' '}
            Each person can also connect their own SampForce account in Settings → My integrations.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => onGo('people')}>
              <Users /> Choose people
            </Button>
            <Button variant="secondary" onClick={() => onGo('groups')}>
              <UsersRound /> Choose groups
            </Button>
          </div>
        </WizardStep>
      </div>
    </div>
  );
}

function WizardStep({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        'grid gap-3 rounded-2xl border bg-surface p-5',
        done ? 'border-success/40' : 'border-border',
      )}
      data-testid={`wizard-step-${n}`}
    >
      <h3 className="flex items-center gap-3 font-display text-body font-semibold text-text">
        <span
          className={cn(
            'grid size-7 place-items-center rounded-full text-meta',
            done ? 'bg-success text-bg' : 'bg-accent text-accent-fg',
          )}
        >
          {done ? <Check className="size-4" /> : n}
        </span>
        {title}
        {done ? <Badge tone="success">Done</Badge> : null}
      </h3>
      {children}
    </section>
  );
}

function useDirectory() {
  const { getAccessToken } = useAuth();
  const [users, setUsers] = React.useState<UserSummary[]>([]);
  React.useEffect(() => {
    void (async () =>
      setUsers(
        await apiRequest<UserSummary[]>('GET', '/v1/users', {
          token: await getAccessToken(),
        }).catch(() => []),
      ))();
  }, [getAccessToken]);
  return users;
}

/** People access, group access and feature permissions share one draft and one Save bar. */
function AccessEditor({
  card,
  hub,
  tab,
  onHub,
  online,
}: {
  card: IntegrationHubCard;
  hub: IntegrationHub;
  tab: 'people' | 'groups' | 'permissions';
  onHub: (h: IntegrationHub) => void;
  online: boolean;
}) {
  const api = useWorkspaceAdminApi();
  const { toast } = useToast();
  const users = useDirectory();
  const a = card.access;
  const [enabled, setEnabled] = React.useState(a.enabled);
  const [mode, setMode] = React.useState<IntegrationAccessMode>(a.mode);
  const [userIds, setUserIds] = React.useState(new Set(a.userIds));
  const [groupIds, setGroupIds] = React.useState(new Set(a.groupIds));
  const [blocked, setBlocked] = React.useState(new Set(a.excludedUserIds ?? []));
  const [off, setOff] = React.useState(new Set(a.disabledFeatures));
  const [q, setQ] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const dirty =
    enabled !== a.enabled ||
    mode !== a.mode ||
    [...userIds].sort().join() !== [...a.userIds].sort().join() ||
    [...groupIds].sort().join() !== [...a.groupIds].sort().join() ||
    [...blocked].sort().join() !== [...(a.excludedUserIds ?? [])].sort().join() ||
    [...off].sort().join() !== [...a.disabledFeatures].sort().join();
  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, id: string, on: boolean) => {
    const n = new Set(set);
    if (on) n.add(id);
    else n.delete(id);
    setter(n);
    if (on && mode !== 'selected' && setter !== setOff && setter !== setBlocked)
      setMode('selected');
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onHub(
        await api.saveAccess(card.entry.id, {
          enabled,
          mode,
          userIds: [...userIds],
          groupIds: [...groupIds],
          excludedUserIds: [...blocked],
          disabledFeatures: [...off],
        }),
      );
      toast({
        title: `Access to ${card.entry.name} saved`,
        description: 'Applied everywhere at once.',
        tone: 'success',
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const active = users.filter((u) => u.status === 'active' && u.role !== 'guest');
  const shown = active.filter((u) =>
    `${u.displayName} ${u.email} ${u.department ?? ''}`
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );

  return (
    <div className="grid gap-5 pb-20" data-testid={`access-${tab}`}>
      {tab !== 'permissions' ? (
        <section className="grid gap-3 rounded-2xl border border-border bg-surface p-5">
          <label className="flex items-center justify-between gap-4">
            <span>
              <span className="block text-label text-text">{card.entry.name} is on</span>
              <span className="block text-meta text-text-subtle">
                Off: nobody can use it; the connection stays saved.
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="size-5"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              aria-label={`${card.entry.name} on`}
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Who can use it">
            {(Object.keys(INTEGRATION_ACCESS_MODE_LABELS) as IntegrationAccessMode[]).map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  'rounded-xl border p-3 text-left text-label transition',
                  mode === m
                    ? 'border-accent bg-accent-soft text-text'
                    : 'border-border text-text-muted hover:border-border-strong',
                )}
              >
                {INTEGRATION_ACCESS_MODE_LABELS[m]}
              </button>
            ))}
          </div>
          {mode === 'selected' ? (
            <p className="text-meta text-text-subtle">
              {userIds.size} {userIds.size === 1 ? 'person' : 'people'} and {groupIds.size}{' '}
              {groupIds.size === 1 ? 'group' : 'groups'} selected.
            </p>
          ) : null}
          {blocked.size ? (
            <p className="text-meta text-danger" data-testid="access-blocked-count">
              {blocked.size} {blocked.size === 1 ? 'person is' : 'people are'} blocked: they never
              get {card.entry.name}, whatever their groups or this setting say.
            </p>
          ) : null}
        </section>
      ) : null}

      {tab === 'people' ? (
        <section className="grid gap-3">
          <p className="text-meta text-text-subtle">
            Tick people to give them access. Block someone to keep them out even when a group or
            “All workspace members” would let them in.
          </p>
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search people, e.g. Kunal"
            aria-label="Search people"
          />
          <ul className="grid gap-2 sm:grid-cols-2">
            {shown.map((u) => (
              <li key={u.userId}>
                <div
                  className={cn(
                    'flex items-center gap-3 rounded-xl border bg-surface p-3 transition',
                    blocked.has(u.userId)
                      ? 'border-danger/60'
                      : userIds.has(u.userId)
                        ? 'border-accent'
                        : 'border-border',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={userIds.has(u.userId) && !blocked.has(u.userId)}
                    disabled={blocked.has(u.userId)}
                    className={cn(mode !== 'selected' && 'opacity-60')}
                    onChange={(e) => toggle(userIds, setUserIds, u.userId, e.target.checked)}
                    aria-label={u.displayName}
                  />
                  <Avatar
                    name={u.displayName}
                    src={avatarUrl(u.avatarUrl)}
                    size="sm"
                    userId={u.userId}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label text-text">
                      <PersonLink userId={u.userId} name={u.displayName} />
                    </span>
                    <span className="block truncate text-meta text-text-subtle">
                      {blocked.has(u.userId) ? 'Blocked' : u.title || u.email}
                    </span>
                  </span>
                  {u.role !== 'owner' ? (
                    <button
                      type="button"
                      onClick={() => {
                        const on = !blocked.has(u.userId);
                        toggle(blocked, setBlocked, u.userId, on);
                        if (on) toggle(userIds, setUserIds, u.userId, false);
                      }}
                      className={cn(
                        'shrink-0 rounded-lg border px-2 py-1 text-meta transition',
                        blocked.has(u.userId)
                          ? 'border-danger/60 bg-danger/10 text-danger'
                          : 'border-border text-text-muted hover:border-border-strong',
                      )}
                      aria-pressed={blocked.has(u.userId)}
                      aria-label={`${blocked.has(u.userId) ? 'Unblock' : 'Block'} ${u.displayName}`}
                    >
                      {blocked.has(u.userId) ? 'Unblock' : 'Block'}
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : tab === 'groups' ? (
        <section className={cn('grid gap-3', mode !== 'selected' && 'opacity-60')}>
          {!hub.groups.length ? (
            <StateView
              state="empty"
              title="No groups yet"
              description="Create groups in Administration → Groups & teams."
            />
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {hub.groups.map((g) => (
                <li key={g.id}>
                  <label
                    className={cn(
                      'flex items-center gap-3 rounded-xl border bg-surface p-3',
                      groupIds.has(g.id) ? 'border-accent' : 'border-border',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={groupIds.has(g.id)}
                      onChange={(e) => toggle(groupIds, setGroupIds, g.id, e.target.checked)}
                      aria-label={g.name}
                    />
                    <span
                      className="grid size-9 place-items-center rounded-lg text-white"
                      style={{ background: g.color }}
                    >
                      <UsersRound className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label text-text">{g.name}</span>
                      <span className="block text-meta text-text-subtle">
                        {g.memberIds.length} people
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="grid gap-3">
          <p className="text-label font-normal text-text-muted">
            Choose which {card.entry.name} features people with access get. Switching one off stops
            it at once for everyone.
          </p>
          {card.entry.features.map((f) => (
            <label
              key={f.key}
              className="flex items-start justify-between gap-4 rounded-2xl border border-border bg-surface p-4"
            >
              <span>
                <span className="block text-label text-text">{f.label}</span>
                <span className="block text-meta text-text-subtle">{f.description}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="mt-1 size-5"
                checked={!off.has(f.key)}
                onChange={(e) => toggle(off, setOff, f.key, !e.target.checked)}
                aria-label={f.label}
              />
            </label>
          ))}
        </section>
      )}

      {error ? (
        <p role="alert" className="text-label text-danger">
          {error}
        </p>
      ) : null}
      <div
        className={cn(
          'sticky bottom-4 flex items-center gap-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-lg backdrop-blur transition',
          dirty ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <span className="flex-1 text-label text-text">You have unsaved access changes.</span>
        <Button loading={busy} disabled={!online || !dirty} onClick={() => void save()}>
          Save access
        </Button>
      </div>
      {a.updatedAt ? (
        <p className="text-meta text-text-subtle">
          Last changed {when(a.updatedAt)}
          {a.updatedByName ? ` by ${a.updatedByName}` : ''}.
        </p>
      ) : null}
    </div>
  );
}

function SyncTab({ card, online }: { card: IntegrationHubCard; online: boolean }) {
  if (card.entry.id === SAMPFORCE_PROVIDER_ID) return <SampforcePanel online={online} />;
  if (card.entry.personal === 'calendar_link')
    return (
      <div className="grid gap-3">
        <Stat label="People connected" value={String(card.personalConnections)} />
        <p className="text-label font-normal text-text-muted">
          Each calendar refreshes every 15 minutes and on demand. People see their own sync status
          in Calendar & Meetings → Other calendars.
          {card.lastSync ? ` Last read ${when(card.lastSync.at)}.` : ''}
        </p>
      </div>
    );
  return (
    <p className="rounded-xl border border-border bg-surface p-4 text-label font-normal text-text-muted">
      {card.entry.name} doesn’t copy data on a schedule: SampConnect uses it the moment it’s needed.
      {card.view?.lastTest
        ? ` Last checked ${when(card.view.lastTest.testedAt)}: ${card.view.lastTest.message}`
        : ''}
    </p>
  );
}

function ActivityTab({ id }: { id: string }) {
  const api = useWorkspaceAdminApi();
  const [rows, setRows] = React.useState<IntegrationActivity[] | null>(null);
  React.useEffect(
    () =>
      void api
        .activity(id)
        .then(setRows)
        .catch(() => setRows([])),
    [api, id],
  );
  if (!rows) return <StateView state="loading" />;
  if (!rows.length)
    return (
      <StateView
        state="empty"
        title="Nothing yet"
        description="Connections, changes, tests and access changes show here."
      />
    );
  return (
    <ul
      className="divide-y divide-border rounded-2xl border border-border bg-surface"
      data-testid="hub-activity"
    >
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <Activity className="size-4 text-text-subtle" />
          <span className="min-w-0 flex-1">
            <span className="block text-label text-text">{r.label}</span>
            <span className="block text-meta text-text-subtle">
              {r.actorName ?? 'Someone'}
              {r.detail ? ` · ${r.detail}` : ''}
            </span>
          </span>
          <span className="text-meta text-text-subtle">{when(r.at)}</span>
        </li>
      ))}
    </ul>
  );
}
