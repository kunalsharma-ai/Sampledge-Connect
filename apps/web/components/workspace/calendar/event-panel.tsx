'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  History,
  Link2,
  Mail,
  MapPin,
  Paperclip,
  MessagesSquare,
  Pencil,
  Phone,
  RefreshCw,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import {
  CALENDAR_SOURCE_LABELS,
  SYNC_STATE_LABELS,
  type CalendarCategory,
  type BookingFileInfo,
  type CalendarHistoryItem,
  type CalendarState,
  type Conversation,
  type Meeting,
} from '@sampledge/contracts';
import { Avatar, Button, Textarea, cn, PersonLink, LogoLoader } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useCalls } from '@/lib/calls';
import type { DirectoryEntry } from '@/lib/engine';
import {
  CALENDAR_STATUS_LABELS,
  STATUS_STYLE,
  calendarStatus,
  useCalendarApi,
} from '@/lib/calendar';
import { useMeetingsApi } from '@/lib/meetings';
import { MeetingDetails } from '../meetings';
import { MeetingGuestLinkCard, useMeetingGuestLink } from '../meeting-guest-link';
import { nameOf } from '../helpers';
import { colorOf, fmtTime } from './views';

const dateFmt = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.error.message : 'Something went wrong. Try again.';

export function EventPanel({
  meeting: m,
  me,
  directory,
  conversation,
  categories,
  online,
  onClose,
  onChanged,
  onEdit,
  onFollowUp,
  onOpenConversation,
}: {
  meeting: Meeting;
  me: string;
  directory: Map<string, DirectoryEntry>;
  conversation: Conversation | undefined;
  categories: CalendarCategory[];
  online: boolean;
  onClose: () => void;
  onChanged: (m: Meeting) => void;
  onEdit: (m: Meeting) => void;
  onFollowUp: (m: Meeting) => void;
  onOpenConversation: (id: string) => void;
}) {
  const reduce = useReducedMotion();
  const api = useCalendarApi();
  const meetingsApi = useMeetingsApi();
  const calls = useCalls();
  const [people, setPeople] = React.useState(false);
  const [notes, setNotes] = React.useState(m.calendar?.notes ?? '');
  const [outcome, setOutcome] = React.useState(m.calendar?.outcome ?? '');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [history, setHistory] = React.useState<CalendarHistoryItem[] | null>(null);
  const [files, setFiles] = React.useState<BookingFileInfo[]>([]);
  React.useEffect(() => {
    if (m.calendar?.source !== 'booking') return setFiles([]);
    void api.files(m.meetingId).then(setFiles, () => setFiles([]));
  }, [api, m.meetingId, m.calendar?.source]);
  const c = m.calendar;
  const organizer = m.organizerId === me;
  const status = calendarStatus(m);
  const color = colorOf(m, categories);
  const category = categories.find((x) => x.id === (c?.category ?? 'general'));
  const live = calls.live.get(m.conversationId);
  const now = Date.now();
  const joinable =
    m.status === 'scheduled' &&
    Date.parse(m.startsAt) - 15 * 60_000 <= now &&
    now < Date.parse(m.endsAt);
  const ended = Date.parse(m.endsAt) < now;
  const clientEmail = c?.client?.email || m.guests?.[0]?.email || '';

  React.useEffect(() => {
    setNotes(m.calendar?.notes ?? '');
    setOutcome(m.calendar?.outcome ?? '');
  }, [m.meetingId, m.calendar?.notes, m.calendar?.outcome]);
  React.useEffect(() => {
    if (!clientEmail || !online) return setHistory([]);
    let live = true;
    void api.history(clientEmail, m.meetingId).then(
      (h) => live && setHistory(h),
      () => live && setHistory([]),
    );
    return () => {
      live = false;
    };
  }, [api, clientEmail, m.meetingId, online]);

  const run = async (fn: () => Promise<Meeting | unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'meetingId' in r) onChanged(r as Meeting);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const setState = (state: CalendarState | null) =>
    run(() => api.updateEvent(m.meetingId, { state }));
  // The link to send people outside the organization: the meeting's guest link (never a
  // client's personal link or the in-app address, which outsiders can't open).
  const { link: guestLink } = useMeetingGuestLink(m);
  const link = guestLink?.enabled ? guestLink.url : null;

  if (people)
    return (
      <div className="relative flex">
        <button
          onClick={() => setPeople(false)}
          className="absolute left-3 top-3 z-10 flex items-center gap-1 rounded-full bg-surface px-2 py-1 text-meta text-text-muted shadow hover:text-text"
        >
          <ArrowLeft className="size-3.5" /> Calendar details
        </button>
        <MeetingDetails
          meeting={m}
          me={me}
          directory={directory}
          conversation={conversation}
          online={online}
          onClose={onClose}
          onChanged={onChanged}
          onOpenConversation={onOpenConversation}
        />
      </div>
    );

  return (
    <motion.aside
      initial={reduce ? false : { opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }}
      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
      className="flex w-full shrink-0 flex-col overflow-y-auto border-l border-border bg-surface/70 backdrop-blur-xl md:w-[400px] [&>*]:shrink-0"
      aria-label="Meeting details"
      data-testid="event-panel"
    >
      <div
        className="relative overflow-hidden border-b border-border p-5"
        style={{ background: `linear-gradient(135deg, ${color}2e, transparent 70%)` }}
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="mb-1 flex flex-wrap items-center gap-2 text-meta">
              <span
                className="rounded-full px-2 py-0.5 font-semibold text-white"
                style={{ background: color }}
              >
                {category?.label ?? 'Meeting'}
              </span>
              <span
                className={cn(
                  'flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium ring-1',
                  STATUS_STYLE[status].text,
                  STATUS_STYLE[status].ring,
                )}
              >
                <span className={cn('size-1.5 rounded-full', STATUS_STYLE[status].dot)} />
                {CALENDAR_STATUS_LABELS[status]}
              </span>
            </p>
            <h2
              className={cn(
                'font-display text-h3 text-text',
                status === 'cancelled' && 'line-through',
              )}
            >
              {m.title}
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-label font-normal text-text-muted">
              <Clock className="size-3.5" /> {dateFmt.format(new Date(m.startsAt))}
            </p>
            <p className="ml-5 text-meta text-text-subtle">
              {fmtTime(m.startsAt)} – {fmtTime(m.endsAt)} ·{' '}
              {Math.round((Date.parse(m.endsAt) - Date.parse(m.startsAt)) / 60_000)} min ·{' '}
              {m.timeZone}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-sm p-1 text-text-muted hover:bg-surface-raised hover:text-text"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="space-y-5 p-5">
        <div className="grid grid-cols-2 gap-2">
          <Button
            disabled={!joinable && !live}
            onClick={() =>
              live ? void calls.join(live.callId) : void calls.start(m.conversationId, m.media)
            }
          >
            <Video /> {live ? 'Join now' : 'Join meeting'}
          </Button>
          <Button variant="secondary" onClick={() => onOpenConversation(m.conversationId)}>
            <MessagesSquare /> Open chat
          </Button>
          {link ? (
            <Button
              variant="secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <CheckCircle2 /> : <Copy />} {copied ? 'Copied' : 'Copy guest link'}
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => setPeople(true)}>
            <Users /> People & RSVP
          </Button>
          {organizer && m.status === 'scheduled' ? (
            <>
              <Button variant="secondary" disabled={!online} onClick={() => onEdit(m)}>
                <Pencil /> Reschedule
              </Button>
              <Button
                variant="ghost"
                className="text-danger hover:text-danger"
                disabled={!online || busy}
                onClick={() => {
                  if (window.confirm(`Cancel “${m.title}”? Everyone invited is told.`))
                    void run(() => meetingsApi.cancel(m.meetingId));
                }}
              >
                <XCircle /> Cancel meeting
              </Button>
            </>
          ) : null}
        </div>

        {organizer ? <MeetingGuestLinkCard meeting={m} online={online} /> : null}

        {c?.client && (c.client.name || c.client.email || c.client.company) ? (
          <section className="min-w-0 rounded-xl border border-border bg-surface-sunken/60 p-4">
            <p className="mb-3 text-meta uppercase tracking-wide text-text-subtle">Client</p>
            <div className="flex items-center gap-3">
              <Avatar name={c.client.name || c.client.email || c.client.company} size="lg" />
              <div className="min-w-0">
                <p className="truncate text-label text-text">{c.client.name || c.client.email}</p>
                {c.client.company ? (
                  <p className="flex min-w-0 items-center gap-1 text-meta text-text-muted">
                    <Building2 className="size-3 shrink-0" />
                    <span className="truncate">{c.client.company}</span>
                  </p>
                ) : null}
              </div>
            </div>
            <div className="mt-3 space-y-1.5 text-meta">
              {c.client.email ? (
                <a
                  href={`mailto:${c.client.email}`}
                  className="flex min-w-0 items-start gap-2 text-text-muted hover:text-accent"
                >
                  <Mail className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{c.client.email}</span>
                </a>
              ) : null}
              {c.client.phone ? (
                <a
                  href={`tel:${c.client.phone.replace(/\s/g, '')}`}
                  className="flex min-w-0 items-start gap-2 text-text-muted hover:text-accent"
                >
                  <Phone className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{c.client.phone}</span>
                </a>
              ) : null}
              {c.location ? (
                <p className="flex min-w-0 items-start gap-2 text-text-muted">
                  <MapPin className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    {c.format === 'in_person' ? `In person: ${c.location}` : c.location}
                  </span>
                </p>
              ) : null}
              {c.format === 'external' && c.externalUrl ? (
                <a
                  href={c.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-w-0 items-start gap-2 text-text-muted hover:text-accent"
                >
                  <Link2 className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{c.externalUrl}</span>
                </a>
              ) : null}
              {files.map((f) => (
                <button
                  key={f.fileId}
                  onClick={() =>
                    void api.downloadFile(f).catch((e) => setErr((e as Error).message))
                  }
                  className="flex w-full items-center gap-2 text-left text-text-muted hover:text-accent"
                >
                  <Paperclip className="size-3.5 shrink-0" />
                  <span className="truncate">{f.fileName}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <section className="space-y-2 text-meta">
          <div className="flex items-center justify-between">
            <span className="text-text-subtle">Source</span>
            <span className="font-medium text-text">
              {CALENDAR_SOURCE_LABELS[c?.source ?? 'sampconnect']}
            </span>
          </div>
          {c?.sampforce?.mtgRef ? (
            <div className="flex items-center justify-between">
              <span className="text-text-subtle">SampForce reference</span>
              <span className="font-medium text-text">{c.sampforce.mtgRef}</span>
            </div>
          ) : null}
          {c && c.sync.state !== 'off' ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-subtle">SampForce sync</span>
              <span
                className={cn(
                  'flex items-center gap-1 font-medium',
                  c.sync.state === 'synced'
                    ? 'text-success'
                    : c.sync.state === 'pending'
                      ? 'text-warning'
                      : 'text-danger',
                )}
              >
                {SYNC_STATE_LABELS[c.sync.state]}
                {c.sync.at && c.sync.state === 'synced' ? ` · ${fmtTime(c.sync.at)}` : ''}
              </span>
            </div>
          ) : null}
          {c?.sync.error && c.sync.state !== 'synced' ? (
            <div className="rounded-md bg-danger/10 p-2 text-danger">
              {c.sync.error}
              <Button
                size="sm"
                variant="secondary"
                className="mt-2 w-full"
                disabled={busy}
                onClick={() => void run(() => api.retrySync(m.meetingId))}
              >
                <RefreshCw /> Retry sync
              </Button>
            </div>
          ) : null}
          {c?.sampforce?.url ? (
            <a
              href={c.sampforce.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 font-medium text-accent hover:underline"
            >
              <ExternalLink className="size-3.5" /> View CRM record
            </a>
          ) : null}
        </section>

        {organizer ? (
          <section>
            <p className="mb-2 text-meta uppercase tracking-wide text-text-subtle">Status</p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Meeting status">
              {(
                [
                  ['confirmed', 'Confirmed'],
                  ['tentative', 'Pending'],
                  ['completed', 'Completed'],
                  ['missed', 'Missed'],
                ] as const
              ).map(([v, label]) => {
                const on = (c?.state ?? 'confirmed') === v;
                return (
                  <button
                    key={v}
                    role="radio"
                    aria-checked={on}
                    disabled={busy || !online}
                    onClick={() => void setState(v)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-meta transition-colors',
                      on
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-border text-text-muted hover:border-accent hover:text-text',
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        <section className="space-y-2">
          <label
            htmlFor="ev-outcome"
            className="text-meta uppercase tracking-wide text-text-subtle"
          >
            Outcome
          </label>
          <Textarea
            id="ev-outcome"
            rows={2}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            placeholder={ended ? 'What was agreed?' : 'Fill in after the meeting'}
          />
          <label
            htmlFor="ev-notes"
            className="block pt-1 text-meta uppercase tracking-wide text-text-subtle"
          >
            Internal notes
          </label>
          <Textarea
            id="ev-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Only your team sees these. Never sent to clients or SampForce."
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={
                busy || !online || (notes === (c?.notes ?? '') && outcome === (c?.outcome ?? ''))
              }
              onClick={() => void run(() => api.updateEvent(m.meetingId, { notes, outcome }))}
            >
              Save notes
            </Button>
            <Button size="sm" variant="secondary" disabled={!online} onClick={() => onFollowUp(m)}>
              <CalendarPlus /> Schedule follow-up
            </Button>
          </div>
        </section>

        {m.agenda ? (
          <section>
            <p className="mb-1 text-meta uppercase tracking-wide text-text-subtle">
              Purpose & agenda
            </p>
            <p className="whitespace-pre-wrap text-body text-text-muted">{m.agenda}</p>
          </section>
        ) : null}

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-meta uppercase tracking-wide text-text-subtle">
            <History className="size-3.5" /> Previous meetings
          </p>
          {history === null ? (
            <LogoLoader label="Loading…" size="sm" row />
          ) : history.length === 0 ? (
            <p className="text-meta text-text-subtle">
              {clientEmail ? 'First meeting with this client.' : 'No client set.'}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {history.slice(0, 6).map((hst) => (
                <li key={hst.meetingId} className="flex items-center gap-2 text-meta">
                  <span
                    className={cn('size-1.5 shrink-0 rounded-full', STATUS_STYLE[hst.status].dot)}
                  />
                  <span className="w-24 shrink-0 text-text-subtle">
                    {new Date(hst.startsAt).toLocaleDateString()}
                  </span>
                  <span className="truncate text-text">{hst.title}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="text-meta text-text-subtle">
          Organized by{' '}
          {organizer ? (
            'you'
          ) : (
            <PersonLink userId={m.organizerId} name={nameOf(m.organizerId, directory)} />
          )}{' '}
          · {m.attendees.length} attendee{m.attendees.length === 1 ? '' : 's'}
          {m.guests?.length ? ` · ${m.guests.length} guest${m.guests.length === 1 ? '' : 's'}` : ''}
        </p>
        {link ? (
          <p className="flex items-center gap-1 truncate text-[11px] text-text-subtle">
            <Link2 className="size-3" /> {link}
          </p>
        ) : null}
        {err ? <p className="text-meta text-danger">{err}</p> : null}
      </div>
    </motion.aside>
  );
}
