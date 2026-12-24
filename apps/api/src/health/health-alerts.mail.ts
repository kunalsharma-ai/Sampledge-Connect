import { healthAlertText, type HealthAlert } from '@sampledge/contracts';
import { SAMPCONNECT_BRAND, renderMail } from '../mail/layout.js';
import type { OutgoingMail } from '../mail/mailer.service.js';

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
    { title: 'Needs a look', lines: started, kind: 'danger' as const },
    { title: 'Over', lines: over, kind: 'good' as const },
  ].filter((x) => x.lines.length);
  const why = 'You get this email because you are a SampConnect Console Admin.';
  const text =
    `Hi ${p.to.name},\n\n` +
    (p.example ? 'This is an example. Nothing is wrong.\n\n' : '') +
    parts.map((x) => `${x.title}:\n${x.lines.map((l) => `- ${l}`).join('\n')}`).join('\n\n') +
    `\n\nOpen System health: ${p.link}\n\n${why} Change who gets it under System health → Alerts.\n`;
  return renderMail(
    p.to,
    subject,
    SAMPCONNECT_BRAND,
    {
      art: started.length ? 'problem' : 'recovered',
      tone: started.length ? 'danger' : 'good',
      eyebrow: 'System health',
      preview: first,
      title: started.length ? 'Something needs a look' : 'Back to normal',
      paragraphs: [
        ...(p.example ? ['This is an example. Nothing is wrong.'] : []),
        started.length
          ? 'SampConnect noticed a problem on the platform.'
          : 'The problem SampConnect told you about is over.',
      ],
      lists: parts.map((x) => ({ title: x.title, items: x.lines, kind: x.kind })),
      button: { label: 'Open System health', url: p.link },
      why: `${why} Change who gets it under System health → Alerts.`,
    },
    text,
  );
}
