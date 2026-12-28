import type { LearnLevel, LearnQuizId } from './learning-me.js';
import type { LearnModuleId } from './learning.js';

/**
 * Learning Paths (docs/learning-hub.md → Paths): short courses made of what the hub already has.
 * Reading a step ticks it off; a quiz step is ticked off by the server when enough answers are
 * right. Finishing a path is a personal goal, not a certificate, and the app never says it is one.
 */
export type LearnStep =
  { page: LearnModuleId } | { topic: string } | { quiz: LearnQuizId; level: LearnLevel };
export interface LearnLesson {
  id: string;
  label: string;
  text: string;
  open: LearnStep;
}
export interface LearnPath {
  id: string;
  label: string;
  text: string;
  /** Its colours and sign come from this category. */
  look: LearnModuleId;
  lessons: LearnLesson[];
}
/** Right answers of ten that finish a quiz step. */
export const LEARN_PASS = 6;

const quiz = (id: string, q: LearnQuizId, level: LearnLevel, label: string): LearnLesson => ({
  id,
  label,
  text: `Get ${LEARN_PASS} of 10 right`,
  open: { quiz: q, level },
});
const page = (id: LearnModuleId, label: string, text: string): LearnLesson => ({
  id,
  label,
  text,
  open: { page: id },
});
const topic = (id: string, label: string, text: string): LearnLesson => ({
  id,
  label,
  text,
  open: { topic: id },
});
export const LEARN_PATHS: readonly LearnPath[] = [
  {
    id: 'world-basics', label: 'World basics', look: 'countries',
    text: 'Find your way around the globe: countries, flags and capitals.',
    lessons: [
      page('globe', 'Meet the globe', 'Turn it, and open one country on every continent'),
      page('countries', 'All countries', 'Sort them by people and by area. Which ones surprise you?'),
      page('flags', 'Read the flags', 'Look for flags that share colours'),
      quiz('check-flags', 'flags', 'beginner', 'Check: flags'),
      quiz('check-capitals', 'capitals', 'beginner', 'Check: capitals'),
      quiz('check-shapes', 'shapes', 'beginner', 'Check: country shapes'),
    ],
  },
  {
    id: 'time-traveller', label: 'Time traveller', look: 'history',
    text: 'Past states, old places and who made what first.',
    lessons: [
      page('history', 'Slide through history', 'Stop at the years 1, 1000 and 1500'),
      page('heritage', 'Places that last', 'Open three World Heritage sites on three continents'),
      page('inventions', 'Ideas in order', 'Follow the line from the oldest to the newest'),
      quiz('check-places', 'heritage', 'beginner', 'Check: landmarks'),
      quiz('check-first', 'history', 'beginner', 'Check: which came first?'),
    ],
  },
  {
    id: 'tastes-and-traditions', label: 'Tastes and traditions', look: 'culture',
    text: 'What people cook, celebrate and sing around the world.',
    lessons: [
      page('food', 'A table for the world', 'Pick one dish from every continent'),
      page('culture', 'A year of holidays', 'See what is celebrated this month'),
      page('languages', 'Languages that travel', 'Find the language with the most countries'),
      quiz('check-food', 'food', 'beginner', 'Check: dishes'),
      quiz('check-languages', 'languages', 'beginner', 'Check: languages'),
    ],
  },
  {
    id: 'money-and-time', label: 'Money and time', look: 'money',
    text: 'Currencies and clocks, for travellers and curious people.',
    lessons: [
      page('money', 'Coins of the world', 'Compare two currencies you know'),
      page('time', 'What time is it there?', 'Add three cities to the world clock'),
      quiz('check-money', 'money', 'beginner', 'Check: currencies'),
      quiz('check-money-2', 'money', 'intermediate', 'A harder check'),
    ],
  },
  {
    id: 'how-things-work', label: 'How things work', look: 'science',
    text: 'Seven big ideas of physics and chemistry in plain words.',
    lessons: [
      topic('energy', 'Energy', 'It changes form and never disappears'),
      topic('gravity', 'Gravity', 'Why things fall and planets stay'),
      topic('light', 'Light', 'The fastest thing there is'),
      topic('electricity', 'Electricity', 'What flows in a wire'),
      topic('atoms', 'Atoms', 'What everything is made of'),
      topic('periodic-table', 'The periodic table', 'Order in 118 elements'),
      topic('bonds', 'Chemical bonds', 'How atoms hold on to each other'),
      quiz('check-science', 'science', 'beginner', 'Check: elements and planets'),
    ],
  },
  {
    id: 'living-things', label: 'Living things', look: 'nature',
    text: 'From one cell to your own heart, and the animals around us.',
    lessons: [
      topic('cells', 'Cells', 'The smallest living parts'),
      topic('dna', 'DNA', 'Instructions in four letters'),
      topic('evolution', 'Evolution', 'How life changes over time'),
      topic('photosynthesis', 'Photosynthesis', 'How plants use sunlight'),
      topic('heart', 'The heart', 'A pump that never rests'),
      topic('brain', 'The brain', 'How you are reading this'),
      page('nature', 'Nature and wildlife', 'Find a species that lives in one country only'),
    ],
  },
  {
    id: 'to-the-stars', label: 'To the stars', look: 'space',
    text: 'The planets, how they move and how we look at them.',
    lessons: [
      page('space', 'Walk through the solar system', 'Open all eight planets'),
      topic('orbits', 'Orbits', 'Falling round and round'),
      topic('light', 'Light', 'How we know what stars are made of'),
      quiz('check-space', 'science', 'intermediate', 'Check: elements and planets'),
    ],
  },
  {
    id: 'space-explorer', label: 'Space explorer', look: 'solar',
    text: 'From the Sun to the edge of what we can see.',
    lessons: [
      page('solar', 'Fly to every planet', 'Open all eight in the 3D solar system'),
      quiz('check-planets', 'planets', 'beginner', 'Check: planets'),
      quiz('check-moons', 'moons', 'beginner', 'Check: moons and small worlds'),
      quiz('check-distances', 'distances', 'beginner', 'Check: distances in space'),
      quiz('check-cosmos', 'cosmos', 'beginner', 'Check: missions and galaxies'),
    ],
  },
  {
    id: 'digital-world', label: 'The digital world', look: 'inventions',
    text: 'What happens inside computers, the internet and AI.',
    lessons: [
      topic('binary', 'Binary', 'Everything as ones and zeros'),
      topic('internet', 'The internet', 'How a message finds its way'),
      topic('encryption', 'Encryption', 'Keeping messages private'),
      topic('machine-learning', 'Machine learning', 'Computers that learn from examples'),
      topic('robotics', 'Robotics', 'Machines that sense and act'),
      page('people', 'People behind it', 'Look at mathematics and computing'),
      quiz('check-makers', 'makers', 'beginner', 'Check: inventors'),
    ],
  },
]; // prettier-ignore
export const learnPathDone = (p: LearnPath, done: readonly string[] | undefined) =>
  p.lessons.every((l) => done?.includes(l.id));
/** The first step somebody hasn't done. */
export const learnNextLesson = (p: LearnPath, done: readonly string[] | undefined) =>
  p.lessons.find((l) => !done?.includes(l.id));
