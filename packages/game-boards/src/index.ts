import { CENTER_IDS, RACE_IDS, type CenterGameId } from '@sampledge/contracts';
import { bouncePainter, stormPainter, templePainter, voyagePainter } from './action.js';
import { bagPainter, bowlPainter, cuePainter, golfPainter, hoopPainter, rallyPainter } from './sports.js'; // prettier-ignore
import { centerPainters } from './center.js';
import { tilesPainter } from './tiles.js';
import { racingPainter } from './racing.js';
import { PAINTS } from './road-view.js';
import {
  coinQuestPainter,
  festiveCatchPainter,
  hopHomePainter,
  skyGliderPainter,
  treasureDivePainter,
} from './adventure.js';
import {
  chessBoard,
  chessPuzzleBoard,
  type ChessBoardOptions,
  type ChessBoardState,
} from './chess.js';
import { CHESS_THEMES, PIECE_SETS } from './chess-pieces.js';
import { el, type BoardOptions, type BoardView } from './kit.js';
import { getLook, onLook, setLook, type BoardLook } from './look.js';
import { realtimeBoard } from './realtime.js';
import { salonRushBoard, snipStudioBoard, styleMatchBoard } from './style.js';

export type { BoardOptions, BoardView } from './kit.js';
export { Sound } from './kit.js';
export { mountLive, type LiveBoardOptions, type LiveBoardView } from './live.js';
export * from './look.js';
export { mountTable, type SceneParts, type TableOptions, type TableView } from './table.js';
export {
  mountExhibit,
  type Exhibit,
  type ExhibitOptions,
  type ExhibitView,
  type GlobeMap,
} from './exhibit.js';
export {
  ludoBoard,
  ludoChanges,
  ludoPath,
  ludoSpot,
  mountLudo,
  LUDO_HUES,
  type LudoBoardState,
} from './ludo.js';

export { CHESS_THEMES, PIECE_SETS, chessTheme, pieceSvg } from './chess-pieces.js';
export type { ChessBoardOptions, ChessBoardState } from './chess.js';

/** The chess board, with its look panel. Small boards in chats are always flat and have none. */
export function mountChess(o: ChessBoardOptions): BoardView<ChessBoardState> {
  if (o.flat) return chessBoard(o);
  return withLook(
    o,
    !!o.load3d,
    () => chessBoard(o) as BoardView,
    true,
  ) as BoardView<ChessBoardState>;
}

/** Puts a game's board in `host` (docs/games-adventure.md). `rules` is the solo rules id. */
export function mountBoard(rules: string, o: BoardOptions): BoardView {
  const id = rules.split('/')[0];
  // These are drawn flat only, so they have no 3D switch.
  const flat = (CENTER_IDS as readonly string[]).includes(id!);
  const board = (): BoardView<never> => {
    if (flat)
      return realtimeBoard(rules, o, { ...centerPainters[id as CenterGameId](), tools: true });
    switch (id) {
      case 'coinquest':
        return realtimeBoard(rules, o, coinQuestPainter());
      case 'skyglider':
        return realtimeBoard(rules, o, skyGliderPainter());
      case 'festivecatch':
        return realtimeBoard(rules, o, festiveCatchPainter());
      case 'treasuredive':
        return realtimeBoard(rules, o, treasureDivePainter());
      case 'hophome':
        return realtimeBoard(rules, o, hopHomePainter());
      case 'chesspuzzles':
        return chessPuzzleBoard(o);
      case 'snipstudio':
        return snipStudioBoard(o);
      case 'stylematch':
        return styleMatchBoard(o);
      case 'salonrush':
        return salonRushBoard(o);
      case 'cityrace':
      case 'formula':
      case 'highwayrush':
      case 'motorush':
      case 'driftpass':
      case 'dunerally':
      case 'timetrial':
        return realtimeBoard(rules, o, racingPainter('Racing'));
      case 'templedash':
        return realtimeBoard(rules, o, templePainter);
      case 'starvoyager':
        return realtimeBoard(rules, o, voyagePainter);
      case 'skybounce':
        return realtimeBoard(rules, o, bouncePainter);
      case 'stormsurvivor':
        return realtimeBoard(rules, o, stormPainter);
      case 'pool':
      case 'carrom':
        return realtimeBoard(rules, o, cuePainter(id));
      case 'minigolf':
        return realtimeBoard(rules, o, golfPainter);
      case 'bowling':
        return realtimeBoard(rules, o, bowlPainter);
      case 'hoops':
        return realtimeBoard(rules, o, hoopPainter);
      case 'bullseye':
        return realtimeBoard(rules, o, bagPainter);
      case 'pingpong':
      case 'badminton':
        return realtimeBoard(rules, o, rallyPainter(id));
      case 'mahjong':
        return realtimeBoard(rules, o, tilesPainter());
      default:
        throw new Error(`No board for ${rules}`);
    }
  };
  return withLook(
    o,
    !!o.load3d && !flat,
    board as () => BoardView,
    id === 'chesspuzzles',
    (RACE_IDS as readonly string[]).includes(id!),
  );
}

/** Adds the look and sound panel, and opens the board again when the picture changes. */
export function withLook(
  o: { host: HTMLElement },
  has3d: boolean,
  open: () => BoardView,
  chess = false,
  racing = false,
): BoardView {
  let state: unknown;
  let had = false;
  let view = open();
  let shown = false;
  const key = () => {
    const l = getLook();
    return `${l.view}.${l.quality}.${l.calm}${racing ? `.${l.paint}` : ''}${chess ? `.${l.chessBoard}.${l.chessPieces}` : ''}`;
  };
  let was = key();
  const dress = () => {
    const stage = o.host.querySelector('.gb-stage, .gb-room');
    if (!stage) return;
    const gear = el('button', 'gb-gear', '⚙');
    gear.setAttribute('aria-label', 'Look and sound');
    gear.setAttribute('aria-expanded', String(shown));
    gear.onclick = () => {
      shown = !shown;
      gear.setAttribute('aria-expanded', String(shown));
      stage.querySelector('.gb-panel')?.remove();
      if (shown) stage.append(panel());
    };
    (o.host.querySelector('.gb-tools') ?? stage).append(gear);
    if (shown) stage.append(panel());
  };
  const panel = () => {
    const box = el('div', 'gb-panel');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Look and sound');
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    const pick = <T>(title: string, now: T, options: [T, string][], set: (v: T) => void) => {
      const seg = el('div', 'gb-seg');
      for (const [v, name] of options) {
        const b = el('button', '', name);
        b.setAttribute('aria-pressed', String(v === now));
        b.onclick = () => {
          for (const x of seg.children) x.setAttribute('aria-pressed', String(x === b));
          set(v);
        };
        seg.append(b);
      }
      box.append(el('h3', '', title), seg);
    };
    const l = getLook();
    if (has3d) {
      pick<BoardLook['view']>('Picture', l.view, [['3d', '3D'], ['2d', '2D']], (v) => setLook({ view: v })); // prettier-ignore
      if (l.view === '3d')
        pick<BoardLook['quality']>('3D quality', l.quality, [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Med'], ['high', 'High']], (v) => setLook({ quality: v })); // prettier-ignore
    }
    if (chess) {
      pick('Pieces', l.chessPieces, PIECE_SETS.map((x) => [x.id, x.title]), (v) => setLook({ chessPieces: v })); // prettier-ignore
      const row = el('div', 'gb-swatches');
      for (const t of CHESS_THEMES) {
        const b = el('button');
        b.title = t.title;
        b.setAttribute('aria-label', `${t.title} board`);
        b.setAttribute('aria-pressed', String(t.id === l.chessBoard));
        b.style.background = `conic-gradient(${t.dark} 25%, ${t.light} 0 50%, ${t.dark} 0 75%, ${t.light} 0)`;
        b.onclick = () => setLook({ chessBoard: t.id });
        row.append(b);
      }
      box.append(el('h3', '', 'Board'), row);
    } else if (racing) {
      const row = el('div', 'gb-swatches');
      PAINTS.forEach((color, i) => {
        const b = el('button');
        b.setAttribute('aria-label', `Paint ${i + 1}`);
        b.setAttribute('aria-pressed', String(i === l.paint));
        b.style.background = color;
        b.onclick = () => setLook({ paint: i });
        row.append(b);
      });
      box.append(el('h3', '', 'Your paint'), row);
    }
    if (!chess) pick('Music', l.music, [[true, 'On'], [false, 'Off']], (v) => setLook({ music: v })); // prettier-ignore
    pick('Movement', l.calm, [[false, 'Full'], [true, 'Less']], (v) => setLook({ calm: v })); // prettier-ignore
    return box;
  };
  dress();
  const off = onLook(() => {
    if (key() === was) return;
    was = key();
    view.dispose();
    view = open();
    dress();
    if (had) view.set(state);
  });
  return {
    set(s) {
      state = s;
      had = true;
      view.set(s);
    },
    key: (k, down) => view.key(k, down),
    dispose() {
      off();
      view.dispose();
    },
  };
}
