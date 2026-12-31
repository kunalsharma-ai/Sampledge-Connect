/** What each duel puts on the page: its picture, its buttons and its keys (docs/games-duels.md). */
import { BTN_MORE, LIVE_BTN, type DuelId, type DuelState, type FootballState, type JoustState } from '@sampledge/contracts'; // prettier-ignore
import type { LivePaint, PaintOptions } from './live-paint.js';
import { bladePaint, monsterPaint, tagPaint } from './duel-paint-side.js';
import { footballPaint, orbitPaint, paintPaint, tugPaint } from './duel-paint-team.js';
import { dodgePaint, fortPaint, joustPaint, tankPaint, wizardPaint } from './duel-paint-field.js';

export interface DuelBoard {
  /** What the board and its picture are called for those who can't see them. */
  name: [string, string];
  paint(o: PaintOptions): LivePaint;
  /** Moves in every direction: a stick on phones. */
  stick?: boolean;
  /** Nowhere to go: no arrows under the picture. */
  still?: boolean;
  /** One round only. */
  single?: boolean;
  /** Under the picture on phones: text, name, look, button. */
  buttons: [string, string, string, number][];
  /** Which key is which: typed → held name, and held name → button. */
  map: Record<string, string>;
  keys: [string, number][];
  hint: string;
  say?(s: DuelState, seat: number): string;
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
}; // prettier-ignore
