import { REWARDS_POLICY_TEXT } from './rewards-policy.js';
import type { FeatureHelpCategory } from './feature-help.js';

/**
 * Frequently asked questions for the Help center, on web and mobile. Each answer is short and
 * plain, and links to the feature guide it belongs to (`featureId`, a FEATURE_HELP id), so a
 * person can read more. Only describe what is built.
 */
export interface HelpFaq {
  id: string;
  category: FeatureHelpCategory;
  question: string;
  answer: string;
  featureId?: string;
  /** Only shown to owners and admins. */
  adminOnly?: boolean;
}

export const HELP_FAQS: readonly HelpFaq[] = [
  {
    id: 'points-redeem',
    category: 'basics',
    question: 'What can I use the SampCoins from games and streaks for?',
    answer:
      REWARDS_POLICY_TEXT +
      ' If a reward cannot be delivered, the SampCoins come back to your wallet.',
  },
  // Before and around signing in (also on the public website)
  {
    id: 'sign-up',
    category: 'basics',
    question: 'How do I create an account?',
    answer:
      'For yourself: press Join SampConnect and create a free personal account. For a company: create a workspace, or ask the SampConnect team for one. If your company already uses SampConnect, its admin sends you an invitation by email.',
  },
  {
    id: 'cannot-sign-in',
    category: 'basics',
    question: 'I can’t sign in. What can I try?',
    answer:
      'First choose the right kind of account on the sign-in page: Organization for a work account, Personal account for your own. Leave the workspace name empty if you are not sure, and we find it. Check the spelling of your email address. If the password does not work, press Forgot password.',
  },
  {
    id: 'forgot-password',
    category: 'basics',
    question: 'I forgot my password. How do I get back in?',
    answer:
      'Press Forgot password on the sign-in page and enter your email address. If there is an account with it, we send a link to choose a new password. Nothing there? Look in the spam folder and check that you picked the right kind of account.',
  },
  {
    id: 'end-to-end',
    category: 'basics',
    question: 'Are my messages end-to-end encrypted?',
    answer:
      'No. Messages travel over an encrypted connection, but our servers can process them, because search, safety checks and using several devices need that. Please never send passwords or one-time codes in a chat.',
  },
  {
    id: 'delete-account',
    category: 'basics',
    question: 'How do I get a copy of my data, or delete my account?',
    answer:
      'For a personal account, write to the address in our privacy policy from the email address of the account. For a work account, ask your company’s admin, because the workspace belongs to the company.',
  },
  // Getting around
  {
    id: 'what-is',
    category: 'basics',
    question: 'What is SampConnect?',
    answer:
      'One secure workspace for your organization: chat, channels, calls and meetings, tasks and approvals, files, a shared client inbox and a private AI assistant, on the web and your phone.',
    featureId: 'home',
  },
  {
    id: 'where-start',
    category: 'basics',
    question: 'Where should I start each day?',
    answer:
      'Open Home. It shows unread conversations, mentions, your next meetings, tasks that are due and approvals waiting on you. Tap any card to jump straight there.',
    featureId: 'home',
  },
  {
    id: 'offline',
    category: 'basics',
    question: 'Does it work without internet?',
    answer:
      'Yes. Everything you have opened stays readable, and what you do (messages, edits, reactions, tasks, settings and more) is saved on your device and sent in order as soon as you are back online.',
    featureId: 'sync',
  },
  {
    id: 'devices-sync',
    category: 'basics',
    question: 'Will my phone and computer stay in step?',
    answer:
      'Yes. Reads, messages, settings and choices you make on one device show on your other devices straight away.',
    featureId: 'sync',
  },
  {
    id: 'missed',
    category: 'basics',
    question: 'How do I see what I missed?',
    answer:
      'Notifications (Activity on the phone) lists mentions, replies, reactions and invites. For a busy conversation, use Catch me up to get an AI summary.',
    featureId: 'notifications',
  },
  {
    id: 'help-symbol',
    category: 'basics',
    question: 'What is the gold “i” next to features?',
    answer:
      'It opens a short guide to that feature: what it is, why it helps, where to find it and how to use it. All guides are also in Help > Feature guides.',
  },

  // Messaging
  {
    id: 'start-chat',
    category: 'messaging',
    question: 'How do I start a conversation?',
    answer:
      'Select New (the pencil on the phone), pick one or more people and type your message. A group is created when you pick more than one person.',
    featureId: 'messages',
  },
  {
    id: 'edit-delete',
    category: 'messaging',
    question: 'Can I edit or delete a message after sending it?',
    answer:
      'Yes. Hover over (or long-press) your message and choose Edit or Delete. Everyone sees the change, on every device.',
    featureId: 'messages',
  },
  {
    id: 'mention',
    category: 'messaging',
    question: 'How do I get someone’s attention?',
    answer:
      'Type @ and pick their name. They get a notification even if the conversation is muted for mentions only.',
    featureId: 'messages',
  },
  {
    id: 'read-receipts',
    category: 'messaging',
    question: 'How do I know my message was read?',
    answer: 'The ticks under your message show when it was sent, delivered and read.',
    featureId: 'messages',
  },
  {
    id: 'channel-vs-group',
    category: 'messaging',
    question: 'What is the difference between a channel and a group?',
    answer:
      'A group is a private chat with chosen people. A channel has a page with posts, and a chat. Colleagues can find, follow and join it; private channels are invite-only, and in company-wide channels only chosen people post.',
    featureId: 'channels',
  },
  {
    id: 'thread',
    category: 'messaging',
    question: 'How do I reply to one message without cluttering the chat?',
    answer: 'Choose Reply in thread on that message. The thread opens beside the conversation.',
    featureId: 'threads',
  },
  {
    id: 'save-later',
    category: 'messaging',
    question: 'How do I keep a message to come back to?',
    answer: 'Choose Save on it. Find it later under Saved. Only you can see your saved list.',
    featureId: 'threads',
  },
  {
    id: 'find-file',
    category: 'messaging',
    question: 'Where are the files people sent me?',
    answer:
      'Open Vault, then Received. Every file people sent you is there with who sent it, when and in which chat, and filters for type, sender and date.',
    featureId: 'files',
  },
  {
    id: 'schedule',
    category: 'messaging',
    question: 'Can I send a message later?',
    answer:
      'Yes. Use Schedule send (the clock next to Send, or hold Send on the phone) and pick a time. You can edit or cancel it until it goes.',
    featureId: 'scheduled-messages',
  },
  {
    id: 'poll',
    category: 'messaging',
    question: 'How do I run a quick vote?',
    answer:
      'Use the plus menu in the message box and choose Poll. Results update live for everyone.',
    featureId: 'polls',
  },
  {
    id: 'mute',
    category: 'messaging',
    question: 'How do I stop a busy channel from notifying me?',
    answer:
      'Open its menu and choose a notify level: all activity, mentions only, or nothing. Unread counts still update.',
    featureId: 'quiet-hours',
  },

  // Calls and meetings
  {
    id: 'start-call',
    category: 'meetings',
    question: 'How do I start a call?',
    answer: 'Open a conversation and press the phone or camera button at the top.',
    featureId: 'calls',
  },
  {
    id: 'call-private',
    category: 'meetings',
    question: 'Are calls private?',
    answer: 'Yes. Calls run on your organization’s own call server, not an outside service.',
    featureId: 'calls',
  },
  {
    id: 'blur',
    category: 'meetings',
    question: 'Can I blur or change my background?',
    answer:
      'Yes. Open Call background (or the effects button during a call) and pick blur, a photo or your own picture.',
    featureId: 'call-background',
  },
  {
    id: 'invite-external',
    category: 'meetings',
    question: 'Can I invite people outside my organization to a meeting?',
    answer:
      'Yes. Add their email when you schedule the meeting. They get a link and can join from a browser without an account.',
    featureId: 'meetings',
  },
  {
    id: 'booking',
    category: 'meetings',
    question: 'How do clients book time with me?',
    answer:
      'Create a booking page under Meetings > Booking pages and share its link. People pick a free slot from your working hours.',
    featureId: 'booking-pages',
  },
  {
    id: 'record',
    category: 'meetings',
    question: 'How do I record a meeting and find it later?',
    answer:
      'Start recording from the call controls; everyone is told. After the call, open Recordings to play, download or delete it.',
    featureId: 'recordings',
  },
  {
    id: 'minutes',
    category: 'meetings',
    question: 'Can I get meeting notes automatically?',
    answer:
      'Yes. Minutes are drafted from the transcript with decisions and action items. Review and edit them, then share or turn actions into tasks.',
    featureId: 'minutes',
  },

  // Work
  {
    id: 'task-from-message',
    category: 'work',
    question: 'How do I turn a message into a task?',
    answer: 'Open the message menu and choose Create task. Pick an owner and a due date.',
    featureId: 'tasks',
  },
  {
    id: 'approval',
    category: 'work',
    question: 'How do I ask someone to approve something?',
    answer:
      'Choose Request approval, describe it and pick who decides. They approve or reject with a comment, and you are notified.',
    featureId: 'tasks',
  },
  {
    id: 'projects',
    category: 'work',
    question: 'What are projects for?',
    answer:
      'A project groups the people, conversations and tasks of one piece of work so everyone sees progress in one place.',
    featureId: 'projects',
  },

  // Clients
  {
    id: 'inbox-what',
    category: 'clients',
    question: 'What is the Client Inbox?',
    answer:
      'A shared inbox for client messages from email, WhatsApp, web chat and other channels. Assign conversations, add internal notes and track response times.',
    featureId: 'client-inbox',
  },
  {
    id: 'inbox-chatbot',
    category: 'clients',
    question: 'How does the chatbot hand a chat to a person?',
    answer:
      'People press “Connect with an Executive”, or the chatbot hands over when it does not understand. Everyone who is taking chats in the Business Inbox is told, and you can take over a chat yourself at any time.',
    featureId: 'client-inbox',
  },
  {
    id: 'inbox-website',
    category: 'clients',
    question: 'How do I put a chat on my website?',
    answer:
      'Open Business > Website Chat, add your website and paste the line you get into its pages. Visitors need no account, and their messages arrive in the Business Inbox.',
    featureId: 'client-inbox',
  },
  {
    id: 'shop-open',
    category: 'clients',
    question: 'How do I open a shop for my business?',
    answer:
      'Open Business > Catalogue & Shop, add your products and press “Put in the shop”. In Settings choose delivery, tax and how you are paid, then open the shop and share its link. Customers need no account.',
    featureId: 'client-inbox',
  },
  {
    id: 'shop-paid',
    category: 'clients',
    question: 'How do my customers pay online?',
    answer:
      'Your owner connects your own Razorpay or Stripe account in Settings > Integrations, then you switch on “Pay online” in Catalogue & Shop > Settings. The money goes straight to your account. An order is marked paid only when Razorpay or Stripe confirms it.',
    featureId: 'client-inbox',
  },
  {
    id: 'shop-orders',
    category: 'clients',
    question: 'Where do I work on orders?',
    answer:
      'In Business > Orders, on a computer or the phone. Confirm, prepare, send and complete an order; the customer is told about each step. Payments you got by hand, refunds and returns are written down there too.',
    featureId: 'client-inbox',
  },
  {
    id: 'shop-my-order',
    category: 'clients',
    question: 'I ordered in a shop. Where is my order?',
    answer:
      'Use the link you got after ordering: it shows each step and the invoice, and lets you cancel while the order is new or ask for a return. If you ordered signed in, press “My orders” on any shop page.',
    featureId: 'client-inbox',
  },
  {
    id: 'bookings-open',
    category: 'clients',
    question: 'How do customers book a time with my business?',
    answer:
      'Open Business > Bookings > Services and add what can be booked: its length, price, places and who does it. In Settings check your opening times and days off, open the page, then share its link. Customers see only free times and need no account.',
    featureId: 'client-inbox',
  },
  {
    id: 'bookings-work',
    category: 'clients',
    question: 'Where do I see and change bookings?',
    answer:
      'In Business > Bookings, on a computer or the phone. Confirm, move, cancel, mark as done or “Did not come”, or write down a booking from a call. The customer is told about a yes, a new time and a cancelled booking, but never about “Did not come”.',
    featureId: 'client-inbox',
  },
  {
    id: 'bookings-remind',
    category: 'clients',
    question: 'Are my customers reminded of their booking?',
    answer:
      'Yes, up to three times. Choose how long before in Business > Bookings > Settings. Who booked signed in reads it in the chat with your business, others get an email if they left an address.',
    featureId: 'client-inbox',
  },
  {
    id: 'bookings-mine',
    category: 'clients',
    question: 'How do I move or cancel something I booked?',
    answer:
      'Open the link you got after booking and press “Choose another time” or “Cancel this booking”. The business decides until how many hours before this works. If you booked signed in, press “My bookings” on any booking page to find it.',
    featureId: 'client-inbox',
  },
  {
    id: 'business-reports',
    category: 'clients',
    question: 'How do I see how my business is doing?',
    answer:
      'Open Business > Analytics & Reports. The overview shows what waits for you and the main numbers. Under Reports choose a period, compare it, and download Excel, PDF or CSV. Save a report to have it sent to your team by email every day, week or month.',
    featureId: 'client-inbox',
  },
  {
    id: 'business-loyalty',
    category: 'clients',
    question: 'How do I give my customers points and rewards?',
    answer:
      'Open Business > Loyalty & Feedback > Programme. Choose what earns points, add levels and rewards, switch it on, and share the points page. Purchases from then on count. A reward is a discount code for your shop or a gift your team hands over.',
    featureId: 'client-inbox',
  },
  {
    id: 'business-feedback',
    category: 'clients',
    question: 'How do I ask customers if they were happy?',
    answer:
      'In Business > Loyalty & Feedback > Feedback settings choose when to ask: after an order, a booking, a conversation or a ticket. You can also share a feedback page or its QR code. Your team is told about a low score.',
    featureId: 'client-inbox',
  },
  {
    id: 'business-forms',
    category: 'clients',
    question: 'Can I put a contact form on my own website?',
    answer:
      'Yes. In Business > Integrations > Forms make a form, then press “Put on your website”. Every enquiry appears under Enquiries and becomes a contact in the CRM, without adding anybody twice.',
    featureId: 'client-inbox',
  },
  {
    id: 'business-api',
    category: 'clients',
    question: 'Can I connect my other programs with Business?',
    answer:
      'Yes, in Business > Integrations. A manager can make an API key that reads or adds chosen records, and add an address that is told when something happens, like a new order. Your developer finds the addresses under API keys.',
    featureId: 'client-inbox',
  },
  {
    id: 'business-tickets',
    category: 'clients',
    question: 'How do I keep track of customer questions until they are solved?',
    answer:
      'Use Business > Tickets & Help. Customers send questions on your support page, and you can make a ticket out of a conversation. Every ticket has somebody who takes care of it and a time it is due. Customers follow it with their own link.',
    featureId: 'client-inbox',
  },
  {
    id: 'business-help-page',
    category: 'clients',
    question: 'How do I write help articles for my customers?',
    answer:
      'In Business > Tickets & Help > Help articles press New article. Switch on Online when it is ready; a manager has to do that. It appears on your support page. “Only for the team” keeps it inside.',
    featureId: 'client-inbox',
  },
  {
    id: 'business-roles',
    category: 'clients',
    question: 'How do I choose what somebody may do in Business?',
    answer:
      'In Settings > Business access give the person a role, like Support or Sales manager, or choose section by section: Look, Work or Manage. You can make your own roles on the web. It changes at once on all their devices.',
    featureId: 'client-inbox',
  },
  {
    id: 'business-activity',
    category: 'clients',
    question: 'Can I see who changed something in Business?',
    answer:
      'Managers can, in Business > Analytics & Reports > Activity, and on the phone under “Who changed what”. It is kept for a year. Names of customers are not in it.',
    featureId: 'client-inbox',
  },
  {
    id: 'automation-reply',
    category: 'clients',
    question: 'Can a workflow answer new enquiries for me?',
    answer:
      'Yes. In Business > Automation, start with “A new enquiry comes in”, then add “Write in their chat” and “Wait for them”. An If after it can give the chat to your team or create a follow-up.',
    featureId: 'client-inbox',
  },
  {
    id: 'automation-versions',
    category: 'clients',
    question: 'How do I go back to an older version of a workflow?',
    answer:
      'Pause the workflow, open Versions and press Bring back. Nothing runs until you turn it on again.',
    featureId: 'client-inbox',
  },
  {
    id: 'crm-duplicates',
    category: 'clients',
    question: 'How do I merge duplicate contacts?',
    answer:
      'Open Business > CRM & Leads > Leads & contacts and press Duplicates. Pick the one that stays and press Merge: deals, notes and lists move to it. This can’t be undone.',
    featureId: 'client-inbox',
  },
  {
    id: 'crm-forecast',
    category: 'clients',
    question: 'How is the sales forecast worked out?',
    answer:
      'Each open deal counts for its value times the chance of its stage, in the month it should close. A Business manager sets the chances in Pipeline > Stages.',
    featureId: 'client-inbox',
  },
  {
    id: 'inbox-notes',
    category: 'clients',
    question: 'Can clients see internal notes?',
    answer: 'No. Notes are only visible to your team.',
    featureId: 'client-inbox',
  },
  {
    id: 'inbox-connect',
    category: 'clients',
    question: 'How do we connect WhatsApp or email to the inbox?',
    answer:
      'An admin opens Client Inbox > Channels, adds the channel, enters its details and tests the connection.',
    featureId: 'inbox-channels',
    adminOnly: true,
  },

  // Find and understand
  {
    id: 'search-all',
    category: 'discover',
    question: 'How do I find an old message?',
    answer:
      'Open Find (Ctrl+Shift+F on web). Type a word or name and narrow it down by person, conversation, date or type.',
    featureId: 'search',
  },
  {
    id: 'ai-private',
    category: 'discover',
    question: 'Can the AI assistant see everything?',
    answer:
      'No. It only uses conversations and files you are allowed to see, and your data stays under your organization’s control.',
    featureId: 'ai',
  },
  {
    id: 'ai-ask',
    category: 'discover',
    question: 'What can I ask the AI assistant?',
    answer:
      'Questions about your work (“What did we decide about the Q4 tracker?”), summaries of busy conversations, and help drafting replies.',
    featureId: 'ai',
  },

  // Network
  {
    id: 'network-what',
    category: 'network',
    question: 'What is SampConnect Network?',
    answer:
      'A separate space for connecting with people in other organizations: connections, messages, status updates and communities. Your work chat stays private to your organization.',
    featureId: 'network',
  },
  {
    id: 'connect-id',
    category: 'network',
    question: 'How do people find me on the Network?',
    answer:
      'By your Connect ID or name, if your privacy settings allow it. You choose who can find you and message you in your network profile.',
    featureId: 'network-people',
  },
  {
    id: 'block',
    category: 'network',
    question: 'How do I block or report someone?',
    answer: 'Open their profile and choose Block or Report. Blocked people cannot message you.',
    featureId: 'network-people',
  },

  // Make it yours
  {
    id: 'photo',
    category: 'personal',
    question: 'How do I change my photo or name?',
    answer: 'Open your profile (Settings on web, More on the phone), choose Edit and save.',
    featureId: 'profile',
  },
  {
    id: 'dnd',
    category: 'personal',
    question: 'How do I stop notifications after work?',
    answer: 'Set quiet hours under Status and quiet hours. Notifications pause on that schedule.',
    featureId: 'presence',
  },
  {
    id: 'theme',
    category: 'personal',
    question: 'Can I use a dark or light theme?',
    answer:
      'Yes. Choose one under Appearance. You can also pick a chat theme or your own background picture for conversations.',
    featureId: 'appearance',
  },
  {
    id: 'lost-phone',
    category: 'personal',
    question: 'I lost my phone. What should I do?',
    answer:
      'Sign out of it from Devices on another device, or ask an admin to do it from Administration > Devices.',
    featureId: 'devices',
  },
  {
    id: 'password',
    category: 'personal',
    question: 'How do I change my password or turn on two-step sign-in?',
    answer:
      'Open Settings (More > Password on the phone). Two-step sign-in is in Settings on the web.',
  },

  // Admins
  {
    id: 'invite-members',
    category: 'admin',
    question: 'How do I add people to our workspace?',
    answer: 'Open Administration > Members and choose Invite or Add member. Pick their role.',
    featureId: 'admin',
    adminOnly: true,
  },
  {
    id: 'roles',
    category: 'admin',
    question: 'What can each role do?',
    answer:
      'Owners and admins manage members, settings and integrations. Members use the workspace. Guests only see the conversations they are invited to.',
    featureId: 'admin',
    adminOnly: true,
  },
  {
    id: 'integrations-setup',
    category: 'admin',
    question: 'Where do we set up email, storage, AI and push?',
    answer:
      'In Integrations. Settings are stored encrypted, and each service has a Test connection button.',
    featureId: 'integrations',
    adminOnly: true,
  },
  {
    id: 'brand',
    category: 'admin',
    question: 'Can we use our own logo and colors?',
    answer: 'Yes. Open Branding to set your name, logo, colors and sign-in page text.',
    featureId: 'branding',
    adminOnly: true,
  },
  {
    id: 'answer-queries',
    category: 'admin',
    question: 'Where do I answer questions from my team?',
    answer:
      'Your Voice > Team desk. Reply, set a status, assign it to someone, or pass it on to the SampConnect team.',
    adminOnly: true,
  },

  // Help itself
  {
    id: 'not-answered',
    category: 'basics',
    question: 'My question is not answered here. What now?',
    answer:
      'Open Your Voice > Ask Us Anything. Choose your organization’s admins or the SampConnect team, write your question and send it. You can follow the replies under My Voice, and you are notified when someone answers.',
    featureId: 'your-voice',
  },
  {
    id: 'feedback-shortcut',
    category: 'basics',
    question: 'How do I report a problem without leaving my screen?',
    answer:
      'Select the feedback button at the top of any screen. It already knows which part of the app you are in. Send your words, add a screenshot if you like, and go on where you were.',
    featureId: 'your-voice',
  },
  {
    id: 'idea-public',
    category: 'basics',
    question: 'Can other people see what I send in Your Voice?',
    answer:
      'No, unless you allow it. Only you and the team you chose can read a submission. For ideas and thank-yous you can allow a public copy, with or without your name, and it appears only after the team has checked it.',
    featureId: 'your-voice',
  },
];

/** Case-insensitive search over questions and answers, questions first. */
export function searchFaqs(query: string, faqs: readonly HelpFaq[] = HELP_FAQS): HelpFaq[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...faqs];
  const terms = q.split(/\s+/);
  const scored: { f: HelpFaq; score: number }[] = [];
  for (const f of faqs) {
    const question = f.question.toLowerCase();
    const answer = f.answer.toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (question.includes(t)) score += 3;
      else if (answer.includes(t)) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (score > 0) scored.push({ f, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.f);
}
