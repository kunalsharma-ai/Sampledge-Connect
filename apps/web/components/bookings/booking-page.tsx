'use client';
import * as React from 'react';
import { ArrowLeft, Clock, MapPin, MessageCircle, Minus, Phone, Plus, Users } from 'lucide-react';
import {
  BOOKING_STEP_LABELS,
  MakeBookingSchema,
  bookingPrice,
  howLong,
  shopMoney,
  visitWhen,
  type MyVisit,
  type PublicBookings,
  type PublicService,
  type ServicePlace,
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
} from '@sampledge/ui';
import { ShopButton, ShopShell, pageError } from '@/components/shop/shop-parts';
import { usePersonRequest } from '@/components/webchat/chat-link-pages';
import { ApiFailure, apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useReferral } from '@/lib/loyalty';
import { bookingQuery } from '@/lib/bookings';
import { SlotPicker } from './slot-picker';

/** Where it is, in the customer's words. */
export const WHERE: Record<ServicePlace, string> = {
  business: 'At our place',
  customer: 'At your address',
  phone: 'By phone',
  online: 'Online',
};

/** /bookings/<slug>: choose a service, a time, and say who you are (docs/bookings.md). */
export function BookingPage({ slug }: { slug: string }) {
  const path = `/v1/bookings/${encodeURIComponent(slug)}`;
  useReferral(slug);
  const [page, setPage] = React.useState<PublicBookings | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [chosen, setChosen] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    apiRequest<PublicBookings>('GET', path).then(
      (p) => {
        setPage(p);
        setError(null);
        document.title = p.title || p.name;
      },
      (e) => setError(e instanceof ApiFailure && e.status === 404 ? 'closed' : pageError(e)),
    );
  }, [path]);
  React.useEffect(() => {
    load();
    setChosen(new URLSearchParams(window.location.search).get('service'));
  }, [load]);
  /** The address always says what is open, so it can be shared. */
  const choose = (id: string | null) => {
    setChosen(id);
    window.history.replaceState(
      null,
      '',
      `/bookings/${slug}${id ? `?service=${encodeURIComponent(id)}` : ''}`,
    );
    window.scrollTo({ top: 0 });
  };
  if (!page)
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-6">
        {error ? (
          <StateView
            state="error"
            title={
              error === 'closed' ? 'This booking page is closed' : 'The page could not be opened'
            }
            description={
              error === 'closed'
                ? 'The link may be old, or the business takes no bookings here now.'
                : error
            }
            action={
              <Button size="sm" onClick={load}>
                Try again
              </Button>
            }
          />
        ) : (
          <StateView state="loading" />
        )}
      </div>
    );
  const service = page.services.find((s) => s.id === chosen) ?? null;
  return (
    <ShopShell
      kind="Booking"
      name={page.title || page.name}
      logo={page.logo}
      color={page.color}
      right={<MyBookings />}
    >
      {service ? (
        <Book
          key={service.id}
          page={page}
          service={service}
          path={path}
          onBack={() => choose(null)}
        />
      ) : (
        <div className="mx-auto max-w-3xl space-y-5" data-testid="booking-page">
          {page.intro ? (
            <p className="whitespace-pre-line text-body text-text">{page.intro}</p>
          ) : null}
          <h1 className="text-h2 text-text">What would you like to book?</h1>
          {page.services.length ? (
            <ul className="space-y-3">
              {page.services.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    data-testid="service"
                    onClick={() => choose(s.id)}
                    className="flex w-full items-start gap-4 rounded-2xl border border-border bg-surface p-4 text-start transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-[var(--shop)] sm:p-5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-h3 text-text">{s.name}</span>
                      <Facts s={s} />
                      {s.description ? (
                        <span className="mt-2 line-clamp-3 block whitespace-pre-line text-label text-text-muted">
                          {s.description}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 text-end text-label font-semibold text-text">
                      {s.price === null
                        ? 'Ask us'
                        : s.price
                          ? shopMoney(s.price, page.currency)
                          : 'Free'}
                      {s.seats > 1 && s.price ? (
                        <span className="block text-meta font-normal text-text-muted">
                          a person
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <StateView
              state="empty"
              title="Nothing to book yet"
              description="Please come back later, or ask the business."
            />
          )}
          <Contact page={page} />
        </div>
      )}
    </ShopShell>
  );
}

function Facts({ s }: { s: PublicService }) {
  return (
    <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-label text-text-muted [&_svg]:size-4">
      <span className="inline-flex items-center gap-1.5">
        <Clock /> {howLong(s.minutes)}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <MapPin /> {WHERE[s.place]}
      </span>
      {s.seats > 1 ? (
        <span className="inline-flex items-center gap-1.5">
          <Users /> Up to {s.seats} people
        </span>
      ) : null}
    </span>
  );
}

function Contact({
  page,
}: {
  page: Pick<PublicBookings, 'chatUrl' | 'phone' | 'address' | 'terms'>;
}) {
  return (
    <div className="space-y-3 pt-2">
      {page.address ? (
        <p className="flex items-start gap-2 text-label text-text-muted">
          <MapPin className="mt-0.5 size-4 shrink-0" /> {page.address}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {page.chatUrl ? (
          <Button asChild size="sm" variant="secondary">
            <a href={page.chatUrl}>
              <MessageCircle /> Chat with us
            </a>
          </Button>
        ) : null}
        {page.phone ? (
          <Button asChild size="sm" variant="secondary">
            <a href={`tel:${page.phone}`}>
              <Phone /> {page.phone}
            </a>
          </Button>
        ) : null}
      </div>
      {page.terms ? (
        <details className="rounded-xl border border-border p-3 text-label text-text-muted">
          <summary className="cursor-pointer text-text">Good to know before you book</summary>
          <p className="mt-2 whitespace-pre-line">{page.terms}</p>
        </details>
      ) : null}
    </div>
  );
}

function Book({
  page,
  service: s,
  path,
  onBack,
}: {
  page: PublicBookings;
  service: PublicService;
  path: string;
  onBack: () => void;
}) {
  const auth = useAuth();
  const asPerson = usePersonRequest();
  const referral = useReferral(page.slug);
  const [people, setPeople] = React.useState(1);
  const [staffId, setStaffId] = React.useState('');
  const [at, setAt] = React.useState<string | null>(null);
  const [step, setStep] = React.useState<'time' | 'details'>('time');
  const [who, setWho] = React.useState({ name: '', email: '', phone: '', address: '' });
  const [note, setNote] = React.useState('');
  const [signed, setSigned] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [again, setAgain] = React.useState(0);
  // One key for this choice: pressing twice, or again after a lost connection, is one booking.
  const key = React.useRef('');
  React.useEffect(() => {
    key.current = crypto.randomUUID();
  }, [at, people, staffId]);
  const user = auth.status === 'signed-in' ? auth.session?.user : null;
  const mine = !!user && signed;
  React.useEffect(() => {
    if (user) setWho((w) => ({ ...w, name: w.name || user.displayName }));
  }, [user]);
  const load = React.useCallback(
    (from: string, days: number) =>
      apiRequest<never>(
        'GET',
        `${path}/slots?${bookingQuery({ serviceId: s.id, from, days, people, staffId })}`,
      ),
    [path, s.id, people, staffId],
  );
  const count = (n: number) => {
    setPeople(Math.min(s.seats, Math.max(1, n)));
    setAt(null);
  };
  const price = bookingPrice(s.price, people);

  const book = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!at) return;
    if (page.needPhone && !who.phone.trim()) return setError('Enter your phone number');
    if (s.place === 'phone' && !who.phone.trim()) return setError('Enter the number to call');
    if (s.place === 'customer' && !who.address.trim()) return setError('Enter your address');
    const ok = MakeBookingSchema.safeParse({
      key: key.current,
      serviceId: s.id,
      startsAt: at,
      people,
      staffId: staffId || null,
      customer: who,
      note,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ref: referral(),
    });
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      const { token } = mine
        ? await asPerson<{ token: string }>(
            `/v1/network/bookings/${encodeURIComponent(page.slug)}`,
            ok.data,
          )
        : await apiRequest<{ token: string }>('POST', path, { body: ok.data });
      window.location.assign(`/bookings/visit/${token}`);
    } catch (err) {
      setError(pageError(err));
      setBusy(false);
      // Somebody else was faster: show what is free now.
      if (err instanceof ApiFailure && err.status === 409) {
        setAt(null);
        setStep('time');
        setAgain((n) => n + 1);
      }
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5" data-testid="booking-form">
      <div>
        <Button
          size="sm"
          variant="ghost"
          className="-ms-2"
          onClick={() => (step === 'details' ? setStep('time') : onBack())}
        >
          <ArrowLeft /> {step === 'details' ? 'Another time' : 'All services'}
        </Button>
        <h1 className="mt-1 text-h1 text-text">{s.name}</h1>
        <Facts s={s} />
        {s.description && step === 'time' ? (
          <p className="mt-3 whitespace-pre-line text-body text-text-muted">{s.description}</p>
        ) : null}
      </div>
      {step === 'time' ? (
        <div className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          {s.seats > 1 ? (
            <div className="flex items-center gap-3">
              <span className="flex-1 text-label text-text">How many people?</span>
              <Button
                size="sm"
                variant="secondary"
                aria-label="Fewer people"
                disabled={people < 2}
                onClick={() => count(people - 1)}
              >
                <Minus />
              </Button>
              <span
                className="min-w-6 text-center text-label font-semibold text-text"
                aria-live="polite"
              >
                {people}
              </span>
              <Button
                size="sm"
                variant="secondary"
                aria-label="More people"
                disabled={people >= s.seats}
                onClick={() => count(people + 1)}
              >
                <Plus />
              </Button>
            </div>
          ) : null}
          {s.staff.length ? (
            <div role="radiogroup" aria-label="With whom" className="flex flex-wrap gap-2">
              {[{ id: '', name: 'Anybody' }, ...s.staff].map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="radio"
                  aria-checked={x.id === staffId}
                  onClick={() => {
                    setStaffId(x.id);
                    setAt(null);
                  }}
                  className={cn(
                    'h-10 rounded-full border px-4 text-label text-text',
                    x.id === staffId
                      ? 'border-[var(--shop)] ring-1 ring-[var(--shop)]'
                      : 'border-border',
                  )}
                >
                  {x.name}
                </button>
              ))}
            </div>
          ) : null}
          <SlotPicker
            key={again}
            load={load}
            firstDay={page.firstDay}
            lastDay={page.lastDay}
            value={at}
            showLeft={s.seats > 1}
            onPick={(x) => {
              setAt(x);
              setError(null);
            }}
          />
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <ShopButton className="w-full" disabled={!at} onClick={() => setStep('details')}>
            {at ? `Go on with ${visitWhen(at, page.timeZone).split(' (')[0]}` : 'Choose a time'}
          </ShopButton>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(e) => void book(e)}
          className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5"
        >
          <div className="rounded-xl bg-surface-sunken p-3 text-label text-text">
            <p className="font-semibold">{visitWhen(at!, page.timeZone)}</p>
            <p className="text-text-muted">
              {[
                people > 1 ? `${people} people` : '',
                s.staff.find((x) => x.id === staffId)?.name ?? '',
                price === null
                  ? 'Ask us for the price'
                  : price
                    ? shopMoney(price, page.currency)
                    : 'Free',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          {user ? (
            <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-label text-text">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-[var(--shop)]"
                checked={signed}
                onChange={(e) => setSigned(e.target.checked)}
              />
              <span>
                Book with my SampConnect account
                <span className="block text-meta text-text-muted">
                  {page.name} sees your name and SampConnect ID and writes to you there about this
                  booking.
                </span>
              </span>
            </label>
          ) : null}
          <Field label="Name" htmlFor="b-name">
            <Input
              id="b-name"
              autoComplete="name"
              maxLength={120}
              value={who.name}
              onChange={(e) => setWho({ ...who, name: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Email"
              htmlFor="b-email"
              hint={mine ? undefined : 'We confirm and remind you here.'}
            >
              <Input
                id="b-email"
                type="email"
                autoComplete="email"
                value={who.email}
                onChange={(e) => setWho({ ...who, email: e.target.value })}
              />
            </Field>
            <Field
              label={page.needPhone || s.place === 'phone' ? 'Phone' : 'Phone (optional)'}
              htmlFor="b-phone"
            >
              <Input
                id="b-phone"
                type="tel"
                autoComplete="tel"
                maxLength={32}
                value={who.phone}
                onChange={(e) => setWho({ ...who, phone: e.target.value })}
              />
            </Field>
          </div>
          {s.place === 'customer' ? (
            <Field label="Your address" htmlFor="b-address">
              <Textarea
                id="b-address"
                rows={2}
                autoComplete="street-address"
                maxLength={500}
                value={who.address}
                onChange={(e) => setWho({ ...who, address: e.target.value })}
              />
            </Field>
          ) : null}
          <Field label="Anything we should know?" htmlFor="b-note" hint="Optional.">
            <Textarea
              id="b-note"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          {page.terms ? (
            <div className="max-h-40 overflow-auto rounded-xl border border-border p-3 text-meta text-text-muted">
              <p className="font-semibold text-text">Good to know</p>
              <p className="whitespace-pre-line">{page.terms}</p>
            </div>
          ) : null}
          <p className="text-meta text-text-muted">
            {page.changeHours
              ? `You can move or cancel it yourself until ${page.changeHours} ${page.changeHours === 1 ? 'hour' : 'hours'} before.`
              : 'You can move or cancel it yourself until it starts.'}
            {page.autoConfirm
              ? ''
              : ` ${page.name} still has to say yes; your time is kept meanwhile.`}
          </p>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <ShopButton type="submit" className="w-full" disabled={busy}>
            {busy ? 'One moment…' : page.autoConfirm ? 'Book it' : 'Ask for this time'}
          </ShopButton>
        </form>
      )}
    </div>
  );
}

function MyBookings() {
  const auth = useAuth();
  const asPerson = usePersonRequest();
  const [open, setOpen] = React.useState(false);
  const [list, setList] = React.useState<MyVisit[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  if (auth.status !== 'signed-in') return null;
  const show = () => {
    setOpen(true);
    setError(null);
    asPerson<{ bookings: MyVisit[] }>('/v1/network/bookings', undefined, 'GET').then(
      (r) => setList(r.bookings),
      (e) => setError(pageError(e)),
    );
  };
  return (
    <>
      <button
        type="button"
        onClick={show}
        className="h-10 shrink-0 rounded-xl px-3 text-label font-semibold hover:bg-white/15"
      >
        My bookings
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="My bookings"
          description="Made with your SampConnect account, at every business."
          titleClassName="[&_.sc-sign]:hidden"
        >
          {!list ? (
            <StateView state={error ? 'error' : 'loading'} description={error ?? undefined} />
          ) : list.length ? (
            <ul className="divide-y divide-border" data-testid="my-bookings">
              {list.map((b) => (
                <li key={b.link}>
                  <a href={b.link} className="flex items-center gap-3 py-3 hover:underline">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label font-semibold text-text">
                        {b.serviceName}, {b.businessName}
                      </span>
                      <span className="block text-meta text-text-muted">
                        {visitWhen(b.startsAt, b.timeZone)}
                      </span>
                    </span>
                    <span className="text-meta text-text-muted">
                      {b.status === 'pending' ? 'Waiting for a yes' : BOOKING_STEP_LABELS[b.status]}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <StateView
              state="empty"
              title="No bookings yet"
              description="Bookings you make while signed in show here."
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
