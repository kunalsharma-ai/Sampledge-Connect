import type { OutgoingMail } from '../mail/mailer.service.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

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
}): OutgoingMail {
  const when = signInTime(p.at, p.timeZone);
  const rows: [string, string][] = [
    ['Device', p.device],
    ['When', when],
    ...(p.ip ? ([['IP address', p.ip]] as [string, string][]) : []),
  ];
  const todo =
    'If this wasn’t you, open Settings → Security, sign out all other devices and change your password.';
  return {
    to: p.to,
    subject: `New sign-in to your SampConnect account from ${p.device.replace(/[\r\n]+/g, ' ')}`,
    text:
      `Hi ${p.to.name},\n\nYour account (${p.where}) was signed in on a new device.\n\n` +
      rows.map(([k, v]) => `${k}: ${v}`).join('\n') +
      `\n\nIf this was you, there is nothing to do.\n${todo}\n\n${p.link}\n`,
    html: `<!doctype html><html><body style="margin:0;background:#F6F8FC;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0F172A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="padding:28px 28px 8px;font-size:18px;font-weight:700">SampConnect</td></tr>
<tr><td style="padding:8px 28px 0;font-size:15px;line-height:1.55">
<p>Hi ${esc(p.to.name)},</p>
<p>Your account (<b>${esc(p.where)}</b>) was signed in on a new device.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;margin:12px 0">
${rows.map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#64748B">${k}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join('\n')}
</table>
<p>If this was you, there is nothing to do. ${todo}</p>
<p style="margin:24px 0"><a href="${esc(p.link)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#12825C;color:#fff;font-weight:600;text-decoration:none">Check your devices</a></p>
</td></tr><tr><td style="padding:8px 28px 28px;color:#94A3B8;font-size:12px">You get this email because it protects your account. It can’t be turned off.</td></tr></table>
</td></tr></table></body></html>`,
  };
}
