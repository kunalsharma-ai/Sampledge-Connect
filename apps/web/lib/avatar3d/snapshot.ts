import * as THREE from 'three';
import {
  AVATAR_3D_VERSION,
  putOn,
  worn,
  type AvatarFigure,
  type AvatarShot as Shot,
} from '@sampledge/contracts';
import { ASSET_BASE, Assets, Figure } from './figure';
import { addLights, studioEnvironment } from './light';
import { gripping, makeSeat, wearGear } from './gear';
import { MOVES, moveAt, stillOf } from './moves';
import { EXPRESSIONS, LOOP_S, POSE_PROPS, poseAt } from './poses';
import { heartEyes, holdProp } from './props';
import { drawPlace } from './stage';

/**
 * Pictures of 3D avatars for lists, chats, stickers and profile photos. One hidden renderer
 * draws them one at a time; each picture is kept on the device, so it is drawn only once.
 */

const STILL = 384;
const FRAME = 256;
const FRAMES = 12;
/** Head to toe is taller than wide. */
const FULL = [900, 1200] as const;
const KEEP = 800;
/** Signing out empties every `avatar3d-` store (lib/auth.tsx). */
const STORE = `avatar3d-${AVATAR_3D_VERSION}`;

let assets: Assets | null = null;
/** Shapes, clothes and textures, shared by the pictures and the studio. */
export const sharedAssets = () => (assets ??= new Assets(ASSET_BASE));

let able: boolean | null = null;
/**
 * Whether this browser can draw 3D at all. Without it people see the drawn avatar. `again` asks
 * the browser once more, for somebody who has just changed a setting.
 */
export function can3d(again = false) {
  if (able !== null && !again) return able;
  if (typeof document === 'undefined' || typeof DecompressionStream === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return (able = !!gl);
}

async function keyOf(s: Shot) {
  const text = JSON.stringify([s.spec, s.pose, s.expression, s.motion, s.view, s.hat ?? null]);
  if (!globalThis.crypto?.subtle) return text;
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------- kept on the device

const memory = new Map<string, AvatarFigure>();
const address = (key: string) => `/avatar3d-pictures/${key}`;
async function recall(key: string) {
  if (typeof caches === 'undefined') return null;
  const hit = await caches
    .open(STORE)
    .then((c) => c.match(address(key)))
    .catch(() => undefined);
  return hit ? ((await hit.json()) as AvatarFigure) : null;
}
let sinceTrim = 0;
async function keep(key: string, f: AvatarFigure) {
  if (typeof caches === 'undefined') return;
  try {
    const c = await caches.open(STORE);
    await c.put(address(key), new Response(JSON.stringify(f)));
    if (++sinceTrim < 40) return;
    sinceTrim = 0;
    const all = await c.keys();
    await Promise.all(all.slice(0, Math.max(0, all.length - KEEP)).map((k) => c.delete(k)));
  } catch {
    // Private windows and full disks: the picture is simply drawn again next time.
  }
}
// ---------------------------------------------------------------- the hidden renderer

interface Job {
  shot: Shot;
  key: string;
  who: string;
  done: (f: AvatarFigure) => void;
  fail: (e: unknown) => void;
}
const queue: Job[] = [];
const wanted = new Map<string, Promise<AvatarFigure>>();
let running = false;
let studio: { r: THREE.WebGLRenderer; env: THREE.Texture } | null = null;
let person: { who: string; f: Figure } | null = null;
let rest: ReturnType<typeof setTimeout> | null = null;

function openStudio() {
  if (studio) return studio;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 0.92;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  studio = { r, env: studioEnvironment(r) };
  return studio;
}
/** Browsers allow few 3D contexts, so this one closes when nobody needs pictures. */
function closeStudio() {
  person?.f.dispose();
  person = null;
  if (!studio) return;
  studio.env.dispose();
  studio.r.dispose();
  studio.r.forceContextLoss();
  studio = null;
}

async function draw(job: Job): Promise<AvatarFigure> {
  const { shot } = job;
  const { r, env } = openStudio();
  if (person?.who !== job.who) {
    person?.f.dispose();
    person = null;
    const spec = shot.hat ? putOn(shot.spec, 'head', worn(`head-${shot.hat}`)) : shot.spec;
    person = { who: job.who, f: await Figure.build(sharedAssets(), spec) };
  }
  const { f } = person;
  const scene = new THREE.Scene();
  scene.environment = env;
  // Moves are seen from their best side, as in the studio.
  const full = shot.view === 'full';
  const move = full && shot.spec.move && MOVES[shot.spec.move] ? shot.spec.move : null;
  const turner = new THREE.Group();
  turner.rotation.y = THREE.MathUtils.degToRad((move && MOVES[move]!.view?.yaw) || 0);
  turner.add(f.group);
  scene.add(turner);
  addLights(scene, shot.spec.light as never, f.rig.height, 1024);
  const look = EXPRESSIONS[shot.expression];
  f.setFace(look.face);
  f.look(...(look.gaze ?? [0, 0]));
  const prop = holdProp(f, (!move && POSE_PROPS[shot.pose]) || null);
  const gear = wearGear(f, shot.spec.gear, !prop);
  const seat = move && MOVES[move]!.seat ? makeSeat(f) : null;
  const hearts = shot.expression === 'heart-eyes' ? heartEyes(f) : null;
  const moving = shot.motion !== 'none';
  const count = moving ? FRAMES : 1;
  const size = moving ? FRAME : STILL;
  const [w, h] = full ? FULL : [size, size];
  const set = (i: number) => {
    f.rig.apply(gripping(move ? moveAt(move, stillOf(move)) : poseAt(shot.pose, i / count, shot.motion), prop ? undefined : shot.spec.gear)); // prettier-ignore
    prop?.follow();
    gear?.follow(1.3);
  };
  set(0);
  const { cam, face } = full ? frameFull(f, w / h) : frame(f, shot.view, count, set);
  r.setPixelRatio(1);
  r.setSize(w, h, false);
  const out = document.createElement('canvas');
  out.width = w * count;
  out.height = h;
  const g = out.getContext('2d')!;
  // Portraits show the chosen place; the plain studio leaves room for the picture backgrounds.
  if (shot.view === 'portrait' && shot.spec.stage !== 'studio' && !moving)
    await drawPlace(g, shot.spec.stage, size);
  for (let i = 0; i < count; i++) {
    set(i);
    r.render(scene, cam);
    g.drawImage(r.domElement, i * size, 0);
  }
  prop?.dispose();
  gear?.dispose();
  seat?.dispose();
  hearts?.dispose();
  f.group.removeFromParent();
  scene.traverse((o) => o instanceof THREE.DirectionalLight && o.dispose());
  // Safari writes PNG when it cannot write WebP; both keep the see-through background.
  const href = out.toDataURL('image/webp', 0.86);
  return { href, face, ...(moving ? { frames: count, seconds: LOOP_S[shot.motion] } : null) };
}

/** The whole person, with what they wear and hold, in the middle of the picture. */
function frameFull(f: Figure, aspect: number) {
  f.group.updateWorldMatrix(true, true);
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  for (const b of f.rig.bones) box.expandByPoint(b.getWorldPosition(v));
  // Bones end inside the body.
  box.expandByScalar(0.09);
  box.max.y = Math.max(box.max.y, f.rig.bone('head').getWorldPosition(v).y + f.crown - f.rig.p('head').y); // prettier-ignore
  // Wings and swords count, light and sparks around the body only a little.
  const most = box.clone().expandByScalar(0.32);
  const all = box.clone();
  f.group.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o instanceof THREE.SkinnedMesh)) all.expandByObject(o);
  });
  box.copy(all.intersect(most));
  const mid = box.getCenter(new THREE.Vector3());
  const tall = Math.max(box.max.y - box.min.y, (box.max.x - box.min.x) / aspect) * 1.06;
  const fov = 20;
  const dist = tall / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2)) + (box.max.z - mid.z);
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 20);
  cam.position.set(mid.x + dist * 0.06, mid.y + dist * 0.03, mid.z + dist);
  cam.lookAt(mid);
  cam.updateMatrixWorld();
  return { cam, face: { x: 256, y: 256, k: 1 } };
}

/** A camera that fits the head and wherever the hands go, the same for every frame. */
export function frame(f: Figure, view: Shot['view'], count: number, set: (i: number) => void) {
  const v = new THREE.Vector3();
  const at = (bone: string) => f.group.worldToLocal(f.rig.bone(bone).getWorldPosition(v));
  const head = f.rig.p('head').y;
  const up = f.rig.height - head;
  let top = Math.max(f.rig.height, f.crown);
  let wide = f.rig.shoulder * (view === 'portrait' ? 0.72 : 0.95);
  let low = head - up * (view === 'portrait' ? 1.15 : 2.35);
  for (let i = 0; i < count; i++) {
    set(i);
    f.group.updateMatrixWorld(true);
    top = Math.max(top, at('head').y + Math.max(f.crown - head, up));
    for (const s of ['L', 'R'])
      for (const b of ['finger3-3', 'finger1-3', 'lowerarm01']) {
        const q = at(`${b}.${s}`);
        // What is held in front of the body is part of the picture.
        if (view === 'sticker' && b !== 'lowerarm01' && q.z > 0.16) low = Math.min(low, q.y - 0.2);
        // Hands hanging by the side are not.
        if (q.y < low + 0.1) continue;
        top = Math.max(top, q.y + 0.03);
        wide = Math.max(wide, Math.abs(q.x) + 0.05);
      }
  }
  set(0);
  f.group.updateMatrixWorld(true);
  const air = view === 'portrait' ? 0.1 : 0.12;
  const size = Math.max((top - low) / (1 - air), wide * 2);
  const y = low + size / 2;
  const fov = 20;
  const dist = size / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const cam = new THREE.PerspectiveCamera(fov, 1, 0.1, 12);
  // A little to the side: faces read better than straight on.
  cam.position.set(dist * 0.1, y + dist * 0.02, dist);
  cam.lookAt(0, y, 0);
  cam.updateMatrixWorld();
  const e = at('head').clone();
  e.y += up * 0.42;
  e.z += 0.09;
  const p = e.project(cam);
  // The drawn face is about 200 px wide in its 512 px square; a real one is about 15 cm.
  const face = { x: (p.x + 1) * 256, y: (1 - p.y) * 256, k: ((0.15 / size) * 512) / 196 };
  return { cam, face };
}

async function work() {
  if (running) return;
  running = true;
  if (rest) clearTimeout(rest);
  while (queue.length) {
    // Everything wanted of the person already built comes first.
    const mine = queue.findIndex((j) => j.who === person?.who);
    const job = queue.splice(Math.max(0, mine), 1)[0]!;
    try {
      const f = await draw(job);
      void keep(job.key, f);
      job.done(f);
    } catch (e) {
      job.fail(e);
    }
    // Leave the page time to scroll and answer taps between pictures.
    await new Promise((r) => setTimeout(r, 4));
  }
  running = false;
  rest = setTimeout(closeStudio, 20_000);
}

/** The picture if it is in memory already. */
export const readyShot = (id: string) => memory.get(id) ?? null;
/** Cheap name of a shot for React keys and memory. */
export const shotId = (s: Shot) =>
  JSON.stringify([s.spec, s.pose, s.expression, s.motion, s.view, s.hat ?? null]);

/** Draws (or finds) one picture. Asking twice for the same one draws it once. */
export function shoot(shot: Shot): Promise<AvatarFigure> {
  const id = shotId(shot);
  let p = wanted.get(id);
  if (p) return p;
  p = (async () => {
    const key = await keyOf(shot);
    const known = await recall(key);
    const f =
      known ??
      (await new Promise<AvatarFigure>((done, fail) => {
        const who = JSON.stringify([shot.spec, shot.hat ?? null]);
        queue.push({ shot, key, who, done, fail });
        void work();
      }));
    memory.set(id, f);
    if (memory.size > 300) memory.delete(memory.keys().next().value!);
    return f;
  })();
  wanted.set(id, p);
  p.catch(() => {}).finally(() => wanted.delete(id));
  return p;
}
