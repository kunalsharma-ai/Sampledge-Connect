/**
 * The three timing sports in 3D (docs/games-hub.md → 3D and 2D): a penalty shootout in a stadium,
 * a Super Over seen from behind the bat and a drag strip. The rules say what happens
 * (`scene.stage`, contracts games-scene.ts); this file only plays it, so a kick on the screen can
 * never end differently from the one that counted.
 */
import type { Scene, SceneStage } from '@sampledge/contracts';
import type { BoardLook } from '../look.js';
import { Sparks, THREE, canvasTexture, clamp01, createStage, damp, lerp } from './kit.js';
import { Parts, daylight, skyTexture } from './parts.js';
import type { TableInput, TablePicture } from './table.js';
import { coupe, racer } from './vehicles.js';

type Kind = SceneStage['kind'];
type Of<K extends Kind> = Extract<SceneStage, { kind: K }>;
export const ARENAS: Record<string, Kind> = {
  penalty: 'penalty',
  superover: 'cricket',
  dragrace: 'drag',
};

interface World {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  p: Parts;
  sparks: Sparks;
  low: boolean;
  calm: boolean;
}
interface Act<K extends Kind> {
  set(s: Of<K>, fresh: boolean): void;
  /** `t` = play time now, `shot` = seconds since the last kick or stroke began. */
  frame(dt: number, t: number, shot: number, time: number): void;
  /** Things to tap: the action of the scene's grid cell they stand for. */
  taps?: { obj: THREE.Object3D; grid: number; cell: number }[];
  over?(cell: string | null): void;
  /** Camera: wide pictures and tall ones. */
  view(tall: boolean): void;
}

// ------------------------------------------------------------------ people

/** A player, 1.8 m tall, facing −z; arms and legs turn at the joint. */
function player(p: Parts, shirt: string, shorts: string, skin = '#c58c63', cap = '#2b1a12') {
  const limb = (color: string, long: number, wide: number, end: THREE.Object3D) => {
    const g = new THREE.Group();
    g.add(p.one('cyl', color, [0, -long / 2, 0], [wide, long, wide]), end);
    return g;
  };
  const leg = () => limb(skin, 0.8, 0.15, p.one('ball', '#f8fafc', [0, -0.8, -0.05], [0.16, 0.13, 0.32])); // prettier-ignore
  const arm = () => limb(shirt, 0.55, 0.13, p.one('ball', skin, [0, -0.6, 0], 0.15));
  const [legL, legR, armL, armR] = [leg(), leg(), arm(), arm()];
  legL.position.set(-0.13, 0.86, 0);
  legR.position.set(0.13, 0.86, 0);
  armL.position.set(-0.27, 1.4, 0);
  armR.position.set(0.27, 1.4, 0);
  armL.rotation.z = -0.18;
  armR.rotation.z = 0.18;
  const g = p.group(
    p.one('cyl', shorts, [0, 0.85, 0], [0.44, 0.3, 0.28]),
    p.one('ball', shirt, [0, 1.18, 0], [0.54, 0.72, 0.34]),
    p.one('ball', skin, [0, 1.66, 0], 0.28),
    p.one('dome', cap, [0, 1.68, 0.01], [0.31, 0.3, 0.31]),
    legL,
    legR,
    armL,
    armR,
  );
  const run = (time: number, how: number) => {
    const a = Math.sin(time * 13) * 0.85 * how;
    legL.rotation.x = a;
    legR.rotation.x = -a;
    armL.rotation.x = -a;
    armR.rotation.x = a;
  };
  return { g, legL, legR, armL, armR, run };
}

/** Rows of people on a stand: one draw each for the steps and the crowd. */
function grandstand(w: World, wide: number, rows: number) {
  const { p } = w;
  const g = new THREE.Group();
  for (let r = 0; r < rows; r++)
    g.add(p.one('box', r % 2 ? '#48557a' : '#3b4668', [0, 0.4 + r * 0.7, -r * 1.15], [wide, 0.8 + r * 1.4, 1.15])); // prettier-ignore
  const step = w.low ? 1.5 : 0.95;
  const n = Math.floor(wide / step) * rows;
  const crowd = new THREE.InstancedMesh(p.shape('ball'), p.mat('#ffffff', { rough: 0.9 }), n);
  const [m, c] = [new THREE.Matrix4(), new THREE.Color()];
  const hues = ['#ef4444', '#facc15', '#3b82f6', '#22c55e', '#f8fafc', '#a855f7', '#fb923c'];
  for (let i = 0; i < n; i++) {
    const r = i % rows;
    const x = Math.floor(i / rows) * step - wide / 2 + step / 2 + ((i * 37) % 10) * 0.03;
    m.makeScale(0.55, 0.85, 0.5).setPosition(x, 1.25 + r * 1.42, -r * 1.15 + 0.1);
    crowd.setMatrixAt(i, m);
    crowd.setColorAt(i, c.set(hues[(i * i * 5 + r * 11 + Math.floor(i / 3)) % hues.length]!));
  }
  crowd.frustumCulled = false;
  g.add(crowd);
  if (!w.low) {
    const heads = new THREE.InstancedMesh(p.shape('ball'), p.mat('#d9a27c', { rough: 0.8 }), n);
    for (let i = 0; i < n; i++) {
      crowd.getMatrixAt(i, m);
      const at = new THREE.Vector3().setFromMatrixPosition(m);
      heads.setMatrixAt(i, m.makeScale(0.36, 0.38, 0.36).setPosition(at.x, at.y + 0.55, at.z));
    }
    heads.frustumCulled = false;
    g.add(heads);
  }
  return g;
}
/** Grass in mown stripes. */
function lawn(size: number, stripes: number, a = '#3fa34d', b = '#37934a') {
  const t = canvasTexture(8, 256, (c) => {
    const h = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      c.fillStyle = i % 2 ? a : b;
      c.fillRect(0, i * h, 8, h);
    }
  });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }),
  );
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}
/** Something that hangs in front of the camera, like a dial. */
function hud(w: World, g: THREE.Object3D) {
  w.camera.add(g);
  if (!w.camera.parent) w.scene.add(w.camera);
  g.traverse((o) => {
    o.renderOrder = 10;
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m) m.depthTest = false;
  });
}
const flatMat = (map: THREE.Texture) =>
  new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false });

// ------------------------------------------------------------------ penalty shootout

const GOAL = { w: 7.3, h: 2.44, z: -11 };
const spotAt = (z: number) =>
  [((z % 3) - 1) * 2.45, z < 3 ? 1.83 : 0.62, GOAL.z] as [number, number, number];

function penaltyAct(w: World): Act<'penalty'> {
  const { p, scene, camera, sparks } = w;
  scene.background = skyTexture(['#16245c', '#4b4c9d', '#f3a683']);
  daylight(scene, { sky: '#cfe0ff', ground: '#3f7d3a', sun: '#fff0d0', power: 2.3, from: [-9, 16, 10], size: 14 }); // prettier-ignore
  scene.add(lawn(80, 20));
  const line = (x: number, z: number, a: number, b: number) => p.one('box', '#f8fafc', [x, 0.006, z], [a, 0.012, b]); // prettier-ignore
  scene.add(
    line(0, GOAL.z, 40, 0.12),
    line(0, -5.5, 18.3, 0.12),
    line(-9.15, -8.25, 0.12, 5.5),
    line(9.15, -8.25, 0.12, 5.5),
    p.one('cyl', '#f8fafc', [0, 0.006, 0], [0.28, 0.012, 0.28]),
  );
  // The goal and its net.
  const post = (at: [number, number, number], size: [number, number, number], turn = 0) =>
    p.one('cyl', '#ffffff', at, size, [0, 0, turn], { rough: 0.3 });
  scene.add(
    post([-GOAL.w / 2, GOAL.h / 2, GOAL.z], [0.13, GOAL.h, 0.13]),
    post([GOAL.w / 2, GOAL.h / 2, GOAL.z], [0.13, GOAL.h, 0.13]),
    post([0, GOAL.h, GOAL.z], [0.13, GOAL.w + 0.13, 0.13], Math.PI / 2),
  );
  const net: number[] = [];
  const back = GOAL.z - 1.7;
  for (let x = -GOAL.w / 2; x <= GOAL.w / 2 + 0.01; x += GOAL.w / 24)
    net.push(x, 0, back, x, GOAL.h, back + 0.6, x, GOAL.h, back + 0.6, x, GOAL.h, GOAL.z);
  for (let k = 0; k <= 8; k++) {
    const y = (k / 8) * GOAL.h;
    const z = back + (k / 8) * 0.6;
    net.push(-GOAL.w / 2, y, z, GOAL.w / 2, y, z);
    for (const s of [-1, 1]) net.push((s * GOAL.w) / 2, y, z, (s * GOAL.w) / 2, y, GOAL.z);
  }
  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(net, 3));
  scene.add(new THREE.LineSegments(netGeo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 }))); // prettier-ignore

  const stand = grandstand(w, 46, 7);
  stand.position.set(0, 0, -19);
  scene.add(stand);
  ['#dc2626', '#2563eb', '#16a34a', '#d97706', '#7c3aed', '#0891b2'].forEach(
    (c, i) =>
    scene.add(p.one('box', c, [(i - 2.5) * 5.1, 0.45, -16.4], [5, 0.9, 0.12], [0, 0, 0], { glow: 0.25 })), // prettier-ignore
  );
  for (const x of [-13, 13])
    scene.add(
      p.one('cyl', '#94a3b8', [x, 6, -18], [0.3, 12, 0.3]),
      p.one('box', '#fff7d6', [x, 11.4, -17.8], [3, 1.3, 0.3], [0, 0, 0], { glow: 1.6 }),
    );
  // The score, over the stand.
  const board = document.createElement('canvas');
  board.width = 512;
  board.height = 160;
  const boardTex = new THREE.CanvasTexture(board);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 2.06), new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false })); // prettier-ignore
  sign.position.set(0, 4.35, -15.9);
  scene.add(p.one('box', '#0b1020', [0, 4.35, -16.05], [6.9, 2.36, 0.2]), sign);
  const write = (s: Of<'penalty'>) => {
    const c = board.getContext('2d')!;
    c.fillStyle = '#0b1020';
    c.fillRect(0, 0, 512, 160);
    c.font = '500 44px -apple-system, "Segoe UI", Roboto, sans-serif';
    c.textBaseline = 'middle';
    (
      [
        ['YOU', s.you],
        ['CPU', s.them],
      ] as const
    ).forEach(([name, list], r) => {
      const y = 44 + r * 72;
      c.fillStyle = r ? '#fca5a5' : '#93c5fd';
      c.fillText(name, 18, y);
      const n = Math.max(5, s.you.length, s.them.length);
      for (let i = 0; i < n; i++) {
        c.beginPath();
        c.arc(150 + (i * 330) / Math.max(1, n - 1), y, n > 7 ? 14 : 22, 0, 7);
        c.fillStyle = list[i] === undefined ? '#334155' : list[i] ? '#22c55e' : '#ef4444';
        c.fill();
      }
    });
    boardTex.needsUpdate = true;
  };

  const you = { shirt: '#2563eb', shorts: '#f8fafc' };
  const cpu = { shirt: '#dc2626', shorts: '#1f2937' };
  const kickers = [player(p, you.shirt, you.shorts), player(p, cpu.shirt, cpu.shorts, '#8d5a3b')];
  const keepers = [player(p, '#16a34a', '#14532d', '#8d5a3b'), player(p, '#facc15', '#1e3a8a')];
  for (const k of keepers) k.g.rotation.y = Math.PI;
  scene.add(...[...kickers, ...keepers].map((x) => x.g));

  const ball = new THREE.Group();
  ball.add(p.one('ball', '#ffffff', [0, 0, 0], 0.32, [0, 0, 0], { rough: 0.35 }));
  for (const [x, y, z] of [[1, 0.6, 0], [-1, 0.6, 0], [0, 0.6, 1], [0, 0.6, -1], [0, -1, 0], [0.6, -0.4, 1], [-0.7, -0.4, -1]] as const) // prettier-ignore
    ball.add(p.one('ball', '#111827', new THREE.Vector3(x, y, z).setLength(0.115).toArray() as [number, number, number], 0.12)); // prettier-ignore
  scene.add(ball);

  // Where to aim or dive.
  const targets = Array.from({ length: 6 }, (_, z) => {
    const at = spotAt(z);
    const ring = p.one('ring', '#facc15', [at[0], at[1], at[2] + 0.06], 0.95, [0, 0, 0], { glow: 1.1 }); // prettier-ignore
    const dot = p.one('ball', '#fff7d6', [at[0], at[1], at[2] + 0.06], 0.2, [0, 0, 0], { glow: 1 });
    ring.castShadow = dot.castShadow = false;
    const zone = new THREE.Mesh(
      p.shape('plane'),
      new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0, depthWrite: false }),
    ); // prettier-ignore
    zone.position.set(at[0], z < 3 ? 1.83 : 0.61, at[2] + 0.1);
    zone.scale.set(2.4, 1.2, 1);
    scene.add(ring, dot, zone);
    return { ring, dot, zone };
  });

  // The power meter, beside the picture.
  const meter = new THREE.Group();
  const bar = new THREE.Mesh(p.shape('plane'), new THREE.MeshBasicMaterial({ toneMapped: false }));
  bar.scale.set(0.17, 1.6, 1);
  const knob = new THREE.Mesh(p.shape('plane'), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })); // prettier-ignore
  knob.scale.set(0.3, 0.05, 1);
  const frame = new THREE.Mesh(p.shape('plane'), new THREE.MeshBasicMaterial({ color: '#0b1020', toneMapped: false })); // prettier-ignore
  frame.scale.set(0.23, 1.66, 1);
  meter.add(frame, bar, knob);
  hud(w, meter);
  frame.renderOrder = 9;
  knob.renderOrder = 11;
  let banded = '';
  const band = (s: Of<'penalty'>) => {
    const key = s.sweet.join();
    if (key === banded) return;
    banded = key;
    const mat = bar.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.map = canvasTexture(4, 256, (c) => {
      const y = (v: number) => 256 * (1 - v);
      c.fillStyle = '#3b82f6';
      c.fillRect(0, 0, 4, 256);
      c.fillStyle = '#ef4444';
      c.fillRect(0, 0, 4, y(s.sweet[1]));
      c.fillStyle = '#22c55e';
      c.fillRect(0, y(s.sweet[1]), 4, y(s.sweet[0]) - y(s.sweet[1]));
    });
    mat.needsUpdate = true;
  };

  let s: Of<'penalty'> | null = null;
  let hot = -1;
  let burst = -1;
  const from = new THREE.Vector3(0, 0.16, 0);
  const to = new THREE.Vector3();
  /** Ends 1.3 s after the kick; then the next player steps up. */
  const LAST = 1.3;
  return {
    taps: targets.map((x, i) => ({ obj: x.zone, grid: 1, cell: i })),
    over(id) {
      hot = id?.startsWith('g1:') ? Number(id.slice(3)) : -1;
    },
    view(tall) {
      camera.fov = tall ? 28 : 21;
      camera.position.set(0, 5.4, 15);
      camera.lookAt(0, tall ? 1.5 : 1.85, -4);
      meter.position.set(tall ? 0.95 : 1.15, 0, -5);
      meter.scale.setScalar(tall ? 1.05 : 0.85);
    },
    set(next) {
      s = next;
      write(s);
      band(s);
    },
    frame(dt, t, since, time) {
      if (!s) return;
      const shot = s.shot;
      const play = shot && since < LAST ? shot : null;
      // Who is on: the kick that is shown, or the one to come.
      const mine = play ? play.you : s.phase !== 'keep' && !(s.phase === 'done' && !shot?.you);
      kickers.forEach((k, i) => (k.g.visible = (i === 0) === mine));
      keepers.forEach((k, i) => (k.g.visible = (i === 0) === mine));
      const kicker = kickers[mine ? 0 : 1]!;
      const keeper = keepers[mine ? 0 : 1]!;
      // Waiting, running up (the computer, just before it kicks) or following through.
      const left = s.phase === 'keep' && !play ? (s.from + s.kickMs - t) / 1000 : 1;
      const up = play ? clamp01(1 - since / 0.1) * 0.3 : clamp01(left / 0.55);
      const way = play ? Math.max(0, up - 0.0) : up;
      kicker.g.position.set(lerp(-0.32, -1.25, way), 0, lerp(0.35, 2.3, way));
      kicker.g.rotation.y = -0.35;
      const swing = play ? Math.max(0, 1 - since / 0.45) : 0;
      if (swing) {
        kicker.run(0, 0);
        kicker.legR.rotation.x = 1.5 * swing;
        kicker.armL.rotation.x = 0.9 * swing;
      } else kicker.run(time, !play && left < 0.55 ? 1 : 0);

      if (play) {
        const side = play.col - 1;
        const f = clamp01((since - 0.05) / 0.5);
        to.set(side * 2.65, play.top ? 1.95 : 0.5, GOAL.z - 0.7);
        if (play.end === 'over') to.set(side * 2.5, 4.1, GOAL.z - 4);
        if (play.end === 'wide') to.set((side || 1) * 4.5, 1, GOAL.z - 3);
        if (play.end === 'save') to.set(side * 2.1, play.top ? 1.6 : 0.55, GOAL.z + 0.55);
        ball.position.lerpVectors(from, to, f);
        ball.position.y += Math.sin(f * Math.PI) * (play.top ? 0.5 : 0.25);
        if (f >= 1) {
          const q = since - 0.55;
          if (play.end === 'goal') {
            ball.position.z -= Math.min(0.5, q * 3) - Math.min(0.3, q * 0.5);
            ball.position.y = Math.max(0.16, to.y - 5 * q * q);
          } else if (play.end === 'save') {
            ball.position.z += q * 5;
            ball.position.x += side * q * 1.5;
            ball.position.y = Math.max(0.16, to.y + q * 1.2 - 5 * q * q);
          }
          if (burst !== play.n) {
            burst = play.n;
            if (play.end === 'goal') for (const c of ['#fde047', '#ffffff', play.you ? '#60a5fa' : '#f87171']) sparks.burst(to, c, w.low ? 12 : 26, 7, 3); // prettier-ignore
            if (play.end === 'save') sparks.burst(to, '#ffffff', 10, 3);
          }
        }
        ball.rotation.x -= dt * 16;
        // A late or wrong keeper: he goes the other way when he guessed nothing.
        const dive = play.dive === null ? (play.col === 1 ? 0 : 1) : play.dive;
        const go = dive - 1;
        const d = clamp01((since - 0.12) / 0.42);
        const reach = play.end === 'goal' && play.dive === play.col ? 0.72 : 1;
        keeper.g.position.set(go * 1.55 * d * reach, go ? Math.sin(d * Math.PI) * 0.35 + 0.12 * d : 0, GOAL.z + 0.45); // prettier-ignore
        keeper.g.rotation.z = go * 1.28 * d;
        keeper.armL.rotation.z = lerp(-0.5, -2.7, d);
        keeper.armR.rotation.z = lerp(0.5, 2.7, d);
        if (!go) keeper.g.position.y = Math.sin(d * Math.PI) * 0.4;
      } else {
        ball.position.copy(from);
        ball.rotation.set(0, 0, 0);
        const sway = w.calm ? 0 : Math.sin(time * 2.4) * 0.3;
        keeper.g.position.set(sway, Math.abs(Math.sin(time * 4.8)) * (w.calm ? 0 : 0.05), GOAL.z + 0.45); // prettier-ignore
        keeper.g.rotation.z = 0;
        keeper.armL.rotation.z = -1.1;
        keeper.armR.rotation.z = 1.1;
      }
      const aim = s.phase === 'aim' && !play;
      const keep = s.phase === 'keep' && !play;
      targets.forEach(({ ring, dot, zone }, i) => {
        const on = aim || (s!.phase === 'power' && s!.aim === i);
        ring.visible = dot.visible = on;
        const lit = aim ? hot === i : s!.phase === 'power' && s!.aim === i;
        ring.scale.setScalar(0.95 * (1 + (w.calm ? 0 : Math.sin(time * 4 + i) * 0.05) + (lit ? 0.15 : 0))); // prettier-ignore
        (zone.material as THREE.MeshBasicMaterial).opacity = lit ? 0.35 : keep ? (hot >= 0 && hot % 3 === i % 3 ? 0.35 : s!.hint === i % 3 ? 0.24 : 0.05) : 0; // prettier-ignore
      });
      meter.visible = s.phase === 'power';
      if (meter.visible) {
        const x = (Math.max(0, t - s.from) % s.period) / s.period;
        knob.position.y = ((x < 0.5 ? x * 2 : 2 - x * 2) - 0.5) * 1.6;
      }
    },
  };
}

// ------------------------------------------------------------------ Super Over

const LINE = { off: 0.42, middle: 0, leg: -0.42 } as const;
const BOUNCE = { full: -2.4, good: -5.6, short: -9 } as const;
const HEIGHT = { full: 0.35, good: 0.75, short: 1.3 } as const;

function cricketAct(w: World): Act<'cricket'> {
  const { p, scene, camera, sparks } = w;
  scene.background = skyTexture(['#4aa8ff', '#a5dcff', '#eaf8ff']);
  scene.fog = new THREE.Fog('#d7f0ff', 90, 190);
  daylight(scene, { sky: '#e6f5ff', ground: '#4f8f3f', sun: '#fff3d6', power: 2.6, from: [9, 18, 8], size: 14 }); // prettier-ignore
  scene.add(lawn(240, 30, '#55b04b', '#4aa244'));
  scene.add(p.one('box', '#d9bd84', [0, 0.01, -8.5], [3.1, 0.02, 22], [0, 0, 0], { rough: 1 }));
  for (const z of [-0.9, -17.6]) scene.add(p.one('box', '#ffffff', [0, 0.026, z], [2.7, 0.012, 0.08])); // prettier-ignore
  const wicket = (z: number) => {
    const sticks = [-0.13, 0, 0.13].map((x) => {
      const g = p.group(p.one('cyl', '#f59e0b', [0, 0.37, 0], [0.055, 0.74, 0.055], [0, 0, 0], { rough: 0.4 })); // prettier-ignore
      g.position.set(x, 0, z);
      return g;
    });
    const bail = p.one('box', '#fde68a', [0, 0.77, z], [0.32, 0.04, 0.05]);
    scene.add(...sticks, bail);
    return { sticks, bail, z };
  };
  const near = wicket(0.9);
  wicket(-18.8);

  const batter = player(p, '#1d4ed8', '#1e3a8a', '#c58c63', '#1e40af');
  batter.g.position.set(-0.78, 0, 0.1);
  batter.g.rotation.y = -Math.PI / 2;
  // Both hands on the bat: one group that swings round the shoulders.
  const swing = new THREE.Group();
  swing.position.set(0, 1.36, -0.06);
  swing.add(
    p.one('cyl', '#1d4ed8', [-0.12, -0.27, -0.12], [0.13, 0.58, 0.13], [0.35, 0, 0.35]),
    p.one('cyl', '#1d4ed8', [0.12, -0.27, -0.12], [0.13, 0.58, 0.13], [0.35, 0, -0.35]),
    p.one('cyl', '#111827', [0, -0.68, -0.24], [0.05, 0.3, 0.05]),
    p.one('box', '#eab676', [0, -1.02, -0.24], [0.15, 0.58, 0.08], [0, 0, 0], { rough: 0.45 }),
  );
  batter.armL.visible = batter.armR.visible = false;
  for (const l of [batter.legL, batter.legR]) l.add(p.one('box', '#f8fafc', [0, -0.45, -0.07], [0.2, 0.62, 0.1])); // prettier-ignore
  batter.g.add(swing);
  scene.add(batter.g);

  const bowler = player(p, '#dc2626', '#7f1d1d', '#8d5a3b');
  bowler.g.rotation.y = Math.PI;
  scene.add(bowler.g);
  const field: [number, number][] = [[-14, -26], [13, -24], [24, -8], [-24, -6], [30, -36], [-30, -34], [6, -52], [-8, -50]]; // prettier-ignore
  const men = field.map(([x, z]) => {
    const m = player(p, '#dc2626', '#7f1d1d', '#a06a45');
    m.g.position.set(x, 0, z);
    m.g.rotation.y = Math.atan2(x, z);
    scene.add(m.g);
    return m;
  });
  const rope = new THREE.Mesh(new THREE.TorusGeometry(60, 0.18, 6, 90), p.mat('#ffffff'));
  rope.rotation.x = Math.PI / 2;
  rope.position.z = -8;
  scene.add(rope);
  for (const [a, wide] of [
    [0, 70],
    [0.95, 60],
    [-0.95, 60],
  ] as const) {
    const g = grandstand(w, wide, 6);
    g.position.set(Math.sin(a) * 74, 0, -8 - Math.cos(a) * 74);
    g.rotation.y = -a;
    g.scale.y = 1.4;
    scene.add(g);
  }
  const ball = p.one('ball', '#c81e1e', [0, 0, 0], 0.19, [0, 0, 0], { rough: 0.3 });
  const mark = p.one('ring', '#fde047', [0, 0.04, 0], 0.75, [Math.PI / 2, 0, 0], { glow: 1 });
  mark.castShadow = false;
  scene.add(ball, mark);

  let s: Of<'cricket'> | null = null;
  /** The ball that was bowled last (the scene already shows the next one). */
  let was: Pick<Of<'cricket'>, 'line' | 'length'> = { line: 'middle', length: 'good' };
  let fired = -1;
  const look = new THREE.Vector3(0, 1, -9);
  const aim = new THREE.Vector3();
  const hit = new THREE.Vector3();
  const end = new THREE.Vector3();
  const LAST = 2;
  return {
    view(tall) {
      camera.fov = tall ? 40 : 30;
      camera.position.set(0.55, 2.9, 7.4);
    },
    set(next, fresh) {
      if (s && !fresh) was = { line: next.line, length: next.length };
      else if (s) was = { line: s.line, length: s.length };
      s = next;
    },
    frame(dt, t, since, time) {
      if (!s) return;
      const stroke = s.shot && since < LAST && s.release === null ? s.shot : null;
      const f = s.release === null ? -1 : (t - s.release) / s.travel;
      const path = (b: typeof was, q: number, out: THREE.Vector3) => {
        const z = lerp(-17, -0.25, q);
        const bz = BOUNCE[b.length];
        const k = (z + 17) / (bz + 17);
        const x = lerp(0.3, LINE[b.line], clamp01(q * 1.05));
        const y =
          k < 1
            ? lerp(2.15, 0.09, k * k)
            : lerp(0.09, HEIGHT[b.length], Math.pow((z - bz) / (-0.25 - bz), 0.8));
        return out.set(x, y, z);
      };
      ball.visible = f >= 0 || !!stroke;
      mark.visible = f >= 0 && f < 1.1;
      if (mark.visible) {
        mark.position.set(LINE[s.line], 0.05, BOUNCE[s.length]);
        mark.scale.setScalar(0.75 + (w.calm ? 0 : Math.sin(time * 12) * 0.07));
      }
      if (f >= 0) path(s, Math.min(f, 1.25), ball.position);

      // The bowler runs in for 0.9 s and follows through.
      const run = s.release === null ? (stroke ? 1 : 0) : clamp01(1 - (s.release - t) / 900);
      bowler.g.position.set(0.45, 0, lerp(-25.5, -18, run));
      const running = s.release !== null && f < 0;
      bowler.run(time, running ? 1 : 0);
      if (s.release !== null) bowler.armR.rotation.x = f < 0 ? (run > 0.75 ? lerp(-3.4, 0, (1 - run) * 4) : -Math.sin(time * 13)) : lerp(-3.4, -6, clamp01(f * 3)); // prettier-ignore

      // The bat: lifted while the ball comes, then through the stroke.
      const kind = s.shot?.shot;
      const wind = f >= 0 ? clamp01(f * 1.6) : 0;
      if (stroke && kind && kind !== 'leave') {
        const q = clamp01(since / 0.24);
        const flatBat = kind === 'cut' || kind === 'pull';
        swing.rotation.set(flatBat ? 1.35 : 0.3, 0, 0);
        if (flatBat)
          swing.rotation.y = lerp(kind === 'cut' ? -1.9 : -1.7, kind === 'cut' ? 0.4 : 2.1, q); // prettier-ignore
        else swing.rotation.z = lerp(1.5, kind === 'loft' ? -2.5 : -1.7, q);
      } else {
        swing.rotation.set(0.15, 0, damp(swing.rotation.z, stroke ? 1.7 : wind * 1.35, 12, dt));
        swing.rotation.y = 0;
      }

      if (stroke) {
        path(was, 1, hit);
        const q = clamp01(since / (stroke.runs === 6 ? 1.7 : 1.4));
        if (stroke.end === 'hit' || stroke.end === 'caught') {
          const far = stroke.end === 'caught' ? 44 : [5, 17, 28, 38, 64, 64, 84][stroke.runs]!;
          const turn = kind === 'cut' ? 1.15 : kind === 'pull' ? -1.15 : stroke.n % 2 ? 0.18 : -0.2;
          end.set(Math.sin(turn) * far, 0.1, -Math.cos(turn) * far);
          if (stroke.end === 'caught') end.set(...([field[kind === 'cut' ? 1 : kind === 'pull' ? 0 : 6]![0], 1.7, field[kind === 'cut' ? 1 : kind === 'pull' ? 0 : 6]![1] + 0.5] as const)); // prettier-ignore
          const e = 1 - (1 - q) * (1 - q);
          ball.position.lerpVectors(hit, end, stroke.runs === 6 || stroke.end === 'caught' ? q : e);
          const high = stroke.end === 'caught' ? 9 : stroke.runs === 6 ? 17 : 0;
          ball.position.y = high
            ? lerp(hit.y, end.y, q) + Math.sin(q * Math.PI) * high
            : Math.max(0.1, hit.y * (1 - q * 5) + Math.abs(Math.sin(q * 14)) * 0.5 * (1 - q));
        } else {
          // Past the bat, onto the stumps when it is out.
          const stop = stroke.end === 'bowled' ? 0.85 : 6;
          const x = stroke.end === 'bowled' ? 0 : hit.x;
          ball.position.set(lerp(hit.x, x, clamp01(since * 8)), hit.y, Math.min(stop, hit.z + since * 16)); // prettier-ignore
        }
        if (fired !== stroke.n) {
          fired = stroke.n;
          if (stroke.end === 'hit') sparks.burst(hit, stroke.runs >= 4 ? '#fde047' : '#ffffff', stroke.runs >= 4 ? 24 : 8, 4); // prettier-ignore
          if (stroke.end === 'bowled') sparks.burst(aim.set(0, 0.7, 0.9), '#f59e0b', 18, 4);
        }
      }
      const broken = stroke?.end === 'bowled' ? clamp01((since - 0.06) / 0.6) : 0;
      near.sticks.forEach((g, i) => {
        g.rotation.set(1.25 * broken, 0, (1 - i) * 0.5 * broken);
        g.position.y = Math.sin(broken * Math.PI) * 0.3;
      });
      near.bail.position.set(broken * 0.5, 0.77 + Math.sin(broken * Math.PI) * 0.7 - broken * 0.7, near.z + broken * 0.9); // prettier-ignore
      men.forEach((m, i) => {
        const joy = stroke && (stroke.end === 'bowled' || (stroke.end === 'caught' && since > 1.3));
        const a = joy ? -2.8 : 0;
        m.armL.rotation.x = damp(m.armL.rotation.x, a, 8, dt);
        m.armR.rotation.x = damp(m.armR.rotation.x, a, 8, dt);
        m.g.position.y = joy && !w.calm ? Math.abs(Math.sin(time * 7 + i)) * 0.3 : 0;
      });
      // The camera follows a good hit a little.
      aim.set(0, 1, -9);
      if (stroke && stroke.end !== 'bowled' && !w.calm)
        aim.set(ball.position.x * 0.45, 1 + ball.position.y * 0.36, Math.min(-9, ball.position.z * 0.6)); // prettier-ignore
      const r = w.calm ? 1 : 1 - Math.exp(-5 * dt);
      look.lerp(aim, r);
      camera.lookAt(look);
    },
  };
}

// ------------------------------------------------------------------ drag race

const STRIP = 190;
function dragAct(w: World): Act<'drag'> {
  const { p, scene, camera, sparks } = w;
  scene.background = skyTexture(['#2b1055', '#c0436f', '#ffb36b']);
  scene.fog = new THREE.Fog('#f08a6a', 60, 210);
  daylight(scene, { sky: '#ffd3e0', ground: '#3a3350', sun: '#ffd9a8', power: 2.5, from: [-8, 12, 6], size: 16 }); // prettier-ignore
  const ground = p.one('box', '#6b4a5e', [0, -0.3, -STRIP / 2], [220, 0.5, STRIP + 260], [0, 0, 0], { rough: 1 }); // prettier-ignore
  const road = p.one('box', '#33343f', [0, -0.03, -STRIP / 2], [10.4, 0.06, STRIP + 160], [0, 0, 0], { rough: 0.85 }); // prettier-ignore
  scene.add(ground, road);
  const many = (g: THREE.BufferGeometry, color: string, at: [number, number, number][], f = {}) => {
    const m = new THREE.InstancedMesh(g, p.mat(color, f), at.length);
    at.forEach((q, i) => m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(...q)));
    m.frustumCulled = false;
    scene.add(m);
  };
  const every = (step: number, x: number[], y: number) =>
    Array.from({ length: Math.ceil((STRIP + 60) / step) }, (_, i) =>
      x.map((k) => [k, y, 10 - i * step] as [number, number, number]),
    ).flat();
  const own: THREE.BufferGeometry[] = [];
  const box = (a: number, b: number, c: number) => {
    const g = new THREE.BoxGeometry(a, b, c);
    own.push(g);
    return g;
  };
  many(box(0.16, 0.02, 2.4), '#f8fafc', every(5, [0], 0.012));
  many(box(0.3, 0.9, 5.6), '#e2e8f0', every(6, [-5.9, 5.9], 0.45));
  many(box(0.32, 0.22, 5.6), '#ef4444', every(12, [-5.9, 5.9], 0.98), { glow: 0.3 });
  many(box(0.16, 7, 0.16), '#64748b', every(20, [-7, 7], 3.5));
  many(box(1.5, 0.16, 0.4), '#fff1c9', every(20, [-6.4, 6.4], 7), { glow: 1.8 });
  for (let i = 0; i < 3; i++)
    for (const k of [-1, 1]) {
      const g = grandstand(w, 44, 5);
      g.position.set(k * 10.5, 0, -18 - i * 58);
      g.rotation.y = (-k * Math.PI) / 2;
      scene.add(g);
    }
  // Finish: a chequered line under a gate.
  const check = canvasTexture(256, 32, (c) => {
    for (let x = 0; x < 16; x++)
      for (let y = 0; y < 2; y++) {
        c.fillStyle = (x + y) % 2 ? '#111827' : '#ffffff';
        c.fillRect(x * 16, y * 16, 16, 16);
      }
  });
  const checks = new THREE.MeshStandardMaterial({ map: check });
  const flag = new THREE.Mesh(p.shape('plane'), checks);
  flag.rotation.x = -Math.PI / 2;
  flag.scale.set(10.4, 1.6, 1);
  flag.position.set(0, 0.02, -STRIP);
  const gate = new THREE.Mesh(p.shape('plane'), checks);
  gate.scale.set(11.8, 1.3, 1);
  gate.position.set(0, 5.6, -STRIP + 0.2);
  scene.add(flag, gate);
  for (const x of [-5.8, 5.8]) scene.add(p.one('box', '#f8fafc', [x, 3, -STRIP], [0.4, 6.2, 0.4]));
  // The start lights.
  const lamp = (color: string, y: number, x: number) => {
    const m = new THREE.Mesh(p.shape('ball'), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0 })); // prettier-ignore
    m.scale.set(0.42, 0.42, 0.2);
    m.position.set(x, y, -5.8);
    scene.add(m);
    return m;
  };
  scene.add(p.one('box', '#111827', [0, 1.55, -6], [1.25, 2.6, 0.3]));
  const lamps = [2.4, 1.9, 1.4].map((y) => [-0.3, 0.3].map((x) => lamp('#ef4444', y, x)));
  const greens = [-0.3, 0.3].map((x) => lamp('#22c55e', 0.8, x));

  const you = p.group(racer(p, '#2563eb'));
  const rival = p.group(coupe(p, '#dc2626'));
  const flames = [-0.35, 0.35].map((x) => {
    const m = p.one('cone', '#38bdf8', [x, 0.5, 2.9], [0.34, 1.5, 0.34], [Math.PI / 2, 0, 0], { glow: 2 }); // prettier-ignore
    m.castShadow = false;
    you.add(m);
    return m;
  });
  scene.add(you, rival);

  // The rev counter.
  const dial = new THREE.Group();
  const face = new THREE.Mesh(p.shape('plane'), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false })); // prettier-ignore
  const needle = new THREE.Group();
  const hand = new THREE.Mesh(p.shape('plane'), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, toneMapped: false })); // prettier-ignore
  hand.scale.set(0.045, 0.38, 1);
  hand.position.y = 0.17;
  needle.add(hand);
  dial.add(face, needle);
  hud(w, dial);
  hand.renderOrder = 11;
  const TOP = 1.08;
  /** Where a rev count sits on the dial: 0 at half past seven, all the way round to half past four. */
  const angle = (v: number) => Math.PI * (0.75 - (1.5 * v) / TOP);
  let drawn = '';
  const paintDial = (s: Of<'drag'>) => {
    const gear = s.launched ? String(Math.min(5, s.gear + 1)) : 'N';
    const key = `${gear}${s.band.join()}`;
    if (key === drawn) return;
    drawn = key;
    const mat = face.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.map = canvasTexture(256, 256, (c) => {
      c.translate(128, 128);
      c.beginPath();
      c.arc(0, 0, 124, 0, 7);
      c.fillStyle = 'rgba(8,12,28,.94)';
      c.fill();
      const arc = (a: number, b: number, color: string) => {
        c.beginPath();
        c.arc(0, 0, 100, -angle(a) - Math.PI / 2, -angle(b) - Math.PI / 2);
        c.lineWidth = 24;
        c.strokeStyle = color;
        c.stroke();
      };
      arc(0, s.band[0], '#3b82f6');
      arc(s.band[0], s.band[1], '#22c55e');
      arc(s.band[1], TOP, '#ef4444');
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.font = '500 64px -apple-system, "Segoe UI", Roboto, sans-serif';
      c.fillText(gear, 0, 92);
    });
    mat.needsUpdate = true;
  };

  let s: Of<'drag'> | null = null;
  let [a, b, revs, wide] = [0, 0, 0, 0];
  let ended = false;
  let tall = false;
  const at = new THREE.Vector3();
  return {
    view(t) {
      tall = t;
      dial.position.set(0, tall ? -1.12 : -0.93, -5);
      dial.scale.setScalar(tall ? 1.15 : 0.95);
    },
    set(next) {
      s = next;
      paintDial(s);
    },
    frame(dt, t, _since, time) {
      if (!s) return;
      const before = a;
      a = damp(a, s.you, s.over ? 2.5 : 7, dt);
      b = damp(b, s.rival, s.over ? 2.5 : 7, dt);
      const pace = clamp01(((a - before) / Math.max(dt, 0.001)) * 7);
      const shake = w.calm ? 0 : pace * 0.02 * Math.sin(time * 60);
      you.position.set(-2.3, Math.abs(shake), -a * (STRIP + 6));
      // Side by side for most of the way: the gap grows to its real size at the line.
      const gap = (b - a) * lerp(0.3, 1, s.over ? 1 : Math.pow(a, 5));
      rival.position.set(2.3, 0, -(a + gap) * (STRIP + 6));
      you.rotation.x = damp(you.rotation.x, pace * 0.025, 5, dt);
      const n = t >= s.green ? 4 : Math.max(0, Math.floor((t - s.green) / 500) + 4);
      lamps.forEach((row, i) => row.forEach((m) => ((m.material as THREE.MeshStandardMaterial).emissiveIntensity = n > i && n < 4 ? 2 : 0))); // prettier-ignore
      for (const g of greens) (g.material as THREE.MeshStandardMaterial).emissiveIntensity = n === 4 ? 2.4 : 0; // prettier-ignore
      for (const m of flames) {
        m.visible = s.nitro;
        m.scale.y = 1.4 + (w.calm ? 0 : Math.sin(time * 50) * 0.3);
      }
      if (s.launched && !s.over && a < 0.05 && !w.calm && Math.random() < 0.5) sparks.burst(at.set(-2.3, 0.2, you.position.z + 1.7), '#8b8b99', 3, 2, 1); // prettier-ignore
      if (s.over && !ended && a > 0.97) {
        ended = true;
        if (s.won) for (const c of ['#fde047', '#60a5fa', '#f472b6']) sparks.burst(at.set(-2.3, 2.5, -STRIP - 4), c, w.low ? 14 : 30, 8, 4); // prettier-ignore
      }
      if (!s.over) ended = false;
      revs = damp(revs, s.launched ? s.revs : 0.12, 16, dt);
      needle.rotation.z = angle(Math.min(TOP, revs));
      wide = damp(wide, w.calm ? 0 : pace * 9, 3, dt);
      const fov = (tall ? 62 : 46) + wide;
      if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
        // The dial keeps its size while the view widens.
        const k = Math.tan((fov * Math.PI) / 360) / Math.tan(((tall ? 62 : 46) * Math.PI) / 360);
        const size = tall ? 1.75 : 1.05;
        dial.scale.setScalar(size * k);
        dial.position.set(0, (tall ? -1.95 : -1.45) * k, -5);
      }
      const z = you.position.z;
      camera.position.set(0.2, 3.1, z + 8.6);
      camera.lookAt(-0.1, 0.9, z - 9);
    },
  };
}

// ------------------------------------------------------------------ the picture

const MAKE = { penalty: penaltyAct, cricket: cricketAct, drag: dragAct } as const;

export function arenaPicture(
  host: HTMLElement,
  kind: Kind,
  look: BoardLook,
  input: TableInput,
): TablePicture {
  const box = document.createElement('div');
  box.className = 'gb-3d on';
  box.style.cssText = 'position:absolute;inset:0';
  host.prepend(box);
  let act: Act<Kind> | null = null;
  let time = 0;
  let now: SceneStage | null = null;
  let seen = 0;
  let shotN: number | null = null;
  let shotAt = -99;
  let scene: Scene | null = null;
  let off = false;
  const sparks = new Sparks(360, 0.34);
  const st = createStage(box, {
    background: '#0b1020',
    want: look.quality,
    sharp: 1.25,
    shadows: true,
    onLost: input.failed,
    frame(dt) {
      time += dt;
      if (!act || !now) return;
      // Between two pictures from the game the clock runs on here, but never far ahead (a pause).
      const t = now.now + Math.min(600, performance.now() - seen);
      act.frame(dt, t, time - shotAt, time);
      sparks.update(dt);
    },
  });
  st.scene.add(sparks.points);
  const w: World = { scene: st.scene, camera: st.camera, p: new Parts(), sparks, low: st.quality() === 'low', calm: look.calm }; // prettier-ignore
  try {
    act = MAKE[kind](w) as unknown as Act<Kind>;
  } catch (e) {
    st.dispose();
    box.remove();
    throw e;
  }
  let wasWide = 0;
  const size = () => {
    const wide = host.clientWidth;
    if (!wide || wide === wasWide) return;
    wasWide = wide;
    const tall = wide < 520;
    input.height(Math.round(Math.min(input.maxHeight(), wide * (tall ? 1 : 0.6))));
    act!.view(tall);
    st.camera.updateProjectionMatrix();
  };
  size();
  const ro = new ResizeObserver(size);
  ro.observe(host);

  const ray = new THREE.Raycaster();
  const at = new THREE.Vector2();
  const idAt = (e: PointerEvent) => {
    if (!act?.taps) return null;
    const r = st.canvas.getBoundingClientRect();
    at.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(at, st.camera);
    const hit = ray.intersectObjects(act.taps.map((x) => x.obj))[0];
    const tap = hit && act.taps.find((x) => x.obj === hit.object);
    return tap ? `g${tap.grid}:${tap.cell}` : null;
  };
  const actionOf = (id: string | null) => {
    if (!id || off) return undefined;
    const [g, c] = id.slice(1).split(':').map(Number);
    return scene?.grids?.[g!]?.cells[c!]?.action;
  };
  const down = (e: PointerEvent) => {
    if (off || e.button) return;
    const action =
      actionOf(idAt(e)) ??
      scene?.controls?.find((c) => c.tone === 'primary' && !c.disabled)?.action;
    if (action === undefined) return;
    e.preventDefault();
    input.act(action);
  };
  let key: string | null = null;
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const id = idAt(e);
    const on = actionOf(id) !== undefined;
    act?.over?.(on ? id : key);
    st.canvas.style.cursor = on ? 'pointer' : 'default';
  };
  const out = () => act?.over?.(key);
  st.canvas.addEventListener('pointerdown', down);
  st.canvas.addEventListener('pointermove', move);
  st.canvas.addEventListener('pointerleave', out);
  // A finger on the picture may still scroll the page.
  st.canvas.style.touchAction = 'manipulation';

  return {
    set(next, disabled) {
      scene = next;
      off = disabled;
      const s = next.stage;
      if (s && s.kind === kind) {
        const n = 'shot' in s ? (s.shot?.n ?? 0) : 0;
        const fresh = shotN !== null && n !== shotN && n > 0;
        // A game picked up again does not play its last kick once more.
        if (fresh) shotAt = time;
        shotN = n;
        now = s;
        seen = performance.now();
        act!.set(s, fresh);
      }
      return { prompt: false, hero: false, grids: true, buttons: false };
    },
    focus(id) {
      key = id;
      act?.over?.(id);
    },
    dispose() {
      ro.disconnect();
      st.dispose();
      box.remove();
    },
  };
}
