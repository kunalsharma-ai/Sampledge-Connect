/** What each duel puts on the page: its picture, its buttons and its keys (docs/games-duels.md). */
import { BEAT, BEAT_CHORDS, beatNow, type BeatState, BTN_MORE, LIVE_BTN, type DuelId, type DuelState, type FootballState, type JoustState } from '@sampledge/contracts'; // prettier-ignore
import type { Sound } from './kit.js';
import type { LivePaint, PaintOptions } from './live-paint.js';
import { bladePaint, monsterPaint, tagPaint } from './duel-paint-side.js';
import { footballPaint, orbitPaint, paintPaint, tugPaint } from './duel-paint-team.js';
import { armyPaint, cardsPaint, hexPaint, towerPaint } from './duel-paint-plan.js';
import { beatPaint, escapePaint, heistPaint, kitchenPaint } from './duel-paint-play.js';
import { dodgePaint, fortPaint, joustPaint, tankPaint, wizardPaint } from './duel-paint-field.js';

export interface DuelBoard {
  /** What the board and its picture are called for those who can't see them. */
  name: [string, string];
  paint(o: PaintOptions): LivePaint;
  /** Moves in every direction: a stick on phones. */
  stick?: boolean;
  /** Nowhere to go: no arrows under the picture. */
  still?: boolean;
  /** Moves only up and down. */
  updown?: boolean;
  /** One round only. */
  single?: boolean;
  /** Under the picture on phones: text, name, look, button. */
  buttons: [string, string, string, number][];
  /** Which key is which: typed → held name, and held name → button. */
  map: Record<string, string>;
  keys: [string, number][];
  hint: string;
  say?(s: DuelState, seat: number): string;
  /** Music that goes with the clock of the game. */
  play?(s: DuelState, sound: Sound): void;
}
const { jump, punch, bolt, guard } = LIVE_BTN;
const more = BTN_MORE;
/** J, K, L, I and the space bar, for games whose arrows only move. */
const FREE = {
  j: 'a',
  ' ': 'a',
  x: 'a',
  k: 'b',
  c: 'b',
  l: 'c',
  shift: 'c',
  i: 'e',
  e: 'e',
  v: 'e',
};
/** Drum and bass of Beat Stage, on the very steps the notes fall to. */
const band = () => {
  let was = -1;
  return (s: DuelState, sound: Sound) => {
    if (s.phase !== 'play') return;
    const n = Math.floor(beatNow(s as BeatState) / BEAT.half);
    if (n === was) return;
    was = n;
    const low = BEAT_CHORDS[Math.floor(n / 16) % 4]![0]!;
    if (n % 4 === 0) sound.tone(-33, 0.16, 0.16, 'sine');
    if (n % 4 === 2) sound.tone(34, 0.02, 0.05, 'square');
    if (n % 2 === 0) sound.tone(low - 12, 0.05, 0.24);
    if (n % 8 === 7) sound.tone(low - 5, 0.04, 0.16);
  };
};
export const DUEL_BOARDS: Record<DuelId, DuelBoard> = {
  tagtitans: {
    name: ['Tag Titans', 'The ring, two pairs'],
    paint: tagPaint,
    single: true,
    buttons: [
      ['Tag', 'Change fighter', '', more],
      ['Jump', 'Jump', '', jump],
      ['Block', 'Block', '', guard],
      ['Power', 'Power move', 'hot', bolt],
      ['Punch', 'Punch', 'main', punch],
    ],
    map: { ...FREE, l: 'd', shift: 'd' },
    keys: [['a', punch], ['b', bolt], ['u', jump], ['d', guard], ['e', more]],
    hint: '← → move · ↑ jump · J punch · K power · L or ↓ block · I change fighter',
  },
  bladeduel: {
    name: ['Blade Duel', 'A bridge in a cherry garden'],
    paint: bladePaint,
    buttons: [
      ['Dash', 'Dash', '', jump],
      ['Low', 'Low cut', 'hot', bolt],
      ['Parry', 'Parry', '', guard],
      ['High', 'High cut', 'main', punch],
    ],
    map: { ...FREE, l: 'd', shift: 'u', i: 'u', e: 'u' },
    keys: [['a', punch], ['b', bolt], ['u', jump], ['d', guard]],
    hint: '← → move · J high cut · K low cut · L or ↓ parry · ↑ dash',
  },
  wizardclash: {
    name: ['Wizard Clash', 'A gorge with a wizard on either side'],
    paint: wizardPaint,
    stick: true,
    buttons: [
      ['⚡', 'Lightning', '', jump],
      ['❄️', 'Ice', '', bolt],
      ['🛡️', 'Shield', '', guard],
      ['🔥', 'Fire', 'hot', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', bolt], ['c', guard], ['e', jump]],
    hint: 'Arrows or W A S D fly · J fire · K ice · I lightning · L shield',
  },
  tankarena: {
    name: ['Tank Arena', 'The arena, seen from above'],
    paint: tankPaint,
    stick: true,
    buttons: [
      ['Boost', 'Boost', '', jump],
      ['Mine', 'Lay a mine', 'hot', bolt],
      ['Fire', 'Fire', 'main wide', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', bolt], ['c', jump], ['e', jump]],
    hint: 'Arrows or W A S D drive · J or Space fire · K mine · L boost',
  },
  skyjoust: {
    name: ['Sky Joust', 'The sky over a castle'],
    paint: joustPaint,
    single: true,
    buttons: [
      ['Fire', 'Breathe fire', 'hot', punch],
      ['Dive', 'Dive', '', guard],
      ['Flap', 'Flap', 'main wide', jump],
    ],
    map: { ...FREE, ' ': 'u', x: 'u' },
    keys: [['a', punch], ['b', punch], ['u', jump], ['d', guard], ['c', guard]],
    hint: '← → steer · Space or ↑ flap · ↓ dive · J fire',
    say: (s) => ((s as JoustState).gold && s.left > 1080 ? 'Next joust wins!' : ''),
  },
  fortfight: {
    name: ['Fort Fight', 'Two forts on a field'],
    paint: fortPaint,
    buttons: [
      ['Triple', 'Load three stones', 'hot', bolt],
      ['Shield', 'Raise the shield', '', guard],
      ['Hold to throw', 'Hold to draw, let go to throw', 'main wide', punch],
    ],
    map: { ...FREE, l: "d", shift: "d" },
    keys: [['a', punch], ['b', bolt], ['d', guard]],
    hint: '← → aim · hold Space, let go to throw · K three stones · L or ↓ shield',
  },
  monstermash: {
    name: ['Monster Mash', 'A toy town with two giants'],
    paint: monsterPaint,
    buttons: [
      ['Beam', 'Great beam', '', more],
      ['Stomp', 'Stomp', '', jump],
      ['Block', 'Block', '', guard],
      ['House', 'Lift or throw a house', 'hot', bolt],
      ['Claw', 'Claw', 'main', punch],
    ],
    map: { ...FREE, l: 'd', shift: 'd' },
    keys: [['a', punch], ['b', bolt], ['u', jump], ['d', guard], ['e', more]],
    hint: '← → walk · J claw · K lift or throw a house · ↑ stomp · L or ↓ block · I beam',
  },
  dodgestorm: {
    name: ['Dodge Storm', 'The court, seen from above'],
    paint: dodgePaint,
    stick: true,
    buttons: [
      ['Dash', 'Dash', '', bolt],
      ['Catch', 'Catch', 'hot', guard],
      ['Throw', 'Hold for power, let go to throw', 'main wide', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', guard], ['c', bolt], ['e', bolt]],
    hint: 'Arrows or W A S D run · hold Space, let go to throw · K catch · L dash',
  },
  tugtitans: {
    name: ['Tug Titans', 'A rope over a mud pit'],
    paint: tugPaint,
    still: true,
    buttons: [
      ['Dig in', 'Dig in', '', guard],
      ['Heave', 'Great heave', 'hot', bolt],
      ['Pull', 'Pull on the beat', 'main', punch],
    ],
    map: { ...FREE, l: 'd', shift: 'd' },
    keys: [['a', punch], ['b', bolt], ['d', guard]],
    hint: 'Space or J pull when the marks meet · hold L or ↓ dig in · K heave',
  },
  orbitduel: {
    name: ['Orbit Duel', 'Space round a planet'],
    paint: orbitPaint,
    stick: true,
    buttons: [
      ['Seeker', 'Seeker', 'hot', bolt],
      ['Shield', 'Shield', '', guard],
      ['Fire', 'Fire', 'main wide', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', bolt], ['c', guard], ['e', guard]],
    hint: 'Arrows or W A S D fly · hold Space fire · K seeker · L shield',
  },
  paintwars: {
    name: ['Paint Wars', 'The floor, seen from above'],
    paint: paintPaint,
    stick: true,
    single: true,
    buttons: [
      ['Bomb', 'Paint bomb', 'hot wide', bolt],
      ['Spray', 'Spray', 'main wide', punch],
    ],
    map: { ...FREE, l: 'b' },
    keys: [['a', punch], ['b', bolt]],
    hint: 'Arrows or W A S D run and paint · hold Space spray · K paint bomb',
  },
  headfootball: {
    name: ['Head Football', 'A small pitch with two goals'],
    paint: footballPaint,
    single: true,
    buttons: [
      ['Jump', 'Jump', '', jump],
      ['Power', 'Power shot', 'hot', bolt],
      ['Kick', 'Kick', 'main wide', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', bolt], ['u', jump]],
    hint: '← → run · ↑ jump · Space or J kick · K power shot, then kick',
    say: (s) => {
      const f = s as FootballState;
      return f.rest && f.last !== null ? 'Goal!' : f.gold && f.left > 1620 ? 'Next goal wins!' : '';
    },
  },
  towerguard: {
    name: ['Tower Guard', 'Two roads with towers, seen from above'],
    paint: towerPaint,
    stick: true,
    single: true,
    buttons: [
      ['Cannon 80', 'Build a cannon, 80 coins', '', bolt],
      ['Frost 65', 'Build a frost tower, 65 coins', '', guard],
      ['Raid 45', 'Send a raid, 45 coins', 'hot', more],
      ['Arrows 50', 'Build an arrow tower, 50 coins', 'main', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', bolt], ['c', guard], ['e', more]],
    hint: 'Arrows or W A S D choose a place · J arrows 50 · K cannon 80 · L frost 65 · I raid 45',
  },
  armylanes: {
    name: ['Army Lanes', 'Three roads between two castles'],
    paint: armyPaint,
    updown: true,
    single: true,
    buttons: [
      ['Archer 3', 'Send an archer, 3 bread', '', bolt],
      ['Rider 4', 'Send a rider, 4 bread', '', guard],
      ['Giant 7', 'Send a giant, 7 bread', 'hot', more],
      ['Spear 3', 'Send a spear, 3 bread', 'main', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', bolt], ['c', guard], ['e', more]],
    hint: '↑ ↓ choose a road · J spear 3 · K archer 3 · L rider 4 · I giant 7',
  },
  kingdomcards: {
    name: ['Kingdom Cards', 'A hall with two rulers, and your cards'],
    paint: cardsPaint,
    still: true,
    buttons: [
      ['1', 'Play card 1', 'main', punch],
      ['2', 'Play card 2', 'main', bolt],
      ['3', 'Play card 3', 'main', guard],
      ['4', 'Play card 4', 'main', more],
    ],
    map: { ...FREE, 1: 'a', 2: 'b', 3: 'c', 4: 'e' },
    keys: [['a', punch], ['b', bolt], ['c', guard], ['e', more]],
    hint: 'Keys 1 to 4 (or J K L I) play that card',
  },
  hexempire: {
    name: ['Hex Empire', 'A small land of six-sided fields'],
    paint: hexPaint,
    stick: true,
    single: true,
    buttons: [
      ['Half', 'Hold and move: lead half of them', '', bolt],
      ['Call', 'Call the neighbours', 'hot', guard],
      ['Lead', 'Hold and move: lead the soldiers', 'main wide', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', bolt], ['c', guard], ['e', guard]],
    hint: 'Arrows or W A S D look round · hold Space and move: lead · hold K: half · L call',
  },
  kitchenrush: {
    name: ['Kitchen Rush', 'One kitchen with two cooks, seen from above'],
    paint: kitchenPaint,
    stick: true,
    single: true,
    buttons: [
      ['Dash', 'Dash', '', bolt],
      ['Bin', 'Into the bin', 'hot', guard],
      ['Use', 'Take, put down or serve', 'main wide', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', bolt], ['c', guard], ['e', guard]],
    hint: 'Arrows or W A S D walk · Space take, put down, serve · K dash · L bin',
  },
  escaperooms: {
    name: ['Escape Rooms', 'Two rooms side by side, seen from above'],
    paint: escapePaint,
    stick: true,
    single: true,
    buttons: [
      ['Hint', 'Show me the next one', 'wide', bolt],
      ['Use', 'Search, pull or open', 'main wide', punch],
    ],
    map: { ...FREE, l: 'b' },
    keys: [['a', punch], ['b', bolt]],
    hint: 'Arrows or W A S D walk · Space search, pull, press, open the door · K hint',
  },
  shadowheist: {
    name: ['Shadow Heist', 'A museum at night, seen from above'],
    paint: heistPaint,
    stick: true,
    single: true,
    buttons: [
      ['Dash', 'Dash', '', jump],
      ['Smoke', 'Smoke', 'hot', bolt],
      ['Whistle', 'Whistle for a guard', 'main wide', punch],
    ],
    map: FREE,
    keys: [['a', punch], ['b', bolt], ['c', jump], ['e', jump]],
    hint: 'Arrows or W A S D sneak · Space whistle · K smoke · L dash',
  },
  beatstage: {
    name: ['Beat Stage', 'A stage with two dancers and four lanes of notes'],
    paint: beatPaint,
    still: true,
    single: true,
    buttons: [
      ['1', 'First lane', 'l1', punch],
      ['2', 'Second lane', 'l2', bolt],
      ['3', 'Third lane', 'l3', guard],
      ['4', 'Fourth lane', 'l4', more],
    ],
    map: { 1: 'a', 2: 'b', 3: 'c', 4: 'e', d: 'a', f: 'b', j: 'c', k: 'e', arrowleft: 'a', arrowdown: 'b', arrowup: 'c', arrowright: 'e' },
    keys: [['a', punch], ['b', bolt], ['c', guard], ['e', more]],
    hint: 'D F J K, the keys 1 to 4 or the arrows, when the note is on the line',
    play: band(),
  },
}; // prettier-ignore
