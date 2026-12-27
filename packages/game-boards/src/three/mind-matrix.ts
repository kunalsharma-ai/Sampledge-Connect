/**
 * Mind Matrix 3D on screen (docs/games-3d.md). The challenges and their timing are the shared
 * rules (games-3d.ts); this draws the floating tile matrix, voxel shapes and cube stacks, plays
 * the light sequences, and turns taps, clicks, drags and number keys into moves.
 */
import { getLook } from '../look.js';
import {
  MM_GAP,
  MM_LEVELS,
  mmAdvance,
  mmLevel,
  type MindMatrixState,
  type MmChallenge,
  type Voxel,
} from '@sampledge/contracts';
import {
  Sparks,
  THREE,
  clamp01,
  createStage,
  damp,
  disposeTree,
  dragToTurn,
  easeOutBack,
  labelSprite,
  pick,
  starField,
  type GameView,
  type GameViewOptions,
} from './kit.js';

const over = (s: MindMatrixState) => s.lives <= 0 || s.i >= s.ch.length;
const TILE = 1.15;

export function mountMindMatrix(o: GameViewOptions): GameView {
  let local: MindMatrixState | null = null;
  let ended = false;
  let endedAt = 0;

  const stage = createStage(o.host, {
    background: '#020617',
    fov: 50,
    want: getLook().quality,
    frame: (dt) => frame(dt),
    onLost: o.onLost,
  });
  const { scene, camera, canvas } = stage;
  const low = () => stage.quality() === 'low';
  scene.fog = new THREE.Fog('#020617', 20, 45);
  scene.add(new THREE.HemisphereLight('#bae6fd', '#0f172a', 1.2));
  const key = new THREE.DirectionalLight('#ffffff', 2);
  key.position.set(4, 9, 5);
  scene.add(key);
  const cyan = new THREE.PointLight('#22d3ee', 30, 25);
  cyan.position.set(-6, 5, 2);
  const violet = new THREE.PointLight('#a855f7', 30, 25);
  violet.position.set(6, 5, -2);
  scene.add(cyan, violet);
  scene.add(starField(low() ? 150 : 450, 60, '#7dd3fc'));
  const grid = new THREE.GridHelper(80, 40, '#0ea5e9', '#1e3a8a');
  grid.position.y = -2.2;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.35;
  scene.add(grid);
  // Rotating rings around the play area.
  const halos = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const r = new THREE.Mesh(
      new THREE.TorusGeometry(4.6 + k * 0.7, 0.025, 6, 120),
      new THREE.MeshBasicMaterial({
        color: ['#22d3ee', '#a855f7', '#38bdf8'][k],
        transparent: true,
        opacity: 0.3,
      }),
    );
    r.rotation.x = Math.PI / 2 + (k - 1) * 0.12;
    halos.add(r);
  }
  halos.position.y = -1.1;
  scene.add(halos);
  const sparks = new Sparks(low() ? 120 : 320, 0.32);
  scene.add(sparks.points);

  // Shared parts.
  const tileGeo = new THREE.BoxGeometry(TILE * 0.9, 0.25, TILE * 0.9);
  const tileEdges = new THREE.EdgesGeometry(tileGeo);
  const tileEdgeMat = new THREE.LineBasicMaterial({ color: '#38bdf8' });
  const cubeGeo = new THREE.BoxGeometry(0.95, 0.95, 0.95);
  const cubeEdges = new THREE.EdgesGeometry(cubeGeo);
  const cubeEdgeMat = new THREE.LineBasicMaterial({ color: '#e0f2fe' });
  const tileMat = () =>
    new THREE.MeshStandardMaterial({
      color: '#0b1226',
      emissive: '#1e3a8a',
      emissiveIntensity: 0.6,
      metalness: 0.7,
      roughness: 0.25,
    });
  const shapeMats = ['#38bdf8', '#e879f9', '#facc15', '#4ade80', '#fb7185'].map(
    (c) =>
      new THREE.MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 0.25,
        metalness: 0.3,
        roughness: 0.35,
      }),
  );

  const shared = new Set<unknown>([
    tileGeo,
    tileEdges,
    tileEdgeMat,
    cubeGeo,
    cubeEdges,
    cubeEdgeMat,
    ...shapeMats,
  ]);
  // What is on screen now.
  let view: {
    idx: number;
    c: MmChallenge;
    root: THREE.Group;
    /** Turned by dragging (count, rotate). */
    turn: THREE.Group;
    tiles: THREE.Mesh[];
    options: THREE.Group[];
    at: number;
  } | null = null;
  const drag = dragToTurn(canvas, () => view?.turn ?? null);

  const voxelGroup = (v: Voxel[], mat: THREE.Material) => {
    const g = new THREE.Group();
    const c = [0, 1, 2].map(
      (a) => (Math.max(...v.map((x) => x[a]!)) + Math.min(...v.map((x) => x[a]!))) / 2,
    );
    for (const x of v) {
      const m = new THREE.Mesh(cubeGeo, mat);
      m.position.set(x[0] - c[0]!, x[1] - c[1]!, x[2] - c[2]!);
      m.add(new THREE.LineSegments(cubeEdges, cubeEdgeMat));
      g.add(m);
    }
    return g;
  };

  const build = (idx: number, c: MmChallenge, at: number) => {
    if (view) {
      scene.remove(view.root);
      // Free what this challenge made (tiles light up on their own materials, labels…).
      disposeTree(view.root, shared);
    }
    const root = new THREE.Group();
    const turn = new THREE.Group();
    root.add(turn);
    const tiles: THREE.Mesh[] = [];
    const options: THREE.Group[] = [];
    if (c.type === 'sequence' || c.type === 'pattern') {
      const n = c.n;
      for (let i = 0; i < n * n; i++) {
        const m = new THREE.Mesh(tileGeo, tileMat());
        m.position.set(((i % n) - (n - 1) / 2) * TILE, 0, (Math.floor(i / n) - (n - 1) / 2) * TILE);
        m.add(new THREE.LineSegments(tileEdges, tileEdgeMat));
        m.userData.i = i;
        m.userData.home = m.position.y;
        turn.add(m);
        tiles.push(m);
      }
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(n * TILE + 0.5, 0.18, n * TILE + 0.5),
        new THREE.MeshStandardMaterial({
          color: '#020617',
          emissive: '#0c4a6e',
          emissiveIntensity: 0.5,
          metalness: 0.8,
          roughness: 0.2,
        }),
      );
      slab.position.y = -0.25;
      turn.add(slab);
      const rim = new THREE.LineSegments(
        new THREE.EdgesGeometry(slab.geometry),
        new THREE.LineBasicMaterial({ color: '#22d3ee' }),
      );
      rim.position.copy(slab.position);
      turn.add(rim);
    } else if (c.type === 'rotate') {
      const model = voxelGroup(c.shape, shapeMats[0]!);
      model.position.set(0, 2.7, -1);
      model.scale.setScalar(0.62);
      const tag = labelSprite([{ text: 'MODEL', size: 28, color: '#bae6fd' }], {
        width: 180,
        scale: 1,
      });
      tag.position.set(0, 4.1, -1);
      root.add(tag);
      turn.add(model);
      const n = c.options.length;
      c.options.forEach((v, i) => {
        const g = new THREE.Group();
        const shape = voxelGroup(v, shapeMats[1 + (i % 4)]!);
        shape.scale.setScalar(0.42);
        g.add(shape);
        const l = labelSprite([{ text: String(i + 1), size: 44, color: '#ffffff' }], {
          width: 96,
          scale: 0.6,
          bg: 'rgba(14,165,233,0.6)',
          border: '#7dd3fc',
        });
        l.position.y = -1.35;
        g.add(l);
        g.position.set((i - (n - 1) / 2) * 2.7, -0.4, 0.5);
        g.userData.i = i;
        g.userData.shape = shape;
        root.add(g);
        options.push(g);
      });
    } else {
      const g = c.g;
      const stack = new THREE.Group();
      for (let i = 0; i < g * g; i++)
        for (let h = 0; h < c.heights[i]!; h++) {
          const m = new THREE.Mesh(cubeGeo, shapeMats[(i + h) % 5]!);
          m.position.set((i % g) - (g - 1) / 2, h + 0.5, Math.floor(i / g) - (g - 1) / 2);
          m.add(new THREE.LineSegments(cubeEdges, cubeEdgeMat));
          stack.add(m);
        }
      const floor = new THREE.Mesh(
        new THREE.BoxGeometry(g + 0.3, 0.12, g + 0.3),
        new THREE.MeshStandardMaterial({
          color: '#0f172a',
          emissive: '#0369a1',
          emissiveIntensity: 0.4,
        }),
      );
      floor.position.y = -0.06;
      stack.add(floor);
      stack.position.y = -1;
      turn.add(stack);
      turn.rotation.set(0.35, 0.6, 0);
    }
    scene.add(root);
    view = { idx, c, root, turn, tiles, options, at };
  };

  // ---------------------------------------------------------------- per frame
  let lastHud = 0;
  let lastFx: string | null = null;
  const camTarget = new THREE.Vector3();
  const frame = (dt: number) => {
    if (!local) return;
    const t = o.now();
    const s = local;
    mmAdvance(s, t);
    const done = over(s);
    if (done && !ended) {
      ended = true;
      endedAt = performance.now();
    }
    if (ended && endedAt && performance.now() - endedAt > 1200) {
      endedAt = 0;
      o.ended();
    }
    const idx = t < s.at && s.last ? s.last[0] : s.i;
    const c = s.ch[idx];
    if (c && (!view || view.idx !== idx)) build(idx, c, idx === s.i ? s.at : s.at - MM_GAP);
    const time = performance.now() / 1000;
    const live = !!view && view.idx === s.i && !done;
    const since = view ? t - view.at : 0;
    const watching = live && view && since < view.c.showMs;

    // Result burst once per challenge.
    const fx = s.last ? `${s.last[0]}:${s.last[1]}` : null;
    if (fx && fx !== lastFx) {
      lastFx = fx;
      const ok = s.last![1] === 1;
      sparks.burst(
        new THREE.Vector3(0, 1, 0),
        ok ? '#4ade80' : '#f87171',
        low() ? 20 : 60,
        ok ? 7 : 4,
        2,
      );
      if (ok) sparks.burst(new THREE.Vector3(0, 1.5, 0), '#38bdf8', low() ? 10 : 30, 5, 3);
    }

    if (view) {
      const vc = view.c;
      const appear = easeOutBack(clamp01(since / 500));
      view.root.scale.setScalar(Math.max(0.001, appear));
      if (vc.type === 'sequence' || vc.type === 'pattern') {
        // Which tiles glow now.
        const lit = new Set<number>();
        let current = -1;
        if (watching) {
          if (vc.type === 'sequence') {
            const step = (vc.showMs - 400) / vc.cells.length;
            const k = Math.floor(since / step);
            const inStep = since - k * step;
            if (k < vc.cells.length && inStep < step * 0.75) current = vc.cells[k]!;
          } else if (since > 250) vc.cells.forEach((x) => lit.add(x));
        }
        const found = view.idx === s.i ? new Set(s.taps) : new Set<number>();
        const wrong = s.last && s.last[0] === view.idx && s.last[1] === 0 ? s.last[2] : -1;
        const showAll = view.idx !== s.i && s.last?.[0] === view.idx; // result: show the answer
        for (const m of view.tiles) {
          const i = m.userData.i as number;
          const mat = m.material as THREE.MeshStandardMaterial;
          const on = i === current || lit.has(i);
          const tapped = found.has(i);
          const target = on
            ? '#22d3ee'
            : i === wrong
              ? '#ef4444'
              : tapped
                ? '#4ade80'
                : showAll && vc.cells.includes(i)
                  ? '#0e7490'
                  : i === hover && live && !watching
                    ? '#6366f1'
                    : '#1e3a8a';
          mat.emissive.lerp(new THREE.Color(target), Math.min(1, dt * 18));
          mat.emissiveIntensity = on ? 2.2 : tapped ? 1.4 : 0.6;
          m.position.y = damp(m.position.y, on || tapped ? 0.28 : 0, 14, dt);
        }
        view.turn.rotation.y = 0.32 + Math.sin(time * 0.25) * 0.1;
        camTarget.set(0, 6.2 + vc.n * 0.35, 5.2 + vc.n * 0.45);
      } else if (vc.type === 'rotate') {
        if (!drag.dragging()) view.turn.rotation.y += dt * 0.5;
        view.options.forEach((g, i) => {
          const sh = g.userData.shape as THREE.Group;
          sh.rotation.y = Math.sin(time * 0.6 + i) * 0.5;
          sh.rotation.x = Math.cos(time * 0.4 + i) * 0.3;
          const target = hover === i && live ? 1.12 : 1;
          g.scale.setScalar(damp(g.scale.x, target, 12, dt));
        });
        camTarget.set(0, 2.6, 9.5);
      } else {
        if (!drag.dragging()) view.turn.rotation.y += dt * 0.25;
        camTarget.set(0, 3.5, 8.5);
      }
    }
    camera.position.x = damp(camera.position.x, camTarget.x, 3, dt);
    camera.position.y = damp(camera.position.y, camTarget.y, 3, dt);
    camera.position.z = damp(camera.position.z, camTarget.z, 3, dt);
    camera.lookAt(0, view?.c.type === 'rotate' ? 1 : 0, 0);
    halos.rotation.y += dt * 0.15;
    halos.children.forEach(
      (h: { rotation: { z: number } }, k: number) => (h.rotation.z += dt * (0.1 + k * 0.07)),
    );
    sparks.update(dt);

    if (time - lastHud > 0.08) {
      lastHud = time;
      const cur = s.ch[s.i];
      const tl = cur ? cur.showMs + cur.limit : 1;
      o.hud({
        prompt: cur?.prompt ?? '',
        type: cur?.type ?? null,
        level: Math.min(mmLevel(s.i), MM_LEVELS - 1) + 1,
        levels: MM_LEVELS,
        index: Math.min(s.i + 1, s.ch.length),
        total: s.ch.length,
        lives: s.lives,
        score: s.pts,
        streak: s.streak,
        watching: !!watching,
        waiting: cur ? t < s.at : false,
        timer:
          cur && t >= s.at + cur.showMs && !done
            ? clamp01(1 - (t - s.at - cur.showMs) / cur.limit)
            : null,
        watchLeft: cur && watching ? clamp01(1 - (t - s.at) / Math.max(1, cur.showMs)) : null,
        tapped: s.taps.length,
        need: cur && (cur.type === 'sequence' || cur.type === 'pattern') ? cur.cells.length : 0,
        numbers: cur?.type === 'count' && t >= s.at ? cur.numbers : [],
        choices: cur?.type === 'rotate' && t >= s.at ? cur.options.length : 0,
        last: s.last,
        done,
        won: done && s.lives > 0,
        tl,
      });
    }
  };

  // ---------------------------------------------------------------- input
  let hover: number | null = null;
  const canAct = () => {
    if (!local || ended || o.locked() || !view || view.idx !== local.i) return false;
    return o.now() >= local.at + view.c.showMs;
  };
  const targets = () => (view ? (view.c.type === 'rotate' ? view.options : view.tiles) : []);
  const onMove = (e: PointerEvent) => {
    const hit = pick(e, canvas, camera, targets());
    hover = hit ? (hit.userData.i as number) : null;
    canvas.style.cursor =
      hover !== null && canAct() ? 'pointer' : drag.dragging() ? 'grabbing' : 'grab';
  };
  const onClick = (e: MouseEvent) => {
    if (drag.dragging() || !canAct() || !view) return;
    const hit = pick(e, canvas, camera, targets());
    if (!hit) return;
    const i = hit.userData.i as number;
    if (view.c.type === 'rotate') o.act({ pick: i });
    else if (view.c.type !== 'count') {
      o.act({ tile: i });
      sparks.burst(hit.getWorldPosition(new THREE.Vector3()), '#38bdf8', low() ? 4 : 10, 3, 2);
    }
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('click', onClick);
  camera.position.set(0, 7, 7);

  return {
    set(state) {
      local = structuredClone(state as MindMatrixState);
    },
    key(e) {
      if (!canAct() || !view) return null;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1) return null;
      if (view.c.type === 'rotate' && n <= view.c.options.length) return { pick: n - 1 };
      if (view.c.type === 'count' && n <= view.c.numbers.length) return { pick: n - 1 };
      return null;
    },
    dispose() {
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('click', onClick);
      drag.dispose();
      if (view) {
        scene.remove(view.root);
        disposeTree(view.root, shared);
      }
      for (const x of [
        tileGeo,
        tileEdges,
        tileEdgeMat,
        cubeGeo,
        cubeEdges,
        cubeEdgeMat,
        ...shapeMats,
      ])
        x.dispose();
      stage.dispose();
    },
  };
}
