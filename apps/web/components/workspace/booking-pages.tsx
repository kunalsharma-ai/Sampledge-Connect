'use client';
import * as React from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  BOOKING_FORMAT_LABELS,
  BOOKING_FORMATS,
  BOOKING_QUESTION_KEYS,
  BOOKING_QUESTION_LABELS,
  DEFAULT_BOOKING_QUESTIONS,
  DEFAULT_CALENDAR_CATEGORIES,
  type BookingFormat,
  type BookingPage,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Textarea,
  cn,
  PersonLink,
  LogoLoader,
} from '@sampledge/ui';
import { useEngineChange, type DirectoryEntry } from '@/lib/engine';
import { useMeetingsApi } from '@/lib/meetings';
import { PersonalLinkPanel } from './calendar/share-calendar';
import { avatarOf, avatarUrl, nameOf } from './helpers';

const select =
  'h-10 w-full rounded-md border border-border bg-surface-sunken px-2 text-body text-text';
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

interface Draft {
  bookingPageId?: string;
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
  hostIds: string[];
  mode: 'all' | 'any';
  bufferMinutes: number;
  minNoticeMinutes: number;
  horizonDays: number;
  enabled: boolean;
  category: string;
  durationOptions: number[];
  maxPerDay: number;
  questions: BookingPage['questions'];
  cancelNoticeMinutes: number;
  rescheduleNoticeMinutes: number;
  location: string;
  color: string;
  requireConfirmation: boolean;
  format: BookingFormat;
  externalUrl: string;
  maxPerWeek: number;
  instructions: string;
}

const QUESTION_LABEL = BOOKING_QUESTION_LABELS;
const ALL_QUESTIONS = BOOKING_QUESTION_KEYS;
const LENGTHS = [15, 20, 30, 45, 60, 90, 120];
const PAGE_COLOURS = [
  '#A74F21',
  '#189060',
  '#63AB89',
  '#14B8A6',
  '#22C55E',
  '#F59E0B',
  '#EF4444',
  '#EC4899',
  '#0B1D16',
];
const NOTICE = [
  [0, 'Any time'],
  [60, '1 h before'],
  [240, '4 h before'],
  [1440, '1 day before'],
  [2880, '2 days before'],
] as const;

const fromPage = (p: BookingPage): Draft => ({
  bookingPageId: p.bookingPageId,
  slug: p.slug,
  title: p.title,
  description: p.description,
  durationMinutes: p.durationMinutes,
  hostIds: p.hostIds,
  mode: p.mode,
  bufferMinutes: p.bufferMinutes,
  minNoticeMinutes: p.minNoticeMinutes,
  horizonDays: p.horizonDays,
  enabled: p.enabled,
  category: p.category ?? 'discovery',
  durationOptions: p.durationOptions ?? [],
  maxPerDay: p.maxPerDay ?? 0,
  questions: p.questions ?? [],
  cancelNoticeMinutes: p.cancelNoticeMinutes ?? 60,
  rescheduleNoticeMinutes: p.rescheduleNoticeMinutes ?? 60,
  location: p.location ?? '',
  color: p.color ?? '#A74F21',
  requireConfirmation: p.requireConfirmation ?? false,
  format: p.format ?? p.media,
  externalUrl: p.externalUrl ?? '',
  maxPerWeek: p.maxPerWeek ?? 0,
  instructions: p.instructions ?? '',
});

const shareText = (p: BookingPage) => `Pick a time that suits you for "${p.title}": ${p.url}`;

/**
 * Booking pages: public links where people outside the organization pick a time with you or
 * your team. Free times follow each host's working hours and meetings.
 */
export function BookingPagesDialog({
  open,
  onOpenChange,
  me,
  directory,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  me: string;
  directory: Map<string, DirectoryEntry>;
}) {
  const api = useMeetingsApi();
  const [pages, setPages] = React.useState<BookingPage[] | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [q, setQ] = React.useState('');

  const load = React.useCallback(
    () =>
      api
        .bookingPages()
        .then(setPages)
        .catch((e) => setError((e as Error).message)),
    [api],
  );
  React.useEffect(() => {
    if (!open) return;
    setDraft(null);
    setError(null);
    void load();
  }, [open, load]);
  // Changes by any host, on any device, arrive live (and everything refetches after a reconnect).
  useEngineChange(['meetings'], (e) => {
    if (!open) return;
    if (e.type === 'reconnected' || (e.type === 'meetings' && e.area === 'booking_pages'))
      void load();
  });

  const startNew = () =>
    setDraft({
      // Left empty: the server makes one from your name with a random tail nobody can guess.
      slug: '',
      title: 'Intro call',
      description: '',
      durationMinutes: 30,
      hostIds: [me],
      mode: 'any',
      bufferMinutes: 10,
      minNoticeMinutes: 240,
      horizonDays: 30,
      enabled: true,
      category: 'discovery',
      durationOptions: [],
      maxPerDay: 0,
      questions: DEFAULT_BOOKING_QUESTIONS,
      cancelNoticeMinutes: 60,
      rescheduleNoticeMinutes: 60,
      location: '',
      color: '#A74F21',
      requireConfirmation: false,
      format: 'video',
      externalUrl: '',
      maxPerWeek: 0,
      instructions: '',
    });

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const { bookingPageId, slug, ...rest } = draft;
      const body = {
        ...rest,
        durationOptions: rest.durationOptions.filter((d) => d !== rest.durationMinutes),
      };
      if (bookingPageId) await api.updateBookingPage(bookingPageId, { ...body, slug });
      else
        await api.createBookingPage({
          ...body,
          ...(slug ? { slug } : { slug: slugify(`${nameOf(me, directory)} ${rest.title}`) }),
          secureTail: true,
        });
      setDraft(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const people = [...directory.values()].filter(
    (u) =>
      u.status === 'active' &&
      !draft?.hostIds.includes(u.userId) &&
      (!q || u.displayName.toLowerCase().includes(q.toLowerCase())),
  );
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => (d ? { ...d, [k]: v } : d));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={
          draft
            ? draft.bookingPageId
              ? 'Edit meeting type'
              : 'New meeting type'
            : 'Share my calendar'
        }
        description="Share a link and people outside your organization pick a time when you, or your team, are free. They never see your meetings."
        className="w-[min(640px,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        {draft ? (
          <div className="space-y-4" data-testid="booking-editor">
            <Field label="Title" htmlFor="bp-title">
              <Input
                id="bp-title"
                value={draft.title}
                maxLength={120}
                onChange={(e) => set('title', e.target.value)}
              />
            </Field>
            <Field
              label={draft.bookingPageId ? 'Link' : 'Link name (optional)'}
              htmlFor="bp-slug"
              hint={
                draft.bookingPageId
                  ? undefined
                  : 'A random ending is added so nobody can guess your link.'
              }
            >
              <div className="flex items-center gap-1.5">
                <span className="shrink-0 text-meta text-text-subtle">…/book/</span>
                <Input
                  id="bp-slug"
                  value={draft.slug}
                  maxLength={60}
                  placeholder={slugify(`${nameOf(me, directory)} ${draft.title}`)}
                  onChange={(e) =>
                    set('slug', slugify(e.target.value) || e.target.value.toLowerCase())
                  }
                />
              </div>
            </Field>
            <Field label="Description (optional)" htmlFor="bp-desc">
              <Textarea
                id="bp-desc"
                rows={2}
                value={draft.description}
                onChange={(e) => set('description', e.target.value)}
              />
            </Field>

            <div>
              <label htmlFor="bp-hosts" className="text-label text-text">
                Hosts
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {draft.hostIds.map((id) => (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised py-0.5 pl-1 pr-2 text-meta text-text"
                  >
                    <Avatar
                      name={nameOf(id, directory)}
                      src={avatarOf(id, directory)}
                      size="xs"
                      userId={id}
                    />
                    {id === me ? 'You' : <PersonLink userId={id} name={nameOf(id, directory)} />}
                    {draft.hostIds.length > 1 ? (
                      <button
                        aria-label={`Remove ${nameOf(id, directory)}`}
                        onClick={() =>
                          set(
                            'hostIds',
                            draft.hostIds.filter((x) => x !== id),
                          )
                        }
                      >
                        <X className="size-3" />
                      </button>
                    ) : null}
                  </span>
                ))}
              </div>
              <Input
                id="bp-hosts"
                className="mt-2"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Add teammates by name"
              />
              {q ? (
                <ul className="mt-1 max-h-36 overflow-y-auto rounded-md border border-border bg-surface">
                  {people.slice(0, 6).map((u) => (
                    <li key={u.userId}>
                      <button
                        className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-surface-raised"
                        onClick={() => {
                          set('hostIds', [...draft.hostIds, u.userId]);
                          setQ('');
                        }}
                      >
                        <Avatar
                          name={u.displayName}
                          src={avatarUrl(u.avatarUrl)}
                          size="xs"
                          userId={u.userId}
                        />
                        <span className="text-label text-text">
                          <PersonLink userId={u.userId} name={u.displayName} />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Length" htmlFor="bp-dur">
                <select
                  id="bp-dur"
                  className={select}
                  value={draft.durationMinutes}
                  onChange={(e) => set('durationMinutes', Number(e.target.value))}
                >
                  {[15, 20, 30, 45, 60, 90].map((d) => (
                    <option key={d} value={d}>
                      {d} min
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Who attends" htmlFor="bp-mode">
                <select
                  id="bp-mode"
                  className={select}
                  value={draft.mode}
                  onChange={(e) => set('mode', e.target.value as Draft['mode'])}
                  disabled={draft.hostIds.length < 2}
                >
                  <option value="any">Any one free host</option>
                  <option value="all">All hosts</option>
                </select>
              </Field>
              <Field label="Gap between meetings" htmlFor="bp-buf">
                <select
                  id="bp-buf"
                  className={select}
                  value={draft.bufferMinutes}
                  onChange={(e) => set('bufferMinutes', Number(e.target.value))}
                >
                  {[0, 5, 10, 15, 30].map((d) => (
                    <option key={d} value={d}>
                      {d ? `${d} min` : 'None'}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Earliest booking" htmlFor="bp-notice">
                <select
                  id="bp-notice"
                  className={select}
                  value={draft.minNoticeMinutes}
                  onChange={(e) => set('minNoticeMinutes', Number(e.target.value))}
                >
                  <option value={0}>Any time</option>
                  <option value={60}>1 h from now</option>
                  <option value={240}>4 h from now</option>
                  <option value={1440}>Next day</option>
                  <option value={2880}>2 days ahead</option>
                </select>
              </Field>
              <Field label="Book up to" htmlFor="bp-horizon">
                <select
                  id="bp-horizon"
                  className={select}
                  value={draft.horizonDays}
                  onChange={(e) => set('horizonDays', Number(e.target.value))}
                >
                  {[7, 14, 30, 60, 90].map((d) => (
                    <option key={d} value={d}>
                      {d} days ahead
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Status" htmlFor="bp-enabled">
                <select
                  id="bp-enabled"
                  className={select}
                  value={draft.enabled ? 'on' : 'off'}
                  onChange={(e) => set('enabled', e.target.value === 'on')}
                >
                  <option value="on">Taking bookings</option>
                  <option value="off">Paused</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Meeting type" htmlFor="bp-cat">
                <select
                  id="bp-cat"
                  className={select}
                  value={draft.category}
                  onChange={(e) => set('category', e.target.value)}
                >
                  {DEFAULT_CALENDAR_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Bookings per day" htmlFor="bp-max">
                <select
                  id="bp-max"
                  className={select}
                  value={draft.maxPerDay}
                  onChange={(e) => set('maxPerDay', Number(e.target.value))}
                >
                  {[0, 1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      {n ? `At most ${n}` : 'No limit'}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="New bookings" htmlFor="bp-confirm">
                <select
                  id="bp-confirm"
                  className={select}
                  value={draft.requireConfirmation ? 'confirm' : 'auto'}
                  onChange={(e) => set('requireConfirmation', e.target.value === 'confirm')}
                >
                  <option value="auto">Confirmed straight away</option>
                  <option value="confirm">Pending until I confirm</option>
                </select>
              </Field>
              <Field label="Client can cancel" htmlFor="bp-cancel">
                <select
                  id="bp-cancel"
                  className={select}
                  value={draft.cancelNoticeMinutes}
                  onChange={(e) => set('cancelNoticeMinutes', Number(e.target.value))}
                >
                  {NOTICE.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l === 'Any time' ? 'Until it starts' : `Up to ${l}`}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Client can move it" htmlFor="bp-resched">
                <select
                  id="bp-resched"
                  className={select}
                  value={draft.rescheduleNoticeMinutes}
                  onChange={(e) => set('rescheduleNoticeMinutes', Number(e.target.value))}
                >
                  {NOTICE.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l === 'Any time' ? 'Until it starts' : `Up to ${l}`}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Bookings per week" htmlFor="bp-week">
                <select
                  id="bp-week"
                  className={select}
                  value={draft.maxPerWeek}
                  onChange={(e) => set('maxPerWeek', Number(e.target.value))}
                >
                  {[0, 2, 3, 5, 8, 10, 15, 20, 30].map((n) => (
                    <option key={n} value={n}>
                      {n ? `At most ${n}` : 'No limit'}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Meeting format" htmlFor="bp-format">
                <select
                  id="bp-format"
                  className={select}
                  value={draft.format}
                  onChange={(e) => set('format', e.target.value as BookingFormat)}
                >
                  {BOOKING_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {BOOKING_FORMAT_LABELS[f]}
                    </option>
                  ))}
                </select>
              </Field>
              {draft.format === 'external' ? (
                <Field label="Meeting link" htmlFor="bp-ext">
                  <Input
                    id="bp-ext"
                    value={draft.externalUrl}
                    maxLength={500}
                    placeholder="https://…"
                    onChange={(e) => set('externalUrl', e.target.value)}
                  />
                </Field>
              ) : (
                <Field
                  label={draft.format === 'in_person' ? 'Address' : 'Place (optional)'}
                  htmlFor="bp-loc"
                >
                  <Input
                    id="bp-loc"
                    value={draft.location}
                    maxLength={300}
                    placeholder={draft.format === 'in_person' ? 'Office address' : 'Online'}
                    onChange={(e) => set('location', e.target.value)}
                  />
                </Field>
              )}
            </div>
            <Field label="Booking instructions (optional)" htmlFor="bp-instr">
              <Textarea
                id="bp-instr"
                rows={2}
                maxLength={1000}
                value={draft.instructions}
                placeholder="e.g. Please share the project brief before the call."
                onChange={(e) => set('instructions', e.target.value)}
              />
            </Field>

            <div>
              <p className="text-label text-text">Lengths the client can choose</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Lengths">
                {LENGTHS.map((d) => {
                  const on = d === draft.durationMinutes || draft.durationOptions.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      disabled={d === draft.durationMinutes}
                      onClick={() =>
                        set(
                          'durationOptions',
                          on
                            ? draft.durationOptions.filter((x) => x !== d)
                            : [...draft.durationOptions, d].sort((a, b) => a - b).slice(0, 6),
                        )
                      }
                      className={cn(
                        'rounded-full border px-3 py-1 text-meta transition-colors',
                        on
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border text-text-muted hover:bg-surface-raised',
                      )}
                    >
                      {d} min
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-label text-text">Details to ask the client</p>
              <p className="text-meta text-text-subtle">
                Name and email are always asked, and clients can always add comments.
              </p>
              <ul className="mt-1.5 space-y-1.5">
                {ALL_QUESTIONS.map((key) => {
                  const qn = draft.questions.find((x) => x.key === key);
                  const value = qn ? (qn.required ? 'required' : 'optional') : 'off';
                  return (
                    <li key={key} className="flex items-center justify-between gap-3">
                      <span className="text-body text-text">{QUESTION_LABEL[key]}</span>
                      <select
                        aria-label={QUESTION_LABEL[key]}
                        className={cn(select, 'h-9 w-40')}
                        value={value}
                        onChange={(e) => {
                          const rest = draft.questions.filter((x) => x.key !== key);
                          set(
                            'questions',
                            e.target.value === 'off'
                              ? rest
                              : [...rest, { key, required: e.target.value === 'required' }],
                          );
                        }}
                      >
                        <option value="off">Don’t ask</option>
                        <option value="optional">Optional</option>
                        <option value="required">Required</option>
                      </select>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <p className="text-label text-text">Page colour</p>
              <div className="mt-1.5 flex gap-2" role="radiogroup" aria-label="Page colour">
                {PAGE_COLOURS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={draft.color === c}
                    aria-label={c}
                    onClick={() => set('color', c)}
                    className={cn(
                      'size-7 rounded-full ring-offset-2 ring-offset-surface',
                      draft.color === c && 'ring-2 ring-accent',
                    )}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>

            <p className="text-meta text-text-subtle">
              Free times follow each host’s working hours and meetings. Bookings arrive as meetings
              in your calendar, with the booker invited as a guest.
            </p>
            {error ? <p className="text-meta text-danger">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDraft(null)}>
                Back
              </Button>
              <Button
                onClick={() => void save()}
                loading={saving}
                disabled={
                  !draft.title.trim() ||
                  (draft.slug.length > 0 && draft.slug.length < 3) ||
                  (draft.format === 'in_person' && !draft.location.trim()) ||
                  (draft.format === 'external' && !/^https:\/\/\S+$/.test(draft.externalUrl))
                }
              >
                <Check /> Save
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3" data-testid="booking-pages">
            <PersonalLinkPanel pages={pages} myName={nameOf(me, directory)} />
            <p className="pt-1 text-label text-text">Meeting types and team links</p>
            {pages === null ? (
              <LogoLoader label="Loading…" size="sm" row />
            ) : pages.length === 0 ? (
              <StateView
                state="empty"
                title="No booking pages yet"
                description="Create one and share its link in your email signature or proposals."
              />
            ) : (
              <ul className="space-y-2">
                {pages.map((p) => (
                  <li
                    key={p.bookingPageId}
                    className="rounded-lg border border-border bg-surface px-3 py-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                        <Link2 className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-label text-text">
                          <span className="truncate">{p.title}</span>
                          {!p.enabled ? <Badge tone="warning">Paused</Badge> : null}
                        </p>
                        <p className="truncate text-meta text-text-subtle">
                          {[p.durationMinutes, ...(p.durationOptions ?? [])]
                            .sort((a, b) => a - b)
                            .join(' / ')}{' '}
                          min ·{' '}
                          {p.hostIds.length === 1
                            ? 'Just you'
                            : `${p.hostIds.length} hosts · ${p.mode === 'all' ? 'all attend' : 'any one free host'}`}
                        </p>
                        <p className="truncate text-meta text-accent">{p.url}</p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label="Copy link"
                          onClick={() => {
                            void navigator.clipboard?.writeText(p.url);
                            setCopied(p.bookingPageId);
                            setTimeout(() => setCopied(null), 1500);
                          }}
                        >
                          {copied === p.bookingPageId ? <Check /> : <Copy />}
                        </Button>
                        <a
                          href={`mailto:?subject=${encodeURIComponent(p.title)}&body=${encodeURIComponent(shareText(p))}`}
                          aria-label="Share by email"
                        >
                          <Button size="sm" variant="ghost">
                            <Mail />
                          </Button>
                        </a>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(shareText(p))}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Share on WhatsApp"
                        >
                          <Button size="sm" variant="ghost">
                            <MessageCircle />
                          </Button>
                        </a>
                        <a href={p.url} target="_blank" rel="noreferrer" aria-label="Open page">
                          <Button size="sm" variant="ghost">
                            <ExternalLink />
                          </Button>
                        </a>
                        <Button size="sm" variant="ghost" onClick={() => setDraft(fromPage(p))}>
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="New link"
                          title="Replace the link with a new one. The old link stops working."
                          onClick={() =>
                            void api
                              .regenerateBookingPage(p.bookingPageId)
                              .then(load)
                              .catch((e) => setError((e as Error).message))
                          }
                        >
                          <RefreshCw />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Delete page"
                          className={cn('text-danger hover:bg-danger/10 hover:text-danger')}
                          onClick={() =>
                            void api
                              .removeBookingPage(p.bookingPageId)
                              .then(load)
                              .catch((e) => setError((e as Error).message))
                          }
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {error ? <p className="text-meta text-danger">{error}</p> : null}
            <div className="flex justify-end">
              <Button onClick={startNew}>
                <Plus /> New meeting type
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
