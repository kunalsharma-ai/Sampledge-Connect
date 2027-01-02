'use client';
import * as React from 'react';
import {
  ArrowLeft,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Plus,
  Search,
} from 'lucide-react';
import {
  SERVICE_PLACE_LABELS,
  TeamBookingSchema,
  VISIT_FILTERS,
  VISIT_FILTER_LABELS,
  addDays,
  dayName,
  fromWallClock,
  howLong,
  shopMoney,
  visitWhen,
  wallClock,
  type BookingNumbers,
  type BookingStep,
  type BookingsHome,
  type CrmContact,
  type Visit,
  type VisitFilter,
  type VisitList,
  type VisitRow,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { SlotPicker } from '@/components/bookings/slot-picker';
import type { BookingsApi } from '@/lib/bookings';
import { useBusinessChange } from '@/lib/business';
import { shopError } from '@/lib/shop';
import { BookingServices, BookingSetup } from './bookings-setup';
import { StepBadge, useBookingsHome } from './booking-parts';
import { selectClass } from './chatbot-screen';
import { Ask, CustomerPicker } from './shop-parts';

type Tab = 'week' | 'list' | 'services' | 'numbers' | 'settings';
const TABS: Record<Tab, string> = {
  week: 'Week',
  list: 'List',
  services: 'Services',
  numbers: 'Numbers',
  settings: 'Settings',
};
const STEP: Record<BookingStep, string> = {
  pending: 'To confirm',
  confirmed: 'Confirm',
  completed: 'Mark as done',
  no_show: 'Did not come',
  cancelled: 'Cancel the booking',
};
/** The coloured edge of a booking in the week. */
const EDGE: Record<BookingStep, string> = {
  pending: 'border-s-warning bg-warning/10',
  confirmed: 'border-s-accent bg-accent-soft',
  completed: 'border-s-success bg-success/10',
  no_show: 'border-s-danger bg-danger/10',
  cancelled: 'border-s-border',
};
const stamp = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Business → Bookings (docs/bookings.md). */
export function BookingsScreen({
  focusId,
  onFocusHandled,
  onOpenCrmContact,
  onOpenOrder,
}: {
  focusId?: string | null;
  onFocusHandled?: () => void;
  onOpenCrmContact?: (id: string) => void;
  onOpenOrder?: (id: string) => void;
}) {
  const { api, home, setHome, error } = useBookingsHome();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<Tab>('week');
  const [open, setOpen] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  React.useEffect(() => {
    if (!focusId) return;
    setTab((t) => (t === 'week' || t === 'list' ? t : 'week'));
    setOpen(focusId);
    onFocusHandled?.();
  }, [focusId, onFocusHandled]);
  const copy = (text: string, title: string) =>
    void navigator.clipboard.writeText(text).then(() => toast({ title, tone: 'success' }));
  const withDetail = tab === 'week' || tab === 'list';
  return (
    <main
      className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0"
      aria-label="Bookings"
      data-testid="bookings-screen"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <span className="grid size-9 place-items-center rounded-lg bg-[linear-gradient(135deg,var(--sec-from),var(--sec-via))] text-white shadow-sm">
          <CalendarCheck className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-h3 text-text">Bookings</h1>
          <p className="text-meta text-text-subtle">
            Appointments and reservations. Customers choose a free time themselves.
          </p>
        </div>
        <div className="flex-1" />
        {home?.settings.open ? (
          <>
            <Button size="sm" variant="secondary" onClick={() => copy(home.url, 'Link copied')}>
              <Copy /> Copy link
            </Button>
            <Button asChild size="sm" variant="secondary">
              <a href={home.url} target="_blank" rel="noreferrer">
                <ExternalLink /> Open page
              </a>
            </Button>
          </>
        ) : null}
        <Button size="sm" disabled={!home?.services.length} onClick={() => setAdding(true)}>
          <Plus /> New booking
        </Button>
      </header>
      {!home ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : (
        <>
          <div
            className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2 md:px-6"
            role="tablist"
            aria-label="Bookings"
          >
            {(Object.keys(TABS) as Tab[]).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  'h-8 rounded-full border px-3 text-label',
                  tab === t
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-text-muted',
                )}
              >
                {TABS[t]}
              </button>
            ))}
          </div>
          {!home.services.length || !home.settings.open ? (
            <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface-raised px-4 py-3 md:px-6">
              <p className="min-w-0 flex-1 text-label text-text">
                {!home.services.length
                  ? 'First add what customers can book, then check your opening times.'
                  : 'Your booking page is closed: only your team can book.'}
              </p>
              {home.canManage ? (
                <Button
                  size="sm"
                  onClick={() => setTab(home.services.length ? 'settings' : 'services')}
                >
                  {home.services.length ? 'Check the settings and open it' : 'Add a service'}
                </Button>
              ) : (
                <span className="text-meta text-text-muted">A Business manager can do this.</span>
              )}
            </div>
          ) : null}
          <div className="flex min-h-0 flex-1">
            <div
              className={cn(
                'min-w-0 flex-1 overflow-auto',
                withDetail && open && 'hidden lg:block',
              )}
            >
              {tab === 'week' ? (
                <Week api={api} home={home} open={open} onOpen={setOpen} />
              ) : tab === 'list' ? (
                <List api={api} home={home} open={open} onOpen={setOpen} />
              ) : tab === 'services' ? (
                <BookingServices api={api} home={home} onHome={setHome} onCopy={copy} />
              ) : tab === 'numbers' ? (
                <Numbers api={api} />
              ) : (
                <BookingSetup api={api} home={home} onHome={setHome} />
              )}
            </div>
            {withDetail && open ? (
              <section
                aria-label="Booking"
                className="min-w-0 flex-1 overflow-auto border-border lg:max-w-md lg:border-s"
              >
                <Detail
                  key={open}
                  id={open}
                  api={api}
                  home={home}
                  onBack={() => setOpen(null)}
                  onOpenCrmContact={onOpenCrmContact}
                  onOpenOrder={onOpenOrder}
                />
              </section>
            ) : null}
          </div>
        </>
      )}
      {home && adding ? (
        <NewBooking
          api={api}
          home={home}
          onClose={() => setAdding(false)}
          onDone={(b) => {
            setAdding(false);
            if (!withDetail) setTab('week');
            setOpen(b.id);
          }}
        />
      ) : null}
    </main>
  );
}

const monday = (date: string) =>
  addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));

type Lists = {
  api: BookingsApi;
  home: BookingsHome;
  open: string | null;
  onOpen: (id: string) => void;
};
function Week({ api, home, open, onOpen }: Lists) {
  const tz = home.settings.timeZone;
  const today = wallClock(new Date(), tz).date;
  const [from, setFrom] = React.useState(() => monday(today));
  const [staffId, setStaffId] = React.useState('');
  const [rows, setRows] = React.useState<VisitRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const asked = React.useRef(0);
  const load = React.useCallback(() => {
    const n = ++asked.current;
    api
      .list({
        from: fromWallClock(from, '00:00', tz).toISOString(),
        to: fromWallClock(addDays(from, 7), '00:00', tz).toISOString(),
        staffId,
      })
      .then(
        (r) => n === asked.current && (setRows(r.bookings), setError(null)),
        (e) => n === asked.current && setError(shopError(e)),
      );
  }, [api, from, tz, staffId]);
  React.useEffect(() => {
    setRows(null);
    load();
  }, [load]);
  useBusinessChange(['bookings'], load);
  return (
    <div className="p-4 md:p-6" data-testid="bookings-week">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          aria-label="Week before"
          onClick={() => setFrom(addDays(from, -7))}
        >
          <ChevronLeft />
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setFrom(monday(today))}>
          This week
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Week after"
          onClick={() => setFrom(addDays(from, 7))}
        >
          <ChevronRight />
        </Button>
        <h2 className="text-label font-semibold text-text">
          {dayName(from, { day: 'numeric', month: 'short' })} to{' '}
          {dayName(addDays(from, 6), { day: 'numeric', month: 'short', year: 'numeric' })}
        </h2>
        <span className="flex-1" />
        {home.staff.length > 1 ? (
          <select
            aria-label="Person"
            className={cn(selectClass, 'w-auto')}
            value={staffId}
            onChange={(e) => setStaffId(e.target.value)}
          >
            <option value="">Everybody</option>
            {home.staff.map((s) => (
              <option key={s.userId} value={s.userId}>
                {s.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {!rows ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : (
        <div
          className={cn(
            'grid gap-3 md:grid-cols-7 md:gap-2',
            open && 'lg:grid-cols-4 2xl:grid-cols-7',
          )}
        >
          {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((date) => {
            const list = rows.filter((b) => wallClock(b.startsAt, tz).date === date);
            const off = home.settings.daysOff.find((d) => d.date === date);
            const day = new Date(`${date}T12:00:00Z`).getUTCDay();
            const closed = off || !home.settings.hours.some((h) => h.day === day);
            return (
              <section
                key={date}
                aria-label={dayName(date, { weekday: 'long', day: 'numeric', month: 'long' })}
                className={cn(
                  'min-w-0 rounded-xl border p-2 md:min-h-64',
                  date === today ? 'border-accent' : 'border-border',
                  closed ? 'bg-surface-sunken' : 'bg-surface',
                )}
              >
                <p className="mb-2 flex items-baseline gap-1.5 px-1 text-label text-text-muted">
                  {dayName(date, { weekday: 'short' })}
                  <span
                    className={cn('font-semibold', date === today ? 'text-accent' : 'text-text')}
                  >
                    {dayName(date, { day: 'numeric' })}
                  </span>
                </p>
                <ul className="space-y-1.5">
                  {list.map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        data-testid="booking-card"
                        aria-current={open === b.id || undefined}
                        onClick={() => onOpen(b.id)}
                        className={cn(
                          'w-full rounded-lg border-s-4 px-2 py-1.5 text-start hover:brightness-95',
                          EDGE[b.status],
                          open === b.id && 'ring-2 ring-accent',
                        )}
                      >
                        <span className="block text-meta font-semibold text-text">
                          {wallClock(b.startsAt, tz).time} to {wallClock(b.endsAt, tz).time}
                        </span>
                        <span className="block truncate text-label text-text">
                          {b.customerName}
                          {b.people > 1 ? ` (${b.people})` : ''}
                        </span>
                        <span className="block truncate text-meta text-text-muted">
                          {b.serviceName}
                        </span>
                        {b.staffName ? (
                          <span className="block truncate text-meta text-text-muted">
                            {b.staffName}
                          </span>
                        ) : null}
                        {b.status !== 'confirmed' ? (
                          <span className="mt-1 block">
                            <StepBadge status={b.status} />
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                  {!list.length ? (
                    <li className="px-1 text-meta text-text-subtle">
                      {off ? off.label || 'Day off' : closed ? 'Closed' : 'Nothing booked'}
                    </li>
                  ) : null}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-meta text-text-subtle">
        Times are in {tz.replaceAll('_', ' ')}, the time zone of your business.
      </p>
    </div>
  );
}

function List({ api, home, open, onOpen }: Lists) {
  const { toast } = useToast();
  const [filter, setFilter] = React.useState<VisitFilter>('coming');
  const [text, setText] = React.useState('');
  const [q, setQ] = React.useState('');
  const [list, setList] = React.useState<VisitList | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const asked = React.useRef(0);
  React.useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const load = React.useCallback(() => {
    const n = ++asked.current;
    api.list({ filter, q }).then(
      (r) => n === asked.current && (setList(r), setError(null)),
      (e) => n === asked.current && setError(shopError(e)),
    );
  }, [api, filter, q]);
  React.useEffect(load, [load]);
  useBusinessChange(['bookings'], load);
  const fail = (title: string) => (e: unknown) => {
    toast({ title, description: shopError(e), tone: 'danger' });
    return null;
  };
  const more = async () => {
    const n = asked.current;
    const r = await api.list({ filter, q, after: list!.next }).catch(fail('Not loaded'));
    if (r && n === asked.current) setList({ ...r, bookings: [...list!.bookings, ...r.bookings] });
  };
  return (
    <div data-testid="bookings-list">
      <div className="space-y-3 p-4 md:px-6">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
            <Input
              aria-label="Search bookings"
              placeholder="Number, name, email, phone or service"
              className="ps-9"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          {home.canManage ? (
            <Button
              variant="secondary"
              onClick={() => void api.exportAll().catch(fail('Not exported'))}
            >
              <Download /> Export
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {VISIT_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'h-8 rounded-full border px-3 text-label',
                filter === f
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted',
              )}
            >
              {VISIT_FILTER_LABELS[f]}
              {list?.counts[f] ? ` ${list.counts[f]}` : ''}
            </button>
          ))}
        </div>
      </div>
      {!list ? (
        <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
      ) : !list.bookings.length ? (
        <StateView
          state="empty"
          title={list.counts.all ? 'Nothing here' : 'No bookings yet'}
          description={
            list.counts.all
              ? 'No booking fits this list.'
              : 'Share the link of your booking page, or write one down yourself.'
          }
        />
      ) : (
        <ul className="border-t border-border">
          {list.bookings.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                data-testid="booking-row"
                aria-current={open === b.id || undefined}
                onClick={() => onOpen(b.id)}
                className={cn(
                  'flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 text-start hover:bg-surface-raised md:px-6',
                  open === b.id && 'bg-accent-soft',
                )}
              >
                <span className="min-w-0 flex-1 basis-56">
                  <span className="block truncate text-label font-semibold text-text">
                    {b.number} · {b.customerName}
                    {b.people > 1 ? ` (${b.people})` : ''}
                  </span>
                  <span className="block truncate text-meta text-text-muted">
                    {b.serviceName}
                    {b.staffName ? ` with ${b.staffName}` : ''}
                  </span>
                </span>
                <span className="text-label text-text">{visitWhen(b.startsAt, list.timeZone)}</span>
                <StepBadge status={b.status} />
              </button>
            </li>
          ))}
          {list.next ? (
            <li className="p-3 text-center">
              <Button size="sm" variant="secondary" onClick={() => void more()}>
                Show more
              </Button>
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}

function Numbers({ api }: { api: BookingsApi }) {
  const [days, setDays] = React.useState(30);
  const [n, setN] = React.useState<BookingNumbers | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api.numbers(days).then(
      (r) => (setN(r), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api, days]);
  React.useEffect(load, [load]);
  useBusinessChange(['bookings'], load);
  if (!n) return <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />;
  const max = Math.max(1, ...n.top.map((t) => t.count));
  const seen = n.done + n.noShow;
  const box = (label: string, value: string | number, hint = '') => (
    <div key={label} className="rounded-xl border border-border bg-surface p-4">
      <dt className="text-meta text-text-subtle">{label}</dt>
      <dd className="mt-1 text-h3 text-text">{value}</dd>
      {hint ? <dd className="text-meta text-text-subtle">{hint}</dd> : null}
    </div>
  );
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6" data-testid="bookings-numbers">
      <h2 className="text-h3 text-text">Ahead</h2>
      <dl className="grid grid-cols-3 gap-3">
        {box('Today', n.today)}
        {box('Coming up', n.coming)}
        {box('To confirm', n.pending)}
      </dl>
      <div className="flex items-center gap-2 pt-2">
        <h2 className="flex-1 text-h3 text-text">How it went</h2>
        <select
          aria-label="Period"
          className={cn(selectClass, 'w-auto')}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {[7, 30, 90, 365].map((d) => (
            <option key={d} value={d}>
              Last {d} days
            </option>
          ))}
        </select>
      </div>
      <dl className="grid grid-cols-3 gap-3">
        {box('Done', n.done)}
        {box(
          'Did not come',
          n.noShow,
          seen ? `${Math.round((n.noShow / seen) * 100)}% of those marked` : '',
        )}
        {box('Cancelled', n.cancelled)}
      </dl>
      {n.top.length ? (
        <div className="rounded-xl border border-border bg-surface p-4">
          <h3 className="mb-3 text-label font-semibold text-text">Booked most</h3>
          <ul className="space-y-2.5">
            {n.top.map((t) => (
              <li key={t.name}>
                <span className="flex justify-between gap-3 text-label text-text">
                  <span className="truncate">{t.name}</span>
                  <span className="text-text-muted">{t.count}</span>
                </span>
                <span className="mt-1 block h-1.5 rounded-full bg-surface-sunken">
                  <span
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${(t.count / max) * 100}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

// ─── one booking ──────────────────────────────────────────────────────────

const tells = (b: Visit) =>
  b.signedIn
    ? 'The customer reads it in their SampConnect chat with you.'
    : b.customer.email
      ? 'The customer is told by email. If that fails, the history says so.'
      : 'They left no email, so tell them yourself.';

function Detail({
  id,
  api,
  home,
  onBack,
  onOpenCrmContact,
  onOpenOrder,
}: {
  id: string;
  api: BookingsApi;
  home: BookingsHome;
  onBack: () => void;
  onOpenCrmContact?: (id: string) => void;
  onOpenOrder?: (id: string) => void;
}) {
  const { toast } = useToast();
  const [b, setB] = React.useState<Visit | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [ask, setAsk] = React.useState<'confirmed' | 'cancelled' | 'move' | 'place' | null>(null);
  const [text, setText] = React.useState('');
  const [note, setNote] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => {
    api.get(id).then(
      (r) => (setB(r), setError(null)),
      (e) => setError(shopError(e)),
    );
  }, [api, id]);
  React.useEffect(load, [load]);
  useBusinessChange(['bookings', 'orders'], load);
  if (!b) return <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />;
  const now = async (go: () => Promise<Visit>) => {
    setBusy(true);
    try {
      setB(await go());
      return true;
    } catch (e) {
      toast({ title: 'Not saved', description: shopError(e), tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const start = (x: NonNullable<typeof ask>) => {
    setText(x === 'place' ? b.placeText : '');
    setAsk(x);
  };
  const alive = b.status === 'pending' || b.status === 'confirmed';
  const begun = new Date(b.startsAt).getTime() <= Date.now();
  return (
    <div className="space-y-4 p-4 md:p-5" data-testid="booking-detail">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" aria-label="Close the booking" onClick={onBack}>
          <ArrowLeft />
        </Button>
        <h2 className="text-h3 text-text">Booking {b.number}</h2>
        <StepBadge status={b.status} />
      </div>
      <div>
        <p className="text-h3 text-text">{b.serviceName}</p>
        <p className="text-label font-semibold text-text">{visitWhen(b.startsAt, b.timeZone)}</p>
        <p className="text-label text-text-muted">
          {[
            howLong(b.minutes),
            b.people > 1 ? `${b.people} people` : '',
            b.staffName ? `with ${b.staffName}` : '',
            b.price ? shopMoney(b.price, b.currency) : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {b.next
          .filter((s) => s !== 'cancelled')
          .map((s, i) => (
            <Button
              key={s}
              size="sm"
              variant={i ? 'secondary' : 'primary'}
              disabled={busy}
              onClick={() =>
                s === 'confirmed'
                  ? start('confirmed')
                  : void now(() => api.update(id, { status: s }))
              }
            >
              {STEP[s]}
            </Button>
          ))}
        {alive && !begun ? (
          <Button size="sm" variant="secondary" onClick={() => start('move')}>
            Move
          </Button>
        ) : null}
        {b.canOrder ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void now(() => api.makeOrder(id))}
          >
            Make an order
          </Button>
        ) : null}
        {b.orderId && onOpenOrder ? (
          <Button size="sm" variant="secondary" onClick={() => onOpenOrder(b.orderId!)}>
            Open the order
          </Button>
        ) : null}
        {b.next.includes('cancelled') ? (
          <Button
            size="sm"
            variant="ghost"
            className="text-danger"
            onClick={() => start('cancelled')}
          >
            Cancel
          </Button>
        ) : null}
      </div>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h3 className="mb-2 text-label font-semibold text-text">Customer</h3>
        <p className="text-label text-text">
          {b.customer.name}
          {b.signedIn ? <span className="text-text-muted"> · on SampConnect</span> : null}
        </p>
        {b.customer.phone ? (
          <a className="block text-meta text-accent" href={`tel:${b.customer.phone}`}>
            {b.customer.phone}
          </a>
        ) : null}
        {b.customer.email ? (
          <a className="block text-meta text-accent" href={`mailto:${b.customer.email}`}>
            {b.customer.email}
          </a>
        ) : null}
        {b.customer.address ? (
          <p className="mt-1 whitespace-pre-line text-meta text-text-muted">{b.customer.address}</p>
        ) : null}
        {b.note ? (
          <p className="mt-2 rounded-lg bg-surface-sunken p-2 text-meta text-text">“{b.note}”</p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(b.link)
                .then(() =>
                  toast({ title: 'Link copied. Send it only to the customer.', tone: 'success' }),
                )
            }
          >
            <Copy /> Customer’s link
          </Button>
          {b.contactId && onOpenCrmContact ? (
            <Button size="sm" variant="ghost" onClick={() => onOpenCrmContact(b.contactId!)}>
              {b.contactName} in the CRM
            </Button>
          ) : null}
        </div>
        {b.contactGuess ? (
          <p className="mt-1 text-meta text-text-subtle">
            Matched by the email or phone they typed, so it may be somebody else.
          </p>
        ) : null}
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <h3 className="flex-1 text-label font-semibold text-text">Where</h3>
          {alive && b.place !== 'phone' && b.place !== 'customer' ? (
            <Button size="sm" variant="ghost" onClick={() => start('place')}>
              Change
            </Button>
          ) : null}
        </div>
        <p className="text-meta text-text-muted">{SERVICE_PLACE_LABELS[b.place]}</p>
        {b.placeText ? (
          /^https:\/\/\S+$/.test(b.placeText) ? (
            <a
              className="break-all text-meta text-accent underline"
              href={b.placeText}
              target="_blank"
              rel="noreferrer"
            >
              {b.placeText}
            </a>
          ) : (
            <p className="text-meta text-text">{b.placeText}</p>
          )
        ) : b.place === 'online' && alive ? (
          <p className="text-meta text-warning">No link yet. Add it before the booking starts.</p>
        ) : null}
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <h3 className="flex-1 text-label font-semibold text-text">Note for your team</h3>
          {note === null ? (
            <Button size="sm" variant="ghost" onClick={() => setNote(b.teamNote)}>
              {b.teamNote ? 'Change' : 'Add'}
            </Button>
          ) : null}
        </div>
        {note === null ? (
          <p className="whitespace-pre-line text-meta text-text-muted">
            {b.teamNote || 'Nothing yet. The customer never sees it.'}
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            <Textarea
              aria-label="Note for your team"
              rows={3}
              maxLength={2000}
              value={note}
              autoFocus
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setNote(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={busy}
                onClick={async () => {
                  if (await now(() => api.update(id, { teamNote: note }))) setNote(null);
                }}
              >
                Save
              </Button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h3 className="mb-3 text-label font-semibold text-text">History</h3>
        <ol className="space-y-2.5">
          {[...b.history].reverse().map((h, i) => (
            <li key={i} className="flex gap-3 text-meta">
              <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" />
              <span className="min-w-0 flex-1 whitespace-pre-line text-text">
                {h.text}
                <span className="block text-text-subtle">
                  {stamp(h.at)}
                  {h.byName ? ` · ${h.byName}` : ''}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {ask === 'move' ? (
        <Move
          b={b}
          api={api}
          home={home}
          onClose={() => setAsk(null)}
          onDone={(r) => (setB(r), setAsk(null))}
        />
      ) : ask ? (
        <Ask
          title={ask === 'place' ? 'Where it is' : `${STEP[ask]}: ${b.customer.name}`}
          description={
            ask === 'cancelled'
              ? `This can’t be undone. The time is free again. ${tells(b)}`
              : ask === 'place' && b.status === 'pending'
                ? 'The customer reads it once you confirm.'
                : tells(b)
          }
          button={ask === 'place' ? 'Save' : STEP[ask]}
          danger={ask === 'cancelled'}
          onClose={() => setAsk(null)}
          onGo={async () => {
            setB(
              await api.update(
                id,
                ask === 'place' ? { placeText: text } : { status: ask, message: text },
              ),
            );
            setAsk(null);
          }}
        >
          {ask === 'place' ? (
            <Field
              label={b.place === 'online' ? 'Link' : 'Address'}
              htmlFor="v-place"
              hint={b.place === 'online' ? 'Starts with https://' : undefined}
            >
              <Input
                id="v-place"
                value={text}
                maxLength={500}
                onChange={(e) => setText(e.target.value)}
              />
            </Field>
          ) : (
            <Field label="Message to the customer" htmlFor="v-msg" hint="Optional.">
              <Textarea
                id="v-msg"
                rows={3}
                maxLength={600}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </Field>
          )}
        </Ask>
      ) : null}
    </div>
  );
}

/** A free time, or any other time: the team may book outside the opening times, never twice. */
function TeamTime({
  api,
  home,
  serviceId,
  people,
  staffId,
  ignoreId,
  value,
  onPick,
}: {
  api: BookingsApi;
  home: BookingsHome;
  serviceId: string;
  people: number;
  staffId: string;
  ignoreId?: string;
  value: string | null;
  onPick: (at: string | null) => void;
}) {
  const tz = home.settings.timeZone;
  const today = wallClock(new Date(), tz).date;
  const [other, setOther] = React.useState(false);
  const [typed, setTyped] = React.useState('');
  const load = React.useCallback(
    (from: string, days: number) => api.slots({ serviceId, from, days, people, staffId, ignoreId }),
    [api, serviceId, people, staffId, ignoreId],
  );
  return (
    <div className="space-y-3">
      {other ? (
        <Field
          label={`Date and time (${tz.replaceAll('_', ' ')})`}
          htmlFor="t-time"
          hint="Also outside the opening times. A time that is taken is refused."
        >
          <Input
            id="t-time"
            type="datetime-local"
            value={typed}
            onChange={(e) => {
              const v = e.target.value;
              setTyped(v);
              const [date, time] = v.split('T');
              onPick(date && time ? fromWallClock(date, time, tz).toISOString() : null);
            }}
          />
        </Field>
      ) : (
        <SlotPicker
          load={load}
          firstDay={today}
          lastDay={addDays(today, 730)}
          value={value}
          showLeft={(home.services.find((s) => s.id === serviceId)?.seats ?? 1) > 1}
          onPick={onPick}
        />
      )}
      <Button
        type="button"
        size="sm"
        variant="link"
        onClick={() => {
          setOther(!other);
          setTyped('');
          onPick(null);
        }}
      >
        {other ? 'Choose a free time' : 'Another time'}
      </Button>
    </div>
  );
}

function PersonSelect({
  home,
  serviceId,
  value,
  empty,
  onChange,
}: {
  home: BookingsHome;
  serviceId: string;
  value: string;
  empty: string;
  onChange: (id: string) => void;
}) {
  const ids = home.services.find((s) => s.id === serviceId)?.staffIds ?? [];
  const list = home.staff.filter((s) => ids.includes(s.userId));
  if (!list.length) return null;
  return (
    <Field label="With whom" htmlFor="t-staff">
      <select
        id="t-staff"
        className={selectClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{empty}</option>
        {list.map((s) => (
          <option key={s.userId} value={s.userId}>
            {s.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Move({
  b,
  api,
  home,
  onClose,
  onDone,
}: {
  b: Visit;
  api: BookingsApi;
  home: BookingsHome;
  onClose: () => void;
  onDone: (b: Visit) => void;
}) {
  const [at, setAt] = React.useState<string | null>(null);
  const [staffId, setStaffId] = React.useState('');
  const [message, setMessage] = React.useState('');
  return (
    <Ask
      title={`Move booking ${b.number}`}
      description={`Now ${visitWhen(b.startsAt, b.timeZone)}. ${tells(b)}`}
      button="Move it"
      disabled={!at}
      onClose={onClose}
      onGo={async () =>
        onDone(await api.move(b.id, { startsAt: at!, message, ...(staffId ? { staffId } : {}) }))
      }
    >
      <PersonSelect
        home={home}
        serviceId={b.serviceId}
        value={staffId}
        empty={b.staffName ? `${b.staffName} when free, else somebody else` : 'Whoever is free'}
        onChange={(x) => {
          setStaffId(x);
          setAt(null);
        }}
      />
      <TeamTime
        key={staffId}
        api={api}
        home={home}
        serviceId={b.serviceId}
        people={b.people}
        staffId={staffId}
        ignoreId={b.id}
        value={at}
        onPick={setAt}
      />
      <Field label="Message to the customer" htmlFor="v-move" hint="Optional.">
        <Input
          id="v-move"
          maxLength={600}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </Field>
    </Ask>
  );
}

function NewBooking({
  api,
  home,
  onClose,
  onDone,
}: {
  api: BookingsApi;
  home: BookingsHome;
  onClose: () => void;
  onDone: (b: Visit) => void;
}) {
  const [serviceId, setServiceId] = React.useState(home.services[0]!.id);
  const [people, setPeople] = React.useState(1);
  const [staffId, setStaffId] = React.useState('');
  const [at, setAt] = React.useState<string | null>(null);
  const [c, setC] = React.useState({ name: '', email: '', phone: '', address: '' });
  const [contact, setContact] = React.useState<CrmContact | null>(null);
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [again, setAgain] = React.useState(0);
  const key = React.useRef('');
  React.useEffect(() => {
    key.current = crypto.randomUUID();
  }, [at, serviceId, people, staffId]);
  const s = home.services.find((x) => x.id === serviceId) ?? home.services[0]!;
  const save = async () => {
    if (!at) return setError('Choose a time');
    const ok = TeamBookingSchema.safeParse({
      key: key.current,
      serviceId: s.id,
      startsAt: at,
      people,
      staffId: staffId || null,
      customer: c,
      contactId: contact?.id ?? null,
      note,
    });
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      onDone(await api.create(ok.data));
    } catch (e) {
      setError(shopError(e));
      setBusy(false);
      setAgain((n) => n + 1);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="New booking"
        description="From a chat, a call or the counter. It is confirmed at once."
        className="max-h-[92dvh] w-[min(720px,calc(100vw-2rem))]"
      >
        <div className="space-y-4" data-testid="new-booking">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Service" htmlFor="n-service">
              <select
                id="n-service"
                className={selectClass}
                value={s.id}
                onChange={(e) => {
                  setServiceId(e.target.value);
                  setPeople(1);
                  setStaffId('');
                  setAt(null);
                }}
              >
                {home.services.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}, {howLong(x.minutes)}
                    {x.live ? '' : ' (hidden)'}
                  </option>
                ))}
              </select>
            </Field>
            {s.seats > 1 ? (
              <Field label="People" htmlFor="n-people" hint={`At most ${s.seats}`}>
                <Input
                  id="n-people"
                  type="number"
                  min={1}
                  max={s.seats}
                  value={people}
                  onChange={(e) => {
                    setPeople(
                      Math.min(s.seats, Math.max(1, Math.floor(Number(e.target.value)) || 1)),
                    );
                    setAt(null);
                  }}
                />
              </Field>
            ) : null}
            <PersonSelect
              home={home}
              serviceId={s.id}
              value={staffId}
              empty="Whoever is free"
              onChange={(x) => {
                setStaffId(x);
                setAt(null);
              }}
            />
          </div>
          <TeamTime
            key={`${s.id} ${people} ${staffId} ${again}`}
            api={api}
            home={home}
            serviceId={s.id}
            people={people}
            staffId={staffId}
            value={at}
            onPick={setAt}
          />
          <CustomerPicker
            onPick={(x) => {
              setContact(x);
              setC({ ...c, name: x.name, email: x.emails[0] ?? '', phone: x.phones[0] ?? '' });
            }}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Customer" htmlFor="n-name">
              <Input
                id="n-name"
                value={c.name}
                maxLength={120}
                onChange={(e) => {
                  setC({ ...c, name: e.target.value });
                  setContact(null);
                }}
              />
            </Field>
            <Field label="Phone" htmlFor="n-phone">
              <Input
                id="n-phone"
                value={c.phone}
                maxLength={32}
                onChange={(e) => setC({ ...c, phone: e.target.value })}
              />
            </Field>
            <Field label="Email" htmlFor="n-email" hint="Then they are told and reminded.">
              <Input
                id="n-email"
                value={c.email}
                onChange={(e) => setC({ ...c, email: e.target.value })}
              />
            </Field>
          </div>
          {s.place === 'customer' ? (
            <Field label="Address" htmlFor="n-address">
              <Textarea
                id="n-address"
                rows={2}
                maxLength={500}
                value={c.address}
                onChange={(e) => setC({ ...c, address: e.target.value })}
              />
            </Field>
          ) : null}
          <Field label="Note" htmlFor="n-note" hint="The customer sees it on the booking.">
            <Input
              id="n-note"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <span className="flex-1 text-label text-text">
              {at ? visitWhen(at, home.settings.timeZone) : ''}
            </span>
            <Button variant="ghost" onClick={onClose}>
              Not now
            </Button>
            <Button disabled={busy || !at} onClick={() => void save()}>
              Book it
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
