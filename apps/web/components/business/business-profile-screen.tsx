'use client';
import * as React from 'react';
import { Clock, Globe, Mail, MapPin, Phone, Save, Store } from 'lucide-react';
import {
  BUSINESS_CATEGORIES,
  BusinessProfileSchema,
  DAY_NAMES,
  isOpenAt,
  type BusinessHours,
  type BusinessProfile,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Field,
  Input,
  StateView,
  Textarea,
  useToast,
  TimeSelect,
} from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useBusinessApi, useBusinessChange } from '@/lib/business';

type Loaded = BusinessProfile & { canEdit: boolean };
type Draft = {
  name: string;
  category: string;
  description: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  timezone: string;
  hours: BusinessHours[];
};

const errText = (e: unknown) =>
  e instanceof ApiFailure ? e.message : 'Something went wrong. Try again.';

const toDraft = (p: BusinessProfile): Draft => ({
  name: p.name,
  category: p.category ?? '',
  description: p.description ?? '',
  email: p.email ?? '',
  phone: p.phone ?? '',
  website: p.website ?? '',
  address: p.address ?? '',
  timezone: p.timezone ?? '',
  hours: p.hours,
});

const WEEKDAYS: BusinessHours[] = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
  day,
  closed: day === 0,
  open: '09:00',
  close: '18:00',
}));

/** Business side → Business profile: how customers see the business (docs/business.md). */
export function BusinessProfileScreen() {
  const api = useBusinessApi();
  const { toast } = useToast();
  const [profile, setProfile] = React.useState<Loaded | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const dirtyRef = React.useRef(false);

  const load = React.useCallback(() => {
    api
      .profile()
      .then((p) => {
        setProfile(p);
        // A change from another device doesn't wipe what you are typing.
        if (!dirtyRef.current) setDraft(toDraft(p));
        setError(null);
      })
      .catch((e) => setError(errText(e)));
  }, [api]);
  React.useEffect(load, [load]);
  useBusinessChange(['profile'], load);

  if (!profile || !draft)
    return (
      <main className="min-w-0 flex-1 overflow-y-auto">
        {error ? (
          <StateView
            state="error"
            description={error}
            action={
              <Button size="sm" variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            }
          />
        ) : (
          <StateView state="loading" title="Loading business profile" />
        )}
      </main>
    );

  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(profile));
  dirtyRef.current = dirty;
  const edit = profile.canEdit;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v });

  const save = async () => {
    const parsed = BusinessProfileSchema.safeParse(draft);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const i of parsed.error.issues) errs[String(i.path[0])] ??= i.message;
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const p = await api.saveProfile(draft);
      dirtyRef.current = false;
      setProfile(p);
      setDraft(toDraft(p));
      toast({ title: 'Business profile saved', tone: 'success' });
    } catch (e) {
      toast({ title: 'Couldn’t save the profile', description: errText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const now = new Date();
  const open = isOpenAt(
    profile.hours,
    now.getDay(),
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
  );

  return (
    <main
      className="min-w-0 flex-1 overflow-y-auto px-4 pb-24 pt-5 sm:px-8 md:pb-10"
      data-testid="business-profile"
    >
      <div className="mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-[1fr_320px]">
        <div>
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-h2 text-text">Business profile</h1>
              <p className="mt-1 text-label font-normal text-text-muted">
                What customers see about your business. Only the owner and people allowed to manage
                Business can change it.
              </p>
            </div>
            {edit ? (
              <Button disabled={!dirty || busy} onClick={() => void save()}>
                <Save /> {busy ? 'Saving…' : 'Save'}
              </Button>
            ) : null}
          </div>

          <fieldset disabled={!edit} className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Business name" htmlFor="bp-name" error={fieldErrors.name}>
              <Input
                id="bp-name"
                value={draft.name}
                onChange={(e) => set('name', e.target.value)}
              />
            </Field>
            <Field label="Category" htmlFor="bp-cat">
              <select
                id="bp-cat"
                value={draft.category}
                onChange={(e) => set('category', e.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-body text-text"
              >
                <option value="">Choose a category</option>
                {BUSINESS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="About the business" htmlFor="bp-desc" error={fieldErrors.description}>
                <Textarea
                  id="bp-desc"
                  rows={3}
                  maxLength={512}
                  value={draft.description}
                  onChange={(e) => set('description', e.target.value)}
                />
              </Field>
            </div>
            <Field label="Email" htmlFor="bp-email" error={fieldErrors.email}>
              <Input
                id="bp-email"
                type="email"
                value={draft.email}
                onChange={(e) => set('email', e.target.value)}
              />
            </Field>
            <Field label="Phone" htmlFor="bp-phone" error={fieldErrors.phone}>
              <Input
                id="bp-phone"
                type="tel"
                value={draft.phone}
                onChange={(e) => set('phone', e.target.value)}
              />
            </Field>
            <Field label="Website" htmlFor="bp-web" error={fieldErrors.website}>
              <Input
                id="bp-web"
                placeholder="https://"
                value={draft.website}
                onChange={(e) => set('website', e.target.value)}
              />
            </Field>
            <Field label="Time zone" htmlFor="bp-tz" hint="For example Asia/Kolkata">
              <Input
                id="bp-tz"
                value={draft.timezone}
                onChange={(e) => set('timezone', e.target.value)}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Address" htmlFor="bp-addr">
                <Input
                  id="bp-addr"
                  value={draft.address}
                  onChange={(e) => set('address', e.target.value)}
                />
              </Field>
            </div>
          </fieldset>

          <section className="mt-6">
            <div className="flex items-center gap-2">
              <h2 className="text-label text-text">Business hours</h2>
              {edit && !draft.hours.length ? (
                <Button size="sm" variant="secondary" onClick={() => set('hours', WEEKDAYS)}>
                  Add hours
                </Button>
              ) : null}
              {edit && draft.hours.length ? (
                <Button size="sm" variant="ghost" onClick={() => set('hours', [])}>
                  Remove hours
                </Button>
              ) : null}
            </div>
            {fieldErrors.hours ? (
              <p className="mt-1 text-meta text-danger">{fieldErrors.hours}</p>
            ) : null}
            {draft.hours.length ? (
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border bg-surface">
                {draft.hours.map((h, i) => {
                  const up = (patch: Partial<BusinessHours>) =>
                    set(
                      'hours',
                      draft.hours.map((x, j) => (j === i ? { ...x, ...patch } : x)),
                    );
                  return (
                    <li key={h.day} className="flex flex-wrap items-center gap-3 px-4 py-2">
                      <span className="w-28 text-label text-text">{DAY_NAMES[h.day]}</span>
                      <label className="flex items-center gap-2 text-meta text-text-muted">
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--color-accent)]"
                          checked={!h.closed}
                          disabled={!edit}
                          onChange={(e) => up({ closed: !e.target.checked })}
                        />
                        Open
                      </label>
                      {!h.closed ? (
                        <>
                          <TimeSelect
                            aria-label={`${DAY_NAMES[h.day]} opens`}
                            value={h.open}
                            disabled={!edit}
                            onChange={(e) => up({ open: e.target.value })}
                            className="w-32"
                          />
                          <span className="text-meta text-text-subtle">to</span>
                          <TimeSelect
                            aria-label={`${DAY_NAMES[h.day]} closes`}
                            value={h.close}
                            disabled={!edit}
                            onChange={(e) => up({ close: e.target.value })}
                            className="w-32"
                          />
                        </>
                      ) : (
                        <span className="text-meta text-text-subtle">Closed</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2 text-meta text-text-subtle">No hours set.</p>
            )}
          </section>
          {profile.updatedAt ? (
            <p className="mt-4 text-meta text-text-subtle">
              Last changed {new Date(profile.updatedAt).toLocaleString()}
              {profile.updatedByName ? ` by ${profile.updatedByName}` : ''}.
            </p>
          ) : null}
        </div>

        {/* Live preview of the saved profile, as a customer sees it. */}
        <aside aria-label="Preview" className="lg:sticky lg:top-0 lg:self-start">
          <p className="mb-2 text-meta uppercase tracking-wide text-text-subtle">Preview</p>
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
            <div className="h-20 bg-[linear-gradient(135deg,#0f766e_0%,#1e3a8a_100%)]" />
            <div className="-mt-8 px-4 pb-4">
              <span className="grid size-16 place-items-center rounded-2xl border-4 border-surface bg-[#0f766e] text-white">
                <Store className="size-7" />
              </span>
              <h2 className="mt-2 text-h3 text-text">{profile.name}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {profile.category ? <Badge tone="neutral">{profile.category}</Badge> : null}
                {open === null ? null : (
                  <Badge tone={open ? 'success' : 'warning'}>
                    {open ? 'Open now' : 'Closed now'}
                  </Badge>
                )}
              </div>
              {profile.description ? (
                <p className="mt-2 text-body text-text-muted">{profile.description}</p>
              ) : null}
              <ul className="mt-3 grid gap-1.5 text-meta text-text-muted">
                {profile.email ? (
                  <li className="flex items-center gap-2">
                    <Mail className="size-3.5" /> {profile.email}
                  </li>
                ) : null}
                {profile.phone ? (
                  <li className="flex items-center gap-2">
                    <Phone className="size-3.5" /> {profile.phone}
                  </li>
                ) : null}
                {profile.website ? (
                  <li className="flex items-center gap-2">
                    <Globe className="size-3.5" />
                    <a
                      href={profile.website}
                      target="_blank"
                      rel="noreferrer"
                      className="underline"
                    >
                      {profile.website.replace(/^https?:\/\//, '')}
                    </a>
                  </li>
                ) : null}
                {profile.address ? (
                  <li className="flex items-center gap-2">
                    <MapPin className="size-3.5" /> {profile.address}
                  </li>
                ) : null}
                {profile.hours.length ? (
                  <li className="flex items-center gap-2">
                    <Clock className="size-3.5" />
                    {profile.hours.filter((h) => !h.closed).length} days a week
                    {profile.timezone ? ` (${profile.timezone})` : ''}
                  </li>
                ) : null}
              </ul>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
