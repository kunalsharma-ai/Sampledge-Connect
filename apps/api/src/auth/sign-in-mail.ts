import { SAMPCONNECT_BRAND, renderMail, type MailBrand } from '../mail/layout.js';
import type { OutgoingMail } from '../mail/mailer.service.js';

/** The date and time in the person's own time zone (UTC when unknown), naming the zone. */
export function signInTime(at: Date, timeZone: string | null): string {
  const opts: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  };
  try {
    return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: timeZone ?? 'UTC' }).format(at);
  } catch {
    return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(at);
  }
}

/** "New sign-in to your account" email. */
export function newDeviceMail(p: {
  to: { name: string; email: string };
  where: string;
  device: string;
  ip: string | null;
  at: Date;
  timeZone: string | null;
  link: string;
  brand?: MailBrand;
}): OutgoingMail {
  const when = signInTime(p.at, p.timeZone);
  const rows: [string, string][] = [
    ['Device', p.device],
    ['When', when],
    ...(p.ip ? ([['IP address', p.ip]] as [string, string][]) : []),
  ];
  const todo =
    'If this wasn’t you, open Settings → Security, sign out all other devices and change your password.';
  return renderMail(
    p.to,
    `New sign-in to your SampConnect account from ${p.device}`,
    p.brand ?? SAMPCONNECT_BRAND,
    {
      art: 'new-device',
      tone: 'security',
      eyebrow: 'Security alert',
      preview: `${p.device}, ${when}. Was this you?`,
      title: 'New sign-in to your account',
      paragraphs: [
        `Your account (${p.where}) was signed in on a new device.`,
        'If this was you, there is nothing to do.',
      ],
      facts: rows,
      button: { label: 'Check your devices', url: p.link },
      note: todo,
      why: 'You get this email because it protects your account. It can’t be turned off.',
    },
  );
}
