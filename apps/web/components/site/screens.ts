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
} as const;
export type DeskKey = keyof typeof DESK;

/** Photos of real people, free to use (docs/public-site.md → Photos). Decorative: no alt text. */
export type PhotoKey =
  | 'cafe'
  | 'campfire'
  | 'dock'
  | 'hat'
  | 'hikers'
  | 'laptop'
  | 'office'
  | 'phone'
  | 'reading'
  | 'sofa'
  | 'street'
  | 'sunset'
  | 'table'
  | 'talk'
  | 'wall'
  | 'window';
