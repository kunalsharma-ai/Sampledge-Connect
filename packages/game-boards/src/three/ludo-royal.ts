/**
 * Ludo Royal (docs/games-3d.md): our Ludo drawn as a walnut and brass board with turned pawns
 * and an ivory die. The look and the animations come from the Ludo Royal 3D design supplied for
 * SampConnect; the rules, turns and dice are our own (contracts games-party.ts), so this scene
 * only shows positions it is given and never decides anything.
 */
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LUDO_GOAL, ludoMoves, type LudoState } from '@sampledge/contracts';
import { Sound } from '../kit.js';
import { ludoChanges, ludoPath, ludoSpot, type LudoBoardState } from '../ludo.js';
import { getLook } from '../look.js';
import { Sparks, THREE, createStage } from './kit.js';
import {
  BOARD_TOP_Y,
  DICE_FACE_EULERS,
  DIE_SIZE,
  buildIvoryDie,
  buildLudoBoard,
  buildPawnToken,
  createSharedPawnAssets,
  type TokenRig,
} from './ludo-pieces.js';
import { LUDO_PALETTE } from './ludo-textures.js';

export type LudoCamera = 'tilted' | 'top' | 'low';
const CAMERAS: Record<LudoCamera, [number, number, number]> = {
  tilted: [0, 16.5, 14],
  top: [0, 21.5, 3.5],
  low: [11, 8.5, 14.5],
};
const YARD: [number, number][] = [[2.5, 2.5], [2.5, 11.5], [11.5, 11.5], [11.5, 2.5]]; // prettier-ignore
const damp = THREE.MathUtils.damp;
const world = ([r, c]: [number, number]) => ({ x: c - 7, z: r - 7 });
/** The four finished pawns stand inside their own triangle in the middle. */
const HOME = [[-0.52, 0], [0, 0], [0.52, 0], [0, 0.34]] as const; // prettier-ignore
function restingPlace(quad: number, i: number, p: number) {
  if (p !== LUDO_GOAL) return world(ludoSpot(quad, i, p));
  const [side, inward] = HOME[i]!;
  const out = -1.05 + inward;
  return [
    { x: out, z: side },
    { x: side, z: out },
    { x: -out, z: side },
    { x: side, z: -out },
  ][quad]!;
}

interface Hop {
  path: { x: number; z: number }[];
  from: { x: number; z: number };
  t: number;
  /** Seconds per square, and how high it jumps. */
  each: number;
  high: number;
  wait: number;
  done?: () => void;
}

export interface LudoRoyalView {
  set(s: LudoBoardState): void;
  camera(c: LudoCamera): void;
  key(key: string, down: boolean): boolean;
  dispose(): void;
}

export function mountLudoRoyal(o: {
  host: HTMLElement;
  act: (move: object) => void;
  muted?: () => boolean;
  onLost: () => void;
}): LudoRoyalView {
  const sound = new Sound(o.muted);
  const calm = getLook().calm;
  let s: LudoBoardState | null = null;
  let aim: [number, number, number] | null = [...CAMERAS.tilted];
  let time = 0;
  let hovered: string | null = null;
  const pawns = new Map<string, { rig: TokenRig; rest: { x: number; z: number }; scale: number }>();
  const hops = new Map<string, Hop>();
  const roll = { t: 1, spin: new THREE.Vector3(), face: new THREE.Quaternion(), over: 0 };

  const stage = createStage(o.host, {
    background: '#1c262c',
    fov: 40,
    want: getLook().quality,
    frame,
    onLost: o.onLost,
  });
  const { scene, camera, renderer, canvas } = stage;
  scene.fog = new THREE.Fog('#1c262c', 36, 78);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;
  pmrem.dispose();
  camera.position.set(...CAMERAS.top);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.2, 0.4);
  controls.enablePan = false;
  controls.enableZoom = true;
  controls.minDistance = 12;
  controls.maxDistance = 34;
  controls.maxPolarAngle = Math.PI / 2.22;
  controls.minPolarAngle = 0.08;
  controls.addEventListener('start', () => (aim = null));

  scene.add(new THREE.HemisphereLight('#C6DCF0', '#543C29', 0.95));
  const sun = new THREE.DirectionalLight('#FFF0D4', 2.05);
  sun.position.set(11, 22, 12);
  // Shadows only where there is a graphics card to draw them.
  renderer.shadowMap.enabled = sun.castShadow = stage.quality() !== 'low';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 4, far: 52, left: -12.5, right: 12.5, top: 12.5, bottom: -12.5 }); // prettier-ignore
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  const rim = new THREE.DirectionalLight('#8EBBE0', 0.72);
  rim.position.set(-14, 12, -13);
  scene.add(rim);

  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  scene.add(buildLudoBoard(anisotropy));
  const shared = createSharedPawnAssets();
  const die = buildIvoryDie(anisotropy);
  die.position.set(-4.5, BOARD_TOP_Y + DIE_SIZE / 2, -4.5);
  scene.add(die);
  const sparks = new Sparks(240, 0.5);
  scene.add(sparks.points);
  // A gold ring round the yard whose turn it is.
  const glow = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.07, 10, 56),
    new THREE.MeshBasicMaterial({ color: '#FFE082', transparent: true }),
  );
  glow.rotation.x = Math.PI / 2;
  glow.position.y = BOARD_TOP_Y + 0.06;
  scene.add(glow);

  const at = new THREE.Vector3();
  const burst = (p: { x: number; z: number }, quad: number, n: number) =>
    sparks.burst(at.set(p.x, BOARD_TOP_Y + 0.6, p.z), LUDO_PALETTE[quad]!.hex, n, 5, 4);
  const legal = () =>
    s?.myTurn && s.seat !== null && s.view.dice !== null && roll.t >= 1
      ? ludoMoves(s.view as LudoState, s.seat, s.view.dice).map((i) => `${s!.seat}.${i}`)
      : [];

  /** Where every pawn rests: pawns sharing a square stand round its middle. */
  function arrange(v: LudoBoardState['view']) {
    const squares = new Map<string, string[]>();
    v.tokens.forEach((toks, k) =>
      toks.forEach((p, i) => {
        const id = `${k}.${i}`;
        const pawn = pawns.get(id)!;
        pawn.rig.root.visible = p !== -2;
        pawn.rest = restingPlace(v.quads[k]!, i, p === -2 ? -1 : p);
        pawn.scale = p === LUDO_GOAL ? 0.62 : 1;
        if (p < 0 || p === LUDO_GOAL) return;
        const key = `${pawn.rest.x}.${pawn.rest.z}`;
        squares.set(key, [...(squares.get(key) ?? []), id]);
      }),
    );
    for (const ids of squares.values()) {
      if (ids.length < 2) continue;
      ids.forEach((id, k) => {
        const pawn = pawns.get(id)!;
        const a = (k / ids.length) * Math.PI * 2 + Math.PI / 4;
        const r = ids.length === 2 ? 0.24 : 0.28;
        pawn.rest = { x: pawn.rest.x + Math.cos(a) * r, z: pawn.rest.z + Math.sin(a) * r };
        pawn.scale = ids.length > 2 ? 0.68 : 0.78;
      });
    }
  }

  function frame(dt: number) {
    time += dt;
    if (aim) {
      // Narrow screens look from further away so the whole board fits.
      const far = Math.max(1, 1.15 / camera.aspect);
      camera.position.set(
        damp(camera.position.x, aim[0] * far, 4, dt),
        damp(camera.position.y, aim[1] * far, 4, dt),
        damp(camera.position.z, aim[2] * far, 4, dt),
      );
    }
    controls.update();
    if (!s) return;
    const v = s.view;
    const yard = world(YARD[v.quads[roll.t < 1 ? roll.over : v.turn]!]!);
    const rest = BOARD_TOP_Y + DIE_SIZE / 2;
    if (roll.t < 1) {
      // Thrown: two damped bounces, then it settles on its number.
      roll.t = Math.min(1, roll.t + dt / 0.8);
      const u = roll.t;
      die.position.set(yard.x, rest + (1 - u) ** 1.55 * Math.abs(Math.cos(u * Math.PI * 2.5)) * 3.4, yard.z); // prettier-ignore
      if (u < 0.72) {
        die.rotation.x += roll.spin.x * dt;
        die.rotation.y += roll.spin.y * dt;
        die.rotation.z += roll.spin.z * dt;
      } else die.quaternion.slerp(roll.face, 0.15 + ((u - 0.72) / 0.28) * 0.45);
      if (u >= 1) die.quaternion.copy(roll.face);
    } else {
      die.position.set(damp(die.position.x, yard.x, 5, dt), damp(die.position.y, rest, 6, dt), damp(die.position.z, yard.z, 5, dt)); // prettier-ignore
    }
    const turn = world(YARD[v.quads[v.turn]!]!);
    glow.visible = !v.finished.includes(v.turn);
    glow.position.set(turn.x, glow.position.y, turn.z);
    glow.material.opacity = 0.55 + Math.sin(time * 4) * 0.35;

    const can = legal();
    for (const [id, { rig, rest: to, scale }] of pawns) {
      const { root, visualGroup, selectRing, ringMat } = rig;
      const hop = hops.get(id);
      if (hop && (roll.t < 1 || (hop.wait -= dt) > 0)) continue;
      if (hop) {
        const last = hop.path.length === 1;
        const goal = last ? to : hop.path[0]!;
        hop.t = Math.min(1, hop.t + dt / hop.each);
        const e = hop.t < 0.5 ? 2 * hop.t * hop.t : 1 - (-2 * hop.t + 2) ** 2 / 2;
        const arc = Math.sin(hop.t * Math.PI);
        root.position.set(hop.from.x + (goal.x - hop.from.x) * e, BOARD_TOP_Y + arc * hop.high, hop.from.z + (goal.z - hop.from.z) * e); // prettier-ignore
        const stretch = 1 + arc * 0.14;
        visualGroup.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
        visualGroup.rotation.z = hop.high > 2 ? Math.sin(hop.t * Math.PI * 2) * 0.9 * (1 - hop.t) : 0; // prettier-ignore
        root.scale.setScalar(damp(root.scale.x, scale, 8, dt));
        if (hop.t >= 1) {
          hop.path.shift();
          hop.from = goal;
          hop.t = 0;
          sound.play('step');
          if (!hop.path.length) {
            hops.delete(id);
            visualGroup.scale.set(1, 1, 1);
            visualGroup.rotation.z = 0;
            hop.done?.();
          }
        }
        ringMat.opacity = 0;
        continue;
      }
      const on = can.includes(id);
      const over = on && hovered === id;
      const lift = over ? 0.42 : on ? 0.16 + Math.sin(time * 4.5) * 0.08 : 0;
      root.position.set(damp(root.position.x, to.x, 9, dt), damp(root.position.y, BOARD_TOP_Y + lift, 12, dt), damp(root.position.z, to.z, 9, dt)); // prettier-ignore
      root.scale.setScalar(damp(root.scale.x, scale, 9, dt));
      ringMat.opacity = damp(ringMat.opacity, over ? 1 : on ? 0.8 : 0, 10, dt);
      selectRing.scale.setScalar(on ? 1.1 + Math.sin(time * 4) * 0.08 : 1);
    }
    sparks.update(dt);
  }

  const ray = new THREE.Raycaster();
  ray.layers.set(1);
  const ndc = new THREE.Vector2();
  const pick = (e: PointerEvent): string | null => {
    const can = legal();
    if (!can.length) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(
      can.map((id) => pawns.get(id)!.rig.hitMesh),
      false,
    );
    return (hits[0]?.object.userData.tokenId as string | undefined) ?? null;
  };
  let from = { x: 0, y: 0 };
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) return;
    hovered = pick(e);
    canvas.style.cursor = hovered ? 'pointer' : 'grab';
  });
  canvas.addEventListener('pointerdown', (e) => (from = { x: e.clientX, y: e.clientY }));
  canvas.addEventListener('pointerup', (e) => {
    // A drag turns the board; only a tap picks a pawn.
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 7) return;
    const id = pick(e);
    if (id) o.act({ token: Number(id.split('.')[1]) });
  });

  return {
    set(next) {
      const v = next.view;
      const { roll: rolled, moves } = ludoChanges(s, next);
      if (!s) {
        v.tokens.forEach((toks, k) =>
          toks.forEach((_, i) => {
            const rig = buildPawnToken(`${k}.${i}`, v.quads[k]!, shared);
            scene.add(rig.root);
            pawns.set(`${k}.${i}`, { rig, rest: { x: 0, z: 0 }, scale: 1 });
          }),
        );
        arrange(v);
        for (const { rig, rest, scale } of pawns.values()) {
          rig.root.position.set(rest.x, BOARD_TOP_Y, rest.z);
          rig.root.scale.setScalar(scale);
        }
        if (v.dice) die.rotation.copy(DICE_FACE_EULERS[v.dice]!);
      } else arrange(v);
      if (rolled) {
        const way = () => (Math.random() > 0.5 ? 1 : -1) * (9 + Math.random() * 6);
        roll.over = v.last?.seat ?? v.turn;
        roll.t = calm ? 1 : 0;
        roll.spin.set(way(), way(), way());
        roll.face.setFromEuler(DICE_FACE_EULERS[rolled]!);
        if (calm) die.quaternion.copy(roll.face);
        sound.play('dice');
      }
      // The token that moves goes first; one it lands on is knocked home when it gets there.
      let arrive = 0;
      for (const m of [...moves].sort((a, b) => b.to - a.to)) {
        const pawn = pawns.get(m.id)!;
        if (m.to === -2 || calm) continue;
        const { x, z } = pawn.rig.root.position;
        const path = ludoPath(m.quad, m.i, m.from, m.to).map(world);
        const knocked = m.to === -1;
        const spot = { x, z };
        if (!knocked) arrive = Math.max(arrive, path.length * 0.17);
        else {
          setTimeout(() => {
            sound.play('stomp');
            burst(spot, m.quad, 34);
          }, arrive * 1000);
        }
        hops.set(m.id, {
          path,
          from: { x, z },
          t: 0,
          each: knocked ? 0.55 : m.from < 0 ? 0.34 : 0.17,
          high: knocked ? 3.2 : 0.92,
          wait: knocked ? arrive : 0,
          done:
            m.to === LUDO_GOAL
              ? () => {
                  sound.play('home');
                  burst(pawn.rest, m.quad, v.tokens.some((t) => t.every((p) => p === LUDO_GOAL)) ? 160 : 60); // prettier-ignore
                }
              : undefined,
        });
      }
      s = next;
    },
    camera(c) {
      aim = [...CAMERAS[c]];
    },
    key(key, down) {
      if (!s?.myTurn) return false;
      if (s.view.dice === null && (key === ' ' || key === 'Enter')) {
        if (down) o.act({ roll: true });
        return true;
      }
      const i = Number(key) - 1;
      if (s.view.dice === null || !(i >= 0 && i < 4)) return false;
      if (down && legal().includes(`${s.seat}.${i}`)) o.act({ token: i });
      return true;
    },
    dispose() {
      controls.dispose();
      env.dispose();
      stage.dispose();
      sound.close();
    },
  };
}
