'use client';
import * as React from 'react';
import { CalendarCheck, Clock, Copy, Plus, X } from 'lucide-react';
import {
  BookingServiceSchema,
  BookingSettingsSchema,
  DAY_NAMES,
  REMINDER_HOURS,
  SERVICE_PLACES,
  SERVICE_PLACE_LABELS,
  SHOP_CURRENCIES,
  howLong,
  shopMoney,
  type BookingServiceItem,
  type BookingServiceInput,
  type BookingSettings,
  type BookingsHome,
  type OpenHours,
  type ServicePlace,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Switch,
  Textarea,
  TimeSelect,
  cn,
  useToast,
} from '@sampledge/ui';
import type { BookingsApi } from '@/lib/bookings';
import { shopError } from '@/lib/shop';
import { selectClass } from './chatbot-screen';
import { MoneyInput, SureButton } from './shop-parts';

const COLORS = ['#4338CA', '#0F6B4F', '#0369A1', '#BE123C', '#C2410C', '#0F172A'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const check = 'size-4 accent-[var(--color-accent)]';
type Props = { api: BookingsApi; home: BookingsHome; onHome: (h: BookingsHome) => void };

/** A whole number; `null` while the field is empty. */
function NumberInput({
  id,
  value,
  onChange,
  ...rest
}: { id: string; value: number; onChange: (n: number) => void } & Omit<
  React.ComponentProps<typeof Input>,
  'id' | 'value' | 'onChange'
>) {
  const [text, setText] = React.useState(String(value));
  React.useEffect(() => setText((t) => (Number(t || 0) === value ? t : String(value))), [value]);
  return (
    <Input
      {...rest}
      id={id}
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '').slice(0, 5);
        setText(t);
        onChange(Number(t || 0));
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

/** Opening times by day, each day with as many parts as needed (a break is a gap). */
function HoursEditor({ value, onChange }: { value: OpenHours; onChange: (h: OpenHours) => void }) {
  const set = (i: number, patch: Partial<OpenHours[number]>) =>
    onChange(value.map((h, j) => (j === i ? { ...h, ...patch } : h)));
  return (
    <ul className="divide-y divide-border rounded-xl border border-border">
      {WEEK.map((day) => {
        const parts = value.map((h, i) => ({ ...h, i })).filter((h) => h.day === day);
        const last = parts.at(-1);
        return (
          <li key={day} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-3 py-2">
            <label className="flex h-10 w-32 items-center gap-2 text-label text-text">
              <input
                type="checkbox"
                className={check}
                checked={parts.length > 0}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...value, { day, start: '10:00', end: '18:00' }]
                      : value.filter((h) => h.day !== day),
                  )
                }
              />
              {DAY_NAMES[day]}
            </label>
            <div className="min-w-0 flex-1 space-y-2">
              {parts.map((h) => (
                <div key={h.i} className="flex items-center gap-2">
                  <TimeSelect
                    aria-label={`${DAY_NAMES[day]} from`}
                    className="w-28"
                    value={h.start}
                    onChange={(e) => set(h.i, { start: e.target.value })}
                  />
                  <span className="text-meta text-text-subtle">to</span>
                  <TimeSelect
                    aria-label={`${DAY_NAMES[day]} until`}
                    className="w-28"
                    value={h.end}
                    onChange={(e) => set(h.i, { end: e.target.value })}
                  />
                  {parts.length > 1 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label="Remove this part"
                      onClick={() => onChange(value.filter((_, j) => j !== h.i))}
                    >
                      <X />
                    </Button>
                  ) : null}
                </div>
              ))}
              {!parts.length ? (
                <span className="flex h-10 items-center text-meta text-text-subtle">Closed</span>
              ) : null}
            </div>
            {last && last.end < '22:00' ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`Another part on ${DAY_NAMES[day]}`}
                title="Add a part, for example after a break"
                onClick={() => {
                  const h = Number(last.end.slice(0, 2)) + 1;
                  const at = (n: number) => `${String(n).padStart(2, '0')}:00`;
                  onChange([...value, { day, start: at(h), end: at(Math.min(23, h + 2)) }]);
                }}
              >
                <Plus />
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

// ─── services ─────────────────────────────────────────────────────────────

export function BookingServices({
  api,
  home,
  onHome,
  onCopy,
}: Props & { onCopy: (text: string, title: string) => void }) {
  const [editing, setEditing] = React.useState<BookingServiceItem | 'new' | null>(null);
  const full = home.maxServices !== null && home.services.length >= home.maxServices;
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6" data-testid="booking-services">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-label text-text-muted">
          What customers can book: an appointment, a class, a table, a room.
        </p>
        {full ? (
          <span className="text-meta text-warning">
            All {home.maxServices} services your plan includes are used.
          </span>
        ) : null}
        {home.canManage ? (
          <Button size="sm" disabled={full} onClick={() => setEditing('new')}>
            <Plus /> Add a service
          </Button>
        ) : null}
      </div>
      {home.services.length ? (
        <ul className="space-y-3">
          {home.services.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4"
            >
              <span className="min-w-0 flex-1 basis-60">
                <span className="flex items-center gap-2 text-label font-semibold text-text">
                  <span className="truncate">{s.name}</span>
                  {s.live ? null : <Badge tone="neutral">Hidden</Badge>}
                </span>
                <span className="block text-meta text-text-muted">
                  {[
                    howLong(s.minutes),
                    s.price === null
                      ? 'price on request'
                      : s.price
                        ? shopMoney(s.price, home.settings.currency)
                        : 'free',
                    s.seats > 1 ? `${s.seats} places` : '',
                    SERVICE_PLACE_LABELS[s.place],
                    home.staff
                      .filter((x) => s.staffIds.includes(x.userId))
                      .map((x) => x.name)
                      .join(', '),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span className="block text-meta text-text-subtle">{s.upcoming} coming up</span>
              </span>
              {home.settings.open && s.live ? (
                <Button size="sm" variant="ghost" onClick={() => onCopy(s.url, 'Link copied')}>
                  <Copy /> Link
                </Button>
              ) : null}
              {home.canManage ? (
                <Button size="sm" variant="secondary" onClick={() => setEditing(s)}>
                  Change
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <StateView
          state="empty"
          title="No services yet"
          description="Add what customers can book: its length, price and who does it."
        />
      )}
      {editing ? (
        <ServiceEditor
          api={api}
          home={home}
          service={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onHome={(h) => {
            onHome(h);
            setEditing(null);
          }}
        />
      ) : null}
    </div>
  );
}

type Draft = Required<BookingServiceInput>;
const BLANK: Draft = {
  name: '',
  description: '',
  minutes: 30,
  bufferMinutes: 0,
  stepMinutes: 30,
  seats: 1,
  price: null,
  staffIds: [],
  chooseStaff: false,
  place: 'business',
  placeText: '',
  hours: null,
  productId: null,
  live: true,
};

function ServiceEditor({
  api,
  home,
  service,
  onHome,
  onClose,
}: Props & { service: BookingServiceItem | null; onClose: () => void }) {
  const { toast } = useToast();
  const [d, setD] = React.useState<Draft>(service ?? BLANK);
  const [priceOk, setPriceOk] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const set = (x: Partial<Draft>) => setD((cur) => ({ ...cur, ...x }));
  const go = async (what: () => Promise<BookingsHome>, title: string) => {
    setBusy(true);
    setError(null);
    try {
      onHome(await what());
      toast({ title, tone: 'success' });
    } catch (e) {
      setError(shopError(e));
      setBusy(false);
    }
  };
  const save = () => {
    const ok = BookingServiceSchema.safeParse(d);
    if (!ok.success || !priceOk)
      return setError(ok.error?.issues[0]!.message ?? 'Check the price.');
    void go(() => api.saveService(service?.id ?? null, ok.data), 'Saved');
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={service ? 'Change the service' : 'Add a service'}
        description="Bookings already made keep their time and price."
        className="max-h-[92dvh] w-[min(720px,calc(100vw-2rem))]"
      >
        <form
          noValidate
          className="space-y-4"
          data-testid="service-editor"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Field label="Name" htmlFor="v-name">
            <Input
              id="v-name"
              value={d.name}
              maxLength={120}
              placeholder="Haircut, table for dinner, yoga class"
              onChange={(e) => set({ name: e.target.value })}
            />
          </Field>
          <Field label="Description" htmlFor="v-text" hint="Optional.">
            <Textarea
              id="v-text"
              rows={2}
              maxLength={2000}
              value={d.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Length (minutes)" htmlFor="v-min">
              <NumberInput id="v-min" value={d.minutes} onChange={(minutes) => set({ minutes })} />
            </Field>
            <Field label="Free after it (minutes)" htmlFor="v-buf" hint="To clean up or travel.">
              <NumberInput
                id="v-buf"
                value={d.bufferMinutes}
                onChange={(bufferMinutes) => set({ bufferMinutes })}
              />
            </Field>
            <Field label="Offer a start every" htmlFor="v-step">
              <select
                id="v-step"
                className={selectClass}
                value={d.stepMinutes}
                onChange={(e) => set({ stepMinutes: Number(e.target.value) })}
              >
                {[...new Set([5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, d.stepMinutes])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      {howLong(n)}
                    </option>
                  ))}
              </select>
            </Field>
            <Field
              label={`Price (${home.settings.currency})`}
              htmlFor="v-price"
              hint="For one person. Empty: ask for the price."
            >
              <MoneyInput
                id="v-price"
                value={d.price}
                currency={home.settings.currency}
                onChange={(price, ok) => {
                  set({ price });
                  setPriceOk(ok);
                }}
              />
            </Field>
            <Field label="Places at one time" htmlFor="v-seats" hint="More than 1 for a class.">
              <NumberInput id="v-seats" value={d.seats} onChange={(seats) => set({ seats })} />
            </Field>
            {home.products.length ? (
              <Field label="Product" htmlFor="v-prod" hint="What “Make an order” sells.">
                <select
                  id="v-prod"
                  className={selectClass}
                  value={d.productId ?? ''}
                  onChange={(e) => set({ productId: e.target.value || null })}
                >
                  <option value="">None</option>
                  {home.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Where" htmlFor="v-where">
              <select
                id="v-where"
                className={selectClass}
                value={d.place}
                onChange={(e) => set({ place: e.target.value as ServicePlace, placeText: '' })}
              >
                {SERVICE_PLACES.map((p) => (
                  <option key={p} value={p}>
                    {SERVICE_PLACE_LABELS[p]}
                  </option>
                ))}
              </select>
            </Field>
            {d.place === 'business' || d.place === 'online' ? (
              <Field
                label={d.place === 'online' ? 'Your meeting link' : 'Address'}
                htmlFor="v-ptext"
                hint={
                  d.place === 'online'
                    ? 'Told once the booking is confirmed.'
                    : 'Empty: the address of your business profile.'
                }
              >
                <Input
                  id="v-ptext"
                  value={d.placeText}
                  maxLength={500}
                  placeholder={d.place === 'online' ? 'https://' : ''}
                  onChange={(e) => set({ placeText: e.target.value })}
                />
              </Field>
            ) : null}
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-label text-text">Who does it</legend>
            <div className="flex flex-wrap gap-2">
              {home.staff.map((s) => (
                <label
                  key={s.userId}
                  className="flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-label text-text"
                >
                  <input
                    type="checkbox"
                    className={check}
                    checked={d.staffIds.includes(s.userId)}
                    onChange={(e) =>
                      set({
                        staffIds: e.target.checked
                          ? [...d.staffIds, s.userId]
                          : d.staffIds.filter((x) => x !== s.userId),
                      })
                    }
                  />
                  {s.name}
                </label>
              ))}
            </div>
            <p className="text-meta text-text-subtle">
              {d.staffIds.length
                ? 'Only times when one of them is free are offered. Their meetings and days off count. The customer reads the name on the booking.'
                : 'Nobody in particular: only the places are counted. People need Bookings to be listed here.'}
            </p>
            {d.staffIds.length > 1 ? (
              <label className="flex items-center gap-2 text-label text-text">
                <input
                  type="checkbox"
                  className={check}
                  checked={d.chooseStaff}
                  onChange={(e) => set({ chooseStaff: e.target.checked })}
                />
                Customers may choose the person
              </label>
            ) : null}
          </fieldset>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-label text-text">
              <input
                type="checkbox"
                className={check}
                checked={d.hours !== null}
                onChange={(e) => set({ hours: e.target.checked ? home.settings.hours : null })}
              />
              Its own times, other than your opening times
            </label>
            {d.hours ? <HoursEditor value={d.hours} onChange={(hours) => set({ hours })} /> : null}
          </div>
          <label className="flex items-center gap-2 text-label text-text">
            <Switch
              checked={d.live}
              onChange={(live) => set({ live })}
              label="On the booking page"
            />
            {d.live ? 'On the booking page' : 'Hidden: only your team can book it'}
          </label>
          {error ? (
            <p role="alert" className="text-label text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex items-center gap-2 border-t border-border pt-4">
            {service && !service.upcoming ? (
              <SureButton
                sure="Press again to delete"
                disabled={busy}
                onSure={() => void go(() => api.deleteService(service.id), 'Deleted')}
              >
                Delete
              </SureButton>
            ) : service ? (
              <span className="text-meta text-text-subtle">
                It has {service.upcoming} coming up, so it can’t be deleted. Hide it instead.
              </span>
            ) : null}
            <span className="flex-1" />
            <Button type="button" variant="ghost" onClick={onClose}>
              Not now
            </Button>
            <Button type="submit" disabled={busy}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── settings ─────────────────────────────────────────────────────────────

function Card({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <h2 className="flex items-center gap-2 text-label font-semibold text-text">
        <Icon className="size-4 text-text-subtle" /> {title}
      </h2>
      {children}
    </section>
  );
}

const before = (n: number) => (n % 24 || n < 24 ? `${n} h` : n === 24 ? '1 day' : `${n / 24} days`);

export function BookingSetup({ api, home, onHome }: Props) {
  const { toast } = useToast();
  const [d, setD] = React.useState(home.settings);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [off, setOff] = React.useState({ date: '', label: '' });
  const base = React.useRef(JSON.stringify(d));
  const zones = React.useMemo(() => Intl.supportedValuesOf('timeZone'), []);
  // Changed on another device: follow it, unless this form has changes of its own.
  React.useEffect(() => {
    setD((mine) => (JSON.stringify(mine) === base.current ? home.settings : mine));
    base.current = JSON.stringify(home.settings);
  }, [home.settings]);
  const dirty = !home.ready || JSON.stringify(d) !== JSON.stringify(home.settings);
  const set = (x: Partial<BookingSettings>) => setD((cur) => ({ ...cur, ...x }));
  const save = async () => {
    const ok = BookingSettingsSchema.safeParse(d);
    if (!ok.success) return setError(ok.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      const h = await api.saveSettings(ok.data);
      setD(h.settings);
      onHome(h);
      toast({ title: 'Saved', tone: 'success' });
    } catch (e) {
      setError(shopError(e));
    } finally {
      setBusy(false);
    }
  };
  const origin = home.url.split('/bookings/')[0];
  return (
    <fieldset
      disabled={!home.canManage}
      className="mx-auto grid max-w-6xl items-start gap-4 p-4 md:p-6 lg:grid-cols-2"
      data-testid="booking-setup"
    >
      {!home.canManage ? (
        <p className="text-meta text-text-muted lg:col-span-2">
          Only a Business manager can change these.
        </p>
      ) : null}
      <Card title="The page" icon={CalendarCheck}>
        <label className="flex items-center gap-2 text-label text-text">
          <Switch checked={d.open} onChange={(open) => set({ open })} label="Page is open" />
          {d.open ? 'Open: anybody with the link can book' : 'Closed: only your team can book'}
        </label>
        <Field label="Address" htmlFor="k-slug" hint={`${origin}/bookings/${d.slug}`}>
          <Input
            id="k-slug"
            value={d.slug}
            maxLength={40}
            onChange={(e) => set({ slug: e.target.value.toLowerCase() })}
          />
        </Field>
        <Field label="Title" htmlFor="k-title" hint="Empty: your business name.">
          <Input
            id="k-title"
            value={d.title}
            maxLength={80}
            onChange={(e) => set({ title: e.target.value })}
          />
        </Field>
        <Field label="Welcome text" htmlFor="k-intro">
          <Textarea
            id="k-intro"
            rows={2}
            maxLength={400}
            value={d.intro}
            onChange={(e) => set({ intro: e.target.value })}
          />
        </Field>
        <Field
          label="Good to know"
          htmlFor="k-terms"
          hint="Shown before they book: what to bring, what happens when somebody does not come."
        >
          <Textarea
            id="k-terms"
            rows={3}
            maxLength={4000}
            value={d.terms}
            onChange={(e) => set({ terms: e.target.value })}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Colour">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${c}`}
              aria-pressed={d.color.toUpperCase() === c}
              onClick={() => set({ color: c })}
              className={cn(
                'size-8 rounded-full ring-offset-2 ring-offset-surface',
                d.color.toUpperCase() === c && 'ring-2 ring-accent',
              )}
              style={{ background: c }}
            />
          ))}
          <input
            type="color"
            aria-label="Another colour"
            value={d.color}
            onChange={(e) => set({ color: e.target.value })}
            className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent"
          />
        </div>
      </Card>
      <Card title="Opening times" icon={Clock}>
        <HoursEditor value={d.hours} onChange={(hours) => set({ hours })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Time zone" htmlFor="k-zone">
            <select
              id="k-zone"
              className={selectClass}
              value={d.timeZone}
              onChange={(e) => set({ timeZone: e.target.value })}
            >
              {[...new Set([d.timeZone, ...zones])].map((z) => (
                <option key={z} value={z}>
                  {z.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Currency" htmlFor="k-cur">
            <select
              id="k-cur"
              className={selectClass}
              value={d.currency}
              onChange={(e) => set({ currency: e.target.value as BookingSettings['currency'] })}
            >
              {SHOP_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="text-label text-text">Days off</p>
        {d.daysOff.length ? (
          <ul className="flex flex-wrap gap-2">
            {d.daysOff.map((x) => (
              <li
                key={x.date}
                className="flex items-center gap-1 rounded-full border border-border ps-3 text-meta text-text"
              >
                {x.date}
                {x.label ? `, ${x.label}` : ''}
                <button
                  type="button"
                  aria-label={`Remove ${x.date}`}
                  className="grid size-8 place-items-center text-text-subtle hover:text-text"
                  onClick={() => set({ daysOff: d.daysOff.filter((y) => y.date !== x.date) })}
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            aria-label="Day off"
            className="w-40"
            value={off.date}
            onChange={(e) => setOff({ ...off, date: e.target.value })}
          />
          <Input
            aria-label="Why"
            placeholder="Why, for your team"
            className="w-44"
            maxLength={60}
            value={off.label}
            onChange={(e) => setOff({ ...off, label: e.target.value })}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!off.date}
            onClick={() => {
              set({
                daysOff: [...d.daysOff.filter((x) => x.date !== off.date), off].sort((a, b) =>
                  a.date.localeCompare(b.date),
                ),
              });
              setOff({ date: '', label: '' });
            }}
          >
            Add
          </Button>
        </div>
      </Card>
      <Card title="Rules" icon={CalendarCheck}>
        <label className="flex items-center gap-2 text-label text-text">
          <Switch
            checked={d.autoConfirm}
            onChange={(autoConfirm) => set({ autoConfirm })}
            label="Confirm by itself"
          />
          {d.autoConfirm
            ? 'A booking is confirmed at once'
            : 'Your team says yes to every booking; the time is kept meanwhile'}
        </label>
        <label className="flex items-center gap-2 text-label text-text">
          <input
            type="checkbox"
            className={check}
            checked={d.needPhone}
            onChange={(e) => set({ needPhone: e.target.checked })}
          />
          Customers must give a phone number
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Book at least (hours before)" htmlFor="k-notice">
            <NumberInput
              id="k-notice"
              value={d.noticeHours}
              onChange={(noticeHours) => set({ noticeHours })}
            />
          </Field>
          <Field label="At most (days ahead)" htmlFor="k-horizon">
            <NumberInput
              id="k-horizon"
              value={d.horizonDays}
              onChange={(horizonDays) => set({ horizonDays })}
            />
          </Field>
          <Field label="Move or cancel until (hours before)" htmlFor="k-change">
            <NumberInput
              id="k-change"
              value={d.changeHours}
              onChange={(changeHours) => set({ changeHours })}
            />
          </Field>
        </div>
      </Card>
      <Card title="Reminders" icon={Clock}>
        <p className="text-meta text-text-muted">
          Sent before a confirmed booking, in the SampConnect chat or by email. Up to three.
        </p>
        <div className="flex flex-wrap gap-2">
          {REMINDER_HOURS.map((n) => {
            const on = d.reminders.includes(n);
            return (
              <button
                key={n}
                type="button"
                aria-pressed={on}
                disabled={!on && d.reminders.length >= 3}
                onClick={() =>
                  set({ reminders: on ? d.reminders.filter((x) => x !== n) : [...d.reminders, n] })
                }
                className={cn(
                  'h-9 rounded-full border px-3 text-label disabled:opacity-50',
                  on ? 'border-accent bg-accent-soft text-accent' : 'border-border text-text-muted',
                )}
              >
                {before(n)}
              </button>
            );
          })}
        </div>
      </Card>
      {home.canManage ? (
        <div className="sticky bottom-0 flex items-center gap-3 border-t border-border bg-bg py-3 lg:col-span-2">
          {error ? (
            <p role="alert" className="flex-1 text-label text-danger">
              {error}
            </p>
          ) : (
            <span className="flex-1 text-meta text-text-subtle">
              {dirty ? 'Not saved yet.' : ''}
            </span>
          )}
          <Button disabled={!dirty || busy} onClick={() => void save()}>
            Save
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}
