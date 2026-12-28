import type { EmailTemplateInfo } from '@sampledge/contracts';
import { oneTimeCodeMail } from '../auth/one-time-code.js';
import { newDeviceMail } from '../auth/sign-in-mail.js';
import { calendarReminderMail } from '../calendy/calendar-mail.js';
import { campaignHtml } from '../business/marketing/campaign-mail.js';
import { healthAlertMail } from '../health/health-alerts.mail.js';
import { planExpiryMail } from '../plan-expiry/plan-expiry.mail.js';
import { guestCodeEmail, guestEmail, hostBookingEmail } from '../meetings/guest-email.js';
import {
  accountActivatedMail,
  accountReactivatedMail,
  accountSuspendedMail,
  activationReminderMail,
  clientAppMail,
  connectInviteMail,
  invitationExpiredMail,
  invitationMail,
  invitationResentMail,
  passwordMail,
  testMail,
  verificationCodeMail,
} from './account-mail.js';
import {
  safetyAlertMail,
  safetyAppealMail,
  safetyBannedMail,
  safetyRestoredMail,
  safetySuspendedMail,
  safetyWarningMail,
} from './safety-mail.js';
import { voiceMail } from '../voice/voice.mail.js';
import { SAMPCONNECT_BRAND, type MailBrand } from './layout.js';
import type { OutgoingMail } from './mailer.service.js';

/** What a sample is made with. Its names, links and codes are invented and open nothing. */
interface Sample {
  to: { name: string; email: string };
  base: string;
  now: Date;
  /** SampConnect's look, and an example organization's. */
  own: MailBrand;
  org: MailBrand;
}
type Template = EmailTemplateInfo & { make: (s: Sample) => OutgoingMail };

const ORG = 'Sunrise Research';
const DAY = 86_400_000;
const invite = (s: Sample, kind: Parameters<typeof invitationMail>[0]['kind']) => ({
  to: s.to,
  brand: kind === 'console_admin' ? s.own : s.org,
  kind,
  invitedBy: 'Asha Mehta',
  link: `${s.base}/activate#token=example`,
  loginUrl: `${s.base}/${kind === 'console_admin' ? 'console' : 'login'}`,
  expiresAt: new Date(s.now.getTime() + 7 * DAY),
});
/** Tomorrow, 15:00 to 15:45 in India. */
const meeting = (s: Sample) => {
  const startsAt = new Date(s.now.getTime() + DAY);
  startsAt.setUTCHours(9, 30, 0, 0);
  return {
    title: 'Project kickoff',
    agenda: '1. Introductions\n2. Goals and timeline\n3. Next steps',
    startsAt,
    endsAt: new Date(startsAt.getTime() + 45 * 60_000),
    timeZone: 'Asia/Kolkata',
    organizerName: 'Asha Mehta',
    organizationName: ORG,
    poweredBy: 'SampConnect',
    color: s.org.color,
    guestName: s.to.name,
    url: `${s.base}/join/example`,
  };
};
const guest =
  (kind: Parameters<typeof guestEmail>[0], extra: object = {}) =>
  (s: Sample) => ({
    to: s.to,
    ...guestEmail(kind, { ...meeting(s), ...extra }),
  });
const booking = (kind: Parameters<typeof hostBookingEmail>[0]) => (s: Sample) => ({
  to: s.to,
  ...hostBookingEmail(kind, {
    ...meeting(s),
    hostName: s.to.name,
    title: 'Intro call with Ravi Kumar',
    agenda: 'I would like to see how reports work.',
    guests: ['Ravi Kumar <ravi@client.example>'],
    place: null,
    url: `${s.base}/?calendar=example`,
    brand: s.org,
  }),
});
const problem = { kind: 'errors', subject: 'calls', worst: 22, limit: 5 } as const;

/** Every email SampConnect sends, in the order the console lists them (docs/email.md). */
const TEMPLATES: Template[] = [
  {
    id: 'invite_super_admin_primary',
    group: 'invitations',
    label: 'New organization, first Super Admin',
    when: 'You create an organization in the console',
    make: (s) => invitationMail(invite(s, 'super_admin_primary')),
  },
  {
    id: 'invite_super_admin',
    group: 'invitations',
    label: 'Super Admin invitation',
    when: 'Another Super Admin is added to an organization',
    make: (s) => invitationMail(invite(s, 'super_admin')),
  },
  {
    id: 'invite_admin',
    group: 'invitations',
    label: 'Admin invitation',
    when: 'An Admin is added to an organization',
    make: (s) => invitationMail(invite(s, 'admin')),
  },
  {
    id: 'invite_member',
    group: 'invitations',
    label: 'Member invitation',
    when: 'A member is added to an organization',
    make: (s) => invitationMail(invite(s, 'member')),
  },
  {
    id: 'invite_guest',
    group: 'invitations',
    label: 'Guest invitation',
    when: 'A guest account is added to an organization',
    make: (s) => invitationMail(invite(s, 'guest')),
  },
  {
    id: 'invite_console_admin',
    group: 'invitations',
    label: 'Console team invitation',
    when: 'Someone is added to the console team',
    make: (s) => invitationMail(invite(s, 'console_admin')),
  },
  {
    id: 'invite_resent',
    group: 'invitations',
    label: 'Invitation sent again',
    when: 'An administrator chooses Send again',
    make: (s) => invitationResentMail(invite(s, 'member')),
  },
  {
    id: 'invite_reminder',
    group: 'invitations',
    label: 'Activation reminder',
    when: 'A day before an unused invitation ends',
    make: (s) =>
      activationReminderMail({
        ...invite(s, 'member'),
        expiresAt: new Date(s.now.getTime() + DAY),
      }),
  },
  {
    id: 'invite_expired',
    group: 'invitations',
    label: 'Invitation expired',
    when: 'An invitation ends before it was used',
    make: (s) => invitationExpiredMail({ ...invite(s, 'member'), expiresAt: s.now }),
  },
  {
    id: 'account_activated',
    group: 'account',
    label: 'Account activated',
    when: 'The person has chosen a password',
    make: (s) =>
      accountActivatedMail({
        to: s.to,
        brand: s.org,
        role: 'Member',
        loginUrl: `${s.base}/login`,
      }),
  },
  {
    id: 'account_suspended',
    group: 'account',
    label: 'Account suspended',
    when: 'An administrator suspends someone',
    make: (s) => accountSuspendedMail({ to: s.to, brand: s.org, whole: false }),
  },
  {
    id: 'account_reactivated',
    group: 'account',
    label: 'Account reactivated',
    when: 'An administrator switches an account back on',
    make: (s) =>
      accountReactivatedMail({
        to: s.to,
        brand: s.org,
        whole: false,
        loginUrl: `${s.base}/login`,
      }),
  },
  {
    id: 'account_safety_warning',
    group: 'account',
    label: 'Safety warning',
    when: 'One of the official warnings before a suspension',
    make: (s) =>
      safetyWarningMail({
        to: s.to,
        brand: s.own,
        number: 2,
        heading: 'Second warning: immediate action required',
        category: 'Harassment and bullying',
        place: 'Group chats',
        at: s.now,
        left: 1,
        nextHours: 48,
        link: `${s.base}/app`,
      }),
  },
  {
    id: 'account_safety_suspended',
    group: 'account',
    label: 'Safety suspension',
    when: 'An account is suspended for breaking the rules again',
    make: (s) =>
      safetySuspendedMail({
        to: s.to,
        brand: s.own,
        category: 'Harassment and bullying',
        at: s.now,
        until: new Date(s.now.getTime() + 2 * DAY),
        hours: 48,
        needsApproval: true,
        caseNo: 'SC-7K2M9QX',
        link: `${s.base}/appeal#t=example`,
      }),
  },
  {
    id: 'account_safety_banned',
    group: 'account',
    label: 'Permanent restriction',
    when: 'A Console Admin permanently restricts an account',
    make: (s) =>
      safetyBannedMail({
        to: s.to,
        brand: s.own,
        category: 'Threats and violence',
        at: s.now,
        caseNo: 'SC-7K2M9QX',
        link: `${s.base}/appeal#t=example`,
      }),
  },
  {
    id: 'account_safety_restored',
    group: 'account',
    label: 'Account restored after a suspension',
    when: 'A Console Admin gives a suspended account back',
    make: (s) =>
      safetyRestoredMail({
        to: s.to,
        brand: s.own,
        at: s.now,
        caseNo: 'SC-7K2M9QX',
        loginUrl: `${s.base}/login`,
      }),
  },
  {
    id: 'account_safety_appeal',
    group: 'account',
    label: 'Appeal update',
    when: 'An appeal arrives or its status changes',
    make: (s) =>
      safetyAppealMail({
        to: s.to,
        brand: s.own,
        appealNo: 'AP-4R8T2WN',
        status: 'info_required',
        note: 'Please add a screenshot of the whole conversation.',
        link: `${s.base}/appeal#t=example`,
      }),
  },
  {
    id: 'safety_alert',
    group: 'platform',
    label: 'Security alert: account suspended',
    when: 'An account is suspended, an appeal arrives or a critical incident happens',
    make: (s) =>
      safetyAlertMail({
        to: s.to,
        brand: s.own,
        kind: 'suspended',
        person: {
          name: 'Example Person',
          email: 'person@example.com',
          userId: '0190f0c2-example',
          organization: ORG,
          accountType: 'Work account',
        },
        category: 'Harassment and bullying',
        severity: 'High',
        place: 'Group chats',
        strikes: 2,
        suspensions: 1,
        at: s.now,
        until: new Date(s.now.getTime() + 2 * DAY),
        caseNo: 'SC-7K2M9QX',
        link: `${s.base}/console?tab=safety-suspended`,
      }),
  },
  {
    id: 'organization_suspended',
    group: 'account',
    label: 'Organization suspended',
    when: 'You suspend an organization; its Super Admins are told',
    make: (s) => accountSuspendedMail({ to: s.to, brand: s.org, whole: true }),
  },
  {
    id: 'organization_reactivated',
    group: 'account',
    label: 'Organization reactivated',
    when: 'You switch an organization back on; its Super Admins are told',
    make: (s) =>
      accountReactivatedMail({ to: s.to, brand: s.org, whole: true, loginUrl: `${s.base}/login` }),
  },
  {
    id: 'password_reset',
    group: 'security',
    label: 'Password reset',
    when: 'Someone chooses Forgot password',
    make: (s) =>
      passwordMail({
        to: s.to,
        brand: s.org,
        first: false,
        link: `${s.base}/reset-password#token=example`,
        minutes: 30,
      }),
  },
  {
    id: 'password_setup',
    group: 'security',
    label: 'Password setup',
    when: 'Forgot password on an account made with a social sign-in',
    make: (s) =>
      passwordMail({
        to: s.to,
        brand: s.own,
        first: true,
        link: `${s.base}/reset-password#token=example`,
        minutes: 30,
      }),
  },
  {
    id: 'email_verification',
    group: 'security',
    label: 'Email address check',
    when: 'A new personal account confirms its address',
    make: (s) => verificationCodeMail({ to: s.to, brand: s.own, code: '482915', minutes: 15 }),
  },
  {
    id: 'sign_in_alert',
    group: 'security',
    label: 'New device alert',
    when: 'An account is used on a device for the first time',
    make: (s) =>
      newDeviceMail({
        to: s.to,
        brand: s.org,
        where: ORG,
        device: 'Chrome on Windows',
        ip: '203.0.113.24',
        at: s.now,
        timeZone: 'Asia/Kolkata',
        link: `${s.base}/app?s=settings-security`,
      }),
  },
  {
    id: 'console_sign_in_code',
    group: 'security',
    label: 'Console sign-in code',
    when: 'A Console Admin signs in with an emailed code',
    make: (s) => oneTimeCodeMail({ to: s.to, code: '604172', purpose: 'sign-in', minutes: 10 }),
  },
  {
    id: 'console_setup_code',
    group: 'security',
    label: 'Console setup code',
    when: 'The first Console Admin is set up',
    make: (s) => oneTimeCodeMail({ to: s.to, code: '318540', purpose: 'setup', minutes: 10 }),
  },
  {
    id: 'meeting_invite',
    group: 'meetings',
    label: 'Meeting invitation',
    when: 'A guest is added to a meeting (with a calendar file)',
    make: guest('invite'),
  },
  {
    id: 'calendar_reminder',
    group: 'meetings',
    label: 'Calendar reminder',
    when: 'An event in My Calendar is coming up and the person switched email reminders on',
    make: (s) => {
      const m = meeting(s);
      return calendarReminderMail({
        to: s.to,
        brand: s.org,
        base: s.base,
        e: {
          title: 'Diwali celebration at the office',
          when: 'Tomorrow at 15:00',
          startsAt: m.startsAt,
          timeZone: m.timeZone,
          allDay: false,
          place: 'Main hall',
          link: null,
          path: '/app',
        },
      });
    },
  },
  {
    id: 'meeting_updated',
    group: 'meetings',
    label: 'Meeting changed',
    when: 'The time or details of a meeting change',
    make: guest('updated'),
  },
  {
    id: 'meeting_reminder',
    group: 'meetings',
    label: 'Meeting reminder',
    when: 'Before a booked meeting starts',
    make: guest('reminder', { agenda: '', minutesBefore: 60 }),
  },
  {
    id: 'meeting_cancelled',
    group: 'meetings',
    label: 'Meeting cancelled',
    when: 'The organizer cancels a meeting',
    make: guest('cancelled'),
  },
  {
    id: 'meeting_removed',
    group: 'meetings',
    label: 'Removed from a meeting',
    when: 'The organizer removes a guest',
    make: guest('cancelled-for-you'),
  },
  {
    id: 'meeting_code',
    group: 'meetings',
    label: 'Meeting entry code',
    when: 'A guest confirms their address before joining',
    make: (s) => ({
      to: s.to,
      ...guestCodeEmail({ ...meeting(s), code: '730264', minutes: 10 }),
    }),
  },
  {
    id: 'booking_new',
    group: 'meetings',
    label: 'New booking',
    when: 'Someone books through a booking link; the host is told',
    make: booking('booked'),
  },
  {
    id: 'booking_moved',
    group: 'meetings',
    label: 'Booking moved',
    when: 'The client picks another time',
    make: booking('moved'),
  },
  {
    id: 'booking_cancelled',
    group: 'meetings',
    label: 'Booking cancelled',
    when: 'The client cancels',
    make: booking('cancelled'),
  },
  {
    id: 'network_invite',
    group: 'people',
    label: 'Invitation to connect',
    when: 'Someone invites a person who isn’t on SampConnect yet',
    make: (s) =>
      connectInviteMail({
        to: s.to,
        from: 'Asha Mehta',
        who: `Asha Mehta (${ORG})`,
        link: `${s.base}/invite/example`,
      }),
  },
  {
    id: 'client_app',
    group: 'people',
    label: 'App connection for a client',
    when: 'The Console emails a client the line that puts the chat inside its own app',
    make: (s) =>
      clientAppMail({
        to: s.to,
        brand: s.own,
        client: ORG,
        app: 'Sunrise Portal',
        address: 'https://portal.sunrise.example',
        line: `<script src="${s.base}/chat.js" data-client="example" defer></script>`,
      }),
  },
  {
    id: 'campaign',
    group: 'people',
    label: 'Business campaign',
    when: 'An organization sends a broadcast; the words, picture and buttons are its own',
    make: (s) => ({
      to: s.to,
      subject: 'Your December offer from Sunrise Research',
      text: `Hi ${s.to.name},\n\nThank you for being with us this year.\n`,
      html: campaignHtml({
        look: { name: ORG, logoUrl: null, color: s.org.color },
        bodyHtml:
          'Hi there,<br><br>Thank you for being with us this year. Until 31 December every new study comes with a free results workshop.<br><br>Reply to this email or pick a time below.',
        imageUrl: null,
        buttons: [
          { label: 'Book a time', url: s.base },
          { label: 'See the offer', url: s.base },
        ],
        footer: [ORG, '12 MG Road, Bengaluru 560001'],
        unsubscribe: s.base,
        pixel: null,
      }),
    }),
  },
  {
    id: 'plan_reminder',
    group: 'account',
    label: 'Plan ends soon',
    when: '30, 15, 7, 3 and 1 days before an organization’s plan ends',
    make: (s) =>
      planExpiryMail({
        to: s.to,
        brand: s.org,
        kind: 'reminder',
        title: 'Growth ends in 7 days',
        text: 'Growth for Sunrise Research ends on 31 December 2026. Renew before then so chats, calls and meetings carry on without a pause.',
        extra: '',
        link: `${s.base}/app`,
      }),
  },
  {
    id: 'plan_expired',
    group: 'account',
    label: 'Plan ended, grace period',
    when: 'The plan ended and the grace days started',
    make: (s) =>
      planExpiryMail({
        to: s.to,
        brand: s.org,
        kind: 'expired',
        title: 'Your subscription has expired',
        text: 'Growth for Sunrise Research ended on 31 December 2026. Everything keeps working for 7 more days (grace period). Renew to avoid a pause.',
        extra: '',
        link: `${s.base}/app`,
      }),
  },
  {
    id: 'plan_locked',
    group: 'account',
    label: 'Organization paused, plan ended',
    when: 'The grace days are over',
    make: (s) =>
      planExpiryMail({
        to: s.to,
        brand: s.org,
        kind: 'locked',
        title: 'SampConnect is paused for your organization',
        text: 'Growth for Sunrise Research has ended. History stays readable; calls and new messages are paused until it is renewed. Nothing has been deleted.',
        extra: '',
        link: `${s.base}/app`,
      }),
  },
  {
    id: 'plan_renewed',
    group: 'account',
    label: 'Plan renewed',
    when: 'The plan is renewed after it ended',
    make: (s) =>
      planExpiryMail({
        to: s.to,
        brand: s.org,
        kind: 'renewed',
        title: 'Welcome back!',
        text: 'Growth for Sunrise Research is renewed. Everything is unlocked again.',
        extra: '',
        link: `${s.base}/app`,
      }),
  },
  {
    id: 'plan_message',
    group: 'account',
    label: 'Message about the plan',
    when: 'You send a message under Plan expiry',
    make: (s) =>
      planExpiryMail({
        to: s.to,
        brand: s.org,
        kind: 'message',
        title: 'A message about your plan',
        text: 'We can keep your workspace open for two more weeks while your order is approved.',
        extra: '',
        link: `${s.base}/app`,
      }),
  },
  {
    id: 'voice_received',
    group: 'people',
    label: 'Your Voice: received',
    when: 'Someone sends feedback, a question or an idea',
    make: (s) =>
      voiceMail({
        to: s.to,
        brand: s.org,
        kind: 'received',
        text: 'We received “Dark mode for the calendar”. Your reference is ID-7K3QF2.',
        ref: 'ID-7K3QF2',
        title: 'Dark mode for the calendar',
        status: 'Submitted',
        link: `${s.base}/app`,
      }),
  },
  {
    id: 'voice_reply',
    group: 'people',
    label: 'Your Voice: answered',
    when: 'The team answers a submission',
    make: (s) =>
      voiceMail({
        to: s.to,
        brand: s.org,
        kind: 'reply',
        text: 'There is a new answer to “Dark mode for the calendar” (ID-7K3QF2).',
        ref: 'ID-7K3QF2',
        title: 'Dark mode for the calendar',
        status: 'Answered',
        link: `${s.base}/app`,
      }),
  },
  {
    id: 'voice_status',
    group: 'people',
    label: 'Your Voice: status',
    when: 'A submission moves on (off until a team turns it on)',
    make: (s) =>
      voiceMail({
        to: s.to,
        brand: s.org,
        kind: 'status',
        text: '“Dark mode for the calendar” (ID-7K3QF2) is now: Resolved.',
        ref: 'ID-7K3QF2',
        title: 'Dark mode for the calendar',
        status: 'Resolved',
        link: `${s.base}/app`,
      }),
  },
  {
    id: 'health_problem',
    group: 'platform',
    label: 'Health alert',
    when: 'Something on the platform needs a look',
    make: (s) =>
      healthAlertMail({ to: s.to, started: [problem], over: [], link: `${s.base}/console` }),
  },
  {
    id: 'health_over',
    group: 'platform',
    label: 'Health alert over',
    when: 'The problem is gone',
    make: (s) =>
      healthAlertMail({ to: s.to, started: [], over: [problem], link: `${s.base}/console` }),
  },
  {
    id: 'test',
    group: 'platform',
    label: 'Test email',
    when: 'You choose Send test email',
    make: (s) => testMail({ to: s.to, brand: s.own, host: 'smtp.example.com', by: 'Asha Mehta' }),
  },
];

const info = ({ make: _, ...rest }: Template): EmailTemplateInfo => rest;
export const emailTemplates = (): EmailTemplateInfo[] => TEMPLATES.map(info);

/** One template filled with sample names, or null when there is no such template. */
export function sampleMail(
  id: string,
  p: {
    to: { name: string; email: string };
    base: string;
    supportEmail: string | null;
    /** The example organization's colour. */
    color?: string;
    now?: Date;
  },
): { info: EmailTemplateInfo; mail: OutgoingMail } | null {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) return null;
  const own = { ...SAMPCONNECT_BRAND, supportEmail: p.supportEmail };
  const org = { ...own, organizationName: ORG, color: p.color ?? own.color };
  return {
    info: info(t),
    mail: t.make({ to: p.to, base: p.base, now: p.now ?? new Date(), own, org }),
  };
}
