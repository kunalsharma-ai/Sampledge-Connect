'use client';
import * as React from 'react';
import { Download, Search } from 'lucide-react';
import {
  SOCIAL_EVENT_RESULTS,
  type PlatformLinkedIdentitiesResponse,
  type PlatformSocialEventRow,
  type PlatformSocialEventsResponse,
  type PlatformSocialPerson,
  type SocialEventResult,
} from '@sampledge/contracts';
import { Badge, Button, Input, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SignInGlyph } from '../auth/social-sign-in';
import { errorText } from './api';
import { when } from './console';

const RESULT_LABEL: Record<SocialEventResult, string> = {
  success: 'Signed in',
  signup: 'New account',
  linked: 'Linked',
  unlinked: 'Unlinked',
  failure: 'Failed',
};
const RESULT_TONE: Record<SocialEventResult, 'success' | 'accent' | 'neutral' | 'danger'> = {
  success: 'success',
  signup: 'accent',
  linked: 'accent',
  unlinked: 'neutral',
  failure: 'danger',
};

/**
 * Super admin → Social sign-in → Sign-in log and Linked accounts: every social sign-in on the
 * platform (organizations and the Network), and who has which provider linked. Kept 180 days.
 */
export function SocialSignInLog({
  providers,
}: {
  providers: { id: string; name: string; icon?: string | null }[];
}) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<'log' | 'linked'>('log');
  const [q, setQ] = React.useState('');
  const [provider, setProvider] = React.useState('');
  const [result, setResult] = React.useState<SocialEventResult | ''>('');
  const [events, setEvents] = React.useState<PlatformSocialEventRow[]>([]);
  const [next, setNext] = React.useState<string | null>(null);
  const [linked, setLinked] = React.useState<PlatformLinkedIdentitiesResponse | null>(null);
  const [busy, setBusy] = React.useState(false);

  const query = React.useCallback(
    (extra: Record<string, string> = {}) => {
      const p = new URLSearchParams();
      if (q.trim()) p.set('q', q.trim());
      if (provider) p.set('provider', provider);
      for (const [k, v] of Object.entries(extra)) p.set(k, v);
      return p;
    },
    [q, provider],
  );

  const load = React.useCallback(
    async (more = false) => {
      setBusy(true);
      try {
        const token = await getAccessToken();
        if (tab === 'log') {
          const p = query({ limit: '50' });
          if (result) p.set('result', result);
          if (more && next) p.set('before', next);
          const r = await apiRequest<PlatformSocialEventsResponse>(
            'GET',
            `/v1/platform/social/events?${p}`,
            { token },
          );
          setEvents((old) => (more ? [...old, ...r.events] : r.events));
          setNext(r.next);
        } else {
          setLinked(
            await apiRequest<PlatformLinkedIdentitiesResponse>(
              'GET',
              `/v1/platform/social/identities?${query({ limit: '100' })}`,
              { token },
            ),
          );
        }
      } catch (e) {
        toast({ title: 'Couldn’t load', description: errorText(e), tone: 'danger' });
      } finally {
        setBusy(false);
      }
    },
    [tab, query, result, next, getAccessToken, toast],
  );

  // Reload when the filters change (search waits for typing to pause).
  React.useEffect(() => {
    const t = setTimeout(() => void load(false), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, q, provider, result]);

  const icon = (id: string | null) => providers.find((p) => p.id === id)?.icon ?? id ?? 'openid';

  const exportCsv = () => {
    const rows = [
      ['Time', 'Provider', 'Result', 'Name', 'Email', 'Space', 'Reason', 'IP', 'Device'],
      ...events.map((e) => [
        e.at,
        e.providerName ?? '',
        RESULT_LABEL[e.result],
        e.person?.name ?? '',
        e.person?.email ?? '',
        e.person?.space ?? '',
        e.reason ?? '',
        e.ip ?? '',
        e.device ?? '',
      ]),
    ];
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `social-sign-in-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="rounded-xl border border-border">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <div role="tablist" className="flex gap-1">
          {(
            [
              ['log', 'Sign-in log'],
              ['linked', 'Linked accounts'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'h-8 rounded-full border px-3 text-meta',
                tab === id
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="relative ms-auto min-w-48 flex-1 sm:max-w-72">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name or email"
            aria-label="Search name or email"
            className="ps-9"
          />
        </label>
        <select
          aria-label="Provider"
          className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
        >
          <option value="">All providers</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {tab === 'log' ? (
          <>
            <select
              aria-label="Result"
              className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
              value={result}
              onChange={(e) => setResult(e.target.value as SocialEventResult | '')}
            >
              <option value="">All results</option>
              {SOCIAL_EVENT_RESULTS.map((r) => (
                <option key={r} value={r}>
                  {RESULT_LABEL[r]}
                </option>
              ))}
            </select>
            <Button variant="secondary" size="sm" disabled={!events.length} onClick={exportCsv}>
              <Download className="size-4" /> CSV
            </Button>
          </>
        ) : null}
      </div>

      {tab === 'log' ? (
        events.length ? (
          <ul className="divide-y divide-border">
            {events.map((e) => (
              <li key={e.id} className="flex items-start gap-3 px-4 py-2.5">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-border bg-surface">
                  <SignInGlyph icon={icon(e.provider)} className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-label text-text">
                    <Person person={e.person} />
                    <Badge tone={RESULT_TONE[e.result]}>{RESULT_LABEL[e.result]}</Badge>
                    <span className="text-meta text-text-muted">{e.providerName ?? 'Unknown'}</span>
                  </p>
                  <p className="truncate text-meta text-text-subtle" title={e.reason ?? undefined}>
                    {[e.reason, e.device, e.ip].filter(Boolean).join(' · ') || ' '}
                  </p>
                </div>
                <span className="shrink-0 text-meta text-text-subtle">{when(e.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty busy={busy} />
        )
      ) : linked?.identities.length ? (
        <>
          <ul className="divide-y divide-border">
            {linked.identities.map((i) => (
              <li key={i.id} className="flex items-start gap-3 px-4 py-2.5">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-border bg-surface">
                  <SignInGlyph icon={icon(i.provider)} className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-label text-text">
                    <Person person={i.person} />
                    <span className="text-meta text-text-muted">{i.providerName}</span>
                    {i.primary ? <Badge tone="accent">Primary</Badge> : null}
                    {i.providerEmail && !i.emailVerified ? (
                      <Badge tone="warning">Email not verified by provider</Badge>
                    ) : null}
                  </p>
                  <p className="truncate text-meta text-text-subtle">
                    {i.providerEmail ? `${i.providerEmail} · ` : ''}Linked {when(i.linkedAt)} · Last
                    used {i.lastUsedAt ? when(i.lastUsedAt) : 'never'}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <p className="border-t border-border px-4 py-2 text-meta text-text-subtle">
            {linked.total.toLocaleString()} linked account{linked.total === 1 ? '' : 's'}
            {linked.total > linked.identities.length
              ? ` · showing the newest ${linked.identities.length}; search to narrow`
              : ''}
          </p>
        </>
      ) : (
        <Empty busy={busy} />
      )}

      {tab === 'log' && next ? (
        <div className="border-t border-border px-4 py-2 text-center">
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void load(true)}>
            Show older
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function Person({ person }: { person: PlatformSocialPerson | null }) {
  if (!person) return <span className="font-semibold text-text-muted">Not signed in</span>;
  return (
    <span className="min-w-0 truncate">
      <span className="font-semibold">{person.name}</span>{' '}
      <span className="text-meta text-text-muted">
        {person.email} · {person.space}
      </span>
    </span>
  );
}

function Empty({ busy }: { busy: boolean }) {
  return (
    <p className="px-4 py-6 text-center text-meta text-text-muted">
      {busy ? 'Loading…' : 'Nothing here yet.'}
    </p>
  );
}
