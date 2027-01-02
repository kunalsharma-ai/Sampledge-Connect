'use client';
import * as React from 'react';
import { CalendarClock, Check, Send } from 'lucide-react';
import {
  APPLY_BASICS,
  JOB_ASK_FIELDS,
  type ApplicationStatus,
  type ApplyBasic,
  type JobApplication,
  type JobAskField,
  type JobInterview,
} from '@sampledge/contracts';
import { cn, useToast } from '@sampledge/ui';
import { dayText, jobsChanged, sinceText, useJobsApi } from '@/lib/jobs';
import { TextWithSigns } from '../security/link-safety';
import { catStyle, field, mainBtn, sideBtn } from './looks';

/** The parts of an application that both sides see (docs/jobs.md → Applications). */

/** Sends one change and hands back the application as it is now. */
export function useApplicationAct(onChange: (a: JobApplication) => void) {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const run = async (
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    done?: string,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      onChange(await call<JobApplication>(method, `/applications/${path}`, body));
      if (done) toast({ title: done, tone: 'success', durationMs: 2500 });
      jobsChanged();
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy };
}

const ROAD: { label: string; of: ApplicationStatus[] }[] = [
  { label: 'Sent', of: ['new'] },
  { label: 'Seen', of: ['viewed', 'review'] },
  { label: 'Shortlisted', of: ['shortlisted', 'assessment'] },
  { label: 'Interview', of: ['interview', 'interviewed'] },
  { label: 'Result', of: ['selected', 'rejected'] },
];
/** How far it came: only what really happened is filled. */
export function Road({ a }: { a: JobApplication }) {
  const seen = new Set(a.steps.map((s) => s.status));
  const last = a.status === 'withdrawn' ? [...a.steps].reverse().find((s) => s.status !== 'withdrawn')?.status : a.status; // prettier-ignore
  const at = Math.max(
    0,
    ROAD.findIndex((r) => last && r.of.includes(last)),
  );
  return (
    <ol style={catStyle(a.job.category)} aria-label="Where it stands" className="grid grid-cols-5">
      {ROAD.map((r, i) => {
        const was = i === 0 || i === at || r.of.some((s) => seen.has(s));
        const on = i <= at && was;
        const day = i === 0 ? a.at : a.steps.find((s) => r.of.includes(s.status))?.at;
        return (
          <li
            key={r.label}
            aria-current={i === at ? 'step' : undefined}
            className="relative flex min-w-0 flex-col items-center gap-1.5"
          >
            {i ? (
              <span aria-hidden className="absolute end-1/2 top-[9px] h-[3px] w-full bg-border">
                {i <= at ? (
                  <span
                    className="jb-cat jb-grow block h-full"
                    style={{ '--n': i } as React.CSSProperties}
                  />
                ) : null}
              </span>
            ) : null}
            <span
              className={cn(
                'relative z-[1] grid size-[21px] place-items-center rounded-full border-[3px]',
                on ? 'jb-cat border-transparent' : 'border-border bg-surface',
              )}
            >
              {on ? <Check className="size-3" strokeWidth={4} aria-hidden /> : null}
            </span>
            <span
              className={cn(
                'whitespace-nowrap text-center text-[13.5px] leading-tight',
                i === at ? 'font-bold text-text' : 'text-text-muted',
                i !== at && 'max-sm:sr-only',
              )}
            >
              {r.label}
              {on && day ? (
                <span className="block text-[13px] font-normal text-text-muted max-sm:hidden">
                  {dayText(day).replace(/,? \d{4}$/, '')}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const STATE: Record<JobInterview['state'], [string, string]> = {
  asked: ['Waiting for an answer', '#a16207'],
  accepted: ['Accepted', '#047857'],
  declined: ['Declined', '#b3173a'],
  other_time: ['Asks for another time', '#b45309'],
  cancelled: ['Cancelled', '#526077'],
};
export const whenText = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  });
export function InterviewBox({
  a,
  onChange,
}: {
  a: JobApplication;
  onChange: (a: JobApplication) => void;
}) {
  const { run, busy } = useApplicationAct(onChange);
  const [other, setOther] = React.useState<string | null>(null);
  const [note, setNote] = React.useState('');
  if (!a.interviews.length) return null;
  const list = [...a.interviews].sort((x, y) => y.at.localeCompare(x.at));
  return (
    <ul className="flex flex-col gap-2.5">
      {list.map((x) => {
        const over = Date.parse(x.at) < Date.now();
        const [text, color] = STATE[x.state];
        const path = `${a.applicationId}/interviews/${x.interviewId}`;
        const reply = (r: 'accepted' | 'declined' | 'other_time', words = '') =>
          run('PATCH', path, { reply: r, note: words }, 'Your answer is sent');
        return (
          <li
            key={x.interviewId}
            data-testid="job-interview"
            style={{ '--c': color, '--c2': color } as React.CSSProperties}
            className="rounded-[20px] bg-[color-mix(in_srgb,var(--jm)_7%,transparent)] p-4"
          >
            <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
              <CalendarClock
                className="mt-0.5 size-5 shrink-0 text-[color:var(--jm-ink)]"
                aria-hidden
              />
              <p className="min-w-0 flex-1 basis-52 break-words text-[16px] font-bold text-text">
                {whenText(x.at)}
              </p>
              <span className="jb-soft rounded-full px-3 py-0.5 text-[13.5px] font-semibold">
                {over && x.state === 'asked' ? 'This time is over' : text}
              </span>
            </div>
            <p className="mt-1.5 break-words text-[15px] text-text">
              {x.minutes} minutes. <TextWithSigns text={x.place} />
            </p>
            {x.note ? (
              <p className="mt-1 whitespace-pre-wrap break-words text-[15px] text-text-muted">
                <TextWithSigns text={x.note} />
              </p>
            ) : null}
            {x.reply ? (
              <p className="mt-2 break-words border-t border-border pt-2 text-[15px] text-text">
                {a.poster ? `${a.person.displayName}: ` : 'You: '}
                <TextWithSigns text={x.reply} />
              </p>
            ) : null}
            {!over && x.state !== 'cancelled' ? (
              a.poster ? (
                <button
                  type="button"
                  className={cn(sideBtn, 'mt-3')}
                  disabled={busy}
                  onClick={() => void run('DELETE', path, undefined, 'The interview is cancelled')}
                >
                  Cancel this interview
                </button>
              ) : other === x.interviewId ? (
                <form
                  className="jb-drop mt-3 flex flex-wrap gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void reply('other_time', note.trim()).then((ok) => ok && setOther(null));
                  }}
                >
                  <input
                    autoFocus
                    value={note}
                    maxLength={500}
                    aria-label="When do you have time?"
                    placeholder="When do you have time?"
                    onChange={(e) => setNote(e.target.value)}
                    className={cn(field, 'flex-1 basis-56')}
                  />
                  <button
                    type="submit"
                    className={mainBtn}
                    disabled={busy || note.trim().length < 3}
                  >
                    Send
                  </button>
                </form>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {x.state === 'accepted' ? null : (
                    <button
                      type="button"
                      className={mainBtn}
                      disabled={busy}
                      onClick={() => void reply('accepted')}
                      data-testid="interview-accept"
                    >
                      <Check aria-hidden /> Accept
                    </button>
                  )}
                  <button
                    type="button"
                    className={sideBtn}
                    disabled={busy}
                    onClick={() => {
                      setNote('');
                      setOther(x.interviewId);
                    }}
                  >
                    Ask for another time
                  </button>
                  {x.state === 'declined' ? null : (
                    <button
                      type="button"
                      className={sideBtn}
                      disabled={busy}
                      onClick={() => void reply('declined')}
                    >
                      Decline
                    </button>
                  )}
                </div>
              )
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** The words the two of them write to each other about this one application. */
export function Messages({
  a,
  onChange,
  focus,
}: {
  a: JobApplication;
  onChange: (a: JobApplication) => void;
  focus?: boolean;
}) {
  const { run, busy } = useApplicationAct(onChange);
  const [text, setText] = React.useState('');
  const me = a.poster ? 'poster' : 'applicant';
  return (
    <div className="flex flex-col gap-3">
      {a.messages.length ? (
        <ul className="flex flex-col gap-2">
          {a.messages.map((m, i) => (
            <li
              key={i}
              className={cn(
                'max-w-[85%] rounded-[20px] px-4 py-2.5 text-[15px]',
                m.from === me
                  ? 'jb-main self-end rounded-ee-md'
                  : 'self-start rounded-ss-md bg-surface-sunken text-text',
              )}
            >
              <p className="whitespace-pre-wrap break-words">
                <TextWithSigns text={m.text} />
              </p>
              <p className={cn('mt-0.5 text-[13px]', m.from !== me && 'text-text-muted')}>
                {sinceText(m.at)}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px] text-text-muted">No messages yet.</p>
      )}
      {a.status === 'withdrawn' ? null : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run('POST', `${a.applicationId}/messages`, { text: text.trim() }).then(
              (ok) => ok && setText(''),
            );
          }}
        >
          <textarea
            rows={1}
            autoFocus={focus}
            value={text}
            maxLength={1000}
            aria-label="Your message"
            placeholder={`Write to ${a.poster ? a.person.displayName : a.job.company || 'them'}`}
            onChange={(e) => setText(e.target.value)}
            className={cn(field, 'flex-1 basis-52 resize-y py-3')}
            data-testid="application-message"
          />
          <button type="submit" className={mainBtn} disabled={busy || !text.trim()}>
            <Send aria-hidden /> Send
          </button>
        </form>
      )}
    </div>
  );
}

/** What was written, with the questions as they were asked then. */
export function Answers({ a }: { a: JobApplication }) {
  const link = (k: string) => k === 'linkedin' || k === 'portfolio' || k === 'website';
  const rows: { k: string; label: string; v: string }[] = [
    ...(a.basics
      ? (Object.keys(APPLY_BASICS) as ApplyBasic[])
          .filter((k) => k !== 'name')
          .map((k) => ({ k, label: APPLY_BASICS[k], v: a.basics![k] }))
      : []),
    ...(Object.keys(JOB_ASK_FIELDS) as JobAskField[])
      .filter((k) => a.answers[k])
      .map((k) => ({
        k,
        label: JOB_ASK_FIELDS[k],
        v: k === 'joining' ? dayText(a.answers[k]!) : a.answers[k]!,
      })),
    ...a.questions
      .filter((q) => q.answer)
      .map((q) => ({
        k: q.id,
        label: q.text,
        v: q.answer === 'yes' ? 'Yes' : q.answer === 'no' ? 'No' : q.answer,
      })),
  ];
  return (
    <>
      {a.note ? (
        <p className="whitespace-pre-wrap break-words text-[15px] text-text">
          <TextWithSigns text={a.note} />
        </p>
      ) : null}
      {rows.length ? (
        <dl className="grid gap-x-6 gap-y-3.5 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.k} className={cn('min-w-0', r.v.length > 60 && 'sm:col-span-2')}>
              <dt className="text-[13.5px] text-text-muted">{r.label}</dt>
              <dd className="whitespace-pre-wrap break-words text-[15px] font-semibold text-text">
                {link(r.k) ? (
                  <a
                    href={/^https?:/i.test(r.v) ? r.v : `https://${r.v}`}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="underline underline-offset-4"
                  >
                    {r.v}
                  </a>
                ) : (
                  r.v
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );
}
