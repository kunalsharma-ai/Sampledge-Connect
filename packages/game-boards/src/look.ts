import { ACTION_IDS, RACE_IDS, SPORT_IDS } from '@sampledge/contracts';

/**
 * How games look and sound on this device: 3D or 2D, picture quality, music and less movement
 * (docs/games-hub.md → 3D and 2D). Every game has both pictures. Kept per device, because it depends on what the device can do.
 */
export interface BoardLook {
  view: '3d' | '2d';
  quality: 'auto' | 'low' | 'medium' | 'high';
  music: boolean;
  /** Less movement: no camera moves, shakes or drifting backgrounds. */
  calm: boolean;
  /** Chess: the board and the piece shapes. */
  chessBoard: string;
  chessPieces: 'classic' | 'modern' | 'royal';
  /** Racing: the paint of your car (number in PAINTS). */
  paint: number;
}
/** Worlds built for 3D first: the "Play in 3D" row. Every other game has both pictures too. */
export const WORLDS_3D: readonly string[] = [
  'festivecatch',
  'chess',
  'chesspuzzles',
  'neonrush',
  ...RACE_IDS,
  ...ACTION_IDS,
  ...SPORT_IDS,
];

const KEY = 'sc.games.look';
const listeners = new Set<() => void>();
let kept: BoardLook | null = null;
const wantsCalm = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function getLook(): BoardLook {
  if (kept) return kept;
  let saved: Partial<BoardLook> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<BoardLook>;
  } catch {
    // nothing kept, or storage is blocked
  }
  kept = {
    view: saved.view === '2d' ? '2d' : '3d',
    quality: ['low', 'medium', 'high'].includes(saved.quality ?? '') ? saved.quality! : 'auto',
    music: saved.music !== false,
    calm: saved.calm ?? wantsCalm(),
    chessBoard: saved.chessBoard ?? 'walnut',
    chessPieces: ['classic', 'modern', 'royal'].includes(saved.chessPieces ?? '')
      ? saved.chessPieces!
      : 'classic',
    paint: Number.isInteger(saved.paint) ? saved.paint! : 0,
  };
  return kept;
}
export function setLook(change: Partial<BoardLook>) {
  kept = { ...getLook(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // private mode: it lasts until the page closes
  }
  for (const l of listeners) l();
}
export function onLook(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
