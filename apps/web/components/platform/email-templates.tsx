'use client';
import * as React from 'react';
import { FileText, Monitor, Moon, Send, Smartphone, Sun } from 'lucide-react';
import {
  EMAIL_TEMPLATE_GROUPS,
  type EmailDelivery,
  type EmailTemplateGroup,
  type EmailTemplateInfo,
  type EmailTemplatePreview,
} from '@sampledge/contracts';
import { Button, Field, Input, StateView, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { errorText } from './api';
import type { Call } from './email-tab';

type Look = 'desktop' | 'phone' | 'text';
/** Example client colours; the first is SampConnect's own look. */
const COLORS: [string, string | null][] = [
  ['SampConnect', null],
  ['Blue', '#1D4ED8'],
  ['Red', '#B91C1C'],
  ['Orange', '#F59E0B'],
  ['Purple', '#7C3AED'],
];

/** The preview follows the switch here, not the computer's own light or dark setting. */
const inLook = (html: string, dark: boolean) =>
  html.replaceAll('(prefers-color-scheme:dark)', dark ? 'all' : 'not all');

/** Console → Email (SMTP) → Templates: every email, as people get it (docs/email.md). */
export function EmailTemplates({
  call,
  canSend,
  onSent,
}: {
  call: Call;
  canSend: boolean;
  onSent: () => void;
}) {
  const { session } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = React.useState<EmailTemplateInfo[] | null>(null);
  const [id, setId] = React.useState<string | null>(null);
  const [color, setColor] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<EmailTemplatePreview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [look, setLook] = React.useState<Look>('desktop');
  const [dark, setDark] = React.useState(false);
  const [to, setTo] = React.useState(session?.user.email ?? '');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    call<{ items: EmailTemplateInfo[] }>('GET', '/templates')
      .then((r) => {
        setItems(r.items);
        setId((x) => x ?? r.items[0]?.id ?? null);
      })
      .catch((e) => setError(errorText(e)));
  }, [call]);
  React.useEffect(() => {
    if (!id) return;
    let live = true;
    call<EmailTemplatePreview>(
      'GET',
      `/templates/${id}${color ? `?color=${encodeURIComponent(color)}` : ''}`,
    )
      .then((p) => {
        if (!live) return;
        setPreview(p);
        setError(null);
      })
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [call, id, color]);

  const send = async () => {
    if (!id) return;
    setBusy(true);
    try {
      const d = await call<EmailDelivery>('POST', `/templates/${id}/test`, {
        to,
        ...(color ? { color } : {}),
      });
      toast(
        d.status === 'sent'
          ? {
              title: `The mail server accepted the email to ${d.to}`,
              description: 'Check the inbox, and the spam folder too.',
              tone: 'success',
            }
          : {
              title: 'The email wasn’t sent',
              description: d.failureReason ?? undefined,
              tone: 'danger',
            },
      );
      onSent();
    } catch (e) {
      toast({ title: 'The email wasn’t sent', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  if (!items)
    return error ? (
      <StateView state="error" description={error} />
    ) : (
      <StateView state="loading" title="Loading templates" />
    );
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]" data-testid="email-templates">
      <nav
        aria-label="Email templates"
        className="max-h-[260px] overflow-y-auto rounded-xl border border-border bg-surface p-2 lg:max-h-[860px]"
      >
        {(Object.keys(EMAIL_TEMPLATE_GROUPS) as EmailTemplateGroup[]).map((g) => (
          <section key={g} className="mb-2">
            <h3 className="px-2 py-1 text-meta text-text-subtle">{EMAIL_TEMPLATE_GROUPS[g]}</h3>
            {items
              .filter((t) => t.group === g)
              .map((t) => (
                <button
                  key={t.id}
                  aria-current={t.id === id}
                  onClick={() => setId(t.id)}
                  className={cn(
                    'block w-full rounded-md px-2 py-1.5 text-left text-label',
                    t.id === id
                      ? 'bg-surface-raised text-text shadow-sm'
                      : 'text-text-muted hover:text-text',
                  )}
                >
                  {t.label}
                </button>
              ))}
          </section>
        ))}
      </nav>
      <div className="flex min-w-0 flex-col gap-3">
        {error ? <StateView state="error" description={error} /> : null}
        {preview ? (
          <>
            <div>
              <h2 className="text-label text-text">{preview.label}</h2>
              <p className="text-meta text-text-muted">Sent when: {preview.when}</p>
              <p className="text-meta text-text-muted">Subject: {preview.subject}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['desktop', 'Computer', Monitor],
                  ['phone', 'Phone', Smartphone],
                  ['text', 'Plain text', FileText],
                ] as const
              ).map(([v, label, Icon]) => (
                <Button
                  key={v}
                  size="sm"
                  variant={look === v ? 'primary' : 'secondary'}
                  aria-pressed={look === v}
                  onClick={() => setLook(v)}
                >
                  <Icon /> {label}
                </Button>
              ))}
              <Button
                size="sm"
                variant="secondary"
                aria-pressed={dark}
                disabled={look === 'text'}
                onClick={() => setDark(!dark)}
              >
                {dark ? <Sun /> : <Moon />} {dark ? 'Show light' : 'Show dark'}
              </Button>
              <span className="ml-auto flex items-center gap-1.5" role="group" aria-label="Colour">
                {COLORS.map(([name, c]) => (
                  <button
                    key={name}
                    title={c ? `A client with ${name.toLowerCase()} branding` : name}
                    aria-label={name}
                    aria-pressed={color === c}
                    onClick={() => setColor(c)}
                    style={{ backgroundColor: c ?? '#12825C' }}
                    className={cn(
                      'size-6 rounded-full border-2',
                      color === c ? 'border-text' : 'border-transparent',
                    )}
                  />
                ))}
              </span>
            </div>
            {look === 'text' ? (
              <pre className="max-h-[720px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-surface p-4 text-meta text-text">
                {preview.text}
              </pre>
            ) : (
              <iframe
                title={`Preview: ${preview.label}`}
                // Nothing in the email can run or open: it is only looked at.
                sandbox=""
                srcDoc={inLook(preview.html, dark)}
                className={cn(
                  'h-[720px] rounded-xl border border-border bg-white',
                  look === 'phone' ? 'w-[390px] max-w-full self-center' : 'w-full',
                )}
              />
            )}
            <form
              className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <Field
                label="Send this email to"
                htmlFor="template-to"
                hint="A sample with made-up names. Its links and codes don’t work."
              >
                <Input
                  id="template-to"
                  type="email"
                  required
                  value={to}
                  className="min-w-[260px]"
                  onChange={(e) => setTo(e.target.value)}
                />
              </Field>
              <Button type="submit" variant="secondary" loading={busy} disabled={!canSend || !to}>
                <Send /> Send test
              </Button>
            </form>
          </>
        ) : error ? null : (
          <StateView state="loading" title="Loading the email" />
        )}
      </div>
    </div>
  );
}
