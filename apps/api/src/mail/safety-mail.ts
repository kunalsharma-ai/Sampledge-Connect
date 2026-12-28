import type { SafetyAppealStatus } from '@sampledge/contracts';
import { SAFETY_APPEAL_STATUS_LABELS } from '@sampledge/contracts';
import { mailDate } from './account-mail.js';
import { renderMail, type MailBrand } from './layout.js';
import type { OutgoingMail } from './mailer.service.js';

/**
 * Emails of Trust & Safety (docs/safety.md → Emails). They never carry what somebody wrote:
 * reviewers read evidence in the Console, where every look is recorded.
 */
type To = { name: string; email: string };
const PRIORITY = { 'X-Priority': '1', Importance: 'high' };
const facts = (rows: [string, string | null | undefined][]) =>
  rows.filter((r): r is [string, string] => !!r[1]);

export function safetyWarningMail(p: {
  to: To;
  brand: MailBrand;
  /** Which warning, and its heading. */
  number: number;
  heading: string;
  category: string;
  place: string;
  at: Date;
  /** Warnings left before a suspension. */
  left: number;
  nextHours: number | null;
  link: string;
  /** Given by a reviewer, not by the engine. */
  manual?: boolean;
}): OutgoingMail {
  const next = p.nextHours
    ? `your account will be suspended for ${p.nextHours % 24 ? `${p.nextHours} hours` : `${p.nextHours / 24} days`}`
    : 'your account will be locked until a Console Admin has reviewed it';
  return renderMail(p.to, p.heading, p.brand, {
    art: 'safety-warning',
    tone: 'danger',
    eyebrow: 'Security warning',
    preview: p.manual
      ? 'A reviewer gave you an official warning.'
      : 'It was blocked and nobody received it.',
    title: p.heading,
    paragraphs: [
      p.manual
        ? `A reviewer looked at your account and gave you an official warning, because something goes against ${p.brand.appName}’s rules.`
        : `What you wrote or shared goes against ${p.brand.appName}’s rules, so it was stopped before anyone received it.`,
      p.left > 0
        ? `You have ${p.left} more ${p.left === 1 ? 'warning' : 'warnings'}. After that, ${next}.`
        : `This was your final warning. If it happens again, ${next}.`,
    ],
    facts: facts([
      ['Warning', String(p.number)],
      ['Reason', p.category],
      ['Where', p.place],
      ['Date', mailDate(p.at)],
    ]),
    button: { label: 'See my account standing', url: p.link },
    note: 'If you think this was a mistake, you can say so under Settings → Account standing.',
  });
}

export function safetySuspendedMail(p: {
  to: To;
  brand: MailBrand;
  category: string;
  at: Date;
  /** null = until the Console decides. */
  until: Date | null;
  hours: number | null;
  needsApproval: boolean;
  caseNo: string | null;
  /** Closed only while the Console checks it: nothing is decided. */
  review?: boolean;
  /** It ran already and now lasts longer. */
  extended?: boolean;
  link: string;
}): OutgoingMail {
  const subject = p.extended
    ? `Your ${p.brand.appName} account restriction has been extended`
    : `${p.brand.appName} Account Suspension – Action Required`;
  return renderMail(p.to, subject, p.brand, {
    art: 'safety-locked',
    tone: 'danger',
    eyebrow: p.extended
      ? 'Restriction extended'
      : p.review
        ? 'Security review'
        : 'Account suspended',
    preview: 'Your account is blocked on every device. Here is how to appeal.',
    title: p.extended
      ? 'Your account restriction is extended'
      : p.review
        ? 'Your account is under review'
        : 'Your account is suspended',
    paragraphs: [
      p.extended
        ? 'Your account restriction has been extended following an administrative review. Your chats and files are kept.'
        : p.review
          ? `Your ${p.brand.appName} account is closed on every device while a Console Admin checks it. Nothing is decided yet. Your chats and files are kept.`
          : `Your ${p.brand.appName} account broke the rules, so it is blocked on every device${p.hours ? ` for ${p.hours} hours` : ' while a Console Admin reviews it'}. Your chats and files are kept.`,
      p.needsApproval || !p.until
        ? 'Only a Console Admin can give the account back. It stays blocked until they approve it.'
        : 'The account opens again by itself when the time is over.',
      'If you think this is a mistake, open the appeal page. Explain what happened and add screenshots or documents.',
    ],
    facts: facts([
      ['Account', p.to.email],
      ['Reason', p.review ? null : p.category],
      ['Suspended', mailDate(p.at)],
      [p.needsApproval ? 'Earliest return' : 'Ends', p.until && mailDate(p.until)],
      ['Case number', p.caseNo],
    ]),
    button: { label: 'Appeal this decision', url: p.link },
    note: 'The button opens only the appeal page of your account. Don’t forward this email. It works for 30 days.',
  });
}

export function safetyBannedMail(p: {
  to: To;
  brand: MailBrand;
  category: string;
  at: Date;
  caseNo: string | null;
  link: string;
}): OutgoingMail {
  return renderMail(p.to, `Your ${p.brand.appName} account is permanently restricted`, p.brand, {
    art: 'safety-banned',
    tone: 'danger',
    eyebrow: 'Permanent restriction',
    preview: 'A Console Admin reviewed your account.',
    title: 'Your account is permanently restricted',
    paragraphs: [
      `A Console Admin reviewed your account and decided that it can no longer use ${p.brand.appName}.`,
      'If you think this is wrong, you can appeal. Explain why and add anything that helps.',
    ],
    facts: facts([
      ['Account', p.to.email],
      ['Reason', p.category],
      ['Date', mailDate(p.at)],
      ['Case number', p.caseNo],
    ]),
    button: { label: 'Appeal this decision', url: p.link },
    note: 'The button opens only the appeal page of your account. Don’t forward this email. It works for 30 days.',
  });
}

export function safetyRestoredMail(p: {
  to: To;
  brand: MailBrand;
  at: Date;
  caseNo: string | null;
  loginUrl: string;
}): OutgoingMail {
  return renderMail(p.to, `Your ${p.brand.appName} account is open again`, p.brand, {
    art: 'safety-restored',
    tone: 'good',
    eyebrow: 'Account restored',
    preview: 'You can sign in again.',
    title: 'Welcome back',
    paragraphs: [
      'The suspension is over. Sign in with your usual email and password. Your chats and files are as you left them.',
      'Please keep to the rules: another violation can lock the account for longer.',
    ],
    facts: facts([
      ['Account', p.to.email],
      ['Restored', mailDate(p.at)],
      ['Case number', p.caseNo],
    ]),
    button: { label: 'Sign in', url: p.loginUrl },
  });
}

const APPEAL_WORDS: Record<SafetyAppealStatus, string> = {
  submitted: 'We have your appeal. A Console Admin will read it.',
  under_review: 'A Console Admin is looking at your appeal.',
  info_required: 'A Console Admin needs more information before deciding.',
  approved: 'Your appeal was approved.',
  rejected: 'Your appeal was not approved.',
  closed: 'Your appeal was closed.',
};

export function safetyAppealMail(p: {
  to: To;
  brand: MailBrand;
  appealNo: string;
  status: SafetyAppealStatus;
  /** What the Console Admin wrote to the person. */
  note: string;
  link: string;
}): OutgoingMail {
  const label = SAFETY_APPEAL_STATUS_LABELS[p.status];
  return renderMail(p.to, `Appeal ${p.appealNo}: ${label.toLowerCase()}`, p.brand, {
    art: 'safety-appeal',
    tone: p.status === 'approved' ? 'good' : p.status === 'info_required' ? 'warn' : 'security',
    eyebrow: 'Your appeal',
    preview: APPEAL_WORDS[p.status],
    title: APPEAL_WORDS[p.status],
    paragraphs: [
      p.status === 'info_required'
        ? 'Open the appeal page to answer and to add screenshots or documents.'
        : 'You can follow it on the appeal page.',
    ],
    ...(p.note ? { quote: { label: 'From the Console Admin', text: p.note } } : {}),
    facts: [
      ['Appeal number', p.appealNo],
      ['Status', label],
    ],
    button: {
      label: p.status === 'info_required' ? 'Answer now' : 'Open my appeal',
      url: p.link,
    },
  });
}

/** To the Console: a suspension, a critical incident, an appeal, or a review that is due. */
export function safetyAlertMail(p: {
  to: To;
  brand: MailBrand;
  kind: 'suspended' | 'critical' | 'review' | 'appeal' | 'answer' | 'due';
  person: {
    name: string;
    email: string;
    userId: string;
    organization: string;
    accountType: string;
  };
  category: string;
  severity: string;
  place: string | null;
  strikes: number;
  suspensions: number;
  at: Date;
  until: Date | null;
  caseNo: string | null;
  appealNo?: string | null;
  link: string;
}): OutgoingMail {
  const who = p.person.name;
  const words = {
    suspended: {
      subject: 'Security Alert – User Account Suspended',
      title: `${who} was suspended`,
      text: 'The account broke the rules again and is blocked on every device. It stays blocked until a Console Admin approves it.',
      button: 'Review the account',
    },
    critical: {
      subject: 'URGENT Security Alert – Critical incident, account locked',
      title: 'A critical incident needs you now',
      text: `${who} tried to send something in the most serious category. It was stopped, the account is locked and the evidence is kept in the Console. If a child or anyone else may be in danger, check now whether it must be reported to the police.`,
      button: 'Open the case',
    },
    review: {
      subject: 'Security Alert – Decide on a permanent restriction',
      title: `Decide about ${who}`,
      text: 'The account was suspended again and has no end date. Decide whether it is restored or permanently restricted.',
      button: 'Review the account',
    },
    appeal: {
      subject: `New appeal ${p.appealNo ?? ''} from a suspended user`,
      title: `${who} sent an appeal`,
      text: 'Read it, ask for more information if you need it, then approve or reject it.',
      button: 'Read the appeal',
    },
    answer: {
      subject: `Appeal ${p.appealNo ?? ''}: the user answered`,
      title: `${who} added information`,
      text: 'The information you asked for is in the appeal now.',
      button: 'Read the appeal',
    },
    due: {
      subject: 'Security Alert – A suspension is waiting for your approval',
      title: `${who} is waiting for approval`,
      text: 'The suspension time is over. The account stays blocked until a Console Admin approves it.',
      button: 'Review the account',
    },
  }[p.kind];
  const mail = renderMail(p.to, words.subject, p.brand, {
    art: p.kind === 'appeal' || p.kind === 'answer' ? 'safety-appeal' : 'safety-alert',
    tone: p.kind === 'appeal' || p.kind === 'answer' ? 'security' : 'danger',
    eyebrow: p.kind === 'critical' ? 'Critical incident' : 'Trust & Safety',
    preview: `${who} · ${p.category}`,
    title: words.title,
    paragraphs: [words.text],
    facts: facts([
      ['Name', p.person.name],
      ['Email', p.person.email],
      ['Organization', p.person.organization],
      ['Account type', p.person.accountType],
      ['User ID', p.person.userId],
      ['Reason', p.category],
      ['Severity', p.severity],
      ['Where', p.place],
      ['Counted violations', String(p.strikes)],
      ['Suspensions', String(p.suspensions)],
      ['Date', mailDate(p.at)],
      ['Suspended until', p.until && mailDate(p.until)],
      ['Case number', p.caseNo],
      ['Appeal number', p.appealNo],
    ]),
    button: { label: words.button, url: p.link },
    note: 'What the person wrote is not in this email. Open the case in the Console to read it; every look is recorded.',
  });
  return p.kind === 'critical' ? { ...mail, headers: PRIORITY } : mail;
}
