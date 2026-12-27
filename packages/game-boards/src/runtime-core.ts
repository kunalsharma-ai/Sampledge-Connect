import {
  CANVAS_RULES,
  chessThink,
  seededRandom,
  type ChessState,
  type Difficulty,
  type SoloRules,
} from '@sampledge/contracts';
import {
  ludoBoard,
  mountBoard,
  mountChess,
  type BoardView,
  type ChessBoardState,
  type LudoBoardState,
} from './index.js';
import type { BoardOptions } from './kit.js';

/**
 * A board inside the phone app's WebView. The board makes its moves here, on its own clock, so
 * nothing waits for the bridge: every move is applied at once and posted to the app with its
 * time, and the app adds the same move to its log.
 *
 * App → board: `init` (rules, position, play time, locked), `clock` (paused, counting down,
 * resumed), `ludo` (a new Ludo position), `chess` (a new chess position), `think` (work out a chess move). Board → app: `ready`, `act`, `size`,
 * `thought`.
 */
type In =
  | { type: 'init'; rules: string; state: unknown; elapsed: number; locked: boolean }
  | { type: 'clock'; elapsed: number; locked: boolean }
  | { type: 'ludo'; state: LudoBoardState }
  | { type: 'chess'; state: ChessBoardState; flat?: boolean }
  | { type: 'think'; key: string; g: ChessState; level: Difficulty; seed: number; ms: number };
interface Bridge {
  ReactNativeWebView?: { postMessage(s: string): void };
  __board?: { receive(m: In): void };
}
export function runBoards(load3d?: BoardOptions['load3d']) {
  const bridge = window as unknown as Bridge;
  const send = (m: object) => bridge.ReactNativeWebView?.postMessage(JSON.stringify(m));

  const host = document.getElementById('board')!;
  let view: BoardView | null = null;
  let ludo: BoardView<LudoBoardState> | null = null;
  let chess: BoardView<ChessBoardState> | null = null;
  let rules: SoloRules | null = null;
  let state: unknown = null;
  let base = 0;
  let since = 0;
  let locked = true;
  const now = () => base + (locked ? 0 : performance.now() - since);
  const clock = (elapsed: number, lock: boolean) => {
    // Unlocked while running: keep this clock (the app's is the same one, minus the bridge).
    if (!lock && !locked) return;
    base = lock && !locked ? now() : Math.max(elapsed, base);
    since = performance.now();
    locked = lock;
  };
  bridge.__board = {
    receive(m) {
      if (m.type === 'init') {
        view?.dispose();
        rules = CANVAS_RULES[m.rules]!;
        state = m.state;
        base = m.elapsed;
        since = performance.now();
        locked = m.locked;
        const act = (a: object) => {
          const move = { ...a, t: Math.round(now()) };
          try {
            state = rules!.apply(state, move);
          } catch {
            return; // not a move any more (the run just ended)
          }
          view?.set(state);
          send({ type: 'act', action: move });
        };
        view = mountBoard(m.rules, { load3d, host, now, act, ended: () => act({ tick: true }), locked: () => locked }); // prettier-ignore
        view.set(state);
      } else if (m.type === 'clock') clock(m.elapsed, m.locked);
      else if (m.type === 'ludo') {
        ludo ??= ludoBoard({ host, act: (move) => send({ type: 'act', action: move }) });
        ludo.set(m.state);
      } else if (m.type === 'chess') {
        chess ??= mountChess({ host, load3d, flat: m.flat, act: (move) => send({ type: 'act', action: move }) }); // prettier-ignore
        chess.set(m.state);
      } else if (m.type === 'think') {
        // The WebView runs this many times faster than the app's own engine. First let the
        // piece just moved finish its slide.
        setTimeout(() => {
          const move = chessThink(m.g, m.level, seededRandom(m.seed), m.ms);
          send({ type: 'thought', key: m.key, move });
        }, 420);
      }
    },
  };
  new ResizeObserver(() => send({ type: 'size', height: Math.ceil(host.getBoundingClientRect().height) })).observe(host); // prettier-ignore
  send({ type: 'ready' });
}
