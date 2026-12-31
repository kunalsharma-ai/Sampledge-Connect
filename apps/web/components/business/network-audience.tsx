'use client';
import * as React from 'react';
import {
  COUNTRY_CODES,
  EMPTY_NETWORK_RULES,
  countryName,
  NETWORK_SOURCES,
  NETWORK_SOURCE_INFO,
  type NetworkAudienceRules,
  type NetworkReachOptions,
} from '@sampledge/contracts';
import { Field, Input, cn } from '@sampledge/ui';

const COUNTRIES = COUNTRY_CODES.map((c) => ({ code: c as string, name: countryName(c) })).sort(
  (a, b) => a.name.localeCompare(b.name),
);

const split = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const flip = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

/**
 * Who a network audience is made of (docs/broadcasts.md → SampConnect). Only numbers are shown:
 * the business never sees a list of people here.
 */
export function NetworkRulesEditor({
  rules,
  options,
  disabled,
  onChange,
}: {
  rules: NetworkAudienceRules | null;
  options: NetworkReachOptions | null;
  disabled?: boolean;
  onChange: (r: NetworkAudienceRules) => void;
}) {
  const r = rules ?? EMPTY_NETWORK_RULES;
  const shown = NETWORK_SOURCES.filter(
    (s) => !NETWORK_SOURCE_INFO[s].granted || options?.everyoneAllowed || r.sources.includes(s),
  );
  return (
    <fieldset disabled={disabled} className="grid gap-3" data-testid="network-rules">
      <legend className="mb-1 text-label text-text">People from (pick one or more)</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {shown.map((s) => {
          const on = r.sources.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              data-testid={`network-source-${s}`}
              onClick={() => onChange({ ...r, sources: flip(r.sources, s) })}
              className={cn(
                'rounded-lg border p-3 text-start disabled:opacity-70',
                on ? 'border-accent bg-accent/10' : 'border-border hover:bg-surface-2',
              )}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-label text-text">{NETWORK_SOURCE_INFO[s].label}</span>
                <span className="text-label font-semibold tabular-nums text-text">
                  {options?.counts[s] ?? ''}
                </span>
              </span>
              <span className="block text-meta text-text-muted">{NETWORK_SOURCE_INFO[s].hint}</span>
            </button>
          );
        })}
      </div>
      {options && !options.linked ? (
        <p className="text-meta text-warning">
          Your own SampConnect profile is not linked to this workspace yet, so connections,
          followers and communities are empty.
        </p>
      ) : null}
      {r.sources.includes('communities') && options?.communities.length ? (
        <div>
          <p className="mb-1 text-meta text-text-muted">
            Which communities? None picked means all of them.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {options.communities.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={r.communityIds.includes(c.id)}
                onClick={() => onChange({ ...r, communityIds: flip(r.communityIds, c.id) })}
                className={cn(
                  'rounded-full border px-3 py-1 text-meta',
                  r.communityIds.includes(c.id)
                    ? 'border-accent bg-accent/10 text-text'
                    : 'border-border text-text-muted',
                )}
              >
                {c.name} · {c.members}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {r.sources.includes('new_users') ? (
        <Field label="Joined in the last … days" htmlFor="n-days">
          <Input
            id="n-days"
            type="number"
            min={1}
            max={365}
            className="w-32"
            value={r.joinedWithinDays}
            onChange={(e) =>
              onChange({
                ...r,
                joinedWithinDays: Math.min(365, Math.max(1, Number(e.target.value) || 1)),
              })
            }
          />
        </Field>
      ) : null}
      <details open={!!(r.countries.length || r.cities.length || r.interests.length)}>
        <summary className="cursor-pointer text-meta text-text-muted">
          Narrow down by what people show to everyone in their profile
        </summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <Field label="Countries" htmlFor="n-country">
            <select
              id="n-country"
              className="h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value=""
              onChange={(e) =>
                e.target.value && onChange({ ...r, countries: flip(r.countries, e.target.value) })
              }
            >
              <option value="">{r.countries.length ? 'Add another…' : 'All countries'}</option>
              {COUNTRIES.filter((c) => !r.countries.includes(c.code)).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            {r.countries.length ? (
              <span className="mt-1.5 flex flex-wrap gap-1">
                {r.countries.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Remove ${countryName(c)}`}
                    onClick={() => onChange({ ...r, countries: flip(r.countries, c) })}
                    className="rounded-full border border-accent bg-accent/10 px-2 py-0.5 text-meta text-text"
                  >
                    {countryName(c)} ×
                  </button>
                ))}
              </span>
            ) : null}
          </Field>
          <Field label="Cities" htmlFor="n-city" hint="Comma separated">
            <Input
              id="n-city"
              defaultValue={r.cities.join(', ')}
              onBlur={(e) => onChange({ ...r, cities: split(e.target.value) })}
            />
          </Field>
          <Field label="Interests or skills" htmlFor="n-int" hint="Comma separated">
            <Input
              id="n-int"
              defaultValue={r.interests.join(', ')}
              onBlur={(e) => onChange({ ...r, interests: split(e.target.value) })}
            />
          </Field>
        </div>
      </details>
    </fieldset>
  );
}
