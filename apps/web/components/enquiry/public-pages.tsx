'use client';
import * as React from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Gift,
  LifeBuoy,
  MessageCircle,
  PenLine,
  ShoppingBag,
  Star,
  type LucideIcon,
} from 'lucide-react';
import {
  SendFormSchema,
  checkForm,
  type BusinessLink,
  type FormField,
  type PublicForm,
  type PublicLinks,
} from '@sampledge/contracts';
import { Field, Input, StateView, Textarea, cn } from '@sampledge/ui';
import { selectClass } from '@/components/business/select-class';
import { ShopButton, ShopShell, pageError } from '@/components/shop/shop-parts';
import { ApiFailure, apiRequest } from '@/lib/api';

/** Inside another website: that site has its own header and background. */
const useFramed = () => {
  const [framed, setFramed] = React.useState(false);
  React.useEffect(() => setFramed(window.parent !== window), []);
  return framed;
};

function Frame({
  business,
  color,
  kind,
  children,
}: {
  business: PublicForm['business'];
  color: string;
  kind: string;
  children: React.ReactNode;
}) {
  const framed = useFramed();
  return framed ? (
    <div className="min-h-dvh bg-bg p-4" style={{ '--shop': color } as React.CSSProperties}>
      {children}
    </div>
  ) : (
    <ShopShell kind={kind} name={business.name} logo={business.logo} color={color}>
      {children}
    </ShopShell>
  );
}

function Loading({ error, what }: { error: string | null; what: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg p-6">
      <StateView
        state={error ? 'error' : 'loading'}
        title={error === 'gone' ? `This ${what} is not open` : undefined}
        description={error === 'gone' ? 'Ask the business for another way.' : (error ?? undefined)}
      />
    </div>
  );
}
function usePage<T>(path: string) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    apiRequest<T>('GET', path).then(setData, (e) =>
      setError(e instanceof ApiFailure && e.status === 404 ? 'gone' : pageError(e)),
    );
  }, [path]);
  return { data, error };
}

function Question({
  f,
  value,
  onChange,
}: {
  f: FormField;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = `q-${f.id}`;
  const p = {
    id,
    value,
    'aria-required': f.required,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return (
    <Field label={f.label} htmlFor={id} hint={f.required ? undefined : 'Optional'}>
      {f.kind === 'long' ? (
        <Textarea {...p} rows={4} maxLength={3000} />
      ) : f.kind === 'choice' ? (
        <select {...p} className={selectClass}>
          <option value="">Choose</option>
          {f.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <Input
          {...p}
          type={f.kind === 'date' ? 'date' : 'text'}
          inputMode={f.kind === 'number' ? 'decimal' : undefined}
          maxLength={300}
        />
      )}
    </Field>
  );
}

/** /form/<key> */
export function EnquiryPage({ formKey }: { formKey: string }) {
  const path = `/v1/business-pages/form/${encodeURIComponent(formKey)}`;
  const { data: f, error } = usePage<PublicForm>(path);
  const [v, setV] = React.useState({ name: '', email: '', phone: '', offers: false, website: '' });
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const [bad, setBad] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const key = React.useRef('');
  if (!f) return <Loading error={error} what="form" />;
  const send = async () => {
    key.current ||= crypto.randomUUID();
    const ok = SendFormSchema.safeParse({
      ...v,
      key: key.current,
      answers,
      // The page the form is shown in, when the browser says it; never what is behind the "?".
      page: document.referrer.split(/[?#]/)[0]!.slice(0, 500),
    });
    if (!ok.success) return setBad(ok.error.issues[0]!.message);
    const checked = checkForm(f, ok.data);
    if ('problem' in checked) return setBad(checked.problem);
    setBusy(true);
    setBad(null);
    try {
      await apiRequest('POST', path, { body: ok.data });
      setDone(true);
    } catch (e) {
      setBad(pageError(e));
    }
    setBusy(false);
  };
  return (
    <Frame business={f.business} color={f.color} kind="Enquiry">
      <div
        className="mx-auto max-w-xl rounded-3xl border border-border bg-surface p-6 sm:p-8"
        data-testid="enquiry-page"
      >
        {done ? (
          <div className="text-center" role="status">
            <CheckCircle2 className="mx-auto size-10 text-success" />
            <p className="mt-3 whitespace-pre-wrap text-h3 text-text">{f.thanks}</p>
          </div>
        ) : (
          <form
            className="space-y-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <div>
              <h1 className="text-h2 text-text">{f.title}</h1>
              {f.intro ? (
                <p className="mt-1 whitespace-pre-wrap text-body text-text-muted">{f.intro}</p>
              ) : null}
            </div>
            <Field label="Name" htmlFor="q-name">
              <Input
                id="q-name"
                autoComplete="name"
                maxLength={120}
                value={v.name}
                onChange={(e) => setV({ ...v, name: e.target.value })}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              {f.email !== 'no' ? (
                <Field
                  label="Email"
                  htmlFor="q-email"
                  hint={f.email === 'optional' ? 'Optional' : undefined}
                >
                  <Input
                    id="q-email"
                    type="email"
                    autoComplete="email"
                    value={v.email}
                    onChange={(e) => setV({ ...v, email: e.target.value })}
                  />
                </Field>
              ) : null}
              {f.phone !== 'no' ? (
                <Field
                  label="Phone"
                  htmlFor="q-phone"
                  hint={f.phone === 'optional' ? 'Optional' : undefined}
                >
                  <Input
                    id="q-phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={32}
                    value={v.phone}
                    onChange={(e) => setV({ ...v, phone: e.target.value })}
                  />
                </Field>
              ) : null}
            </div>
            {f.fields.map((x) => (
              <Question
                key={x.id}
                f={x}
                value={answers[x.id] ?? ''}
                onChange={(a) => setAnswers({ ...answers, [x.id]: a })}
              />
            ))}
            {/* Only programs fill this in: people never see it. */}
            <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
              <label>
                Website
                <input
                  tabIndex={-1}
                  autoComplete="off"
                  value={v.website}
                  onChange={(e) => setV({ ...v, website: e.target.value })}
                />
              </label>
            </div>
            {f.offers && f.email !== 'no' ? (
              <label className="flex items-start gap-2 text-label text-text">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-[var(--shop)]"
                  checked={v.offers}
                  onChange={(e) => setV({ ...v, offers: e.target.checked })}
                />
                {f.offers}
              </label>
            ) : null}
            {bad ? (
              <p role="alert" className="text-label text-danger">
                {bad}
              </p>
            ) : null}
            <ShopButton type="submit" disabled={busy} className="w-full">
              {f.button}
            </ShopButton>
            <p className="text-meta text-text-subtle">
              {f.business.name} gets what you write here, to answer you.
            </p>
          </form>
        )}
      </div>
    </Frame>
  );
}

const ICON: Record<BusinessLink['kind'], LucideIcon> = {
  shop: ShoppingBag,
  bookings: CalendarCheck,
  points: Gift,
  feedback: Star,
  chat: MessageCircle,
  form: PenLine,
  help: LifeBuoy,
};

/** /links/<slug> */
export function LinksPage({ slug }: { slug: string }) {
  const { data: p, error } = usePage<PublicLinks>(
    `/v1/business-pages/links/${encodeURIComponent(slug)}`,
  );
  const framed = useFramed();
  React.useEffect(() => {
    if (p) document.title = p.title || p.business.name;
  }, [p]);
  if (!p) return <Loading error={error} what="page" />;
  const b = p.business;
  return (
    <Frame business={b} color={p.color} kind="Links">
      <div className="mx-auto max-w-md space-y-5 text-center" data-testid="links-page">
        <div>
          <h1 className="text-h1 text-text">{p.title || b.name}</h1>
          {p.text ? (
            <p className="mt-1 whitespace-pre-wrap text-body text-text-muted">{p.text}</p>
          ) : null}
        </div>
        <ul className="space-y-3">
          {p.links.map((l) => {
            const Icon = ICON[l.kind];
            return (
              <li key={l.url}>
                <a
                  href={new URL(l.url).pathname}
                  // A shop inside somebody's small box is no use: it opens on its own.
                  target={framed ? '_blank' : undefined}
                  rel="noreferrer"
                  className={cn(
                    'flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 text-start text-label font-semibold text-text shadow-sm transition-colors hover:border-[var(--shop)]',
                  )}
                >
                  <Icon className="size-5 shrink-0 text-[var(--shop)]" />
                  <span className="min-w-0 flex-1">{l.label}</span>
                  <ChevronRight className="size-4 text-text-subtle rtl:rotate-180" />
                </a>
              </li>
            );
          })}
        </ul>
        {!p.links.length ? (
          <p className="text-label text-text-muted">Nothing is open here yet.</p>
        ) : null}
        <address className="text-label not-italic text-text-muted">
          {b.address ? <span className="block whitespace-pre-wrap">{b.address}</span> : null}
          {b.phone ? (
            <a className="block hover:underline" href={`tel:${b.phone.replace(/[^+\d]/g, '')}`}>
              {b.phone}
            </a>
          ) : null}
          {b.email ? (
            <a className="block hover:underline" href={`mailto:${b.email}`}>
              {b.email}
            </a>
          ) : null}
        </address>
      </div>
    </Frame>
  );
}
