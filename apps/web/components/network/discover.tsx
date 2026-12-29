'use client';
import * as React from 'react';
import {
  BellRing,
  Briefcase,
  Building2,
  Check,
  Copy,
  ExternalLink,
  GraduationCap,
  Link2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_QR_DESIGN,
  DISCOVER_FILTERS,
  DISCOVER_FILTER_LABELS,
  INDUSTRIES,
  INVITE_SHARE_LABELS,
  INVITE_SHARE_TARGETS,
  PEOPLE_MATCH_LABELS,
  PROSPECT_STATUS_LABELS,
  countryByCode,
  findOutsideLinks,
  initialsOf,
  inviteShareLinks,
  listCountries,
  renderQrCard,
  type DiscoverCard,
  type DiscoverFilter,
  type DiscoverPage,
  type DiscoverPerson,
  type InviteMessages,
  type NetworkListing,
  type NetworkLinkStatus,
  type PersonalInvite,
  type Prospect,
  type ProspectInvite,
  type ProspectStatus,
  type SuggestedPerson,
  type SuggestionReason,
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
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { newActionId, useNet, useNetwork } from '@/lib/network';
import { PersonLine, Section, Tabs, errorText } from './ui';
import { PersonRow } from './people';
import { Switch } from './profile';
import { QrCardView } from '../scan-profile/card-profile';
import { avatarUrl } from '../workspace/helpers';
import { SocialIcon } from '../profile/social-icon';

const Linkedin = ({ className }: { className?: string }) => (
  <SocialIcon network="linkedin" className={className} />
);

/**
 * People discovery on the web (docs/discovery.md): people search with filters, People you may
 * know with a reason on each card, "Find them outside" (LinkedIn or Google in your own browser,
 * nothing stored), your invite link with ready messages and who joined, and the private To
 * invite list. SampConnect never reads or imports anything from other platforms.
 */

type Filters = Partial<Record<DiscoverFilter, string>>;

const COUNTRIES = listCountries();
const countryName = (c: string | null) => (c ? (countryByCode(c)?.name ?? c) : null);

/** Designation · Company, Department, Location, School and skills, when the viewer may see them. */
export function CardLines({
  card,
  matched = [],
}: {
  card: DiscoverCard;
  matched?: DiscoverFilter[];
}) {
  const hit = (f: DiscoverFilter) => (matched.includes(f) ? 'text-accent font-medium' : '');
  const job = [card.title, card.company].filter(Boolean);
  return (
    <div className="mt-1 flex flex-col gap-0.5 text-meta text-text-muted" data-testid="card-lines">
      {job.length ? (
        <p className="flex items-center gap-1.5 truncate">
          <Briefcase className="size-3.5 shrink-0" aria-hidden />
          <span className={hit('title')}>{card.title}</span>
          {card.title && card.company ? ' · ' : null}
          <span className={hit('company')}>{card.company}</span>
          {card.department ? (
            <span className={cn('text-text-subtle', hit('department'))}> · {card.department}</span>
          ) : null}
        </p>
      ) : null}
      {card.location || card.industry ? (
        <p className="flex items-center gap-1.5 truncate">
          <MapPin className="size-3.5 shrink-0" aria-hidden />
          <span
            className={
              matched.some((m) => m === 'city' || m === 'region' || m === 'country')
                ? 'font-medium text-accent'
                : ''
            }
          >
            {card.location}
          </span>
          {card.location && card.industry ? ' · ' : null}
          <span className={hit('industry')}>{card.industry}</span>
        </p>
      ) : null}
      {card.school ? (
        <p className="flex items-center gap-1.5 truncate">
          <GraduationCap className="size-3.5 shrink-0" aria-hidden />
          <span className={hit('school')}>{card.school}</span>
        </p>
      ) : null}
      {card.skills.length || card.openToWork ? (
        <div className="mt-0.5 flex flex-wrap gap-1">
          {card.openToWork ? <Badge tone="success">#OpenToWork</Badge> : null}
          {card.skills.map((s) => (
            <Badge key={s} tone={matched.includes('skill') ? 'accent' : 'neutral'}>
              {s}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ─── people search ────────────────────────────────────────────────────────────

const select =
  'h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

/**
 * The full people search under the search bar: the words from the bar (`q`), filters, facets and
 * results; People you may know when nothing is asked.
 */
export function DiscoverPeople({
  onMessage,
  q,
  onClearQuery,
}: {
  onMessage: (userId: string) => void;
  /** Words from the People search bar (Enter or "See all results"). */
  q: string;
  onClearQuery: () => void;
}) {
  const { getAccessToken } = useAuth();
  const net = useNetwork();
  const [filters, setFilters] = React.useState<Filters>({});
  const [degree, setDegree] = React.useState<'' | '1' | '2' | '3'>('');
  const [openToWork, setOpenToWork] = React.useState(false);
  const [showFilters, setShowFilters] = React.useState(false);
  const [page, setPage] = React.useState<DiscoverPage | null>(null);
  const [items, setItems] = React.useState<DiscoverPerson[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [prospect, setProspect] = React.useState<Partial<Prospect> | null>(null);

  const active = DISCOVER_FILTERS.filter((f) => filters[f]?.trim());
  const asked = q.trim().length >= 2 || active.length > 0 || !!degree || openToWork;
  const params = React.useMemo(() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    for (const f of DISCOVER_FILTERS) if (filters[f]?.trim()) p.set(f, filters[f]!.trim());
    if (degree) p.set('degree', degree);
    if (openToWork) p.set('openToWork', 'true');
    return p;
  }, [q, filters, degree, openToWork]);

  const run = React.useCallback(
    async (pageNo = 0) => {
      if (!asked) {
        setPage(null);
        setItems([]);
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const p = new URLSearchParams(params);
        p.set('page', String(pageNo));
        const r = await apiRequest<DiscoverPage>('GET', `/v1/network/discover?${p}`, {
          token: await getAccessToken(),
        });
        setPage(r);
        setItems((cur) => (pageNo ? [...cur, ...r.items] : r.items));
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy(false);
      }
    },
    [asked, params, getAccessToken],
  );
  React.useEffect(() => {
    const t = setTimeout(() => void run(0), 300);
    return () => clearTimeout(t);
  }, [run]);
  React.useEffect(
    () => net.subscribe(['requests', 'connections', 'follows', 'blocks'], () => void run(0)),
    [net, run],
  );

  const setF = (f: DiscoverFilter, v: string) => setFilters((x) => ({ ...x, [f]: v }));
  const clear = () => {
    setFilters({});
    setDegree('');
    setOpenToWork(false);
  };
  const outside = findOutsideLinks({
    name: q.replace(/^@/, ''),
    title: filters.title,
    company: filters.company,
    city: filters.city,
  });

  return (
    <>
      <div
        className="rounded-xl border border-border bg-surface-glass p-5 shadow-md backdrop-blur-xl"
        data-testid="discover-panel"
      >
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-label text-text">
            {q ? (
              <>
                Results for <span className="text-accent">“{q}”</span>
              </>
            ) : (
              'Narrow down with filters'
            )}
          </p>
          {q ? (
            <Button size="sm" variant="ghost" onClick={onClearQuery}>
              <X /> Clear search
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={showFilters ? 'secondary' : 'ghost'}
            className="ml-auto"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((s) => !s)}
          >
            <SlidersHorizontal /> Filters{active.length ? ` (${active.length})` : ''}
          </Button>
        </div>
        {showFilters ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="discover-filters">
            <Field label={DISCOVER_FILTER_LABELS.country} htmlFor="f-country">
              <select
                id="f-country"
                className={select}
                value={filters.country ?? ''}
                onChange={(e) => setF('country', e.target.value)}
              >
                <option value="">Any country</option>
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            {(['region', 'city', 'title', 'company', 'department', 'skill', 'school'] as const).map(
              (f) => (
                <Field key={f} label={DISCOVER_FILTER_LABELS[f]} htmlFor={`f-${f}`}>
                  <Input
                    id={`f-${f}`}
                    value={filters[f] ?? ''}
                    maxLength={80}
                    placeholder={PLACEHOLDER[f]}
                    onChange={(e) => setF(f, e.target.value)}
                  />
                </Field>
              ),
            )}
            <Field label={DISCOVER_FILTER_LABELS.industry} htmlFor="f-industry">
              <Input
                id="f-industry"
                list="f-industries"
                value={filters.industry ?? ''}
                maxLength={80}
                placeholder="Any industry"
                onChange={(e) => setF('industry', e.target.value)}
              />
              <datalist id="f-industries">
                {INDUSTRIES.map((i) => (
                  <option key={i} value={i} />
                ))}
              </datalist>
            </Field>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
              <span className="text-meta text-text-subtle">Connection</span>
              {(
                [
                  ['', 'Anyone'],
                  ['1', '1st'],
                  ['2', '2nd'],
                  ['3', '3rd'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v || 'any'}
                  type="button"
                  aria-pressed={degree === v}
                  onClick={() => setDegree(v)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-meta',
                    degree === v
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted',
                  )}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={openToWork}
                onClick={() => setOpenToWork((x) => !x)}
                className={cn(
                  'rounded-full border px-3 py-1 text-meta',
                  openToWork
                    ? 'border-success bg-success/15 text-text'
                    : 'border-border text-text-muted',
                )}
              >
                #OpenToWork
              </button>
              {active.length || degree || openToWork ? (
                <Button size="sm" variant="ghost" className="ml-auto" onClick={clear}>
                  <X /> Clear filters
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        <p className="mt-3 text-meta text-text-subtle">
          Search covers everyone on SampConnect, not just your organization. You only find people by
          what they share with you, and only people who allow it. Exact email or phone lookups live
          in Contacts.
          {net.online ? '' : ' You’re offline: search needs a connection.'}
        </p>
      </div>

      {error ? <StateView state="error" title="Search failed" description={error} /> : null}

      {asked && page ? (
        <Section
          title={
            busy && !items.length
              ? 'Searching…'
              : `${page.total} ${page.total === 1 ? 'person' : 'people'}${page.total >= 500 ? '+' : ''}`
          }
          action={busy ? <span className="text-meta text-text-subtle">Updating…</span> : null}
        >
          {page.total ? <Facets page={page} filters={filters} onPick={setF} /> : null}
          {items.map((r) => (
            <PersonRow
              key={r.person.userId}
              person={r.person}
              relationship={r.relationship}
              onMessage={onMessage}
              detail={
                <>
                  <CardLines card={r.card} matched={r.matched} />
                  {r.matchedOn && r.matchedOn !== 'name' ? (
                    <p className="mt-1 text-meta text-text-subtle" data-testid="matched-on">
                      Matches your search: {PEOPLE_MATCH_LABELS[r.matchedOn]}
                    </p>
                  ) : null}
                </>
              }
            />
          ))}
          {!items.length && !busy ? (
            <StateView
              state="empty"
              title="No one on SampConnect matches"
              description="They may not have joined yet, or they keep those details private."
            />
          ) : null}
          {page.nextPage !== null ? (
            <div className="flex justify-center p-2">
              <Button
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void run(page.nextPage!)}
              >
                Show more
              </Button>
            </div>
          ) : null}
        </Section>
      ) : null}

      {asked && outside ? (
        <FindOutside
          links={outside}
          onAdd={() =>
            setProspect({
              name: q.replace(/^@/, '').trim(),
              title: filters.title ?? null,
              company: filters.company ?? null,
            })
          }
        />
      ) : null}

      {!asked ? <SuggestionCards onMessage={onMessage} /> : null}

      <ProspectDialog
        open={!!prospect}
        initial={prospect}
        onOpenChange={(o) => !o && setProspect(null)}
      />
    </>
  );
}

const PLACEHOLDER: Partial<Record<DiscoverFilter, string>> = {
  region: 'Maharashtra',
  city: 'Pune',
  title: 'Product manager',
  company: 'Globex',
  department: 'Marketing',
  skill: 'SQL',
  school: 'IIT Bombay',
};

/** Most common values among the matches: one tap narrows the search. */
function Facets({
  page,
  filters,
  onPick,
}: {
  page: DiscoverPage;
  filters: Filters;
  onPick: (f: DiscoverFilter, v: string) => void;
}) {
  const groups = (
    [
      ['country', page.facets.country],
      ['city', page.facets.city],
      ['industry', page.facets.industry],
      ['company', page.facets.company],
    ] as const
  ).filter(([f, list]) => !filters[f] && list.length > 1);
  if (!groups.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-2 pb-2" data-testid="facets">
      <span className="text-meta text-text-subtle">Narrow by</span>
      {groups.flatMap(([f, list]) =>
        list.slice(0, 4).map((x) => (
          <button
            key={`${f}:${x.value}`}
            type="button"
            onClick={() => onPick(f, x.value)}
            className="rounded-full border border-border px-2.5 py-0.5 text-meta text-text-muted hover:border-accent hover:text-text"
          >
            {f === 'country' ? countryName(x.value) : x.value}{' '}
            <span className="text-text-subtle">{x.count}</span>
          </button>
        )),
      )}
    </div>
  );
}

/**
 * Someone who isn't on SampConnect yet: search LinkedIn or Google in your own browser (nothing is
 * read or stored by SampConnect), then invite them or keep them on your To invite list.
 */
export function FindOutside({
  links,
  onAdd,
}: {
  links: { linkedin: string; google: string };
  onAdd: () => void;
}) {
  return (
    <section
      className="rounded-xl border border-dashed border-border-strong bg-surface p-4"
      data-testid="find-outside"
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">Not on SampConnect yet?</p>
          <p className="text-meta text-text-muted">
            Look them up on LinkedIn or Google in your browser, then invite them. SampConnect
            doesn’t read or save anything from those sites.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="secondary">
            <a href={links.linkedin} target="_blank" rel="noopener noreferrer">
              <Linkedin /> Search LinkedIn <ExternalLink className="opacity-60" />
            </a>
          </Button>
          <Button asChild size="sm" variant="secondary">
            <a href={links.google} target="_blank" rel="noopener noreferrer">
              <Search /> Search Google <ExternalLink className="opacity-60" />
            </a>
          </Button>
          <Button size="sm" onClick={onAdd}>
            <Plus /> Add to To invite
          </Button>
        </div>
      </div>
    </section>
  );
}

// ─── People you may know ──────────────────────────────────────────────────────

const REASON_ICON: Record<SuggestionReason, typeof Users> = {
  mutual: Users,
  invite: Send,
  follows_you: UserPlus,
  organization: Building2,
  company: Building2,
  school: GraduationCap,
  industry: Briefcase,
  title: Briefcase,
  city: MapPin,
  skills: Sparkles,
  country: MapPin,
  new: Sparkles,
  explore: Sparkles,
};

export function SuggestionCards({ onMessage }: { onMessage: (userId: string) => void }) {
  const { data, loading } = useNet<SuggestedPerson[]>('/v1/network/suggestions', [
    'connections',
    'requests',
    'blocks',
    'profile',
  ]);
  const net = useNetwork();
  const { toast } = useToast();
  if (loading && !data) return <StateView state="loading" title="Finding people you may know" />;
  if (!data?.length)
    return (
      <StateView
        state="empty"
        title="No suggestions yet"
        description="Add your company, city, industry and school to your profile, or connect with a few people, and suggestions appear here."
      />
    );
  const act = async (label: string, run: () => Promise<unknown>) => {
    try {
      const r = await run();
      if (r === null) toast({ title: `${label} queued`, description: 'Sends when you’re online.' });
    } catch (e) {
      toast({
        title: `Couldn’t ${label.toLowerCase()}`,
        description: errorText(e),
        tone: 'danger',
      });
    }
  };
  return (
    <section data-testid="suggestions">
      <h2 className="mb-2 px-1 text-label text-text">People you may know</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((s) => {
          const Icon = REASON_ICON[s.reasons[0] ?? 'mutual'];
          const r = s.relationship;
          return (
            <article
              key={s.person.userId}
              className="relative flex flex-col rounded-xl border border-border bg-surface p-4 shadow-sm"
            >
              <button
                type="button"
                aria-label={`Not interested in ${s.person.displayName}`}
                className="absolute right-2 top-2 rounded-sm p-1 text-text-subtle hover:bg-surface-raised hover:text-text"
                onClick={() =>
                  void act('Hide', () =>
                    net.act({
                      method: 'DELETE',
                      path: `/v1/network/suggestions/${s.person.userId}`,
                      label: `Hide ${s.person.displayName}`,
                      scopes: ['connections'],
                    }),
                  )
                }
              >
                <X className="size-4" />
              </button>
              <PersonLine person={s.person} />
              <CardLines card={s.card} />
              <p className="mt-2 flex items-center gap-1.5 text-meta text-accent">
                <Icon className="size-3.5" aria-hidden /> {s.reason}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {r.canRequest ? (
                  <Button
                    size="sm"
                    onClick={() =>
                      void act('Connect', () =>
                        net.act({
                          method: 'POST',
                          path: '/v1/network/requests',
                          body: {
                            clientActionId: newActionId(),
                            toUserId: s.person.userId,
                            circle: 'business',
                            message: '',
                          },
                          label: `Connect with ${s.person.displayName}`,
                          scopes: ['requests'],
                        }),
                      )
                    }
                  >
                    <UserPlus /> Connect
                  </Button>
                ) : null}
                {r.canFollow && !r.following && !r.followRequested ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void act('Follow', () =>
                        net.act({
                          method: 'PUT',
                          path: `/v1/network/follows/user/${s.person.userId}`,
                          label: `Follow ${s.person.displayName}`,
                          scopes: ['follows'],
                        }),
                      )
                    }
                  >
                    Follow
                  </Button>
                ) : r.following || r.followRequested ? (
                  <Badge>{r.following ? 'Following' : 'Requested'}</Badge>
                ) : null}
                {r.canMessage || (r.colleague && r.workUserId) ? (
                  <Button size="sm" variant="ghost" onClick={() => onMessage(s.person.userId)}>
                    Message
                  </Button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

// ─── invites ──────────────────────────────────────────────────────────────────

async function copy(text: string, toast: ReturnType<typeof useToast>['toast'], what = 'Copied') {
  await navigator.clipboard?.writeText(text).catch(() => undefined);
  toast({ title: what, tone: 'success' });
}

/** Ready-made messages per app, each with Copy. */
function MessagePicker({ messages }: { messages: InviteMessages }) {
  const { toast } = useToast();
  const [tab, setTab] = React.useState<'linkedin' | 'whatsapp' | 'email' | 'sms' | 'other'>(
    'linkedin',
  );
  const text =
    tab === 'email' ? `${messages.email.subject}\n\n${messages.email.body}` : messages[tab];
  return (
    <div className="flex flex-col gap-2" data-testid="invite-messages">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'linkedin', label: 'LinkedIn' },
          { id: 'whatsapp', label: 'WhatsApp' },
          { id: 'email', label: 'Email' },
          { id: 'sms', label: 'SMS' },
          { id: 'other', label: 'LINE, Instagram…' },
        ]}
      />
      <Textarea readOnly rows={tab === 'email' ? 7 : 4} value={text} aria-label="Invite message" />
      <div className="flex items-center gap-2">
        {tab === 'linkedin' ? (
          <span className="text-meta text-text-subtle">
            {messages.linkedin.length}/300 characters, fits a connection note.
          </span>
        ) : null}
        <Button
          size="sm"
          variant="secondary"
          className="ml-auto"
          onClick={() => void copy(text, toast, 'Message copied')}
        >
          <Copy /> Copy message
        </Button>
      </div>
    </div>
  );
}

/** Your invite link and QR, share buttons, ready messages and who joined through you. */
export function InviteHub() {
  const { data, reload } = useNet<PersonalInvite>('/v1/network/invites/personal', [
    'invites',
    'connections',
    'prospects',
  ]);
  const { getAccessToken, session } = useAuth();
  const { toast } = useToast();
  const [resetting, setResetting] = React.useState(false);
  const qr = React.useMemo(
    () =>
      data
        ? renderQrCard({
            url: data.url,
            design: { ...DEFAULT_QR_DESIGN, caption: 'Join me on SampConnect' },
            name: session?.user.displayName ?? '',
            photo: avatarUrl(session?.user.avatarUrl ?? null),
            initials: initialsOf(session?.user.displayName ?? ''),
          })
        : null,
    [data, session],
  );
  if (!data || !qr) return <StateView state="loading" title="Loading your invite link" />;
  const share = inviteShareLinks(data.url, data.messages);
  const reset = async () => {
    setResetting(true);
    try {
      await apiRequest('POST', '/v1/network/invites/personal/reset', {
        token: await getAccessToken(),
      });
      await reload();
      toast({ title: 'New invite link ready', description: 'The old link stopped working.' });
    } catch (e) {
      toast({ title: 'Couldn’t make a new link', description: errorText(e), tone: 'danger' });
    } finally {
      setResetting(false);
    }
  };
  return (
    <div className="flex flex-col gap-4" data-testid="invite-hub">
      <section className="grid gap-5 rounded-xl border border-border bg-surface-glass p-5 shadow-md backdrop-blur-xl md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-2">
          <QrCardView svg={qr} label="Your invite QR code" className="w-full max-w-[220px]" />
          <p className="text-center text-meta text-text-subtle">
            Scan with any phone camera to join and connect with you.
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div>
            <h2 className="text-h3 text-text">Your invite link</h2>
            <p className="text-label font-normal text-text-muted">
              Share it anywhere. Everyone who joins with it is connected with you straight away.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-md border border-accent/40 bg-accent-soft px-3 py-2">
            <Link2 className="size-4 shrink-0 text-accent" />
            <span className="min-w-0 flex-1 truncate text-meta text-text" data-testid="invite-url">
              {data.url}
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void copy(data.url, toast, 'Link copied')}
            >
              <Copy /> Copy
            </Button>
          </div>
          <div className="flex flex-wrap gap-2" data-testid="share-buttons">
            {INVITE_SHARE_TARGETS.map((t) => (
              <Button key={t} asChild size="sm" variant="secondary">
                <a
                  href={share[t]}
                  target={t === 'email' || t === 'sms' ? undefined : '_blank'}
                  rel="noopener noreferrer"
                >
                  {INVITE_SHARE_LABELS[t]}
                </a>
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => void reset()} loading={resetting}>
              <RefreshCw /> New link
            </Button>
          </div>
          <MessagePicker messages={data.messages} />
        </div>
      </section>

      <div className="grid grid-cols-3 gap-3">
        {(
          [
            ['Invites sent', data.stats.sent],
            ['Joined from your invites', data.stats.joined],
            ['Connected through invites', data.stats.connected],
          ] as const
        ).map(([label, n]) => (
          <div key={label} className="rounded-xl border border-border bg-surface p-4">
            <p className="text-meta text-text-subtle">{label}</p>
            <p className="mt-1 font-display text-h2 tabular-nums text-text">{n}</p>
          </div>
        ))}
      </div>

      <Section title="Joined through you">
        {data.joins.length ? (
          data.joins.map((j) => (
            <div key={j.person.userId} className="flex items-center gap-3 rounded-md px-2 py-2">
              <div className="min-w-0 flex-1">
                <PersonLine person={j.person} />
              </div>
              <Badge tone={j.newAccount ? 'success' : 'accent'}>
                {j.newAccount ? 'New to SampConnect' : 'Connected'}
              </Badge>
              <span className="text-meta text-text-subtle">
                {new Date(j.joinedAt).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                })}
              </span>
            </div>
          ))
        ) : (
          <p className="px-2 py-6 text-center text-label font-normal text-text-subtle">
            No one yet. Share your link on WhatsApp, LinkedIn or LINE to get started.
          </p>
        )}
      </Section>
    </div>
  );
}

// ─── To invite ────────────────────────────────────────────────────────────────

const STATUS_TONE: Record<ProspectStatus, 'neutral' | 'warning' | 'accent' | 'success'> = {
  to_invite: 'neutral',
  invited: 'warning',
  joined: 'accent',
  connected: 'success',
};

const remindIn = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
};

/** Your private list of people to bring to SampConnect, with status and reminders. */
export function ToInviteList({ onMessage }: { onMessage: (userId: string) => void }) {
  const { data, loading } = useNet<Prospect[]>('/v1/network/prospects', ['prospects']);
  const net = useNetwork();
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<'all' | ProspectStatus>('all');
  const [editing, setEditing] = React.useState<Partial<Prospect> | null>(null);
  const [sent, setSent] = React.useState<ProspectInvite | null>(null);
  const list = (data ?? []).filter((p) => filter === 'all' || p.status === filter);
  const count = (s: ProspectStatus) => (data ?? []).filter((p) => p.status === s).length;

  const invite = async (
    p: Prospect,
    channel: 'linkedin' | 'whatsapp' | 'email' | 'sms' | 'link',
  ) => {
    try {
      const r = await net.act<ProspectInvite>({
        method: 'POST',
        path: `/v1/network/prospects/${p.prospectId}/invite`,
        body: { clientActionId: newActionId(), channel },
        label: `Invite ${p.name}`,
        scopes: ['prospects', 'invites'],
      });
      if (!r) return toast({ title: 'Invite queued', description: 'Made when you’re online.' });
      setSent(r);
    } catch (e) {
      toast({ title: 'Couldn’t invite', description: errorText(e), tone: 'danger' });
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="to-invite">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          value={filter}
          onChange={setFilter}
          items={[
            { id: 'all', label: 'All', count: data?.length },
            { id: 'to_invite', label: 'To invite', count: count('to_invite') },
            { id: 'invited', label: 'Invited', count: count('invited') },
            { id: 'joined', label: 'Joined', count: count('joined') },
            { id: 'connected', label: 'Connected', count: count('connected') },
          ]}
        />
        <Button size="sm" className="ml-auto" onClick={() => setEditing({})}>
          <Plus /> Add person
        </Button>
      </div>
      <p className="text-meta text-text-subtle">
        Only you see this list. Paste a LinkedIn profile link you found, invite them in one tap, and
        we’ll mark them joined and connected when they sign up.
      </p>
      {loading && !data ? <StateView state="loading" title="Loading your list" /> : null}
      {data && !list.length ? (
        <StateView
          state="empty"
          title={filter === 'all' ? 'No one on your list yet' : 'No one here'}
          description="Add people you met at events, clients and colleagues you want on SampConnect."
        />
      ) : null}
      {list.map((p) => (
        <article
          key={p.prospectId}
          className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3"
          data-testid="prospect-row"
        >
          <div className="grid size-10 place-items-center rounded-full bg-accent-soft text-label text-accent">
            {initialsOf(p.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 truncate text-label text-text">
              {p.name}
              {p.linkedinUrl ? (
                <a
                  href={p.linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${p.name} on LinkedIn`}
                  className="text-[#0A66C2]"
                >
                  <Linkedin className="size-4" />
                </a>
              ) : null}
              <Badge tone={STATUS_TONE[p.status]}>{PROSPECT_STATUS_LABELS[p.status]}</Badge>
            </p>
            <p className="truncate text-meta text-text-muted">
              {[p.title, p.company].filter(Boolean).join(' · ') || p.email || p.phone || ' '}
            </p>
            {p.remindAt && p.status !== 'joined' && p.status !== 'connected' ? (
              <p className="flex items-center gap-1 text-meta text-warning">
                <BellRing className="size-3.5" /> Remind me{' '}
                {new Date(p.remindAt).toLocaleString(undefined, {
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </p>
            ) : null}
            {p.note ? <p className="truncate text-meta text-text-subtle">{p.note}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {p.person ? (
              p.status === 'connected' ? (
                <Button size="sm" onClick={() => onMessage(p.person!.userId)}>
                  Message
                </Button>
              ) : (
                <Badge tone="accent">On SampConnect as @{p.person.handle}</Badge>
              )
            ) : (
              <>
                {p.linkedinUrl ? (
                  <Button size="sm" onClick={() => void invite(p, 'linkedin')}>
                    <Linkedin /> Invite on LinkedIn
                  </Button>
                ) : null}
                <Button size="sm" variant="secondary" onClick={() => void invite(p, 'whatsapp')}>
                  WhatsApp
                </Button>
                {p.email ? (
                  <Button size="sm" variant="secondary" onClick={() => void invite(p, 'email')}>
                    Email
                  </Button>
                ) : null}
                {p.phone ? (
                  <Button size="sm" variant="secondary" onClick={() => void invite(p, 'sms')}>
                    Text
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => void invite(p, 'link')}>
                  <Link2 /> Link
                </Button>
              </>
            )}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Edit ${p.name}`}
              onClick={() => setEditing(p)}
            >
              <Pencil />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Remove ${p.name}`}
              onClick={() =>
                void net.act({
                  method: 'DELETE',
                  path: `/v1/network/prospects/${p.prospectId}`,
                  label: `Remove ${p.name}`,
                  scopes: ['prospects'],
                })
              }
            >
              <Trash2 />
            </Button>
          </div>
        </article>
      ))}
      <ProspectDialog
        open={!!editing}
        initial={editing}
        onOpenChange={(o) => !o && setEditing(null)}
      />
      <Dialog open={!!sent} onOpenChange={(o) => !o && setSent(null)}>
        {sent ? (
          <DialogContent
            title={`Invite ${sent.prospect.name}`}
            description={
              sent.delivery === 'sent'
                ? 'Sent. You can also share the message below.'
                : 'Copy the message and send it, or open the app with it filled in.'
            }
          >
            <SentInvite invite={sent} />
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

function SentInvite({ invite }: { invite: ProspectInvite }) {
  const { toast } = useToast();
  const share = inviteShareLinks(invite.url, invite.messages);
  return (
    <div className="flex flex-col gap-3">
      <MessagePicker messages={invite.messages} />
      <div className="flex flex-wrap gap-2">
        {invite.prospect.linkedinUrl ? (
          <Button asChild size="sm">
            <a
              href={invite.prospect.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void navigator.clipboard?.writeText(invite.messages.linkedin)}
            >
              <Linkedin /> Copy and open their LinkedIn
            </a>
          </Button>
        ) : null}
        <Button asChild size="sm" variant="secondary">
          <a href={share.whatsapp} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
        </Button>
        <Button asChild size="sm" variant="secondary">
          <a href={share.email}>Email</a>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void copy(invite.url, toast, 'Link copied')}
        >
          <Copy /> Copy link
        </Button>
      </div>
    </div>
  );
}

/** Add or edit someone on your To invite list. */
export function ProspectDialog({
  open,
  initial,
  onOpenChange,
}: {
  open: boolean;
  initial: Partial<Prospect> | null;
  onOpenChange: (o: boolean) => void;
}) {
  const net = useNetwork();
  const { toast } = useToast();
  const editing = !!initial?.prospectId;
  const [f, setF] = React.useState({
    name: '',
    linkedinUrl: '',
    email: '',
    phone: '',
    company: '',
    title: '',
    note: '',
    remind: '' as '' | '1' | '3' | '7' | 'keep' | 'clear',
  });
  React.useEffect(() => {
    if (!open) return;
    setF({
      name: initial?.name ?? '',
      linkedinUrl: initial?.linkedinUrl ?? '',
      email: initial?.email ?? '',
      phone: initial?.phone ?? '',
      company: initial?.company ?? '',
      title: initial?.title ?? '',
      note: initial?.note ?? '',
      remind: initial?.remindAt ? 'keep' : '',
    });
  }, [open, initial]);
  const save = async () => {
    const remindAt =
      f.remind === 'keep'
        ? undefined
        : f.remind === '' || f.remind === 'clear'
          ? editing
            ? null
            : undefined
          : remindIn(Number(f.remind));
    const body = {
      name: f.name,
      linkedinUrl: f.linkedinUrl,
      email: f.email,
      phone: f.phone,
      company: f.company,
      title: f.title,
      note: f.note,
      ...(remindAt !== undefined ? { remindAt } : {}),
    };
    try {
      await net.act({
        method: editing ? 'PATCH' : 'POST',
        path: editing ? `/v1/network/prospects/${initial!.prospectId}` : '/v1/network/prospects',
        body: editing ? body : { clientActionId: newActionId(), ...body },
        label: `${editing ? 'Update' : 'Add'} ${f.name}`,
        scopes: ['prospects'],
      });
      toast({ title: editing ? 'Saved' : `${f.name} added to To invite`, tone: 'success' });
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Not saved', description: errorText(e), tone: 'danger' });
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={editing ? `Edit ${initial?.name}` : 'Add to To invite'}
        description="Only you see this. Paste their LinkedIn profile link from your browser."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="pr-name">
            <Input
              id="pr-name"
              value={f.name}
              maxLength={80}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="Meera Shah"
            />
          </Field>
          <Field label="LinkedIn profile link" htmlFor="pr-li">
            <Input
              id="pr-li"
              value={f.linkedinUrl}
              onChange={(e) => setF({ ...f, linkedinUrl: e.target.value })}
              placeholder="linkedin.com/in/meera-shah"
            />
          </Field>
          <Field label="Designation" htmlFor="pr-title">
            <Input
              id="pr-title"
              value={f.title}
              maxLength={100}
              onChange={(e) => setF({ ...f, title: e.target.value })}
            />
          </Field>
          <Field label="Company" htmlFor="pr-company">
            <Input
              id="pr-company"
              value={f.company}
              maxLength={100}
              onChange={(e) => setF({ ...f, company: e.target.value })}
            />
          </Field>
          <Field label="Email (optional)" htmlFor="pr-email">
            <Input
              id="pr-email"
              type="email"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
          </Field>
          <Field label="Mobile (optional)" htmlFor="pr-phone">
            <Input
              id="pr-phone"
              value={f.phone}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
              placeholder="+91 98765 43210"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Note" htmlFor="pr-note">
              <Textarea
                id="pr-note"
                rows={2}
                maxLength={500}
                value={f.note}
                onChange={(e) => setF({ ...f, note: e.target.value })}
                placeholder="Met at the Fintech Summit, interested in a demo"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <p className="text-label text-text">Remind me to invite them</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {(
                [
                  ['', 'No reminder'],
                  ...(initial?.remindAt ? ([['keep', 'Keep current']] as const) : []),
                  ['1', 'Tomorrow'],
                  ['3', 'In 3 days'],
                  ['7', 'Next week'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v || 'none'}
                  type="button"
                  aria-pressed={f.remind === v}
                  onClick={() => setF({ ...f, remind: v as typeof f.remind })}
                  className={cn(
                    'rounded-full border px-3 py-1 text-meta',
                    f.remind === v
                      ? 'border-accent bg-accent-soft text-text'
                      : 'border-border text-text-muted',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!f.name.trim()} onClick={() => void save()}>
            <Check /> {editing ? 'Save' : 'Add'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── listing in SampConnect Network (work accounts) ──────────────────────────

/**
 * Work account → Privacy: whether people in other organizations can find you in SampConnect
 * Network. Shown when your organization lists its members.
 */
export function NetworkListingCard() {
  const { getAccessToken, space, personal } = useAuth();
  const { toast } = useToast();
  const [listing, setListing] = React.useState<NetworkListing | null>(null);
  React.useEffect(() => {
    if (space !== 'work' || personal) return;
    void (async () => {
      try {
        const s = await apiRequest<NetworkLinkStatus>('GET', '/v1/network/link', {
          token: await getAccessToken(),
        });
        setListing(s.listing ?? null);
      } catch {
        setListing(null);
      }
    })();
  }, [space, personal, getAccessToken]);
  if (!listing?.orgListsMembers) return null;
  const set = async (listed: boolean) => {
    try {
      const r = await apiRequest<NetworkListing>('PUT', '/v1/network/link/listing', {
        token: await getAccessToken(),
        body: { listed },
      });
      setListing(r);
      toast({
        title: listed
          ? 'You’re listed in SampConnect Network'
          : 'You’re hidden from SampConnect Network',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'Not saved', description: errorText(e), tone: 'danger' });
    }
  };
  return (
    <section
      className="flex items-start gap-3 rounded-2xl border border-border bg-surface-raised p-4"
      data-testid="network-listing"
    >
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">Show me in SampConnect Network</p>
        <p className="text-meta text-text-muted">
          Your organization lists its members so people in other companies can find, follow and
          connect with you by name, designation and department. Turn off to stay hidden.
        </p>
      </div>
      <Switch
        checked={listing.listed && !listing.optedOut}
        onChange={(v) => void set(v)}
        label="Show me in SampConnect Network"
      />
    </section>
  );
}

/**
 * Work account → Privacy: someone who had a personal SampConnect Network account before their
 * company joined keeps it (connections, chats, communities, posts) by signing in to it once here.
 * Hidden once the work account's own Network identity is in use (the server refuses then).
 */
export function PersonalNetworkLinkCard() {
  const { space, personal, claimPersonalNetwork } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  if (space !== 'work' || personal) return null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await claimPersonalNetwork(email.trim(), password);
      setPassword('');
      setOpen(false);
      toast({ title: 'Your personal SampConnect account is linked', tone: 'success' });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-raised p-4"
      data-testid="personal-network-link"
    >
      <div>
        <p className="text-label text-text">Already have a personal SampConnect account?</p>
        <p className="text-meta text-text-muted">
          Link it to this work account to keep your connections, chats, communities and posts in
          SampConnect Network. Sign in to it once to prove it is yours. Nothing is copied or
          changed, and it stays yours if you leave this organization.
        </p>
      </div>
      {!open ? (
        <div>
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Link my personal account
          </Button>
        </div>
      ) : (
        <form className="flex flex-col gap-2" onSubmit={(e) => void submit(e)}>
          <Field label="Personal account email" htmlFor="claim-email">
            <Input
              id="claim-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <Field label="Password" htmlFor="claim-password">
            <Input
              id="claim-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          {error && (
            <p role="alert" className="text-meta text-danger">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || !email || !password}>
              Link account
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
