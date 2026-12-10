'use client';
import * as React from 'react';
import {
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  Clock,
  Globe,
  Hourglass,
  MapPin,
  Mic,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import type {
  BookingConfirmation,
  BookingSlotsResponse,
  ManagedBooking,
  PublicBookingPage,
} from '@sampledge/contracts';
import { Avatar, Button, Field, Input, StateView, Textarea, cn } from '@sampledge/ui';
import { Wordmark } from '@/components/brand';
import { ApiFailure, apiRequest } from '@/lib/api';
import { toApiUrl } from '@/lib/config';

const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dayNum = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const longDay = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const img = (p: string | null | undefined) => {
  if (!p) return null;
  try {
    return toApiUrl(p);
  } catch {
    return null;
  }
};
/** Same wall clock as the visitor right now (Asia/Calcutta and Asia/Kolkata are one zone). */
const sameClock = (tz: string) => {
  try {
    const f = (timeZone?: string) =>
      new Intl.DateTimeFormat('en-GB', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(),
      );
    return f(tz) === f();
  } catch {
    return false;
  }
};
const durationLabel = (m: number) =>
  m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;

type Slot = BookingSlotsResponse['slots'][number];

/** Free times of a booking link, refreshed every 30 seconds. */
function useSlots(slug: string | null, closesAt: string | null, duration: number | null) {
  const [slots, setSlots] = React.useState<Slot[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    if (!slug || !closesAt) return [];
    const base = `/v1/book/${encodeURIComponent(slug)}/slots`;
    const from = new Date();
    const out: Slot[] = [];
    // Up to four 14-day pages (the page's own horizon is at most 90 days).
    for (let i = 0; i < 7; i++) {
      const a = new Date(from.getTime() + i * 14 * 86_400_000);
      const b = new Date(a.getTime() + 14 * 86_400_000);
      const r = await apiRequest<BookingSlotsResponse>(
        'GET',
        `${base}?from=${encodeURIComponent(a.toISOString())}&to=${encodeURIComponent(b.toISOString())}${duration ? `&duration=${duration}` : ''}`,
      );
      out.push(...r.slots);
      if (b.toISOString() > closesAt) break;
    }
    setSlots(out);
    return out;
  }, [slug, closesAt, duration]);
  React.useEffect(() => {
    if (!slug || !closesAt) return;
    setSlots(null);
    void load().catch((e) => setError((e as Error).message));
    const t = setInterval(() => void load().catch(() => undefined), 30_000);
    return () => clearInterval(t);
  }, [slug, closesAt, load]);
  return { slots, error, reload: load };
}

/** Day strip plus the free times of the chosen day. */
function SlotPicker({
  slots,
  picked,
  onPick,
  color,
}: {
  slots: Slot[] | null;
  picked: Slot | null;
  onPick: (s: Slot | null) => void;
  color: string;
}) {
  const [day, setDay] = React.useState<string | null>(null);
  const byDay = React.useMemo(() => {
    const m = new Map<string, Slot[]>();
    for (const s of slots ?? []) {
      const k = dayKey(new Date(s.startsAt));
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return m;
  }, [slots]);
  const days = [...byDay.keys()];
  const activeDay = day && byDay.has(day) ? day : (days[0] ?? null);
  React.useEffect(() => {
    if (picked && slots && !slots.some((s) => s.startsAt === picked.startsAt)) onPick(null);
  }, [slots, picked, onPick]);
  const on = { background: color, borderColor: color, color: '#fff' };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-label text-text">Pick a day</h2>
        {slots === null ? (
          <p className="mt-2 text-meta text-text-subtle">Finding free times…</p>
        ) : days.length === 0 ? (
          <p className="mt-2 text-meta text-text-subtle">
            No free times right now. Please check back later.
          </p>
        ) : (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1" role="listbox" aria-label="Days">
            {days.map((k) => {
              const list = byDay.get(k)!;
              const d = new Date(list[0]!.startsAt);
              const sel = k === activeDay;
              return (
                <button
                  key={k}
                  role="option"
                  aria-selected={sel}
                  onClick={() => {
                    setDay(k);
                    onPick(null);
                  }}
                  style={sel ? on : undefined}
                  className={cn(
                    'flex min-w-[4.5rem] shrink-0 flex-col items-center rounded-xl border px-3 py-2 transition-colors',
                    !sel && 'border-border bg-surface text-text hover:border-accent',
                  )}
                >
                  <span className="text-meta uppercase">{weekday.format(d)}</span>
                  <span className="text-label">{dayNum.format(d)}</span>
                  <span className={cn('text-[10px]', sel ? 'opacity-90' : 'text-text-subtle')}>
                    {list.length} free
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {activeDay ? (
        <div>
          <h2 className="text-label text-text">
            {longDay.format(new Date(byDay.get(activeDay)![0]!.startsAt))}
          </h2>
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="booking-times">
            {byDay.get(activeDay)!.map((s) => {
              const sel = picked?.startsAt === s.startsAt;
              return (
                <button
                  key={s.startsAt}
                  aria-pressed={sel}
                  onClick={() => onPick(s)}
                  style={sel ? on : undefined}
                  className={cn(
                    'rounded-md border px-2 py-2 text-label transition-colors',
                    !sel && 'border-border bg-surface text-text hover:border-accent',
                  )}
                >
                  {time.format(new Date(s.startsAt))}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const QUESTION_LABEL = {
  company: 'Company',
  phone: 'Phone number',
  purpose: 'What would you like to discuss?',
} as const;

/**
 * The public booking page (`/book/<slug>`): the host's card, a length, a day, a free time, then
 * the client's details. Times are shown in the visitor's own time zone. Free times refresh every
 * 30 seconds and right before booking, so a time someone else just took disappears.
 */
export function PublicBooking({ slug }: { slug: string }) {
  const base = `/v1/book/${encodeURIComponent(slug)}`;
  const [page, setPage] = React.useState<PublicBookingPage | null>(null);
  const [missing, setMissing] = React.useState(false);
  const [duration, setDuration] = React.useState<number | null>(null);
  const [picked, setPicked] = React.useState<Slot | null>(null);
  const [form, setForm] = React.useState({
    name: '',
    email: '',
    notes: '',
    phone: '',
    company: '',
    purpose: '',
    website: '',
  });
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<BookingConfirmation | null>(null);

  React.useEffect(() => {
    apiRequest<PublicBookingPage>('GET', base)
      .then((p) => {
        setPage(p);
        setDuration(p.durationMinutes);
      })
      .catch((e) => {
        if (e instanceof ApiFailure && e.status === 404) setMissing(true);
        else setError((e as Error).message);
      });
  }, [base]);

  const lengths = page
    ? [...new Set([page.durationMinutes, ...(page.durationOptions ?? [])])].sort((a, b) => a - b)
    : [];
  const { slots, reload } = useSlots(
    page && !done ? slug : null,
    page?.closesAt ?? null,
    duration !== page?.durationMinutes ? duration : null,
  );

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const book = async () => {
    if (!picked || !page) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiRequest<BookingConfirmation>('POST', base, {
        body: {
          startsAt: picked.startsAt,
          name: form.name.trim(),
          email: form.email.trim(),
          notes: form.notes,
          phone: form.phone,
          company: form.company,
          purpose: form.purpose,
          website: form.website,
          ...(duration && duration !== page.durationMinutes ? { durationMinutes: duration } : {}),
          timeZone: LOCAL_TZ,
        },
      });
      setDone(r);
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiFailure && e.status === 409) {
        setPicked(null);
        void reload();
      }
    } finally {
      setBusy(false);
    }
  };

  if (missing)
    return (
      <Shell>
        <StateView
          state="empty"
          title="This booking page isn’t available"
          description="The link may be wrong, or the page was turned off. Ask the person who shared it for a new link."
        />
      </Shell>
    );
  if (!page)
    return (
      <Shell>
        {error ? (
          <StateView state="error" title="Couldn’t load this page" description={error} />
        ) : (
          <StateView state="loading" title="Loading…" />
        )}
      </Shell>
    );

  const color = page.color ?? '#6366F1';
  const questions = page.questions ?? [];
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
  const missingRequired = questions.some((q) => q.required && !form[q.key].trim());
  const logo = img(page.organizationLogoUrl);

  return (
    <Shell color={color}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section
          className="overflow-hidden rounded-2xl border border-border bg-surface/80 shadow-sm backdrop-blur"
          data-testid="booking-info"
        >
          <div className="h-2" style={{ background: color }} />
          <div className="p-6">
            <div className="flex items-center gap-2">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" className="h-6 w-auto max-w-[120px] object-contain" />
              ) : (
                <Building2 className="size-4 text-text-subtle" />
              )}
              <p className="text-meta uppercase tracking-wide text-text-subtle">
                {page.organizationName}
              </p>
            </div>
            <ul className="mt-5 space-y-3">
              {page.hosts.map((h) => (
                <li key={h.name} className="flex items-center gap-3">
                  <Avatar name={h.name} src={img(h.avatarUrl)} size="lg" />
                  <div className="min-w-0">
                    <p className="text-label text-text">{h.name}</p>
                    {h.headline || h.title ? (
                      <p className="truncate text-meta text-text-muted">{h.headline ?? h.title}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
            {page.categoryLabel ? (
              <span
                className="mt-5 inline-block rounded-full px-2.5 py-0.5 text-meta"
                style={{ background: `${color}22`, color }}
              >
                {page.categoryLabel}
              </span>
            ) : null}
            <h1 className="mt-2 font-display text-h2 text-text">{page.title}</h1>
            {page.description ? (
              <p className="mt-2 whitespace-pre-wrap text-label font-normal text-text-muted">
                {page.description}
              </p>
            ) : null}
            <dl className="mt-5 space-y-2.5 text-label font-normal text-text-muted">
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-text-subtle" />
                <dt className="sr-only">Length</dt>
                <dd>{lengths.map(durationLabel).join(' · ')}</dd>
              </div>
              {page.hosts.length > 1 ? (
                <div className="flex items-start gap-2">
                  <Users className="mt-0.5 size-4 text-text-subtle" />
                  <dt className="sr-only">With</dt>
                  <dd>
                    {page.mode === 'all'
                      ? `With ${page.hosts.map((h) => h.name).join(', ')}`
                      : `With one of ${page.hosts.map((h) => h.name).join(', ')}`}
                  </dd>
                </div>
              ) : null}
              <div className="flex items-center gap-2">
                {page.media === 'video' ? (
                  <Video className="size-4 text-text-subtle" />
                ) : (
                  <Mic className="size-4 text-text-subtle" />
                )}
                <dt className="sr-only">How</dt>
                <dd>
                  {page.media === 'video' ? 'Video' : 'Audio'} call in your browser, no account
                  needed
                </dd>
              </div>
              {page.location ? (
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 size-4 text-text-subtle" />
                  <dt className="sr-only">Where</dt>
                  <dd>{page.location}</dd>
                </div>
              ) : null}
              <div className="flex items-start gap-2">
                <Globe className="mt-0.5 size-4 text-text-subtle" />
                <dt className="sr-only">Time zone</dt>
                <dd>
                  Times shown in your time zone ({LOCAL_TZ})
                  {page.hostTimeZone && !sameClock(page.hostTimeZone) ? (
                    <span className="block text-meta text-text-subtle">
                      Host works in {page.hostTimeZone}
                    </span>
                  ) : null}
                </dd>
              </div>
              {page.requireConfirmation ? (
                <div className="flex items-center gap-2">
                  <Hourglass className="size-4 text-text-subtle" />
                  <dt className="sr-only">Confirmation</dt>
                  <dd>The host confirms each booking</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </section>

        <section
          className="rounded-2xl border border-border bg-surface/80 p-6 shadow-sm backdrop-blur"
          aria-label="Pick a time"
        >
          {done ? (
            <div className="space-y-4" data-testid="booking-done">
              <span
                className="flex size-12 items-center justify-center rounded-full"
                style={{ background: `${color}22`, color }}
              >
                {done.pending ? (
                  <Hourglass className="size-6" />
                ) : (
                  <CalendarCheck className="size-6" />
                )}
              </span>
              <h2 className="font-display text-h3 text-text">
                {done.pending ? 'Request sent' : 'You’re booked'}
              </h2>
              <p className="text-label font-normal text-text-muted">
                {longDay.format(new Date(done.startsAt))} · {time.format(new Date(done.startsAt))} –{' '}
                {time.format(new Date(done.endsAt))} with {done.hostNames.join(', ')}.
              </p>
              {done.pending ? (
                <p className="text-label font-normal text-text-muted">
                  The time is held for you. You’ll get an email once the host confirms it.
                </p>
              ) : null}
              <p className="text-label font-normal text-text-muted">
                {done.emailed
                  ? `We emailed a calendar invite with your join link to ${form.email.trim()}.`
                  : 'Keep this page’s links: you’ll use them to join the call or change it.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <a href={done.joinUrl}>
                  <Button>
                    <CalendarClock /> Open your meeting page
                  </Button>
                </a>
                {done.manageUrl ? (
                  <a href={done.manageUrl}>
                    <Button variant="secondary">Reschedule or cancel</Button>
                  </a>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {lengths.length > 1 ? (
                <div>
                  <h2 className="text-label text-text">How long?</h2>
                  <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Length">
                    {lengths.map((d) => {
                      const sel = d === duration;
                      return (
                        <button
                          key={d}
                          role="radio"
                          aria-checked={sel}
                          onClick={() => {
                            setDuration(d);
                            setPicked(null);
                          }}
                          style={
                            sel
                              ? { background: color, borderColor: color, color: '#fff' }
                              : undefined
                          }
                          className={cn(
                            'rounded-full border px-4 py-1.5 text-label transition-colors',
                            !sel && 'border-border bg-surface text-text hover:border-accent',
                          )}
                        >
                          {durationLabel(d)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <SlotPicker slots={slots} picked={picked} onPick={setPicked} color={color} />

              {picked ? (
                <form
                  className="space-y-3 border-t border-border pt-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void book();
                  }}
                >
                  <p className="text-label text-text">
                    {longDay.format(new Date(picked.startsAt))} ·{' '}
                    {time.format(new Date(picked.startsAt))} –{' '}
                    {time.format(new Date(picked.endsAt))}
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Your name" htmlFor="bk-name">
                      <Input
                        id="bk-name"
                        value={form.name}
                        maxLength={80}
                        autoComplete="name"
                        onChange={(e) => set('name', e.target.value)}
                      />
                    </Field>
                    <Field label="Email" htmlFor="bk-email">
                      <Input
                        id="bk-email"
                        type="email"
                        autoComplete="email"
                        value={form.email}
                        onChange={(e) => set('email', e.target.value)}
                      />
                    </Field>
                    {questions
                      .filter((q) => q.key !== 'purpose')
                      .map((q) => (
                        <Field
                          key={q.key}
                          label={`${QUESTION_LABEL[q.key]}${q.required ? '' : ' (optional)'}`}
                          htmlFor={`bk-${q.key}`}
                        >
                          <Input
                            id={`bk-${q.key}`}
                            type={q.key === 'phone' ? 'tel' : 'text'}
                            autoComplete={q.key === 'phone' ? 'tel' : 'organization'}
                            maxLength={q.key === 'phone' ? 40 : 120}
                            value={form[q.key]}
                            onChange={(e) => set(q.key, e.target.value)}
                          />
                        </Field>
                      ))}
                  </div>
                  {questions
                    .filter((q) => q.key === 'purpose')
                    .map((q) => (
                      <Field
                        key={q.key}
                        label={`${QUESTION_LABEL.purpose}${q.required ? '' : ' (optional)'}`}
                        htmlFor="bk-purpose"
                      >
                        <Textarea
                          id="bk-purpose"
                          rows={2}
                          maxLength={1000}
                          value={form.purpose}
                          onChange={(e) => set('purpose', e.target.value)}
                        />
                      </Field>
                    ))}
                  <Field
                    label="Anything else to share before the call? (optional)"
                    htmlFor="bk-notes"
                  >
                    <Textarea
                      id="bk-notes"
                      rows={2}
                      maxLength={1000}
                      value={form.notes}
                      onChange={(e) => set('notes', e.target.value)}
                    />
                  </Field>
                  {/* Anti-spam: hidden from people, bots fill it in. */}
                  <div aria-hidden className="absolute -left-[9999px] size-px overflow-hidden">
                    <label htmlFor="bk-website">Website</label>
                    <input
                      id="bk-website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={form.website}
                      onChange={(e) => set('website', e.target.value)}
                    />
                  </div>
                  <Button
                    type="submit"
                    loading={busy}
                    disabled={!form.name.trim() || !validEmail || missingRequired}
                    style={{ background: color }}
                  >
                    <CalendarCheck />{' '}
                    {page.requireConfirmation ? 'Request this time' : 'Book this time'}
                  </Button>
                </form>
              ) : null}
              {error ? <p className="text-meta text-danger">{error}</p> : null}
            </div>
          )}
        </section>
      </div>
    </Shell>
  );
}

/**
 * `/book/manage/<token>`: the client moves or cancels their booking, within the notice the host
 * set. The token is the client's own guest token (from their confirmation and invite email).
 */
export function ManageBooking({ token }: { token: string }) {
  const base = `/v1/book/manage/${encodeURIComponent(token)}`;
  const [b, setB] = React.useState<ManagedBooking | null>(null);
  const [missing, setMissing] = React.useState(false);
  const [mode, setMode] = React.useState<'view' | 'move' | 'cancel'>('view');
  const [picked, setPicked] = React.useState<Slot | null>(null);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    apiRequest<ManagedBooking>('GET', base)
      .then(setB)
      .catch((e) => {
        if (e instanceof ApiFailure && e.status === 404) setMissing(true);
        else setError((e as Error).message);
      });
  }, [base]);
  const closesAt = React.useMemo(() => new Date(Date.now() + 90 * 86_400_000).toISOString(), []);
  const { slots, reload } = useSlots(
    mode === 'move' && b?.slug ? b.slug : null,
    closesAt,
    b?.durationMinutes ?? null,
  );

  const act = async (path: 'cancel' | 'reschedule', body: object, done: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await apiRequest<ManagedBooking>('POST', `${base}/${path}`, { body });
      setB(r);
      setMode('view');
      setPicked(null);
      setNotice(done);
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiFailure && e.status === 409) void reload();
    } finally {
      setBusy(false);
    }
  };

  if (missing)
    return (
      <Shell>
        <StateView
          state="empty"
          title="We couldn’t find this booking"
          description="The link may be wrong or out of date. Contact the person you booked with."
        />
      </Shell>
    );
  if (!b)
    return (
      <Shell>
        {error ? (
          <StateView state="error" title="Couldn’t load your booking" description={error} />
        ) : (
          <StateView state="loading" title="Loading…" />
        )}
      </Shell>
    );

  const cancelled = b.status === 'cancelled';
  return (
    <Shell>
      <section
        className="mx-auto w-full max-w-2xl rounded-2xl border border-border bg-surface/80 p-6 shadow-sm backdrop-blur"
        data-testid="manage-booking"
      >
        <p className="text-meta uppercase tracking-wide text-text-subtle">Your booking</p>
        <h1 className="mt-1 font-display text-h2 text-text">{b.title}</h1>
        <p className={cn('mt-2 text-label', cancelled ? 'text-danger line-through' : 'text-text')}>
          {longDay.format(new Date(b.startsAt))} · {time.format(new Date(b.startsAt))} –{' '}
          {time.format(new Date(b.endsAt))}
        </p>
        <p className="text-meta text-text-muted">
          With {b.hostNames.join(', ')} · your time zone ({LOCAL_TZ})
        </p>
        {cancelled ? (
          <p className="mt-3 flex items-center gap-2 text-label text-danger">
            <CalendarX className="size-4" /> This booking is cancelled.
          </p>
        ) : null}
        {notice ? <p className="mt-3 text-label text-success">{notice}</p> : null}

        {mode === 'view' && !cancelled ? (
          <div className="mt-5 flex flex-wrap gap-2">
            <a href={b.joinUrl}>
              <Button>
                <CalendarClock /> Open meeting page
              </Button>
            </a>
            <Button
              variant="secondary"
              disabled={!b.canReschedule}
              onClick={() => {
                setNotice(null);
                setMode('move');
              }}
            >
              Reschedule
            </Button>
            <Button
              variant="ghost"
              className="text-danger hover:bg-danger/10 hover:text-danger"
              disabled={!b.canCancel}
              onClick={() => {
                setNotice(null);
                setMode('cancel');
              }}
            >
              Cancel booking
            </Button>
          </div>
        ) : null}
        {mode === 'view' && !cancelled && b.reason ? (
          <p className="mt-2 text-meta text-text-subtle">{b.reason}</p>
        ) : null}

        {mode === 'move' ? (
          <div className="mt-5 space-y-4 border-t border-border pt-4">
            <SlotPicker slots={slots} picked={picked} onPick={setPicked} color="#6366F1" />
            <div className="flex gap-2">
              <Button
                disabled={!picked}
                loading={busy}
                onClick={() =>
                  picked &&
                  void act(
                    'reschedule',
                    { startsAt: picked.startsAt },
                    'Moved. The host has been told.',
                  )
                }
              >
                Move to this time
              </Button>
              <Button variant="ghost" onClick={() => setMode('view')}>
                Back
              </Button>
            </div>
          </div>
        ) : null}

        {mode === 'cancel' ? (
          <div className="mt-5 space-y-3 border-t border-border pt-4">
            <Field label="Reason (optional, shared with the host)" htmlFor="mb-reason">
              <Textarea
                id="mb-reason"
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            <div className="flex gap-2">
              <Button
                variant="danger"
                loading={busy}
                onClick={() => void act('cancel', { reason }, 'Cancelled. The host has been told.')}
              >
                Cancel booking
              </Button>
              <Button variant="ghost" onClick={() => setMode('view')}>
                Keep it
              </Button>
            </div>
          </div>
        ) : null}
        {error ? <p className="mt-3 text-meta text-danger">{error}</p> : null}
      </section>
    </Shell>
  );
}

function Shell({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <main className="sc-noise relative min-h-dvh overflow-hidden">
      <div
        className="pointer-events-none absolute -left-40 -top-40 size-[520px] rounded-full bg-accent/15 blur-[120px]"
        style={color ? { background: `${color}26` } : undefined}
      />
      <div className="pointer-events-none absolute -bottom-48 right-[-120px] size-[480px] rounded-full bg-accent-2/15 blur-[120px]" />
      <div className="relative mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
        <header className="flex items-center justify-between">
          <Wordmark />
          <span className="flex items-center gap-1.5 text-meta text-text-subtle">
            <ShieldCheck className="size-3.5" /> No account needed
          </span>
        </header>
        {children}
      </div>
    </main>
  );
}
