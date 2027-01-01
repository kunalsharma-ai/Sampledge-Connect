'use client';
import { SendTicketSchema, type PublicHelp } from '@sampledge/contracts';
import { Button, Field, Input, Textarea } from '@sampledge/ui';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { selectClass } from '@/components/business/select-class';
import { ApiFailure, apiRequest } from '@/lib/api';

const EMPTY = { name: '', email: '', phone: '', subject: '', text: '', categoryId: '', website: '' }; // prettier-ignore

/**
 * A request to the SampConnect team. It becomes a ticket of the support page chosen in the Console
 * (docs/support-tickets.md): stored, numbered, given to a person, and followed by its own link.
 */
export function RequestForm({ desk, compact }: { desk: string; compact?: boolean }) {
  const t = useT();
  const id = React.useId();
  const path = `/v1/support-pages/${encodeURIComponent(desk)}`;
  const [page, setPage] = React.useState<PublicHelp | null>(null);
  const [v, setV] = React.useState(EMPTY);
  const [bad, setBad] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<{ link: string | null } | null>(null);
  const key = React.useRef('');
  const said = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    apiRequest<PublicHelp>('GET', path).then(setPage, () => undefined);
  }, [path]);
  React.useEffect(() => {
    if (done) said.current?.focus();
  }, [done]);
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => {
    const { value } = e.target;
    setV((x) => ({ ...x, [k]: value }));
  };
  const send = async () => {
    key.current ||= crypto.randomUUID();
    const ok = SendTicketSchema.safeParse({
      ...v,
      key: key.current,
      categoryId: v.categoryId || null,
    });
    if (!ok.success) return setBad(ok.error.issues[0]!.message);
    if (!ok.data.email) return setBad('Enter your email');
    setBusy(true);
    setBad(null);
    try {
      setDone(
        await apiRequest<{ link: string | null }>('POST', `${path}/tickets`, { body: ok.data }),
      );
    } catch (e) {
      setBad(
        e instanceof ApiFailure && !e.transient
          ? e.error.message
          : 'Couldn’t send it. Check your connection and try again.',
      );
    }
    setBusy(false);
  };
  if (done)
    return (
      <div ref={said} tabIndex={-1} role="status" className="outline-none" data-testid="asked">
        <CheckCircle2 className="size-9 text-success" aria-hidden />
        <h3 className="mt-3 text-h3 text-text">{t('We have your request')}</h3>
        <p className="mt-2 text-body text-text-muted">
          {t(
            'Your request has a page of its own. Answers appear there, and you can add pictures and write back. Keep the link.',
          )}
        </p>
        {done.link ? (
          <Button asChild className="mt-5">
            <a href={new URL(done.link).pathname}>{t('Open my request')}</a>
          </Button>
        ) : null}
      </div>
    );
  return (
    <form
      noValidate
      className="grid gap-4"
      data-testid="request-form"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div className={compact ? 'grid gap-4' : 'grid gap-4 sm:grid-cols-2'}>
        <Field label={t('Your name')} htmlFor={`${id}-name`}>
          <Input id={`${id}-name`} autoComplete="name" value={v.name} onChange={set('name')} />
        </Field>
        <Field label={t('Your email')} htmlFor={`${id}-email`}>
          <Input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            value={v.email}
            onChange={set('email')}
          />
        </Field>
      </div>
      {page?.categories.length ? (
        <Field label={t('What is it about?')} htmlFor={`${id}-cat`}>
          <select
            id={`${id}-cat`}
            className={selectClass}
            value={v.categoryId}
            onChange={set('categoryId')}
          >
            <option value="">{t('I am not sure')}</option>
            {page.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label={t('In a few words')} htmlFor={`${id}-subject`}>
        <Input id={`${id}-subject`} maxLength={160} value={v.subject} onChange={set('subject')} />
      </Field>
      <Field
        label={t('Tell us more')}
        htmlFor={`${id}-text`}
        hint={t('Never write a password or a one-time code here. We don’t need them.')}
      >
        <Textarea
          id={`${id}-text`}
          rows={5}
          maxLength={5000}
          value={v.text}
          onChange={set('text')}
        />
      </Field>
      {/* Only a program fills this in. */}
      <div className="hidden" aria-hidden>
        <input
          tabIndex={-1}
          autoComplete="off"
          name="website"
          value={v.website}
          onChange={set('website')}
        />{' '}
        {/* prettier-ignore */}
      </div>
      {bad ? (
        <p role="alert" className="text-label text-danger">
          {t(bad)}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={busy}>
        {t('Send request')}
      </Button>
    </form>
  );
}
