'use client';
import * as React from 'react';
import { RefreshCw, Search, UsersRound } from 'lucide-react';
import type { MadpLinkView, MadpMembersPage, PanelActivity } from '@sampledge/contracts';
import { Badge, Button, Card, Input, Skeleton } from '@sampledge/ui';
import { errorText } from './api';

type Req = <T>(method: string, path: string, body?: unknown) => Promise<T>;
const PATH = '/v1/platform/madp';

const STATE = {
  listed: { tone: 'success', label: 'Joined' },
  waiting: { tone: 'warning', label: 'Not joined yet' },
  teen: { tone: 'success', label: 'Teen' },
  guardian: { tone: 'warning', label: 'Waiting for a parent' },
  left: { tone: 'neutral', label: 'Deactivated' },
  suspended: { tone: 'danger', label: 'Suspended' },
  off: { tone: 'neutral', label: 'Closed by MADP' },
  deleted: { tone: 'danger', label: 'Deleted' },
} as const;

const ACTIVE = {
  day: 'Active in 24 hours',
  week: 'Active in 7 days',
  month: 'Active in 30 days',
  never: 'Never opened',
} as const;

const NONE = { q: '', panel: '', audience: '', state: '', active: '' };
type Filters = typeof NONE;

/**
 * Who came from MADP (docs/panel-network.md → MADP users): counts and a list to look at. Everything that changes an
 * account is done in MADP, and contact details never get here.
 */
export function MadpUsers({ req }: { req: Req }) {
  const [link, setLink] = React.useState<MadpLinkView | null>(null);
  const [counts, setCounts] = React.useState<PanelActivity | null>(null);
  const [page, setPage] = React.useState<MadpMembersPage | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [filters, setFilters] = React.useState<Filters>(NONE);
  const [words, setWords] = React.useState('');
  const [at, setAt] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [again, reload] = React.useReducer((n: number) => n + 1, 0);

  // One question per pause in typing.
  React.useEffect(() => {
    const id = setTimeout(() => {
      setFilters((f) => (f.q === words.trim() ? f : { ...f, q: words.trim() }));
      setAt(1);
    }, 300);
    return () => clearTimeout(id);
  }, [words]);

  React.useEffect(() => {
    let gone = false;
    Promise.all([
      req<MadpLinkView>('GET', PATH),
      req<PanelActivity>('GET', `${PATH}/activity`),
    ]).then(
      ([l, a]) => {
        if (gone) return;
        setLink(l);
        setCounts(a);
      },
      (e) => !gone && setError(errorText(e)),
    );
    return () => {
      gone = true;
    };
  }, [req, again]);

  React.useEffect(() => {
    let gone = false;
    setLoading(true);
    const query = new URLSearchParams(
      Object.entries({ ...filters, page: String(at) }).filter(([, v]) => v),
    );
    req<MadpMembersPage>('GET', `${PATH}/members?${query.toString()}`)
      .then(
        (p) => {
          if (gone) return;
          setPage(p);
          setError(null);
        },
        (e) => !gone && setError(errorText(e)),
      )
      .finally(() => !gone && setLoading(false));
    return () => {
      gone = true;
    };
  }, [req, filters, at, again]);

  // Nobody ever came: the card above says how to connect.
  if (link && counts && !counts.all.accounts && !counts.deleted) return null;

  const pick = (key: keyof Filters) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    setFilters({ ...filters, [key]: e.target.value });
    setAt(1);
  };
  const names = new Map(link?.panels.map((p) => [p.panel, p.name]));
  const pages = page ? Math.max(1, Math.ceil(page.total / page.pageSize)) : 1;
  const s = counts?.states;
  const filtered = Object.values(filters).some(Boolean);
  return (
    <section aria-labelledby="madp-users" className="flex flex-col gap-4" data-testid="madp-users">
      <div className="flex flex-wrap items-center gap-3">
        <UsersRound className="size-6 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id="madp-users" className="text-lg font-semibold">
            MADP users
          </h2>
          <p className="text-sm text-text-muted">
            Members who came from the panels. Only to look at: accounts are managed in MADP.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={reload} disabled={loading}>
          <RefreshCw /> Refresh
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {(
          [
            ['Accounts', counts?.all.accounts],
            ['Active in 24 hours', counts?.all.day],
            ['Active in 7 days', counts?.all.week],
            ['Active in 30 days', counts?.all.month],
            ['Not joined yet', s && s.waiting + s.guardian],
            ['Deactivated or deleted', s && counts && s.left + counts.deleted],
          ] as const
        ).map(([label, n]) => (
          <Card key={label} className="flex flex-col-reverse gap-1 p-3">
            <dt className="text-meta text-text-muted">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums">
              {n === undefined ? <Skeleton className="h-7 w-12" /> : n.toLocaleString()}
            </dd>
          </Card>
        ))}
      </dl>
      {counts?.panels.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Accounts per panel">
          {counts.panels.map((p) => (
            <li key={p.panel}>
              <Badge tone="neutral">
                {p.name}: {p.accounts.toLocaleString()} accounts, {p.month.toLocaleString()} active
                in 30 days
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <Card className="flex flex-col gap-3 p-3 sm:p-4">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]">
          <span className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Search by name"
              placeholder="Search by name"
              value={words}
              maxLength={80}
              onChange={(e) => setWords(e.target.value)}
              className="ps-9"
            />
          </span>
          <Choice label="All panels" value={filters.panel} onChange={pick('panel')}>
            {[...names].map(([id, name]) => [id, name])}
          </Choice>
          <Choice label="Adults and teens" value={filters.audience} onChange={pick('audience')}>
            {[
              ['adult', 'Adults'],
              ['teen', 'Teens'],
            ]}
          </Choice>
          <Choice label="Every status" value={filters.state} onChange={pick('state')}>
            {Object.entries(STATE).map(([id, x]) => [id, x.label])}
          </Choice>
          <Choice label="Any activity" value={filters.active} onChange={pick('active')}>
            {Object.entries(ACTIVE)}
          </Choice>
        </div>
        {!page ? (
          <Skeleton className="h-40 w-full" />
        ) : page.items.length ? (
          <div className="overflow-x-auto" aria-busy={loading}>
            <table className="w-full min-w-[640px] text-start text-sm">
              <thead className="text-meta text-text-muted">
                <tr>
                  {['Name', 'Panel', 'Member', 'Status', 'Created', 'Last active'].map((h) => (
                    <th key={h} scope="col" className="px-2 py-2 text-start font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.items.map((m) => (
                  <tr key={m.userId} className="border-t border-border">
                    <td className="max-w-[220px] truncate px-2 py-2.5 font-medium">{m.name}</td>
                    <td className="px-2 py-2.5">
                      {m.panels.map((p) => names.get(p) ?? p.toUpperCase()).join(', ') || '–'}
                    </td>
                    <td className="px-2 py-2.5">{m.audience === 'teen' ? 'Teen' : 'Adult'}</td>
                    <td className="px-2 py-2.5">
                      <Badge tone={STATE[m.state].tone}>{STATE[m.state].label}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5">
                      {new Date(m.createdAt).toLocaleDateString()}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5">
                      {m.lastActiveAt ? new Date(m.lastActiveAt).toLocaleString() : 'Never'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-4 text-center text-sm text-text-muted">
            {filtered ? 'Nobody fits these filters.' : 'Nobody here yet.'}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
          <span className="flex-1" role="status">
            {page
              ? `${page.total.toLocaleString()} ${page.total === 1 ? 'member' : 'members'}`
              : ''}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={at <= 1 || loading}
            onClick={() => setAt(at - 1)}
          >
            Previous
          </Button>
          <span>
            Page {at} of {pages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={at >= pages || loading}
            onClick={() => setAt(at + 1)}
          >
            Next
          </Button>
        </div>
      </Card>
    </section>
  );
}

function Choice({
  label,
  value,
  onChange,
  children,
}: {
  /** Also the choice that filters nothing. */
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  children: string[][];
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={onChange}
      className="h-10 w-full min-w-0 rounded-md border border-border bg-surface px-3 text-sm text-text"
    >
      <option value="">{label}</option>
      {children.map(([id, text]) => (
        <option key={id} value={id}>
          {text}
        </option>
      ))}
    </select>
  );
}
