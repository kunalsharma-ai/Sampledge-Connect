import type { InvitationKind } from '@sampledge/contracts';
import { INVITATION_ROLE_LABELS } from '@sampledge/contracts';
import { SAMPCONNECT_BRAND, renderMail, type MailBrand } from './layout.js';
import type { MailArt } from './mail-art.js';
import type { OutgoingMail } from './mailer.service.js';

export type { MailBrand } from './layout.js';

type To = { name: string; email: string };

export const mailDate = (d: Date) =>
  `${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(d)} UTC`;

// ─── invitations ────────────────────────────────────────────────────────────

export interface InvitationMailInput {
  to: To;
  brand: MailBrand;
  kind: InvitationKind;
  invitedBy: string;
  link: string;
  loginUrl: string;
  expiresAt: Date;
}

const withArticle = (role: string) => `${/^[AEIOU]/.test(role) ? 'an' : 'a'} ${role}`;

const ROLE_INTRO: Record<InvitationKind, string> = {
  super_admin_primary:
    'As the primary Super Admin you run the whole organization: you add people, choose their roles and decide which features they get.',
  super_admin:
    'As a Super Admin you manage the organization’s people, permissions and settings together with the other Super Admins.',
  admin: 'As an Admin you manage the people and responsibilities assigned to you.',
  member: 'As a Member you can use the features your organization gave you.',
  guest: 'As a Guest you take part in the conversations you are added to.',
  console_admin: 'You will manage client organizations and the platform from the console.',
};

/** Each role is welcomed with its own picture. */
const LOOK: Record<InvitationKind, { art: MailArt; eyebrow: string }> = {
  super_admin_primary: { art: 'organization', eyebrow: 'Your organization is live' },
  super_admin: { art: 'super-admin', eyebrow: 'Super Admin invitation' },
  admin: { art: 'admin', eyebrow: 'Admin invitation' },
  member: { art: 'team', eyebrow: 'You’re invited' },
  guest: { art: 'guest', eyebrow: 'Guest invitation' },
  console_admin: { art: 'console', eyebrow: 'Console invitation' },
};

function invitationFacts(p: InvitationMailInput): [string, string][] {
  return [
    ...(p.brand.organizationName
      ? ([['Organization', p.brand.organizationName]] as [string, string][])
      : []),
    ['Application', p.brand.appName],
    ['Your role', INVITATION_ROLE_LABELS[p.kind]],
    ['Your email', p.to.email],
    ['Sign-in page', p.loginUrl],
    ['Expires', mailDate(p.expiresAt)],
  ];
}
const STEPS = (email: string) => [
  'Open the activation link and choose your own password (at least 12 characters).',
  `Sign in with ${email} and that password.`,
  'Add your photo and turn on two-step verification in Settings.',
];
const LINK_NOTE =
  'The link works once and is only for you. We never send passwords by email, and nobody will ask you for yours.';

/** The first invitation; each role has its own subject and introduction. */
export function invitationMail(p: InvitationMailInput): OutgoingMail {
  const org = p.brand.organizationName ?? p.brand.appName;
  const role = INVITATION_ROLE_LABELS[p.kind];
  const subject =
    p.kind === 'super_admin_primary'
      ? `Your ${p.brand.appName} organization ${org} is ready`
      : p.kind === 'console_admin'
        ? `You’re invited to the ${p.brand.appName} console`
        : `${p.invitedBy} invited you to ${org} as ${withArticle(role)}`;
  const intro =
    p.kind === 'super_admin_primary'
      ? `${p.invitedBy} created ${org} on ${p.brand.appName} and made you its Super Admin.`
      : p.kind === 'console_admin'
        ? `${p.invitedBy} gave you access to the ${p.brand.appName} console.`
        : `${p.invitedBy} created an account for you in ${org} on ${p.brand.appName}.`;
  return renderMail(p.to, subject, p.brand, {
    ...LOOK[p.kind],
    preview: `Choose your password before ${mailDate(p.expiresAt)}.`,
    title: p.kind === 'super_admin_primary' ? `${org} is ready for you` : `Welcome to ${org}`,
    paragraphs: [intro, ROLE_INTRO[p.kind]],
    facts: invitationFacts(p),
    button: { label: 'Activate your account', url: p.link },
    steps: STEPS(p.to.email),
    note: LINK_NOTE,
  });
}

export function invitationResentMail(p: InvitationMailInput): OutgoingMail {
  const org = p.brand.organizationName ?? p.brand.appName;
  return renderMail(p.to, `Your new invitation to ${org}`, p.brand, {
    art: 'invitation-new',
    eyebrow: 'Invitation',
    preview: 'Use this link. Earlier ones no longer work.',
    title: 'Here is a new activation link',
    paragraphs: [
      `Your account in ${org} is still waiting for you. Use this link: the ones in earlier emails no longer work.`,
    ],
    facts: invitationFacts(p),
    button: { label: 'Activate your account', url: p.link },
    steps: STEPS(p.to.email),
    note: LINK_NOTE,
  });
}

/** A day before the invitation ends, when the account still isn't active. */
export function activationReminderMail(p: InvitationMailInput): OutgoingMail {
  const org = p.brand.organizationName ?? p.brand.appName;
  return renderMail(p.to, `Activate your ${org} account`, p.brand, {
    art: 'reminder',
    tone: 'warn',
    eyebrow: 'Reminder',
    preview: `Your invitation ends ${mailDate(p.expiresAt)}.`,
    title: 'Your account isn’t active yet',
    paragraphs: [
      `Your invitation to ${org} ends soon. Choose a password to activate your account.`,
    ],
    facts: invitationFacts(p),
    button: { label: 'Activate your account', url: p.link },
    note: LINK_NOTE,
  });
}

export function invitationExpiredMail(p: InvitationMailInput): OutgoingMail {
  const org = p.brand.organizationName ?? p.brand.appName;
  return renderMail(p.to, `Your invitation to ${org} has expired`, p.brand, {
    art: 'invitation-ended',
    tone: 'muted',
    eyebrow: 'Invitation expired',
    preview: 'You can ask for a new one.',
    title: 'Your invitation has expired',
    paragraphs: [
      `The invitation to join ${org} as ${withArticle(INVITATION_ROLE_LABELS[p.kind])} ended on ${mailDate(p.expiresAt)}, before the account was activated.`,
      `Ask for a new invitation below, or contact ${p.invitedBy}.`,
    ],
    button: { label: 'Get a new invitation', url: p.link },
  });
}

// ─── account ────────────────────────────────────────────────────────────────

export function accountActivatedMail(p: {
  to: To;
  brand: MailBrand;
  role: string;
  loginUrl: string;
}): OutgoingMail {
  const org = p.brand.organizationName ?? p.brand.appName;
  return renderMail(p.to, `Your ${org} account is active`, p.brand, {
    art: 'active',
    tone: 'good',
    eyebrow: 'You’re in',
    preview: 'You can sign in now.',
    title: 'Your account is active',
    paragraphs: ['Your password is set and your email address is confirmed. You can sign in now.'],
    facts: [
      ...(p.brand.organizationName
        ? ([['Organization', p.brand.organizationName]] as [string, string][])
        : []),
      ['Your role', p.role],
      ['Your email', p.to.email],
    ],
    button: { label: 'Sign in', url: p.loginUrl },
    note: 'If you didn’t do this, contact your administrator straight away.',
  });
}

/** `whole`: the organization itself was suspended (sent to its Super Admins). */
export function accountSuspendedMail(p: {
  to: To;
  brand: MailBrand;
  whole: boolean;
}): OutgoingMail {
  const org = p.brand.organizationName ?? p.brand.appName;
  return renderMail(
    p.to,
    p.whole ? `${org} has been suspended` : `Your ${org} account has been suspended`,
    p.brand,
    {
      art: 'paused',
      tone: 'danger',
      eyebrow: 'Access paused',
      preview: 'Access is paused. Nothing was deleted.',
      title: p.whole ? 'Your organization is suspended' : 'Your account is suspended',
      paragraphs: p.whole
        ? [
            `Access to ${org} is paused for everyone in it. All data is kept.`,
            `Contact ${p.brand.appName} support to have it switched back on.`,
          ]
        : [
            `Your access to ${org} is paused and you have been signed out. Your messages and files are kept.`,
            'If you think this is a mistake, contact your administrator.',
          ],
    },
  );
}

export function accountReactivatedMail(p: {
  to: To;
  brand: MailBrand;
  whole: boolean;
  loginUrl: string;
}): OutgoingMail {
  const org = p.brand.organizationName ?? p.brand.appName;
  return renderMail(
    p.to,
    p.whole ? `${org} is active again` : `Your ${org} account is active again`,
    p.brand,
    {
      art: 'restored',
      tone: 'good',
      eyebrow: 'Welcome back',
      preview: 'You can sign in again.',
      title: p.whole ? 'Your organization is active again' : 'Your account is active again',
      paragraphs: [
        p.whole
          ? `Everyone in ${org} can sign in again. Nothing was lost while it was paused.`
          : `You can sign in to ${org} again with the email and password you had before.`,
      ],
      button: { label: 'Sign in', url: p.loginUrl },
    },
  );
}

// ─── passwords and codes ────────────────────────────────────────────────────

/** `first`: the account never had a password (it was made with a social sign-in). */
export function passwordMail(p: {
  to: To;
  brand: MailBrand;
  first: boolean;
  link: string;
  minutes: number;
}): OutgoingMail {
  const org = p.brand.organizationName ?? p.brand.appName;
  return renderMail(
    p.to,
    p.first ? `Set up your ${p.brand.appName} password` : `Reset your ${p.brand.appName} password`,
    p.brand,
    {
      art: p.first ? 'password-new' : 'password',
      tone: 'security',
      eyebrow: 'Account security',
      preview: `The link works for ${p.minutes} minutes.`,
      title: p.first ? 'Set up your password' : 'Reset your password',
      paragraphs: [
        p.first
          ? `Your account for ${org} doesn’t have a password yet. Choose one to sign in with ${p.to.email} as well.`
          : `Someone asked to reset the password of your account for ${org}. If it was you, choose a new one.`,
      ],
      button: { label: p.first ? 'Choose a password' : 'Choose a new password', url: p.link },
      note: `The link works once, for ${p.minutes} minutes. If you didn’t ask for this, ignore this email: nothing changes.`,
    },
  );
}

export function verificationCodeMail(p: {
  to: To;
  brand: MailBrand;
  code: string;
  minutes: number;
}): OutgoingMail {
  return renderMail(p.to, `${p.code} is your ${p.brand.appName} code`, p.brand, {
    art: 'confirm-email',
    tone: 'security',
    eyebrow: 'Verification',
    preview: `It works for ${p.minutes} minutes.`,
    title: 'Confirm your email address',
    paragraphs: ['Enter this code to confirm that this address is yours.'],
    code: { value: p.code, caption: `Works once, for ${p.minutes} minutes` },
    note: 'If you didn’t ask for it, ignore this email.',
  });
}

export function testMail(p: { to: To; brand: MailBrand; host: string; by: string }): OutgoingMail {
  return renderMail(p.to, `Test email from ${p.brand.appName}`, p.brand, {
    art: 'sent',
    eyebrow: 'Test email',
    preview: 'Email is working.',
    title: 'Email is working',
    paragraphs: [
      `${p.by} sent this from the console to check that ${p.brand.appName} can send email.`,
    ],
    facts: [
      ['Mail server', p.host],
      ['Sent', mailDate(new Date())],
    ],
  });
}

// ─── connections ────────────────────────────────────────────────────────────

/** Someone asks a person who isn't on SampConnect yet to connect. */
export function connectInviteMail(p: {
  to: To;
  /** The inviter's name, and `who` = the name with their organization when they show it. */
  from: string;
  who: string;
  link: string;
}): OutgoingMail {
  const mail = renderMail(
    { ...p.to, name: p.to.name || 'there' },
    `${p.from} invited you to connect on SampConnect`,
    SAMPCONNECT_BRAND,
    {
      art: 'connect',
      tone: 'social',
      eyebrow: 'Invitation to connect',
      preview: `${p.who} would like to connect with you.`,
      title: `${p.from} wants to connect`,
      paragraphs: [
        `${p.who} would like to connect with you on SampConnect.`,
        'Create your free account and you’ll be connected right away.',
      ],
      button: { label: 'Create your free account', url: p.link },
      note: 'This link works for 30 days. If you don’t know this person, ignore this email.',
    },
  );
  return { ...mail, to: p.to };
}

/** Whoever looks after a client's app gets the one line that puts the chat in it (docs/client-apps.md). */
export function clientAppMail(p: {
  to: To;
  brand: MailBrand;
  client: string;
  app: string;
  address: string;
  line: string;
}): OutgoingMail {
  const mail = renderMail(
    { ...p.to, name: p.to.name || 'there' },
    `Add the SampConnect chat to ${p.app}`,
    p.brand,
    {
      art: 'connect',
      eyebrow: 'App connection',
      preview: `One line puts the ${p.client} chat inside ${p.app}.`,
      title: `Put the chat inside ${p.app}`,
      paragraphs: [
        `The people of ${p.client} can chat inside ${p.app}. It takes one step: paste the line below just before </body> on every page of ${p.address}.`,
        'Please paste it exactly as it is. If you don’t look after this app, forward this email to the person who does.',
      ],
      quote: { label: 'Paste this line', text: p.line },
      note: 'The chat button appears at the bottom right as soon as the line is in place. If your site has a Content-Security-Policy, allow the SampConnect address in script-src and frame-src.',
    },
  );
  return { ...mail, to: p.to };
}

// ─── Sampledge account (docs/sampledge-account.md) ──────────────────────────

/** A new organization for somebody who already signs in with a Sampledge account. */
export function welcomeMail(p: { to: To; brand: MailBrand; link: string }): OutgoingMail {
  const org = p.brand.organizationName ?? p.brand.appName;
  return renderMail(p.to, `Your ${p.brand.appName} organization ${org} is ready`, p.brand, {
    art: 'organization',
    eyebrow: 'Your organization is live',
    preview: 'Open it with your Sampledge account.',
    title: `${org} is ready for you`,
    paragraphs: [
      `${org} on ${p.brand.appName} belongs to your Sampledge account, so there is no other password to choose.`,
      ROLE_INTRO.super_admin_primary,
    ],
    facts: [
      ['Organization', org],
      ['Your email', p.to.email],
    ],
    button: { label: `Open ${p.brand.appName}`, url: p.link },
    note: 'We never send passwords by email, and nobody will ask you for yours.',
  });
}

/** The short notice when an account was connected. */
export function sampledgeLinkedMail(p: {
  to: To;
  brand: MailBrand;
  sampledgeEmail: string | null;
  link: string;
}): OutgoingMail {
  return renderMail(
    p.to,
    `Your ${p.brand.appName} account is connected to your Sampledge account`,
    p.brand,
    {
      art: 'confirm-email',
      tone: 'security',
      eyebrow: 'Account security',
      preview: 'You can now sign in with your Sampledge account.',
      title: 'Connected to your Sampledge account',
      paragraphs: [
        `You can now open ${p.brand.appName} with your Sampledge account${p.sampledgeEmail ? ` (${p.sampledgeEmail})` : ''}. Your password here keeps working.`,
      ],
      button: { label: 'Check your sign-in methods', url: p.link },
      note: 'If this wasn’t you, open Settings → Security, disconnect it and change your password.',
      why: 'You get this email because it protects your account. It can’t be turned off.',
    },
  );
}
