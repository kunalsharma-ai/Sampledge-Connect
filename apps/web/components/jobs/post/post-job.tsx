'use client';
import * as React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  CloudCheck,
  Eye,
  Plus,
  Save,
  Send,
  Share2,
} from 'lucide-react';
import type {
  Job,
  JobCompany,
  JobDraft,
  JobSetup,
  MyNetworkProfile,
  NetworkPerson,
} from '@sampledge/contracts';
import { Dialog, DialogContent, Skeleton, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { jobsChanged, useJobsApi, useJobsData } from '@/lib/jobs';
import { newActionId, useNet } from '@/lib/network';
import { useDefaultCountry } from '../../auth/country';
import { ConfirmDialog } from '../../games/confirm-dialog';
import { JobCard } from '../job-card';
import { CompanyBox, JobBody, JobHead } from '../job-details';
import { Steps, Tick, mainBtn, sideBtn } from '../looks';
import { openShareJob } from '../share-job';
import { companyProblems, toCompany } from './company-form';
import {
  STEPS,
  companyDraft,
  emptyForm,
  formOf,
  previewOf,
  problems,
  stepOf,
  toJob,
  type Form,
} from './form';
import { AskStep, CompanyStep, JobStep, PayStep, SettingsStep, WordsStep } from './steps';

export type PostStart =
  | { kind: 'new' }
  | { kind: 'draft'; draft: JobDraft }
  | { kind: 'copy'; job: Job }
  | { kind: 'edit'; job: Job };

/**
 * Post a job in seven steps, or change one (docs/jobs.md → Posting). What is typed is kept as a draft
 * a moment after the typing stops, and stands beside the form as others will see it.
 */
export function PostJob({
  start,
  setup,
  onLeave,
  onOpen,
  onAgain,
}: {
  start: PostStart;
  setup: JobSetup;
  /** Back to "My jobs". */
  onLeave: () => void;
  onOpen: (jobId: string) => void;
  onAgain: () => void;
}) {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const editing = start.kind === 'edit' ? start.job : null;
  const companies = useJobsData<JobCompany[]>('/companies');
  const me = useNet<MyNetworkProfile>('/v1/network/me', ['profile']).data;
  const likely = useDefaultCountry();
  const [f, setF] = React.useState<Form>(() =>
    start.kind === 'edit' || start.kind === 'copy'
      ? formOf(start.job.values!, start.kind === 'copy')
      : start.kind === 'draft'
        ? { ...emptyForm(), ...(start.draft.values as Partial<Form>) }
        : emptyForm(),
  );
  const [step, setStep] = React.useState(start.kind === 'draft' ? start.draft.step : 0);
  const [seen, setSeen] = React.useState(
    start.kind === 'draft' ? start.draft.step : editing || start.kind === 'copy' ? 6 : 0,
  );
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [look, setLook] = React.useState(false);
  const [leave, setLeave] = React.useState(false);
  const [done, setDone] = React.useState<Job | null>(null);
  const [saved, setSaved] = React.useState<'no' | 'saving' | 'yes' | 'failed'>(
    start.kind === 'draft' ? 'yes' : 'no',
  );
  const touched = React.useRef(false);
  const coChanged = React.useRef(false);
  const action = React.useRef(newActionId());
  const top = React.useRef<HTMLDivElement>(null);
  const latest = React.useRef({ f, step });
  latest.current = { f, step };

  React.useEffect(() => {
    if (start.kind === 'new') setF((x) => (x.country ? x : { ...x, country: likely }));
  }, [start.kind, likely]);

  // Somebody without a company starts with the empty one, not with a choice.
  React.useEffect(() => {
    if (companies.data)
      setF((x) => {
        const c = companies.data!.find((v) => v.companyId === x.companyId);
        if (x.with === 'saved')
          return c
            ? coChanged.current
              ? x
              : { ...x, company: companyDraft(c) }
            : { ...x, with: '', companyId: '' };
        const first = companies.data![0];
        return x.with
          ? x
          : first
            ? { ...x, with: 'saved', companyId: first.companyId, company: companyDraft(first) }
            : { ...x, with: 'new' };
      });
  }, [companies.data]);

  const set = (patch: Partial<Form>) => {
    touched.current = true;
    setSaved('no');
    setF((x) => ({ ...x, ...patch }));
    setErrors((e) => {
      if (!Object.keys(e).length) return e;
      const gone = new Set(Object.keys(patch).flatMap((k) => (k === 'sections' ? ['overview'] : k === 'openings' ? [k, 'openings2'] : [k]))); // prettier-ignore
      return Object.fromEntries(
        Object.entries(e).filter(
          ([k]) => !gone.has(k.split('.')[0]!) && !(gone.has('company') && k.startsWith('co-')),
        ),
      );
    });
  };

  // ── the draft ──
  const draftId = React.useRef(start.kind === 'draft' ? start.draft.draftId : null);
  const queue = React.useRef<Promise<unknown>>(Promise.resolve());
  const over = React.useRef(false);
  const keep = React.useCallback(() => {
    // One after the other, so a draft is made once.
    const run = async () => {
      if (over.current) return true;
      setSaved('saving');
      try {
        const d = await call<JobDraft>('PUT', '/drafts', {
          draftId: draftId.current,
          step: latest.current.step,
          values: latest.current.f,
        });
        draftId.current = d.draftId;
        touched.current = false;
        setSaved('yes');
        jobsChanged();
        return true;
      } catch {
        setSaved('failed');
        return false;
      }
    };
    const next = queue.current.then(run, run);
    queue.current = next;
    return next;
  }, [call]);
  React.useEffect(() => {
    if (editing || !touched.current) return;
    const id = setTimeout(() => void keep(), 1200);
    return () => clearTimeout(id);
  }, [f, step, editing, keep]);
  // Left while something was still waiting.
  React.useEffect(
    () => () => {
      if (!editing && touched.current && !over.current) void keep();
    },
    [editing, keep],
  );

  const goTo = (n: number) => {
    setStep(n);
    setSeen((s) => Math.max(s, n));
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }));
  };
  const show = (e: Record<string, string>) => {
    setErrors(e);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const at = top.current?.querySelector<HTMLElement>('[data-bad]');
        at?.scrollIntoView({ block: 'center' });
        at?.querySelector<HTMLElement>(
          'input,select,textarea,[contenteditable="true"],button',
        )?.focus({ preventScroll: true });
      }),
    );
  };
  /** A company is saved when its step is left, so it is there for the next job too. */
  const saveCompany = async (): Promise<boolean> => {
    if (f.with !== 'new' && !(f.with === 'saved' && coChanged.current)) return true;
    const wrong = companyProblems(f.company);
    if (Object.keys(wrong).length) {
      if (step !== 0) goTo(0);
      show(wrong);
      return false;
    }
    setBusy(true);
    try {
      const c = await call<JobCompany>(
        f.with === 'new' ? 'POST' : 'PUT',
        `/companies${f.with === 'new' ? '' : `/${f.companyId}`}`,
        toCompany(f.company),
      );
      coChanged.current = false;
      companies.setData([c, ...(companies.data ?? []).filter((x) => x.companyId !== c.companyId)]);
      set({ with: 'saved', companyId: c.companyId, company: companyDraft(c) });
      return true;
    } catch (x) {
      failed(x, 'co-');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const failed = (x: unknown, prefix = '') => {
    const all =
      x instanceof ApiFailure
        ? (x.error.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors
        : undefined;
    const known = Object.entries(all ?? {}).map(
      ([k, v]) => [`${prefix}${k === 'salary' ? 'min' : k}`, v[0] ?? 'Check this'] as const,
    );
    if (known.length) {
      if (!prefix) goTo(Math.min(...known.map(([k]) => stepOf(k))));
      show(Object.fromEntries(known));
    } else toast({ title: 'That didn’t work', description: (x as Error).message, tone: 'danger' });
  };
  const next = async () => {
    if (step === 0 && !(await saveCompany())) return;
    const wrong = Object.fromEntries(
      Object.entries(problems(f)).filter(
        ([k]) => stepOf(k) === step && !(step === 0 && k === 'companyId'),
      ),
    );
    if (Object.keys(wrong).length) return show(wrong);
    setErrors({});
    goTo(step + 1);
  };
  const publish = async () => {
    if (!(await saveCompany())) return;
    const wrong = problems(latest.current.f);
    const keys = Object.keys(wrong);
    if (keys.length) {
      const at = Math.min(...keys.map(stepOf));
      goTo(at);
      return show(wrong);
    }
    setBusy(true);
    try {
      await queue.current;
      const body = toJob(latest.current.f);
      const job = editing
        ? await call<Job>('PUT', `/${editing.jobId}`, body)
        : await call<Job>('POST', '', {
            ...body,
            draftId: draftId.current,
            clientActionId: action.current,
          });
      over.current = true;
      jobsChanged();
      setDone(job);
    } catch (x) {
      failed(x);
    } finally {
      setBusy(false);
    }
  };

  const chosen = companies.data?.find((c) => c.companyId === f.companyId) ?? null;
  const company: JobCompany | null =
    f.with === 'me' || !f.with
      ? null
      : {
          companyId: f.companyId || 'new',
          name: f.company.name || 'Company name',
          logoUrl: f.company.logoUrl,
          verified: !coChanged.current && !!chosen?.verified,
          industry: f.company.industry,
          size: (f.company.size || null) as JobCompany['size'],
          location: f.company.location,
          website: f.company.website,
          about: f.company.about,
          linkedin: f.company.linkedin,
          email: f.company.email,
          logoId: null,
          openJobs: 0,
        };
  if (!me || !companies.data)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-12 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  const person: NetworkPerson = me;
  const job = previewOf(f, company, person);
  if (done)
    return (
      <Done job={done} edited={!!editing} onOpen={onOpen} onLeave={onLeave} onAgain={onAgain} />
    );

  const props = { f, set, errors, setup };
  return (
    <div ref={top} className="scroll-mt-4" data-testid="post-job">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <h2 className="font-display text-[28px] font-black leading-[1.1] text-[color:var(--jm-ink)] @min-[700px]/jb:text-[36px]">
          {editing ? 'Change your job' : 'Post a job'}
        </h2>
        {editing ? null : (
          <p
            className="flex min-h-6 items-center gap-1.5 text-[14px] text-text-muted"
            role="status"
          >
            {saved === 'saving' ? (
              'Saving…'
            ) : saved === 'yes' ? (
              <>
                <CloudCheck className="size-[18px] text-success" aria-hidden /> Draft saved
              </>
            ) : saved === 'failed' ? (
              <>
                <CircleAlert className="size-[18px] text-danger" aria-hidden /> The draft is not
                saved
              </>
            ) : (
              'Your draft is kept as you type'
            )}
          </p>
        )}
      </div>
      <div className="mt-5">
        <Steps
          label="Steps"
          steps={STEPS}
          at={step}
          seen={seen}
          onStep={(i) => {
            if (step === 0 && i > 0) void saveCompany().then((ok) => ok && goTo(i));
            else goTo(i);
          }}
        />
      </div>
      <div
        className={cn(
          'mt-4 grid items-start gap-5',
          step < 6 && '@min-[980px]/jb:grid-cols-[minmax(0,1fr)_350px]',
        )}
      >
        <div className="min-w-0" key={step}>
          <div className="jb-up">
            {step === 0 ? (
              <CompanyStep
                {...props}
                companies={companies.data}
                myName={me.displayName}
                onChanged={() => (coChanged.current = true)}
              />
            ) : null}
            {step === 1 ? <JobStep {...props} /> : null}
            {step === 2 ? <WordsStep {...props} /> : null}
            {step === 3 ? <PayStep {...props} /> : null}
            {step === 4 ? <AskStep {...props} /> : null}
            {step === 5 ? <SettingsStep {...props} /> : null}
            {step === 6 ? <Preview job={job} /> : null}
          </div>
          <div className="sticky bottom-0 z-20 mt-4 flex flex-wrap items-center gap-2 rounded-[26px] border border-border bg-surface/95 p-2 shadow-md backdrop-blur">
            <button
              type="button"
              className={sideBtn}
              onClick={() => (step ? goTo(step - 1) : editing ? setLeave(true) : onLeave())}
              data-testid="post-back"
            >
              <ArrowLeft className="rtl:rotate-180" aria-hidden />
              <span className="max-sm:sr-only">{step ? 'Back' : 'My jobs'}</span>
            </button>
            {step < 6 ? (
              <button
                type="button"
                className={cn(sideBtn, '@min-[980px]/jb:hidden')}
                onClick={() => setLook(true)}
              >
                <Eye aria-hidden /> <span className="max-sm:sr-only">Preview</span>
              </button>
            ) : null}
            {editing ? null : (
              <button
                type="button"
                className={cn(sideBtn, 'max-sm:hidden')}
                onClick={() =>
                  void keep().then((ok) => {
                    toast(
                      ok
                        ? {
                            title: 'Your draft is saved',
                            description: 'You find it under My jobs.',
                            tone: 'success',
                          }
                        : { title: 'The draft could not be saved', tone: 'danger' },
                    );
                    if (ok) onLeave();
                  })
                }
                data-testid="save-draft"
              >
                <Save aria-hidden /> Save draft
              </button>
            )}
            {editing && step < 6 ? (
              <button
                type="button"
                className={cn(sideBtn, 'ms-auto')}
                disabled={busy}
                onClick={() => void publish()}
              >
                <Check aria-hidden /> Save changes
              </button>
            ) : null}
            {step < 6 ? (
              <button
                type="button"
                className={cn(mainBtn, !editing && 'ms-auto', 'max-sm:flex-1')}
                disabled={busy}
                aria-busy={busy || undefined}
                onClick={() => void next()}
                data-testid="post-next"
              >
                Next <ArrowRight className="rtl:rotate-180" aria-hidden />
              </button>
            ) : (
              <button
                type="button"
                className={cn(mainBtn, 'ms-auto max-sm:flex-1')}
                disabled={busy}
                aria-busy={busy || undefined}
                onClick={() => void publish()}
                data-testid="job-submit"
              >
                <Send aria-hidden /> {editing ? 'Save changes' : 'Publish'}
              </button>
            )}
          </div>
        </div>
        {step < 6 ? (
          <aside className="sticky top-4 hidden @min-[980px]/jb:block" aria-label="Live preview">
            <p className="mb-2 text-[15px] font-bold text-text">Live preview</p>
            <JobCard job={job} preview />
          </aside>
        ) : null}
      </div>
      <Dialog open={look} onOpenChange={setLook}>
        <DialogContent
          title="How it will look"
          className="w-[min(860px,calc(100vw-1.5rem))] p-4 sm:p-6"
        >
          <Preview job={job} />
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={leave}
        title="Leave without saving?"
        description="What you changed is not kept. Your job stays online as it was."
        confirm="Leave"
        tone="danger"
        onClose={() => setLeave(false)}
        onConfirm={onLeave}
      />
    </div>
  );
}

const VIEWS = { card: 'On the card', page: 'Opened', company: 'The company' } as const;
/** As a card in the lists, opened, and the company beside it. */
function Preview({ job }: { job: Job }) {
  const [view, setView] = React.useState<keyof typeof VIEWS>('page');
  return (
    <div className="min-w-0">
      <div
        role="tablist"
        aria-label="Preview"
        className="mb-4 inline-flex max-w-full flex-wrap rounded-full bg-surface-sunken p-1"
      >
        {(Object.keys(VIEWS) as (keyof typeof VIEWS)[])
          .filter((v) => v !== 'company' || job.companyInfo)
          .map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn(
                'min-h-10 rounded-full px-4 text-[14.5px] font-semibold transition-colors',
                view === v ? 'jb-main' : 'text-text-muted hover:text-text',
              )}
            >
              {VIEWS[v]}
            </button>
          ))}
      </div>
      {view === 'card' ? (
        <div className="max-w-[380px]">
          <JobCard job={job} preview />
          <p className="mt-3 text-[14px] text-text-muted">
            The same card stands in the search, in suggestions and on your company’s list.
          </p>
        </div>
      ) : view === 'company' && job.companyInfo ? (
        <div className="max-w-xl">
          <CompanyBox company={job.companyInfo} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <JobHead job={job} />
          <JobBody job={job} />
        </div>
      )}
    </div>
  );
}

function Done({
  job,
  edited,
  onOpen,
  onLeave,
  onAgain,
}: {
  job: Job;
  edited: boolean;
  onOpen: (id: string) => void;
  onLeave: () => void;
  onAgain: () => void;
}) {
  const waits = job.status === 'review';
  return (
    <div
      className="mx-auto flex max-w-xl flex-col items-center gap-4 py-8 text-center"
      data-testid="post-done"
    >
      <Tick />
      <h2 className="font-display text-[30px] font-extrabold leading-tight text-text" role="status">
        {waits
          ? 'Our team looks at it first'
          : edited
            ? 'Your changes are saved'
            : 'Your job is online'}
      </h2>
      <p className="max-w-prose text-balance text-[16px] text-text-muted">
        {waits
          ? 'Something in this job made our rules stop. It goes online as soon as our team has looked at it. Check that it asks nobody for money or papers.'
          : edited
            ? 'Everybody sees the new version from now on.'
            : 'People can find it now, and those who look for this kind of work hear about it.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className={mainBtn}
          onClick={() => onOpen(job.jobId)}
          data-testid="done-open"
        >
          <Eye aria-hidden /> See the job
        </button>
        {waits ? null : (
          <button type="button" className={sideBtn} onClick={() => openShareJob(job)}>
            <Share2 aria-hidden /> Share it
          </button>
        )}
        <button type="button" className={sideBtn} onClick={onLeave}>
          My jobs
        </button>
        {edited ? null : (
          <button type="button" className={sideBtn} onClick={onAgain}>
            <Plus aria-hidden /> Another job
          </button>
        )}
      </div>
    </div>
  );
}
