'use client';
import * as React from 'react';
import {
  BookOpen,
  Briefcase,
  Clapperboard,
  Code,
  GraduationCap,
  Laptop,
  Lightbulb,
  Link2,
  Palette,
  PenTool,
  Plus,
  Rocket,
  Smile,
  Stethoscope,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  EMPLOYMENT_LABELS,
  EMPLOYMENT_TYPES,
  GENDER_OPTIONS,
  INDUSTRIES,
  listCountries,
  LANGUAGE_PROFICIENCIES,
  PROFICIENCY_LABELS,
  type PROFILE_CATEGORIES,
  RELATIONSHIP_LABELS,
  RELATIONSHIP_STATUSES,
  WORKPLACE_TYPES,
  type Certification,
  type Education,
  type Experience,
  type Featured,
  type LanguageProficiency,
  type MonthYear,
  type ProfileSections,
  type RelationshipStatus,
} from '@sampledge/contracts';
import { Button, Field, Input, Textarea, cn } from '@sampledge/ui';
import { useProfileUpload } from '@/lib/identity';

type Patch = (p: Partial<ProfileSections>) => void;

const select =
  'h-10 w-full rounded-md border border-border bg-surface px-3 text-label text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' }),
);
const WORKPLACE_LABELS: Record<(typeof WORKPLACE_TYPES)[number], string> = {
  on_site: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
};
const newId = () => Math.random().toString(36).slice(2, 10);
const thisYear = new Date().getFullYear();

function MonthYearPick({
  id,
  label,
  value,
  onChange,
  allowEmpty,
}: {
  id: string;
  label: string;
  value: MonthYear | null;
  onChange: (v: MonthYear | null) => void;
  allowEmpty?: boolean;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-label text-text">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label={`${label} month`}
          id={`${id}-m`}
          className={select}
          value={value?.month ?? ''}
          onChange={(e) =>
            onChange({
              year: value?.year ?? thisYear,
              month: e.target.value ? Number(e.target.value) : null,
            })
          }
        >
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <Input
          aria-label={`${label} year`}
          inputMode="numeric"
          placeholder="Year"
          value={value?.year ?? ''}
          onChange={(e) => {
            const y = e.target.value.replace(/\D/g, '').slice(0, 4);
            if (!y)
              return onChange(allowEmpty ? null : { year: thisYear, month: value?.month ?? null });
            onChange({ year: Number(y), month: value?.month ?? null });
          }}
        />
      </div>
    </fieldset>
  );
}

/** A list of short tags (skills, interests) with add on Enter or comma. */
export function TagInput({
  id,
  label,
  hint,
  values,
  onChange,
  max,
  placeholder,
}: {
  id: string;
  label: string;
  hint: string;
  values: string[];
  onChange: (v: string[]) => void;
  max: number;
  placeholder: string;
}) {
  const [text, setText] = React.useState('');
  const add = () => {
    const parts = text
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (!parts.length) return;
    const seen = new Set(values.map((v) => v.toLowerCase()));
    onChange([...values, ...parts.filter((p) => !seen.has(p.toLowerCase()))].slice(0, max));
    setText('');
  };
  return (
    <Field label={label} htmlFor={id} hint={`${hint} ${values.length}/${max}`}>
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-surface p-1.5">
        {values.map((v) => (
          <span
            key={v}
            className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-meta text-text"
          >
            {v}
            <button
              type="button"
              aria-label={`Remove ${v}`}
              onClick={() => onChange(values.filter((x) => x !== v))}
              className="rounded-full text-text-muted hover:text-text"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={text}
          disabled={values.length >= max}
          placeholder={values.length ? 'Add more…' : placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            } else if (e.key === 'Backspace' && !text && values.length)
              onChange(values.slice(0, -1));
          }}
          onBlur={add}
          className="h-8 min-w-[140px] flex-1 bg-transparent px-1 text-label text-text outline-none placeholder:text-text-subtle"
        />
      </div>
    </Field>
  );
}

function Card({
  children,
  onRemove,
  removeLabel,
}: {
  children: React.ReactNode;
  onRemove: () => void;
  removeLabel: string;
}) {
  return (
    <div className="relative rounded-xl border border-border bg-surface-raised p-3 pr-11">
      {children}
      <button
        type="button"
        aria-label={removeLabel}
        onClick={onRemove}
        className="absolute right-2 top-2 rounded-md p-1.5 text-text-muted hover:bg-danger/10 hover:text-danger"
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}

export function SectionTitle({
  icon,
  title,
  hint,
}: {
  icon: React.ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex items-center gap-2 pt-1">
      <span className="flex size-7 items-center justify-center rounded-lg bg-accent-soft text-accent">
        {icon}
      </span>
      <div>
        <p className="text-label font-semibold text-text">{title}</p>
        <p className="text-meta text-text-subtle">{hint}</p>
      </div>
    </div>
  );
}

/** Company logo: a small picture uploaded to your profile files. */
function LogoPick({
  logoId,
  company,
  onChange,
}: {
  logoId: string | null;
  company: string;
  onChange: (id: string | null) => void;
}) {
  const upload = useProfileUpload();
  const [preview, setPreview] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-label text-text">Company logo</span>
      <div className="flex items-center gap-2">
        <span className="grid size-10 place-items-center overflow-hidden rounded-lg border border-border bg-white text-meta font-bold text-slate-700">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="size-full object-contain" />
          ) : logoId ? (
            '✓'
          ) : (
            company.trim().slice(0, 2).toUpperCase() || '?'
          )}
        </span>
        <label className="cursor-pointer rounded-md border border-border px-2 py-1 text-meta text-text hover:border-accent">
          {busy ? 'Uploading…' : logoId ? 'Change' : 'Upload'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(ev) => {
              const f = ev.target.files?.[0];
              ev.target.value = '';
              if (!f) return;
              setBusy(true);
              setError(null);
              void upload(f)
                .then((r) => {
                  setPreview(r.url);
                  onChange(r.attachmentId);
                })
                .catch((x: Error) => setError(x.message))
                .finally(() => setBusy(false));
            }}
          />
        </label>
        {logoId ? (
          <button
            type="button"
            className="text-meta text-text-muted hover:text-danger"
            onClick={() => {
              setPreview(null);
              onChange(null);
            }}
          >
            Remove
          </button>
        ) : null}
      </div>
      {error ? <p className="text-meta text-danger">{error}</p> : null}
    </div>
  );
}

function update<T extends { id: string }>(list: T[], id: string, patch: Partial<T>): T[] {
  return list.map((x) => (x.id === id ? { ...x, ...patch } : x));
}

/** Work: experience, certifications, featured links and open to work (LinkedIn-style). */
export function WorkTab({
  value,
  onChange,
  links = true,
}: {
  value: ProfileSections;
  onChange: Patch;
  /** Off in a panel, where a profile has no links. */
  links?: boolean;
}) {
  const exp = value.experience;
  const certs = value.certifications;
  const feat = value.featured;
  const otw = value.openToWork ?? { enabled: false, roles: [], workplaces: [] };
  const setExp = (id: string, p: Partial<Experience>) =>
    onChange({ experience: update(exp, id, p) });
  const setCert = (id: string, p: Partial<Certification>) =>
    onChange({ certifications: update(certs, id, p) });
  const setFeat = (id: string, p: Partial<Featured>) => onChange({ featured: update(feat, id, p) });
  return (
    <div className="flex flex-col gap-3" data-testid="profile-work-tab">
      <label className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/10 p-3">
        <input
          type="checkbox"
          className="mt-1 size-4 accent-[var(--sc-color-success)]"
          checked={otw.enabled}
          onChange={(e) => onChange({ openToWork: { ...otw, enabled: e.target.checked } })}
        />
        <span className="flex-1">
          <span className="block text-label font-semibold text-text">Open to work</span>
          <span className="block text-meta text-text-muted">
            Shows a green #OpenToWork badge on your profile.
          </span>
          {otw.enabled ? (
            <span className="mt-2 grid gap-2 sm:grid-cols-2">
              <Input
                aria-label="Roles you are open to"
                placeholder="Roles, separated by commas"
                value={otw.roles.join(', ')}
                onChange={(e) =>
                  onChange({
                    openToWork: {
                      ...otw,
                      roles: e.target.value
                        .split(',')
                        .map((r) => r.trimStart())
                        .slice(0, 5),
                    },
                  })
                }
                onBlur={() =>
                  onChange({
                    openToWork: { ...otw, roles: otw.roles.map((r) => r.trim()).filter(Boolean) },
                  })
                }
              />
              <span className="flex flex-wrap gap-1.5">
                {WORKPLACE_TYPES.map((w) => {
                  const on = otw.workplaces.includes(w);
                  return (
                    <button
                      key={w}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        onChange({
                          openToWork: {
                            ...otw,
                            workplaces: on
                              ? otw.workplaces.filter((x) => x !== w)
                              : [...otw.workplaces, w],
                          },
                        })
                      }
                      className={cn(
                        'rounded-full border px-3 py-1 text-meta',
                        on
                          ? 'border-success bg-success/15 text-text'
                          : 'border-border text-text-muted',
                      )}
                    >
                      {WORKPLACE_LABELS[w]}
                    </button>
                  );
                })}
              </span>
            </span>
          ) : null}
        </span>
      </label>

      <SectionTitle
        icon={<Briefcase className="size-4" />}
        title="Experience"
        hint="Jobs, freelance work and volunteering. Your current role shows first."
      />
      {exp.map((e) => (
        <Card
          key={e.id}
          onRemove={() => onChange({ experience: exp.filter((x) => x.id !== e.id) })}
          removeLabel={`Remove ${e.title || 'role'}`}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Title" htmlFor={`x-${e.id}-t`}>
              <Input
                id={`x-${e.id}-t`}
                value={e.title}
                maxLength={100}
                placeholder="Product designer"
                onChange={(v) => setExp(e.id, { title: v.target.value })}
              />
            </Field>
            <Field label="Company" htmlFor={`x-${e.id}-c`}>
              <Input
                id={`x-${e.id}-c`}
                value={e.company}
                maxLength={100}
                onChange={(v) => setExp(e.id, { company: v.target.value })}
              />
            </Field>
            <Field label="Department" htmlFor={`x-${e.id}-d`}>
              <Input
                id={`x-${e.id}-d`}
                value={e.department ?? ''}
                maxLength={100}
                placeholder="Marketing"
                onChange={(v) => setExp(e.id, { department: v.target.value || null })}
              />
            </Field>
            <Field label="Employment type" htmlFor={`x-${e.id}-type`}>
              <select
                id={`x-${e.id}-type`}
                className={select}
                value={e.employmentType ?? ''}
                onChange={(v) =>
                  setExp(e.id, {
                    employmentType: (v.target.value || null) as Experience['employmentType'],
                  })
                }
              >
                <option value="">Choose…</option>
                {EMPLOYMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {EMPLOYMENT_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Location" htmlFor={`x-${e.id}-l`}>
              <div className="flex gap-2">
                <Input
                  id={`x-${e.id}-l`}
                  value={e.location ?? ''}
                  maxLength={100}
                  placeholder="City"
                  onChange={(v) => setExp(e.id, { location: v.target.value })}
                />
                <select
                  aria-label="Workplace"
                  className={cn(select, 'w-32')}
                  value={e.workplace ?? ''}
                  onChange={(v) =>
                    setExp(e.id, { workplace: (v.target.value || null) as Experience['workplace'] })
                  }
                >
                  <option value="">Workplace</option>
                  {WORKPLACE_TYPES.map((w) => (
                    <option key={w} value={w}>
                      {WORKPLACE_LABELS[w]}
                    </option>
                  ))}
                </select>
              </div>
            </Field>
            <MonthYearPick
              id={`x-${e.id}-s`}
              label="Start"
              value={e.start}
              onChange={(v) => v && setExp(e.id, { start: v })}
            />
            <div className="flex flex-col gap-1.5">
              {e.end ? (
                <MonthYearPick
                  id={`x-${e.id}-e`}
                  label="End"
                  value={e.end}
                  onChange={(v) => setExp(e.id, { end: v })}
                />
              ) : (
                <p className="mb-1.5 text-label text-text">End</p>
              )}
              <label className="flex items-center gap-2 text-meta text-text-muted">
                <input
                  type="checkbox"
                  checked={!e.end}
                  onChange={(v) =>
                    setExp(e.id, {
                      end: v.target.checked
                        ? null
                        : { year: thisYear, month: new Date().getMonth() + 1 },
                    })
                  }
                />
                I work here now
              </label>
            </div>
            <div className="sm:col-span-2">
              <Field label="Description" htmlFor={`x-${e.id}-d`} hint="Optional">
                <Textarea
                  id={`x-${e.id}-d`}
                  rows={2}
                  maxLength={2000}
                  value={e.description ?? ''}
                  onChange={(v) => setExp(e.id, { description: v.target.value })}
                />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field
                label="Key contributions and achievements"
                htmlFor={`x-${e.id}-a`}
                hint="One per line. Shown with a trophy on CareerSpace."
              >
                <Textarea
                  id={`x-${e.id}-a`}
                  rows={2}
                  maxLength={1500}
                  value={e.achievements ?? ''}
                  onChange={(v) => setExp(e.id, { achievements: v.target.value })}
                />
              </Field>
            </div>
            <TagInput
              id={`x-${e.id}-sk`}
              label="Skills used"
              hint="Up to 10."
              values={e.skills ?? []}
              max={10}
              placeholder="SQL, Leadership…"
              onChange={(skills) => setExp(e.id, { skills })}
            />
            <Field label="Company website" htmlFor={`x-${e.id}-w`} hint="Optional">
              <Input
                id={`x-${e.id}-w`}
                value={e.companyUrl ?? ''}
                maxLength={300}
                placeholder="acme.com"
                onChange={(v) => setExp(e.id, { companyUrl: v.target.value || null })}
              />
            </Field>
            <LogoPick
              logoId={e.logoId ?? null}
              company={e.company}
              onChange={(logoId) => setExp(e.id, { logoId })}
            />
          </div>
        </Card>
      ))}
      <Button
        variant="secondary"
        size="sm"
        disabled={exp.length >= 30}
        onClick={() =>
          onChange({
            experience: [
              ...exp,
              {
                id: newId(),
                title: '',
                company: '',
                employmentType: 'full_time',
                location: '',
                workplace: null,
                start: { year: thisYear, month: 1 },
                end: null,
                description: '',
              },
            ],
          })
        }
      >
        <Plus /> Add experience
      </Button>

      <SectionTitle
        icon={<GraduationCap className="size-4" />}
        title="Licences and certifications"
        hint="Courses and credentials, with a link to verify."
      />
      {certs.map((c) => (
        <Card
          key={c.id}
          onRemove={() => onChange({ certifications: certs.filter((x) => x.id !== c.id) })}
          removeLabel={`Remove ${c.name || 'certification'}`}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Name" htmlFor={`c-${c.id}-n`}>
              <Input
                id={`c-${c.id}-n`}
                value={c.name}
                maxLength={120}
                onChange={(v) => setCert(c.id, { name: v.target.value })}
              />
            </Field>
            <Field label="Issued by" htmlFor={`c-${c.id}-i`}>
              <Input
                id={`c-${c.id}-i`}
                value={c.issuer ?? ''}
                maxLength={120}
                onChange={(v) => setCert(c.id, { issuer: v.target.value })}
              />
            </Field>
            <MonthYearPick
              id={`c-${c.id}-d`}
              label="Issued"
              allowEmpty
              value={c.issued}
              onChange={(v) => setCert(c.id, { issued: v })}
            />
            <Field label="Credential link" htmlFor={`c-${c.id}-u`} hint="Optional">
              <Input
                id={`c-${c.id}-u`}
                value={c.url ?? ''}
                maxLength={300}
                placeholder="coursera.org/verify/…"
                onChange={(v) => setCert(c.id, { url: v.target.value || null })}
              />
            </Field>
          </div>
        </Card>
      ))}
      <Button
        variant="secondary"
        size="sm"
        disabled={certs.length >= 30}
        onClick={() =>
          onChange({
            certifications: [
              ...certs,
              {
                id: newId(),
                name: '',
                issuer: '',
                issued: null,
                expires: null,
                credentialId: null,
                url: null,
              },
            ],
          })
        }
      >
        <Plus /> Add certification
      </Button>

      {links ? (
        <>
          <SectionTitle
            icon={<Link2 className="size-4" />}
            title="Featured"
            hint="Up to six links you are proud of: work, articles, case studies."
          />
          {feat.map((f) => (
            <Card
              key={f.id}
              onRemove={() => onChange({ featured: feat.filter((x) => x.id !== f.id) })}
              removeLabel={`Remove ${f.title || 'link'}`}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Title" htmlFor={`f-${f.id}-t`}>
                  <Input
                    id={`f-${f.id}-t`}
                    value={f.title}
                    maxLength={100}
                    onChange={(v) => setFeat(f.id, { title: v.target.value })}
                  />
                </Field>
                <Field label="Link" htmlFor={`f-${f.id}-u`}>
                  <Input
                    id={`f-${f.id}-u`}
                    value={f.url}
                    maxLength={300}
                    placeholder="your-site.com/project"
                    onChange={(v) => setFeat(f.id, { url: v.target.value })}
                  />
                </Field>
              </div>
            </Card>
          ))}
          <Button
            variant="secondary"
            size="sm"
            disabled={feat.length >= 6}
            onClick={() =>
              onChange({
                featured: [...feat, { id: newId(), title: '', url: '', description: null }],
              })
            }
          >
            <Plus /> Add featured link
          </Button>
        </>
      ) : null}
    </div>
  );
}

/** Education: schools, colleges and courses. */
export function EducationTab({ value, onChange }: { value: ProfileSections; onChange: Patch }) {
  const list = value.education;
  const set = (id: string, p: Partial<Education>) => onChange({ education: update(list, id, p) });
  const year = (v: string) =>
    v.replace(/\D/g, '').slice(0, 4) ? Number(v.replace(/\D/g, '').slice(0, 4)) : null;
  return (
    <div className="flex flex-col gap-3" data-testid="profile-education-tab">
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-4 text-center text-meta text-text-muted">
          Add your school, college or university.
        </p>
      ) : null}
      {list.map((e) => (
        <Card
          key={e.id}
          onRemove={() => onChange({ education: list.filter((x) => x.id !== e.id) })}
          removeLabel={`Remove ${e.school || 'school'}`}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="School" htmlFor={`u-${e.id}-s`}>
                <Input
                  id={`u-${e.id}-s`}
                  value={e.school}
                  maxLength={120}
                  placeholder="University, college or school"
                  onChange={(v) => set(e.id, { school: v.target.value })}
                />
              </Field>
            </div>
            <Field label="Degree" htmlFor={`u-${e.id}-d`}>
              <Input
                id={`u-${e.id}-d`}
                value={e.degree ?? ''}
                maxLength={120}
                placeholder="Bachelor’s, MBA, Diploma…"
                onChange={(v) => set(e.id, { degree: v.target.value })}
              />
            </Field>
            <Field label="Field of study" htmlFor={`u-${e.id}-f`}>
              <Input
                id={`u-${e.id}-f`}
                value={e.field ?? ''}
                maxLength={120}
                onChange={(v) => set(e.id, { field: v.target.value })}
              />
            </Field>
            <Field label="Start year" htmlFor={`u-${e.id}-sy`}>
              <Input
                id={`u-${e.id}-sy`}
                inputMode="numeric"
                value={e.startYear ?? ''}
                onChange={(v) => set(e.id, { startYear: year(v.target.value) })}
              />
            </Field>
            <Field label="End year (or expected)" htmlFor={`u-${e.id}-ey`}>
              <Input
                id={`u-${e.id}-ey`}
                inputMode="numeric"
                value={e.endYear ?? ''}
                onChange={(v) => set(e.id, { endYear: year(v.target.value) })}
              />
            </Field>
            <Field label="Grade" htmlFor={`u-${e.id}-g`} hint="Optional">
              <Input
                id={`u-${e.id}-g`}
                value={e.grade ?? ''}
                maxLength={40}
                onChange={(v) => set(e.id, { grade: v.target.value })}
              />
            </Field>
            <Field label="Activities and societies" htmlFor={`u-${e.id}-a`} hint="Optional">
              <Input
                id={`u-${e.id}-a`}
                value={e.activities ?? ''}
                maxLength={500}
                onChange={(v) => set(e.id, { activities: v.target.value })}
              />
            </Field>
          </div>
        </Card>
      ))}
      <Button
        variant="secondary"
        size="sm"
        disabled={list.length >= 15}
        onClick={() =>
          onChange({
            education: [
              ...list,
              {
                id: newId(),
                school: '',
                degree: '',
                field: '',
                startYear: null,
                endYear: null,
                grade: null,
                activities: null,
                description: null,
              },
            ],
          })
        }
      >
        <Plus /> Add education
      </Button>
    </div>
  );
}

const CATEGORY_CARDS: [(typeof PROFILE_CATEGORIES)[number], LucideIcon][] = [
  ['Student', GraduationCap],
  ['Freelancer', Laptop],
  ['Business', Briefcase],
  ['Entrepreneur', Rocket],
  ['Educator', BookOpen],
  ['Healthcare', Stethoscope],
  ['Designer', PenTool],
  ['Software engineer', Code],
  ['Creator', Clapperboard],
  ['Artist', Palette],
  ['Consultant', Lightbulb],
  ['Personal', Smile],
];

/** Industry and what kind of profile this is. */
export function FieldOfWork({ value, onChange }: { value: ProfileSections; onChange: Patch }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field
        label="Industry"
        htmlFor="x-industry"
        hint="People search and People you may know use it."
      >
        <Input
          id="x-industry"
          list="x-industries"
          value={value.industry ?? ''}
          maxLength={80}
          placeholder="Fintech, Healthcare, Software…"
          onChange={(e) => onChange({ industry: e.target.value || null })}
        />
        <datalist id="x-industries">
          {INDUSTRIES.map((i) => (
            <option key={i} value={i} />
          ))}
        </datalist>
      </Field>
      <div className="sm:col-span-2">
        <p className="text-label text-text" id="pm-cat-title">
          What describes you best?
        </p>
        <p className="text-meta text-text-subtle">Shown as a small label under your name.</p>
        <div
          role="radiogroup"
          aria-labelledby="pm-cat-title"
          className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3"
        >
          {CATEGORY_CARDS.map(([c, Icon]) => {
            const on = value.category === c;
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange({ category: on ? null : c })}
                className={cn(
                  'flex min-h-11 items-center gap-2 rounded-2xl border px-3 text-start text-meta transition-colors',
                  on
                    ? 'border-accent bg-accent-soft font-medium text-text'
                    : 'border-border text-text-muted hover:border-border-strong hover:text-text',
                )}
              >
                <Icon className={cn('size-4 shrink-0', on && 'text-accent')} aria-hidden />
                <span className="truncate">{c}</span>
              </button>
            );
          })}
        </div>
        <Input
          id="pm-cat"
          aria-label="Something else"
          placeholder="Something else: type it here"
          className="mt-2"
          value={CATEGORY_CARDS.some(([c]) => c === value.category) ? '' : (value.category ?? '')}
          maxLength={60}
          onChange={(e) => onChange({ category: e.target.value || null })}
        />
      </div>
    </div>
  );
}

/** Hometown, gender and relationship: all of it optional. */
export function PersonalFields({ value, onChange }: { value: ProfileSections; onChange: Patch }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Hometown" htmlFor="pm-home">
        <Input
          id="pm-home"
          value={value.hometown ?? ''}
          maxLength={100}
          placeholder="Where you’re from"
          onChange={(e) => onChange({ hometown: e.target.value })}
        />
      </Field>
      <Field label="Gender" htmlFor="pm-gender" hint="Optional">
        <Input
          id="pm-gender"
          list="pm-gender-list"
          value={value.gender ?? ''}
          maxLength={40}
          onChange={(e) => onChange({ gender: e.target.value })}
        />
        <datalist id="pm-gender-list">
          {GENDER_OPTIONS.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      </Field>
      <Field label="Relationship" htmlFor="pm-rel" hint="Optional">
        <select
          id="pm-rel"
          className={select}
          value={value.relationship ?? ''}
          onChange={(e) =>
            onChange({ relationship: (e.target.value || null) as RelationshipStatus | null })
          }
        >
          <option value="">Don’t show</option>
          {RELATIONSHIP_STATUSES.map((r) => (
            <option key={r} value={r}>
              {RELATIONSHIP_LABELS[r]}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

export function WebsitesEditor({ value, onChange }: { value: ProfileSections; onChange: Patch }) {
  const sites = value.websites;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label text-text">Websites</p>
      {sites.map((w, i) => (
        <div key={i} className="flex gap-2">
          <Input
            aria-label={`Website ${i + 1} label`}
            className="w-40"
            placeholder="Label"
            maxLength={40}
            value={w.label ?? ''}
            onChange={(e) =>
              onChange({
                websites: sites.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
              })
            }
          />
          <Input
            aria-label={`Website ${i + 1} link`}
            placeholder="your-site.com"
            maxLength={300}
            value={w.url}
            onChange={(e) =>
              onChange({
                websites: sites.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)),
              })
            }
          />
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Remove website ${i + 1}`}
            onClick={() => onChange({ websites: sites.filter((_, j) => j !== i) })}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        disabled={sites.length >= 5}
        onClick={() => onChange({ websites: [...sites, { url: '', label: null }] })}
      >
        <Plus /> Add website
      </Button>
    </div>
  );
}

export function LanguagesEditor({ value, onChange }: { value: ProfileSections; onChange: Patch }) {
  const langs = value.languages;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label text-text">Languages</p>
      {langs.map((l, i) => (
        <div key={i} className="flex gap-2">
          <Input
            aria-label={`Language ${i + 1}`}
            placeholder="Language"
            maxLength={40}
            value={l.name}
            onChange={(e) =>
              onChange({
                languages: langs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
              })
            }
          />
          <select
            aria-label={`Language ${i + 1} level`}
            className={cn(select, 'w-56')}
            value={l.proficiency}
            onChange={(e) =>
              onChange({
                languages: langs.map((x, j) =>
                  j === i ? { ...x, proficiency: e.target.value as LanguageProficiency } : x,
                ),
              })
            }
          >
            {LANGUAGE_PROFICIENCIES.map((p) => (
              <option key={p} value={p}>
                {PROFICIENCY_LABELS[p]}
              </option>
            ))}
          </select>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Remove language ${i + 1}`}
            onClick={() => onChange({ languages: langs.filter((_, j) => j !== i) })}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        disabled={langs.length >= 20}
        onClick={() =>
          onChange({ languages: [...langs, { name: '', proficiency: 'professional_working' }] })
        }
      >
        <Plus /> Add language
      </Button>
    </div>
  );
}

export { sectionsPatch } from '@sampledge/contracts';

/** Country, state and city: people search filters by them (docs/discovery.md). */
export function PlaceFields({
  value,
  onChange,
}: {
  value: ProfileSections['place'];
  onChange: (p: ProfileSections['place']) => void;
}) {
  const v = value ?? { country: null, region: null, city: null };
  const countries = React.useMemo(() => listCountries(), []);
  const set = (p: Partial<NonNullable<ProfileSections['place']>>) => onChange({ ...v, ...p });
  return (
    <div className="grid gap-2 sm:grid-cols-3" data-testid="place-fields">
      <Field label="Country" htmlFor="pl-country">
        <select
          id="pl-country"
          className={select}
          value={v.country ?? ''}
          onChange={(e) => set({ country: e.target.value || null })}
        >
          <option value="">Choose…</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="State or region" htmlFor="pl-region">
        <Input
          id="pl-region"
          value={v.region ?? ''}
          maxLength={80}
          placeholder="Maharashtra"
          onChange={(e) => set({ region: e.target.value || null })}
        />
      </Field>
      <Field label="City" htmlFor="pl-city">
        <Input
          id="pl-city"
          value={v.city ?? ''}
          maxLength={80}
          placeholder="Pune"
          onChange={(e) => set({ city: e.target.value || null })}
        />
      </Field>
    </div>
  );
}
