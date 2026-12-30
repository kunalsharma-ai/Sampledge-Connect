'use client';
import * as React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  ClipboardList,
  ListChecks,
  MessageCircleQuestion,
  Send,
  UserRound,
} from 'lucide-react';
import {
  APPLY_BASICS,
  ApplySchema,
  JOB_ASK_FIELDS,
  answerMax,
  applyProblems,
  type Application,
  type ApplyBasic,
  type Job,
  type JobApplication,
  type JobAskField,
  type MyNetworkProfile,
} from '@sampledge/contracts';
import { Skeleton, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { dayText, jobsChanged, useJobsApi } from '@/lib/jobs';
import { newActionId, useNet } from '@/lib/network';
import { CompanyName } from './job-card';
import { FeeWarning } from './job-details';
import {
  Chips,
  CompanyLogo,
  Line,
  Steps,
  Tick,
  card,
  field,
  mainBtn,
  sideBtn,
  wire,
} from './looks';

const WORK: JobAskField[] = ['title', 'company', 'experience', 'relevant', 'education', 'skills'];
const JOIN: JobAskField[] = ['salary', 'expected', 'notice', 'joining'];
const LINKS: JobAskField[] = ['linkedin', 'portfolio', 'website', 'why', 'more'];
const LONG = ['why', 'more', 'skills'];
const HELP: Partial<Record<JobAskField, string>> = {
  experience: '4 years',
  relevant: '2 years',
  salary: '₹6 lakh a year',
  expected: '₹8 lakh a year',
  notice: '30 days',
  linkedin: 'linkedin.com/in/…',
  portfolio: 'myportfolio.com',
  website: 'mysite.com',
  skills: 'React, TypeScript, SQL',
};
const NO: Application = {
  basics: { name: '', email: '', mobile: '', place: '' },
  answers: {},
  questions: {},
};

/**
 * Easy apply (docs/jobs.md → Applying): only what the job asks, a few fields at a time, looked over
 * once more before it goes. There is no place for a file.
 */
export function ApplyToJob({
  job,
  onLeave,
  onSent,
}: {
  job: Job;
  onLeave: () => void;
  /** To the list of one's own applications. */
  onSent: () => void;
}) {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const me = useNet<MyNetworkProfile>('/v1/network/me', ['profile']).data;
  const [a, setA] = React.useState<Application>(NO);
  const [sure, setSure] = React.useState(false);
  const [step, setStep] = React.useState(0);
  const [seen, setSeen] = React.useState(0);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<JobApplication | null>(null);
  const action = React.useRef(newActionId());
  const top = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (me)
      setA((x) => (x.basics.name ? x : { ...x, basics: { ...x.basics, name: me.displayName } }));
  }, [me]);

  const asked = (list: JobAskField[]) => list.filter((k) => job.ask[k]);
  const steps = [
    { id: 'you', label: 'You', icon: UserRound, fields: [] as JobAskField[] },
    { id: 'work', label: 'Your work', icon: BriefcaseBusiness, fields: asked(WORK) },
    { id: 'join', label: 'Pay and start', icon: ClipboardList, fields: asked(JOIN) },
    { id: 'more', label: 'Questions', icon: MessageCircleQuestion, fields: asked(LINKS) },
    { id: 'review', label: 'Look over', icon: ListChecks, fields: [] as JobAskField[] },
  ].filter(
    (s) =>
      s.id === 'you' ||
      s.id === 'review' ||
      s.fields.length > 0 ||
      (s.id === 'more' && job.questions.length > 0),
  );
  const now = steps[step]!;
  const last = step === steps.length - 1;

  const wrong = (): Record<string, string> => {
    const out: Record<string, string> = { ...applyProblems(job, a) };
    const r = ApplySchema.shape.basics.safeParse(a.basics);
    for (const i of r.success ? [] : r.error.issues) out[String(i.path[0])] ??= i.message;
    return out;
  };
  const stepOf = (k: string) => {
    const at = steps.findIndex((s) =>
      k in APPLY_BASICS
        ? s.id === 'you'
        : k.startsWith('q:')
          ? s.id === 'more'
          : s.fields.includes(k as JobAskField),
    );
    return at < 0 ? steps.length - 1 : at;
  };
  const show = (e: Record<string, string>) => {
    setErrors(e);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const at = top.current?.querySelector<HTMLElement>('[data-bad]');
        at?.scrollIntoView({ block: 'center' });
        at?.querySelector<HTMLElement>('input,select,textarea,button')?.focus({
          preventScroll: true,
        });
      }),
    );
  };
  const goTo = (n: number) => {
    setErrors({});
    setStep(n);
    setSeen((s) => Math.max(s, n));
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }));
  };
  const next = () => {
    const bad = Object.fromEntries(Object.entries(wrong()).filter(([k]) => stepOf(k) === step));
    if (Object.keys(bad).length) return show(bad);
    goTo(step + 1);
  };
  const send = async () => {
    const bad = wrong();
    if (Object.keys(bad).length) {
      goTo(Math.min(...Object.keys(bad).map(stepOf)));
      return show(bad);
    }
    if (!sure) return show({ sure: 'Confirm this to send' });
    setBusy(true);
    try {
      const r = await call<JobApplication>('POST', `/${job.jobId}/apply`, {
        ...a,
        sure: true,
        clientActionId: action.current,
      });
      jobsChanged();
      setDone(r);
      requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }));
    } catch (x) {
      const fields =
        x instanceof ApiFailure
          ? (x.error.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors
          : undefined;
      const known = Object.fromEntries(
        Object.entries(fields ?? {}).map(([k, v]) => [
          k.replace(/^(basics|answers)\./, ''),
          v[0] ?? 'Check this',
        ]),
      );
      if (Object.keys(known).length) {
        goTo(Math.min(...Object.keys(known).map(stepOf)));
        show(known);
      } else toast({ title: 'It is not sent', description: (x as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const drop = (k: string) =>
    setErrors((e) => {
      const { [k]: _gone, ...rest } = e;
      return rest;
    });

  const basic = (k: ApplyBasic, more: React.InputHTMLAttributes<HTMLInputElement>) => (
    <Line id={k} label={APPLY_BASICS[k]} needed error={errors[k]}>
      <input
        {...wire(k, errors[k])}
        {...more}
        value={a.basics[k]}
        onChange={(e) => {
          drop(k);
          setA({ ...a, basics: { ...a.basics, [k]: e.target.value } });
        }}
        className={field}
      />
    </Line>
  );
  const ask = (k: JobAskField) => {
    const long = LONG.includes(k);
    const props = {
      ...wire(k, errors[k]),
      value: a.answers[k] ?? '',
      maxLength: answerMax(k),
      placeholder: HELP[k],
      className: cn(field, long && 'resize-y py-3'),
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        drop(k);
        setA({ ...a, answers: { ...a.answers, [k]: e.target.value } });
      },
    };
    return (
      <Line
        key={k}
        id={k}
        label={JOB_ASK_FIELDS[k]}
        needed={job.ask[k] === 'needed'}
        error={errors[k]}
        wide={long}
      >
        {long ? (
          <textarea rows={k === 'skills' ? 2 : 4} {...props} />
        ) : (
          <input type={k === 'joining' ? 'date' : 'text'} {...props} />
        )}
      </Line>
    );
  };
  const question = (q: Job['questions'][number]) => {
    const key = `q:${q.id}`;
    const v = a.questions[q.id];
    const put = (x: string | string[]) => {
      drop(key);
      setA({ ...a, questions: { ...a.questions, [q.id]: x } });
    };
    const text = typeof v === 'string' ? v : '';
    const pick = q.kind === 'one' || q.kind === 'many' || q.kind === 'yesno';
    return (
      <Line key={q.id} id={key} label={q.text} needed={q.needed} error={errors[key]} wide>
        {pick ? (
          <Chips
            label={q.text}
            one={q.kind !== 'many'}
            from={
              q.kind === 'yesno'
                ? { yes: 'Yes', no: 'No' }
                : Object.fromEntries(q.options.map((o) => [o, o]))
            }
            value={Array.isArray(v) ? v : text ? [text] : []}
            onChange={(x) => put(q.kind === 'many' ? x : (x[0] ?? ''))}
          />
        ) : q.kind === 'long' ? (
          <textarea
            {...wire(key, errors[key])}
            rows={4}
            maxLength={2000}
            value={text}
            onChange={(e) => put(e.target.value)}
            className={cn(field, 'resize-y py-3')}
          />
        ) : (
          <input
            {...wire(key, errors[key])}
            type={q.kind === 'date' ? 'date' : 'text'}
            maxLength={200}
            value={text}
            onChange={(e) => put(e.target.value)}
            className={field}
          />
        )}
      </Line>
    );
  };

  if (done)
    return (
      <div
        ref={top}
        className={cn(
          card,
          'mx-auto flex max-w-xl flex-col items-center gap-3 px-5 py-10 text-center',
        )}
        data-testid="apply-done"
      >
        <Tick />
        <h2
          className="mt-1 font-display text-[28px] font-black leading-tight text-[color:var(--jm-ink)]"
          role="status"
        >
          Your application is sent
        </h2>
        <p className="max-w-prose text-[16px] text-text-muted">
          {job.title}, {job.company || job.by.displayName}. You hear about every step.
        </p>
        <p className="rounded-full bg-surface-sunken px-4 py-2 text-[15px] text-text">
          Your number: <strong data-testid="apply-ref">{done.ref}</strong>
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <button type="button" className={mainBtn} onClick={onSent}>
            My applications
          </button>
          <button type="button" className={sideBtn} onClick={onLeave}>
            Back to the job
          </button>
        </div>
      </div>
    );
  if (!me) return <Skeleton className="h-96 rounded-3xl" />;
  const rows: { step: number; title: string; list: [string, string][] }[] = [
    {
      step: 0,
      title: 'You',
      list: (Object.keys(APPLY_BASICS) as ApplyBasic[]).map((k) => [APPLY_BASICS[k], a.basics[k]]),
    },
    ...steps.slice(1, -1).map((s, i) => ({
      step: i + 1,
      title: s.label,
      list: [
        ...s.fields.map((k): [string, string] => [
          JOB_ASK_FIELDS[k],
          k === 'joining' && a.answers[k] ? dayText(a.answers[k]) : (a.answers[k] ?? ''),
        ]),
        ...(s.id === 'more'
          ? job.questions.map((q): [string, string] => {
              const v = a.questions[q.id];
              return [
                q.text,
                Array.isArray(v)
                  ? v.join(', ')
                  : q.kind === 'yesno' && v
                    ? v === 'yes'
                      ? 'Yes'
                      : 'No'
                    : q.kind === 'date' && v
                      ? dayText(v)
                      : (v ?? ''),
              ];
            })
          : []),
      ],
    })),
  ];
  return (
    <div ref={top} className="mx-auto w-full max-w-3xl scroll-mt-4" data-testid="apply-form">
      <div className="mb-5 flex min-w-0 items-center gap-3">
        <CompanyLogo brand={job.brand} name={job.company || job.by.displayName} />
        <div className="min-w-0">
          <h2 className="break-words font-display text-[22px] font-black leading-tight text-[color:var(--jm-ink)]">
            Apply: {job.title}
          </h2>
          <CompanyName job={job} className="text-[15px] text-text-muted" />
        </div>
      </div>
      <Steps label="Steps of your application" steps={steps} at={step} seen={seen} onStep={goTo} />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (last) void send();
          else next();
        }}
      >
        <div key={now.id} className={cn(card, 'jb-up mt-4 p-4 sm:p-6')}>
          {last ? (
            <div className="flex flex-col">
              <h3 className="mb-2 font-display text-[20px] font-extrabold text-text">
                Is everything right?
              </h3>
              {rows.map((r) => (
                <section
                  key={r.title}
                  className="border-t border-border py-4 first-of-type:border-0"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h4 className="text-[15.5px] font-bold text-[color:var(--jm-ink)]">
                      {r.title}
                    </h4>
                    <button
                      type="button"
                      onClick={() => goTo(r.step)}
                      aria-label={`Change ${r.title}`}
                      className="min-h-9 rounded-full px-3 text-[14.5px] font-semibold text-[color:var(--jm-ink)] hover:underline"
                    >
                      Change
                    </button>
                  </div>
                  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    {r.list.map(([k, v]) => (
                      <div key={k} className="min-w-0">
                        <dt className="text-[13.5px] text-text-muted">{k}</dt>
                        <dd className="whitespace-pre-wrap break-words text-[15px] font-semibold text-text">
                          {v || 'Not said'}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
              <div data-field="sure" data-bad={errors.sure ? '' : undefined}>
                <label className="mt-2 flex cursor-pointer items-start gap-3 rounded-[20px] bg-surface-sunken p-4 text-[15px] text-text">
                  <input
                    type="checkbox"
                    checked={sure}
                    onChange={(e) => {
                      drop('sure');
                      setSure(e.target.checked);
                    }}
                    className="mt-0.5 size-5 shrink-0 accent-[var(--jm)]"
                    data-testid="apply-sure"
                  />
                  These details are right, and {job.company || job.by.displayName} may see them for
                  this job.
                </label>
                {errors.sure ? (
                  <p role="alert" className="mt-1.5 text-[14px] font-semibold text-danger">
                    {errors.sure}
                  </p>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <h3 className="mb-4 font-display text-[20px] font-extrabold text-text">
                {now.id === 'you' ? 'How can they reach you?' : now.label}
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                {now.id === 'you' ? (
                  <>
                    {basic('name', { autoComplete: 'name', maxLength: 100 })}
                    {basic('email', { type: 'email', autoComplete: 'email', maxLength: 254 })}
                    {basic('mobile', {
                      type: 'tel',
                      autoComplete: 'tel',
                      maxLength: 24,
                      placeholder: '+91 98765 43210',
                    })}
                    {basic('place', { maxLength: 120, placeholder: 'Pune, India' })}
                  </>
                ) : (
                  now.fields.map(ask)
                )}
                {now.id === 'more' ? job.questions.map(question) : null}
              </div>
            </>
          )}
        </div>
        <div className="sticky bottom-0 z-20 mt-4 flex items-center gap-2 rounded-[26px] border border-border bg-surface/95 p-2 shadow-md backdrop-blur">
          <button
            type="button"
            className={sideBtn}
            onClick={() => (step ? goTo(step - 1) : onLeave())}
          >
            <ArrowLeft className="rtl:rotate-180" aria-hidden /> {step ? 'Back' : 'Cancel'}
          </button>
          <button
            type="submit"
            className={cn(mainBtn, 'ms-auto max-sm:flex-1')}
            disabled={busy}
            aria-busy={busy || undefined}
            data-testid={last ? 'apply-send' : 'apply-next'}
          >
            {last ? (
              <>
                <Send aria-hidden /> Send
              </>
            ) : (
              <>
                Next <ArrowRight className="rtl:rotate-180" aria-hidden />
              </>
            )}
          </button>
        </div>
      </form>
      <div className="mt-4">
        <FeeWarning />
      </div>
    </div>
  );
}
