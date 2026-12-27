import {
  coinQuestPainter,
  festiveCatchPainter,
  hopHomePainter,
  skyGliderPainter,
  treasureDivePainter,
} from './adventure.js';
import { el, type BoardOptions, type BoardView } from './kit.js';
import { GAMES_WITH_3D, getLook, onLook, setLook, type BoardLook } from './look.js';
import { realtimeBoard } from './realtime.js';
import { salonRushBoard, snipStudioBoard, styleMatchBoard } from './style.js';

export type { BoardOptions, BoardView } from './kit.js';
export { Sound } from './kit.js';
export * from './look.js';
export {
  ludoBoard,
  ludoChanges,
  ludoPath,
  ludoSpot,
  LUDO_HUES,
  type LudoBoardState,
} from './ludo.js';

/** Puts a game's board in `host` (docs/games-adventure.md). `rules` is the solo rules id. */
export function mountBoard(rules: string, o: BoardOptions): BoardView {
  const id = rules.split('/')[0];
  const board = (): BoardView<never> => {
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
      case 'snipstudio':
        return snipStudioBoard(o);
      case 'stylematch':
        return styleMatchBoard(o);
      case 'salonrush':
        return salonRushBoard(o);
      default:
        throw new Error(`No board for ${rules}`);
    }
  };
  return withLook(o, GAMES_WITH_3D.includes(id!) && !!o.load3d, board as () => BoardView);
}

/** Adds the look and sound panel, and opens the board again when the picture changes. */
function withLook(o: BoardOptions, has3d: boolean, open: () => BoardView): BoardView {
  let state: unknown;
  let had = false;
  let view = open();
  let shown = false;
  const key = () => `${getLook().view}.${getLook().quality}.${getLook().calm}`;
  let was = key();
  const dress = () => {
    const stage = o.host.querySelector('.gb-stage');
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
    stage.append(gear);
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
    pick('Music', l.music, [[true, 'On'], [false, 'Off']], (v) => setLook({ music: v })); // prettier-ignore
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
