'use client';
import * as React from 'react';
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  Search,
  StickyNote,
  UsersRound,
  X,
} from 'lucide-react';
import {
  ANSWER_STATUS,
  APPLICATION_STATUS,
  APPLICATION_TAGS_MAX,
  type ApplicantPage,
  type ApplicationStatus,
  type JobApplication,
  type MyJobs,
} from '@sampledge/contracts';
import { Avatar, Button, Skeleton, StateView, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { jobsChanged, sinceText, useJobsApi, useJobsChanged, useJobsData } from '@/lib/jobs';
import { ConfirmDialog } from '../games/confirm-dialog';
import { useProfileViewer } from '../profile/profile-viewer';
import { Answers, InterviewBox, Messages, useApplicationAct } from './application';
import { BackButton } from './job-view';
import {
  Line,
  Nothing,
  PageHead,
  PickOne,
  StatusPill,
  Tags,
  card,
  field,
  mainBtn,
  sideBtn,
  wire,
} from './looks';

const TABS: { id: string; label: string; of: ApplicationStatus[] }[] = [
  { id: 'all', label: 'All', of: [] },
  { id: 'new', label: 'New', of: ['new'] },
  { id: 'review', label: 'In review', of: ['viewed', 'review'] },
  { id: 'shortlisted', label: 'Shortlisted', of: ['shortlisted', 'assessment'] },
  { id: 'interview', label: 'Interview', of: ['interview', 'interviewed'] },
  { id: 'selected', label: 'Selected', of: ['selected'] },
  { id: 'rejected', label: 'Not selected', of: ['rejected'] },
];
const pick =
  'min-h-11 min-w-0 max-w-full cursor-pointer rounded-full border border-border bg-surface px-4 text-[14.5px] text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const about = (a: JobApplication) =>
  [a.answers.title, a.answers.experience, a.basics?.place].filter(Boolean).slice(0, 2).join(', ') ||
  `@${a.person.handle}`;

/** Who applied: the list on the left, one person on the right; on a phone one after the other. */
export function Applicants({
  jobId,
  open,
  onJob,
  onOpen,
  onMyJobs,
}: {
  /** null: for all of one's jobs. */
  jobId: string | null;
  /** The application that is looked at. */
  open: string | null;
  onJob: (jobId: string | null) => void;
  onOpen: (applicationId: string | null) => void;
  onMyJobs: () => void;
}) {
  const { call } = useJobsApi();
  const { toast } = useToast();
  const jobs = useJobsData<MyJobs>('/mine').data?.posted;
  const [tab, setTab] = React.useState('all');
  const [text, setText] = React.useState('');
  const [q, setQ] = React.useState('');
  const [tag, setTag] = React.useState('');
  const [sort, setSort] = React.useState('newest');
  const [page, setPage] = React.useState(1);
  const [chosen, setChosen] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [many, setMany] = React.useState<(typeof ANSWER_STATUS)[number] | null>(null);
  React.useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(id);
  }, [text]);
  React.useEffect(() => {
    setPage(1);
    setChosen([]);
  }, [q, tab, tag, sort, jobId]);
  const p = new URLSearchParams({ sort, page: String(page) });
  if (jobId) p.set('jobId', jobId);
  if (q) p.set('q', q);
  if (tag) p.set('tag', tag);
  const of = TABS.find((t) => t.id === tab)!.of;
  if (of.length) p.set('status', of.join(','));
  const { data: fresh, error, reload } = useJobsData<ApplicantPage>(`/applications?${p}`);
  // The old page stays until the next one is here.
  const kept = React.useRef<ApplicantPage | null>(null);
  if (fresh) kept.current = fresh;
  const data = fresh ?? kept.current;
  useJobsChanged(() => void reload());
  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  const nothing = data && !total && !q && !tag && tab === 'all';

  const setAll = async (status: (typeof ANSWER_STATUS)[number]) => {
    setBusy(true);
    try {
      const r = await call<{ changed: number }>('PATCH', '/applications', { status, ids: chosen });
      toast({
        title: `${r.changed === 1 ? '1 person' : `${r.changed} people`}: ${APPLICATION_STATUS[status].toLowerCase()}`,
        tone: 'success',
      });
      setChosen([]);
      jobsChanged();
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="applicants">
      <div className={cn('flex min-w-0 flex-col gap-4', open && '@max-[900px]/jb:hidden')}>
        <PageHead title="Applicants" text="Only you see what they wrote.">
          {jobs?.length ? (
            <select
              aria-label="Job"
              value={jobId ?? ''}
              onChange={(e) => onJob(e.target.value || null)}
              className={cn(pick, 'max-w-[320px] font-semibold')}
              data-testid="applicants-job"
            >
              <option value="">All your jobs</option>
              {jobs.map((j) => (
                <option key={j.jobId} value={j.jobId}>
                  {j.title} ({j.applicants})
                </option>
              ))}
            </select>
          ) : null}
        </PageHead>
        {nothing ? null : (
          <>
            <div
              role="group"
              aria-label="Where they stand"
              className="-mx-1 flex gap-2 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {TABS.map((t) => {
                const n = !data ? null : t.of.length ? t.of.reduce((s, k) => s + (data.counts[k] ?? 0), 0) : total; // prettier-ignore
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={tab === t.id}
                    onClick={() => setTab(t.id)}
                    className={cn(
                      'min-h-10 shrink-0 rounded-full border px-4 text-[14.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      tab === t.id
                        ? 'jb-main border-transparent font-semibold'
                        : 'border-border bg-surface font-medium text-text hover:border-[var(--jm)]',
                    )}
                  >
                    {t.label} {n ?? ''}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="relative min-w-0 flex-1 basis-56">
                <Search
                  className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-text-muted"
                  aria-hidden
                />
                <input
                  type="search"
                  value={text}
                  maxLength={80}
                  onChange={(e) => setText(e.target.value)}
                  aria-label="Search applicants"
                  placeholder="Name"
                  className={cn(field, 'min-h-11 rounded-full ps-11')}
                />
              </label>
              {data?.tags.length ? (
                <select
                  aria-label="Tag"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  className={pick}
                >
                  <option value="">Every tag</option>
                  {data.tags.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              ) : null}
              <select
                aria-label="Order"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className={pick}
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="updated">Last changed</option>
                <option value="name">Name</option>
              </select>
            </div>
          </>
        )}
        {chosen.length ? (
          <div
            className={cn(card, 'jb-drop flex flex-wrap items-center gap-2 p-3')}
            data-testid="applicants-many"
          >
            <p className="px-2 text-[15px] font-bold text-text">{chosen.length} chosen</p>
            {(['review', 'shortlisted'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={sideBtn}
                disabled={busy}
                onClick={() => void setAll(s)}
              >
                {APPLICATION_STATUS[s]}
              </button>
            ))}
            <button
              type="button"
              className={sideBtn}
              disabled={busy}
              onClick={() => setMany('rejected')}
            >
              Not selected
            </button>
            <button
              type="button"
              aria-label="Choose nobody"
              className="ms-auto grid size-11 place-items-center rounded-full text-text-muted hover:bg-surface-sunken"
              onClick={() => setChosen([])}
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
      {error && !data ? (
        <StateView
          state="error"
          title="This could not load"
          description={error}
          action={<Button onClick={() => void reload()}>Try again</Button>}
        />
      ) : !data ? (
        <Skeleton className="h-72 rounded-3xl" />
      ) : nothing ? (
        <Nothing
          icon={UsersRound}
          title="Nobody applied yet"
          text="Share your job, and the first applications come here."
        >
          <button type="button" className={mainBtn} onClick={onMyJobs}>
            My jobs
          </button>
        </Nothing>
      ) : (
        <div className="grid min-w-0 items-start gap-4 @min-[900px]/jb:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
          <div className={cn('min-w-0', open && '@max-[900px]/jb:hidden')}>
            {data.items.length ? (
              <ul className="flex flex-col gap-2.5">
                {data.items.map((a, i) => (
                  <li
                    key={a.applicationId}
                    style={{ '--n': i } as React.CSSProperties}
                    data-testid="applicant"
                    className={cn(
                      'jb-card jb-up relative flex min-w-0 items-center gap-1 rounded-[20px] border pe-3',
                      open === a.applicationId
                        ? 'border-[var(--jm)] bg-[color-mix(in_srgb,var(--jm)_6%,var(--sc-color-surface))]'
                        : 'border-border bg-surface hover:border-[var(--jm)]',
                    )}
                  >
                    <label className="grid size-12 shrink-0 cursor-pointer place-items-center">
                      <input
                        type="checkbox"
                        aria-label={`Choose ${a.basics?.name ?? a.person.displayName}`}
                        checked={chosen.includes(a.applicationId)}
                        disabled={a.status === 'withdrawn'}
                        onChange={(e) =>
                          setChosen((c) =>
                            e.target.checked
                              ? [...c, a.applicationId]
                              : c.filter((x) => x !== a.applicationId),
                          )
                        }
                        className="size-5 accent-[var(--jm)]"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => onOpen(a.applicationId)}
                      aria-current={open === a.applicationId || undefined}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Avatar
                        name={a.person.displayName}
                        src={a.person.avatarUrl ? toApiUrl(a.person.avatarUrl) : null}
                        profile={false}
                        userId={a.person.userId}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="min-w-0 flex-1 basis-24 break-words text-[15.5px] font-bold leading-tight text-text">
                            {a.basics?.name ?? a.person.displayName}
                          </span>
                          <StatusPill status={a.status} />
                        </span>
                        <span className="mt-0.5 block break-words text-[14px] leading-snug text-text-muted">
                          {about(a)}
                        </span>
                        {jobId ? null : (
                          <span className="block truncate text-[14px] text-text-muted">
                            {a.job.title}
                          </span>
                        )}
                        {a.tags?.length ? (
                          <span className="mt-1.5 flex flex-wrap gap-1">
                            {a.tags.map((t) => (
                              <span
                                key={t}
                                className="max-w-full truncate rounded-full bg-surface-sunken px-2.5 py-0.5 text-[13px] font-medium text-text"
                              >
                                {t}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-1 py-8 text-center text-[16px] text-text-muted">Nobody here.</p>
            )}
            {data.pages > 1 ? (
              <nav aria-label="Pages" className="mt-3 flex items-center justify-center gap-3">
                <button
                  type="button"
                  aria-label="Page before"
                  className={cn(sideBtn, 'w-11 px-0')}
                  disabled={page < 2}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft className="rtl:rotate-180" aria-hidden />
                </button>
                <span className="text-[14.5px] text-text">
                  {page} of {data.pages}
                </span>
                <button
                  type="button"
                  aria-label="Next page"
                  className={cn(sideBtn, 'w-11 px-0')}
                  disabled={page >= data.pages}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight className="rtl:rotate-180" aria-hidden />
                </button>
              </nav>
            ) : null}
          </div>
          {open ? (
            <div className="flex min-w-0 flex-col gap-3" key={open}>
              <div className="@min-[900px]/jb:hidden">
                <BackButton onClick={() => onOpen(null)} label="All applicants" />
              </div>
              <ApplicantDetail id={open} />
            </div>
          ) : (
            <div
              className={cn(
                card,
                'hidden place-items-center gap-2 border-dashed px-5 py-20 text-center text-[16px] text-text-muted @min-[900px]/jb:grid',
              )}
            >
              Choose somebody to read what they wrote.
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        open={!!many}
        title={`Tell ${chosen.length === 1 ? '1 person' : `${chosen.length} people`} no?`}
        description="They see “Not selected” in their applications."
        confirm="Not selected"
        tone="danger"
        onClose={() => setMany(null)}
        onConfirm={async () => {
          await setAll(many!);
          setMany(null);
        }}
      />
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
function ApplicantDetail({ id }: { id: string }) {
  const { data: a, setData, error } = useJobsData<JobApplication>(`/applications/${id}`);
  const { openProfile } = useProfileViewer();
  const { run, busy } = useApplicationAct(setData);
  const [invite, setInvite] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [no, setNo] = React.useState(false);
  // Reading it is what makes it "seen", so the list and the numbers look again.
  const read = !!a;
  React.useEffect(() => {
    if (read) jobsChanged();
  }, [read]);
  if (error && !a)
    return <StateView state="empty" title="This application is gone" description={error} />;
  if (!a) return <Skeleton className="h-96 rounded-3xl" />;
  const title = 'font-display text-[18px] font-extrabold text-[color:var(--jm-ink)]';
  const part = 'flex flex-col gap-3 border-t border-border pt-5';
  const name = a.basics?.name ?? a.person.displayName;
  const set = (status: string) =>
    run('PATCH', id, { status }, APPLICATION_STATUS[status as ApplicationStatus]);
  const over = a.status === 'withdrawn';
  return (
    <article
      className={cn(card, 'jb-side flex min-w-0 flex-col gap-5 p-4 sm:p-6')}
      data-testid="applicant-detail"
    >
      <header className="flex min-w-0 flex-wrap items-center gap-3">
        <Avatar
          name={a.person.displayName}
          src={a.person.avatarUrl ? toApiUrl(a.person.avatarUrl) : null}
          size="lg"
          profile={false}
          userId={a.person.userId}
        />
        <div className="min-w-0 flex-1 basis-40">
          <h3 className="break-words font-display text-[22px] font-black leading-tight text-text">
            {name}
          </h3>
          <p className="break-words text-[14.5px] text-text-muted">
            {a.job.title}, {sinceText(a.at).toLowerCase()}, {a.ref}
          </p>
        </div>
        <StatusPill status={a.status} />
      </header>
      {over ? (
        <p className="text-[15px] text-text-muted">
          {name} took this application back, so the answers are deleted.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {a.status === 'shortlisted' ? null : (
            <button
              type="button"
              className={mainBtn}
              disabled={busy}
              onClick={() => void set('shortlisted')}
              data-testid="applicant-shortlist"
            >
              <Check aria-hidden /> Shortlist
            </button>
          )}
          <button
            type="button"
            className={sideBtn}
            aria-expanded={invite}
            onClick={() => setInvite(!invite)}
            data-testid="applicant-invite"
          >
            <CalendarPlus aria-hidden /> Plan an interview
          </button>
          <select
            aria-label="Where this application stands"
            value={(ANSWER_STATUS as readonly string[]).includes(a.status) ? a.status : ''}
            disabled={busy}
            onChange={(e) =>
              e.target.value === 'rejected' ? setNo(true) : void set(e.target.value)
            }
            className={cn(pick, 'font-semibold')}
            data-testid="applicant-status"
          >
            <option value="" disabled>
              Move to…
            </option>
            {ANSWER_STATUS.map((s) => (
              <option key={s} value={s}>
                {APPLICATION_STATUS[s]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-[color:var(--jm-ink)] hover:underline"
            onClick={() => openProfile(a.person.userId)}
          >
            Profile
          </button>
        </div>
      )}
      {invite && !over ? (
        <Invite
          busy={busy}
          onSend={async (body) => {
            if (await run('POST', `${id}/interviews`, body, 'The invitation is sent'))
              setInvite(false);
          }}
        />
      ) : null}
      {a.interviews.length ? <InterviewBox a={a} onChange={setData} /> : null}
      {over ? null : (
        <section className={part}>
          <h4 className={title}>What they wrote</h4>
          <Answers a={a} />
        </section>
      )}
      <section className={part}>
        <h4 className={title}>Messages</h4>
        <Messages a={a} onChange={setData} />
      </section>
      <section className={part}>
        <h4 className={cn(title, 'flex items-center gap-2')}>
          <Lock className="size-[18px]" aria-hidden /> Only for you
        </h4>
        <Line id="tags" label="Tags">
          <Tags
            id="tags"
            value={a.tags ?? []}
            max={APPLICATION_TAGS_MAX}
            placeholder="Second round"
            onChange={(tags) => void run('PUT', `${id}/tags`, { tags })}
          />
        </Line>
        {a.notes?.length ? (
          <ul className="flex flex-col gap-2">
            {a.notes.map((n) => (
              <li
                key={n.noteId}
                className="flex items-start gap-3 rounded-[18px] bg-warning/10 px-4 py-3"
              >
                <StickyNote className="mt-0.5 size-[18px] shrink-0 text-warning" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block whitespace-pre-wrap break-words text-[15px] text-text">
                    {n.text}
                  </span>
                  <span className="text-[13.5px] text-text-muted">{sinceText(n.at)}</span>
                </span>
                <button
                  type="button"
                  aria-label="Delete this note"
                  className="grid size-9 shrink-0 place-items-center rounded-full text-text-muted hover:text-danger"
                  onClick={() => void run('DELETE', `${id}/notes/${n.noteId}`)}
                >
                  <X className="size-[18px]" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run('POST', `${id}/notes`, { text: note.trim() }).then((ok) => ok && setNote(''));
          }}
        >
          <input
            value={note}
            maxLength={1000}
            aria-label="Private note"
            placeholder={`A note about ${name}; they never see it`}
            onChange={(e) => setNote(e.target.value)}
            className={cn(field, 'flex-1 basis-52')}
            data-testid="applicant-note"
          />
          <button type="submit" className={sideBtn} disabled={busy || !note.trim()}>
            Add note
          </button>
        </form>
      </section>
      <ConfirmDialog
        open={no}
        title={`Tell ${name} no?`}
        description="They see “Not selected” in their applications."
        confirm="Not selected"
        tone="danger"
        onClose={() => setNo(false)}
        onConfirm={async () => {
          await set('rejected');
          setNo(false);
        }}
      />
    </article>
  );
}

function Invite({
  busy,
  onSend,
}: {
  busy: boolean;
  onSend: (body: { at: string; minutes: number; place: string; note: string }) => Promise<void>;
}) {
  const now = new Date();
  const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const [f, setF] = React.useState({
    day: day(new Date(+now + 2 * 86_400_000)),
    time: '11:00',
    minutes: '30',
    place: '',
    note: '',
  });
  const [bad, setBad] = React.useState<Record<string, string>>({});
  return (
    <form
      noValidate
      className="jb-drop grid gap-4 rounded-[22px] bg-[color-mix(in_srgb,var(--jm)_6%,transparent)] p-4 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        const at = new Date(`${f.day}T${f.time}`);
        const wrong: Record<string, string> = {};
        if (Number.isNaN(+at) || +at <= Date.now()) wrong.day = 'Choose a time to come';
        if (f.place.trim().length < 2) wrong.place = 'Say where or how';
        setBad(wrong);
        if (!Object.keys(wrong).length)
          void onSend({
            at: at.toISOString(),
            minutes: Number(f.minutes),
            place: f.place.trim(),
            note: f.note.trim(),
          });
      }}
    >
      <Line id="iv-day" label="Day" needed error={bad.day}>
        <input
          {...wire('iv-day', bad.day)}
          type="date"
          min={day(now)}
          value={f.day}
          onChange={(e) => setF({ ...f, day: e.target.value })}
          className={field}
        />
      </Line>
      <Line id="iv-time" label="Time" needed>
        <input
          {...wire('iv-time')}
          type="time"
          value={f.time}
          onChange={(e) => setF({ ...f, time: e.target.value })}
          className={field}
        />
      </Line>
      <Line id="iv-minutes" label="How long">
        <PickOne
          {...wire('iv-minutes')}
          from={{
            '15': '15 minutes',
            '30': '30 minutes',
            '45': '45 minutes',
            '60': '1 hour',
            '90': '1½ hours',
          }}
          value={f.minutes}
          empty={null}
          onChange={(minutes) => setF({ ...f, minutes })}
        />
      </Line>
      <div className="min-w-0 sm:col-span-3">
        <Line id="iv-place" label="Where or how" needed error={bad.place}>
          <input
            {...wire('iv-place', bad.place)}
            maxLength={200}
            placeholder="At our office in Baner, or on the phone"
            value={f.place}
            onChange={(e) => setF({ ...f, place: e.target.value })}
            className={field}
          />
        </Line>
      </div>
      <div className="min-w-0 sm:col-span-3">
        <Line id="iv-note" label="Anything to prepare">
          <textarea
            {...wire('iv-note')}
            rows={2}
            maxLength={1000}
            value={f.note}
            onChange={(e) => setF({ ...f, note: e.target.value })}
            className={cn(field, 'resize-y py-3')}
          />
        </Line>
      </div>
      <button
        type="submit"
        className={cn(mainBtn, 'sm:col-span-3 sm:justify-self-end')}
        disabled={busy}
        data-testid="invite-send"
      >
        Send invitation
      </button>
    </form>
  );
}
