import { z } from 'zod';
import { REWARDS_POLICY_TEXT } from './rewards-policy.js';

/**
 * The SAM Network Terms, the questions and answers, and the Grievance Officer (docs/panel-network.md
 * → Terms). The three panels show the same terms at sign-up: their copy is made from this file, so
 * change the text here, raise the version, and take it over there.
 *
 * A new version asks every member again the next time they open SampConnect.
 */
export const SAM_TERMS_VERSION = '2026-12-29';
export const SAM_TERMS_TITLE = 'SAM Network Terms and Conditions';
/** Beside the box. The box is never ticked for the person. */
export const SAM_CONSENT_LABEL = 'I have read and agree to the SAM Network Terms and Conditions.';

export const GRIEVANCE_OFFICER = { name: 'Manish Arora', email: 'manish@frequentresearch.com' };
/** The first answer, and the solution, counted from when the complaint was sent. */
export const GRIEVANCE_ACK_HOURS = 24;
export const GRIEVANCE_RESOLVE_DAYS = 7;

export interface TextSection {
  id: string;
  title: string;
  points: string[];
}

export const SAM_TERMS: readonly TextSection[] = [
  {
    id: 'purpose',
    title: 'What the network is for',
    points: [
      'SampConnect is a networking and communication service for registered members. You can use it to find people with similar interests or work, connect with them and write to them.',
      'It is part of your membership but separate from surveys. You never have to use it to take surveys or to earn and redeem rewards.',
    ],
  },
  {
    id: 'how',
    title: 'How it works',
    points: [
      'You open SampConnect from your dashboard with the account you already have. There is no second password.',
      'You see suggested people, search the network, send connection requests and write to people who accepted.',
      'SampConnect is for adults. Where it is opened for members under 18, they get a small version only after a parent or guardian agreed. They are not in the network and cannot write to other members.',
    ],
  },
  {
    id: 'profile',
    title: 'Your profile: what is shown and how it is used',
    points: [
      'Your profile starts with your name, photo, city and country from your panel account. Everything else, such as a headline, skills or interests, is there only if you add it.',
      'Everyone on SampConnect can find your name and what you choose to show. You decide who sees each part.',
      'Your interests, skills, industry and place are used to suggest people to you, and you to them.',
      'A blue tick means that a member’s Work, Social and Spare time profile is complete. It is not a check of who somebody is.',
      'Your email address, phone number, survey answers, rewards and anything about your health are never shown to other members and never used for suggestions. Which panel you belong to is not shown either.',
    ],
  },
  {
    id: 'messages',
    title: 'Connection requests, messages and status',
    points: [
      'Someone can write to you only after one of you sent a connection request and the other accepted it.',
      'Messages between members are text only. Photos, documents, voice notes and other files cannot be sent. You can send files only to your panel’s Support Team.',
      'You can post a status for 24 hours: words, a photo or a short video. A private status is shown to your accepted connections only, a public one to everyone who uses SampConnect. Private is chosen unless you change it. Photos and videos are checked automatically, and a status that is reported can be hidden or removed.',
      'You can decline a request, remove a connection, block a person or report them at any time.',
    ],
  },
  {
    id: 'rewards',
    title: 'Points and rewards in SampConnect',
    points: [
      REWARDS_POLICY_TEXT,
      'This applies to everything in SampConnect that gives points, now and later: games, streaks, challenges, badges, learning, events and invitations.',
      'Rewards for completed surveys are separate. They stay on your panel and follow the panel’s own reward rules.',
    ],
  },
  {
    id: 'privacy',
    title: 'Your privacy and your choices',
    points: [
      'In Settings you choose who can find you, who can send you requests and what you are notified about.',
      'Deactivate hides you from the network and stops new requests and messages. You can come back whenever you like.',
      'Delete removes your SampConnect profile, connections and activity for good. Messages you already sent stay with the people who received them, shown as from a deleted user.',
      'Neither changes your panel account, your surveys or your rewards.',
      'We keep the records the law asks us to keep, such as this agreement, complaints and support conversations, for as long as the law requires.',
    ],
  },
  {
    id: 'conduct',
    title: 'How we expect members to behave',
    points: [
      'Be respectful and honest. Use your own name and your own photo.',
      'No harassment, hate, threats, sexual content, scams, spam or selling. Do not ask others for money, passwords or medical details.',
      'Do not share other people’s private information, or anything confidential from a survey.',
      'We may remove content, or restrict or close the SampConnect account of someone who breaks these rules.',
    ],
  },
  {
    id: 'complaints',
    title: 'Complaints and the Grievance Officer',
    points: [
      `The Grievance Officer is ${GRIEVANCE_OFFICER.name}, ${GRIEVANCE_OFFICER.email}.`,
      `You can also send a complaint in SampConnect under Settings. You get a ticket number, a first answer within ${GRIEVANCE_ACK_HOURS} hours and a solution within ${GRIEVANCE_RESOLVE_DAYS} days.`,
    ],
  },
];

export interface Faq {
  id: string;
  question: string;
  answer: string;
}
export const SAM_FAQ: readonly Faq[] = [
  {
    id: 'what',
    question: 'What is SampConnect?',
    answer:
      'SampConnect is the network of our members. You can meet people who share your interests or your kind of work, connect with them and write to each other, inside the dashboard you already use.',
  },
  {
    id: 'how',
    question: 'How does it work?',
    answer:
      'Open it from the menu of your dashboard. Complete your profile, look at the suggested people in Network and send a request to the ones you would like to know. When someone accepts, you can write to each other in Messages.',
  },
  {
    id: 'discover',
    question: 'How can I discover and connect with other members?',
    answer:
      'Go to Network. You can search by name, industry, skill, interest or city, or look through everyone from A to Z. Press Connect on a card to send a request.',
  },
  {
    id: 'suggestions',
    question: 'How do suggested connections work?',
    answer:
      'We compare what members show on their profiles: interests, skills, industry and place, and the people you both know. The card says why somebody is suggested. Survey answers and health information are never used. Add interests and skills to your profile for better suggestions, and press the cross on a card to stop seeing that person.',
  },
  {
    id: 'requests',
    question: 'How can I send and accept connection requests?',
    answer:
      'Press Connect to send one. Requests you received are in Network under Requests, where you can accept or decline. The other person is not told when you decline. You can take back a request you sent while it is waiting.',
  },
  {
    id: 'messages',
    question: 'How can I message other members?',
    answer:
      'Once your request is accepted, press Message on the person’s card or open Messages. While a request is still waiting, you cannot write to each other.',
  },
  {
    id: 'attachments',
    question: 'Why are attachments restricted in member-to-member chats?',
    answer:
      'To keep everyone safe. Files can carry viruses, unwanted pictures or private documents. That is why members write to each other in text only. You can still send a file to your Support Team.',
  },
  {
    id: 'status',
    question: 'Who can see my status?',
    answer:
      'You decide each time you post one. Private: only your accepted connections. Public: everyone on SampConnect, also people you are not connected with. Private is chosen for you unless you change it. A status disappears after 24 hours, and you can delete it before that. You see who looked at it; in Settings, Privacy you can hide that you looked at the status of others.',
  },
  {
    id: 'tick',
    question: 'What is the blue tick next to a name?',
    answer:
      'It means that this member has completed all three parts of the profile: Work, Social and Spare time. My Space shows what is still missing in yours. It appears by itself when everything is there. It is not an identity check, so stay as careful as with anybody else.',
  },
  {
    id: 'points',
    question: 'Can I redeem the points I earn in games and streaks?',
    answer:
      'No. ' +
      REWARDS_POLICY_TEXT +
      ' You can use points inside SampConnect, for a new look or a streak freeze. Rewards for completed surveys are separate and stay on your panel.',
  },
  {
    id: 'support',
    question: 'How can I contact the Support Team?',
    answer:
      'Open Messages. The Support Team of your panel is always at the top. You can write to them and send pictures or documents up to 1 MB. You do not need a connection for this.',
  },
  {
    id: 'visibility',
    question: 'Who can view my profile?',
    answer:
      'Members of SampConnect can see your name, your photo and what you chose to show to everyone. For each part of your profile you decide between everyone, your connections and only you. Your email address and phone number are never shown.',
  },
  {
    id: 'data',
    question: 'How is my networking information used?',
    answer:
      'Only to run SampConnect: to show your profile, to suggest people and to deliver messages. It is not used to choose surveys for you, and other members never learn which panel you belong to.',
  },
  {
    id: 'privacy',
    question: 'How can I manage my privacy?',
    answer:
      'Open Settings and choose Privacy. There you decide who can find you, who can send you requests and who sees each part of your profile. You can also block people there.',
  },
  {
    id: 'leave',
    question: 'How can I deactivate or delete my SampConnect account?',
    answer:
      'Open Settings and choose Account. Deactivate hides you until you come back. Delete removes your SampConnect account for good, after you confirm it. Your panel account, surveys and rewards stay as they are in both cases.',
  },
  {
    id: 'after',
    question: 'What happens to my connections and messages after account deletion?',
    answer:
      'Your profile, connections, requests and activity are deleted, and nobody can find you or write to you. Messages you already sent stay with the people who received them, shown as from a deleted user. Conversations with the Support Team and complaints are kept as records.',
  },
];

// ─── The network’s own rules on the server ───────────────────────────────────

export const AcceptTermsSchema = z.object({
  /** The version the person saw. An older one is refused, so nobody agrees to a text they didn’t see. */
  version: z.string().max(20),
  accepted: z.literal(true),
});
/** The word the person types. Nothing is deleted by one press. */
export const DELETE_CONFIRM_WORD = 'DELETE';
export const DeleteMyConnectSchema = z.object({
  confirm: z.string().trim().toUpperCase().pipe(z.literal(DELETE_CONFIRM_WORD)),
});

// ─── Complaints ──────────────────────────────────────────────────────────────

export const GRIEVANCE_KINDS = [
  { id: 'person', label: 'A person or their behaviour' },
  { id: 'content', label: 'Something that was shown to me' },
  { id: 'privacy', label: 'My privacy or my data' },
  { id: 'account', label: 'My account' },
  { id: 'other', label: 'Something else' },
] as const;
export type GrievanceKind = (typeof GRIEVANCE_KINDS)[number]['id'];
const GrievanceKindSchema = z.enum(
  GRIEVANCE_KINDS.map((k) => k.id) as [GrievanceKind, ...GrievanceKind[]],
);
export const GRIEVANCE_STATES = ['new', 'acknowledged', 'resolved'] as const;
export type GrievanceState = (typeof GRIEVANCE_STATES)[number];

export const SendGrievanceSchema = z.object({
  /** The same complaint sent twice makes one ticket. */
  clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  kind: GrievanceKindSchema,
  text: z.string().trim().min(10).max(3000),
});
export type SendGrievance = z.input<typeof SendGrievanceSchema>;

export interface GrievanceReply {
  text: string;
  at: string;
}
export interface Grievance {
  /** What the person is told: SC-2026-000042. */
  ticket: string;
  kind: GrievanceKind;
  text: string;
  state: GrievanceState;
  createdAt: string;
  /** The first answer is due by then, the solution by `dueAt`. */
  ackDueAt: string;
  dueAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  replies: GrievanceReply[];
}

// For MADP, where the team answers.
export const GRIEVANCE_FILTERS = ['open', 'overdue', 'resolved', 'all'] as const;
export const GrievanceListSchema = z.object({
  state: z.enum(GRIEVANCE_FILTERS).default('open'),
  /** Comma-separated panel ids; without it every panel. */
  panels: z.string().max(400).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
export const AnswerGrievanceSchema = z.object({
  clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  text: z.string().trim().min(1).max(3000),
  resolve: z.boolean().default(false),
});
export interface AdminGrievance extends Omit<Grievance, 'replies'> {
  panel: string;
  externalUserId: string;
  personId: string;
  displayName: string;
  overdue: boolean;
  replies: (GrievanceReply & { by: string })[];
}
export interface AdminGrievancePage {
  items: AdminGrievance[];
  total: number;
  page: number;
  limit: number;
  counts: { open: number; overdue: number; resolved: number };
}
