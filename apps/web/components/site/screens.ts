import { msg } from '@sampledge/i18n';

/**
 * Real SampConnect screens (public/site/screens, taken from the running app with a demo
 * company; see docs/public-site.md → Screens). The text is what a screen reader says.
 */
export const SCREENS = {
  home: msg('MySpace, the first screen of the app, with a greeting, the clock and stories'),
  messages: msg('The list of conversations: people, groups and channels in one inbox'),
  chat: msg('A group chat with replies, reactions and a shared photo'),
  group: msg('A weekend group chat with ideas to start the conversation'),
  'chess-invite': msg('A chess invitation inside a private chat'),
  call: msg('A video call with four people, each on camera'),
  feed: msg('The feed with a photo of eight friends by the water'),
  people: msg('Network, meeting someone new with their photo and title'),
  games: msg('Gaming Center with your player card, rank and games'),
  'games-today': msg('Today’s challenges in Gaming Center'),
  brain: msg('Brain Arena with your rank and practice days'),
  streaks: msg('Streaks and rewards with your level and friends'),
  chess: msg('A 3D chess game against the computer'),
  neon: msg('Neon Rush, a 3D runner game'),
  race: msg('City Circuit, a racing game'),
  notebooks: msg('My Notebooks with coloured folders'),
  note: msg('A notebook page with a checklist and highlighted text'),
  ebooks: msg('The free E-Book Library'),
  bookshelf: msg('A shelf of books with their covers'),
  mynotes: msg('My Notes, where lines from your books are kept'),
  languages: msg('Language Universe, with a globe and first words'),
  learning: msg('Discovery Hub with the Earth and a search box'),
  globe: msg('World Explorer, a globe you can turn and open'),
  solar: msg('Solar Explorer with the planets in their orbits'),
  tasks: msg('Tasks and approvals at a glance'),
  journey: msg('My Journey with habits and goals for the day'),
  avatar: msg('3D Avatar Studio with people to start from'),
  facts: msg('Amazing Facts, cards you turn over'),
  courses: msg('Language courses in beta: French, Hindi, English and Spanish'),
  communities: msg('Communities to discover, with their members'),
  book: msg('A book with its cover, reading time and the Read now button'),
  reader: msg('The first page of a book, open to read'),
  analytics: msg('Work Analytics with messages, calls and tasks of the team'),
  approvals: msg('Requests waiting for a yes, with their amounts'),
  calendar: msg('Calendar and meetings of one week'),
  status: msg('Team status: who is available right now'),
  live: msg('LIVE NOW with the people who are online'),
  jobs: msg('Jobs with pay, place and an Easy apply button'),
  rankings: msg('Rankings with the best of the week'),
  'avatar-studio': msg('3D Avatar Studio, a figure in a red sari in front of lamps'),
  'avatar-hair': msg('3D Avatar Studio, close to the face, choosing hair'),
  'avatar-people': msg('3D Avatar Studio with characters that kick, fight and fly'),
  'avatar-scene': msg('3D Avatar Studio with places to stand in, from a beach to a meadow'),
  'job-list': msg('A list of new jobs with their pay'),
  'job-open': msg('One job with its pay, place, skills and the Apply button'),
  'job-hire': msg('The hiring side of Jobs: everybody who applied, newest first'),
  'broadcast-people': msg('Lists and groups of customers a broadcast can go to'),
  'broadcast-text': msg('Ready-made messages for SampConnect, SMS and email'),
  'broadcast-result': msg('The result of a broadcast: sent, clicked, replied'),
  'automation-flow': msg('A workflow that welcomes a new customer, step by step'),
  'campaign-calendar': msg('A month of campaigns, each in its own colour'),
  safety: msg('My Safety and Privacy: who may write, call or add you to groups'),
  security: msg('Sign-in and security: password, two-step verification and devices'),
  inbox: msg('Business Inbox with a customer conversation'),
  pipeline: msg('The sales pipeline with deals on cards'),
  orders: msg('Orders with their status and what is paid'),
  shop: msg('The public shop page of a business'),
  bookings: msg('Bookings of one week, day by day'),
  broadcasts: msg('Broadcasts with how many people read and clicked'),
  campaigns: msg('Campaigns with their goals and results'),
  automation: msg('A workflow that welcomes new customers'),
  reports: msg('Business reports of the last 30 days'),
} as const;

export type ScreenKey = keyof typeof SCREENS;

/** The size every screen picture is saved in. */
export const SCREEN_SIZE = { width: 640, height: 1385 } as const;
export const screenSrc = (key: ScreenKey, type: 'avif' | 'webp') =>
  `/site/screens/${key}.${type}?v=2`;

/** The same app in a computer's window (public/site/desk, 1440 x 900). */
export const DESK = {
  home: msg('MySpace on a computer, with stories, circles and the week'),
  chat: msg('Messages on a computer: the list of chats beside a group with a photo'),
  trip: msg('A hiking group on a computer, with a photo from the last walk'),
  feed: msg('The feed on a computer, with a photo of eight friends by the water'),
  people: msg('Network on a computer, meeting someone new'),
  communities: msg('Communities on a computer, with their members'),
  games: msg('Gaming Center on a computer, with the player card'),
  chess: msg('A 3D chess board on a computer'),
  note: msg('A notebook page on a computer, with its sections and tools'),
  ebooks: msg('The free E-Book Library on a computer'),
  tasks: msg('Tasks and approvals on a computer'),
  languages: msg('Language Universe on a computer, with four courses in beta'),
  solar: msg('Solar Explorer on a computer, with the planets in their orbits'),
  globe: msg('World Explorer on a computer, a globe with countries'),
  call: msg('A video call with four people on a computer'),
  calendar: msg('A week of meetings on a computer'),
  projects: msg('Projects on a computer, each with its people and due date'),
  approvals: msg('Six requests waiting for a yes, on a computer'),
  analytics: msg('Work Analytics on a computer, with coloured number tiles'),
  status: msg('Team status on a computer: seven of nine people online'),
  avatar: msg('3D Avatar Studio on a computer, with clothes to choose from'),
  jobs: msg('Jobs on a computer, with pay, place and an Easy apply button'),
  live: msg('LIVE NOW on a computer, with the people who are online'),
  rankings: msg('Rankings on a computer, with three people on the podium'),
  streaks: msg('Streaks and rewards on a computer'),
  inbox: msg('Business Inbox on a computer: conversations, the chat and the customer'),
  pipeline: msg('The sales pipeline on a computer, with deals in five columns'),
  broadcasts: msg('Broadcasts on a computer, with sent, read and clicked'),
  campaigns: msg('Campaigns on a computer, with goals and results'),
  automation: msg('A workflow on a computer: send, wait, then yes or no'),
  chatbot: msg('The chatbot builder on a computer, with questions and answers in boxes'),
  'automation-flow': msg('A workflow for new customers on a computer, with a yes and a no'),
  'campaign-calendar': msg('A month of campaigns on a computer, each in its own colour'),
  safety: msg('My Safety and Privacy on a computer: who may write, call or add you'),
  security: msg('Sign-in and security on a computer, with your devices'),
  shop: msg('The public shop page of a business on a computer'),
  orders: msg('Orders on a computer, with what sold most'),
  bookings: msg('A week of bookings on a computer'),
  reports: msg('Business reports on a computer, with charts'),
  loyalty: msg('Loyalty members on a computer, with their points'),
  tickets: msg('A support ticket on a computer, with the customer beside it'),
} as const;
export type DeskKey = keyof typeof DESK;

/** Photos of real people, free to use (docs/public-site.md → Photos). Decorative: no alt text. */
export type PhotoKey =
  | 'audience'
  | 'beach'
  | 'devs'
  | 'dusk'
  | 'f-creator'
  | 'f-friends'
  | 'f-job'
  | 'f-open'
  | 'f-shop'
  | 'f-team'
  | 'interview'
  | 'lounge'
  | 'students'
  | 'cafe'
  | 'campfire'
  | 'counter'
  | 'crew'
  | 'developer'
  | 'dock'
  | 'feast'
  | 'hat'
  | 'highfive'
  | 'hikers'
  | 'laptop'
  | 'laugh'
  | 'phone'
  | 'reading'
  | 'shopkeeper'
  | 'skyline'
  | 'street'
  | 'sunset'
  | 'table'
  | 'talk'
  | 'wall'
  | 'window';
