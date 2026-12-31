'use client';
import * as React from 'react';
import {
  BUSINESS_ACTIVITY_DAYS,
  BUSINESS_MODULES,
  type BusinessActivityPage,
} from '@sampledge/contracts';
import { Button, StateView } from '@sampledge/ui';
import { useBusinessApi } from '@/lib/business';
import { shopError } from '@/lib/shop';
import { selectClass } from './select-class';

const label = (key: string | null) =>
  key ? (BUSINESS_MODULES.find((m) => m.key === key)?.label ?? key) : 'Business access';

/** Business → Analytics & Reports → Activity (docs/business-roles.md): who changed what. */
export function ActivityLog() {
  const api = useBusinessApi();
  const [module, setModule] = React.useState('');
  const [userId, setUserId] = React.useState('');
  const [page, setPage] = React.useState<BusinessActivityPage | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let off = false;
    api.activity({ module, userId }).then(
      (p) => !off && (setPage(p), setError(null)),
      (e) => !off && setError(shopError(e)),
    );
    return () => {
      off = true;
    };
  }, [api, module, userId]);
  const more = () =>
    page?.next &&
    void api.activity({ module, userId, before: page.next }).then(
      (p) => setPage({ ...p, rows: [...page.rows, ...p.rows] }),
      (e) => setError(shopError(e)),
    );
  if (!page)
    return <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />;
  // Days as headings, in the time of whoever reads it.
  const days = new Map<string, BusinessActivityPage['rows']>();
  for (const r of page.rows) {
    const d = new Date(r.at).toLocaleDateString(undefined, { dateStyle: 'full' });
    days.set(d, [...(days.get(d) ?? []), r]);
  }
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6" data-testid="activity-log">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-60 flex-1 text-label text-text-muted">
          What your team changed in Business, kept for {BUSINESS_ACTIVITY_DAYS} days. Names of
          customers are not in it.
        </p>
        <div className="w-44">
          <select
            aria-label="Section"
            className={selectClass}
            value={module}
            onChange={(e) => setModule(e.target.value)}
          >
            <option value="">All sections</option>
            <option value="access">Business access</option>
            {BUSINESS_MODULES.filter((m) => m.built).map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div className="w-44">
          <select
            aria-label="Person"
            className={selectClass}
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
          >
            <option value="">Everybody</option>
            {page.people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {[...days].map(([d, rows]) => (
        <section key={d}>
          <h2 className="mb-1.5 text-meta font-semibold text-text-subtle">{d}</h2>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {rows.map((r) => (
              <li key={r.id} className="flex items-baseline gap-3 px-4 py-2 text-label">
                <time className="w-14 shrink-0 text-meta text-text-subtle" dateTime={r.at}>
                  {new Date(r.at).toLocaleTimeString(undefined, {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
                <span className="min-w-0 flex-1 break-words text-text">
                  <span className="font-semibold">{r.who.name}</span> {r.words}
                  {r.about ? <span className="text-text-muted"> ({r.about})</span> : null}
                </span>
                <span className="hidden shrink-0 text-meta text-text-subtle sm:block">
                  {label(r.module)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!page.rows.length ? (
        <StateView
          state="empty"
          title="Nothing written down yet"
          description="Changes from now on appear here."
        />
      ) : null}
      {error ? <p className="text-label text-danger">{error}</p> : null}
      {page.next ? (
        <Button variant="secondary" onClick={more}>
          Show more
        </Button>
      ) : null}
    </div>
  );
}
