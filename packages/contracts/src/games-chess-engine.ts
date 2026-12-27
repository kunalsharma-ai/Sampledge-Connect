/**
 * The chess computer (docs/games-ai.md → Chess). It runs on the player's device only: the server
 * never thinks about a move, it just checks that each one is legal.
 *
 * A classic search: iterative deepening with a table of positions already seen, null-move and late
 * move reductions, captures searched to the end, and an evaluation that blends middlegame and
 * endgame. It works on small number arrays and takes moves back instead of copying the board, so a
 * phone looks at a few hundred thousand positions a second. `perft` counts are tested against the
 * known values and against the game's own rules.
 */
import {
  chessLegalMoves,
  chessPlay,
  positionKey,
  type ChessMove,
  type ChessState,
} from './games-chess.js';
import type { Difficulty } from './games-solo.js';

// Pieces: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king; White positive, Black negative.
const LETTER = ' pnbrqk';
const VALUE_MG = [0, 82, 330, 345, 480, 980, 0];
const VALUE_EG = [0, 105, 300, 325, 540, 960, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const MATE = 30_000;
const INF = 32_000;

// Piece-square tables from White's side, index 0 = a8.
// prettier-ignore
const MG: number[][] = [[],
  [0,0,0,0,0,0,0,0, 60,60,60,60,60,60,60,60, 14,16,24,34,34,24,16,14, 4,6,12,28,28,12,6,4,
   0,0,6,24,24,2,0,0, 4,0,0,6,6,-4,0,4, 4,8,6,-20,-20,12,10,4, 0,0,0,0,0,0,0,0],
  [-60,-40,-30,-30,-30,-30,-40,-60, -40,-20,4,8,8,4,-20,-40, -26,6,18,24,24,18,6,-26,
   -20,8,20,26,26,20,8,-20, -22,4,18,22,22,18,4,-22, -28,4,12,16,16,14,4,-28,
   -40,-20,0,6,6,0,-20,-40, -60,-34,-28,-24,-24,-28,-34,-60],
  [-20,-10,-14,-14,-14,-14,-10,-20, -12,4,0,0,0,0,4,-12, -8,6,10,12,12,10,6,-8, -4,6,12,22,22,12,6,-4,
   -4,10,14,20,20,14,10,-4, -2,12,12,12,12,12,12,-2, -4,16,8,6,6,8,18,-4, -20,-8,-12,-10,-10,-12,-8,-20],
  [6,8,10,14,14,10,8,6, 14,18,22,24,24,22,18,14, -4,4,8,10,10,8,4,-4, -8,-2,2,6,6,2,-2,-8,
   -12,-4,0,2,2,0,-4,-12, -14,-4,0,2,2,0,-4,-14, -16,-6,0,4,4,0,-6,-16, -6,-2,6,14,14,8,-4,-6],
  [-14,-4,4,8,8,4,2,0, -14,-22,0,2,0,12,8,14, -8,-6,4,6,12,18,16,18, -10,-10,-4,-2,2,6,2,2,
   -6,-8,-4,-2,0,0,4,0, -8,2,-4,-2,0,2,8,4, -16,-4,8,4,6,8,-2,-4, -4,-10,-4,8,-4,-12,-14,-20],
  [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30, -24,-30,-34,-44,-44,-34,-30,-24, -10,-16,-22,-30,-30,-22,-16,-10,
   10,10,-8,-20,-20,-8,10,10, 14,34,18,-10,2,-4,34,16]];
// prettier-ignore
const EG: number[][] = [[],
  [0,0,0,0,0,0,0,0, 130,125,118,112,112,118,125,130, 74,72,64,56,56,64,72,74, 32,26,18,12,12,18,26,32,
   14,10,2,-2,-2,2,10,14, 4,6,-2,2,2,-2,6,4, 8,8,6,8,8,4,6,6, 0,0,0,0,0,0,0,0],
  MG[2]!,
  [-14,-10,-10,-8,-8,-10,-10,-14, -8,-2,2,0,0,2,-2,-8, 0,2,4,4,4,4,2,0, -2,4,8,10,10,8,4,-2,
   -4,2,8,10,10,8,2,-4, -8,0,6,8,8,6,0,-8, -10,-8,-2,2,2,-2,-8,-10, -16,-8,-12,-6,-6,-12,-8,-16],
  [10,10,12,12,12,10,8,6, 12,12,12,10,8,8,8,6, 6,6,6,4,4,2,0,0, 4,2,6,2,2,2,0,0,
   2,2,4,2,0,-2,-4,-6, -2,0,-2,0,-2,-6,-4,-8, -4,-4,0,2,-2,-4,-6,-6, -6,0,2,0,-2,-4,0,-10],
  [-6,12,14,20,20,14,8,12, -10,12,22,30,36,20,18,4, -12,6,10,34,34,24,14,8, 4,16,18,32,38,28,36,26,
   -10,20,14,32,24,24,28,18, -10,-18,10,4,6,12,8,4, -16,-16,-20,-10,-10,-16,-24,-22, -24,-20,-16,-28,-4,-22,-16,-30],
  [-50,-34,-20,-14,-14,-10,-14,-30, -14,10,14,14,16,26,16,4, 6,16,22,18,20,34,34,8, -8,18,24,28,28,30,24,2,
   -16,0,20,26,28,22,8,-10, -18,-2,12,20,22,16,6,-8, -24,-10,4,12,14,4,-4,-16, -46,-30,-18,-10,-24,-12,-22,-40]];

const KNIGHT_TO: number[][] = [];
const KING_TO: number[][] = [];
/** Rays by direction: 0-3 rook, 4-7 bishop. */
const RAY: number[][][] = [];
for (let i = 0; i < 64; i++) {
  const r = i >> 3;
  const c = i & 7;
  const step = (dr: number, dc: number) => (r + dr >= 0 && r + dr < 8 && c + dc >= 0 && c + dc < 8 ? (r + dr) * 8 + c + dc : -1); // prettier-ignore
  KNIGHT_TO.push([[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]].map(([a, b]) => step(a!, b!)).filter((x) => x >= 0)); // prettier-ignore
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]; // prettier-ignore
  KING_TO.push(dirs.map(([a, b]) => step(a!, b!)).filter((x) => x >= 0));
  RAY.push(
    dirs.map(([a, b]) => {
      const out: number[] = [];
      for (let k = 1; step(a! * k, b! * k) >= 0; k++) out.push(step(a! * k, b! * k));
      return out;
    }),
  );
}
const ROOK = [0, 1, 2, 3];
const BISHOP = [4, 5, 6, 7];
const QUEEN = [0, 1, 2, 3, 4, 5, 6, 7];

// Random keys for the position table (fixed, so every device searches the same way).
let q = 0x2545f491;
const r32 = () => {
  q ^= q << 13;
  q ^= q >>> 17;
  q ^= q << 5;
  return q | 0;
};
const KEY_A = Int32Array.from({ length: 13 * 64 }, r32);
const KEY_B = Int32Array.from({ length: 13 * 64 }, r32);
const CASTLE_A = Int32Array.from({ length: 16 }, r32);
const CASTLE_B = Int32Array.from({ length: 16 }, r32);
const EP_A = Int32Array.from({ length: 65 }, r32);
const EP_B = Int32Array.from({ length: 65 }, r32);
const SIDE_A = r32();
const SIDE_B = r32();
/** Castling rights lost when a piece leaves or lands on a corner or king square. */
const KEEP = new Uint8Array(64).fill(15);
KEEP[63] = 14; // K
KEEP[56] = 13; // Q
KEEP[60] = 12;
KEEP[7] = 11; // k
KEEP[0] = 7; // q
KEEP[4] = 3;

// A move in one number: from, to, promotion piece, and what kind it is.
const EP = 1;
const CASTLE = 2;
const DOUBLE = 3;
const pack = (from: number, to: number, promo = 0, kind = 0) => from | (to << 6) | (promo << 12) | (kind << 15); // prettier-ignore
const fromOf = (m: number) => m & 63;
const toOf = (m: number) => (m >> 6) & 63;
const promoOf = (m: number) => (m >> 12) & 7;

const TT_BITS = 17;
const TT_MASK = (1 << TT_BITS) - 1;

export class ChessEngine {
  b = new Int8Array(64);
  /** 1 White, -1 Black. */
  side = 1;
  private castle = 0;
  private ep = 64;
  private half = 0;
  private king = [0, 0]; // White, Black
  private ka = 0;
  private kb = 0;
  private mg = 0;
  private eg = 0;
  private phase = 0;
  // What a move can't work out when it is taken back.
  private undo: number[] = [];
  private path: number[] = [];
  private ttKey = new Int32Array(TT_MASK + 1);
  private ttMove = new Int32Array(TT_MASK + 1);
  private ttScore = new Int16Array(TT_MASK + 1);
  private ttInfo = new Int16Array(TT_MASK + 1); // depth * 4 + bound
  private killers = new Int32Array(256);
  private hist = new Int32Array(13 * 64);
  nodes = 0;
  private maxNodes = 0;
  private until = 0;
  private out = false;

  load(s: Pick<ChessState, 'board' | 'turn' | 'castling' | 'ep' | 'halfmove'>): this {
    this.b.fill(0);
    this.ka = this.kb = this.mg = this.eg = this.phase = 0;
    s.board.forEach((p, i) => {
      if (!p) return;
      const k = LETTER.indexOf(p.toLowerCase());
      this.put(i, p === p.toLowerCase() ? -k : k);
    });
    this.side = s.turn === 'w' ? 1 : -1;
    if (this.side < 0) this.flipSide();
    this.castle = 0;
    'KQkq'.split('').forEach((c, i) => s.castling.includes(c) && (this.castle |= 1 << i));
    this.ka ^= CASTLE_A[this.castle]!;
    this.kb ^= CASTLE_B[this.castle]!;
    this.ep = s.ep ?? 64;
    this.ka ^= EP_A[this.ep]!;
    this.kb ^= EP_B[this.ep]!;
    this.half = s.halfmove;
    this.undo.length = 0;
    this.path.length = 0;
    return this;
  }
  private flipSide() {
    this.ka ^= SIDE_A;
    this.kb ^= SIDE_B;
  }
  private put(i: number, p: number) {
    this.b[i] = p;
    const k = p < 0 ? -p : p;
    const z = (p + 6) * 64 + i;
    this.ka ^= KEY_A[z]!;
    this.kb ^= KEY_B[z]!;
    if (p > 0) {
      this.mg += VALUE_MG[k]! + MG[k]![i]!;
      this.eg += VALUE_EG[k]! + EG[k]![i]!;
      if (k === 6) this.king[0] = i;
    } else {
      this.mg -= VALUE_MG[k]! + MG[k]![i ^ 56]!;
      this.eg -= VALUE_EG[k]! + EG[k]![i ^ 56]!;
      if (k === 6) this.king[1] = i;
    }
    this.phase += PHASE[k]!;
  }
  private take(i: number) {
    const p = this.b[i]!;
    const k = p < 0 ? -p : p;
    const z = (p + 6) * 64 + i;
    this.ka ^= KEY_A[z]!;
    this.kb ^= KEY_B[z]!;
    if (p > 0) {
      this.mg -= VALUE_MG[k]! + MG[k]![i]!;
      this.eg -= VALUE_EG[k]! + EG[k]![i]!;
    } else {
      this.mg += VALUE_MG[k]! + MG[k]![i ^ 56]!;
      this.eg += VALUE_EG[k]! + EG[k]![i ^ 56]!;
    }
    this.phase -= PHASE[k]!;
    this.b[i] = 0;
  }

  attacked(sq: number, by: number): boolean {
    const b = this.b;
    const c = sq & 7;
    // Pawns of `by` stand one row behind the square they attack.
    const row = sq + (by > 0 ? 8 : -8);
    if (row >= 0 && row < 64) {
      if (c > 0 && b[row - 1] === by) return true;
      if (c < 7 && b[row + 1] === by) return true;
    }
    for (const t of KNIGHT_TO[sq]!) if (b[t] === 2 * by) return true;
    for (const t of KING_TO[sq]!) if (b[t] === 6 * by) return true;
    const rays = RAY[sq]!;
    for (let d = 0; d < 8; d++) {
      for (const t of rays[d]!) {
        const p = b[t]! * by;
        if (p === 0) continue;
        if (p === 5 || p === (d < 4 ? 4 : 3)) return true;
        break;
      }
    }
    return false;
  }
  inCheck(side = this.side): boolean {
    return this.attacked(this.king[side > 0 ? 0 : 1]!, -side);
  }

  /** Every move by the pieces' rules; a move that leaves the king in check is refused by `make`. */
  moves(capturesOnly = false): number[] {
    const out: number[] = [];
    const { b, side } = this;
    for (let i = 0; i < 64; i++) {
      const p = b[i]! * side;
      if (p <= 0) continue;
      if (p === 1) {
        const one = i - 8 * side;
        const last = side > 0 ? one < 8 : one >= 56;
        if (!b[one]) {
          if (last) for (let k = 5; k > 1; k--) (!capturesOnly || k === 5) && out.push(pack(i, one, k));
          else if (!capturesOnly) {
            out.push(pack(i, one));
            const two = one - 8 * side;
            if ((side > 0 ? i >= 48 : i < 16) && !b[two]) out.push(pack(i, two, 0, DOUBLE));
          }
        }
        for (let d = -1; d <= 1; d += 2) {
          const c = (i & 7) + d;
          if (c < 0 || c > 7) continue;
          const t = one + d;
          if (b[t]! * side < 0) {
            if (last) for (let k = 5; k > 1; k--) out.push(pack(i, t, k));
            else out.push(pack(i, t));
          } else if (t === this.ep) out.push(pack(i, t, 0, EP));
        }
      } else if (p === 2 || p === 6) {
        for (const t of (p === 2 ? KNIGHT_TO : KING_TO)[i]!) {
          const x = b[t]! * side;
          if (x < 0 || (x === 0 && !capturesOnly)) out.push(pack(i, t));
        }
        if (p === 6 && !capturesOnly) this.castles(i, out);
      } else {
        const rays = RAY[i]!;
        for (const d of p === 4 ? ROOK : p === 3 ? BISHOP : QUEEN)
          for (const t of rays[d]!) {
            const x = b[t]! * side;
            if (x > 0) break;
            if (x < 0) {
              out.push(pack(i, t));
              break;
            }
            if (!capturesOnly) out.push(pack(i, t));
          }
      }
    }
    return out;
  } // prettier-ignore
  private castles(i: number, out: number[]) {
    const { b, side } = this;
    const home = side > 0 ? 60 : 4;
    const rights = side > 0 ? this.castle : this.castle >> 2;
    if (i !== home || !(rights & 3) || this.attacked(home, -side)) return;
    if (rights & 1 && b[home + 3] === 4 * side && !b[home + 1] && !b[home + 2] && !this.attacked(home + 1, -side))
      out.push(pack(home, home + 2, 0, CASTLE)); // prettier-ignore
    if (rights & 2 && b[home - 4] === 4 * side && !b[home - 1] && !b[home - 2] && !b[home - 3] && !this.attacked(home - 1, -side))
      out.push(pack(home, home - 2, 0, CASTLE)); // prettier-ignore
  }

  /** Plays a move; false (and nothing changed) when it leaves the mover's king in check. */
  make(m: number): boolean {
    const { side } = this;
    const from = fromOf(m);
    const to = toOf(m);
    const kind = m >> 15;
    const p = this.b[from]!;
    const victimAt = kind === EP ? to + 8 * side : to;
    const victim = this.b[victimAt]!;
    this.undo.push(m, victim, this.castle, this.ep, this.half);
    this.path.push(this.ka, this.kb);
    if (victim) this.take(victimAt);
    this.take(from);
    const promo = promoOf(m);
    this.put(to, promo ? promo * side : p);
    if (kind === CASTLE) {
      const right = to > from;
      this.take(right ? from + 3 : from - 4);
      this.put(right ? from + 1 : from - 1, 4 * side);
    }
    this.half = victim || p === side ? 0 : this.half + 1;
    this.ka ^= CASTLE_A[this.castle]! ^ EP_A[this.ep]!;
    this.kb ^= CASTLE_B[this.castle]! ^ EP_B[this.ep]!;
    this.castle &= KEEP[from]! & KEEP[to]!;
    this.ep = kind === DOUBLE ? (from + to) >> 1 : 64;
    this.ka ^= CASTLE_A[this.castle]! ^ EP_A[this.ep]!;
    this.kb ^= CASTLE_B[this.castle]! ^ EP_B[this.ep]!;
    this.side = -side;
    this.flipSide();
    if (this.attacked(this.king[side > 0 ? 0 : 1]!, -side)) {
      this.unmake();
      return false;
    }
    return true;
  }
  unmake() {
    const u = this.undo;
    this.half = u.pop()!;
    this.ep = u.pop()!;
    this.castle = u.pop()!;
    const victim = u.pop()!;
    const m = u.pop()!;
    const side = (this.side = -this.side);
    const from = fromOf(m);
    const to = toOf(m);
    const kind = m >> 15;
    if (kind === CASTLE) {
      const right = to > from;
      this.take(right ? from + 1 : from - 1);
      this.put(right ? from + 3 : from - 4, 4 * side);
    }
    const p = this.b[to]!;
    this.take(to);
    this.put(from, promoOf(m) ? side : p);
    if (victim) this.put(kind === EP ? to + 8 * side : to, victim);
    this.kb = this.path.pop()!;
    this.ka = this.path.pop()!;
  }
  /** Positions reached after `depth` moves: the standard check that every rule is right. */
  perft(depth: number): number {
    if (!depth) return 1;
    let n = 0;
    for (const m of this.moves())
      if (this.make(m)) {
        n += this.perft(depth - 1);
        this.unmake();
      }
    return n;
  }

  /** How good the position is for the side to move, in hundredths of a pawn. */
  evaluate(): number {
    const { b } = this;
    let mg = this.mg;
    let eg = this.eg;
    // Pawns per file (rows of the front and back pawn), then what stands on those files.
    const count = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    let bishops = 0;
    let blackBishops = 0;
    for (let i = 0; i < 64; i++) {
      const p = b[i]!;
      if (p === 1) count[i & 7]!++;
      else if (p === -1) count[8 + (i & 7)]!++;
      else if (p === 3) bishops++;
      else if (p === -3) blackBishops++;
    }
    if (bishops > 1) {
      mg += 25;
      eg += 45;
    }
    if (blackBishops > 1) {
      mg -= 25;
      eg -= 45;
    }
    for (let i = 0; i < 64; i++) {
      const p = b[i]!;
      if (!p) continue;
      const s = p > 0 ? 1 : -1;
      const k = p * s;
      if (k === 6 || k === 2) continue;
      const c = i & 7;
      if (k === 1) {
        const mine = s > 0 ? 0 : 8;
        const theirs = 8 - mine;
        if (count[mine + c]! > 1) {
          mg -= 6 * s;
          eg -= 12 * s;
        }
        if (!(c > 0 && count[mine + c - 1]) && !(c < 7 && count[mine + c + 1])) {
          mg -= 12 * s;
          eg -= 10 * s;
        }
        // Passed: no enemy pawn ahead on this file or the ones beside it.
        if ((c > 0 && count[theirs + c - 1]) || count[theirs + c] || (c < 7 && count[theirs + c + 1])) {
          let free = true;
          for (let r = (i >> 3) - s; free && r > 0 && r < 7; r -= s)
            for (let d = -1; d <= 1; d++)
              if (c + d >= 0 && c + d < 8 && b[r * 8 + c + d] === -s) free = false;
          if (!free) continue;
        }
        const far = s > 0 ? 6 - (i >> 3) : (i >> 3) - 1;
        mg += s * far * far * 2;
        eg += s * (10 + far * far * 5);
      } else if (k === 4) {
        const mine = s > 0 ? 0 : 8;
        if (!count[mine + c]) mg += s * (count[8 - mine + c] ? 12 : 26);
        let reach = 0;
        for (const d of ROOK) for (const t of RAY[i]![d]!) {
          reach++;
          if (b[t]) break;
        }
        mg += s * 2 * (reach - 7);
        eg += s * 4 * (reach - 7);
      } else {
        let reach = 0;
        for (const d of k === 3 ? BISHOP : QUEEN) for (const t of RAY[i]![d]!) {
          reach++;
          if (b[t]) break;
        }
        const w = k === 3 ? 4 : 1;
        mg += s * w * (reach - (k === 3 ? 6 : 13));
        eg += s * (w + 1) * (reach - (k === 3 ? 6 : 13));
      }
    }
    mg += this.shelter(this.king[0]!, 1) - this.shelter(this.king[1]!, -1);
    const ph = Math.min(24, this.phase);
    let v = (mg * ph + eg * (24 - ph)) / 24;
    // Won endings: drive the lone king to the edge and bring your own king closer.
    if (ph <= 8 && Math.abs(eg) > 350) {
      const s = eg > 0 ? 1 : -1;
      const mine = this.king[s > 0 ? 0 : 1]!;
      const lone = this.king[s > 0 ? 1 : 0]!;
      const edge = Math.max(3 - (lone & 7), (lone & 7) - 4) + Math.max(3 - (lone >> 3), (lone >> 3) - 4);
      const gap = Math.abs((lone & 7) - (mine & 7)) + Math.abs((lone >> 3) - (mine >> 3));
      v += s * (edge * 10 + (14 - gap) * 4);
    }
    return Math.round(v * this.side) + 8;
  } // prettier-ignore
  private shelter(k: number, s: number): number {
    const c = k & 7;
    const r = k >> 3;
    if (s > 0 ? r < 6 : r > 1) return 0;
    if (c > 2 && c < 5) return -14;
    let v = 0;
    for (let d = -1; d <= 1; d++) {
      if (c + d < 0 || c + d > 7) continue;
      const one = k - 8 * s + d;
      if (this.b[one] === s) v += 12;
      else if (this.b[one - 8 * s] === s) v += 6;
      else v -= 12;
    }
    return v;
  }

  // ---------------------------------------------------------------- search

  private stop(): boolean {
    if (this.out) return true;
    this.nodes++;
    if (this.nodes >= this.maxNodes || ((this.nodes & 1023) === 0 && Date.now() > this.until))
      this.out = true;
    return this.out;
  }
  /** Best first: the table's move, good captures, then quiet moves that worked before. */
  private order(list: number[], best: number, ply: number): number[] {
    const { b, killers, hist } = this;
    const score = new Array<number>(list.length);
    for (let i = 0; i < list.length; i++) {
      const m = list[i]!;
      const to = toOf(m);
      const p = b[fromOf(m)]!;
      const v = b[to]!;
      score[i] =
        m === best
          ? 1e9
          : v || promoOf(m) || m >> 15 === EP
            ? 1e8 + VALUE_MG[v < 0 ? -v : v]! * 16 + promoOf(m) * 1000 - (p < 0 ? -p : p)
            : m === killers[ply * 2] || m === killers[ply * 2 + 1]
              ? 9e7
              : hist[(p + 6) * 64 + to]!;
    }
    // Insertion sort: lists are short and mostly in order.
    for (let i = 1; i < list.length; i++) {
      const m = list[i]!;
      const x = score[i]!;
      let j = i - 1;
      while (j >= 0 && score[j]! < x) {
        list[j + 1] = list[j]!;
        score[j + 1] = score[j]!;
        j--;
      }
      list[j + 1] = m;
      score[j + 1] = x;
    }
    return list;
  }
  private quiet(alpha: number, beta: number, ply: number): number {
    if (this.stop()) return this.evaluate();
    const stand = this.evaluate();
    if (stand >= beta || ply > 100) return stand;
    if (stand > alpha) alpha = stand;
    let best = stand;
    for (const m of this.order(this.moves(true), 0, ply)) {
      const v = this.b[toOf(m)]!;
      // Even winning this piece for nothing wouldn't be enough.
      if (!promoOf(m) && stand + VALUE_EG[v < 0 ? -v : v || 1]! + 200 < alpha) continue;
      if (!this.make(m)) continue;
      const x = -this.quiet(-beta, -alpha, ply + 1);
      this.unmake();
      if (x > best) best = x;
      if (x > alpha) alpha = x;
      if (alpha >= beta || this.out) break;
    }
    return best;
  }
  private seenBefore(): boolean {
    const p = this.path;
    const oldest = Math.max(0, p.length - this.half * 2);
    for (let i = p.length - 4; i >= oldest; i -= 4)
      if (p[i] === this.ka && p[i + 1] === this.kb) return true;
    return false;
  }
  private search(depth: number, alpha: number, beta: number, ply: number, nul: boolean): number {
    if (this.half >= 100 || this.seenBefore()) return 0;
    const check = this.inCheck();
    if (check && ply < 60) depth++;
    if (depth <= 0) return this.quiet(alpha, beta, ply);
    if (this.stop()) return this.evaluate();
    const pv = beta - alpha > 1;
    const slot = this.ka & TT_MASK;
    let best = 0;
    if (this.ttKey[slot] === this.kb) {
      best = this.ttMove[slot]!;
      const info = this.ttInfo[slot]!;
      if (!pv && info >> 2 >= depth) {
        let x = this.ttScore[slot]!;
        if (x > MATE - 200) x -= ply;
        else if (x < -MATE + 200) x += ply;
        const bound = info & 3;
        if (bound === 0 || (bound === 1 && x >= beta) || (bound === 2 && x <= alpha)) return x;
      }
    }
    const stand = check ? 0 : this.evaluate();
    if (!check && !pv) {
      if (depth <= 3 && stand - 110 * depth >= beta && beta > -MATE + 200) return stand;
      // Passing and still being better means a real move would be better too.
      if (nul && depth >= 3 && stand >= beta && this.hasPieces()) {
        this.pass();
        const x = -this.search(depth - 3 - (depth >> 2), -beta, -beta + 1, ply + 1, false);
        this.unpass();
        if (this.out) return stand;
        if (x >= beta) return x > MATE - 200 ? beta : x;
      }
    }
    const start = alpha;
    let top = -INF;
    let move = 0;
    let n = 0;
    for (const m of this.order(this.moves(), best, ply)) {
      const noisy = this.b[toOf(m)] !== 0 || promoOf(m) > 0;
      const p = this.b[fromOf(m)]!;
      if (!this.make(m)) continue;
      n++;
      if (!noisy && n > 1 && depth <= 2 && !check && !pv && stand + 130 * depth < alpha && top > -MATE + 200 && !this.inCheck()) {
        this.unmake();
        continue;
      }
      let x: number;
      if (n === 1) x = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        const less = depth >= 3 && n > 3 && !noisy && !check ? (n > 10 ? 2 : 1) + (pv ? 0 : depth > 6 ? 1 : 0) : 0;
        x = -this.search(depth - 1 - less, -alpha - 1, -alpha, ply + 1, true);
        if (x > alpha && (less || pv)) x = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      this.unmake();
      if (this.out && n > 1) break;
      if (x > top) {
        top = x;
        move = m;
      }
      if (x > alpha) alpha = x;
      if (alpha >= beta) {
        if (!noisy) {
          if (this.killers[ply * 2] !== m) {
            this.killers[ply * 2 + 1] = this.killers[ply * 2]!;
            this.killers[ply * 2] = m;
          }
          this.hist[(p + 6) * 64 + toOf(m)]! += depth * depth;
        }
        break;
      }
      if (this.out) break;
    }
    if (!n) return check ? -MATE + ply : 0;
    if (!this.out) {
      this.ttKey[slot] = this.kb;
      this.ttMove[slot] = move;
      this.ttScore[slot] = top > MATE - 200 ? top + ply : top < -MATE + 200 ? top - ply : top;
      this.ttInfo[slot] = depth * 4 + (top >= beta ? 1 : top <= start ? 2 : 0);
    }
    return top;
  } // prettier-ignore
  private hasPieces(): boolean {
    for (let i = 0; i < 64; i++) {
      const p = this.b[i]! * this.side;
      if (p > 1 && p < 6) return true;
    }
    return false;
  }
  private pass() {
    this.undo.push(this.ep, this.half);
    this.path.push(this.ka, this.kb);
    this.ka ^= EP_A[this.ep]! ^ EP_A[64]!;
    this.kb ^= EP_B[this.ep]! ^ EP_B[64]!;
    this.ep = 64;
    this.half = 0;
    this.side = -this.side;
    this.flipSide();
  }
  private unpass() {
    this.half = this.undo.pop()!;
    this.ep = this.undo.pop()!;
    this.side = -this.side;
    this.kb = this.path.pop()!;
    this.ka = this.path.pop()!;
  }

  /**
   * Every move with its score (hundredths of a pawn, for the side to move), best first. `exact`
   * scores all of them properly (for levels that don't always pick the best); otherwise only the
   * best move's score is exact.
   */
  think(o: { depth: number; nodes: number; ms: number; exact: boolean; adjust?: (m: number) => number | null }): { move: number; score: number; depth: number }[] {
    this.nodes = 0;
    this.maxNodes = o.nodes;
    this.until = Date.now() + o.ms;
    this.out = false;
    this.killers.fill(0);
    this.hist.fill(0);
    // Every move is worked out afresh, so the same position gets the same answer on any device.
    this.ttKey.fill(0);
    this.ttMove.fill(0);
    this.ttInfo.fill(0);
    let list = this.order(this.moves(), 0, 0).filter((m) => this.make(m) && (this.unmake(), true)).map((move) => ({ move, score: 0, depth: 0 }));
    for (let d = 1; d <= o.depth; d++) {
      const done: typeof list = [];
      let alpha = -INF;
      for (const { move } of list) {
        const fixed = o.adjust?.(move) ?? null;
        let x: number;
        if (fixed !== null) x = fixed;
        else {
          this.make(move);
          if (o.exact || !done.length) x = -this.search(d - 1, -INF, INF, 1, true);
          else {
            x = -this.search(d - 1, -alpha - 1, -alpha, 1, true);
            if (x > alpha && !this.out) x = -this.search(d - 1, -INF, -alpha, 1, true);
          }
          this.unmake();
        }
        if (this.out && d > 1) break;
        if (x > alpha || o.exact) done.push({ move, score: x, depth: d });
        else done.push({ move, score: Math.min(x, alpha - 1), depth: d });
        if (x > alpha) alpha = x;
      }
      if (this.out && d > 1) {
        // An unfinished look still counts when it found something better than the last best move.
        const best = done.reduce<(typeof list)[number] | null>((a, y) => (a && a.score >= y.score ? a : y), null);
        if (best && done[0]!.move === list[0]!.move && best.move !== list[0]!.move)
          list = [best, ...list.filter((y) => y.move !== best.move)];
        break;
      }
      list = done.sort((a, y) => y.score - a.score);
      if (Math.abs(list[0]?.score ?? 0) > MATE - d - 1 || list.length < 2) break;
    }
    return list;
  } // prettier-ignore
}

const toMove = (m: number): ChessMove => ({
  from: fromOf(m),
  to: toOf(m),
  ...(promoOf(m) ? { promotion: LETTER[promoOf(m)] as 'q' } : {}),
});

/** Well-known first moves, so the computer opens like a person and not the same way every time. */
// prettier-ignore
const BOOK = [
  'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7 f1e1 b7b5 a4b3 d7d6 c2c3 e8g8',
  'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3 d7d6 e1g1 e8g8',
  'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8e7 e1g1 e8g8',
  'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4 g8f6 d4c6 b7c6 e4e5 d8e7',
  'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4 d2d4 d6d5 f1d3 f8d6',
  'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6 f1e2 e7e5',
  'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 d7d6 c1g5 e7e6',
  'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 a7a6 f1d3 g8f6 e1g1',
  'e2e4 c7c5 b1c3 b8c6 g2g3 g7g6 f1g2 f8g7 d2d3 d7d6',
  'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 c1g5 f8e7 e4e5 f6d7',
  'e2e4 e7e6 d2d4 d7d5 b1d2 g8f6 e4e5 f6d7 f1d3 c7c5 c2c3 b8c6',
  'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5 e4g3 f5g6 h2h4 h7h6',
  'e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 g1f3 e7e6 f1e2 c6c5',
  'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5 d2d4 g8f6 g1f3 c8f5',
  'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3 e8g8 g1f3 h7h6',
  'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4 a2a4 c8f5 e2e3 e7e6',
  'd2d4 d7d5 c2c4 d5c4 g1f3 g8f6 e2e3 e7e6 f1c4 c7c5 e1g1 a7a6',
  'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8 f1e2 e7e5',
  'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8 f1d3 d7d5 g1f3 c7c5',
  'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3 c8b7 f1g2 f8e7 e1g1 e8g8',
  'd2d4 d7d5 g1f3 g8f6 c1f4 c7c5 e2e3 b8c6 c2c3 e7e6',
  'c2c4 e7e5 b1c3 g8f6 g1f3 b8c6 g2g3 d7d5 c4d5 f6d5',
  'c2c4 c7c5 g1f3 g8f6 b1c3 b8c6 g2g3 g7g6',
  'g1f3 d7d5 g2g3 g8f6 f1g2 e7e6 e1g1 f8e7 d2d3 e8g8',
].map((l) => l.split(' '));
const at = (n: string) => 'abcdefgh'.indexOf(n[0]!) + (8 - Number(n[1])) * 8;
const START = 'rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR';
/** Positions the book knows, with the moves it plays there. */
const PAGES = new Map<string, string[]>();
const page = (board: readonly string[], turn: string) => board.map((p) => p || '.').join('') + turn;
for (const line of BOOK) {
  const b = START.split('').map((c) => (c === '.' ? '' : c));
  line.forEach((m, i) => {
    const k = page(b, i % 2 ? 'b' : 'w');
    const list = PAGES.get(k) ?? [];
    list.push(m);
    PAGES.set(k, list);
    const [f, t] = [at(m), at(m.slice(2))];
    const p = b[f]!;
    if (p.toLowerCase() === 'k' && Math.abs(t - f) === 2) {
      const right = t > f;
      b[right ? f + 1 : f - 1] = b[right ? f + 3 : f - 4]!;
      b[right ? f + 3 : f - 4] = '';
    }
    b[t] = p;
    b[f] = '';
  });
}

interface Strength {
  /** Moves ahead, positions looked at, and how far from the best move it may stray. */
  depth: number;
  nodes: number;
  noise: number;
  /** Chance of just playing any legal move. */
  slip: number;
  book: boolean;
}
export const CHESS_STRENGTH: Record<Difficulty, Strength> = {
  beginner: { depth: 1, nodes: 2_000, noise: 220, slip: 0.35, book: false },
  easy: { depth: 2, nodes: 8_000, noise: 110, slip: 0.14, book: false },
  medium: { depth: 3, nodes: 25_000, noise: 40, slip: 0.03, book: true },
  hard: { depth: 5, nodes: 60_000, noise: 12, slip: 0, book: true },
  expert: { depth: 8, nodes: 150_000, noise: 0, slip: 0, book: true },
  impossible: { depth: 24, nodes: 1_200_000, noise: 0, slip: 0, book: true },
};

let engine: ChessEngine | null = null;
/** The computer's move at a level, or null when there is none. */
export function chessThink(
  s: ChessState,
  level: Difficulty,
  rand: () => number,
  ms: number,
): ChessMove | null {
  const legal = chessLegalMoves(s);
  if (!legal.length) return null;
  const how = CHESS_STRENGTH[level];
  const main = legal.filter((m) => !m.promotion || m.promotion === 'q');
  if (rand() < how.slip) return main[Math.floor(rand() * main.length)]!;
  if (how.book) {
    const known = (PAGES.get(page(s.board, s.turn)) ?? [])
      .map((m) => main.find((x) => x.from === at(m) && x.to === at(m.slice(2))))
      .filter((m) => !!m);
    if (known.length) return known[Math.floor(rand() * known.length)]!;
  }
  engine ??= new ChessEngine();
  engine.load(s);
  // The game's own rules judge the first move: repetition and fifty moves need the whole game.
  const ahead = engine.evaluate();
  const ends = new Map<number, number | null>();
  const adjust = (m: number) => {
    const k = m & 0x7fff;
    if (!ends.has(k)) {
      const n = chessPlay(s, toMove(m));
      const again = !n.result && (n.seen?.[positionKey(n)] ?? 0) > 1; // prettier-ignore
      ends.set(k, n.result ? (n.result.winner ? MATE - 1 : ahead > 60 ? -90 : 0) : again && ahead > 60 ? -60 : null); // prettier-ignore
    }
    return ends.get(k)!;
  };
  const list = engine.think({ depth: how.depth, nodes: how.nodes, ms, exact: how.noise > 0, adjust }); // prettier-ignore
  const top = list[0]!;
  if (!how.noise || top.score > MATE - 200) return toMove(top.move);
  // Weaker levels take any move that looks nearly as good, the better the likelier.
  let best = top;
  let bestV = -Infinity;
  for (const x of list) {
    const v = x.score + (rand() + rand() - 1) * how.noise;
    if (v > bestV) {
      bestV = v;
      best = x;
    }
  }
  return toMove(best.move);
}
