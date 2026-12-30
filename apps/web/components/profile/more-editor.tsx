'use client';
import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  EMPLOYMENT_LABELS,
  EMPTY_AVAILABILITY,
  FREELANCE_LABELS,
  FREELANCE_STATES,
  INDUSTRIES,
  JOB_SEARCH_LABELS,
  JOB_SEARCH_STATES,
  NETWORKING_CHOICES,
  NETWORKING_LABELS,
  START_CHOICES,
  START_LABELS,
  WORKPLACE_LABELS,
  WORKPLACE_TYPES,
  type CareerAvailability,
  type EmploymentType,
  type Featured,
  type MonthYear,
  type ProfileSections,
} from '@sampledge/contracts';
import { Button, Field, Input, Textarea, cn } from '@sampledge/ui';
import { isConnect } from '@/lib/connect-mode';
import { MonthYearPick, TagInput } from './profile-sections-editor';

type Props = { value: ProfileSections; onChange: (p: Partial<ProfileSections>) => void };
const newId = () => Math.random().toString(36).slice(2, 10);
const select =
  'h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

function Item({
  label,
  onRemove,
  children,
}: {
  label: string;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="relative grid gap-3 rounded-2xl border border-border p-3.5 pe-12 sm:grid-cols-2">
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className="absolute end-1.5 top-1.5 grid size-9 place-items-center rounded-full text-text-muted hover:bg-danger/10 hover:text-danger"
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
      {children}
    </div>
  );
}
const Add = ({
  children,
  ...rest
}: { children: React.ReactNode } & React.ComponentProps<typeof Button>) => (
  <Button size="sm" variant="secondary" className="self-start" {...rest}>
    <Plus /> {children}
  </Button>
);

/** Articles, papers and books. */
export function PublicationsEditor({ value, onChange }: Props) {
  const list = value.publications ?? [];
  const set = (id: string, x: Partial<(typeof list)[number]>) =>
    onChange({ publications: list.map((p) => (p.id === id ? { ...p, ...x } : p)) });
  return (
    <div className="flex flex-col gap-3" data-testid="publications-editor">
      {list.map((p) => (
        <Item
          key={p.id}
          label={p.title || 'publication'}
          onRemove={() => onChange({ publications: list.filter((x) => x.id !== p.id) })}
        >
          <Field label="Title" htmlFor={`pu-${p.id}-t`}>
            <Input
              id={`pu-${p.id}-t`}
              value={p.title}
              maxLength={200}
              onChange={(e) => set(p.id, { title: e.target.value })}
            />
          </Field>
          <Field label="Published in" htmlFor={`pu-${p.id}-p`} hint="Optional">
            <Input
              id={`pu-${p.id}-p`}
              value={p.publisher ?? ''}
              maxLength={120}
              onChange={(e) => set(p.id, { publisher: e.target.value })}
            />
          </Field>
          <MonthYearPick
            id={`pu-${p.id}-d`}
            label="Date"
            allowEmpty
            value={p.date}
            onChange={(date) => set(p.id, { date })}
          />
          <Field label="Written with" htmlFor={`pu-${p.id}-a`} hint="Optional">
            <Input
              id={`pu-${p.id}-a`}
              value={p.authors ?? ''}
              maxLength={300}
              onChange={(e) => set(p.id, { authors: e.target.value })}
            />
          </Field>
          {isConnect() ? null : (
            <Field label="Link" htmlFor={`pu-${p.id}-u`} hint="Optional">
              <Input
                id={`pu-${p.id}-u`}
                value={p.url ?? ''}
                maxLength={300}
                onChange={(e) => set(p.id, { url: e.target.value || null })}
              />
            </Field>
          )}
          <div className="sm:col-span-2">
            <Field label="What it is about" htmlFor={`pu-${p.id}-x`} hint="Optional">
              <Textarea
                id={`pu-${p.id}-x`}
                rows={2}
                value={p.description ?? ''}
                maxLength={1000}
                onChange={(e) => set(p.id, { description: e.target.value })}
              />
            </Field>
          </div>
        </Item>
      ))}
      <Add
        disabled={list.length >= 30}
        onClick={() =>
          onChange({
            publications: [
              ...list,
              {
                id: newId(),
                title: '',
                publisher: null,
                date: null,
                authors: null,
                description: null,
                url: null,
              },
            ],
          })
        }
      >
        Add publication
      </Add>
    </div>
  );
}

/** What somebody does for others. */
export function VolunteerEditor({ value, onChange }: Props) {
  const list = value.volunteer ?? [];
  const set = (id: string, x: Partial<(typeof list)[number]>) =>
    onChange({ volunteer: list.map((p) => (p.id === id ? { ...p, ...x } : p)) });
  const when = (id: string, key: 'start' | 'end', label: string, v: MonthYear | null) => (
    <MonthYearPick
      id={`vo-${id}-${key}`}
      label={label}
      allowEmpty
      value={v}
      onChange={(x) => set(id, { [key]: x })}
    />
  );
  return (
    <div className="flex flex-col gap-3" data-testid="volunteer-editor">
      {list.map((p) => (
        <Item
          key={p.id}
          label={p.role || 'volunteer work'}
          onRemove={() => onChange({ volunteer: list.filter((x) => x.id !== p.id) })}
        >
          <Field label="What you do" htmlFor={`vo-${p.id}-r`}>
            <Input
              id={`vo-${p.id}-r`}
              value={p.role}
              maxLength={100}
              placeholder="Teacher"
              onChange={(e) => set(p.id, { role: e.target.value })}
            />
          </Field>
          <Field label="Organisation" htmlFor={`vo-${p.id}-o`}>
            <Input
              id={`vo-${p.id}-o`}
              value={p.organization}
              maxLength={120}
              onChange={(e) => set(p.id, { organization: e.target.value })}
            />
          </Field>
          {when(p.id, 'start', 'From', p.start)}
          {when(p.id, 'end', 'Until (empty: still doing it)', p.end)}
          <div className="sm:col-span-2">
            <Field label="Description" htmlFor={`vo-${p.id}-d`} hint="Optional">
              <Textarea
                id={`vo-${p.id}-d`}
                rows={2}
                value={p.description ?? ''}
                maxLength={1000}
                onChange={(e) => set(p.id, { description: e.target.value })}
              />
            </Field>
          </div>
        </Item>
      ))}
      <Add
        disabled={list.length >= 20}
        onClick={() =>
          onChange({
            volunteer: [
              ...list,
              {
                id: newId(),
                role: '',
                organization: '',
                cause: null,
                start: null,
                end: null,
                description: null,
              },
            ],
          })
        }
      >
        Add volunteer work
      </Add>
    </div>
  );
}

/** Industries with the years in them, and what somebody is specialised in. */
export function ExpertiseEditor({ value, onChange }: Props) {
  const list = value.industryExperience ?? [];
  return (
    <div className="flex flex-col gap-4" data-testid="expertise-editor">
      <TagInput
        id="pm-specialisations"
        label="Specialisations"
        hint="Press Enter after each."
        values={value.specialisations ?? []}
        max={15}
        placeholder="Market research, Pastry, Paediatrics"
        onChange={(specialisations) => onChange({ specialisations })}
      />
      <div className="flex flex-col gap-2">
        <p className="text-label text-text">Industry experience</p>
        {list.map((x, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              aria-label="Industry"
              list="pm-industries-list"
              value={x.industry}
              maxLength={80}
              placeholder="Industry"
              onChange={(e) =>
                onChange({
                  industryExperience: list.map((y, j) =>
                    j === i ? { ...y, industry: e.target.value } : y,
                  ),
                })
              }
            />
            <label className="flex shrink-0 items-center gap-1.5 text-meta text-text-muted">
              <Input
                aria-label="Years"
                inputMode="numeric"
                className="w-16"
                value={x.years}
                onChange={(e) =>
                  onChange({
                    industryExperience: list.map((y, j) =>
                      j === i
                        ? {
                            ...y,
                            years: Math.min(70, Number(e.target.value.replace(/\D/g, '')) || 0),
                          }
                        : y,
                    ),
                  })
                }
              />
              years
            </label>
            <button
              type="button"
              aria-label={`Remove ${x.industry || 'industry'}`}
              onClick={() => onChange({ industryExperience: list.filter((_, j) => j !== i) })}
              className="grid size-9 shrink-0 place-items-center rounded-full text-text-muted hover:bg-danger/10 hover:text-danger"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        ))}
        <datalist id="pm-industries-list">
          {INDUSTRIES.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        <Add
          disabled={list.length >= 10}
          onClick={() => onChange({ industryExperience: [...list, { industry: '', years: 1 }] })}
        >
          Add industry
        </Add>
      </div>
    </div>
  );
}

const REFS = [
  ['project', 'projects', 'Project'],
  ['award', 'awards', 'Award'],
  ['certification', 'certifications', 'Certificate'],
  ['publication', 'publications', 'Publication'],
  ['experience', 'experience', 'Job'],
] as const;
export const refTitle = (s: ProfileSections, ref: NonNullable<Featured['ref']>) => {
  const key = REFS.find(([t]) => t === ref.type)?.[1];
  const item =
    key &&
    (s[key] as { id: string; title?: string; name?: string }[])?.find((x) => x.id === ref.id);
  return item ? (item.title ?? item.name ?? '') : null;
};

/** Up to six things from the profile that stand on top. */
export function FeaturedPick({ value, onChange }: Props) {
  const all = REFS.flatMap(([type, key, kind]) =>
    ((value[key] ?? []) as { id: string; title?: string; name?: string }[])
      .map((x) => ({ type, id: x.id, kind, title: (x.title ?? x.name ?? '').trim() }))
      .filter((x) => x.title),
  );
  const isOn = (x: { type: string; id: string }) =>
    value.featured.some((f) => f.ref?.type === x.type && f.ref.id === x.id);
  if (!all.length)
    return (
      <p className="text-meta text-text-muted">
        Add a job, project, award, certificate or publication first. Then pick what stands on top.
      </p>
    );
  return (
    <div className="flex flex-wrap gap-1.5" data-testid="featured-pick">
      {all.map((x) => {
        const on = isOn(x);
        return (
          <button
            key={`${x.type}-${x.id}`}
            type="button"
            aria-pressed={on}
            disabled={!on && value.featured.length >= 6}
            onClick={() =>
              onChange({
                featured: on
                  ? value.featured.filter((f) => !(f.ref?.type === x.type && f.ref.id === x.id))
                  : [
                      ...value.featured,
                      {
                        id: newId(),
                        title: x.title.slice(0, 100),
                        url: null,
                        description: null,
                        ref: { type: x.type, id: x.id },
                      },
                    ],
              })
            }
            className={chipLook(on)}
          >
            <span className="text-text-muted">{x.kind}</span> {x.title}
          </button>
        );
      })}
    </div>
  );
}

const chipLook = (on: boolean) =>
  cn(
    'min-h-9 max-w-full rounded-full border px-3 text-start text-meta transition-colors disabled:opacity-50',
    on ? 'border-accent bg-accent-soft font-medium text-text' : 'border-border text-text',
  );

function Many<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: Record<T, string>;
  value: readonly T[];
  onChange: (v: T[]) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-label text-text">{label}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {(Object.keys(items) as T[]).map((k) => {
          const on = value.includes(k);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== k) : [...value, k])}
              className={chipLook(on)}
            >
              {items[k]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Which work somebody looks for, freelance work, and whom they like to meet. */
export function AvailabilityEditor({ value, onChange }: Props) {
  const old = value.openToWork;
  const v: CareerAvailability =
    value.availability ??
    (old?.enabled
      ? {
          ...EMPTY_AVAILABILITY,
          jobSearch: 'open',
          roles: old.roles,
          workplaces: [...old.workplaces],
        }
      : EMPTY_AVAILABILITY);
  const set = (x: Partial<CareerAvailability>) =>
    // The older "Open to work" box lives on in here.
    onChange({ availability: { ...v, ...x }, ...(old ? { openToWork: null } : {}) });
  const { volunteer: _, ...jobTypes } = EMPLOYMENT_LABELS;
  return (
    <div className="flex flex-col gap-5" data-testid="availability-editor">
      <Field label="Are you looking for a job?" htmlFor="av-search">
        <select
          id="av-search"
          className={select}
          value={v.jobSearch}
          onChange={(e) => set({ jobSearch: e.target.value as CareerAvailability['jobSearch'] })}
        >
          {JOB_SEARCH_STATES.map((s) => (
            <option key={s} value={s}>
              {JOB_SEARCH_LABELS[s]}
            </option>
          ))}
        </select>
      </Field>
      {v.jobSearch === 'closed' ? null : (
        <>
          <TagInput
            id="av-roles"
            label="Which jobs?"
            hint="Press Enter after each."
            values={v.roles}
            max={5}
            placeholder="Sales Executive"
            onChange={(roles) => set({ roles })}
          />
          <Many<Exclude<EmploymentType, 'volunteer'>>
            label="Kind of job"
            items={jobTypes}
            value={v.employmentTypes.filter((x) => x !== 'volunteer')}
            onChange={(employmentTypes) => set({ employmentTypes })}
          />
          <Many
            label="Where you work"
            items={WORKPLACE_LABELS}
            value={v.workplaces}
            onChange={(workplaces) =>
              set({ workplaces: WORKPLACE_TYPES.filter((w) => workplaces.includes(w)) })
            }
          />
          <TagInput
            id="av-places"
            label="Places"
            hint="Cities or countries you would work in."
            values={v.locations}
            max={5}
            placeholder="Mumbai"
            onChange={(locations) => set({ locations })}
          />
          <Field label="When can you start?" htmlFor="av-start">
            <select
              id="av-start"
              className={select}
              value={v.start ?? ''}
              onChange={(e) =>
                set({ start: (e.target.value || null) as CareerAvailability['start'] })
              }
            >
              <option value="">Not said</option>
              {START_CHOICES.map((s) => (
                <option key={s} value={s}>
                  {START_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
      <Field label="Freelance work" htmlFor="av-freelance">
        <select
          id="av-freelance"
          className={select}
          value={v.freelance}
          onChange={(e) => set({ freelance: e.target.value as CareerAvailability['freelance'] })}
        >
          {FREELANCE_STATES.map((s) => (
            <option key={s} value={s}>
              {FREELANCE_LABELS[s]}
            </option>
          ))}
        </select>
      </Field>
      {v.freelance === 'no' ? null : (
        <Field label="What do you offer?" htmlFor="av-offer" hint="Optional">
          <Input
            id="av-offer"
            value={v.freelanceNote ?? ''}
            maxLength={200}
            placeholder="Logos and brochures, two weeks each"
            onChange={(e) => set({ freelanceNote: e.target.value })}
          />
        </Field>
      )}
      <Many
        label="Whom would you like to meet?"
        items={NETWORKING_LABELS}
        value={v.networking}
        onChange={(networking) =>
          set({ networking: NETWORKING_CHOICES.filter((n) => networking.includes(n)) })
        }
      />
    </div>
  );
}
