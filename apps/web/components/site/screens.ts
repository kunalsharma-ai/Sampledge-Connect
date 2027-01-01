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
  call: msg('A video call with four people, each shown as their own 3D avatar'),
  feed: msg('The feed with a photo post and the post box'),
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
} as const;

export type ScreenKey = keyof typeof SCREENS;

/** The size every screen picture is saved in. */
export const SCREEN_SIZE = { width: 640, height: 1385 } as const;
export const screenSrc = (key: ScreenKey, type: 'avif' | 'webp') =>
  `/site/screens/${key}.${type}?v=1`;
