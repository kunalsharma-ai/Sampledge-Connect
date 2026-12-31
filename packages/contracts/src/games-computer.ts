/**
 * The computer in the games for one person and in races (docs/multiplayer.md → The computer).
 * Games with a real opponent (Chess, Ludo…) have computer players that move (games-ai.ts). In the
 * others there is nobody to move against, so the computer is a score to beat on the same puzzle:
 * fixed per game and level, the same on the device and on the server, and always shown.
 *
 * The numbers come from runs measured with the real rules: 35 to 65 percent of a fast and faultless
 * run by level, and for the puzzles against the clock the time a practised person needs. A game
 * without a number has no comparable score (races, typing, maths rounds with their own pass mark):
 * there the computer's mark is the game's own goal.
 */
import type { SoloStatus } from './games-solo.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';

/** Points per level: Beginner, Easy, Medium, Hard, Expert, Impossible. */
const COMPUTER_SCORES: Record<string, readonly number[]> = {
  archery: [540, 620, 700, 720, 760, 770],
  'brain-algebra': [150, 310, 610, 1120, 1700, 2460],
  'brain-arrange': [120, 180, 370, 530, 770, 1080],
  'brain-association': [270, 410, 890, 1310, 1910, 2680],
  'brain-beatclock': [1090, 1660, 2360, 3460, 5150, 7250],
  'brain-codebreaker': [190, 310, 490, 690, 1070, 1340],
  'brain-counting': [200, 440, 610, 880, 1270, 1790],
  'brain-decisions': [210, 320, 690, 1030, 1470, 2070],
  'brain-detective': [210, 320, 650, 960, 1370, 1940],
  'brain-differences': [90, 160, 360, 570, 900, 1370],
  'brain-digits': [230, 360, 500, 720, 1040, 1470],
  'brain-flag-guess': [370, 660, 1140, 1940, 3360, 5760],
  'brain-flag-match': [370, 660, 1140, 1940, 3360, 5760],
  'brain-flag-pairs': [220, 480, 1040, 2220, 5060, 11460],
  'brain-flag-sprint': [3190, 4780, 7050, 10260, 14360, 19940],
  'brain-flanker': [580, 880, 1230, 1760, 2510, 3490],
  'brain-focus': [170, 260, 370, 530, 760, 1080],
  'brain-fold': [150, 310, 610, 890, 1610, 2270],
  'brain-geo-capital': [370, 710, 1330, 2480, 4990, 9960],
  'brain-geo-continent': [370, 710, 1330, 2480, 4990, 9960],
  'brain-geo-country': [370, 710, 1330, 2480, 4990, 9960],
  'brain-geo-currency': [370, 710, 1330, 2480, 4990, 9960],
  'brain-geo-landmark': [370, 660, 1140, 1940, 3360, 5760],
  'brain-geo-language': [370, 710, 1330, 2480, 4990, 9960],
  'brain-geo-map': [370, 660, 1140, 1940, 3360, 5760],
  'brain-geo-neighbours': [370, 710, 1330, 2480, 4850, 9440],
  'brain-geo-outline': [370, 710, 1330, 2480, 4990, 9960],
  'brain-geo-world': [370, 710, 1330, 2480, 4990, 9960],
  'brain-gonogo': [40, 60, 90, 130, 190, 260],
  'brain-grammar': [270, 410, 890, 1320, 1910, 2690],
  'brain-hidden': [70, 110, 220, 310, 450, 630],
  'brain-hiddenrule': [200, 310, 610, 890, 1270, 1800],
  'brain-history': [200, 390, 890, 1540, 2300, 3230],
  'brain-lateral': [260, 400, 860, 1300, 1860, 2630],
  'brain-logicgrid': [180, 310, 530, 840, 1350, 2100],
  'brain-logo': [200, 390, 970, 1540, 3020, 4220],
  'brain-logo-topic': [230, 410, 800, 1160, 1660, 2310],
  'brain-matchstick': [150, 230, 450, 650, 940, 1320],
  'brain-mathtricks': [280, 420, 910, 1330, 1940, 2730],
  'brain-missingletters': [260, 390, 780, 1120, 1610, 2260],
  'brain-multitask': [190, 500, 1090, 1570, 2930, 5180],
  'brain-nextpattern': [260, 390, 780, 1120, 1600, 2260],
  'brain-numfinder': [70, 110, 220, 310, 450, 630],
  'brain-oddword': [270, 410, 840, 1280, 1860, 2610],
  'brain-onequestion': [30, 60, 90, 130, 180, 260],
  'brain-patternid': [200, 310, 610, 880, 1270, 1790],
  'brain-patternmem': [180, 270, 540, 780, 1110, 1570],
  'brain-people': [200, 390, 890, 1540, 2300, 3230],
  'brain-picmem': [150, 230, 450, 650, 930, 1320],
  'brain-position': [150, 230, 450, 650, 930, 1320],
  'brain-rapid': [310, 660, 930, 1330, 1910, 2670],
  'brain-reasoning': [260, 390, 780, 1120, 1610, 2270],
  'brain-reverse': [150, 230, 320, 470, 670, 940],
  'brain-riddles': [260, 400, 840, 1310, 1880, 2640],
  'brain-risk': [150, 230, 610, 890, 1610, 2270],
  'brain-river': [180, 310, 520, 840, 1350, 2100],
  'brain-rotate': [150, 310, 610, 1120, 1610, 2260],
  'brain-science': [200, 390, 890, 1540, 2300, 3230],
  'brain-sentencebuild': [120, 250, 530, 1150, 1880, 2730],
  'brain-sentences': [270, 410, 860, 1300, 1880, 2640],
  'brain-sequences': [260, 390, 780, 1120, 1600, 2260],
  'brain-sound': [200, 310, 430, 630, 900, 1270],
  'brain-space': [200, 390, 890, 1540, 2300, 3230],
  'brain-spatial': [150, 230, 460, 660, 940, 1330],
  'brain-spellcheck': [370, 780, 1090, 1560, 2240, 3140],
  'brain-spelling': [260, 390, 780, 1120, 1600, 2260],
  'brain-stroop': [550, 830, 1160, 1670, 2390, 3350],
  'brain-switch': [260, 660, 1250, 2020, 3220, 4510],
  'brain-synonyms': [310, 480, 940, 1350, 1940, 2730],
  'brain-teasers': [270, 410, 820, 1190, 1710, 2410],
  'brain-truthlie': [180, 270, 590, 850, 1310, 1850],
  'brain-visuallogic': [200, 310, 610, 890, 1270, 1800],
  'brain-visualmem': [120, 180, 370, 530, 770, 1080],
  'brain-wordfinder': [260, 390, 780, 1120, 1610, 2270],
  'brain-wordpuzzles': [210, 320, 650, 960, 1390, 1950],
  'brain-wordrecall': [70, 110, 220, 310, 450, 630],
  brickbreak: [510, 580, 630, 770, 890, 1060],
  bubbleshoot: [720, 1070, 1560, 2080, 2890, 3560],
  bullseye: [560, 630, 700, 770, 840, 910],
  cardpeaks: [300, 350, 420, 480, 560, 640],
  chesspuzzles: [280, 440, 630, 920, 1170, 1360],
  coinquest: [1980, 2080, 2070, 1840, 1880, 1820],
  colorclash: [2730, 3070, 3380, 3680, 4010, 4340],
  crossword: [500, 740, 1400, 2240, 3060, 4600],
  'festivecatch/winter': [1860, 2380, 2800, 3480, 2570, 2440],
  flood: [140, 180, 200, 220, 260, 260],
  hoops: [1080, 1100, 1140, 1250, 1360, 1420],
  hophome: [860, 930, 910, 870, 880, 770],
  'jigdi/classic': [480, 800, 1440, 2240, 3400, 5900],
  islandquest: [800, 820, 900, 950, 1000, 1080],
  junglevine: [620, 700, 820, 1000, 1150, 1350],
  lights: [280, 440, 940, 1600, 2640, 4200],
  maze: [200, 340, 640, 1080, 1700, 3000],
  mazechase: [800, 890, 960, 1020, 1240, 1390],
  merge: [800, 1500, 2500, 4000, 6000, 9000],
  mindmatrix: [4510, 5070, 5720, 6380, 7060, 7770],
  mines: [510, 850, 1700, 3000, 4300, 7100],
  neonrush: [3320, 3740, 4340, 4600, 4800, 5970],
  nonogram: [350, 660, 1180, 1900, 3000, 5500],
  oddone: [500, 700, 900, 1100, 1300, 1500],
  parking: [490, 610, 630, 720, 780, 880],
  poprush: [120, 160, 200, 230, 260, 300],
  quickmath: [120, 160, 200, 240, 280, 320],
  quicktap: [770, 1120, 1440, 1870, 2470, 3000],
  'quiz/classic.mixed': [450, 550, 700, 800, 900, 1000],
  reaction: [480, 550, 600, 650, 690, 720],
  salonrush: [730, 920, 1150, 1430, 1750, 2030],
  sequence: [150, 200, 300, 350, 450, 550],
  skyglider: [1610, 2020, 2640, 3040, 3530, 3840],
  slide: [250, 400, 900, 1900, 3400, 6600],
  snipstudio: [890, 960, 1020, 1080, 1150, 1210],
  spacedefend: [720, 1390, 2580, 3090, 6950, 7740],
  stacktower: [820, 1080, 1410, 1820, 2460, 3080],
  stylematch: [960, 1000, 1050, 1160, 1210, 1180],
  sudoku: [600, 960, 1700, 2400, 3600, 6300],
  tapflyer: [390, 460, 540, 690, 830, 990],
  targetrange: [1180, 1530, 2070, 2620, 3230, 4110],
  timing: [360, 470, 660, 1080, 1720, 2380],
  treasuredive: [720, 760, 870, 1080, 1180, 1280],
  vocab: [450, 550, 650, 750, 850, 950],
  wordconnect: [180, 340, 660, 1060, 1750, 3000],
  wordsearch: [410, 680, 1320, 2240, 3150, 4550],
};

/** The computer's score in this game, or null when its mark is the game's own goal. */
export function computerScore(rulesId: string, level: Difficulty): number | null {
  const game = rulesId.startsWith('brain-') ? rulesId.split('/')[0]! : rulesId;
  return COMPUTER_SCORES[game]?.[DIFFICULTIES.indexOf(level)] ?? null;
}

/** How a finished game went against the computer. */
export function againstComputer(rulesId: string, level: Difficulty, st: SoloStatus): SoloStatus {
  const mark = computerScore(rulesId, level);
  if (!st.done) return st;
  if (mark === null)
    return {
      ...st,
      summary: `${st.summary} · ${st.won ? 'you reached' : 'you missed'} the computer’s mark`,
    };
  return { ...st, won: st.score > mark, summary: `${st.summary} · computer ${mark}` };
}
