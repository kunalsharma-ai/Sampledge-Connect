/**
 * Style & grooming games (docs/games-adventure.md): Snip Studio (wash, cut, colour and finish to
 * the picture the client brought), Style Match (dress people for an event from memory) and Salon
 * Rush (a busy salon against the clock). They run on the same 20 ms real-time engine as the
 * adventure games, so deadlines are checked by the server like every other move.
 */
import {
  AVATAR_HAIR_COLORS,
  randomAvatar,
  type AvatarSpec,
} from './avatar.js';
import {
  TICKS_PER_SEC,
  happen,
  hurt,
  newRun,
  realtime,
  remember,
  tickSecs,
  type GameRun,
} from './games-adventure.js';
import { seededRandom } from './games-rules.js';
import { byLevel, difficultyRank, isInt, type Difficulty, type SoloRules } from './games-solo.js';

/** A plain-looking person for the games: no hats or props of their own. */
export function gameClient(rand: () => number): AvatarSpec {
  const a = randomAvatar(rand);
  return {
    ...a,
    headwear: 'none',
    neckwear: 'none',
    glasses: 'none',
    earrings: 'none',
    background: 'gradient',
    pose: 'portrait',
    expression: 'happy',
    hair: a.hair === 'bald' ? 'short' : a.hair,
  };
}
const pickOf = <T>(list: readonly T[], rand: () => number): T =>
  list[Math.floor(rand() * list.length)]!;
function shuffle<T>(list: T[], rand: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}

// =============================================================== Snip Studio

/** The hair is a grid of tufts round the head. */
export const SN = { w: 24, h: 26, clients: 3, bubbles: 12, brush: 9 } as const;
export const SN_CUTS = [
  { id: 'crop', title: 'Neat crop' },
  { id: 'round', title: 'Round cut' },
  { id: 'quiff', title: 'Tall quiff' },
  { id: 'bob', title: 'Chin bob' },
  { id: 'crest', title: 'Centre crest' },
] as const;
export const SN_BEARDS = [
  { id: 'none', title: 'Clean shave' },
  { id: 'short', title: 'Short beard' },
  { id: 'point', title: 'Pointed beard' },
  { id: 'full', title: 'Full beard' },
] as const;
export const SN_FINISH = ['🎀', '🎩', '🌸', '👑', '🕶️', '🧣'] as const;
export const SN_DYES = ['#1C1A1A', '#8A4B2A', '#C46A31', '#DDB462', '#A2391F', '#3E6FD8', '#E26BA8', '#2FA67A'] as const; // prettier-ignore
export type SnStage = 'wash' | 'cut' | 'dye' | 'finish';
export interface SnClient {
  skin: string;
  cut: (typeof SN_CUTS)[number]['id'];
  beard: (typeof SN_BEARDS)[number]['id'];
  /** 0 nothing there, 1 tuft to cut off, 2 tuft to keep. */
  hair: (0 | 1 | 2)[];
  extra: number;
  keep: number;
  /** Hair colour now, the choices, and which choice is on the picture. */
  colour: string;
  dyes: string[];
  dye: number;
  finish: number[];
  wants: number;
  ticks: number;
  bubbles: { x: number; y: number }[];
}
const CX = 12;
const CY = 12;
/** Inside the face (no hair there). Whole-number ellipse. */
const snFace = (x: number, y: number) => {
  const dx = 2 * x + 1 - 2 * CX;
  const dy = 2 * y + 1 - 2 * (CY + 1);
  return dx * dx * 64 + dy * dy * 49 <= 4 * 49 * 64 * 0.62;
};
const snDist = (x: number, y: number) => {
  const dx = 2 * x + 1 - 2 * CX;
  const dy = 2 * y + 1 - 2 * CY;
  return dx * dx + dy * dy; // (2 × distance)²
};
function snKeep(cut: SnClient['cut'], beard: SnClient['beard'], x: number, y: number): boolean {
  const d = snDist(x, y);
  const side = Math.abs(2 * x + 1 - 2 * CX);
  if (y <= CY) {
    if (cut === 'crop') return d <= 17 * 17;
    if (cut === 'round') return d <= 20 * 20;
    if (cut === 'quiff') return d <= 17 * 17 || (side <= 9 && y >= 1 && y < 8);
    if (cut === 'bob') return d <= 19 * 19;
    return d <= 16 * 16 ? side <= 7 || y > 7 : side <= 5 && y >= 1 && y < 8; // crest
  }
  if (y < CY + 6 && side >= 11) return cut === 'bob' && side <= 18;
  if (y < CY + 4) return false;
  if (beard === 'none') return false;
  if (beard === 'short') return d <= 17 * 17 && y >= CY + 5;
  if (beard === 'full') return side <= 15 && y <= CY + 11;
  return side <= 2 * (CY + 13 - y) && side <= 13; // point
}
export const snClient = remember((seed, d, n): SnClient => {
  const rand = seededRandom((seed ^ ((n + 1) * 6007)) >>> 0);
  const look = gameClient(rand);
  const cut = SN_CUTS[(Math.floor(rand() * 5) + n) % 5]!.id;
  const beard = SN_BEARDS[(Math.floor(rand() * 4) + n) % 4]!.id;
  const hair: SnClient['hair'] = [];
  for (let y = 0; y < SN.h; y++)
    for (let x = 0; x < SN.w; x++) {
      const dist = snDist(x, y);
      const wild =
        !snFace(x, y) &&
        (dist <= 21 * 21 ||
          (dist <= 25 * 25 && rand() < 0.75) ||
          (y > CY && Math.abs(2 * x + 1 - 2 * CX) <= 19 && y < SN.h - 1));
      hair.push(!wild ? 0 : snKeep(cut, beard, x, y) ? 2 : 1);
    }
  const dyes = shuffle([...SN_DYES], rand).slice(0, byLevel(d, 3, 4, 4, 5, 6, 6));
  const finish = shuffle([0, 1, 2, 3, 4, 5], rand).slice(0, byLevel(d, 3, 4, 4, 5, 6, 6));
  return {
    skin: look.skin,
    cut,
    beard,
    hair,
    extra: hair.filter((v) => v === 1).length,
    keep: hair.filter((v) => v === 2).length,
    colour: pickOf(
      AVATAR_HAIR_COLORS.slice(0, 5).filter((c) => !dyes.includes(c as never)),
      rand,
    ),
    dyes,
    dye: Math.floor(rand() * dyes.length),
    finish,
    wants: Math.floor(rand() * finish.length),
    ticks: byLevel(d, 100, 85, 70, 58, 48, 40) * TICKS_PER_SEC,
    bubbles: Array.from({ length: SN.bubbles }, (_, k) => ({
      x: 4 + ((k * 5) % 16) + Math.floor(rand() * 2),
      y: 2 + Math.floor(k / 4) * 3 + Math.floor(rand() * 2),
    })),
  };
});
export interface SnipState extends GameRun {
  game: 'snipstudio';
  client: number;
  stage: SnStage;
  from: number;
  /** Tufts cut so far, and bubbles rubbed. */
  cut: number[];
  rubbed: number[];
  /** Tufts cut that should have stayed. */
  slips: number;
  dyed: number | null;
  /** Marks out of 100 for each finished client. */
  marks: number[];
}
/** Extra tufts still to go. */
export const snLeft = (s: SnipState) => {
  const c = snClient(s.seed, s.difficulty, s.client);
  return c.extra - s.cut.filter((i) => c.hair[i] === 1).length;
};
/** The cut may be handed over once this share of the extra hair is gone. */
export const SN_DONE_PCT = 90;
/** Average mark needed to win. */
export const snPass = (d: Difficulty) => byLevel(d, 50, 55, 60, 65, 72, 80);
const snEnd = (s: SnipState, mark: number) => {
  s.marks.push(mark);
  if (s.client + 1 >= SN.clients) {
    const avg = Math.round(s.marks.reduce((a, b) => a + b, 0) / s.marks.length);
    s.over = avg >= snPass(s.difficulty) ? 'won' : 'lost';
    if (s.over === 'won') s.pts += 200;
    happen(s, s.over === 'won' ? 'stage' : 'lost', 0, 0);
    return;
  }
  s.client += 1;
  s.stage = 'wash';
  s.from = s.tick;
  s.cut = [];
  s.rubbed = [];
  s.slips = 0;
  s.dyed = null;
};
const snipstudio = realtime<SnipState>({
  create: (seed, d) => ({
    ...newRun(seed, d, SN.clients),
    game: 'snipstudio',
    client: 0,
    stage: 'wash',
    from: 0,
    cut: [],
    rubbed: [],
    slips: 0,
    dyed: null,
    marks: [],
  }),
  step(s) {
    if (s.tick - s.from < snClient(s.seed, s.difficulty, s.client).ticks) return;
    // Out of time: this client leaves half done.
    s.wrong += 1;
    happen(s, 'time', 0, 0);
    snEnd(s, 0);
  },
  act(s, a) {
    const c = snClient(s.seed, s.difficulty, s.client);
    if (a.rub !== undefined) {
      if (s.stage !== 'wash' || !isInt(a.rub, 0, SN.bubbles - 1)) return false;
      if (s.rubbed.includes(a.rub)) return true;
      s.rubbed.push(a.rub);
      happen(s, 'rub', c.bubbles[a.rub]!.x, c.bubbles[a.rub]!.y);
      if (s.rubbed.length === SN.bubbles) {
        s.stage = 'cut';
        s.pts += 20;
      }
      return true;
    }
    if (a.cut !== undefined) {
      const list = a.cut as unknown[];
      if (s.stage !== 'cut' || !Array.isArray(list) || !list.length || list.length > SN.brush)
        return false;
      if (!list.every((i) => isInt(i, 0, SN.w * SN.h - 1))) return false;
      // One snip is as big as the scissors, no bigger.
      const xs = (list as number[]).map((i) => i % SN.w);
      const ys = (list as number[]).map((i) => Math.floor(i / SN.w));
      if (Math.max(...xs) - Math.min(...xs) > 3 || Math.max(...ys) - Math.min(...ys) > 3)
        return false;
      for (const i of list as number[]) {
        if (!c.hair[i] || s.cut.includes(i)) continue;
        s.cut.push(i);
        if (c.hair[i] === 1) {
          s.pts += 1;
          s.right += 1;
        } else {
          s.slips += 1;
          s.wrong += 1;
          happen(s, 'slip', i % SN.w, Math.floor(i / SN.w));
        }
      }
      happen(s, 'snip', xs[0]!, ys[0]!);
      return true;
    }
    if (a.next) {
      if (s.stage !== 'cut') return false;
      if (c.extra - snLeft(s) < Math.ceil((c.extra * SN_DONE_PCT) / 100)) return true;
      s.stage = 'dye';
      happen(s, 'next', 0, 0);
      return true;
    }
    if (a.dye !== undefined) {
      if (s.stage !== 'dye' || !isInt(a.dye, 0, c.dyes.length - 1)) return false;
      s.dyed = a.dye;
      s.stage = 'finish';
      if (a.dye === c.dye) s.right += 1;
      else s.wrong += 1;
      happen(s, a.dye === c.dye ? 'gem' : 'miss', 0, 0);
      return true;
    }
    if (a.finish !== undefined) {
      if (s.stage !== 'finish' || !isInt(a.finish, 0, c.finish.length - 1)) return false;
      const ok = a.finish === c.wants;
      if (ok) s.right += 1;
      else s.wrong += 1;
      // 70 for the cut, 15 for the colour, 15 for the finishing touch.
      const trimmed = Math.floor(((c.extra - snLeft(s)) * 70) / c.extra);
      const slip = Math.min(trimmed, Math.floor((s.slips * 140) / c.keep));
      const mark = trimmed - slip + (s.dyed === c.dye ? 15 : 0) + (ok ? 15 : 0);
      s.pts += mark * 2 + 2 * tickSecs(c.ticks - (s.tick - s.from));
      happen(s, 'client', mark, 0);
      snEnd(s, mark);
      return true;
    }
    return false;
  },
  summary: (s) =>
    s.over
      ? `${s.marks.length} clients · average ${Math.round(s.marks.reduce((a, b) => a + b, 0) / Math.max(1, s.marks.length))} out of 100`
      : `Client ${s.client + 1} of ${SN.clients}`,
  stats: (s) => [
    { label: 'Score', value: String(s.pts) },
    { label: 'Client', value: `${s.client + 1}/${SN.clients}` },
    {
      label: 'Time',
      value: `${tickSecs(snClient(s.seed, s.difficulty, s.client).ticks - (s.tick - s.from))} s`,
    },
  ],
});

// =============================================================== Style Match

export const ST_EVENTS = [
  { id: 'wedding', title: 'A wedding', emoji: '💍', tops: ['saree', 'sherwani', 'suit', 'dress', 'kurta'], hats: ['none', 'flower-crown'], neck: ['pearls', 'pendant', 'chain'], specs: ['none'] },
  { id: 'interview', title: 'A job interview', emoji: '💼', tops: ['blazer', 'suit', 'shirt'], hats: ['none'], neck: ['tie', 'none', 'lanyard'], specs: ['rectangle', 'round', 'none'] },
  { id: 'sports', title: 'Sports day', emoji: '🏅', tops: ['jersey', 'tank', 'tshirt'], hats: ['headband', 'cap'], neck: ['none'], specs: ['sport', 'none'] },
  { id: 'beach', title: 'A day at the beach', emoji: '🏖️', tops: ['tank', 'tshirt', 'vneck'], hats: ['sun-hat', 'cap'], neck: ['mala', 'none'], specs: ['sunglasses', 'aviator'] },
  { id: 'snow', title: 'A trip to the snow', emoji: '❄️', tops: ['winter-coat', 'sweater', 'turtleneck'], hats: ['beanie'], neck: ['scarf'], specs: ['none', 'sport'] },
  { id: 'party', title: 'A birthday party', emoji: '🎂', tops: ['jacket', 'dress', 'polo'], hats: ['party-hat', 'none'], neck: ['bowtie', 'chain', 'none'], specs: ['cat-eye', 'none'] },
  { id: 'graduation', title: 'Graduation day', emoji: '🎓', tops: ['shirt', 'blazer', 'dress'], hats: ['graduation'], neck: ['tie', 'pendant'], specs: ['round', 'none'] },
  { id: 'gallery', title: 'An art show', emoji: '🖼️', tops: ['turtleneck', 'blazer', 'shirt'], hats: ['beret', 'fedora'], neck: ['scarf', 'chain'], specs: ['round', 'cat-eye'] },
] as const; // prettier-ignore
export const ST_PARTS = ['top', 'topColor', 'headwear', 'neckwear', 'glasses', 'hair'] as const;
export type StPart = (typeof ST_PARTS)[number];
export const ST_PART_LABELS: Record<StPart, string> = {
  top: 'Outfit',
  topColor: 'Colour',
  headwear: 'Hat',
  neckwear: 'Neck',
  glasses: 'Glasses',
  hair: 'Hair',
};
export const ST_ROUNDS = 6;
export interface StRound {
  event: (typeof ST_EVENTS)[number];
  /** The person before you start, and the look on the card. */
  before: AvatarSpec;
  look: AvatarSpec;
  parts: { part: StPart; options: string[]; right: number }[];
  /** How long the card stays open, and the whole round. */
  show: number;
  ticks: number;
}
const ST_HAIR = ['short', 'side-part', 'quiff', 'curly-short', 'bob', 'pixie', 'long-wavy', 'ponytail', 'bun', 'braids'] as const; // prettier-ignore
const ST_COLOURS = ['#1F8A70', '#2E6BE6', '#9B4DCA', '#D6457A', '#E5484D', '#F07A2B', '#F2B829', '#1E2A44'] as const; // prettier-ignore
export const stRound = remember((seed, d, n): StRound => {
  const rand = seededRandom((seed ^ ((n + 1) * 9176)) >>> 0);
  const order = shuffle([...ST_EVENTS], seededRandom((seed ^ 0x51ab) >>> 0));
  const event = order[n % order.length]!;
  const person = gameClient(rand);
  const count = byLevel(d, 3, 3, 4, 5, 6, 6);
  const parts: StPart[] =
    count >= 6
      ? [...ST_PARTS]
      : ['top', ...shuffle(ST_PARTS.slice(1) as unknown as StPart[], rand).slice(0, count - 1)];
  const many = byLevel(d, 3, 4, 4, 5, 5, 6);
  const every = <K extends 'tops' | 'hats' | 'neck' | 'specs'>(k: K) => [
    ...new Set(ST_EVENTS.flatMap((e) => e[k] as readonly string[])),
  ];
  const pool: Record<StPart, { from: readonly string[]; all: readonly string[] }> = {
    top: { from: event.tops, all: every('tops') },
    topColor: { from: ST_COLOURS, all: ST_COLOURS },
    headwear: { from: event.hats, all: every('hats') },
    neckwear: { from: event.neck, all: every('neck') },
    glasses: { from: event.specs, all: every('specs') },
    hair: { from: ST_HAIR, all: ST_HAIR },
  };
  const look = { ...person } as Record<string, unknown>;
  const list = ST_PARTS.filter((p) => parts.includes(p)).map((part) => {
    const want = pickOf(pool[part].from, rand);
    look[part] = want;
    const others = shuffle(
      pool[part].all.filter((x) => x !== want),
      rand,
    ).slice(0, many - 1);
    const options = shuffle([want, ...others], rand);
    return { part, options, right: options.indexOf(want) };
  });
  return {
    event,
    before: { ...person, top: 'tshirt', topColor: '#E5E7EB', topAccent: '#9CA3AF' },
    look: { ...(look as unknown as AvatarSpec), topAccent: '#FFFFFF' },
    parts: list,
    show: byLevel(d, 100, 12, 8, 6, 5, 4) * TICKS_PER_SEC,
    ticks: byLevel(d, 60, 50, 42, 36, 30, 24) * TICKS_PER_SEC,
  };
});
export interface StyleMatchState extends GameRun {
  game: 'stylematch';
  round: number;
  from: number;
  picks: (number | null)[];
  /** The card was opened again this round until this step. */
  peek: number;
  peeks: number;
  /** After a check: result shown until this step. */
  shown: { right: number; of: number; until: number } | null;
  perfect: number;
}
export const ST_PEEKS = 2;
/** Can you see the card now? */
export const stOpen = (s: StyleMatchState) =>
  s.tick - s.from < stRound(s.seed, s.difficulty, s.round).show || s.tick < s.peek;
const stNext = (s: StyleMatchState) => {
  s.shown = null;
  if (s.round + 1 >= ST_ROUNDS) {
    s.over = 'won';
    s.pts += 200 + 100 * s.lives;
    happen(s, 'stage', 0, 0);
    return;
  }
  s.round += 1;
  s.from = s.tick;
  s.peek = 0;
  s.peeks = 0;
  s.picks = stRound(s.seed, s.difficulty, s.round).parts.map(() => null);
};
function stCheck(s: StyleMatchState) {
  const r = stRound(s.seed, s.difficulty, s.round);
  const right = r.parts.filter((p, i) => s.picks[i] === p.right).length;
  s.right += right;
  s.wrong += r.parts.length - right;
  s.pts += 20 * right;
  if (right === r.parts.length) {
    s.perfect += 1;
    s.pts += 60 + 3 * tickSecs(r.ticks - (s.tick - s.from)) - 20 * s.peeks;
    happen(s, 'gem', 0, 0);
  } else if (right * 3 < r.parts.length * 2) {
    // Under two thirds right: the guest isn't happy.
    hurt(s, 0, 0, 0);
    if (s.over) return;
  } else happen(s, 'coin', 0, 0);
  s.shown = { right, of: r.parts.length, until: s.tick + 90 };
}
const stylematch = realtime<StyleMatchState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 4, 4, 3, 3, 2, 1)),
    game: 'stylematch',
    round: 0,
    from: 0,
    picks: stRound(seed, d, 0).parts.map(() => null),
    peek: 0,
    peeks: 0,
    shown: null,
    perfect: 0,
  }),
  step(s) {
    if (s.shown) {
      if (s.tick >= s.shown.until) stNext(s);
    } else if (s.tick - s.from >= stRound(s.seed, s.difficulty, s.round).ticks) stCheck(s);
  },
  act(s, a) {
    if (s.shown) return true; // a late tap while the result shows
    const r = stRound(s.seed, s.difficulty, s.round);
    if (a.wear !== undefined) {
      const [part, option] = Array.isArray(a.wear) ? (a.wear as unknown[]) : [];
      if (!isInt(part, 0, r.parts.length - 1)) return false;
      if (!isInt(option, 0, r.parts[part]!.options.length - 1)) return false;
      s.picks[part] = option;
      happen(s, 'pick', 0, 0);
      return true;
    }
    if (a.peek) {
      if (s.peeks >= ST_PEEKS || stOpen(s)) return true;
      s.peeks += 1;
      s.peek = s.tick + 2 * TICKS_PER_SEC;
      return true;
    }
    if (a.check) {
      if (s.picks.every((p) => p !== null)) stCheck(s);
      return true;
    }
    return false;
  },
  summary: (s) =>
    s.over
      ? `${s.perfect} perfect looks of ${ST_ROUNDS}`
      : `Look ${s.round + 1} of ${ST_ROUNDS}: ${stRound(s.seed, s.difficulty, s.round).event.title}`,
  stats: (s) => [
    { label: 'Score', value: String(s.pts) },
    { label: 'Look', value: `${s.round + 1}/${ST_ROUNDS}` },
    { label: 'Lives', value: String(s.lives) },
  ],
});

// =============================================================== Salon Rush

export const SR_TOOLS = [
  { id: 'wash', title: 'Wash', emoji: '🧴' },
  { id: 'cut', title: 'Cut', emoji: '✂️' },
  { id: 'dry', title: 'Dry', emoji: '💨' },
  { id: 'colour', title: 'Colour', emoji: '🎨' },
  { id: 'style', title: 'Style', emoji: '🪮' },
  { id: 'spritz', title: 'Spritz', emoji: '✨' },
] as const;
export interface SrGuest {
  /** Step they walk in. */
  at: number;
  before: AvatarSpec;
  after: AvatarSpec;
  /** Tools in order (indexes of SR_TOOLS). */
  needs: number[];
  patience: number;
}
export interface SrDay {
  guests: SrGuest[];
  chairs: number;
  tools: number;
}
export const srDay = remember((seed, d): SrDay => {
  const rand = seededRandom((seed ^ 0x3e77) >>> 0);
  const n = byLevel(d, 8, 10, 12, 14, 16, 18);
  const tools = byLevel(d, 4, 4, 5, 5, 6, 6);
  const guests: SrGuest[] = [];
  let at = 30;
  for (let i = 0; i < n; i++) {
    const after = gameClient(rand);
    const needs: number[] = [];
    const count = Math.min(tools, 2 + Math.floor(rand() * byLevel(d, 2, 2, 3, 3, 4, 4)));
    while (needs.length < count) {
      const t = Math.floor(rand() * tools);
      if (needs[needs.length - 1] !== t) needs.push(t);
    }
    guests.push({
      at,
      after: { ...after, expression: 'heart-eyes' },
      // They come in shaggy and leave with a new look.
      before: { ...after, hair: pickOf(['afro', 'long-wavy', 'spiky', 'locs'], rand), hairColor: '#5E3B26', facialHair: 'none', expression: 'neutral' }, // prettier-ignore
      needs,
      patience: (byLevel(d, 34, 28, 24, 20, 17, 14) + needs.length * 2) * TICKS_PER_SEC,
    });
    at += byLevel(d, 420, 350, 290, 240, 205, 180) - Math.floor((i * 40) / n);
  }
  return { guests, chairs: difficultyRank(d) === 0 ? 2 : 3, tools };
});
export interface SalonRushState extends GameRun {
  game: 'salonrush';
  /** Guest in each chair, how far they are, the step the chair is free again, patience left. */
  chairs: ({ g: number; step: number; busy: number; left: number } | null)[];
  /** Guests waiting for a chair (their patience runs too, at half speed). */
  queue: { g: number; left: number }[];
  /** Next guest to walk in. */
  next: number;
  served: number;
  combo: number;
}
const SR_BUSY = 45;
const salonrush = realtime<SalonRushState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 2, 1)),
    game: 'salonrush',
    chairs: Array(srDay(seed, d).chairs).fill(null),
    queue: [],
    next: 0,
    served: 0,
    combo: 0,
  }),
  step(s) {
    const day = srDay(s.seed, s.difficulty);
    const gone = (x: number) => {
      s.combo = 0;
      hurt(s, x, 1, 0);
    };
    while (s.next < day.guests.length && day.guests[s.next]!.at <= s.tick) {
      s.queue.push({ g: s.next, left: day.guests[s.next]!.patience * 2 });
      s.next += 1;
      happen(s, 'bell', 0, 0);
    }
    for (const [i, c] of s.chairs.entries()) {
      if (!c) continue;
      const guest = day.guests[c.g]!;
      if (c.busy > s.tick) continue;
      if (c.step >= guest.needs.length) {
        s.served += 1;
        s.combo += 1;
        s.pts +=
          40 + 10 * Math.min(5, s.combo) + Math.floor((c.left * 40) / Math.max(1, guest.patience));
        s.chairs[i] = null;
        happen(s, 'gem', i, 0);
        continue;
      }
      c.left -= 1;
      if (c.left <= 0) {
        s.chairs[i] = null;
        gone(i);
        if (s.over) return;
      }
    }
    s.queue.forEach((q) => (q.left -= 1));
    const left = s.queue.filter((q) => q.left <= 0).length;
    s.queue = s.queue.filter((q) => q.left > 0);
    for (let k = 0; k < left; k++) {
      gone(-1);
      if (s.over) return;
    }
    for (let i = 0; i < s.chairs.length && s.queue.length; i++) {
      if (s.chairs[i]) continue;
      const q = s.queue.shift()!;
      s.chairs[i] = { g: q.g, step: 0, busy: s.tick + 20, left: Math.floor(q.left / 2) };
    }
    if (s.next >= day.guests.length && !s.queue.length && s.chairs.every((c) => !c)) {
      s.over = 'won';
      s.pts += 200 + 100 * s.lives;
      happen(s, 'stage', 0, 0);
    }
  },
  act(s, a) {
    const day = srDay(s.seed, s.difficulty);
    const [tool, chair] = Array.isArray(a.use) ? (a.use as unknown[]) : [];
    if (!isInt(tool, 0, day.tools - 1) || !isInt(chair, 0, day.chairs - 1)) return false;
    const c = s.chairs[chair];
    if (!c || c.busy > s.tick) return true; // empty or still being worked on
    const guest = day.guests[c.g]!;
    if (guest.needs[c.step] === tool) {
      c.step += 1;
      c.busy = s.tick + SR_BUSY;
      s.pts += 10;
      s.right += 1;
      happen(s, `use${tool}`, chair, 0);
    } else {
      // The wrong tool costs patience.
      c.left -= 3 * TICKS_PER_SEC;
      s.combo = 0;
      s.wrong += 1;
      happen(s, 'miss', chair, 0);
    }
    return true;
  },
  summary: (s) => `${s.served} of ${srDay(s.seed, s.difficulty).guests.length} guests happy`,
  stats: (s) => [
    { label: 'Score', value: String(s.pts) },
    { label: 'Happy', value: `${s.served}/${srDay(s.seed, s.difficulty).guests.length}` },
    { label: 'Lives', value: String(s.lives) },
  ],
});

export const STYLE_RULES: Record<string, SoloRules> = { snipstudio, stylematch, salonrush };
