'use client';
import * as React from 'react';
import {
  CalendarCheck,
  CalendarPlus,
  CalendarX,
  Clock,
  CreditCard,
  Hourglass,
  MapPin,
  MessageCircle,
  Phone,
  User,
  Video,
} from 'lucide-react';
import {
  addDays,
  howLong,
  shopMoney,
  visitWhen,
  wallClock,
  type BookingSlots,
  type PublicVisit,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { ShopButton, ShopShell, pageError } from '@/components/shop/shop-parts';
import { ApiFailure, apiRequest } from '@/lib/api';
import { bookingQuery } from '@/lib/bookings';
import { WHERE } from './booking-page';
import { SlotPicker } from './slot-picker';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** A calendar file: works with every calendar, and sends nothing anywhere. */
function saveToCalendar(b: PublicVisit) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const text = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
  const place = b.placeText || (b.place === 'business' ? (b.business.address ?? '') : '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SampConnect//Bookings//EN',
    'BEGIN:VEVENT',
    // Saving it again after a move changes the same entry.
    `UID:booking-${b.id}@sampconnect`,
    `SEQUENCE:${Math.floor(new Date(b.updatedAt).getTime() / 1000) % 2_000_000_000}`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(b.startsAt)}`,
    `DTEND:${stamp(b.endsAt)}`,
    `SUMMARY:${text(`${b.serviceName}, ${b.business.name}`)}`,
    ...(place ? [`LOCATION:${text(place)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const url = URL.createObjectURL(
    new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `booking-${b.number}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** /bookings/visit/<token>: one booking, for its customer (docs/bookings.md). */
export function VisitPage({ token }: { token: string }) {
  const path = `/v1/booking-visits/${encodeURIComponent(token)}`;
  const [b, setB] = React.useState<PublicVisit | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [mode, setMode] = React.useState<'move' | 'cancel' | null>(null);
  const [at, setAt] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [again, setAgain] = React.useState(0);
  const load = React.useCallback(
    () =>
      apiRequest<PublicVisit>('GET', path).then(
        (r) => (setB(r), setError(null)),
        (e) => setError(e instanceof ApiFailure && e.status === 404 ? 'gone' : pageError(e)),
      ),
    [path],
  );
  React.useEffect(() => void load(), [load]);
  // The page follows the booking while somebody looks at it.
  React.useEffect(() => {
    if (mode) return;
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 30_000);
    return () => clearInterval(t);
  }, [load, mode]);
  const serviceId = b?.serviceId;
  const slots = React.useCallback(
    (from: string, days: number) =>
      apiRequest<BookingSlots>('GET', `${path}/slots?${bookingQuery({ serviceId, from, days })}`),
    [path, serviceId],
  );
  const act = async (what: 'move' | 'cancel') => {
    setBusy(true);
    setError(null);
    try {
      setB(
        await apiRequest<PublicVisit>('POST', `${path}/${what}`, {
          body: what === 'move' ? { startsAt: at } : {},
        }),
      );
      setMode(null);
      setAt(null);
    } catch (e) {
      setError(pageError(e));
      setAt(null);
      setAgain((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  if (!b)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-6">
        <StateView
          state={error ? 'error' : 'loading'}
          title={error === 'gone' ? 'This booking was not found' : undefined}
          description={
            error === 'gone' ? 'Check that you have the whole link.' : (error ?? undefined)
          }
        />
      </div>
    );
  const past = new Date(b.endsAt).getTime() < Date.now();
  const head =
    b.status === 'cancelled'
      ? { icon: CalendarX, title: 'This booking was cancelled', tone: 'text-danger bg-danger/10' }
      : b.status === 'completed' || past
        ? {
            icon: CalendarCheck,
            title: 'This was your booking',
            tone: 'text-text-muted bg-surface-sunken',
          }
        : b.status === 'pending'
          ? { icon: Hourglass, title: 'Waiting for a yes', tone: 'text-warning bg-warning/10' }
          : { icon: CalendarCheck, title: 'You are booked', tone: 'text-success bg-success/10' };
  const alive = (b.status === 'pending' || b.status === 'confirmed') && !past;
  const today = wallClock(new Date(), b.timeZone).date;
  const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const a = wallClock(b.startsAt, b.timeZone);
  const c = wallClock(b.startsAt, mine);
  const online = b.place === 'online' && /^https:\/\//.test(b.placeText);
  const address =
    b.place === 'business'
      ? b.placeText || b.business.address
      : b.place === 'customer'
        ? b.customer.address
        : null;
  return (
    <ShopShell
      kind="Booking"
      name={b.business.title || b.business.name}
      logo={b.business.logo}
      color={b.business.color}
      href={b.business.open ? `/bookings/${b.business.slug}` : undefined}
    >
      <div className="mx-auto max-w-2xl space-y-5" data-testid="visit-page">
        <div className="flex items-center gap-3">
          <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', head.tone)}>
            <head.icon className="size-6" />
          </span>
          <div>
            <h1 className="text-h1 text-text">{head.title}</h1>
            <p className="text-label text-text-muted">Booking {b.number}</p>
          </div>
        </div>
        {b.status === 'pending' && alive ? (
          <p className="text-label text-text">
            {b.business.name} still has to say yes. Your time is kept meanwhile, and you hear from
            them.
          </p>
        ) : null}
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
          <h2 className="text-h3 text-text">{b.serviceName}</h2>
          <p className="flex gap-2.5 text-label text-text">
            <Clock />
            <span>
              <span className={cn('font-semibold', b.status === 'cancelled' && 'line-through')}>
                {visitWhen(b.startsAt, b.timeZone)}
              </span>
              {' · '}
              {howLong(b.minutes)}
              {a.time !== c.time || a.date !== c.date ? (
                <span className="block text-meta text-text-muted">
                  For you: {visitWhen(b.startsAt, mine)}
                </span>
              ) : null}
            </span>
          </p>
          {b.staffName || b.people > 1 ? (
            <p className="flex gap-2.5 text-label text-text">
              <User />
              {[b.staffName ? `With ${b.staffName}` : '', b.people > 1 ? `${b.people} people` : '']
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : null}
          <p className="flex gap-2.5 text-label text-text">
            {b.place === 'phone' ? <Phone /> : b.place === 'online' ? <Video /> : <MapPin />}
            <span className="min-w-0 break-words">
              {b.place === 'phone' ? `We call you: ${b.customer.phone}` : WHERE[b.place]}
              {address ? <span className="block text-text-muted">{address}</span> : null}
              {b.place === 'online' && alive && !online ? (
                <span className="block text-text-muted">
                  {b.status === 'pending'
                    ? 'The link shows here once it is confirmed.'
                    : 'The business sends you the link.'}
                </span>
              ) : null}
            </span>
          </p>
          {b.price ? (
            <p className="flex gap-2.5 text-label text-text">
              <CreditCard /> {shopMoney(b.price, b.currency)}
            </p>
          ) : null}
          {b.note ? <p className="text-label text-text-muted">You wrote: {b.note}</p> : null}
        </section>

        <div className="flex flex-wrap gap-2">
          {alive && online ? (
            <ShopButton onClick={() => window.open(b.placeText, '_blank', 'noopener,noreferrer')}>
              <Video /> Join
            </ShopButton>
          ) : null}
          {b.orderLink ? (
            <ShopButton onClick={() => window.location.assign(b.orderLink!)}>
              <CreditCard /> See the order and pay
            </ShopButton>
          ) : null}
          {alive ? (
            <Button variant="secondary" className="h-11" onClick={() => saveToCalendar(b)}>
              <CalendarPlus /> Add to my calendar
            </Button>
          ) : null}
          {b.business.chatUrl ? (
            <Button asChild variant="secondary" className="h-11">
              <a href={b.business.chatUrl}>
                <MessageCircle /> Chat with us
              </a>
            </Button>
          ) : null}
          {b.business.phone ? (
            <Button asChild variant="secondary" className="h-11">
              <a href={`tel:${b.business.phone}`}>
                <Phone /> Call
              </a>
            </Button>
          ) : null}
        </div>

        {b.canChange && !mode ? (
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button size="sm" variant="ghost" onClick={() => setMode('move')}>
              Choose another time
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-danger"
              onClick={() => setMode('cancel')}
            >
              Cancel this booking
            </Button>
          </div>
        ) : null}
        {alive && b.changeHint ? (
          <p className="text-label text-text-muted">{b.changeHint}</p>
        ) : null}
        {mode === 'move' ? (
          <section className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <h2 className="text-h3 text-text">Choose another time</h2>
            <SlotPicker
              key={again}
              load={slots}
              firstDay={today}
              lastDay={addDays(today, 365)}
              value={at}
              onPick={setAt}
            />
            <div className="flex gap-2">
              <Button variant="secondary" className="h-11" onClick={() => setMode(null)}>
                Keep it as it is
              </Button>
              <ShopButton
                className="flex-1"
                disabled={!at || busy}
                onClick={() => void act('move')}
              >
                {at ? `Move to ${visitWhen(at, b.timeZone).split(' (')[0]}` : 'Choose a time'}
              </ShopButton>
            </div>
          </section>
        ) : null}
        {mode === 'cancel' ? (
          <section className="space-y-3 rounded-2xl border border-danger/40 bg-danger/5 p-4">
            <p className="text-label text-text">
              Cancel this booking? Your time is given to somebody else.
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setMode(null)}>
                Keep it
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => void act('cancel')}>
                Yes, cancel it
              </Button>
            </div>
          </section>
        ) : null}
        {error ? (
          <p role="alert" className="text-label text-danger">
            {error}
          </p>
        ) : null}

        {b.history.length ? (
          <section>
            <h2 className="mb-2 text-label font-semibold text-text">What happened</h2>
            <ol className="space-y-2 border-s border-border ps-4">
              {b.history.map((h, i) => (
                <li key={i} className="text-label text-text">
                  <span className="whitespace-pre-line">{h.text}</span>
                  <span className="block text-meta text-text-subtle">{when(h.at)}</span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {b.business.open ? (
          <p>
            <a
              className="text-label font-semibold text-text underline"
              href={`/bookings/${b.business.slug}`}
            >
              Book something else
            </a>
          </p>
        ) : null}
      </div>
    </ShopShell>
  );
}
