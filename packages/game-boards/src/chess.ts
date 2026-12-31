/**
 * The chess board (docs/games-hub.md → Chess): the same one against the computer, in rooms, in
 * chats, for puzzles and in the phone app. This file holds what every picture shares: whose turn
 * it is, picking and moving pieces, promotion, clocks, captured pieces, the move list, sounds and
 * the end of the game. The picture itself is flat (below) or 3D (three/chess.ts).
 */
import {
  chessColorOf,
  chessFromFen,
  chessLegalMoves,
  chessPuzzle,
  chessSeat,
  chessTimes,
  inCheck,
  squareName,
  type ChessColor,
  type ChessMove,
  type ChessPuzzleState,
  type ChessState,
} from '@sampledge/contracts';
import { chessTheme, pieceSvg, type ChessTheme, type PieceKind } from './chess-pieces.js';
import { Sound, el, reduced, root, type BoardOptions, type BoardView } from './kit.js';
import { getLook, type BoardLook } from './look.js';

export interface ChessBoardState {
  view: Omit<ChessState, 'seen' | 'past' | 'redo'> & { canUndo?: boolean; canRedo?: boolean };
  /** Who sits in seat 0 and 1. */
  names: [string, string];
  /** Your seat (null = watching); `both` moves for either side (two people on one device). */
  seat: number | null;
  both?: boolean;
  /** You may move now. */
  myTurn: boolean;
  over: boolean;
  /** The clock at the moment this was sent, and whether it is running. */
  now: number;
  running: boolean;
  /** The computer is working out its move. */
  thinking?: boolean;
  /** A move to point out. */
  hint?: { from: number; to: number } | null;
  /** Puzzles and chats: no clocks, move list or buttons. */
  bare?: boolean;
  /** Buttons this game has. */
  tools?: { undo?: boolean; hint?: boolean; skip?: boolean };
  /** Words above the board instead of the players (puzzles). */
  note?: { text: string; right: string; tone?: 'good' | 'bad' };
  /** Text colour, where the page doesn't give one (the phone's WebView). */
  ink?: string;
  /** Changes when the last move was refused, so the piece goes back. */
  rev?: number;
}
export interface ChessBoardOptions {
  host: HTMLElement;
  act(action: object): void;
  muted?(): boolean;
  load3d?(): Promise<typeof import('./three/index.js')>;
  /** Always flat, whatever the player picked (small boards in chats). */
  flat?: boolean;
}

/** A piece on the board, followed from move to move so it can slide instead of jump. */
export interface Man {
  id: number;
  letter: string;
  sq: number;
}
export interface ChessScene {
  pieces: readonly Man[];
  /** Taken in this change (they fade out where they stood). */
  gone: readonly Man[];
  sel: number | null;
  targets: readonly { to: number; take: boolean }[];
  last: { from: number; to: number } | null;
  hint: { from: number; to: number } | null;
  check: number | null;
  /** The losing king's square after checkmate. */
  mate: number | null;
  /** The side at the bottom of the picture. */
  bottom: ChessColor;
  /** Where a keyboard player is. */
  cursor: number | null;
}
/** What a picture must do: show the scene, and say which square was pressed or dropped on. */
export interface ChessPicture {
  draw(s: ChessScene, quick: boolean): void;
  resetView?(): void;
  dispose(): void;
}
export interface ChessInput {
  /** May this square's piece be picked up? */
  mine(sq: number): boolean;
  tap(sq: number): void;
  /** A piece picked up and dropped (`to` null = off the board). */
  lift(sq: number): void;
  drop(from: number, to: number | null): void;
}

export const isWhite = (p: string) => p === p.toUpperCase();
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }; // prettier-ignore

/** Follows every piece from one position to the next, whatever changed (a move, castling, undo). */
export function follow(men: readonly Man[], board: readonly string[], next: () => number) {
  const kept: Man[] = [];
  const loose: Man[] = [];
  const open = new Set<number>();
  board.forEach((p, i) => p && open.add(i));
  for (const m of men)
    if (board[m.sq] === m.letter) {
      kept.push(m);
      open.delete(m.sq);
    } else loose.push(m);
  const gap = (a: number, b: number) => Math.abs((a >> 3) - (b >> 3)) + Math.abs((a & 7) - (b & 7));
  const claim = (sq: number, ok: (m: Man) => boolean) => {
    let best = -1;
    loose.forEach((m, i) => {
      if (ok(m) && (best < 0 || gap(m.sq, sq) < gap(loose[best]!.sq, sq))) best = i;
    });
    if (best < 0) return false;
    const [m] = loose.splice(best, 1);
    kept.push({ id: m!.id, letter: board[sq]!, sq });
    open.delete(sq);
    return true;
  };
  for (const sq of [...open]) claim(sq, (m) => m.letter === board[sq]);
  // A pawn that became a queen (or back again, when the move is taken back).
  for (const sq of [...open]) {
    const p = board[sq]!;
    const pawn = isWhite(p) ? 'P' : 'p';
    claim(sq, (m) =>
      p === pawn ? isWhite(m.letter) === isWhite(p) && gap(m.sq, sq) <= 2 : m.letter === pawn && gap(m.sq, sq) <= 2); // prettier-ignore
  }
  for (const sq of open) kept.push({ id: next(), letter: board[sq]!, sq });
  return { pieces: kept, gone: loose };
}

const CSS = `
.gc [hidden]{display:none!important}
.gb.gc{container-type:inline-size;color:inherit}
.gc-in{display:grid;gap:10px;grid-template-columns:minmax(0,1fr);justify-items:center;width:100%}
.gc-main{width:100%;max-width:min(680px,max(300px,calc(100dvh - 250px)));display:flex;flex-direction:column;gap:8px}
.gc.is3d .gc-main{max-width:min(820px,max(320px,calc((100dvh - 250px)*1.22)))}
.gc .gb-stage{aspect-ratio:1;touch-action:none;outline:0}
.gc.is3d .gb-stage{aspect-ratio:11/9}
.gc-side{width:100%;max-width:680px;display:flex;flex-direction:column;gap:8px}
@container (min-width:900px){.gc-in.full{grid-template-columns:minmax(0,1fr) 240px;align-items:stretch}.gc-in.full .gc-side{height:100%}.gc-in.full .gc-moves{flex:1;max-height:none;min-height:160px;flex-direction:column;overflow:hidden auto}}
@container (max-width:560px){.gc.is3d .gb-stage{aspect-ratio:1}.gc .gc-main{max-width:100%}}
#board .gc-main{max-width:680px}
.gc-who{display:flex;align-items:center;gap:8px;min-height:38px;padding:4px 10px;border-radius:12px;background:rgba(100,116,139,.12);font-weight:500;font-size:14px;color:var(--gc-ink,inherit);transition:box-shadow .2s}
.gc-who.on{box-shadow:inset 0 0 0 2px #22c55e}
.gc-dot{width:16px;height:16px;border-radius:50%;border:2px solid #64748b;flex:none}
.gc-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:38%}
.gc-caps{display:flex;flex:1;align-items:center;min-width:0;overflow:hidden;height:24px}
.gc-caps svg{width:22px;height:22px;margin-right:-9px;flex:none}
.gc-caps b{margin-left:14px;font-size:12px;opacity:.75}
.gc-note{font-size:15px;transition:background .2s}
.gc-note[data-tone=good]{background:rgba(34,197,94,.28)}
.gc-note[data-tone=bad]{background:rgba(239,68,68,.25)}
.gc-right{margin-left:auto;white-space:nowrap}
.gc-clock{margin-left:auto;font-variant-numeric:tabular-nums;font-size:19px;font-weight:500;padding:2px 10px;border-radius:9px;background:rgba(15,23,42,.85);color:#fff}
.gc-clock.low{background:#dc2626}
.gc-think{font-weight:500;font-size:12px;opacity:.7;white-space:nowrap}
.gc-flat{position:absolute;inset:0;display:grid;padding:3.4%}
.gc-frame{position:absolute;inset:0}
.gc-grid{position:relative;display:grid;grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(8,1fr);width:100%;height:100%;box-shadow:0 0 0 2px rgba(0,0,0,.35)}
.gc-grid button{position:relative;padding:0;margin:0;border:0;min-width:0;min-height:0;border-radius:0!important;cursor:pointer}
.gc-grid button:focus-visible{outline:3px solid #f59e0b;outline-offset:-3px;z-index:3}
.gc-grid button::after{content:'';position:absolute;inset:0;pointer-events:none}
.gc-grid .last::after{background:rgba(250,204,21,.42)}
.gc-grid .hint::after{background:rgba(56,189,248,.55)}
.gc-grid .sel::after{background:rgba(34,197,94,.55)}
.gc-grid .check::after{background:radial-gradient(circle,rgba(239,68,68,.95) 20%,rgba(239,68,68,.35) 65%,transparent 80%);animation:gc-pulse .8s ease-in-out infinite}
.gc-grid .to::before{content:'';position:absolute;inset:34%;border-radius:50%;background:rgba(15,23,42,.38);z-index:2;pointer-events:none}
.gc-grid .hit::before{content:'';position:absolute;inset:5%;border-radius:50%;border:min(5px,.7vw) solid rgba(220,38,38,.7);z-index:2;pointer-events:none}
.gc-man{position:absolute;left:0;top:0;width:12.5%;height:12.5%;pointer-events:none;transition:transform .24s cubic-bezier(.3,.8,.3,1),opacity .25s;z-index:4;will-change:transform}
.gc-man svg{width:100%;height:100%;display:block;overflow:visible;filter:drop-shadow(0 2px 2px rgba(0,0,0,.35))}
.gc-man.up{transition:none;z-index:9}
.gc-man.up svg{transform:scale(1.18) translateY(-6%)}
.gc-man.gone{opacity:0}
.gc-man svg{transition:transform .12s}
.gc-man.mated svg{transform:rotate(82deg) translateY(12%);transition:transform .7s cubic-bezier(.5,0,.8,.6) .2s}
@keyframes gc-pulse{50%{opacity:.45}}
.gc-coord{position:absolute;font-size:min(13px,2.4cqw);font-weight:500;line-height:1;pointer-events:none}
.gc-pop{position:absolute;inset:0;z-index:12;display:grid;place-items:center;background:rgba(15,23,42,.5)}
.gc-pop>div{display:flex;gap:6px;padding:10px;border-radius:18px;background:#fff;box-shadow:0 16px 50px rgba(0,0,0,.5)}
.gc-pop button{width:min(72px,19cqw);height:min(72px,19cqw);border-radius:14px!important;background:#e2e8f0;padding:4px}
.gc-pop button:hover{background:#c7d2fe}
.gc-pop svg{width:100%;height:100%}
.gc-say{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);z-index:10;padding:10px 26px;border-radius:16px;background:rgba(15,23,42,.82);color:#fff;font-weight:500;font-size:min(34px,7cqw);letter-spacing:.01em;pointer-events:none;white-space:nowrap;animation:gb-pop .35s ease-out}
.gc-tools{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;align-items:center}
.gc-tools button{min-width:42px;height:40px;padding:0 12px;border-radius:12px!important;background:rgba(100,116,139,.16);color:inherit;font-weight:500;font-size:14px!important;display:inline-flex;gap:6px;align-items:center;justify-content:center}
.gc-tools button:hover:not(:disabled){background:rgba(99,102,241,.25)}
.gc-tools button:disabled{opacity:.4;cursor:default}
.gc-tools .gb-gear,.gc-tools .gb-sound{position:static;width:42px;height:40px;background:rgba(100,116,139,.16);color:inherit;opacity:1}
.gc-moves{display:flex;gap:2px 10px;max-height:44px;overflow:auto hidden;padding:8px 10px;border-radius:12px;background:rgba(100,116,139,.12);font-size:14px;font-weight:500;scrollbar-width:thin}
.gc-moves>div{display:flex;gap:6px;white-space:nowrap}
.gc-moves i{font-style:normal;opacity:.55;min-width:22px;text-align:right}
.gc-moves span{min-width:46px;padding:0 5px;border-radius:6px}
.gc-moves .now{background:#6366f1;color:#fff}
.gc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media (prefers-reduced-motion:reduce){.gc-man{transition:none}}
`;

const clockText = (ms: number) => {
  if (ms < 20_000) return `0:${(ms / 1000).toFixed(1).padStart(4, '0')}`;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function chessBoard(o: ChessBoardOptions): BoardView<ChessBoardState> {
  if (!document.getElementById('gc-css')) {
    const st = el('style');
    st.id = 'gc-css';
    st.textContent = CSS;
    document.head.append(st);
  }
  const look = getLook();
  const theme = chessTheme(look.chessBoard);
  const calm = look.calm || reduced();
  const want3d = !o.flat && look.view === '3d' && !!o.load3d;
  const box = root(o.host, 'Chess');
  box.classList.add('gc');
  if (want3d) box.classList.add('is3d');
  const sound = new Sound(o.muted);
  const stage = el('div', 'gb-stage');
  stage.dataset.testid = 'chess-board';
  const who = [el('div', 'gc-who'), el('div', 'gc-who')] as const; // top, bottom
  const main = el('div', 'gc-main');
  main.append(who[0], stage, who[1]);
  const note = el('div', 'gc-who gc-note');
  note.hidden = true;
  main.prepend(note);
  const side = el('div', 'gc-side');
  const tools = el('div', 'gc-tools gb-tools');
  const moves = el('div', 'gc-moves');
  moves.setAttribute('aria-label', 'Moves');
  const live = el('div', 'gc-sr');
  live.setAttribute('aria-live', 'polite');
  const inner = el('div', 'gc-in');
  inner.append(main, side);
  side.append(tools, moves);
  box.append(inner, live);

  let st: ChessBoardState | null = null;
  let got = performance.now();
  let ids = 0;
  let men: Man[] = [];
  let gone: Man[] = [];
  let sel: number | null = null;
  let cursor: number | null = null;
  let turned = false;
  let moved: { from: number; to: number } | null = null; // made here, not back from the game yet
  let picture: ChessPicture | null = null;
  let dead = false;

  const bottom = (): ChessColor => {
    const c = st ? chessColorOf(st.view, st.seat ?? 0) : 'w';
    return turned ? (c === 'w' ? 'b' : 'w') : c;
  };
  const pos = () => st!.view as ChessState;
  const targets = () =>
    st && sel !== null && st.myTurn && !moved ? chessLegalMoves(pos(), sel) : [];
  const mine = (sq: number) => {
    if (!st || !st.myTurn || moved) return false;
    const p = st.view.board[sq];
    return !!p && (isWhite(p) ? 'w' : 'b') === st.view.turn;
  };
  const scene = (): ChessScene => {
    const v = st!.view;
    const king = (c: ChessColor) => v.board.indexOf(c === 'w' ? 'K' : 'k');
    const seen = new Set<number>();
    return {
      pieces: men,
      gone,
      sel,
      targets: targets().flatMap((m) =>
        seen.has(m.to) ? [] : (seen.add(m.to), [{ to: m.to, take: !!v.board[m.to] || (v.board[m.from]!.toLowerCase() === 'p' && m.to === v.ep) }]),
      ), // prettier-ignore
      last: v.last,
      hint: st!.hint ?? null,
      check: inCheck(v) && v.result?.reason !== 'checkmate' ? king(v.turn) : null,
      mate: v.result?.reason === 'checkmate' ? king(v.turn) : null,
      bottom: bottom(),
      cursor,
    };
  };
  const draw = (quick = false) => {
    if (!st || !picture) return;
    picture.draw(scene(), quick || calm);
    gone = [];
  };

  const play = (m: ChessMove) => {
    sel = null;
    moved = { from: m.from, to: m.to };
    // The piece goes there at once; the answer follows from the game itself.
    const b = [...st!.view.board];
    b[m.to] = b[m.from]!;
    b[m.from] = '';
    const f = follow(men, b, () => ++ids);
    men = f.pieces;
    gone = f.gone;
    draw();
    o.act(m);
    // Refused (the turn was over): put it back.
    setTimeout(() => {
      if (!moved || dead) return;
      moved = null;
      const back = follow(men, st!.view.board, () => ++ids);
      men = back.pieces;
      draw();
    }, 4000);
  };
  const go = (from: number, to: number) => {
    const ms = chessLegalMoves(pos(), from).filter((m) => m.to === to);
    if (!ms.length) return false;
    if (!ms.some((m) => m.promotion)) play({ from, to });
    else ask(from, to);
    return true;
  };
  const ask = (from: number, to: number) => {
    const pop = el('div', 'gc-pop');
    const row = el('div');
    row.setAttribute('role', 'dialog');
    row.setAttribute('aria-label', 'Promote to');
    for (const k of ['q', 'r', 'b', 'n'] as const) {
      const b = el('button');
      b.setAttribute('aria-label', `Promote to ${NAME[k]}`);
      b.innerHTML = art(st!.view.turn === 'w' ? k.toUpperCase() : k);
      b.onclick = (e) => {
        e.stopPropagation();
        pop.remove();
        play({ from, to, promotion: k });
      };
      row.append(b);
    }
    pop.append(row);
    pop.onclick = () => {
      pop.remove();
      sel = null;
      draw();
    };
    pop.addEventListener('pointerdown', (e) => e.stopPropagation());
    stage.append(pop);
    (row.firstElementChild as HTMLElement).focus();
  };
  const art = (p: string) => pieceSvg(look.chessPieces, p, theme);

  const input: ChessInput = {
    mine,
    tap(sq) {
      if (!st) return;
      cursor = null;
      if (sel !== null && sel !== sq && st.myTurn && !moved && go(sel, sq)) return;
      sel = mine(sq) && sel !== sq ? sq : null;
      if (sel !== null) sound.play('step');
      draw();
    },
    lift(sq) {
      sel = sq;
      draw();
    },
    drop(from, to) {
      if (to !== null && to !== from && go(from, to)) return;
      if (to !== from) sel = null;
      draw(true);
    },
  };

  const button = (label: string, aria: string, press: () => void) => {
    const b = el('button', '', label);
    // The spoken name starts with the word on the button, so saying what you see works.
    const word = label.replace(/[^a-z]/gi, '');
    b.setAttribute('aria-label', word ? `${word}: ${aria}` : aria);
    b.title = aria;
    b.onclick = press;
    tools.append(b);
    return b;
  };
  const undo = button('↶ Undo', 'Take back your last move', () => o.act({ undo: true }));
  const redo = button('↷ Redo', 'Play it again', () => o.act({ redo: true }));
  const hint = button('💡 Hint', 'Show a good move', () => o.act({ hint: true }));
  const skip = button('⏭ Skip', 'Skip this puzzle (costs a life)', () => o.act({ skip: true }));
  button('⇅', 'Turn the board', () => {
    turned = !turned;
    people();
    draw();
  });
  const eye = button('◎', 'Put the camera back', () => picture?.resetView?.());
  eye.hidden = !want3d;
  if (!o.muted) {
    const b = sound.button();
    if (b) tools.append(b);
  }

  const times = () => {
    if (!st?.view.clock) return null;
    return chessTimes(pos(), st.now + (st.running ? performance.now() - got : 0));
  };
  let tocked = 0;
  const clocks = () => {
    const t = times();
    if (!t || !st) return;
    const c = bottom();
    who.forEach((w, i) => {
      const color = i === 1 ? c : c === 'w' ? 'b' : 'w';
      const left = t[color === 'w' ? 0 : 1];
      const x = w.querySelector<HTMLElement>('.gc-clock');
      if (!x) return;
      x.textContent = clockText(left);
      x.classList.toggle('low', left < 20_000);
      // The last ten seconds of your own time are heard.
      const s = Math.ceil(left / 1000);
      if (st!.running && !st!.over && st!.myTurn && color === st!.view.turn && s <= 10 && s > 0 && s !== tocked) {
        tocked = s;
        sound.play('tock');
      }
    });
  }; // prettier-ignore
  const timer = setInterval(clocks, 100);

  /** The two players: name, what they have taken, whose turn, and the clock. */
  const people = () => {
    if (!st) return;
    const v = st.view;
    const worth = (c: ChessColor) =>
      v.board.reduce((a, p) => a + (p && (isWhite(p) ? 'w' : 'b') === c ? VALUE[p.toLowerCase()]! : 0), 0); // prettier-ignore
    const lead = worth('w') - worth('b');
    who.forEach((w, i) => {
      const c: ChessColor = (i === 1) === (bottom() === 'w') ? 'w' : 'b';
      const dot = el('span', 'gc-dot');
      dot.style.background = c === 'w' ? '#fff' : '#1f2937';
      const caps = el('span', 'gc-caps');
      const taken = [...v.captured[c]].sort((a, b) => VALUE[b.toLowerCase()]! - VALUE[a.toLowerCase()]!); // prettier-ignore
      caps.innerHTML = taken.map(art).join('');
      caps.setAttribute('aria-label', taken.length ? `Took ${taken.map((p) => NAME[p.toLowerCase()]).join(', ')}` : ''); // prettier-ignore
      const more = c === 'w' ? lead : -lead;
      if (more > 0) caps.append(el('b', '', `+${more}`));
      const name = el('span', 'gc-name', st!.names[chessSeat(v, c)]);
      w.replaceChildren(dot, name);
      if (st!.thinking && !st!.over && chessSeat(v, c) === 1) w.append(el('span', 'gc-think', 'Thinking…')); // prettier-ignore
      w.append(caps);
      if (v.clock) w.append(el('span', 'gc-clock'));
      w.classList.toggle('on', !st!.over && v.turn === c);
    });
    clocks();
  };
  const list = () => {
    const h = st!.view.history;
    moves.hidden = !h.length;
    moves.replaceChildren();
    for (let i = 0; i < h.length; i += 2) {
      const row = el('div');
      row.append(el('i', '', `${i / 2 + 1}.`));
      for (const k of [i, i + 1])
        if (h[k]) row.append(el('span', k === h.length - 1 ? 'now' : '', h[k]));
      moves.append(row);
    }
    moves.scrollTo({ left: moves.scrollWidth, top: moves.scrollHeight });
  };
  let words: ReturnType<typeof setTimeout> | 0 = 0;
  const say = (t: string, ms = 1100) => {
    stage.querySelector('.gc-say')?.remove();
    if (words) clearTimeout(words);
    const x = el('div', 'gc-say', t);
    stage.append(x);
    words = setTimeout(() => x.remove(), ms);
  };
  const ending = () => {
    const r = st!.view.result!;
    if (r.reason === 'checkmate') return 'Checkmate!';
    if (r.reason === 'time') return r.winner ? 'Time’s up!' : 'Draw';
    return r.reason === 'stalemate' ? 'Stalemate' : 'Draw';
  };

  const flat = () => {
    picture?.dispose();
    box.classList.remove('is3d');
    eye.hidden = true;
    picture = flatPicture(stage, input, theme, look);
    draw(true);
  };
  if (!want3d) flat();
  else {
    const wait = el('div', 'gb-load', 'Setting up the board…');
    stage.append(wait);
    void o.load3d!()
      .then((t) => {
        wait.remove();
        if (dead) return;
        if (t.webglSupport() !== 'ok') return flat();
        picture = t.chessPicture(stage, input, theme, look, flat);
        draw(true);
      })
      .catch(() => {
        wait.remove();
        if (!dead) flat();
      });
  }

  return {
    set(next) {
      const was = st;
      st = next;
      got = performance.now();
      if (next.ink) box.style.color = next.ink;
      const v = next.view;
      const before = was?.view.history.length ?? -1;
      const n = v.history.length;
      // The same position again (a clock, a name): keep what is picked up.
      const same = was && before === n && was.view.board.every((p, i) => p === v.board[i]);
      const refused = !!moved && was?.rev !== next.rev;
      if (!same || !moved || refused) {
        const f = follow(men, v.board, () => ++ids);
        men = f.pieces;
        if (f.gone.length) gone = f.gone;
        moved = null;
        if (!same) sel = null;
      }
      if (was && !next.myTurn && !next.both) sel = null;
      if (!next.myTurn || !same) stage.querySelector('.gc-pop')?.remove();
      inner.classList.toggle('full', !next.bare);
      side.hidden = !!next.bare && !next.tools;
      moves.style.display = next.bare ? 'none' : '';
      undo.hidden = redo.hidden = !next.tools?.undo;
      undo.disabled = !v.canUndo;
      redo.disabled = !v.canRedo;
      hint.hidden = !next.tools?.hint;
      hint.disabled = !next.myTurn || next.over;
      skip.hidden = !next.tools?.skip;
      note.hidden = !next.note;
      who[0].hidden = who[1].hidden = !!next.note;
      if (next.note) {
        note.replaceChildren(
          el('span', '', next.note.text),
          el('span', 'gc-right', next.note.right),
        );
        note.dataset.tone = next.note.tone ?? '';
      }
      people();
      if (!same) list();
      draw(!was);
      if (!was || same) {
        if (was && !was.view.result && v.result) say(ending(), 2600); // time ran out
        return;
      }
      if (n === before + 1) {
        const san = v.history[n - 1]!;
        const by = v.turn === 'w' ? 'Black' : 'White';
        live.textContent = `${by} played ${san}${v.result ? `. ${ending()}` : ''}`;
        if (v.result) {
          say(ending(), 2600);
          const c = next.seat === null ? null : chessColorOf(v, next.seat);
          sound.play(v.result.winner ? (next.both || v.result.winner === c ? 'home' : 'lost') : 'wave'); // prettier-ignore
        } else if (san.endsWith('+')) {
          say('Check!');
          sound.play('check');
        } else sound.play(san.startsWith('O') ? 'castle' : san.includes('x') ? 'take' : 'place');
      } else sound.play('place');
    },
    key(key, down) {
      if (!st || o.flat) return false;
      const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[key]; // prettier-ignore
      if (!step && key !== 'Enter' && key !== ' ') return false;
      if (stage.querySelector('.gc-pop')) return false;
      if ((key === 'Enter' || key === ' ') && cursor === null) return false;
      if (!down) return true;
      if (step) {
        const s = bottom() === 'w' ? 1 : -1;
        cursor ??= bottom() === 'w' ? 52 : 12;
        const r = Math.min(7, Math.max(0, (cursor >> 3) + step[0]! * s));
        const c = Math.min(7, Math.max(0, (cursor & 7) + step[1]! * s));
        cursor = r * 8 + c;
        const p = st.view.board[cursor];
        live.textContent = `${squareName(cursor)}${p ? ` ${isWhite(p) ? 'white' : 'black'} ${NAME[p.toLowerCase()]}` : ''}`;
        draw();
      } else {
        const at = cursor!;
        input.tap(at);
        cursor = at;
        draw();
      }
      return true;
    },
    dispose() {
      dead = true;
      clearInterval(timer);
      if (words) clearTimeout(words);
      picture?.dispose();
      sound.close();
      box.remove();
    },
  };
}

// ---------------------------------------------------------------- the flat board

function flatPicture(
  stage: HTMLElement,
  input: ChessInput,
  theme: ChessTheme,
  look: BoardLook,
): ChessPicture {
  const wrap = el('div', 'gc-flat');
  wrap.style.background = `linear-gradient(135deg, color-mix(in srgb, ${theme.frame} 82%, #fff), ${theme.frame})`;
  const grid = el('div', 'gc-grid');
  wrap.append(grid);
  stage.prepend(wrap);
  const squares: HTMLButtonElement[] = [];
  const marks: HTMLElement[] = [];
  const grain = (i: number, dark: boolean) => {
    const c = dark ? theme.dark : theme.light;
    if (theme.stuff === 'wood') return `repeating-linear-gradient(${88 + ((i * 7) % 5)}deg, transparent 0 ${3 + (i % 3)}px, rgba(60,25,5,.07) ${4 + (i % 3)}px ${6 + (i % 4)}px), ${c}`; // prettier-ignore
    if (theme.stuff === 'marble') return `linear-gradient(${(i * 47) % 180}deg, transparent 42%, rgba(255,255,255,.22) 49%, transparent 56%), radial-gradient(circle at ${(i * 37) % 100}% ${(i * 61) % 100}%, rgba(0,0,0,.07), transparent 60%), ${c}`; // prettier-ignore
    if (theme.stuff === 'glow') return `linear-gradient(160deg, rgba(255,255,255,.08), transparent 60%), ${c}`; // prettier-ignore
    return c;
  };
  for (let i = 0; i < 64; i++) {
    const b = el('button');
    b.tabIndex = -1;
    b.style.background = grain(i, ((i >> 3) + (i & 7)) % 2 === 1);
    squares.push(b);
    grid.append(b);
  }
  const men = new Map<number, HTMLElement>();
  let bottom: ChessColor = 'w';
  const place = (sq: number) => {
    const k = bottom === 'w' ? sq : 63 - sq;
    return `translate(${(k & 7) * 100}%, ${(k >> 3) * 100}%)`;
  };
  const coords = () => {
    for (const m of marks.splice(0)) m.remove();
    for (let k = 0; k < 8; k++) {
      const file = el('span', 'gc-coord', 'abcdefgh'[bottom === 'w' ? k : 7 - k]);
      file.style.cssText = `left:${3.4 + (k + 0.5) * 11.65}%;bottom:.55%;transform:translateX(-50%);color:${theme.ink}`;
      const rank = el('span', 'gc-coord', String(bottom === 'w' ? 8 - k : k + 1));
      rank.style.cssText = `left:1.1%;top:${3.4 + (k + 0.5) * 11.65}%;transform:translateY(-50%);color:${theme.ink}`;
      marks.push(file, rank);
      wrap.append(file, rank);
    }
  };
  coords();

  const at = (e: PointerEvent): number | null => {
    const r = grid.getBoundingClientRect();
    const c = Math.floor(((e.clientX - r.left) / r.width) * 8);
    const w = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (c < 0 || c > 7 || w < 0 || w > 7) return null;
    return bottom === 'w' ? w * 8 + c : 63 - (w * 8 + c);
  };
  let now: ChessScene | null = null;
  let drag: { sq: number; x: number; y: number; on: boolean; man: HTMLElement | null } | null =
    null;
  const down = (e: PointerEvent) => {
    if (e.button) return;
    const sq = at(e);
    if (sq === null) return;
    const man = now?.pieces.find((m) => m.sq === sq);
    drag = { sq, x: e.clientX, y: e.clientY, on: false, man: (man && men.get(man.id)) || null };
    try {
      grid.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone
    }
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    if (!drag.on) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6 || !drag.man || !input.mine(drag.sq)) return; // prettier-ignore
      drag.on = true;
      drag.man.classList.add('up');
      input.lift(drag.sq);
    }
    const r = grid.getBoundingClientRect();
    drag.man!.style.transform = `translate(${e.clientX - r.left - r.width / 16}px, ${e.clientY - r.top - r.height / 16}px)`;
  };
  const up = (e: PointerEvent) => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (!d.on) {
      if (e.type === 'pointerup' && at(e) === d.sq) input.tap(d.sq);
      return;
    }
    d.man!.classList.remove('up');
    input.drop(d.sq, e.type === 'pointerup' ? at(e) : null);
  };
  grid.addEventListener('pointerdown', down);
  grid.addEventListener('pointermove', move);
  grid.addEventListener('pointerup', up);
  grid.addEventListener('pointercancel', up);
  // Screen readers and switches press the buttons themselves.
  squares.forEach((b, k) =>
    b.addEventListener('click', (e) => {
      if (e.detail === 0) input.tap(bottom === 'w' ? k : 63 - k);
    }),
  );

  return {
    draw(s, quick) {
      now = s;
      if (s.bottom !== bottom) {
        bottom = s.bottom;
        coords();
      }
      const left = new Set(men.keys());
      for (const m of s.pieces) {
        let x = men.get(m.id);
        if (!x) {
          x = el('div', 'gc-man');
          men.set(m.id, x);
          grid.append(x);
        }
        left.delete(m.id);
        if (x.dataset.p !== m.letter) {
          x.dataset.p = m.letter;
          x.innerHTML = pieceSvg(look.chessPieces, m.letter, theme);
        }
        if (drag?.on && drag.man === x) continue;
        x.style.transition = quick ? 'none' : '';
        x.style.transform = place(m.sq);
        x.classList.toggle('mated', s.mate === m.sq);
      }
      for (const id of left) {
        const x = men.get(id)!;
        men.delete(id);
        x.classList.add('gone');
        setTimeout(() => x.remove(), 260);
      }
      const to = new Map(s.targets.map((t) => [t.to, t.take]));
      const letters = new Map(s.pieces.map((m) => [m.sq, m.letter]));
      squares.forEach((b, k) => {
        const sq = bottom === 'w' ? k : 63 - k;
        const p = letters.get(sq);
        const cls = [
          s.last && (s.last.from === sq || s.last.to === sq) && 'last',
          s.hint && (s.hint.from === sq || s.hint.to === sq) && 'hint',
          (s.sel === sq || s.cursor === sq) && 'sel',
          (s.check === sq || s.mate === sq) && 'check',
          to.has(sq) && (to.get(sq) ? 'hit' : 'to'),
        ].filter(Boolean).join(' '); // prettier-ignore
        if (b.className !== cls) b.className = cls;
        const name = `${squareName(sq)}${p ? ` ${isWhite(p) ? 'white' : 'black'} ${NAME[p.toLowerCase()]}` : ''}`; // prettier-ignore
        if (b.getAttribute('aria-label') !== name) b.setAttribute('aria-label', name);
      });
    },
    dispose: () => wrap.remove(),
  };
}
export type { PieceKind };

// ---------------------------------------------------------------- puzzles

/** Chess puzzles on the same board: a run of positions to solve, one after another. */
export function chessPuzzleBoard(o: BoardOptions): BoardView<ChessPuzzleState> {
  const view = chessBoard({ host: o.host, act: (a) => !o.locked() && o.act(a), muted: o.muted, load3d: o.load3d }); // prettier-ignore
  const sound = new Sound(o.muted);
  let was: ChessPuzzleState | null = null;
  let next: ReturnType<typeof setTimeout> | 0 = 0;
  let shown = -1;
  return {
    set(s) {
      const g = s.g;
      const me: ChessColor = chessFromFen(chessPuzzle(...s.run[s.at]!).fen).turn;
      const mates = s.run[s.at]![0];
      const left = mates - s.made;
      const side = me === 'w' ? 'White' : 'Black';
      const text =
        s.said === 'solved'
          ? 'Solved!'
          : s.said === 'wrong' && was?.lives !== s.lives
            ? 'Not that one. Try again'
            : `${side} to move. Mate in ${left}`;
      view.set({
        view: { ...g, white: me === 'w' ? 0 : 1 },
        names: ['You', 'Computer'],
        seat: 0,
        myTurn: g.turn === me && !g.result && !s.over,
        over: s.over,
        now: 0,
        running: false,
        hint: s.hint,
        rev: s.lives,
        bare: true,
        tools: { hint: true, skip: true },
        note: {
          text,
          right: `${s.at + 1}/${s.run.length}  ${'❤️'.repeat(Math.max(0, s.lives))}  ⭐ ${s.score}`,
          tone: s.said === 'solved' ? 'good' : text.startsWith('Not') ? 'bad' : undefined,
        },
      });
      if (was && was.lives > s.lives) sound.play('slip');
      if (s.said === 'solved' && !next && shown !== s.at) {
        shown = s.at;
        // Time to see the mate before the next position.
        next = setTimeout(() => {
          next = 0;
          o.act({ next: true });
        }, 1900);
      }
      was = s;
    },
    key: (k, down) => view.key(k, down),
    dispose() {
      if (next) clearTimeout(next);
      sound.close();
      view.dispose();
    },
  };
}
