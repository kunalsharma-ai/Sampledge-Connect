/**
 * The first nine table games (chat games and rooms) as scenes, so the 3D table can draw them
 * (docs/games-hub.md → 3D and 2D). Their flat boards stay the apps' own. Chess has its own board.
 */
import { RPS_PICKS, checkersMoves, type CheckersState, type DotsState, type GameKind, type RpsPick } from './games.js'; // prettier-ignore
import { SCENE, type Scene, type SceneCell } from './games-scene.js';

export interface ClassicSceneContext {
  /** Your seat; anything else when you only watch. */
  seat: number;
  canPlay: boolean;
  names: string[];
  done: boolean;
  /** Checkers: the piece picked up on this device. */
  picked?: number | null;
}
/** What a tap in Checkers means before it is a move: pick this piece up. */
export interface PickAction {
  pickUp: number;
}
export const isPickUp = (a: unknown): a is PickAction =>
  typeof (a as PickAction | null)?.pickUp === 'number';

const SEATS = SCENE.seats;
const HAND: Record<RpsPick, string> = { rock: '✊', paper: '✋', scissors: '✌️' };
const seatHue = (n: number) => SEATS[n % SEATS.length]!;

export function classicScene(kind: GameKind, board: unknown, c: ClassicSceneContext): Scene | null {
  const go = (a: unknown) => (c.canPlay ? { action: a } : {});
  switch (kind) {
    case 'tictactoe': {
      const b = board as { cells: (number | null)[]; line: number[] | null; last: number | null };
      return {
        grids: [
          {
            cols: 3,
            rows: 3,
            gap: 6,
            cells: b.cells.map((v, i) => ({
              bg: b.line?.includes(i) ? '#BBF7D0' : '#F8FAFC',
              text: v === null ? '' : v === 0 ? '✕' : '◯',
              ...(b.last === i ? { ring: SCENE.warn } : {}),
              ...(v === null ? go({ cell: i }) : {}),
            })),
          },
        ],
      };
    }
    case 'connect4': {
      const b = board as { cells: (number | null)[]; line: number[] | null; last: number | null };
      return {
        grids: [
          {
            cols: 7,
            rows: 6,
            gap: 0,
            cells: b.cells.map((v, i) => ({
              bg: v === null ? '#0B1F4F' : v ? '#FACC15' : '#F43F5E',
              text: v === null ? '' : v ? '🟡' : '🔴',
              ...(b.line?.includes(i) ? { ring: SCENE.white } : {}),
              ...(b.cells[i % 7] === null ? go({ col: i % 7 }) : {}),
            })),
          },
        ],
      };
    }
    case 'checkers': {
      const s = board as CheckersState;
      const legal = c.canPlay ? checkersMoves(s) : [];
      const from = c.picked ?? s.chain;
      const cells = Array.from({ length: 64 }, (_, k): SceneCell => {
        const i = c.seat === 1 ? 63 - k : k;
        const dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
        const p = s.board[i]!;
        const target = legal.find((m) => m.from === from && m.to === i);
        const mine = legal.some((m) => m.from === i);
        return {
          bg: dark ? '#6B4423' : '#EBD5B3',
          text: p ? (p === 'a' ? '⛀' : p === 'b' ? '⛂' : p === 'A' ? '⛁' : '⛃') : target ? '•' : '',
          fg: '#FDE047',
          ...(from === i ? { ring: '#22C55E' } : mine ? { ring: '#FDE047' } : {}),
          ...(target ? { action: { from: target.from, to: target.to } } : mine ? { action: { pickUp: i } satisfies PickAction } : {}), // prettier-ignore
        };
      });
      return { grids: [{ cols: 8, rows: 8, gap: 0, bg: '#5B2A12', fontScale: 0.8, cells }] };
    }
    case 'dots': {
      const s = board as DotsState;
      const z = s.size;
      const n = z * 2 + 1;
      const cells = Array.from({ length: n * n }, (_, k): SceneCell => {
        const r = Math.floor(k / n);
        const col = k % n;
        const [y, x] = [r >> 1, col >> 1];
        if (r % 2 && col % 2) {
          const owner = s.boxes[y * z + x] ?? null;
          return { bg: owner === null ? '#F1F5F9' : seatHue(owner) };
        }
        if (!(r % 2) && !(col % 2)) return { bg: '#1E293B', round: true };
        const line = r % 2 ? { kind: 'v' as const, i: y * (z + 1) + x } : { kind: 'h' as const, i: y * z + x }; // prettier-ignore
        const owner = (line.kind === 'h' ? s.h : s.v)[line.i] ?? null;
        const last = s.last?.kind === line.kind && s.last.i === line.i;
        return owner === null
          ? { bg: '#CBD5E1', ...go(line) }
          : { bg: seatHue(owner), ...(last ? { ring: SCENE.warn } : {}) };
      });
      return { grids: [{ cols: n, rows: n, gap: 0, thin: true, cells }] };
    }
    case 'rps': {
      const b = board as { picked: boolean[]; rounds: { picks: RpsPick[]; winner: number | null }[]; scores: number[]; target: number }; // prettier-ignore
      const last = b.rounds.at(-1);
      const playing = !c.done && c.seat >= 0 && !b.picked[c.seat];
      return {
        prompt: `Round ${b.rounds.length + (c.done ? 0 : 1)} · first to ${b.target}`,
        ...(last
          ? {
              grids: [
                {
                  cols: 3,
                  rows: 1,
                  gap: 8,
                  fontScale: 0.3,
                  label: last.picks.map((_, i) => c.names[i] ?? '').join('  vs  '),
                  cells: [
                    { text: HAND[last.picks[0]!], bg: last.winner === 0 ? '#86EFAC' : '#F8FAFC' },
                    { text: 'VS', fg: SCENE.white },
                    { text: HAND[last.picks[1]!], bg: last.winner === 1 ? '#86EFAC' : '#F8FAFC' },
                  ],
                },
              ],
            }
          : {}),
        ...(playing
          ? {
              buttonLayout: 'row' as const,
              buttons: RPS_PICKS.map((p) => ({
                label: HAND[p],
                hint: p[0]!.toUpperCase() + p.slice(1),
                action: { pick: p },
                disabled: !c.canPlay,
              })),
            }
          : {}),
        ...(!playing && !c.done
          ? { status: c.seat >= 0 ? 'You picked. Waiting for the other player…' : `${b.picked.filter(Boolean).length} of 2 picked` } // prettier-ignore
          : {}),
      };
    }
    case 'quiz': {
      const b = board as {
        index: number;
        total: number;
        current: { category: string; q: string; options: string[] } | null;
        answered: boolean[];
        history: { options: string[]; correct: number; gained: number[] }[];
      };
      const prev = b.history.at(-1);
      const answered = c.seat >= 0 && !!b.answered[c.seat];
      return {
        ...(b.current
          ? {
              promptLabel: `${b.current.category} · Question ${b.index + 1} of ${b.total}`,
              prompt: b.current.q,
              buttonLayout: 'grid' as const,
              buttons: b.current.options.map((label, i) => ({
                label,
                action: { answer: i },
                disabled: !c.canPlay || answered,
              })),
              status: `${b.answered.filter(Boolean).length} of ${b.answered.length} answered${answered ? ' · waiting for the others' : ''}`,
            }
          : {}),
        ...(c.seat === 0 && answered && !c.done
          ? { controls: [{ label: 'Move on without them', action: { next: true } }] }
          : {}),
        ...(prev
          ? {
              lines: [
                { text: `Last answer: ${prev.options[prev.correct]}`, tone: 'good' as const },
                { text: c.names.map((n, i) => `${n} ${prev.gained[i] ? `+${prev.gained[i]}` : '✗'}`).join(' · '), tone: 'muted' as const }, // prettier-ignore
              ],
            }
          : {}),
      };
    }
    case 'wordguess': {
      const b = board as { pattern: (string | null)[]; hint: string; guessed: string[]; misses: number; maxMisses: number; word: string | null }; // prettier-ignore
      const left = b.maxMisses - b.misses;
      return {
        status: `Hint: ${b.hint} · ${b.pattern.length} letters · ${left} ${left === 1 ? 'guess' : 'guesses'} left`,
        ...(left <= 2 ? { statusTone: 'warn' as const } : {}),
        grids: [
          {
            cols: b.pattern.length,
            rows: 1,
            gap: 4,
            cells: b.pattern.map((l, i) => ({ text: l ?? b.word?.[i] ?? '', bg: '#FFFFFF', fg: l ? SCENE.ink : SCENE.bad })), // prettier-ignore
          },
          ...(c.done
            ? []
            : [
                {
                  cols: 9,
                  rows: 3,
                  gap: 4,
                  cells: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ '].map((l): SceneCell => {
                    if (l === ' ') return {};
                    const used = b.guessed.includes(l);
                    const hit = used && b.pattern.includes(l);
                    return {
                      text: l,
                      bg: hit ? '#86EFAC' : used ? '#94A3B8' : '#E0E7FF',
                      fg: SCENE.ink,
                      dim: used && !hit,
                      ...(used ? {} : go({ letter: l })),
                    };
                  }),
                },
              ]),
        ],
        ...(c.done || c.seat < 0
          ? {}
          : {
              input: { placeholder: 'Know it? Type the word', key: 'solve', maxLength: 20, submitLabel: 'Solve' }, // prettier-ignore
            }),
        ...(c.done && b.word ? { lines: [{ text: `The word was ${b.word}` }] } : {}),
      };
    }
    case 'memory': {
      const b = board as { cards: { face: string | null; owner: number | null }[]; flipped: number[]; shown: number[] }; // prettier-ignore
      const cols = b.cards.length > 16 ? 5 : 4;
      return {
        grids: [
          {
            cols,
            rows: Math.ceil(b.cards.length / cols),
            gap: 6,
            cells: b.cards.map((k, i) => ({
              text: k.face ?? '',
              bg: k.face === null ? '#DB2777' : '#FFFFFF',
              ...(k.owner !== null ? { ring: seatHue(k.owner) } : b.shown.includes(i) ? { ring: SCENE.bad } : {}), // prettier-ignore
              ...(k.owner === null && !b.flipped.includes(i) ? go({ card: i }) : {}),
            })),
          },
        ],
      };
    }
    default:
      return null;
  }
}
