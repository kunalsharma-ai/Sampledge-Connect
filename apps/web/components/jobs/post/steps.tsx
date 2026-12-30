'use client';
import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Building2,
  ChevronDown,
  Pencil,
  Plus,
  Trash2,
  UserRound,
} from 'lucide-react';
import {
  APPLY_BASICS,
  JOB_ASK_FIELDS,
  JOB_BENEFITS,
  JOB_CATEGORIES,
  JOB_CURRENCIES,
  JOB_EDUCATION,
  JOB_LEVELS,
  JOB_MAX_DAYS,
  JOB_QUESTION_KINDS,
  JOB_QUESTIONS_MAX,
  JOB_SECTIONS,
  JOB_TYPES,
  PAY_PARTS,
  WORK_MODES,
  jobTextPlain,
  listCountries,
  salaryText,
  type JobAskField,
  type JobCompany,
  type JobQuestion,
  type JobSection,
  type JobSetup,
  type PayPart,
} from '@sampledge/contracts';
import { Switch, cn } from '@sampledge/ui';
import { JobWordsEditor } from '../job-text';
import { Chips, CompanyLogo, Line, PickOne, Tags, card, field, sideBtn, wire } from '../looks';
import { CompanyForm } from './company-form';
import { NO_COMPANY, companyDraft, dayFrom, type Form } from './form';

export interface StepProps {
  f: Form;
  set: (patch: Partial<Form>) => void;
  errors: Record<string, string>;
  setup: JobSetup;
}
const digits = (v: string, n: number) => v.replace(/\D/g, '').slice(0, n);

export function Box({
  title,
  hint,
  children,
  plain,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  plain?: boolean;
}) {
  return (
    <section className={cn(card, 'min-w-0 p-4 sm:p-6')}>
      <h3 className="font-display text-[20px] font-extrabold text-[color:var(--jm-ink)]">
        {title}
      </h3>
      {hint ? <p className="mt-1 text-[14.5px] text-text-muted">{hint}</p> : null}
      <div className={cn('mt-4 min-w-0', !plain && 'grid gap-4 @min-[560px]/jb:grid-cols-2')}>
        {children}
      </div>
    </section>
  );
}
const Text = ({
  k,
  f,
  set,
  errors,
  label,
  max = 80,
  needed,
  hint,
  wide,
  placeholder,
}: Pick<StepProps, 'f' | 'set' | 'errors'> & {
  k: {
    [K in keyof Form]: Form[K] extends string ? K : never;
  }[keyof Form];
  label: string;
  max?: number;
  needed?: boolean;
  hint?: string;
  wide?: boolean;
  placeholder?: string;
}) => (
  <Line id={k} label={label} needed={needed} hint={hint} error={errors[k]} wide={wide}>
    <input
      {...wire(k, errors[k])}
      value={f[k]}
      maxLength={max}
      placeholder={placeholder}
      onChange={(e) => set({ [k]: e.target.value })}
      className={field}
    />
  </Line>
);
/** On or off, with what it does. */
function Toggle({
  label,
  hint,
  on,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className={cn('flex min-h-14 items-center gap-4 py-2', disabled && 'opacity-60')}>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-text">{label}</p>
        {hint ? <p className="text-[13.5px] text-text-muted">{hint}</p> : null}
      </div>
      <Switch checked={on && !disabled} onChange={onChange} label={label} disabled={disabled} />
    </div>
  );
}

// ─── 1 company ───────────────────────────────────────────────────────────────

export function CompanyStep({
  f,
  set,
  errors,
  companies,
  onChanged,
  myName,
}: StepProps & {
  companies: JobCompany[] | null;
  /** The company under the form was changed, so it has to be saved again. */
  onChanged: () => void;
  myName: string;
}) {
  const [open, setOpen] = React.useState(false);
  const list = companies ?? [];
  const form = f.with === 'new' || (f.with === 'saved' && open);
  const row = (on: boolean) =>
    cn(
      'flex min-h-[68px] w-full min-w-0 items-center gap-3 rounded-[20px] border bg-surface px-3 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      on
        ? 'border-[var(--jm)] bg-[color-mix(in_srgb,var(--jm)_6%,var(--sc-color-surface))]'
        : 'border-border hover:border-border-strong',
    );
  return (
    <Box
      title="Who is hiring?"
      hint="A company is written once and is ready for your next job."
      plain
    >
      <div
        role="radiogroup"
        aria-label="Who is hiring"
        className="grid gap-2.5 @min-[560px]/jb:grid-cols-2"
        data-field="with"
        data-bad={errors.with || errors.companyId ? '' : undefined}
      >
        {list.map((c) => {
          const on = f.with === 'saved' && f.companyId === c.companyId;
          return (
            <div key={c.companyId} className="relative min-w-0">
              <button
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setOpen(false);
                  set({ with: 'saved', companyId: c.companyId, company: companyDraft(c) });
                }}
                className={cn(row(on), 'pe-14')}
              >
                <CompanyLogo brand={c} name={c.name} className="size-11 rounded-xl text-[15px]" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[15.5px] font-bold text-text">
                    <span className="truncate">{c.name}</span>
                    {c.verified ? (
                      <BadgeCheck className="size-4 shrink-0 text-success" aria-label="Verified" />
                    ) : null}
                  </span>
                  <span className="block truncate text-[13.5px] text-text-muted">{c.industry}</span>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Change ${c.name}`}
                title="Change"
                onClick={() => {
                  set({ with: 'saved', companyId: c.companyId, company: companyDraft(c) });
                  setOpen(true);
                }}
                className="absolute end-2.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-text-muted hover:bg-surface-sunken hover:text-text"
              >
                <Pencil className="size-[18px]" aria-hidden />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={f.with === 'new'}
          data-testid="company-new"
          onClick={() =>
            f.with !== 'new' &&
            set({
              with: 'new',
              companyId: '',
              ...(f.with === 'saved' ? { company: NO_COMPANY } : {}),
            })
          }
          className={row(f.with === 'new')}
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-sunken text-text">
            {list.length ? <Plus aria-hidden /> : <Building2 aria-hidden />}
          </span>
          <span className="min-w-0">
            <span className="block text-[15.5px] font-bold text-text">
              {list.length ? 'Another company' : 'A company'}
            </span>
            <span className="block text-[13.5px] text-text-muted">Name, website and logo</span>
          </span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={f.with === 'me'}
          data-testid="company-me"
          onClick={() => set({ with: 'me', companyId: '' })}
          className={row(f.with === 'me')}
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-sunken text-text">
            <UserRound aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-[15.5px] font-bold text-text">Myself, no company</span>
            <span className="block truncate text-[13.5px] text-text-muted">
              The job is with {myName}
            </span>
          </span>
        </button>
      </div>
      {errors.with || errors.companyId ? (
        <p role="alert" className="mt-2 text-[14px] font-semibold text-danger">
          {errors.with ?? errors.companyId}
        </p>
      ) : null}
      {form ? (
        <div className="jb-drop mt-6 border-t border-border pt-6">
          <CompanyForm
            key={f.companyId || 'new'}
            value={f.company}
            errors={errors}
            onChange={(patch) => {
              onChanged();
              set({ company: { ...f.company, ...patch } });
            }}
          />
        </div>
      ) : null}
    </Box>
  );
}
// ─── 2 the job ───────────────────────────────────────────────────────────────

const without = <T extends Record<string, string>>(o: T, gone: readonly string[], keep: string) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => k === keep || !gone.includes(k)));

export function JobStep({ f, set, errors, setup }: StepProps) {
  const p = { f, set, errors };
  const remote = f.mode === 'remote';
  return (
    <div className="flex flex-col gap-4">
      <Box title="The job">
        <Text
          {...p}
          k="title"
          label="Job title"
          needed
          wide
          max={100}
          placeholder="Senior React Developer"
        />
        <Line id="category" label="Category" needed error={errors.category}>
          <PickOne
            {...wire('category', errors.category)}
            from={without(JOB_CATEGORIES, setup.offCategories, f.category)}
            value={f.category}
            onChange={(category) => set({ category })}
          />
        </Line>
        <Text {...p} k="jobFunction" label="Kind of work" placeholder="Frontend development" />
        <Line id="type" label="Employment" needed error={errors.type}>
          <PickOne
            {...wire('type', errors.type)}
            from={without(JOB_TYPES, setup.offTypes, f.type)}
            value={f.type}
            onChange={(type) => set({ type })}
          />
        </Line>
        <Line id="level" label="Level">
          <PickOne
            {...wire('level')}
            from={JOB_LEVELS}
            value={f.level}
            empty="Not said"
            onChange={(level) => set({ level })}
          />
        </Line>
        <Line id="openings" label="How many people" needed error={errors.openings}>
          <input
            {...wire('openings', errors.openings)}
            inputMode="numeric"
            value={f.openings}
            onChange={(e) => set({ openings: digits(e.target.value, 3) })}
            className={field}
          />
        </Line>
        <Text {...p} k="department" label="Department" placeholder="Technology" />
        <Text {...p} k="reportsTo" label="Reports to" placeholder="Head of Technology" wide />
        <div className="divide-y divide-border @min-[560px]/jb:col-span-2">
          <Toggle
            label="Urgently hiring"
            hint="A mark on the card, and its own list"
            on={f.urgent}
            onChange={(urgent) => set({ urgent })}
          />
          <Toggle
            label="The person starts at once"
            on={f.immediate}
            onChange={(immediate) => set({ immediate })}
          />
        </div>
      </Box>
      <Box title="Where">
        <div
          className="@min-[560px]/jb:col-span-2"
          data-field="mode"
          data-bad={errors.mode ? '' : undefined}
        >
          <p className="mb-2 text-[14.5px] font-bold text-text">
            How the work is done <span className="text-danger">*</span>
          </p>
          <Chips
            label="How the work is done"
            one
            from={WORK_MODES}
            value={f.mode ? [f.mode as keyof typeof WORK_MODES] : []}
            onChange={(v) => set({ mode: v[0] ?? '' })}
          />
          {errors.mode ? (
            <p role="alert" className="mt-1.5 text-[14px] font-semibold text-danger">
              {errors.mode}
            </p>
          ) : null}
        </div>
        <Line id="country" label="Country" needed error={errors.country}>
          <PickOne
            {...wire('country', errors.country)}
            from={Object.fromEntries(listCountries().map((c) => [c.code, c.name]))}
            value={f.country}
            onChange={(country) => set({ country })}
          />
        </Line>
        <Text {...p} k="state" label="State" needed={!remote} />
        <Text {...p} k="city" label="City" needed={!remote} />
        {remote ? (
          <Text
            {...p}
            k="remoteFrom"
            label="From where can people work?"
            max={120}
            placeholder="Anywhere in India"
          />
        ) : (
          <Text {...p} k="area" label="Area" placeholder="Baner" />
        )}
        {remote ? null : <Text {...p} k="address" label="Office address" max={200} wide />}
        <Line
          id="places"
          label="Also open in"
          hint="Other cities, one after the other"
          error={errors.places}
          wide
        >
          <Tags
            id="places"
            value={f.places}
            max={10}
            onChange={(places) => set({ places })}
            placeholder="Mumbai"
            error={errors.places}
          />
        </Line>
      </Box>
      <Box title="Experience and education">
        <Line id="expMin" label="Experience from (years)" error={errors.expMin}>
          <input
            {...wire('expMin', errors.expMin)}
            inputMode="decimal"
            value={f.expMin}
            placeholder="0"
            onChange={(e) => set({ expMin: digits(e.target.value, 2) })}
            className={field}
          />
        </Line>
        <Line id="expMax" label="To (years)" hint="Empty: no upper end" error={errors.expMax}>
          <input
            {...wire('expMax', errors.expMax)}
            inputMode="decimal"
            value={f.expMax}
            onChange={(e) => set({ expMax: digits(e.target.value, 2) })}
            className={field}
          />
        </Line>
        <div className="@min-[560px]/jb:col-span-2">
          <Toggle
            label="Freshers can apply"
            hint="People who have not worked before"
            on={f.fresher}
            onChange={(fresher) => set({ fresher })}
          />
        </div>
        <Text
          {...p}
          k="relevantExp"
          label="Relevant experience"
          max={200}
          placeholder="2 years with React"
        />
        <Text
          {...p}
          k="background"
          label="Preferred background"
          max={200}
          placeholder="Product companies"
        />
        <Line id="education" label="Lowest qualification">
          <PickOne
            {...wire('education')}
            from={JOB_EDUCATION}
            value={f.education}
            empty={null}
            onChange={(education) => set({ education })}
          />
        </Line>
        <Text {...p} k="educationWanted" label="Preferred qualification" max={120} />
        <Text
          {...p}
          k="specialization"
          label="Specialisation"
          max={120}
          placeholder="Computer science"
        />
        <Text {...p} k="degree" label="Degree needed" max={200} />
        <Text {...p} k="certifications" label="Certificates" max={200} wide />
      </Box>
    </div>
  );
}

// ─── 3 the words ─────────────────────────────────────────────────────────────

const HELP: Partial<Record<JobSection, string>> = {
  overview: 'In a few sentences: what is the job, and why is it a good one?',
  responsibilities: 'Use the list button for one duty per line',
  hours: 'Monday to Friday, 10 to 6',
};
export function WordsStep({ f, set, errors }: StepProps) {
  const filled = (k: JobSection) => !!jobTextPlain(f.sections[k] ?? []);
  const [open, setOpen] = React.useState<JobSection[]>(() =>
    (Object.keys(JOB_SECTIONS) as JobSection[]).filter(
      (k) => k === 'overview' || k === 'responsibilities' || filled(k),
    ),
  );
  const rest = (Object.keys(JOB_SECTIONS) as JobSection[]).filter((k) => !open.includes(k));
  return (
    <div className="flex flex-col gap-4">
      <Box title="What is the job like?" hint="Only the first part is needed." plain>
        <div className="flex flex-col gap-5">
          {(Object.keys(JOB_SECTIONS) as JobSection[])
            .filter((k) => open.includes(k))
            .map((k) => (
              <div
                key={k}
                data-field={k}
                data-bad={k === 'overview' && errors.overview ? '' : undefined}
              >
                <div className="mb-1.5 flex min-h-8 items-center justify-between gap-2">
                  <p className="text-[14.5px] font-bold text-text">
                    {JOB_SECTIONS[k]}{' '}
                    {k === 'overview' ? <span className="text-danger">*</span> : null}
                  </p>
                  {k !== 'overview' ? (
                    <button
                      type="button"
                      onClick={() => {
                        const { [k]: _gone, ...sections } = f.sections;
                        set({ sections });
                        setOpen(open.filter((x) => x !== k));
                      }}
                      className="min-h-8 rounded-lg px-2 text-[13.5px] font-semibold text-text-muted hover:text-danger"
                    >
                      Take away
                    </button>
                  ) : null}
                </div>
                <JobWordsEditor
                  id={k}
                  label={JOB_SECTIONS[k]}
                  value={f.sections[k] ?? []}
                  placeholder={HELP[k]}
                  tall={k === 'overview'}
                  error={k === 'overview' ? errors.overview : undefined}
                  onChange={(v) => set({ sections: { ...f.sections, [k]: v } })}
                />
                {k === 'overview' && errors.overview ? (
                  <p role="alert" className="mt-1.5 text-[14px] font-semibold text-danger">
                    {errors.overview}
                  </p>
                ) : null}
              </div>
            ))}
          {rest.length ? (
            <div>
              <p className="mb-2 text-[14.5px] font-bold text-text">Add a part</p>
              <div className="flex flex-wrap gap-2">
                {rest.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setOpen([...open, k])}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-dashed border-border-strong px-3.5 text-[14px] font-semibold text-text hover:border-[var(--jm)]"
                  >
                    <Plus className="size-4" aria-hidden /> {JOB_SECTIONS[k]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </Box>
      <Box title="Skills">
        <Line id="skills" label="Needed" hint="Enter or a comma adds one" error={errors.skills}>
          <Tags
            id="skills"
            value={f.skills}
            max={20}
            onChange={(skills) => set({ skills })}
            placeholder="React"
            error={errors.skills}
          />
        </Line>
        <Line id="skillsWanted" label="Good to have" error={errors.skillsWanted}>
          <Tags
            id="skillsWanted"
            value={f.skillsWanted}
            max={20}
            onChange={(skillsWanted) => set({ skillsWanted })}
            placeholder="GraphQL"
            error={errors.skillsWanted}
          />
        </Line>
      </Box>
    </div>
  );
}

// ─── 4 pay ───────────────────────────────────────────────────────────────────

const EACH = { year: 'A year', month: 'A month', day: 'A day', hour: 'An hour' };
export function PayStep({ f, set, errors, setup }: StepProps) {
  const [parts, setParts] = React.useState(() => Object.values(f.payParts).some(Boolean));
  const said =
    f.pay === 'shown' && f.min
      ? salaryText({
          currency: f.currency,
          min: Number(f.min),
          max: f.max ? Number(f.max) : null,
          period: f.period as 'year',
        })
      : null;
  return (
    <div className="flex flex-col gap-4">
      <Box title="What does it pay?" plain>
        <Chips
          label="Pay"
          one
          from={{ shown: 'Say the pay', hidden: 'Not disclosed', unpaid: 'Unpaid' }}
          value={[f.pay]}
          onChange={(v) => v[0] && set({ pay: v[0] })}
        />
        {f.pay === 'shown' ? (
          <div className="jb-drop mt-5 grid gap-4 @min-[560px]/jb:grid-cols-2">
            <Line id="min" label="From" needed error={errors.min}>
              <input
                {...wire('min', errors.min)}
                inputMode="numeric"
                value={f.min}
                placeholder="600000"
                onChange={(e) => set({ min: digits(e.target.value, 9) })}
                className={field}
              />
            </Line>
            <Line id="max" label="To" hint="Empty: one amount" error={errors.max}>
              <input
                {...wire('max', errors.max)}
                inputMode="numeric"
                value={f.max}
                placeholder="900000"
                onChange={(e) => set({ max: digits(e.target.value, 9) })}
                className={field}
              />
            </Line>
            <Line id="period" label="For" needed>
              <PickOne
                {...wire('period')}
                from={EACH}
                value={f.period}
                empty={null}
                onChange={(period) => set({ period })}
              />
            </Line>
            <Line id="currency" label="Currency" needed error={errors.currency}>
              <PickOne
                {...wire('currency', errors.currency)}
                from={JOB_CURRENCIES.filter(
                  (c) => c === f.currency || !setup.offCurrencies.includes(c),
                )}
                value={f.currency}
                empty={null}
                onChange={(currency) => set({ currency })}
              />
            </Line>
            {said ? (
              <p className="text-[15px] text-text @min-[560px]/jb:col-span-2" aria-live="polite">
                People read: <strong>{said}</strong>
              </p>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          aria-expanded={parts}
          onClick={() => setParts(!parts)}
          className="mt-4 inline-flex min-h-10 items-center gap-1.5 text-[15px] font-bold text-[color:var(--jm-ink)]"
        >
          Fixed, variable, bonus and more
          <ChevronDown
            className={cn('size-4 transition-transform', parts && 'rotate-180')}
            aria-hidden
          />
        </button>
        {parts ? (
          <div className="jb-drop mt-2 grid gap-4 @min-[560px]/jb:grid-cols-2">
            {(Object.keys(PAY_PARTS) as PayPart[]).map((k) => (
              <Line key={k} id={`pay-${k}`} label={PAY_PARTS[k]}>
                <input
                  {...wire(`pay-${k}`)}
                  maxLength={120}
                  value={f.payParts[k] ?? ''}
                  placeholder={k === 'bonus' ? 'One month pay at Diwali' : undefined}
                  onChange={(e) => set({ payParts: { ...f.payParts, [k]: e.target.value } })}
                  className={field}
                />
              </Line>
            ))}
          </div>
        ) : null}
      </Box>
      <Box title="Benefits" plain>
        <Chips
          label="Benefits"
          from={JOB_BENEFITS}
          value={f.benefits}
          onChange={(benefits) => set({ benefits })}
        />
        <div className="mt-4">
          <Line id="otherBenefits" label="Other benefits">
            <textarea
              {...wire('otherBenefits')}
              rows={2}
              maxLength={300}
              value={f.otherBenefits}
              onChange={(e) => set({ otherBenefits: e.target.value })}
              className={cn(field, 'resize-y py-3')}
            />
          </Line>
        </div>
      </Box>
    </div>
  );
}

// ─── 5 what is asked ─────────────────────────────────────────────────────────

const newQuestion = (): JobQuestion => ({
  id: Math.random().toString(36).slice(2, 10).padEnd(6, '0'),
  text: '',
  kind: 'short',
  options: [],
  needed: false,
});
export function AskStep({ f, set, errors, setup }: StepProps) {
  const change = (i: number, patch: Partial<JobQuestion>) =>
    set({ questions: f.questions.map((q, n) => (n === i ? { ...q, ...patch } : q)) });
  const move = (i: number, by: number) => {
    const list = [...f.questions];
    const [q] = list.splice(i, 1);
    list.splice(i + by, 0, q!);
    set({ questions: list });
  };
  if (!f.direct)
    return (
      <Box
        title="Nothing is asked"
        hint="People write a comment for this job and don’t apply. You can change that in Settings."
        plain
      >
        <button type="button" className={sideBtn} onClick={() => set({ direct: true })}>
          Let people apply
        </button>
      </Box>
    );
  const word = 'min-h-10 rounded-full px-3 text-[14px] font-semibold transition-colors';
  return (
    <div className="flex flex-col gap-4">
      <Box
        title="What do you want to know?"
        hint={`Always asked: ${Object.values(APPLY_BASICS).join(', ').toLowerCase()}. Nobody can add a CV or a file, so ask for what you need.`}
        plain
      >
        <ul className="divide-y divide-border">
          {(Object.keys(JOB_ASK_FIELDS) as JobAskField[]).map((k) => {
            const now = f.ask[k] ?? 'off';
            return (
              <li
                key={k}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2.5"
              >
                <span className="min-w-0 flex-1 basis-40 text-[15px] font-semibold text-text">
                  {JOB_ASK_FIELDS[k]}
                </span>
                <span
                  role="group"
                  aria-label={JOB_ASK_FIELDS[k]}
                  className="flex rounded-full bg-surface-sunken p-1"
                >
                  {(
                    [
                      ['off', 'Don’t ask'],
                      ['optional', 'Optional'],
                      ['needed', 'Needed'],
                    ] as const
                  ).map(([v, l]) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={now === v}
                      onClick={() => {
                        const { [k]: _gone, ...ask } = f.ask;
                        set({ ask: v === 'off' ? ask : { ...ask, [k]: v } });
                      }}
                      className={cn(
                        word,
                        now === v
                          ? v === 'off'
                            ? 'bg-surface text-text shadow-sm'
                            : 'jb-main'
                          : 'text-text-muted hover:text-text',
                      )}
                    >
                      {l}
                    </button>
                  ))}
                </span>
              </li>
            );
          })}
        </ul>
      </Box>
      {setup.questions || f.questions.length ? (
        <Box
          title="Your own questions"
          hint="Never ask for money, bank details, passwords or identity papers."
          plain
        >
          <ol className="flex flex-col gap-3">
            {f.questions.map((q, i) => {
              const bad = errors[`questions.${i}.text`];
              const badList = errors[`questions.${i}.options`];
              const tool =
                'grid size-10 place-items-center rounded-lg text-text-muted hover:bg-surface hover:text-text disabled:opacity-40 [&_svg]:size-[18px]';
              return (
                <li
                  key={q.id}
                  className="jb-drop flex min-w-0 flex-col gap-3 rounded-2xl bg-surface-sunken p-3 sm:p-4"
                  data-testid="job-question"
                >
                  <div className="grid gap-3 @min-[560px]/jb:grid-cols-[minmax(0,1fr)_190px]">
                    <Line id={`q-${q.id}`} label={`Question ${i + 1}`} needed error={bad}>
                      <input
                        {...wire(`q-${q.id}`, bad)}
                        data-testid={`job-question-${i}`}
                        value={q.text}
                        maxLength={200}
                        placeholder="Can you work on Saturdays?"
                        onChange={(e) => change(i, { text: e.target.value })}
                        className={field}
                      />
                    </Line>
                    <Line id={`k-${q.id}`} label="Answer">
                      <PickOne
                        {...wire(`k-${q.id}`)}
                        from={JOB_QUESTION_KINDS}
                        value={q.kind}
                        empty={null}
                        onChange={(kind) =>
                          change(i, {
                            kind: kind as JobQuestion['kind'],
                            options: kind === 'one' || kind === 'many' ? q.options : [],
                          })
                        }
                      />
                    </Line>
                  </div>
                  {q.kind === 'one' || q.kind === 'many' ? (
                    <Line id={`o-${q.id}`} label="What can be chosen" needed error={badList}>
                      <Tags
                        id={`o-${q.id}`}
                        value={q.options}
                        max={12}
                        onChange={(options) => change(i, { options })}
                        placeholder="Day shift"
                        error={badList}
                      />
                    </Line>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-[15px] font-semibold text-text">
                      <input
                        type="checkbox"
                        checked={q.needed}
                        onChange={(e) => change(i, { needed: e.target.checked })}
                        className="size-5 accent-[var(--jm)]"
                      />
                      Has to be answered
                    </label>
                    <span className="flex">
                      <button
                        type="button"
                        className={tool}
                        disabled={!i}
                        aria-label="Move up"
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={tool}
                        disabled={i === f.questions.length - 1}
                        aria-label="Move down"
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={cn(tool, 'hover:text-danger')}
                        aria-label={`Delete question ${i + 1}`}
                        onClick={() => set({ questions: f.questions.filter((_, n) => n !== i) })}
                      >
                        <Trash2 aria-hidden />
                      </button>
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
          {setup.questions && f.questions.length < JOB_QUESTIONS_MAX ? (
            <button
              type="button"
              data-testid="add-question"
              className={cn(sideBtn, f.questions.length && 'mt-3')}
              onClick={() => set({ questions: [...f.questions, newQuestion()] })}
            >
              <Plus aria-hidden /> Add a question
            </button>
          ) : null}
        </Box>
      ) : null}
    </div>
  );
}

// ─── 6 settings ──────────────────────────────────────────────────────────────

export function SettingsStep({ f, set, errors, setup }: StepProps) {
  return (
    <div className="flex flex-col gap-4">
      <Box title="How long">
        <Line id="deadline" label="Last day to apply" needed error={errors.deadline}>
          <input
            {...wire('deadline', errors.deadline)}
            type="date"
            min={dayFrom(0)}
            max={dayFrom(JOB_MAX_DAYS)}
            value={f.deadline}
            onChange={(e) => set({ deadline: e.target.value })}
            className={field}
          />
        </Line>
        <Line id="openings2" label="How many people" needed error={errors.openings}>
          <input
            {...wire('openings2', errors.openings)}
            inputMode="numeric"
            value={f.openings}
            onChange={(e) => set({ openings: digits(e.target.value, 3) })}
            className={field}
          />
        </Line>
        <div className="@min-[560px]/jb:col-span-2">
          <Toggle
            label="Close by itself after the last day"
            hint="Off: people can apply until you close it"
            on={f.autoClose}
            onChange={(autoClose) => set({ autoClose })}
          />
        </div>
      </Box>
      <Box title="Applying and comments" plain>
        <div className="divide-y divide-border">
          <Toggle
            label="People can apply here"
            hint="Off: they only write a comment"
            on={f.direct}
            disabled={!setup.applications}
            onChange={(direct) => set({ direct })}
          />
          <Toggle
            label="Tell me about each application"
            on={f.notify}
            onChange={(notify) => set({ notify })}
          />
          <Toggle
            label="Tell people that their application arrived"
            on={f.confirm}
            onChange={(confirm) => set({ confirm })}
          />
          <Toggle
            label="Comments under the job"
            on={f.comments}
            disabled={!setup.comments}
            onChange={(comments) => set({ comments })}
          />
          <Toggle
            label="Everybody can answer a comment"
            hint="Off: only you answer"
            on={f.discussion}
            disabled={!f.comments || !setup.comments}
            onChange={(discussion) => set({ discussion })}
          />
        </div>
      </Box>
      <Box title="What people see" plain>
        <div className="divide-y divide-border">
          <Toggle
            label="The name and logo of the company"
            on={f.showCompany}
            disabled={f.with === 'me'}
            onChange={(showCompany) => set({ showCompany })}
          />
          <Toggle
            label="The pay"
            hint="Off: “Pay not disclosed”"
            on={f.showSalary}
            disabled={f.pay !== 'shown'}
            onChange={(showSalary) => set({ showSalary })}
          />
          <Toggle
            label="The website"
            on={f.showWebsite}
            disabled={f.with === 'me' || !f.showCompany}
            onChange={(showWebsite) => set({ showWebsite })}
          />
          <Toggle
            label="The contact e-mail"
            hint="Everybody who sees the job can read it"
            on={f.showEmail}
            disabled={f.with === 'me' || !f.showCompany || !f.company.email}
            onChange={(showEmail) => set({ showEmail })}
          />
        </div>
      </Box>
    </div>
  );
}
