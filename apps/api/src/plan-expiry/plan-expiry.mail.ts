import type { PlanExpiryEventKind } from '@sampledge/contracts';
import { renderMail, type MailBrand, type MailContent } from '../mail/layout.js';
import type { OutgoingMail } from '../mail/mailer.service.js';

/** `message`: something the Console Admin wrote about the plan. */
export type PlanMailKind = PlanExpiryEventKind | 'message';

const LOOK: Record<PlanMailKind, Pick<MailContent, 'art' | 'tone' | 'eyebrow'>> = {
  reminder: { art: 'reminder', tone: 'warn', eyebrow: 'Your plan' },
  expired: { art: 'reminder', tone: 'danger', eyebrow: 'Grace period' },
  locked: { art: 'paused', tone: 'danger', eyebrow: 'Plan ended' },
  renewed: { art: 'restored', tone: 'good', eyebrow: 'Plan renewed' },
  message: { art: 'organization', tone: 'brand', eyebrow: 'Your plan' },
};

/** The email an organization's owner and admins get at each stage of its plan (docs/plan-expiry.md). */
export function planExpiryMail(p: {
  to: { name: string; email: string };
  brand: MailBrand;
  kind: PlanMailKind;
  title: string;
  text: string;
  /** The Console Admin's own words for this stage. */
  extra: string;
  link: string;
}): OutgoingMail {
  return renderMail(p.to, p.title, p.brand, {
    ...LOOK[p.kind],
    preview: p.text,
    title: p.title,
    paragraphs: [p.text, p.extra].filter(Boolean),
    button: { label: 'Open SampConnect', url: p.link },
    why: 'You get this email because you help run your organization on SampConnect.',
  });
}
