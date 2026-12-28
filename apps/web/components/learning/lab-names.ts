import type { LearnSubjectId } from '@sampledge/contracts';

/** What can be tried in each subject; apart from labs.tsx, so a list of them stays a small download. */
export const LAB_NAMES: Record<LearnSubjectId, [title: string, text: string]> = {
  'sub-science': ['Make a colour', 'Stretch a wave of light and watch it change'],
  'sub-space': ['Weigh yourself on Mars', 'And on every other planet, and the Moon'],
  'sub-geography': ['Drill to the centre of the Earth', '6,380 kilometres with one finger'],
  'sub-history': ['Write like a Roman', 'Turn any number into Roman numerals'],
  'sub-ai': ['Teach a machine', 'Watch one artificial neuron learn from mistakes'],
  'sub-body': ['Set a heartbeat', 'From a sleeper’s pulse to a sprinter’s'],
  'sub-nature': ['Slow down a hummingbird', 'See wings that are too fast for the eye'],
  'sub-ocean': ['Dive to the deepest point', 'Follow the light until there is none'],
  'sub-mind': ['Trick your own brain', 'Sixteen words, and one of the best known tests'],
  'sub-business': ['Find the break-even point', 'Move the price and see when profit starts'],
  'sub-finance': ['Let money grow', 'What interest on interest does over the years'],
  'sub-maths': ['Plant a sunflower', 'Find the one angle that wastes no space'],
  'sub-cultures': ['Say hello', 'Greetings in twelve languages, read aloud'],
  'sub-inventions': ['Send a telegram', 'Your words in Morse code, with light and sound'],
  'sub-general': ['Is it a leap year?', 'Three questions that decide'],
  'sub-future': ['Measure a qubit', 'Where 0 and 1 are a matter of chance'],
  'sub-environment': ['Change the light bulbs', 'How much a home saves with LED'],
  'sub-growth': ['Find your speaking pace', 'Read a short speech along with the marker'],
};
