import { healthAlertText, type HealthAlert } from '@sampledge/contracts';
import type { OutgoingMail } from '../mail/mailer.service.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
type Line = Pick<HealthAlert, 'kind' | 'subject' | 'worst' | 'limit'>;

/** One email for everything found in the same minute, so an outage doesn't send twenty. */
export function healthAlertMail(p: {
  to: { name: string; email: string };
  started: Line[];
  over: Line[];
  link: string;
  example?: boolean;
}): OutgoingMail {
  const started = p.started.map(healthAlertText);
  const over = p.over.map(healthAlertText);
  const first = started[0] ?? over[0] ?? '';
  const more = started.length ? started.length - 1 : over.length - 1;
  const subject =
    (p.example ? 'Example: ' : '') +
    (started.length ? 'SampConnect problem: ' : 'Over: ') +
    first +
    (more > 0 ? ` and ${more} more` : '');
  const parts = [
    { title: 'Needs a look', lines: started },
    { title: 'Over', lines: over },
  ].filter((x) => x.lines.length);
  const why = 'You get this email because you are a SampConnect console admin.';
  return {
    to: p.to,
    subject: subject.replace(/[\r\n]+/g, ' '),
    text:
      `Hi ${p.to.name},\n\n` +
      (p.example ? 'This is an example. Nothing is wrong.\n\n' : '') +
      parts.map((x) => `${x.title}:\n${x.lines.map((l) => `- ${l}`).join('\n')}`).join('\n\n') +
      `\n\nOpen System health: ${p.link}\n\n${why} Change who gets it under System health → Alerts.\n`,
    html: `<!doctype html><html><body style="margin:0;background:#F6F8FC;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0F172A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:480px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="padding:28px 28px 8px;font-size:18px;font-weight:700">SampConnect Console</td></tr>
<tr><td style="padding:8px 28px 0;font-size:15px;line-height:1.55">
<p>Hi ${esc(p.to.name)},</p>
${p.example ? '<p><b>This is an example. Nothing is wrong.</b></p>' : ''}
${parts.map((x) => `<p style="margin:16px 0 4px;font-weight:600">${x.title}</p><ul style="margin:0;padding-left:20px">${x.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`).join('\n')}
<p style="margin:24px 0"><a href="${esc(p.link)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#12825C;color:#fff;font-weight:600;text-decoration:none">Open System health</a></p>
</td></tr><tr><td style="padding:8px 28px 28px;color:#94A3B8;font-size:12px">${why} Change who gets it under System health → Alerts.</td></tr></table>
</td></tr></table></body></html>`,
  };
}
