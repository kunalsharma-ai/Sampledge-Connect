import { msg } from '@sampledge/i18n';
import {
  Activity,
  AlarmClock,
  BarChart3,
  BookOpen,
  Bot,
  Brain,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  Clapperboard,
  Flame,
  FolderKanban,
  Gamepad2,
  Gift,
  Globe2,
  Handshake,
  Hash,
  Headset,
  Inbox,
  Languages,
  Lock,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Newspaper,
  NotebookPen,
  PackageCheck,
  PartyPopper,
  PersonStanding,
  Plug,
  QrCode,
  Radio,
  Rocket,
  ShoppingBag,
  Smile,
  Sparkles,
  Sprout,
  SquareCheckBig,
  Star,
  Target,
  Trophy,
  Users,
  UsersRound,
  Video,
  Vote,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { DeskKey, ScreenKey } from './screens';

/** The three worlds of SampConnect, as the app's own menu has them. */
export type World = 'work' | 'connect' | 'business';

export interface WorldFeature {
  id: string;
  world: World;
  name: string;
  icon: LucideIcon;
  /** One line in the list. */
  line: string;
  /** What the guided tour answers, in two messages. */
  say: readonly [string, string];
  /** A real screen: on a computer, or else on a phone. */
  desk?: DeskKey;
  phone?: ScreenKey;
  /** The page with more about it. */
  href?: string;
}

/**
 * Everything the public site tells about, in one list: the tour on the home page, the ribbon and
 * the pages of the three worlds read it. Only what people can use today (docs/public-site.md).
 */
export const WORLD_FEATURES: readonly WorldFeature[] = [
  // ── Work ────────────────────────────────────────────────────────────────
  {
    id: 'messages',
    world: 'work',
    name: msg('Messages'),
    icon: MessageCircle,
    line: msg('Chats, groups and threads'),
    say: [
      msg('Write to one person or to everyone. React, answer in a thread, pin what matters.'),
      msg('With no network, your message waits on your device and goes out when you are back.'),
    ],
    desk: 'chat',
    href: '/communication',
  },
  {
    id: 'calls',
    world: 'work',
    name: msg('Voice and video calls'),
    icon: Video,
    line: msg('One press, the whole team'),
    say: [
      msg('Call a person, a group or a whole channel. Share your screen with its sound.'),
      msg('Blur your room, quiet the noise around you, or join as your own 3D avatar.'),
    ],
    desk: 'call',
    href: '/communication',
  },
  {
    id: 'calendar',
    world: 'work',
    name: msg('Calendar and meetings'),
    icon: CalendarDays,
    line: msg('Plan it, invite anyone'),
    say: [
      msg('See the week, find a free time and invite people, also those without an account.'),
      msg('Send your own booking link and let others choose a time that suits you.'),
    ],
    desk: 'calendar',
  },
  {
    id: 'status',
    world: 'work',
    name: msg('Team status'),
    icon: Activity,
    line: msg('Who is there right now'),
    say: [
      msg('Available, in a call, busy or away: one look and you know who to ask.'),
      msg('Message or call them right from the card.'),
    ],
    desk: 'status',
  },
  {
    id: 'projects',
    world: 'work',
    name: msg('Projects'),
    icon: FolderKanban,
    line: msg('People, chat and tasks together'),
    say: [
      msg('Every project has its people, its tasks, its due date and its own channel.'),
      msg('Nobody has to ask where the files are or what comes next.'),
    ],
    desk: 'projects',
  },
  {
    id: 'tasks',
    world: 'work',
    name: msg('Tasks'),
    icon: SquareCheckBig,
    line: msg('From a message to done'),
    say: [
      msg('Turn a message into a task with an owner and a day. Lists, boards and timelines.'),
      msg('Subtasks, checklists, reminders and repeating tasks are there when you need them.'),
    ],
    desk: 'tasks',
  },
  {
    id: 'approvals',
    world: 'work',
    name: msg('Approvals'),
    icon: ClipboardCheck,
    line: msg('A clear yes, in order'),
    say: [
      msg('Leave, budgets, prices, travel: ask once, and it goes to the right people in order.'),
      msg('Approve, reject or ask for a change, and everyone sees who decided.'),
    ],
    desk: 'approvals',
  },
  {
    id: 'hub',
    world: 'work',
    name: msg('Community Hub'),
    icon: Hash,
    line: msg('Channels for the whole company'),
    say: [
      msg('Your company’s own community: every channel has a page, a feed and a chat.'),
      msg('Announcements reach everyone, and answers stay with them.'),
    ],
    desk: 'communities',
  },
  {
    id: 'knowledge',
    world: 'work',
    name: msg('Knowledge Hub'),
    icon: NotebookPen,
    line: msg('Notebooks, pages, voice notes'),
    say: [
      msg('Write pages with lists, tables and highlights, or speak and have it written down.'),
      msg('Keep a page to yourself or share it with the people who need it.'),
    ],
    desk: 'note',
    href: '/digital-notebook',
  },
  {
    id: 'vault',
    world: 'work',
    name: msg('Vault'),
    icon: Lock,
    line: msg('Every file, in one safe place'),
    say: [
      msg('Your documents and every file from your chats, sorted by kind and easy to find.'),
      msg('See how much space is used, find duplicates and download everything at once.'),
    ],
  },
  {
    id: 'recordings',
    world: 'work',
    name: msg('Recordings and minutes'),
    icon: Clapperboard,
    line: msg('The call, in writing'),
    say: [
      msg('Record a call once everyone knows, and read later who said what.'),
      msg('Write the minutes together while you talk, with decisions and next steps.'),
    ],
  },
  {
    id: 'analytics',
    world: 'work',
    name: msg('Work Analytics'),
    icon: BarChart3,
    line: msg('How the work is going'),
    say: [
      msg('Messages, calls, meetings, files and tasks on one colourful board.'),
      msg('See the busiest day, and how long a decision takes.'),
    ],
    desk: 'analytics',
  },
  {
    id: 'assistant',
    world: 'work',
    name: msg('AI Assistant'),
    icon: Sparkles,
    line: msg('Ask about your own work'),
    say: [
      msg('Ask a question or get a summary of what you missed in a long chat.'),
      msg('It only reads what you may read, and the owner decides whether it is on.'),
    ],
  },
  {
    id: 'polls',
    world: 'work',
    name: msg('Polls'),
    icon: Vote,
    line: msg('Decide in a minute'),
    say: [
      msg('Ask a quick question in any chat and watch the answers come in.'),
      msg('Votes can be open or secret.'),
    ],
  },
  {
    id: 'translate',
    world: 'work',
    name: msg('Translate'),
    icon: Languages,
    line: msg('Read it in your language'),
    say: [
      msg('Press Translate on a message and read it in your own language.'),
      msg('The app itself speaks it too: choose yours once, and it follows you to every device.'),
    ],
  },
  {
    id: 'later',
    world: 'work',
    name: msg('Send later'),
    icon: AlarmClock,
    line: msg('Write now, arrive tomorrow'),
    say: [
      msg('Write the message at midnight and let it arrive at nine.'),
      msg('Until then you can change it or take it back.'),
    ],
  },
  // ── Connect ─────────────────────────────────────────────────────────────
  {
    id: 'avatar',
    world: 'connect',
    name: msg('3D Avatar Studio'),
    icon: PersonStanding,
    line: msg('You, in 3D'),
    say: [
      msg('Start with a person, then change face, hair, clothes, powers and the place.'),
      msg('Make it dance, use it as your photo, or wear it in a video call.'),
    ],
    desk: 'avatar',
    href: '/avatar-studio',
  },
  {
    id: 'jobs',
    world: 'connect',
    name: msg('Jobs'),
    icon: Briefcase,
    line: msg('Find work, or find people'),
    say: [
      msg('Search by skill, company or city, see the pay where it is told, and apply in the app.'),
      msg('Hiring? Post a job, read the applications and talk to people right away.'),
    ],
    desk: 'jobs',
    href: '/jobs',
  },
  {
    id: 'games',
    world: 'connect',
    name: msg('Gaming Center'),
    icon: Gamepad2,
    line: msg('Chess, races, quizzes and more'),
    say: [
      msg('Play alone, against the computer or with friends in a room, right in the browser.'),
      msg('Every day brings new challenges, and your best scores stay with you.'),
    ],
    desk: 'games',
    href: '/gaming',
  },
  {
    id: 'feed',
    world: 'connect',
    name: msg('Feed and posts'),
    icon: Newspaper,
    line: msg('Photos, videos, polls, stories'),
    say: [
      msg('Share a moment with everyone, your connections or just a few people.'),
      msg('Write now and let it go out later. You decide who may comment.'),
    ],
    desk: 'feed',
    href: '/networking',
  },
  {
    id: 'people',
    world: 'connect',
    name: msg('Network'),
    icon: Handshake,
    line: msg('Meet someone new'),
    say: [
      msg('Find people by name, skill, company or city, and see who you both know.'),
      msg('Connect, follow or just say hello. You choose what others see about you.'),
    ],
    desk: 'people',
    href: '/networking',
  },
  {
    id: 'communities',
    world: 'connect',
    name: msg('Communities'),
    icon: UsersRound,
    line: msg('Runners, readers, chess fans'),
    say: [
      msg('Join people who love what you love, or start a community of your own.'),
      msg('With its own rules, its own look and its own chat.'),
    ],
    desk: 'communities',
    href: '/communities',
  },
  {
    id: 'live',
    world: 'connect',
    name: msg('LIVE NOW'),
    icon: Radio,
    line: msg('Who is online this minute'),
    say: [
      msg('See who is here right now and say hi while they are.'),
      msg('Rather be unseen today? Appear offline with one press.'),
    ],
    desk: 'live',
  },
  {
    id: 'vibe',
    world: 'connect',
    name: msg('Vibe Live'),
    icon: Video,
    line: msg('Go live, people watch'),
    say: [
      msg('Go live from your phone or computer and talk with the people who watch.'),
      msg('Follow someone, and you hear when they start.'),
    ],
  },
  {
    id: 'stories',
    world: 'connect',
    name: msg('Stories and status'),
    icon: Smile,
    line: msg('Gone after 24 hours'),
    say: [
      msg('Photos, videos, words and polls, for everyone or for your close friends.'),
      msg('See who watched, and answer in a private chat.'),
    ],
    phone: 'home',
  },
  {
    id: 'streaks',
    world: 'connect',
    name: msg('Streaks and SampCoins'),
    icon: Flame,
    line: msg('Keep the flame going'),
    say: [
      msg('Chat, play and learn a little every day and watch your level grow.'),
      msg('SampCoins bring new looks and rewards in the app. They have no cash value.'),
    ],
    desk: 'streaks',
  },
  {
    id: 'rankings',
    world: 'connect',
    name: msg('Rankings'),
    icon: Trophy,
    line: msg('Your place on the podium'),
    say: [
      msg('Games, Brain Arena, streaks and learning: see who leads this week.'),
      msg('Compare yourself with everyone, or only with your connections.'),
    ],
    desk: 'rankings',
  },
  {
    id: 'brain',
    world: 'connect',
    name: msg('Brain Arena'),
    icon: Brain,
    line: msg('A workout for your head'),
    say: [
      msg('Short exercises for memory, logic, words and speed.'),
      msg('Five minutes a day, and you see how you get better.'),
    ],
    phone: 'brain',
  },
  {
    id: 'cards',
    world: 'connect',
    name: msg('Greeting cards'),
    icon: PartyPopper,
    line: msg('Diwali, Eid, birthdays'),
    say: [
      msg('A card for festivals and big days, in several styles, sent in any chat.'),
      msg('Birthdays of your people come with a reminder, so nobody is forgotten.'),
    ],
  },
  {
    id: 'learning',
    world: 'connect',
    name: msg('Discovery Hub'),
    icon: Rocket,
    line: msg('The Earth, space and the sea'),
    say: [
      msg('Turn a 3D globe, fly to the planets and dive into the ocean.'),
      msg('Short readings, things to try and quizzes, for children and adults.'),
    ],
    desk: 'solar',
    href: '/learning',
  },
  {
    id: 'languages',
    world: 'connect',
    name: msg('Language Universe'),
    icon: Languages,
    line: msg('French, Hindi, English, Spanish'),
    say: [
      msg('Listen, read, build sentences, write and speak, step by step.'),
      msg('Four courses are open in beta, and they are free.'),
    ],
    desk: 'languages',
    href: '/learning',
  },
  {
    id: 'books',
    world: 'connect',
    name: msg('E-Books and news'),
    icon: BookOpen,
    line: msg('A free library'),
    say: [
      msg('Read free e-books, mark a line and find it again in My Notes.'),
      msg('Daily news in your language stands next to the shelf.'),
    ],
    desk: 'ebooks',
    href: '/e-books',
  },
  {
    id: 'journey',
    world: 'connect',
    name: msg('My Journey'),
    icon: Sprout,
    line: msg('Habits, goals and a journal'),
    say: [
      msg('Small habits, big goals and a private journal in one calm place.'),
      msg('Nobody else can see it.'),
    ],
    phone: 'journey',
  },
  {
    id: 'studio',
    world: 'connect',
    name: msg('Social Studio'),
    icon: Globe2,
    line: msg('Write once, post in many places'),
    say: [
      msg('Write a post once, see how it looks on each platform and plan the week.'),
      msg('You connect your own accounts on their own pages. We never see your password.'),
    ],
  },
  {
    id: 'scan',
    world: 'connect',
    name: msg('Scan Profile'),
    icon: QrCode,
    line: msg('Your card, in a code'),
    say: [
      msg('Design your own code. Whoever scans it sees the card you chose to show.'),
      msg('Good for events, shop windows and the back of your phone.'),
    ],
  },
  // ── Business ────────────────────────────────────────────────────────────
  {
    id: 'broadcasts',
    world: 'business',
    name: msg('Broadcasts'),
    icon: Megaphone,
    line: msg('One message, many customers'),
    say: [
      msg(
        'Write once and send it on SampConnect, and by email, SMS or WhatsApp once you connect your account there.',
      ),
      msg('Watch it live: sent, read, clicked. Only people who said yes get offers.'),
    ],
    desk: 'broadcasts',
    href: '/broadcasting',
  },
  {
    id: 'automation',
    world: 'business',
    name: msg('Automation'),
    icon: Workflow,
    line: msg('It happens by itself'),
    say: [
      msg('When someone becomes a customer, say hello, wait two days, then ask how it is going.'),
      msg('Build it from blocks: send, wait, if this then that, tell the team.'),
    ],
    desk: 'automation',
    href: '/automation',
  },
  {
    id: 'campaigns',
    world: 'business',
    name: msg('Campaigns'),
    icon: Target,
    line: msg('One goal, one clear result'),
    say: [
      msg('Put messages, links and QR codes under one goal and see how close you are.'),
      msg('A calendar shows what runs when, and you can compare one campaign with another.'),
    ],
    desk: 'campaigns',
    href: '/automation',
  },
  {
    id: 'inbox',
    world: 'business',
    name: msg('Business Inbox'),
    icon: Inbox,
    line: msg('Every customer, one team'),
    say: [
      msg('All customer conversations in one place. Give one to a colleague or take it yourself.'),
      msg('See how long someone has been waiting, and what they bought before.'),
    ],
    desk: 'inbox',
    href: '/business',
  },
  {
    id: 'crm',
    world: 'business',
    name: msg('CRM and leads'),
    icon: Handshake,
    line: msg('From hello to sold'),
    say: [
      msg('Move a deal from the first hello to won, with its value and its next step.'),
      msg('Contacts, companies, follow-ups and a forecast belong to it.'),
    ],
    desk: 'pipeline',
    href: '/business',
  },
  {
    id: 'chatbot',
    world: 'business',
    name: msg('Chatbot'),
    icon: Bot,
    line: msg('Your answers, day and night'),
    say: [
      msg('Draw the conversation: questions, choices, answers. Your words, nothing invented.'),
      msg('When it gets personal, one of your people takes over.'),
    ],
    desk: 'chatbot',
    href: '/business',
  },
  {
    id: 'webchat',
    world: 'business',
    name: msg('Website chat'),
    icon: MessagesSquare,
    line: msg('A chat button for your site'),
    say: [
      msg('Paste one line into your website and visitors can write to you.'),
      msg('Their messages arrive in the same inbox as all the others.'),
    ],
    phone: 'inbox',
    href: '/business',
  },
  {
    id: 'shop',
    world: 'business',
    name: msg('Catalogue and shop'),
    icon: ShoppingBag,
    line: msg('A shop page in an afternoon'),
    say: [
      msg('Add photos, prices, sizes and stock, and share the link to your shop.'),
      msg('Customers order from their phone, without an app.'),
    ],
    desk: 'shop',
    href: '/business',
  },
  {
    id: 'orders',
    world: 'business',
    name: msg('Orders and payments'),
    icon: PackageCheck,
    line: msg('New, packed, on the way'),
    say: [
      msg('Follow every order, print the invoice and see what is still to be paid.'),
      msg('Customers hear about every step without asking.'),
    ],
    desk: 'orders',
    href: '/business',
  },
  {
    id: 'bookings',
    world: 'business',
    name: msg('Bookings'),
    icon: CalendarCheck,
    line: msg('Your day fills itself'),
    say: [
      msg('Customers choose a service, a person and a free time on your own page.'),
      msg('A reminder goes out before the visit. Nothing can be booked twice.'),
    ],
    desk: 'bookings',
    href: '/business',
  },
  {
    id: 'loyalty',
    world: 'business',
    name: msg('Loyalty and feedback'),
    icon: Gift,
    line: msg('A reason to come back'),
    say: [
      msg('Points for every purchase, levels and rewards you decide on.'),
      msg('Ask how it was, and hear at once when someone was not happy.'),
    ],
    desk: 'loyalty',
    href: '/business',
  },
  {
    id: 'tickets',
    world: 'business',
    name: msg('Tickets and help pages'),
    icon: Headset,
    line: msg('Nothing gets forgotten'),
    say: [
      msg('Every question gets a number, an owner and a time by which it is answered.'),
      msg('Write help articles once, and customers find the answer themselves.'),
    ],
    desk: 'tickets',
    href: '/business',
  },
  {
    id: 'reports',
    world: 'business',
    name: msg('Reports'),
    icon: BarChart3,
    line: msg('Your business in numbers'),
    say: [
      msg('New customers, sales, bookings and replies, next to the month before.'),
      msg('Save a report and get it by email.'),
    ],
    desk: 'reports',
    href: '/business',
  },
  {
    id: 'forms',
    world: 'business',
    name: msg('Forms, links and API'),
    icon: Plug,
    line: msg('Connect what you have'),
    say: [
      msg('Put a form on your website, make a page for all your links, or use the API.'),
      msg('What people send arrives in your CRM.'),
    ],
    href: '/business',
  },
  {
    id: 'roles',
    world: 'business',
    name: msg('Roles and approvals'),
    icon: Users,
    line: msg('Who may do what'),
    say: [
      msg('Decide who may look, work or manage in every part of Business.'),
      msg('A big broadcast can wait for a second pair of eyes.'),
    ],
    href: '/business',
  },
];

export const featuresOf = (w: World) => WORLD_FEATURES.filter((f) => f.world === w);

/** What a world is called, and the page about it. */
export const WORLDS: readonly { key: World; name: string; line: string; href: string }[] = [
  {
    key: 'work',
    name: msg('Work'),
    line: msg('Chat, calls, projects and decisions of your team'),
    href: '/work',
  },
  {
    key: 'connect',
    name: msg('Connect'),
    line: msg('Friends, communities, games, jobs and your own 3D self'),
    href: '/connect',
  },
  {
    key: 'business',
    name: msg('Business'),
    line: msg('Broadcasts, automation, a shop and every customer'),
    href: '/business',
  },
];

/** For badges where only the icon is shown. */
export const WORLD_ICONS: Record<World, LucideIcon> = {
  work: Briefcase,
  connect: Smile,
  business: Star,
};
