import { z } from 'zod';
import { ServerIdSchema } from './ids.js';

/**
 * External guests: people outside the organization invited to a meeting by email.
 *
 * A guest has no account. Each one gets a personal join link (`/join/<token>`, a signed,
 * unguessable token) by email together with a calendar invite (.ics), and can RSVP, add
 * the meeting to their calendar and join the call from it. Guests always wait in the lobby
 * until someone in the call admits them.
 *
 * Email goes through the organization's own SMTP server (self-hosted, no third-party
 * service). Without SMTP configured, invites are not emailed and the organizer copies
 * the link instead (`invite.status = 'not_configured'`).
 */
export const MAX_MEETING_GUESTS = 100;

export const GuestEmailSchema = z.string().trim().toLowerCase().email().max(254);

export const GuestInputSchema = z.object({
  email: GuestEmailSchema,
  /** Shown to everyone in the meeting. Defaults to the part of the email before the @. */
  name: z.string().trim().max(80).optional(),
});
export type GuestInput = z.input<typeof GuestInputSchema>;

export const GUEST_RESPONSES = ['pending', 'accepted', 'tentative', 'declined'] as const;

/**
 * sending: queued. sent: the SMTP server accepted it. failed: it didn't (see `error`).
 * not_configured: this server has no SMTP settings, so nothing was sent.
 * external: another system sends the invitations (a SampForce meeting, see calendar.ts).
 */
export const INVITE_EMAIL_STATUSES = [
  'sending',
  'sent',
  'failed',
  'not_configured',
  'external',
] as const;
export const InviteEmailStatusSchema = z.enum(INVITE_EMAIL_STATUSES);
export type InviteEmailStatus = z.infer<typeof InviteEmailStatusSchema>;

export const MeetingGuestSchema = z.object({
  guestId: ServerIdSchema,
  email: z.string(),
  name: z.string(),
  response: z.enum(GUEST_RESPONSES),
  /** invite: the organizer added them. link: they joined through the meeting's guest link. */
  via: z.enum(['invite', 'link']).optional(),
  /** They proved they own the email address with a one-time code (guest link only). */
  emailVerified: z.boolean().optional(),
  invite: z.object({
    status: InviteEmailStatusSchema,
    /** When the last email (invite, update or cancellation) was attempted. */
    at: z.string().datetime().nullable(),
    error: z.string().nullable(),
  }),
});
export type MeetingGuest = z.infer<typeof MeetingGuestSchema>;

/** GET /v1/meetings/:id/guests/:guestId/link (organizer): the guest's personal join link. */
export const GuestLinkResponseSchema = z.object({ url: z.string().url() });
export type GuestLinkResponse = z.infer<typeof GuestLinkResponseSchema>;

// ---------- the meeting's guest link (anyone with the link) ----------

/**
 * One shareable link per meeting (`/join/m/<token>`, per series for recurring meetings) for
 * people outside the organization. Whoever opens it gives their name and email, proves the
 * email with a one-time code when `verifyEmail` is on (and email is set up), and becomes a
 * guest of the meeting with their own personal link. They still wait in the lobby until
 * someone in the call admits them.
 */
export const GUEST_ADMISSIONS = ['lobby', 'auto'] as const;
export const GuestAdmissionSchema = z.enum(GUEST_ADMISSIONS);
export type GuestAdmission = z.infer<typeof GuestAdmissionSchema>;

/** Letters and digits, 4 to 12 long (shown to the organizer, typed by guests). */
export const MeetingPasscodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{4,12}$/, 'Use 4 to 12 letters or digits');

export const GuestAccessProblemSchema = z.object({
  code: z.enum(['address_local', 'address_http', 'address_missing', 'no_call_server']),
  /** What is wrong and what outsiders see. */
  message: z.string(),
  /** How to fix it. */
  fix: z.string(),
});
export type GuestAccessProblem = z.infer<typeof GuestAccessProblemSchema>;

export const MeetingGuestLinkSchema = z.object({
  url: z.string().url(),
  enabled: z.boolean(),
  /** Ask for a one-time code sent to the guest's email before they get in. */
  verifyEmail: z.boolean(),
  /** Whether this server can send email (codes need it; without it verification is skipped). */
  emailEnabled: z.boolean(),
  /** Only the organizer can turn the link off, change verification or make a new link. */
  canManage: z.boolean(),
  /** lobby: someone in the call lets each guest in. auto: guests go straight into the call. */
  admission: GuestAdmissionSchema,
  /** Guests who open the guest link must type this. Null: no passcode. */
  passcode: z.string().nullable(),
  /** Locked: nobody new gets in (guest link or invitation); people already admitted stay. */
  locked: z.boolean(),
  /**
   * Things on this server that stop people outside the organization from joining, in plain
   * words (the address is localhost or not HTTPS, no call server...). Empty when all is well.
   */
  problems: z.array(GuestAccessProblemSchema),
});
export type MeetingGuestLink = z.infer<typeof MeetingGuestLinkSchema>;

/** PATCH /v1/meetings/:id/guest-link (organizer). `reset` makes a new link; the old one stops. */
export const UpdateMeetingGuestLinkSchema = z.object({
  enabled: z.boolean().optional(),
  verifyEmail: z.boolean().optional(),
  reset: z.boolean().optional(),
  admission: GuestAdmissionSchema.optional(),
  /** A passcode, or null to remove it. */
  passcode: MeetingPasscodeSchema.nullable().optional(),
  locked: z.boolean().optional(),
});
export type UpdateMeetingGuestLink = z.infer<typeof UpdateMeetingGuestLinkSchema>;

/** GET /v1/guest-link/:token: what the guest link page shows before anyone signs in. */
export const OpenInviteViewSchema = z.object({
  title: z.string(),
  agenda: z.string(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  timeZone: z.string(),
  media: z.enum(['audio', 'video']),
  status: z.enum(['scheduled', 'cancelled']),
  recurrence: z.string().nullable(),
  organizerName: z.string(),
  organizationName: z.string(),
  /** The company's logo as an image path under the API (versioned), null without one. */
  organizationLogo: z.string().nullable().optional(),
  /** A one-time code will be emailed before the guest gets in. */
  verifyEmail: z.boolean(),
  /** The guest must type the meeting passcode. */
  passcodeRequired: z.boolean().optional(),
  /** The host locked the meeting: nobody new can join right now. */
  locked: z.boolean().optional(),
  /** Guests go straight in (auto) or wait for someone to let them in (lobby). */
  admission: GuestAdmissionSchema.optional(),
  joinOpensAt: z.string().datetime(),
  joinClosesAt: z.string().datetime(),
});
export type OpenInviteView = z.infer<typeof OpenInviteViewSchema>;

export const GUEST_CODE_LENGTH = 6;
/** How long an emailed code works. */
export const GUEST_CODE_MINUTES = 10;

/** POST /v1/guest-link/:token/code: email a one-time code to this address. */
export const OpenInviteCodeRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: GuestEmailSchema,
  /** The meeting passcode, when the organizer set one (checked before any email goes out). */
  passcode: z.string().trim().max(40).optional(),
});
export const OpenInviteCodeResponseSchema = z.object({
  sent: z.literal(true),
  expiresInMinutes: z.number().int(),
});
export type OpenInviteCodeResponse = z.infer<typeof OpenInviteCodeResponseSchema>;

/** POST /v1/guest-link/:token/join: become a guest (with the code when verification is on). */
export const OpenInviteJoinRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: GuestEmailSchema,
  code: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, 'Enter the 6-digit code')
    .optional(),
  /** The meeting passcode, when the organizer set one. */
  passcode: z.string().trim().max(40).optional(),
});
/** The guest's own link token: the page moves on to `/join/<token>` (lobby, then the call). */
export const OpenInviteJoinResponseSchema = z.object({ token: z.string(), url: z.string().url() });
export type OpenInviteJoinResponse = z.infer<typeof OpenInviteJoinResponseSchema>;

// ---------- lobby (on the call record) ----------

/** Someone waiting in the lobby of a live call. Everyone in the call sees the list. */
export const CallLobbyEntrySchema = z.object({
  guestId: ServerIdSchema,
  meetingId: ServerIdSchema,
  name: z.string(),
  email: z.string(),
  requestedAt: z.string().datetime(),
});
export type CallLobbyEntry = z.infer<typeof CallLobbyEntrySchema>;

/** A guest who was let into (or turned away from) a call. */
export const CallGuestSchema = z.object({
  guestId: ServerIdSchema,
  meetingId: ServerIdSchema,
  name: z.string(),
  email: z.string(),
  /** admitted: may connect. joined: in the room. left: was in. denied: turned away. */
  state: z.enum(['admitted', 'joined', 'left', 'denied']),
  decidedBy: ServerIdSchema,
  joinedAt: z.string().datetime().nullable(),
});
export type CallGuest = z.infer<typeof CallGuestSchema>;

/** LiveKit identities of guests start with this, so they can't collide with user ids. */
export const GUEST_IDENTITY_PREFIX = 'guest:';
export const guestIdentity = (guestId: string) => `${GUEST_IDENTITY_PREFIX}${guestId}`;
export const isGuestIdentity = (identity: string) => identity.startsWith(GUEST_IDENTITY_PREFIX);

// ---------- public guest endpoints (authenticated by the link token) ----------

/** Guests may wait in the lobby from this long before the start ... */
export const GUEST_EARLY_JOIN_MINUTES = 30;
/** ... until this long after the scheduled end. */
export const GUEST_LATE_JOIN_MINUTES = 120;

/** GET /v1/guest/:token: what the join page shows. No member ids or emails other than the guest's. */
export const GuestMeetingViewSchema = z.object({
  meetingId: ServerIdSchema,
  title: z.string(),
  agenda: z.string(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  timeZone: z.string(),
  media: z.enum(['audio', 'video']),
  status: z.enum(['scheduled', 'cancelled']),
  /** Recurring meetings: "Weekly on Tuesday". The times above are the next meeting's. */
  recurrence: z.string().nullable().optional(),
  organizerName: z.string(),
  organizationName: z.string(),
  /** The company's logo as an image path under the API (versioned), null without one. */
  organizationLogo: z.string().nullable().optional(),
  guest: z.object({
    guestId: ServerIdSchema,
    name: z.string(),
    email: z.string(),
    response: z.enum(GUEST_RESPONSES),
  }),
  /** Earliest and latest time the guest may join. */
  joinOpensAt: z.string().datetime(),
  joinClosesAt: z.string().datetime(),
  /** Guests go straight in (auto) or wait in the lobby. */
  admission: GuestAdmissionSchema.optional(),
  /** Booked meetings held elsewhere: "In person: …" or "Meeting link: …". */
  place: z.string().nullable().optional(),
});
export type GuestMeetingView = z.infer<typeof GuestMeetingViewSchema>;

export const GuestRsvpRequestSchema = z.object({
  response: z.enum(['accepted', 'tentative', 'declined']),
});

/** POST /v1/guest/:token/lobby: ask to join (the name others will see). */
export const GuestLobbyRequestSchema = z.object({ name: z.string().trim().min(1).max(80) });

/**
 * GET or POST /v1/guest/:token/lobby. The guest page polls this every few seconds.
 * too_early / ended / cancelled: can't join now. not_started: nobody has started the call yet
 * (a guest who already pressed Join keeps polling with their name and enters the lobby as soon
 * as it starts). ready: the call is live; press Join to ask to be let in. waiting: in the lobby. admitted: `join` holds a short-lived SFU token. denied: turned away. locked: the host locked
 * the meeting, so nobody new gets in until they unlock it.
 */
export const GUEST_JOIN_STATES = [
  'too_early',
  'not_started',
  'ready',
  'waiting',
  'admitted',
  'denied',
  'ended',
  'cancelled',
  'locked',
] as const;
export const GuestJoinStateSchema = z.object({
  state: z.enum(GUEST_JOIN_STATES),
  callId: ServerIdSchema.nullable(),
  /** The call is being recorded (shown to the guest before and during the call). */
  recording: z.boolean(),
  /** Live captions are available in this call. */
  captions: z.boolean().optional(),
  /** Caption text is kept with speaker names for the minutes. */
  captionsSaved: z.boolean().optional(),
  /** Same shape as CallJoin (kept local: calls.ts imports this file). */
  join: z
    .object({
      /** livekit (default) or jitsi: then `url` is the Jitsi page to show. */
      engine: z.enum(['livekit', 'jitsi']).optional(),
      url: z.string(),
      token: z.string(),
      expiresAt: z.string().datetime(),
      can: z
        .object({ voice: z.boolean(), video: z.boolean(), screenShare: z.boolean() })
        .optional(),
    })
    .nullable(),
});
export type GuestJoinState = z.infer<typeof GuestJoinStateSchema>;

// ---------- meeting chat for guests ----------

/**
 * `metadata.guest` on a message an external guest wrote in the meeting chat. Its `senderId`
 * is the guest's identity (`guest:<guestId>`), which is never a user id.
 */
export const MessageGuestMetadataSchema = z.object({
  guestId: ServerIdSchema,
  name: z.string(),
});
export type MessageGuestMetadata = z.infer<typeof MessageGuestMetadataSchema>;

/** Display name for a message's sender when it came from a guest, else null. */
export function guestSenderName(message: { metadata?: Record<string, unknown> }): string | null {
  const g = message.metadata?.guest as Partial<MessageGuestMetadata> | undefined;
  return g && typeof g.name === 'string' ? g.name : null;
}

/**
 * What a guest sees of the meeting chat: only messages from while the current call has been
 * live (never the conversation's earlier history), and only while they're admitted to it.
 * Attachments show by name; guests can't open members' files.
 */
export const GuestChatMessageSchema = z.object({
  messageId: ServerIdSchema,
  senderName: z.string(),
  fromGuest: z.boolean(),
  mine: z.boolean(),
  text: z.string(),
  attachmentNames: z.array(z.string()),
  createdAt: z.string().datetime(),
  editedAt: z.string().datetime().nullable(),
});
export type GuestChatMessage = z.infer<typeof GuestChatMessageSchema>;

export const GuestChatResponseSchema = z.object({ messages: z.array(GuestChatMessageSchema) });
export type GuestChatResponse = z.infer<typeof GuestChatResponseSchema>;

export const GuestChatSendSchema = z.object({ text: z.string().trim().min(1).max(4000) });
