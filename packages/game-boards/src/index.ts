import {
  coinQuestPainter,
  festiveCatchPainter,
  hopHomePainter,
  skyGliderPainter,
  treasureDivePainter,
} from './adventure.js';
import type { BoardOptions, BoardView } from './kit.js';
import { realtimeBoard } from './realtime.js';
import { salonRushBoard, snipStudioBoard, styleMatchBoard } from './style.js';

export type { BoardOptions, BoardView } from './kit.js';
export { Sound } from './kit.js';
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
  return board() as BoardView;
}
