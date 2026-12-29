'use client';
import * as React from 'react';
import { Copy, Link2, Mail } from 'lucide-react';
import type { Circle, NetworkInvite } from '@sampledge/contracts';
import { Badge, Button, Field, Input, cn, useToast } from '@sampledge/ui';
import { newActionId, useNet, useNetwork } from '@/lib/network';
import { CIRCLE_LABEL, Section, Tabs, errorText } from './ui';

export function CirclePicker({
  value,
  onChange,
}: {
  value: Circle;
  onChange: (c: Circle) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(['business', 'friends'] as const).map((c) => (
        <button
          key={c}
          id={`circle-${c}`}
          type="button"
          onClick={() => onChange(c)}
          className={cn(
            'rounded-md border px-3 py-2.5 text-left transition-colors',
            value === c
              ? 'border-accent bg-accent-soft'
              : 'border-border hover:border-border-strong',
          )}
        >
          <p className="text-label text-text">{CIRCLE_LABEL[c]}</p>
          <p className="text-meta text-text-subtle">
            {c === 'business' ? 'Clients, partners, suppliers' : 'Friends and personal circle'}
          </p>
        </button>
      ))}
    </div>
  );
}

/** Invite one person by email, text or link, and what became of your invites. */
export function Invite() {
  const net = useNetwork();
  const { toast } = useToast();
  const { data } = useNet<NetworkInvite[]>('/v1/network/invites', ['invites']);
  const [channel, setChannel] = React.useState<'email' | 'link' | 'sms'>('email');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [name, setName] = React.useState('');
  const [circle, setCircle] = React.useState<Circle>('business');
  const [made, setMade] = React.useState<NetworkInvite | null>(null);
  const create = async () => {
    try {
      const r = await net.act<NetworkInvite>({
        method: 'POST',
        path: '/v1/network/invites',
        body: {
          clientActionId: newActionId(),
          channel,
          circle,
          ...(name ? { name } : {}),
          ...(channel === 'email' ? { email } : {}),
          ...(channel === 'sms' ? { phone } : {}),
        },
        label: `Invite ${name || email || phone || 'by link'}`,
        scopes: ['invites'],
      });
      if (!r)
        return toast({
          title: 'Invite queued',
          description: 'It will be created when you’re back online.',
        });
      setMade(r);
      const texted = r.channel === 'sms';
      // Not sent by the server: open the phone's messages app with the text filled in.
      if (r.smsUrl && r.delivery !== 'sent') window.open(r.smsUrl, '_self');
      toast({
        title:
          r.delivery === 'sent'
            ? texted
              ? `Invite texted to ${r.phone}`
              : `Invite emailed to ${r.email}`
            : r.delivery === 'failed'
              ? texted
                ? 'Text didn’t send: share the link instead'
                : 'Email failed: copy the link instead'
              : 'Invite link ready',
        description:
          r.delivery === 'not_configured'
            ? texted
              ? 'Text messages aren’t set up yet (Administration → Integrations → Text messages), so it opens your messages app instead.'
              : 'Email isn’t set up on this server yet (Integrations → SMTP). Copy the link and share it.'
            : undefined,
        tone: r.delivery === 'failed' ? 'danger' : 'success',
      });
    } catch (e) {
      toast({ title: 'Couldn’t create the invite', description: errorText(e), tone: 'danger' });
    }
  };
  const copy = async (url: string) => {
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    toast({ title: 'Link copied', tone: 'success' });
  };
  return (
    <>
      <div className="rounded-xl border border-border bg-surface-glass p-5 shadow-md backdrop-blur-xl">
        <h2 className="text-h3 text-text">Invite one person by email or text</h2>
        <p className="mt-1 text-label font-normal text-text-muted">
          They create a free personal account in a minute, and you’re connected automatically.
        </p>
        <div className="mt-4 flex flex-col gap-3">
          <Tabs
            value={channel}
            onChange={setChannel}
            items={[
              { id: 'email', label: 'Email' },
              { id: 'sms', label: 'Text message' },
              { id: 'link', label: 'Link' },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Their name (optional)" htmlFor="inv-name">
              <Input
                id="inv-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Meera Shah"
              />
            </Field>
            {channel === 'email' ? (
              <Field label="Email" htmlFor="inv-email">
                <Input
                  id="inv-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="meera@example.com"
                />
              </Field>
            ) : channel === 'sms' ? (
              <Field
                label="Mobile number"
                htmlFor="inv-phone"
                hint="Sent by text when your organization has set up text messages, otherwise from your own phone."
              >
                <Input
                  id="inv-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+44 7700 900123"
                />
              </Field>
            ) : null}
          </div>
          <Field label="Add them to" htmlFor="circle-business">
            <CirclePicker value={circle} onChange={setCircle} />
          </Field>
          <div className="flex justify-end">
            <Button
              onClick={() => void create()}
              disabled={(channel === 'email' && !email) || (channel === 'sms' && !phone)}
            >
              {channel === 'email' ? <Mail /> : <Link2 />}{' '}
              {channel === 'email'
                ? 'Send invite'
                : channel === 'sms'
                  ? 'Create and text'
                  : 'Create link'}
            </Button>
          </div>
          {made ? (
            <div className="flex items-center gap-2 rounded-md border border-accent/40 bg-accent-soft px-3 py-2">
              <Link2 className="size-4 text-accent" />
              <span className="min-w-0 flex-1 truncate text-meta text-text">{made.url}</span>
              <Button size="sm" variant="secondary" onClick={() => void copy(made.url)}>
                <Copy /> Copy
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      <Section title="Your invites">
        {data?.length ? (
          data.map((i) => (
            <div key={i.inviteId} className="flex items-center gap-3 rounded-md px-2 py-2">
              <span className="min-w-0 flex-1 truncate text-label text-text">
                {i.name || i.email || i.phone || 'Invite link'}
              </span>
              <Badge>
                {i.channel === 'sms' ? 'Text' : i.channel === 'email' ? 'Email' : 'Link'}
                {i.delivery === 'sent'
                  ? ' · sent'
                  : i.delivery === 'failed'
                    ? ' · not delivered'
                    : i.delivery === 'not_configured' && i.channel === 'sms'
                      ? ' · from your phone'
                      : ''}
              </Badge>
              <Badge
                tone={
                  i.status === 'accepted'
                    ? 'success'
                    : i.status === 'expired'
                      ? 'neutral'
                      : 'warning'
                }
              >
                {i.status === 'accepted'
                  ? 'Joined'
                  : i.status === 'expired'
                    ? 'Expired'
                    : 'Waiting'}
              </Badge>
            </div>
          ))
        ) : (
          <p className="px-2 py-6 text-center text-label font-normal text-text-subtle">
            No invites yet.
          </p>
        )}
      </Section>
    </>
  );
}
