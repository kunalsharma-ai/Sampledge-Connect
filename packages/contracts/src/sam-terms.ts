import { z } from 'zod';
import { LIVE_RECENT_MINUTES } from './live-now.js';
import { REWARDS_POLICY_TEXT } from './rewards-policy.js';

/**
 * The SampConnect Terms, the questions and answers, and the Grievance Officer (docs/panel-network.md
 * → Terms). The three panels show the same terms at sign-up: their copy is made from this file, so
 * change the text here, raise the version, and take it over there.
 *
 * A new version asks every member again the next time they open SampConnect.
 */
export const SAM_TERMS_VERSION = '2027-01-03';
export const SAM_TERMS_TITLE = 'SampConnect Terms and Conditions';
/** Beside the box. The box is never ticked for the person. */
export const SAM_CONSENT_LABEL = 'I have read and agree to the SampConnect Terms and Conditions.';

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
      'SampConnect is a networking and communication service for registered members. You can use it to find people with similar interests or work, connect with them, write to them, and post or find jobs.',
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
      'Your profile starts with your name, photo, city and country from your panel account.',
      'The other basic details you gave your panel, such as your birthday, contact details, education and work, are copied into My Profile when you join, so you do not type them again. Only you see them, until you open a line to others yourself. You can change them there.',
      'If you are a member as a business or healthcare professional, your career details, such as your job title, company, department, industry, speciality and experience, are shown to everyone on SampConnect from the start, and people can find you by them. You can hide or change each of them in My Profile at any time. The career details of all other members stay hidden until they open them.',
      'Everything else, such as a headline, skills or interests, is there only if you add it.',
      'Everyone on SampConnect can find your name and what you choose to show. You decide who sees each part.',
      'Your interests, skills, industry and place are used to suggest people to you, and you to them.',
      'A blue tick means that a member’s Work, Social and Spare time profile is complete. It is not a check of who somebody is.',
      'A job title or profession on a profile is what the member says about themselves, unless it is marked as checked.',
      'Your email addresses, also the one from work, your phone number, birthday and home address can be opened to your accepted connections at most, and only by you. They are never open to everyone.',
      'If you care for somebody or live with a condition, this is shown only if you say yes to it yourself, and you can take it back at any time.',
      'Your survey answers and your survey rewards are never copied to SampConnect, and neither are your health answers. Which panel you belong to is not shown to other members.',
    ],
  },
  {
    id: 'messages',
    title: 'Connection requests, messages and status',
    points: [
      'Someone can send you a message only after one of you sent a connection request and the other accepted it. A request may carry a greeting that the sender picked from our ready-made list; their own words reach you only after you accept. Following somebody opens no chat. The only exception is a job you applied for, see Jobs.',
      'Messages between members are words, stickers, greeting cards, polls and games. Photos, documents, voice notes and other files cannot be sent, and there are no calls. You can send files only to your panel’s Support Team.',
      'You may share links, phone numbers, email addresses and social media accounts. We check links before they are delivered. A link that is known to be dangerous is taken out of the message, the rest of the message is still sent, and both sides see that a link was removed. For websites we don’t know, we show the real address and ask before it opens.',
      'No check finds every bad link, so never share a password or a one-time code with anybody. You can report a link you don’t trust, and tell us if a link was removed by mistake.',
      'You can post a status for 24 hours: words, a photo or a short video. A private status is shown to your accepted connections only, a public one to everyone who uses SampConnect. Private is chosen unless you change it. Photos and videos are checked automatically, and a status that is reported can be hidden or removed.',
      `LIVE NOW shows who is online. While you use SampConnect, and for up to ${LIVE_RECENT_MINUTES} minutes after you leave, every adult member can see your name, photo and what your profile shows to everyone there, whether you are connected or not, and the name of the game you are in. Where you are, who you write to and what you write is never shown. In LIVE NOW you can hide yourself, choose to be seen by your connections only, or appear offline, at any time. Being there opens no chat: people you don’t know can only send you a connection request.`,
      'You can decline a request, remove a connection, block a person or report them at any time.',
    ],
  },
  {
    id: 'jobs',
    title: 'Jobs, applications and comments',
    points: [
      'Adult members can post a job and apply for one. Members under 18 do not see this section.',
      'Jobs are posted by members, not by us. We do not check every job or the person who posts it, we do not take part in the hiring, and we promise neither a job nor an applicant. Check for yourself before you agree to anything.',
      'If you post a job, it must be real, lawful and described honestly. Do not ask applicants for money, bank details, passwords or health details, and do not turn anybody away because of their gender, religion, caste, disability or anything else the law protects.',
      'To apply, you answer the questions of that job in a form. Your application is seen only by the person who posted that job. They may use it only for that job and may not pass it on. You can take an application back; your answers are then deleted.',
      'Nobody can add a CV or any other document to a job or an application. Leave out what is not needed, such as identity numbers and health details, and apply only when you trust the job.',
      'If you post a job for a company, you must be allowed to speak for it. The logo comes from the company’s own website or from you, and it must be one you may use. A company is marked as verified only when our team checked it.',
      'The person who posted a job can keep private notes about an application and invite you to an interview. An interview is a day, a time and words; it is agreed between the two of you.',
      'After you applied, you and the person who posted the job can write to each other about that job, in text only. This does not make you connections.',
      'Comments under a job are text only and seen by everybody who sees the job. A phone number or email address you write in a comment can be read by everybody who sees the job.',
      'If your status says that you are looking for work, we may tell you about new jobs that fit your profile. You can switch this off in Settings.',
      'Everybody who sees a job also sees how many people applied, never who. You can report a job or a comment. Simple rules mark a job that asks for money or identity papers, and our team may look at a job before others see it. We may take it down and tell the person who posted it why.',
    ],
  },
  {
    id: 'community-posts',
    title: 'Community Posts',
    points: [
      'Community Posts are written by us: news, pictures, videos and links for our communities, such as consumers, professionals, caregivers and patients. Members cannot post there or add files.',
      'Every adult member can read the posts of every community. Members under 18 do not see this section.',
      'You choose which communities you follow. We never show other members which ones you follow or were told about. In the communities about health and care you hear about new posts only if you follow them yourself.',
      'Reactions are shown as numbers only. Comments are text only, show your name and photo, and can be read by everybody in this section. Do not write about your own or anybody else’s health if you want to keep it private.',
      'You can share a post with your connections inside SampConnect. We may remove a comment, close the comments or delete a post at any time.',
      'Posts are information, not medical, legal or financial advice. Links in a post lead to other websites, which have their own terms.',
    ],
  },
  {
    id: 'rewards',
    title: 'SampCoins and rewards in SampConnect',
    points: [
      REWARDS_POLICY_TEXT,
      'This applies to everything in SampConnect that gives SampCoins, now and later: games, streaks, challenges, badges, learning, events and invitations.',
      'Rewards & Benefits shows what SampCoins can be used for: for example vouchers and offers of partners. What is there, what it costs and in which countries it is open can change. A reward is yours once it is shown as ready. If we cannot deliver it, your SampCoins come back.',
      'Scratch cards and wheels show the chance of every result before you play. They are open only for adults, and only where the law allows them.',
      'One person, one account. We can check or stop a reward, and take back SampCoins, when they were earned with more than one account, with a program, or by cheating.',
      'A voucher follows the terms of the brand that issues it. For some offers we receive a commission from the partner; that is said beside the offer.',
      'Rewards for completed surveys are separate. They stay on your panel and follow the panel’s own reward rules.',
    ],
  },
  {
    id: 'privacy',
    title: 'Your privacy and your choices',
    points: [
      'In Settings you choose who can find you, who can send you requests and what you are notified about.',
      'Deactivate hides you from the network and stops new requests and messages. You can come back whenever you like.',
      'Delete removes your SampConnect profile, connections, activity, jobs, companies and applications for good. Messages you already sent stay with the people who received them, shown as from a deleted user.',
      'Neither changes your panel account, your surveys or your rewards.',
      'We keep the records the law asks us to keep, such as this agreement, complaints and support conversations, for as long as the law requires.',
    ],
  },
  {
    id: 'conduct',
    title: 'How we expect members to behave',
    points: [
      'Be respectful and honest. Use your own name and your own photo, and claim only the work and training you really have.',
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
      'Press Connect, pick a ready-made greeting or none, and send it. Your own words can follow once they accept. Requests you received are in Network under Requests, where you can accept or decline. The other person is not told when you decline. You can take back a request you sent while it is waiting.',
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
      'To keep everyone safe. Files can carry viruses, unwanted pictures or private documents. That is why members can send each other words, stickers, greeting cards, polls and games, but no files, photos or voice notes. You can still send a file to your Support Team.',
  },
  {
    id: 'links',
    question: 'Can I share links and phone numbers?',
    answer:
      'Yes. Links, phone numbers, email addresses and social media accounts can be shared freely. A link that is known to be dangerous is taken out, and the rest of your message is still sent. For websites we don’t know, the reader sees the real address and is asked before it opens. Never share a password or a one-time code with anybody.',
  },
  {
    id: 'jobs',
    question: 'How do jobs work?',
    answer:
      'Open Jobs and choose Find a job or I am hiring. To apply, answer the questions of the job, look over your answers and send; no CV is needed. My applications shows where each one stands. To hire, press Post a job and follow the seven steps; My jobs shows who applied.',
  },
  {
    id: 'cv',
    question: 'Who can see my application, and can I add a CV?',
    answer:
      'Only the person who posted that job. Nobody else sees that you applied, and other applicants do not see you. Take the application back in My applications and your answers are deleted. CVs and other documents cannot be added anywhere in Jobs; the form asks for what the employer needs.',
  },
  {
    id: 'job-safe',
    question: 'Are the jobs checked?',
    answer:
      'Not every one. Jobs are posted by members. Never pay to get a job, and never send bank details, passwords or identity papers. If something looks wrong, press Report on the job and we will look at it.',
  },
  {
    id: 'community-posts',
    question: 'What are Community Posts?',
    answer:
      'News, pictures, videos and reels from our team, sorted by community. You can read all of them, react, comment, save them, pin them to the top of your own list and share them with your connections. Press Follow to hear about new posts of a community; nobody else sees which ones you follow. Only our team can post there.',
  },
  {
    id: 'basics',
    question: 'Why is my profile already partly filled in?',
    answer:
      'The basic details you gave your panel are copied into My Profile when you join, so you do not type them again. Only you see them until you open a line to others. The exception is the career of business and healthcare professionals (job title, company, department and so on): everyone sees it until you hide it. Survey answers and health answers are never copied.',
  },
  {
    id: 'status',
    question: 'Who can see my status?',
    answer:
      'You decide each time you post one. Private: only your accepted connections. Public: everyone on SampConnect, also people you are not connected with. Private is chosen for you unless you change it. A status disappears after 24 hours, and you can delete it before that. You see who looked at it; in Settings, Privacy you can hide that you looked at the status of others.',
  },
  {
    id: 'live-now',
    question: 'What is LIVE NOW, and who sees me there?',
    answer: `It shows the members who are online at this moment, and who left in the last ${LIVE_RECENT_MINUTES} minutes. Every adult member can see you there unless you change it: press Who sees me here to hide yourself, to be seen by your connections only, to hide which game you are in, or to stop connection requests. Nobody gets a notification because you came online. Your connections can write to you; everybody else can only send a request, which you accept or decline.`,
  },
  {
    id: 'tick',
    question: 'What is the blue tick next to a name?',
    answer:
      'It means that this member has completed all three parts of the profile: Work, Social and Spare time. My Space shows what is still missing in yours. It appears by itself when everything is there. It is not an identity check, so stay as careful as with anybody else.',
  },
  {
    id: 'points',
    question: 'What can I use the SampCoins from games and streaks for?',
    answer:
      REWARDS_POLICY_TEXT +
      ' Your wallet in Rewards & Benefits shows how many SampCoins you can use. When a reward cannot be delivered, the SampCoins come back.',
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
      'Members of SampConnect can see your name, your photo and what you chose to show to everyone. For each part of your profile you decide between everyone, your connections and only you. Your email address and phone number are hidden unless you open them yourself, and then only your connections see them.',
  },
  {
    id: 'data',
    question: 'How is my networking information used?',
    answer:
      'Only to run SampConnect: to show your profile, to suggest people and jobs, and to deliver messages. It is not used to choose surveys for you, and other members never learn which panel you belong to.',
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
      'Your profile, connections, requests, activity, jobs and applications are deleted, and nobody can find you or write to you. Messages you already sent stay with the people who received them, shown as from a deleted user. Conversations with the Support Team and complaints are kept as records.',
  },
];

// ─── The network’s own rules on the server ───────────────────────────────────

export const AcceptTermsSchema = z.object({
  /** The version the person saw. An older one is refused, so nobody agrees to a text they didn’t see. */
  version: z.string().max(20),
  accepted: z.literal(true),
  /** The button said that agreeing is joining, and what others see then. */
  join: z.boolean().default(false),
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
