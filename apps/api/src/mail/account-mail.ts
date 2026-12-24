import type { InvitationKind } from '@sampledge/contracts';
import { INVITATION_ROLE_LABELS } from '@sampledge/contracts';
import type { OutgoingMail } from './mailer.service.js';

/** Whose name, logo and colour an account email carries. */
export interface MailBrand {
  /** "SampConnect", or the organization's own app name. */
  appName: string;
  /** null for personal accounts and the console. */
  organizationName: string | null;
  /** Absolute image address, or null: the name is written instead. */
  logoUrl: string | null;
  color: string;
  supportEmail: string | null;
  supportUrl: string | null;
  poweredBy: boolean;
}

type To = { name: string; email: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Names go into subjects: no line breaks. */
const line = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

/** Black or white, whichever reads better on the colour. */
function inkOn(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.4 ? '#0F172A' : '#FFFFFF';
}

export const mailDate = (d: Date) =>
  `${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(d)} UTC`;

interface Content {
  /** The grey line inboxes show after the subject. */
  preview: string;
  title: string;
  paragraphs: string[];
  facts?: [string, string][];
  button?: { label: string; url: string };
  steps?: string[];
  /** Small print under the button. */
  note?: string;
}

/**
 * One layout for every account email. Tables and inline styles, a fixed 600px column that
 * shrinks on phones, and a VML button, so it looks the same in Gmail, Outlook and Apple Mail.
 * Every value is escaped here.
 */
function compose(to: To, subject: string, brand: MailBrand, c: Content): OutgoingMail {
  const ink = inkOn(brand.color);
  const font = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const name = brand.organizationName ?? brand.appName;
  const support = brand.supportEmail
    ? `<a href="mailto:${esc(brand.supportEmail)}" style="color:#475569">${esc(brand.supportEmail)}</a>`
    : brand.supportUrl
      ? `<a href="${esc(brand.supportUrl)}" style="color:#475569">${esc(brand.supportUrl)}</a>`
      : null;
  const footer = brand.organizationName
    ? `Sent by ${esc(brand.appName)} for ${esc(brand.organizationName)}${brand.poweredBy && brand.appName !== 'SampConnect' ? ' · with SampConnect' : ''}`
    : `Sent by ${esc(brand.appName)}`;
  const button = c.button
    ? `<tr><td align="left" class="px" style="padding:8px 40px 8px">
<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${esc(c.button.url)}" style="height:48px;v-text-anchor:middle;width:280px" arcsize="17%" stroke="f" fillcolor="${brand.color}"><w:anchorlock/><center style="color:${ink};font-family:Segoe UI,Arial,sans-serif;font-size:16px;font-weight:bold">${esc(c.button.label)}</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><a href="${esc(c.button.url)}" class="btn" style="${font};display:inline-block;background-color:${brand.color};color:${ink};font-size:16px;font-weight:600;line-height:24px;text-decoration:none;padding:12px 28px;border-radius:8px">${esc(c.button.label)}</a><!--<![endif]-->
</td></tr>
<tr><td class="px" style="${font};padding:8px 40px 8px;font-size:13px;line-height:20px;color:#64748B">If the button doesn&#39;t work, open this address:<br><a href="${esc(c.button.url)}" style="color:#475569;word-break:break-all">${esc(c.button.url)}</a></td></tr>`
    : '';
  const facts = c.facts?.length
    ? `<tr><td class="px" style="padding:8px 40px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E2E8F0;border-radius:8px;border-collapse:separate">
${c.facts
  .map(
    ([k, v], i) =>
      `<tr><td class="k" valign="top" width="150" style="${font};padding:10px 16px;font-size:14px;line-height:20px;color:#64748B${i ? ';border-top:1px solid #E2E8F0' : ''}">${esc(k)}</td><td class="v" valign="top" style="${font};padding:10px 16px;font-size:14px;line-height:20px;color:#0F172A;font-weight:600;word-break:break-word${i ? ';border-top:1px solid #E2E8F0' : ''}">${esc(v)}</td></tr>`,
  )
  .join('\n')}
</table></td></tr>`
    : '';
  const steps = c.steps?.length
    ? `<tr><td class="px" style="${font};padding:16px 40px 0;font-size:15px;line-height:24px;color:#0F172A;font-weight:600">What to do</td></tr>
<tr><td class="px" style="padding:4px 40px 8px"><table role="presentation" cellpadding="0" cellspacing="0" border="0">
${c.steps.map((s, i) => `<tr><td valign="top" width="24" style="${font};padding:4px 0;font-size:15px;line-height:22px;color:#64748B">${i + 1}.</td><td style="${font};padding:4px 0;font-size:15px;line-height:22px;color:#334155">${esc(s)}</td></tr>`).join('\n')}
</table></td></tr>`
    : '';
  const logo = brand.logoUrl
    ? `<td valign="middle" style="padding-right:12px"><img src="${esc(brand.logoUrl)}" height="36" alt="" style="display:block;border:0;height:36px;width:auto;max-width:160px"></td>`
    : '';
  const html = `<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(line(subject))}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style>@media (max-width:620px){.card{width:100%!important}.px{padding-left:20px!important;padding-right:20px!important}.btn{display:block!important;text-align:center!important}.k{width:104px!important;padding-left:12px!important;padding-right:4px!important}.v{padding-right:12px!important}}</style></head>
<body style="margin:0;padding:0;background-color:#F1F5F9">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(c.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F1F5F9"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" class="card" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#FFFFFF;border-radius:12px">
<tr><td class="px" style="padding:28px 40px 20px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${logo}<td valign="middle" style="${font};font-size:17px;line-height:24px;font-weight:600;color:#0F172A">${esc(name)}</td></tr></table></td></tr>
<tr><td class="px" style="${font};padding:4px 40px 4px;font-size:24px;line-height:32px;font-weight:700;color:#0F172A">${esc(c.title)}</td></tr>
<tr><td class="px" style="${font};padding:8px 40px 4px;font-size:16px;line-height:24px;color:#334155"><p style="margin:0 0 12px">Hi ${esc(to.name)},</p>${c.paragraphs.map((p) => `<p style="margin:0 0 12px">${esc(p)}</p>`).join('')}</td></tr>
${facts}
${button}
${steps}
${c.note ? `<tr><td class="px" style="${font};padding:12px 40px 0;font-size:13px;line-height:20px;color:#64748B">${esc(c.note)}</td></tr>` : ''}
<tr><td class="px" style="${font};padding:24px 40px 28px;font-size:13px;line-height:20px;color:#64748B">${support ? `Need help? ${support}<br>` : ''}${footer}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    `Hi ${to.name},`,
    ...c.paragraphs,
    ...(c.facts?.length ? [c.facts.map(([k, v]) => `${k}: ${v}`).join('\n')] : []),
    ...(c.button ? [`${c.button.label}:\n${c.button.url}`] : []),
    ...(c.steps?.length ? [c.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')] : []),
    ...(c.note ? [c.note] : []),
    [
      ...(brand.supportEmail || brand.supportUrl
        ? [`Need help? ${brand.supportEmail ?? brand.supportUrl}`]
        : []),
      brand.organizationName
        ? `Sent by ${brand.appName} for ${brand.organizationName}`
        : `Sent by ${brand.appName}`,
    ].join('\n'),
  ].join('\n\n');
  return { to, subject: line(subject), text: `${text}\n`, html };
}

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
  return compose(p.to, subject, p.brand, {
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
  return compose(p.to, `Your new invitation to ${org}`, p.brand, {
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
  return compose(p.to, `Activate your ${org} account`, p.brand, {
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
  return compose(p.to, `Your invitation to ${org} has expired`, p.brand, {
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
  return compose(p.to, `Your ${org} account is active`, p.brand, {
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
  return compose(
    p.to,
    p.whole ? `${org} has been suspended` : `Your ${org} account has been suspended`,
    p.brand,
    {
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
  return compose(
    p.to,
    p.whole ? `${org} is active again` : `Your ${org} account is active again`,
    p.brand,
    {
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
  return compose(
    p.to,
    p.first ? `Set up your ${p.brand.appName} password` : `Reset your ${p.brand.appName} password`,
    p.brand,
    {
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
  return compose(p.to, `${p.code} is your ${p.brand.appName} code`, p.brand, {
    preview: `It works for ${p.minutes} minutes.`,
    title: 'Confirm your email address',
    paragraphs: ['Enter this code to confirm that this address is yours.'],
    facts: [
      ['Code', p.code],
      ['Works for', `${p.minutes} minutes`],
    ],
    note: 'If you didn’t ask for it, ignore this email.',
  });
}

export function testMail(p: { to: To; brand: MailBrand; host: string; by: string }): OutgoingMail {
  return compose(p.to, `Test email from ${p.brand.appName}`, p.brand, {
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
