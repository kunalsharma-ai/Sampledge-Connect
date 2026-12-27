/**
 * The picture of a question in 3D (docs/games-hub.md → 3D and 2D): flags, outlines, landmarks, the
 * globe, the jigsaw and the typing keyboard. The apps keep their flat picture; this one only exists in 3D.
 */
import { el } from './kit.js';
import { getLook, onLook } from './look.js';
import type { ExhibitPicture } from './three/exhibit.js';

type Three = typeof import('./three/index.js');

/** The world map file (apps/web/public/brain/geo/world.json). */
export interface GlobeMap {
  w: number;
  h: number;
  others: string[];
  countries: Record<
    string,
    {
      d: string | null;
      box?: [number, number, number, number];
      cap: [number, number];
      dot?: [number, number];
    }
  >;
}
export type Exhibit =
  | { kind: 'flag'; svg: string; crop?: number; gray?: boolean }
  | {
      kind: 'flags';
      items: {
        id: string;
        svg: string;
        /** Can be tapped. */
        open: boolean;
        state?: 'on' | 'good' | 'bad' | 'gone';
      }[];
    }
  | { kind: 'outline'; d: string; rotate?: number }
  | { kind: 'picture'; svg: string }
  | {
      kind: 'globe';
      /** Changes with the question. */
      id: string;
      map: GlobeMap;
      highlight?: string;
      /** Latitude, longitude. */
      pin?: readonly [number, number];
      /** Continent to look at. */
      focus?: string | null;
      noBorders?: boolean;
      pickable: boolean;
      selected?: readonly string[];
      right?: readonly string[];
      wrong?: string | null;
    }
  | {
      kind: 'jigsaw';
      /** The finished picture's size; pieces and spots are in its units. */
      w: number;
      h: number;
      cols: number;
      rows: number;
      /** Each piece's outline from its own top left corner. */
      paths: string[];
      /** The picture (an address on this site or a data URL), and how strongly it shows on the board. */
      img: string | null;
      ghost: number;
      placed: readonly boolean[];
      /** Quarter turns. */
      rot: readonly number[];
      /** Where each loose piece lies: top left corner and size. */
      spots: { x: number; y: number; s: number }[];
      tray: { x: number; y: number; w: number; h: number };
      hint: number | null;
      open: boolean;
    }
  | {
      kind: 'keys';
      rows: { id: string; label: string; color: string; w?: number }[][];
      next?: string | null;
      shift?: boolean;
      down?: { id: string; ok: boolean; at: number } | null;
    };

export interface ExhibitOptions {
  host: HTMLElement;
  load3d: () => Promise<unknown>;
  /** 3D can't be drawn here (any more): show the flat picture. */
  failed: () => void;
  /** A country or flag was tapped. */
  pick?: (id: string) => void;
  /** Jigsaw: a piece was let go with its corner here, after moving this far. */
  drop?: (i: number, x: number, y: number, travel: number) => void;
  /** A finger is dragging in the picture (true) or let go: the page should not scroll meanwhile. */
  hold?: (on: boolean) => void;
  /** Height as a share of the width (default 0.6), and the tallest it may get (px). */
  ratio?: number;
  maxHeight?: number;
}
export interface ExhibitView {
  set(show: Exhibit): void;
  zoom(k: number): void;
  home(): void;
  dispose(): void;
}

export function mountExhibit(o: ExhibitOptions): ExhibitView {
  const box = el('div', 'gb-exhibit');
  box.style.cssText = 'position:relative;width:100%;border-radius:20px;overflow:hidden';
  const size = () =>
    (box.style.height = `${Math.round(Math.min(o.maxHeight ?? 420, Math.max(150, o.host.clientWidth * (o.ratio ?? 0.6))))}px`);
  size();
  const ro = new ResizeObserver(size);
  ro.observe(o.host);
  o.host.append(box);
  let three: Three | null = null;
  let pic: ExhibitPicture | null = null;
  let kind = '';
  let last: Exhibit | null = null;
  let over = false;
  const close = () => {
    pic?.dispose();
    pic = null;
    kind = '';
  };
  const fail = () => {
    if (over) return;
    close();
    o.failed();
  };
  const draw = () => {
    if (over || !three || !last) return;
    try {
      if (last.kind !== kind) {
        close();
        pic = three.exhibitPicture(box, last.kind, {
          look: getLook(),
          onLost: fail,
          pick: (id) => o.pick?.(id),
          drop: (...a) => o.drop?.(...a),
          hold: (on) => o.hold?.(on),
        });
        kind = last.kind;
      }
      pic!.set(last);
    } catch {
      fail();
    }
  };
  void (o.load3d() as Promise<Three>)
    .then((m) => {
      if (over) return;
      three = m;
      if (m.webglSupport() === 'none') return fail();
      draw();
    })
    .catch(fail);
  const key = () => `${getLook().quality}.${getLook().calm}`;
  let was = key();
  const off = onLook(() => {
    if (key() === was) return;
    was = key();
    close();
    draw();
  });
  return {
    set(show) {
      last = show;
      draw();
    },
    zoom: (k) => pic?.zoom(k),
    home: () => pic?.home(),
    dispose() {
      over = true;
      off();
      ro.disconnect();
      close();
      box.remove();
    },
  };
}
