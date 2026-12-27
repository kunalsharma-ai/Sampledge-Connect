import type { VoiceTemplateKind } from '@sampledge/contracts';
import { renderMail, type MailBrand } from '../mail/layout.js';
import type { OutgoingMail } from '../mail/mailer.service.js';

const LOOK = {
  received: { art: 'sent', tone: 'good', title: 'We heard you' },
  reply: { art: 'connect', tone: 'brand', title: 'You have an answer' },
  status: { art: 'active', tone: 'brand', title: 'Your submission moved on' },
} as const;

/**
 * Email copy of a Your Voice notification. It names the submission and links to it; the answer
 * itself stays in the app, because it can hold account or security details.
 */
export function voiceMail(p: {
  to: { name: string; email: string };
  brand: MailBrand;
  kind: VoiceTemplateKind;
  /** The team's own words or the standard ones, already filled in. */
  text: string;
  ref: string;
  title: string;
  status: string;
  link: string;
}): OutgoingMail {
  const look = LOOK[p.kind];
  return renderMail(p.to, `${look.title}: ${p.title} (${p.ref})`, p.brand, {
    art: look.art,
    tone: look.tone,
    eyebrow: 'Your Voice',
    preview: p.text,
    title: look.title,
    paragraphs: [p.text],
    facts: [
      ['Reference', p.ref],
      ['Subject', p.title],
      ['Status', p.status],
    ],
    button: { label: 'View my submission', url: p.link },
    why: 'You get this email because you wrote to Your Voice. You can turn these emails off there, under My Voice Dashboard.',
  });
}
