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
  Link2,
  MapPin,
  Mic,
  Paperclip,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  BOOKING_FILE_MAX_BYTES,
  BOOKING_FILE_TYPES,
  MAX_BOOKING_FILES,
  MAX_BOOKING_PARTICIPANTS,
  type BookingConfirmation,
  type BookingFileTicket,
  type BookingFormat,
  type BookingQuestionKey,
  type BookingSlotsResponse,
  type ManagedBooking,
  type PublicBookingPage,
} from '@sampledge/contracts';
import { Avatar, Button, Field, Input, StateView, Textarea, cn } from '@sampledge/ui';
import { Wordmark } from '@/components/brand';
import { ApiFailure, apiRequest } from '@/lib/api';
import { API_URL, toApiUrl } from '@/lib/config';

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

/**
 * A day's times from its first to its last free time, at the slots' own step: the ones in
 * between that aren't free show as unavailable (never why).
 */
function grid(list: Slot[]): (Slot & { free: boolean })[] {
  if (list.length < 2) return list.map((s) => ({ ...s, free: true }));
  const starts = list.map((s) => Date.parse(s.startsAt));
  let step = Infinity;
  for (let i = 1; i < starts.length; i++) step = Math.min(step, starts[i]! - starts[i - 1]!);
  const len = Date.parse(list[0]!.endsAt) - starts[0]!;
  const free = new Set(starts);
  const out: (Slot & { free: boolean })[] = [];
  for (let t = starts[0]!; t <= starts[starts.length - 1]! && out.length < 200; t += step)
    out.push({
      startsAt: new Date(t).toISOString(),
      endsAt: new Date(t + len).toISOString(),
      free: free.has(t),
    });
  return out;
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
          <div
            className="mt-2 flex gap-2 overflow-x-auto pb-1 scroll-fade-x"
            role="listbox"
            aria-label="Days"
          >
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
            {grid(byDay.get(activeDay)!).map((s) =>
              s.free ? (
                <button
                  key={s.startsAt}
                  aria-pressed={picked?.startsAt === s.startsAt}
                  onClick={() => onPick(s)}
                  style={picked?.startsAt === s.startsAt ? on : undefined}
                  className={cn(
                    'rounded-md border px-2 py-2 text-label transition-colors',
                    picked?.startsAt !== s.startsAt &&
                      'border-border bg-surface text-text hover:border-accent',
                  )}
                >
                  {time.format(new Date(s.startsAt))}
                </button>
              ) : (
                <span
                  key={s.startsAt}
                  aria-disabled
                  title="Unavailable"
                  className="rounded-md border border-dashed border-border px-2 py-2 text-center text-label text-text-subtle line-through opacity-60"
                >
                  {time.format(new Date(s.startsAt))}
                  <span className="sr-only"> unavailable</span>
                </span>
              ),
            )}
          </div>
          <p className="mt-2 flex items-center gap-3 text-meta text-text-subtle">
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-sm" style={{ background: color }} /> Available
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-sm border border-dashed border-text-subtle" />{' '}
              Unavailable
            </span>
          </p>
        </div>
      ) : null}
    </div>
  );
}

const FORMAT_LINE: Record<BookingFormat, string> = {
  video: 'SampConnect video meeting in your browser, no account needed',
  audio: 'Audio call in your browser, no account needed',
  in_person: 'In person',
  external: 'Online meeting (link in your invite)',
};
const FormatIcon = ({ f }: { f: BookingFormat }) =>
  f === 'audio' ? (
    <Mic className="size-4 text-text-subtle" />
  ) : f === 'in_person' ? (
    <MapPin className="size-4 text-text-subtle" />
  ) : f === 'external' ? (
    <Link2 className="size-4 text-text-subtle" />
  ) : (
    <Video className="size-4 text-text-subtle" />
  );
const kb = (n: number) =>
  n < 1024 * 1024 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;

type Form = {
  name: string;
  email: string;
  title: string;
  agenda: string;
  description: string;
  company: string;
  phone: string;
  purpose: string;
  notes: string;
  website: string;
};
const EMPTY: Form = {
  name: '',
  email: '',
  title: '',
  agenda: '',
  description: '',
  company: '',
  phone: '',
  purpose: '',
  notes: '',
  website: '',
};
const VALID_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The public booking page (`/book/<slug>` or a personal `/book/<handle>`): the host's card and
 * meeting types, a length, a day, a free time (busy times greyed out, never explained), then the
 * client's details, colleagues and documents. Times are shown in the visitor's own time zone.
 * Free times refresh every 30 seconds and right before booking, so a time someone else just took
 * disappears.
 */
export function PublicBooking({ slug }: { slug: string }) {
  const [root, setRoot] = React.useState<PublicBookingPage | null>(null);
  const [page, setPage] = React.useState<PublicBookingPage | null>(null);
  const [missing, setMissing] = React.useState(false);
  const [duration, setDuration] = React.useState<number | null>(null);
  const [picked, setPicked] = React.useState<Slot | null>(null);
  const [form, setForm] = React.useState<Form>(EMPTY);
  const [people, setPeople] = React.useState<{ name: string; email: string }[]>([]);
  const [files, setFiles] = React.useState<BookingFileTicket[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<BookingConfirmation | null>(null);

  React.useEffect(() => {
    apiRequest<PublicBookingPage>('GET', `/v1/book/${encodeURIComponent(slug)}`)
      .then((p) => {
        setRoot(p);
        setPage(p);
        setDuration(p.durationMinutes);
      })
      .catch((e) => {
        if (e instanceof ApiFailure && e.status === 404) setMissing(true);
        else setError((e as Error).message);
      });
  }, [slug]);

  /** A personal link: switching meeting type loads that type's own page. */
  const chooseType = async (typeSlug: string) => {
    if (typeSlug === page?.slug) return;
    setPicked(null);
    setFiles([]);
    setError(null);
    try {
      const p = await apiRequest<PublicBookingPage>(
        'GET',
        `/v1/book/${encodeURIComponent(typeSlug)}`,
      );
      setPage({ ...p, personal: root?.personal });
      setDuration(p.durationMinutes);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const active = page?.slug ?? slug;
  const base = `/v1/book/${encodeURIComponent(active)}`;
  const lengths = page
    ? [...new Set([page.durationMinutes, ...(page.durationOptions ?? [])])].sort((a, b) => a - b)
    : [];
  const { slots, reload } = useSlots(
    page && !done ? active : null,
    page?.closesAt ?? null,
    duration !== page?.durationMinutes ? duration : null,
  );

  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const asks = (k: BookingQuestionKey) => (page?.questions ?? []).find((q) => q.key === k);

  const attach = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    setError(null);
    try {
      for (const f of [...list].slice(0, MAX_BOOKING_FILES - files.length)) {
        if (f.size > BOOKING_FILE_MAX_BYTES) throw new Error(`${f.name} is larger than 10 MB`);
        const res = await fetch(`${API_URL}${base}/files`, {
          method: 'POST',
          headers: {
            'content-type': f.type || 'application/octet-stream',
            'x-file-name': encodeURIComponent(f.name),
          },
          body: f,
        });
        const body = (await res.json().catch(() => null)) as
          BookingFileTicket | { error?: { message?: string } } | null;
        if (!res.ok)
          throw new Error(
            (body as { error?: { message?: string } })?.error?.message ?? 'Upload failed',
          );
        setFiles((x) => [...x, body as BookingFileTicket]);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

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
          title: form.title,
          agenda: form.agenda,
          description: form.description,
          notes: form.notes,
          phone: form.phone,
          company: form.company,
          purpose: form.purpose,
          participants: people
            .filter((x) => x.name.trim() || x.email.trim())
            .map((x) => ({
              name: x.name.trim() || x.email.trim().split('@')[0],
              email: x.email.trim(),
            })),
          fileIds: files.map((f) => f.fileId),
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
          <StateView
            state="error"
            title="Couldn’t load this page"
            description={error}
            action={
              <Button size="sm" variant="secondary" onClick={() => void reload()}>
                Try again
              </Button>
            }
          />
        ) : (
          <StateView state="loading" title="Loading…" />
        )}
      </Shell>
    );

  const color = page.color ?? '#7C3AED';
  const questions = page.questions ?? [];
  const format: BookingFormat = page.format ?? page.media;
  const personal = root?.personal;
  const host = page.hosts[0];
  const validEmail = VALID_EMAIL.test(form.email.trim());
  const textKeys = ['title', 'agenda', 'description', 'company', 'phone', 'purpose'] as const;
  const missingRequired = questions.some(
    (q) =>
      q.required &&
      ((textKeys as readonly string[]).includes(q.key)
        ? !form[q.key as (typeof textKeys)[number]].trim()
        : q.key === 'participants'
          ? !people.some((x) => VALID_EMAIL.test(x.email.trim()))
          : q.key === 'attachments'
            ? !files.length
            : false),
  );
  const badPeople = people.some((x) => x.email.trim() && !VALID_EMAIL.test(x.email.trim()));
  const logo = img(page.organizationLogoUrl);
  const label = (k: BookingQuestionKey, text: string) =>
    `${text}${asks(k)?.required ? '' : ' (optional)'}`;

  return (
    <Shell color={color}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section
          className="overflow-hidden rounded-2xl border border-border bg-surface/80 shadow-sm backdrop-blur lg:sticky lg:top-6 lg:self-start"
          data-testid="booking-info"
        >
          <div
            className="h-24"
            style={{ background: `linear-gradient(135deg, ${color}, ${color}aa 55%, #0ea5e9cc)` }}
          />
          <div className="-mt-12 p-6 pt-0">
            {personal && host ? (
              <div data-testid="booking-profile">
                <Avatar
                  name={host.name}
                  src={img(host.avatarUrl)}
                  size="lg"
                  className="rounded-full ring-4 ring-surface [&>span:first-child]:!size-24 [&>span:first-child]:!text-h2"
                />
                <h1 className="mt-3 font-display text-h2 text-text">{host.name}</h1>
                {host.title || host.headline ? (
                  <p className="text-label font-normal text-text-muted">
                    {[host.title, host.headline].filter(Boolean).join(' · ')}
                  </p>
                ) : null}
                <p className="mt-1 flex items-center gap-1.5 text-meta text-text-subtle">
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} alt="" className="h-4 w-auto max-w-[96px] object-contain" />
                  ) : (
                    <Building2 className="size-3.5" />
                  )}
                  {page.organizationName}
                </p>
                {personal.intro ? (
                  <p className="mt-3 whitespace-pre-wrap text-label font-normal text-text-muted">
                    {personal.intro}
                  </p>
                ) : null}
              </div>
            ) : (
              <>
                <div className="flex items-end gap-3">
                  {page.hosts.map((h) => (
                    <Avatar
                      key={h.name}
                      name={h.name}
                      src={img(h.avatarUrl)}
                      size="lg"
                      className="rounded-full ring-4 ring-surface"
                    />
                  ))}
                </div>
                <p className="mt-3 text-label text-text">
                  {page.hosts.map((h) => h.name).join(', ')}
                </p>
                <p className="flex items-center gap-1.5 text-meta uppercase tracking-wide text-text-subtle">
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} alt="" className="h-4 w-auto max-w-[96px] object-contain" />
                  ) : (
                    <Building2 className="size-3.5" />
                  )}
                  {page.organizationName}
                </p>
              </>
            )}

            {personal && personal.types.length > 1 ? (
              <div className="mt-5">
                <h2 className="text-label text-text">Choose a meeting</h2>
                <ul className="mt-2 space-y-2" role="radiogroup" aria-label="Meeting types">
                  {personal.types.map((t) => {
                    const sel = t.slug === page.slug;
                    return (
                      <li key={t.slug}>
                        <button
                          role="radio"
                          aria-checked={sel}
                          onClick={() => void chooseType(t.slug)}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
                            sel ? 'bg-surface-raised' : 'border-border hover:border-accent',
                          )}
                          style={sel ? { borderColor: t.color } : undefined}
                        >
                          <span className="h-8 w-1 rounded-full" style={{ background: t.color }} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-label text-text">{t.title}</span>
                            <span className="block truncate text-meta text-text-subtle">
                              {t.durationOptions.map(durationLabel).join(' · ')} ·{' '}
                              {FORMAT_SHORT[t.format]}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            <div className="mt-5">
              {page.categoryLabel ? (
                <span
                  className="inline-block rounded-full px-2.5 py-0.5 text-meta"
                  style={{ background: `${color}22`, color }}
                >
                  {page.categoryLabel}
                </span>
              ) : null}
              {personal ? (
                <h2 className="mt-2 font-display text-h3 text-text">{page.title}</h2>
              ) : (
                <h1 className="mt-2 font-display text-h2 text-text">{page.title}</h1>
              )}
              {page.description ? (
                <p className="mt-2 whitespace-pre-wrap text-label font-normal text-text-muted">
                  {page.description}
                </p>
              ) : null}
            </div>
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
              <div className="flex items-start gap-2">
                <FormatIcon f={format} />
                <dt className="sr-only">How</dt>
                <dd>
                  {FORMAT_LINE[format]}
                  {format === 'in_person' && page.location ? `: ${page.location}` : ''}
                </dd>
              </div>
              {format !== 'in_person' && page.location ? (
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
            {page.instructions ? (
              <p
                className="mt-4 whitespace-pre-wrap rounded-xl px-3 py-2.5 text-meta text-text-muted"
                style={{ background: `${color}12` }}
              >
                {page.instructions}
              </p>
            ) : null}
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
                <strong className="text-text">{done.title}</strong>
                <br />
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
                  ? `We emailed a calendar invite with your join link to ${form.email.trim()}${people.some((x) => x.email.trim()) ? ' and to each colleague you added' : ''}.`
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
              {page.nextAvailable && slots && slots.length ? (
                <p
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-label"
                  style={{ background: `${color}14`, color }}
                  data-testid="next-available"
                >
                  <Sparkles className="size-4" /> Next available:{' '}
                  {longDay.format(new Date(slots[0]!.startsAt))},{' '}
                  {time.format(new Date(slots[0]!.startsAt))}
                </p>
              ) : null}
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
                    <Field label="Full name" htmlFor="bk-name">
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
                    {asks('company') ? (
                      <Field label={label('company', 'Company name')} htmlFor="bk-company">
                        <Input
                          id="bk-company"
                          autoComplete="organization"
                          maxLength={120}
                          value={form.company}
                          onChange={(e) => set('company', e.target.value)}
                        />
                      </Field>
                    ) : null}
                    {asks('phone') ? (
                      <Field label={label('phone', 'Phone number')} htmlFor="bk-phone">
                        <Input
                          id="bk-phone"
                          type="tel"
                          autoComplete="tel"
                          maxLength={40}
                          value={form.phone}
                          onChange={(e) => set('phone', e.target.value)}
                        />
                      </Field>
                    ) : null}
                  </div>
                  {asks('title') ? (
                    <Field label={label('title', 'Meeting title')} htmlFor="bk-title">
                      <Input
                        id="bk-title"
                        maxLength={120}
                        value={form.title}
                        placeholder="e.g. Quarterly review"
                        onChange={(e) => set('title', e.target.value)}
                      />
                    </Field>
                  ) : null}
                  {(
                    [
                      ['agenda', 'Meeting agenda', 2000, 2],
                      ['description', 'Meeting description', 4000, 2],
                      ['purpose', 'Meeting objectives', 1000, 2],
                    ] as const
                  )
                    .filter(([k]) => asks(k))
                    .map(([k, text, max, rows]) => (
                      <Field key={k} label={label(k, text)} htmlFor={`bk-${k}`}>
                        <Textarea
                          id={`bk-${k}`}
                          rows={rows}
                          maxLength={max}
                          value={form[k]}
                          onChange={(e) => set(k, e.target.value)}
                        />
                      </Field>
                    ))}
                  {asks('participants') ? (
                    <fieldset className="space-y-2" data-testid="booking-people">
                      <legend className="text-label text-text">
                        {label('participants', 'Invite colleagues')}
                      </legend>
                      <p className="text-meta text-text-subtle">
                        Each person gets their own invitation and join link by email.
                      </p>
                      {people.map((x, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <Input
                            aria-label={`Colleague ${i + 1} name`}
                            placeholder="Name"
                            maxLength={80}
                            value={x.name}
                            onChange={(e) =>
                              setPeople((l) =>
                                l.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)),
                              )
                            }
                          />
                          <Input
                            aria-label={`Colleague ${i + 1} email`}
                            placeholder="Email"
                            type="email"
                            value={x.email}
                            onChange={(e) =>
                              setPeople((l) =>
                                l.map((y, j) => (j === i ? { ...y, email: e.target.value } : y)),
                              )
                            }
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove colleague ${i + 1}`}
                            onClick={() => setPeople((l) => l.filter((_, j) => j !== i))}
                          >
                            <X />
                          </Button>
                        </div>
                      ))}
                      {people.length < MAX_BOOKING_PARTICIPANTS ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setPeople((l) => [...l, { name: '', email: '' }])}
                        >
                          <UserPlus /> Add a colleague
                        </Button>
                      ) : null}
                    </fieldset>
                  ) : null}
                  {asks('attachments') ? (
                    <div className="space-y-2">
                      <p className="text-label text-text">{label('attachments', 'Documents')}</p>
                      {files.map((f) => (
                        <div
                          key={f.fileId}
                          className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-meta"
                        >
                          <Paperclip className="size-3.5 text-text-subtle" />
                          <span className="min-w-0 flex-1 truncate text-text">{f.fileName}</span>
                          <span className="text-text-subtle">{kb(f.sizeBytes)}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${f.fileName}`}
                            onClick={() => setFiles((l) => l.filter((y) => y.fileId !== f.fileId))}
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      ))}
                      {files.length < MAX_BOOKING_FILES ? (
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-meta text-text-muted hover:border-accent">
                          <Paperclip className="size-3.5" />
                          {uploading
                            ? 'Uploading…'
                            : 'Attach a document (PDF, Word, Excel, PowerPoint, image; 10 MB)'}
                          <input
                            type="file"
                            className="sr-only"
                            multiple
                            accept={Object.keys(BOOKING_FILE_TYPES).join(',')}
                            onChange={(e) => {
                              void attach(e.target.files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      ) : null}
                    </div>
                  ) : null}
                  <Field label="Additional comments (optional)" htmlFor="bk-notes">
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
                    disabled={
                      !form.name.trim() || !validEmail || missingRequired || badPeople || uploading
                    }
                    style={{ background: color }}
                  >
                    <CalendarCheck />{' '}
                    {page.requireConfirmation ? 'Request this time' : 'Confirm booking'}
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

const FORMAT_SHORT: Record<BookingFormat, string> = {
  video: 'Video',
  audio: 'Audio',
  in_person: 'In person',
  external: 'Online',
};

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
          <StateView
            state="error"
            title="Couldn’t load your booking"
            description={error}
            action={
              <Button size="sm" variant="secondary" onClick={() => void reload()}>
                Try again
              </Button>
            }
          />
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
          <Wordmark animated />
          <span className="flex items-center gap-1.5 text-meta text-text-subtle">
            <ShieldCheck className="size-3.5" /> No account needed
          </span>
        </header>
        {children}
      </div>
    </main>
  );
}
