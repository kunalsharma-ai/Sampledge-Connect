/**
 * Small pictures of every person, outfit, piece, hairstyle and beard for the studio's shelves,
 * drawn with the app's own engine on a neutral model. Runs in a browser (see run.cjs).
 */
import * as THREE from 'three';
import {
  BEARDS_3D, HAIR_3D, OUTFITS_3D, PEOPLE_3D, STAGES_3D, WARDROBE, WEAR_SLOTS, putOn, putOnOutfit, worn,
  type Avatar3dSpec, type WearSlot,
} from '@sampledge/contracts'; // prettier-ignore
import { Assets, Figure } from '../../../apps/web/lib/avatar3d/figure';
import { addLights, studioEnvironment } from '../../../apps/web/lib/avatar3d/light';
import { EXPRESSIONS, poseAt } from '../../../apps/web/lib/avatar3d/poses';
import { drawPlace } from '../../../apps/web/lib/avatar3d/stage';

/** Middle of the picture and how much of the body it shows (body heights), and the turn. */
type View = [y: number, span: number, yaw: number];
const FULL: View = [0.5, 1.08, 14];
const VIEWS: Record<WearSlot, View> = {
  top: [0.7, 0.5, 14],
  bottom: [0.29, 0.66, 14],
  dress: FULL,
  outer: [0.68, 0.58, 14],
  shoes: [0.055, 0.2, 38],
  head: [0.95, 0.27, 22],
  eyes: [0.925, 0.17, 24],
  ears: [0.91, 0.14, 72],
  neck: [0.76, 0.3, 8],
  wrist: [0, 0.15, 0],
  back: [0.68, 0.6, 155],
};
const LONG = /dupatta|garland|tie|lanyard|scarf|mala/;
const HERS = /dress-(?!thobe|shirt|overalls)|skirt|choli|kurti|blouse|crop|scoop|halter|fitted|lehenga|gown|boat|leggings|salwar|ears|bangles|hijab|flower|cat-eye|oversized|sun-hat|pearls|heart|choker|slim-trousers|flats|knee-boots/; // prettier-ignore
const LONG_HAIR = /bob|long|pony|bun|braid/;

const person = (id: string) => PEOPLE_3D.find((p) => p.id === id)!.spec;
const her = putOnOutfit(
  { ...person('sofia'), hair: { id: 'high-bun', color: '#3a241a', tips: null } },
  { top: worn('top-fitted-tee', { color: '#dddddd' }), bottom: worn('bottom-leggings', { color: '#8a8f98' }), shoes: worn('shoes-flats') },
); // prettier-ignore
const him = putOnOutfit(person('liam'), {
  top: worn('top-classic-tee', { color: '#dddddd' }),
  bottom: worn('bottom-chinos', { color: '#8a8f98' }),
  shoes: worn('shoes-sneakers'),
});
const model = (f: boolean): Avatar3dSpec => {
  const s = f ? her : him;
  return { ...s, light: 'soft', outfit: { ...s.outfit, head: null, eyes: null, ears: null, neck: null, wrist: null, back: null } }; // prettier-ignore
};

interface Item {
  id: string;
  spec: Avatar3dSpec;
  view: View;
  size: [number, number];
}
const SQUARE: [number, number] = [200, 200];
const TALL: [number, number] = [180, 260];
export const ITEMS: Item[] = [
  ...PEOPLE_3D.map((p) => ({ id: `person-${p.id}`, spec: p.spec, view: FULL, size: TALL })),
  ...OUTFITS_3D.map((o) => {
    const main = (o.outfit.dress ?? o.outfit.top)!.id;
    const f = HERS.test(main) || /turtleneck|sport-crop|anarkali/.test(main);
    return { id: `outfit-${o.id}`, spec: putOnOutfit(model(f), o.outfit), view: FULL, size: TALL };
  }),
  ...WEAR_SLOTS.flatMap((slot) =>
    WARDROBE[slot].map((w): Item => {
      const view: View = slot === 'neck' && LONG.test(w.id) ? [0.7, 0.5, 8] : VIEWS[slot];
      const size = slot === 'dress' ? TALL : SQUARE;
      return { id: w.id, spec: putOn(model(HERS.test(w.id)), slot, worn(w.id)), view, size };
    }),
  ),
  ...HAIR_3D.map((h): Item => {
    const f = LONG_HAIR.test(h.id);
    const view: View = /braid|pony/.test(h.id) ? [0.87, 0.38, 140] : /long-straight/.test(h.id) ? [0.85, 0.42, 25] : [0.925, 0.27, 28]; // prettier-ignore
    const hair = { id: h.id, color: '#6b4228', tips: null };
    return { id: `hair-${h.id}`, spec: { ...model(f), hair }, view, size: SQUARE };
  }),
  ...BEARDS_3D.map((b): Item => {
    const s = model(false);
    const skin = { ...s.skin, stubble: 0 };
    return { id: `beard-${b.id}`, spec: { ...s, skin, face: { ...s.face, beard: b.id } }, view: [0.9, 0.17, 24], size: SQUARE }; // prettier-ignore
  }),
];

let r: THREE.WebGLRenderer | null = null;
let env: THREE.Texture;
const assets = new Assets('/avatar3d');
/** Backgrounds, for the same shelves. */
export const PLACES = STAGES_3D.filter((p) => p.id !== 'studio').map((p) => `place-${p.id}`);
export async function placeThumb(id: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 200;
  await drawPlace(c.getContext('2d')!, id.slice(6), 200);
  return c.toDataURL('image/webp', 0.8);
}
export async function thumb(it: Item) {
  if (!r) {
    r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.92;
    r.shadowMap.enabled = true;
    env = studioEnvironment(r);
  }
  const f = await Figure.build(assets, it.spec);
  const scene = new THREE.Scene();
  scene.environment = env;
  addLights(scene, 'soft', f.rig.height, 1024);
  const turn = new THREE.Group();
  turn.add(f.group);
  scene.add(turn);
  f.setFace(EXPRESSIONS.neutral.face);
  f.rig.apply(poseAt('portrait'));
  let [y, span, yaw] = it.view;
  let x = 0;
  const tall = f.rig.height;
  if (it.spec.outfit.wrist && it.view === VIEWS.wrist) {
    f.group.updateMatrixWorld(true);
    const h = f.rig.bone('wrist.L').getWorldPosition(new THREE.Vector3());
    [x, y] = [h.x, h.y / tall];
    yaw = 0;
  }
  if (span > 1) span = Math.max(span, (f.crown / tall) * 1.06);
  turn.rotation.y = THREE.MathUtils.degToRad(yaw);
  const [w, h] = it.size;
  const fov = 20;
  const dist = (span * tall) / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const cam = new THREE.PerspectiveCamera(fov, w / h, 0.05, 12);
  const mid = span > 1 ? (f.crown * 0.5) / tall : y;
  cam.position.set(x, mid * tall + dist * 0.05, dist);
  cam.lookAt(x, mid * tall, 0);
  // Drawn twice as large and brought down, for clean edges.
  r.setSize(w * 2, h * 2, false);
  r.render(scene, cam);
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(r.domElement, 0, 0, w, h);
  f.dispose();
  return c.toDataURL('image/webp', 0.8);
}
