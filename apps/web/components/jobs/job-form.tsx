'use client';
import * as React from 'react';
import { FileText, Info, Paperclip, X } from 'lucide-react';
import {
  JOB_DEFAULT_DAYS,
  JOB_DOCUMENTS_MAX,
  JOB_EXPERIENCE,
  JOB_MAX_DAYS,
  JOB_TYPES,
  SALARY_PERIODS,
  WORK_MODES,
  listCountries,
  SaveJobSchema,
  type Job,
  type JobSetup,
  type MyNetworkProfile,
  type SaveJob,
} from '@sampledge/contracts';
import { Button, Input, Textarea, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { jobsChanged, useJobsApi } from '@/lib/jobs';
import { newActionId, useNet } from '@/lib/network';
import { useDefaultCountry } from '../auth/country';

/** Post a job, or change one: one form, every field that is needed marked (docs/jobs.md). */

interface Draft {
  title: string;
  company: string;
  description: string;
  type: string;
  mode: string;
  country: string;
  state: string;
  city: string;
  experience: string;
  openings: string;
  skills: string;
  deadline: string;
  pay: 'hidden' | 'shown';
  currency: string;
  min: string;
  max: string;
  period: keyof typeof SALARY_PERIODS;
  comments: boolean;
}
const day = (n: number) => {
  const d = new Date(Date.now() + n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const empty = (): Draft => ({
  title: '',
  company: '',
  description: '',
  type: '',
  mode: '',
  country: '',
  state: '',
  city: '',
  experience: '',
  openings: '1',
  skills: '',
  deadline: day(JOB_DEFAULT_DAYS),
  pay: 'hidden',
  currency: 'INR',
  min: '',
  max: '',
  period: 'month',
  comments: true,
});
const fromJob = (j: Job): Draft => ({
  title: j.title,
  company: j.company,
  description: j.description,
  type: j.type,
  mode: j.mode,
  country: j.country,
  state: j.state,
  city: j.city,
  experience: j.experience,
  openings: String(j.openings),
  skills: j.skills.join(', '),
  deadline: j.deadline,
  pay: j.salary ? 'shown' : 'hidden',
  currency: j.salary?.currency ?? 'INR',
  min: j.salary ? String(j.salary.min) : '',
  max: j.salary?.max ? String(j.salary.max) : '',
  period: j.salary?.period ?? 'month',
  comments: j.commentsOn,
});
const toJob = (d: Draft) => ({
  title: d.title,
  company: d.company,
  description: d.description,
  type: d.type,
  mode: d.mode,
  country: d.country,
  state: d.state,
  city: d.city,
  experience: d.experience,
  openings: Number(d.openings) || 0,
  skills: [
    ...new Set(
      d.skills
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ],
  deadline: d.deadline,
  salary:
    d.pay === 'hidden'
      ? null
      : {
          currency: d.currency.trim().toUpperCase(),
          min: Number(d.min) || 0,
          max: d.max ? Number(d.max) : null,
          period: d.period,
        },
  comments: d.comments,
});

// What was typed stays while somebody looks at another tab.
let kept: Draft | null = null;

const field =
  'h-11 w-full rounded-xl border border-border bg-surface px-3 text-label font-normal text-text focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-danger';

export function JobForm({
  job,
  setup,
  onDone,
  onCancel,
}: {
  /** To change; null: a new one. */
  job: Job | null;
  setup: JobSetup;
  onDone: (j: Job) => void;
  onCancel?: () => void;
}) {
  const { call, upload } = useJobsApi();
  const { toast } = useToast();
  const [d, setD] = React.useState<Draft>(() => (job ? fromJob(job) : (kept ?? empty())));
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [files, setFiles] = React.useState<File[]>([]);
  const [busy, setBusy] = React.useState(false);
  const form = React.useRef<HTMLFormElement>(null);
  const action = React.useRef(newActionId());
  const me = useNet<MyNetworkProfile>(job ? null : '/v1/network/me', ['profile']).data;
  const likely = useDefaultCountry();
  React.useEffect(() => {
    if (!job) kept = d;
  }, [d, job]);
  // Their own country to start with; it can be changed.
  React.useEffect(() => {
    if (!job && me) setD((x) => (x.country ? x : { ...x, country: likely }));
  }, [job, me, likely]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    setErrors((e) => {
      const { [k]: _gone, ...rest } = e;
      return rest;
    });
  };
  const show = (e: Record<string, string>) => {
    setErrors(e);
    requestAnimationFrame(() =>
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    );
  };

  const add = (list: FileList | null) => {
    const next = [...files, ...(list ?? [])];
    const bad = next.find((f) => f.size > setup.maxFileMb * 1024 * 1024);
    if (bad)
      return setErrors({ ...errors, files: `“${bad.name}” is bigger than ${setup.maxFileMb} MB` });
    if (next.length > JOB_DOCUMENTS_MAX)
      return setErrors({ ...errors, files: `Up to ${JOB_DOCUMENTS_MAX} documents` });
    setErrors(({ files: _gone, ...rest }) => rest);
    setFiles(next);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = toJob(d);
    const checked = SaveJobSchema.safeParse(body);
    if (!checked.success) {
      const out: Record<string, string> = {};
      for (const i of checked.error.issues) {
        const k = String(i.path[0] ?? 'title');
        const deep = k === 'salary' ? String(i.path[1] ?? 'min') : k;
        out[deep] ??= k === 'salary' && deep === 'min' ? 'Write the pay' : i.message;
      }
      return show(out);
    }
    setBusy(true);
    try {
      let saved = job
        ? await call<Job>('PUT', `/${job.jobId}`, body as SaveJob)
        : await call<Job>('POST', '', { ...body, clientActionId: action.current });
      const lost: string[] = [];
      for (const f of files)
        try {
          saved = await upload<Job>(`/${saved.jobId}/documents`, f);
        } catch (x) {
          lost.push(`${f.name}: ${(x as Error).message}`);
        }
      if (!job) kept = null;
      jobsChanged();
      toast({
        title: job ? 'Your changes are saved' : 'Your job is online',
        description: lost.length
          ? lost.join(' ')
          : job
            ? undefined
            : 'People who look for this kind of work hear about it.',
        tone: lost.length ? 'info' : 'success',
      });
      onDone(saved);
    } catch (x) {
      const f =
        x instanceof ApiFailure
          ? (x.error.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors
          : undefined;
      const known = Object.entries(f ?? {}).filter(([k]) => k in d);
      if (known.length) show(Object.fromEntries(known.map(([k, v]) => [k, v[0] ?? 'Check this'])));
      else toast({ title: 'That didn’t work', description: (x as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const wire = (k: string) => ({
    id: `job-${k}`,
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `job-${k}-error` : undefined,
    'data-testid': `job-${k}`,
  });
  const select = (k: 'type' | 'mode' | 'experience', from: Record<string, string>) => (
    <select
      {...wire(k)}
      required
      value={d[k]}
      onChange={(e) => set(k, e.target.value)}
      className={field}
    >
      <option value="">Choose…</option>
      {Object.entries(from).map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
  const remote = d.mode === 'remote';
  const today = day(0);
  return (
    <form
      ref={form}
      noValidate
      onSubmit={(e) => void send(e)}
      data-testid="job-form"
      className="mx-auto flex w-full max-w-3xl flex-col gap-4"
    >
      <div className="px-1">
        <h2 className="text-h2 text-text">{job ? 'Change your job' : 'Post a job'}</h2>
        <p className="mt-1 text-meta text-text-muted">
          Fields with <Star /> are needed. Everybody in SampConnect can see the job and apply.
        </p>
      </div>
      <Group title="The job">
        <Line id="title" label="Job title" needed error={errors.title} wide>
          <Input
            {...wire('title')}
            required
            value={d.title}
            maxLength={100}
            placeholder="Sales Executive"
            onChange={(e) => set('title', e.target.value)}
            className={field}
          />
        </Line>
        <Line
          id="company"
          label="Company"
          hint="Empty: the job is with you"
          error={errors.company}
          wide
        >
          <Input
            {...wire('company')}
            value={d.company}
            maxLength={100}
            onChange={(e) => set('company', e.target.value)}
            className={field}
          />
        </Line>
        <Line id="type" label="Job type" needed error={errors.type}>
          {select('type', JOB_TYPES)}
        </Line>
        <Line id="mode" label="Work mode" needed error={errors.mode}>
          {select('mode', WORK_MODES)}
        </Line>
        <Line id="experience" label="Experience" needed error={errors.experience}>
          {select('experience', JOB_EXPERIENCE)}
        </Line>
        <Line id="openings" label="How many people" needed error={errors.openings}>
          <Input
            {...wire('openings')}
            required
            inputMode="numeric"
            value={d.openings}
            onChange={(e) => set('openings', e.target.value.replace(/\D/g, '').slice(0, 3))}
            className={field}
          />
        </Line>
        <Line id="description" label="Description" needed error={errors.description} wide>
          <Textarea
            {...wire('description')}
            required
            rows={6}
            value={d.description}
            maxLength={5000}
            placeholder="What the person will do, what they should know, working hours…"
            onChange={(e) => set('description', e.target.value)}
            className="rounded-xl text-label font-normal"
          />
        </Line>
        <Line
          id="skills"
          label="Skills"
          hint="With a comma between them"
          error={errors.skills}
          wide
        >
          <Input
            {...wire('skills')}
            value={d.skills}
            placeholder="Negotiation, Excel, Hindi"
            onChange={(e) => set('skills', e.target.value)}
            className={field}
          />
        </Line>
      </Group>
      <Group title="Where">
        <Line id="country" label="Country" needed error={errors.country}>
          <select
            {...wire('country')}
            required
            value={d.country}
            onChange={(e) => set('country', e.target.value)}
            className={field}
          >
            <option value="">Choose…</option>
            {listCountries().map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </Line>
        <Line id="state" label="State" needed={!remote} error={errors.state}>
          <Input
            {...wire('state')}
            value={d.state}
            maxLength={80}
            autoComplete="address-level1"
            onChange={(e) => set('state', e.target.value)}
            className={field}
          />
        </Line>
        <Line id="city" label="City" needed={!remote} error={errors.city}>
          <Input
            {...wire('city')}
            value={d.city}
            maxLength={80}
            autoComplete="address-level2"
            onChange={(e) => set('city', e.target.value)}
            className={field}
          />
        </Line>
        <Line id="deadline" label="Last day to apply" needed error={errors.deadline}>
          <Input
            {...wire('deadline')}
            required
            type="date"
            min={today}
            max={day(JOB_MAX_DAYS)}
            value={d.deadline}
            onChange={(e) => set('deadline', e.target.value)}
            className={field}
          />
        </Line>
      </Group>
      <Group title="Pay">
        <Line id="pay" label="Say the pay?" wide>
          <select
            {...wire('pay')}
            value={d.pay}
            onChange={(e) => set('pay', e.target.value as Draft['pay'])}
            className={field}
          >
            <option value="hidden">Not disclosed</option>
            <option value="shown">Show the pay</option>
          </select>
        </Line>
        {d.pay === 'shown' ? (
          <>
            <Line id="min" label="From" needed error={errors.min}>
              <Input
                {...wire('min')}
                inputMode="numeric"
                value={d.min}
                onChange={(e) => set('min', e.target.value.replace(/\D/g, '').slice(0, 10))}
                className={field}
              />
            </Line>
            <Line id="max" label="To" error={errors.max}>
              <Input
                {...wire('max')}
                inputMode="numeric"
                value={d.max}
                onChange={(e) => set('max', e.target.value.replace(/\D/g, '').slice(0, 10))}
                className={field}
              />
            </Line>
            <Line id="currency" label="Currency" needed error={errors.currency}>
              <Input
                {...wire('currency')}
                value={d.currency}
                maxLength={3}
                autoCapitalize="characters"
                onChange={(e) => set('currency', e.target.value.toUpperCase())}
                className={field}
              />
            </Line>
            <Line id="period" label="Each" needed>
              <select
                {...wire('period')}
                value={d.period}
                onChange={(e) => set('period', e.target.value as Draft['period'])}
                className={field}
              >
                {Object.keys(SALARY_PERIODS).map((k) => (
                  <option key={k} value={k}>
                    {k.charAt(0).toUpperCase() + k.slice(1)}
                  </option>
                ))}
              </select>
            </Line>
          </>
        ) : null}
      </Group>
      <Group title="More">
        {setup.documents && !job ? (
          <Line
            id="files"
            label="Documents"
            hint={`PDF, JPG or PNG, up to ${setup.maxFileMb} MB each. Everybody can look at them.`}
            error={errors.files}
            wide
          >
            <div className="flex flex-col gap-1.5">
              {files.map((f, i) => (
                <span
                  key={f.name + i}
                  className="flex min-h-10 items-center gap-2 rounded-xl bg-surface-sunken ps-3 text-meta text-text"
                >
                  <FileText className="size-4 shrink-0 text-accent" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Take ${f.name} away`}
                    onClick={() => setFiles(files.filter((x) => x !== f))}
                  >
                    <X />
                  </Button>
                </span>
              ))}
              {files.length < JOB_DOCUMENTS_MAX ? (
                <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong text-meta text-text-muted focus-within:ring-2 focus-within:ring-accent hover:border-accent hover:text-text">
                  <Paperclip className="size-4" aria-hidden /> Add a document
                  <input
                    id="job-files"
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg"
                    className="sr-only"
                    data-testid="job-files"
                    onChange={(e) => {
                      add(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              ) : null}
            </div>
          </Line>
        ) : null}
        {setup.comments ? (
          <label className="flex items-center gap-2.5 text-label font-normal text-text sm:col-span-2">
            <input
              type="checkbox"
              checked={d.comments}
              onChange={(e) => set('comments', e.target.checked)}
              className="size-[18px] accent-[rgb(var(--color-accent))]"
            />
            People can write comments under the job
          </label>
        ) : null}
      </Group>
      <p className="flex items-start gap-2 px-1 text-meta text-text-muted">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        Never ask for money, a bank account or an identity document. Such jobs are taken down.
      </p>
      <div className="sticky bottom-0 z-10 -mx-3 flex justify-end gap-2 border-t border-border bg-surface/95 px-3 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-4">
        {onCancel ? (
          <Button type="button" variant="ghost" className="rounded-full" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button
          type="submit"
          loading={busy}
          className="rounded-full px-6 max-sm:flex-1"
          data-testid="job-submit"
        >
          {job ? 'Save changes' : 'Post this job'}
        </Button>
      </div>
    </form>
  );
}

const Star = () => (
  <span className="font-semibold text-danger" aria-label="a star">
    *
  </span>
);
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="mb-3 text-label font-semibold text-text">
        {title}
      </p>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
function Line({
  id,
  label,
  needed,
  hint,
  error,
  wide,
  children,
}: {
  id: string;
  label: string;
  needed?: boolean;
  hint?: string;
  error?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', wide && 'sm:col-span-2')}>
      <label htmlFor={`job-${id}`} className="text-meta font-medium text-text">
        {label} {needed ? <Star /> : null}
      </label>
      {children}
      {error ? (
        <p id={`job-${id}-error`} role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-meta text-text-subtle">{hint}</p>
      ) : null}
    </div>
  );
}
