import {
  CANVAS_RULES,
  WEBGL_RULES,
  chessThink,
  seededRandom,
  type ChessState,
  type Difficulty,
  type LiveGameId,
  type LiveSnap,
  type Scene,
  type SoloRules,
  type WebglGameId,
} from '@sampledge/contracts';
import {
  mountBoard,
  mountChess,
  mountExhibit,
  mountLive,
  mountLudo,
  mountTable,
  type BoardView,
  type ChessBoardState,
  type Exhibit,
  type ExhibitView,
  type GlobeMap,
  type LiveBoardView,
  type LudoBoardState,
  type TableView,
} from './index.js';
import { mountRun } from './runs.js';
import { getLook, onLook, setLook, type BoardLook } from './look.js';
import type { BoardOptions } from './kit.js';

/**
 * A board inside the phone app's WebView. The board makes its moves here, on its own clock, so
 * nothing waits for the bridge: every move is applied at once and posted to the app with its
 * time, and the app adds the same move to its log.
 *
 * App → board: `look` (3D or 2D, quality… as kept in the app), `init` (rules, position, play time,
 * locked), `clock` (paused, counting down, resumed), `ludo` (a new Ludo position), `chess` (a new
 * chess position), `think` (work out a chess move), `table` (a scene to show in 3D), `map` (the
 * countries, once), `live` and `snap` (a live game, and where everything is in it) and `exhibit` (a question's picture in 3D), `zoom`. Board → app: `ready`, `act`,
 * `size`, `thought`, `look` (changed on the board), `shows` (what the 3D table shows), `failed` (no
 * 3D here), `pick`, `drop`, `hold` (a finger drags in the picture).
 */
type In =
  | { type: 'init'; rules: string; state: unknown; elapsed: number; locked: boolean }
  | { type: 'clock'; elapsed: number; locked: boolean }
  | { type: 'ludo'; state: LudoBoardState }
  | { type: 'chess'; state: ChessBoardState; flat?: boolean }
  | { type: 'look'; look: Partial<BoardLook> }
  | { type: 'table'; game: string; scene: Scene; disabled: boolean }
  | { type: 'map'; map: GlobeMap }
  | { type: 'exhibit'; show: Exhibit; ratio?: number; maxHeight?: number }
  | { type: 'live'; game: LiveGameId; seat: 0 | 1; names: [string, string]; practice?: Difficulty; maxHeight?: number } // prettier-ignore
  | { type: 'snap'; snap: LiveSnap }
  | { type: 'zoom'; k: number }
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
  let table: TableView | null = null;
  let exhibit: ExhibitView | null = null;
  let live: LiveBoardView | null = null;
  let map: GlobeMap | null = null;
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
        const run = m.rules in WEBGL_RULES;
        rules = (run ? WEBGL_RULES[m.rules as WebglGameId] : CANVAS_RULES[m.rules]) as SoloRules;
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
        const options = { load3d, host, now, act, ended: () => act({ tick: true }), locked: () => locked }; // prettier-ignore
        view = run ? mountRun(m.rules as WebglGameId, options) : mountBoard(m.rules, options);
        view.set(state);
      } else if (m.type === 'clock') clock(m.elapsed, m.locked);
      else if (m.type === 'ludo') {
        ludo ??= mountLudo(host, load3d, (move) => send({ type: 'act', action: move }));
        ludo.set(m.state);
      } else if (m.type === 'look') {
        if (JSON.stringify({ ...getLook(), ...m.look }) !== JSON.stringify(getLook()))
          setLook(m.look);
      } else if (m.type === 'table') {
        table ??= mountTable({ host, game: m.game, load3d: load3d!, act: (action) => send({ type: 'act', action }), shows: (parts) => send({ type: 'shows', parts }), failed: () => send({ type: 'failed' }) }); // prettier-ignore
        table.set(m.scene, m.disabled);
      } else if (m.type === 'live') {
        live?.dispose();
        // A finger on the board plays; it doesn't move the page.
        host.onpointerdown = () => send({ type: 'hold', on: true });
        host.onpointerup = host.onpointercancel = () => send({ type: 'hold', on: false });
        live = mountLive({
          host,
          game: m.game,
          seat: m.seat,
          names: m.names,
          maxHeight: m.maxHeight,
          ...(m.practice
            ? { practice: { level: m.practice, over: (won) => send({ type: 'over', won }) } }
            : { send: (action) => send({ type: 'act', action }) }),
        });
      } else if (m.type === 'snap') live?.snap(m.snap);
      else if (m.type === 'map') map = m.map;
      else if (m.type === 'zoom') {
        if (m.k) exhibit?.zoom(m.k);
        else exhibit?.home();
      } else if (m.type === 'exhibit') {
        exhibit ??= mountExhibit({ host, load3d: load3d!, ratio: m.ratio, maxHeight: m.maxHeight, failed: () => send({ type: 'failed' }), pick: (id) => send({ type: 'pick', id }), drop: (i, x, y, travel) => send({ type: 'drop', i, x, y, travel }), hold: (on) => send({ type: 'hold', on }) }); // prettier-ignore
        // The countries are big: they come once, not with every question.
        exhibit.set(m.show.kind === 'globe' && map ? { ...m.show, map } : m.show);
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
  onLook(() => send({ type: 'look', look: getLook() }));
  send({ type: 'ready' });
}
