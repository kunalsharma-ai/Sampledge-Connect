/**
 * The 3D table for scene games (docs/games-hub.md → 3D and 2D), as a board the apps can mount.
 * The apps keep drawing the flat picture themselves; this one only exists in 3D.
 */
import type { Scene } from '@sampledge/contracts';
import { el } from './kit.js';
import { getLook, onLook } from './look.js';

type Three = typeof import('./three/index.js');
export type { SceneParts } from './three/table-layout.js';
import type { SceneParts } from './three/table-layout.js';
import type { TablePicture } from './three/table.js';

export interface TableOptions {
  host: HTMLElement;
  /** Game id, for its room and pieces. */
  game: string;
  load3d: () => Promise<unknown>;
  act: (action: unknown) => void;
  /** 3D can't be drawn here (any more): show the flat picture. */
  failed: () => void;
  /** Which parts of the scene the picture shows, whenever that changes. */
  shows?: (parts: SceneParts) => void;
  /** Tallest the picture may get (px). */
  maxHeight?: () => number;
}
export interface TableView {
  set(scene: Scene, disabled: boolean): void;
  focus(id: string | null): void;
  dispose(): void;
}

export function mountTable(o: TableOptions): TableView {
  const box = el('div', 'gb-table');
  box.style.cssText =
    'position:relative;width:100%;height:300px;border-radius:20px;overflow:hidden';
  o.host.append(box);
  let three: Three | null = null;
  let pic: TablePicture | null = null;
  let last: { scene: Scene; disabled: boolean } | null = null;
  let over = false;
  let told = '';
  let seen = '';
  const fail = () => {
    if (over) return;
    pic?.dispose();
    pic = null;
    o.failed();
  };
  const key = () => `${getLook().quality}.${getLook().calm}`;
  let was = key();
  const draw = () => {
    if (!pic || !last) return;
    const parts = pic.set(last.scene, last.disabled);
    const now = JSON.stringify(parts);
    if (now !== told) {
      told = now;
      o.shows?.(parts);
    }
  };
  const open = () => {
    if (over || !three) return;
    pic?.dispose();
    try {
      const input = {
        act: o.act,
        failed: fail,
        height: (px: number) => (box.style.height = `${px}px`),
        maxHeight: o.maxHeight ?? (() => Math.min(720, screen.height * 0.62)),
      };
      const arena = three.ARENAS[o.game];
      pic = arena
        ? three.arenaPicture(box, arena, getLook(), input)
        : three.tablePicture(box, o.game, getLook(), input);
      draw();
    } catch {
      fail();
    }
  };
  void (o.load3d() as Promise<Three>)
    .then((m) => {
      if (over) return;
      three = m;
      if (m.webglSupport() === 'none') return fail();
      open();
    })
    .catch(fail);
  const off = onLook(() => {
    if (key() === was) return;
    was = key();
    open();
  });
  return {
    set(scene, disabled) {
      // Games with a running clock redraw many times a second with nothing new.
      const { lines: _l, stats: _s, status: _t, controls: _c, keys: _k, ...drawn } = scene;
      const now = `${disabled}${JSON.stringify(drawn)}${scene.statusTone ?? ''}`;
      const same = now === seen;
      seen = now;
      last = { scene, disabled };
      if (!same) draw();
    },
    focus: (id) => pic?.focus(id),
    dispose() {
      over = true;
      off();
      pic?.dispose();
      box.remove();
    },
  };
}
