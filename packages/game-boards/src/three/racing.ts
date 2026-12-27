/** All seven racing games in 3D: one road, a land and weather for each, and modelled vehicles. */
import { KEY, RACES, rcRoad, type RaceState, type RoadThing } from '@sampledge/contracts';
import {
  PAINTS,
  RIVAL_COLORS,
  RoadView,
  TRAFFIC_COLORS,
  landOf,
  scenery,
  type Land,
} from '../road-view.js';
import { getLook } from '../look.js';
import { Sparks, THREE, canvasTexture, damp, lerp } from './kit.js';
import { Crowd, Parts, bake, bakedMats, daylight, drift, skyTexture } from './parts.js';
import { news, shaker, type SceneDef } from './scene.js';
import { TRAFFIC, bike, buggy, coupe, racer } from './vehicles.js';

const AHEAD = { low: 40, medium: 58, high: 72 };

/** A strip along the road between two sides; moves with the road every frame. */
class Strip {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private uv: Float32Array;
  constructor(private view: RoadView, private a: number, private b: number, private ya: number, private yb: number, private metres: number, mat: THREE.Material) {
    const n = view.nodes.length;
    this.pos = new Float32Array(n * 6);
    this.uv = new Float32Array(n * 4);
    const nor = new Float32Array(n * 6);
    const up = Math.abs(a - b) > 0.01;
    for (let i = 0; i < n * 2; i++) nor.set(up ? [0, 1, 0] : [-Math.sign(a), 0, 0], i * 3);
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }
  set(z: number) {
    const off = (z / this.metres) % 1;
    this.view.nodes.forEach((q, i) => {
      const c = Math.cos(q.a);
      const s = Math.sin(q.a);
      this.pos.set([q.x + c * this.a, q.y + this.ya, -(q.f - s * this.a), q.x + c * this.b, q.y + this.yb, -(q.f - s * this.b)], i * 6);
      const v = off + ((i - 4) * 5) / this.metres;
      this.uv.set([0, v, 1, v], i * 4);
    });
    this.mesh.geometry.attributes.position!.needsUpdate = true;
    this.mesh.geometry.attributes.uv!.needsUpdate = true;
  }
} // prettier-ignore

const repeat = (t: THREE.CanvasTexture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
function roadTexture(land: Land, lanes: number, dirt: boolean) {
  return repeat(
    canvasTexture(256, 512, (c) => {
      c.fillStyle = land.road;
      c.fillRect(0, 0, 256, 512);
      for (let i = 0; i < 1400; i++) {
        c.fillStyle = i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)';
        c.fillRect((i * 97) % 256, (i * 193) % 512, 2 + (i % 3), 2 + (i % 5));
      }
      if (dirt) {
        // Wheel ruts instead of paint.
        for (const x of [50, 92, 164, 206]) {
          c.fillStyle = 'rgba(80,50,20,.18)';
          c.fillRect(x - 9, 0, 18, 512);
        }
        return;
      }
      c.fillStyle = land.line;
      c.fillRect(5, 0, 5, 512);
      c.fillRect(246, 0, 5, 512);
      for (let k = 1; k < lanes; k++) c.fillRect((k / lanes) * 256 - 2.5, 40, 5, 190);
    }),
  );
}
const stripes = (a: string, b: string) =>
  repeat(
    canvasTexture(8, 64, (c) => {
      c.fillStyle = a;
      c.fillRect(0, 0, 8, 32);
      c.fillStyle = b;
      c.fillRect(0, 32, 8, 32);
    }),
  );
const speckle = (color: string) =>
  repeat(
    canvasTexture(128, 128, (c) => {
      c.fillStyle = color;
      c.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 420; i++) {
        c.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.07)';
        c.fillRect((i * 53) % 128, (i * 89) % 128, 3 + (i % 5), 3 + (i % 4));
      }
    }),
  );

type PropKind = Land['props'][number];
function prop(p: Parts, k: PropKind, night: boolean, snow: boolean): THREE.Object3D {
  const white = '#f4f8ff';
  switch (k) {
    case 'tower': {
      const g = p.group(p.one('box', '#5b6b80', [0, 9, 0], [9, 18, 9]), p.one('box', '#46536a', [0, 18.4, 0], [9.6, 0.8, 9.6]));
      for (let y = 2; y < 17; y += 2.5)
        for (const [i, x] of [-3, -1, 1, 3].entries()) {
          const lit = (i * 7 + y * 3) % 5 < 3;
          const color = night ? (lit ? '#ffd98a' : '#27324a') : '#a9c4e0';
          const f = night && lit ? { glow: 1.2 } : { rough: 0.2 };
          g.add(p.one('box', color, [x, y, 4.52], [1.3, 1.5, 0.06], [0, 0, 0], f), p.one('box', color, [-4.52, y, x], [0.06, 1.5, 1.3], [0, 0, 0], f), p.one('box', color, [4.52, y, x], [0.06, 1.5, 1.3], [0, 0, 0], f));
        }
      return g;
    }
    case 'tree':
      return p.group(p.one('cyl', '#7a5230', [0, 1.2, 0], [0.5, 2.4, 0.5]), ...([[0, 3.6, 0, 3.4], [1, 3, 0.5, 2.3], [-1, 3.1, -0.4, 2.2], [0.2, 4.9, -0.2, 2.2]] as const).map(([x, y, z, s]) => p.one('rock', snow ? '#dfeaf5' : '#3f9142', [x, y, z], s, [x, y, z], { flat: true })));
    case 'pine':
      return p.group(p.one('cyl', '#6b4526', [0, 0.7, 0], [0.45, 1.5, 0.45]), ...[0, 1, 2].map((i) => p.one('cone', snow ? white : ['#1f6b45', '#26784d', '#2f8757'][i]!, [0, 2.2 + i * 1.5, 0], [3.4 - i * 0.8, 2.6, 3.4 - i * 0.8], [0, i, 0], { flat: true })));
    case 'palm':
      return p.group(...[0, 1, 2, 3].map((i) => p.one('cyl', '#9a6b3f', [i * i * 0.07, 0.8 + i * 1.5, 0], [0.42 - i * 0.05, 1.6, 0.42 - i * 0.05], [0, 0, -i * 0.08])), ...[0, 1, 2, 3, 4, 5, 6].map((i) => p.one('ball', '#3a9a52', [0.65 + Math.cos(i * 0.9) * 1.4, 6.1, Math.sin(i * 0.9) * 1.4], [3, 0.16, 0.75], [0, -i * 0.9, -0.38])));
    case 'cactus':
      return p.group(p.one('cyl', '#4b8f4a', [0, 1.7, 0], [0.8, 3.4, 0.8]), p.one('ball', '#4b8f4a', [0, 3.4, 0], 0.8), ...[-1, 1].flatMap((k) => [p.one('cyl', '#4b8f4a', [k * 0.75, 1.7 + k * 0.3, 0], [0.45, 1, 0.45], [0, 0, Math.PI / 2]), p.one('cyl', '#4b8f4a', [k * 1.15, 2.25 + k * 0.3, 0], [0.45, 1.3, 0.45])]));
    case 'rock':
      return p.group(p.one('rock', snow ? '#dfe8f2' : '#8f8172', [0, 0.8, 0], [3.4, 2.4, 2.8], [0.3, 0.5, 0], { flat: true }), p.one('rock', '#7a6e62', [1.7, 0.4, 0.7], [1.5, 1.2, 1.5], [1, 0, 0.4], { flat: true }));
    case 'lamp':
      return p.group(p.one('cyl', '#5b6472', [0, 3.6, 0], [0.18, 7.2, 0.18]), p.one('box', '#5b6472', [0.95, 7.1, 0], [2, 0.12, 0.16]), p.one('box', night ? '#ffe7ad' : '#dfe6ee', [1.75, 7, 0], [0.8, 0.12, 0.36], [0, 0, 0], night ? { glow: 2 } : {}));
    case 'stand':
      return p.group(...[0, 1, 2, 3].map((i) => p.one('box', i % 2 ? '#cbd5e1' : '#94a3b8', [i * 1.5, 0.8 + i * 0.9, 0], [1.6, 1.6 + i * 1.8, 10])), p.one('box', '#e11d48', [3, 7.6, 0], [7, 0.25, 10.4], [0, 0, 0.09]), ...Array.from({ length: 30 }, (_, i) => p.one('ball', ['#f59e0b', '#3b82f6', '#ef4444', '#22c55e', '#f8fafc'][i % 5]!, [(i % 3) * 1.5 - 0.1, 2 + (i % 3) * 1.8, Math.floor(i / 3) - 4.6], 0.62)));
    default:
      return p.group(...[-0.9, 0.9].map((x) => p.one('cyl', '#64748b', [0, 1.3, x], [0.14, 2.6, 0.14])), p.one('box', '#1d4ed8', [0, 2.9, 0], [0.12, 1.3, 2.8]), ...[-0.55, 0.15, 0.85].map((z) => p.one('box', '#ffffff', [0, 2.9, z - 0.15], [0.16, 0.75, 0.22], [0.6, 0, 0], night ? { glow: 0.8 } : {})));
  }
} // prettier-ignore
function pickup(p: Parts, k: RoadThing['k']): THREE.Object3D {
  if (k === 'coin') return p.group(p.one('cyl', '#ffc81f', [0, 0.95, 0], [1, 0.16, 1], [Math.PI / 2, 0, 0], { glow: 0.25, metal: 0.7, rough: 0.25 }), p.one('star', '#fff1b0', [0, 0.95, 0], [0.62, 0.62, 1.4], [0, 0, 0], { glow: 0.5 }));
  if (k === 'nitro') return p.group(p.one('cyl', '#0ea5e9', [0, 0.95, 0], [0.8, 1.2, 0.8], [0, 0, 0], { glow: 0.5, rough: 0.2 }), p.one('dome', '#7dd3fc', [0, 1.55, 0], [0.8, 0.6, 0.8], [0, 0, 0], { glow: 0.6 }), p.one('cyl', '#f8fafc', [0, 1.95, 0], [0.26, 0.24, 0.26]), p.one('box', '#ffffff', [0, 1, 0.4], [0.5, 0.16, 0.06], [0, 0, 0.6], { glow: 0.7 }));
  if (k === 'heal') return p.group(p.one('heart', '#ff3d63', [0, 1.1, 0], 1.4, [0, 0, 0], { glow: 0.5 }));
  if (k === 'rock') return p.group(p.one('rock', '#6d5a48', [0, 0.65, 0], [2, 1.7, 1.8], [0.4, 0.3, 0], { flat: true }), p.one('rock', '#857057', [0.8, 0.3, 0.5], 0.9, [1, 0.3, 0.6], { flat: true }));
  if (k === 'cone') return p.group(p.one('cone', '#f97316', [0, 0.55, 0], [0.66, 1.1, 0.66], [0, 0, 0], { glow: 0.15 }), p.one('cyl', '#ffffff', [0, 0.55, 0], [0.42, 0.18, 0.42]), p.one('box', '#f97316', [0, 0.05, 0], [0.85, 0.1, 0.85]));
  const g = p.group(p.one('box', '#8a5a2b', [0, 0.5, 0.2], [3.4, 0.16, 3.4], [0.28, 0, 0]), ...[-1.2, 0, 1.2].map((x) => p.one('box', '#fde047', [x, 0.62, 0.15], [0.34, 0.05, 2.6], [0.28, 0, 0], { glow: 0.5 })), p.one('box', '#6b431d', [0, 0.45, -1.3], [3.4, 0.9, 0.2]));
  return g;
} // prettier-ignore

export const racingScene = (): SceneDef<RaceState> => ({
  background: '#9cc9f2',
  fov: 62,
  build({ st, scene, camera, look }, first) {
    const p = new Parts();
    const r = RACES[first.race];
    const land = landOf(first.race, first.sky);
    const night = first.sky === 'night';
    const snow = first.sky === 'snow';
    const q = st.quality();
    const view = new RoadView(AHEAD[q]);
    const far = AHEAD[q] * 5;
    scene.background = skyTexture(land.sky);
    scene.fog = new THREE.Fog(land.fog, far * 0.35, far * 0.97);
    camera.far = 700;
    const { hemi, sun } = daylight(scene, {
      sky: night ? '#7c8cff' : '#e6f3ff',
      ground: land.ground,
      sun: night ? '#aebcff' : first.sky === 'rain' ? '#cdd8e4' : '#fff0d2',
      power: night ? 1.3 : first.sky === 'rain' ? 1.2 : 2.6,
      from: [-14, 26, 6],
      size: 26,
      map: q === 'high' ? 2048 : 1024,
    });
    hemi.intensity = night ? 1.7 : 1.5;
    sun.target.position.set(0, 0, -14);

    // Mountains or skyline that never come closer.
    const back = new THREE.Group();
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 1.5 - Math.PI * 0.75;
      const h = 26 + ((i * 37) % 34);
      const city = first.race === 'cityrace';
      const m = new THREE.Mesh(p.shape(city ? 'box' : 'cone'), new THREE.MeshBasicMaterial({ color: land.far, fog: false })); // prettier-ignore
      m.position.set(Math.sin(a) * 420, h / 2 - 12, -Math.cos(a) * 420);
      m.scale.set(city ? 38 : 130, h * (city ? 1.5 : 1.7), city ? 38 : 130);
      m.rotation.y = -a;
      back.add(m);
    }
    const orb = p.one('ball', night ? '#eef2ff' : '#fff6cf', [120, 150, -400], night ? 26 : 44, [0, 0, 0], { glow: 1 }); // prettier-ignore
    (orb.material as THREE.MeshStandardMaterial).fog = false;
    orb.castShadow = false;
    if (first.sky !== 'rain') back.add(orb);
    scene.add(back);

    const dirt = first.race === 'dunerally';
    const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...o }); // prettier-ignore
    const wet = first.sky === 'rain';
    const ground = speckle(land.ground);
    ground.repeat.set(26, 1);
    const rail = stripes(land.kerb[1], '#7b8794');
    const strips = [
      new Strip(view, -150, 150, -0.12, -0.12, 11, mat({ map: ground })),
      new Strip(view, -r.half, r.half, 0, 0, 16, mat({ map: roadTexture(land, r.lanes, dirt), roughness: wet ? 0.32 : 0.9, metalness: wet ? 0.35 : 0 })),
      new Strip(view, -r.half - 0.9, -r.half, 0.05, 0.02, 4, mat({ map: stripes(...land.kerb) })),
      new Strip(view, r.half, r.half + 0.9, 0.02, 0.05, 4, mat({ map: stripes(...land.kerb) })),
      ...(dirt
        ? []
        : [-1, 1].map((k) => new Strip(view, k * (r.half + 3.4), k * (r.half + 3.4), 0.35, 0.95, 6, mat({ map: rail, side: THREE.DoubleSide, metalness: 0.3, roughness: 0.5 })))),
    ]; // prettier-ignore
    for (const s of strips) scene.add(s.mesh);

    // Scenery, things on the road and traffic are crowds of baked models.
    const mats = bakedMats();
    const shiny = bakedMats({ metal: 0.3, rough: 0.35 });
    const props = new Map<PropKind, Crowd>();
    for (const k of new Set(land.props)) {
      const c = new Crowd(prop(p, k, night, snow), 70, mats, q === 'high');
      props.set(k, c);
      scene.add(c.group);
    }
    const things = new Map<RoadThing['k'], Crowd>();
    for (const k of ['coin', 'nitro', 'heal', 'rock', 'ramp', 'cone'] as const) {
      const c = new Crowd(pickup(p, k), 40, mats);
      things.set(k, c);
      scene.add(c.group);
    }
    const make = first.race === 'formula' ? racer : first.race === 'motorush' ? bike : first.race === 'dunerally' ? buggy : coupe; // prettier-ignore
    const solo = (model: THREE.Object3D) => {
      const b = bake(model);
      const g = new THREE.Group();
      const m = new THREE.Mesh(b.solid, shiny.solid);
      m.castShadow = true;
      g.add(m);
      if (b.glow) g.add(new THREE.Mesh(b.glow, shiny.glow));
      scene.add(g);
      return g;
    };
    const me = solo(make(p, PAINTS[getLook().paint ?? 0] ?? PAINTS[0]!));
    const rivals = first.rivals.map((_, i) =>
      solo(make(p, RIVAL_COLORS[i % RIVAL_COLORS.length]!)),
    );
    const cars = r.traffic
      ? TRAFFIC.map((m, i) => {
          const c = new Crowd(m(p, TRAFFIC_COLORS[i]!), 12, shiny);
          scene.add(c.group);
          return c;
        })
      : [];
    // Start and finish gantry, and checkpoint gates.
    const gantry = (color: string, words: string) => {
      const w = r.half + 1.6;
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 1.5, 1.9),
        new THREE.MeshBasicMaterial({
          map: canvasTexture(512, 88, (c) => {
            c.fillStyle = color;
            c.fillRect(0, 0, 512, 88);
            c.fillStyle = '#fff';
            c.font = '900 58px system-ui,sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(words, 256, 47);
          }),
        }),
      );
      board.position.set(0, 6.3, 0.35);
      const g = p.group(...[-1, 1].map((k) => p.one('cyl', '#475569', [k * w, 3.4, 0], [0.5, 6.8, 0.5])), p.one('box', '#475569', [0, 6.3, 0], [w * 2 + 0.6, 2.2, 0.5]), board); // prettier-ignore
      scene.add(g);
      return g;
    };
    const finish = gantry('#111827', '🏁 FINISH');
    const check = gantry('#0891b2', 'CHECKPOINT');

    if (night) {
      const beam = new THREE.SpotLight('#fff1cc', 260, 90, 0.5, 0.6, 1.5);
      beam.position.set(0, 0.9, -1.6);
      beam.target.position.set(0, 0.2, -30);
      me.add(beam, beam.target);
    }
    const flames = [-0.45, 0.45].map((x) => {
      const f = p.one('cone', '#ffb02e', [x, 0.42, 2.8], [0.34, 1.5, 0.34], [Math.PI / 2, 0, 0], { glow: 2, clear: 0.85 }); // prettier-ignore
      f.castShadow = false;
      me.add(f);
      return f;
    });
    const flakes = snow ? drift(q === 'low' ? 160 : 420, [46, 18, 60], '#ffffff', 0.28, 5) : null;
    if (flakes) {
      flakes.points.position.z = -22;
      scene.add(flakes.points);
    }
    let rain: THREE.LineSegments | null = null;
    if (wet) {
      const n = q === 'low' ? 180 : 420;
      const pos = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) {
        const [x, y, z] = [
          ((i * 61) % 100) / 2.4 - 21,
          ((i * 37) % 100) / 6,
          -((i * 83) % 100) / 2.2,
        ];
        pos.set([x, y, z, x + 0.05, y + 0.85, z - 0.35], i * 6);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#dbeafe', transparent: true, opacity: 0.42 })); // prettier-ignore
      rain.frustumCulled = false;
      scene.add(rain);
    }
    const sparks = new Sparks(260, 0.55);
    scene.add(sparks.points);
    const shake = shaker(camera, look.calm);
    const fresh = news();
    const at = new THREE.Vector3();
    let lean = 0;
    let slip = 0;
    let wide = 62;
    let camX = first.x;

    return ({ s, p: was, k, dt, time }) => {
      const road = rcRoad(s);
      const z = lerp(was.z, s.z, k);
      const x = lerp(was.x, s.x, k);
      const y = lerp(was.y, s.y, k);
      view.set(s, z);
      for (const t of strips) t.set(z);

      const spots = scenery(land, r.half, z - 14, z + far - 12);
      for (const c of props.values()) c.begin();
      for (const o of spots) {
        const t = view.at(o.z, o.x, -0.1);
        if (t) props.get(o.kind)!.put(t.x, t.y, -t.f, -t.a + (o.turn > 0 ? (o.kind === 'stand' ? 0 : Math.PI) : o.kind === 'stand' ? Math.PI : 0), o.size); // prettier-ignore
      }
      for (const c of props.values()) c.end();
      for (const c of things.values()) c.begin();
      for (let i = Math.max(0, s.next - 2); i < road.things.length; i++) {
        const o = road.things[i]!;
        if (o.z > z + far - 12) break;
        if (o.z < z - 14 || (s.got.includes(i) && o.k !== 'ramp' && o.k !== 'rock')) continue;
        const t = view.at(o.z, o.x);
        if (!t) continue;
        const turns = o.k === 'coin' || o.k === 'heal' || o.k === 'nitro';
        things.get(o.k)!.put(t.x, t.y + (turns ? Math.sin(time / 260 + i) * 0.12 : 0), -t.f, turns ? time / 420 + i * 0.5 : -t.a); // prettier-ignore
      }
      for (const c of things.values()) c.end();

      // You.
      const dir = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
      slip = damp(slip, s.drifting ? dir * 0.42 : dir * 0.06, 7, dt);
      lean = damp(lean, dir * Math.min(1, s.v / 25), 9, dt);
      const slope = view.at(z + 3, 0)!.y / 3;
      me.position.set(x, y + (s.off && s.v > 6 ? Math.abs(Math.sin(time / 38)) * 0.07 : 0), 0);
      me.rotation.set(Math.atan(slope) + (s.y > 0 ? s.vy * 0.03 : 0), -slip, s.race === 'motorush' ? -lean * 0.55 : lean * 0.045); // prettier-ignore
      me.visible = s.tick >= s.safe || s.over !== null || Math.floor(time / 80) % 2 === 0 || r.lives === 1; // prettier-ignore
      for (const [i, f] of flames.entries()) {
        f.visible = s.boost;
        f.scale.y = 1.2 + Math.sin(time / 30 + i) * 0.4;
      }
      rivals.forEach((m, i) => {
        const a = was.rivals[i]!;
        const b = s.rivals[i]!;
        const t = view.at(lerp(a.z, b.z, k), lerp(a.x, b.x, k));
        m.visible = !!t;
        if (!t) return;
        m.position.set(t.x, t.y, -t.f);
        m.rotation.set(0, -t.a - (b.x - a.x) * 0.6, s.race === 'motorush' ? -(b.x - a.x) * 1.5 : 0);
      });
      for (const c of cars) c.begin();
      for (const o of s.cars) {
        // Between two steps traffic simply keeps going.
        const t = view.at(o.z - o.v * 0.02 * (1 - k), o.x);
        if (t) cars[o.look]!.put(t.x, t.y, -t.f, -t.a);
      }
      for (const c of cars) c.end();
      for (const [g, where] of [
        [finish, z < 40 && s.gate === 0 && s.z < 60 ? 14 : road.goal],
        [check, road.gates[s.gate] ?? -99],
      ] as const) {
        const t = view.at(where, 0);
        g.visible = !!t;
        if (t) {
          g.position.set(t.x, t.y, -t.f);
          g.rotation.y = -t.a;
        }
      }

      if (s.drifting || (s.off && s.v > 10)) sparks.burst(at.set(x - dir * 0.6, 0.25, 1.5), s.off ? land.ground : '#e2e8f0', 2, 2.4, 1); // prettier-ignore
      if (s.boost) sparks.burst(at.set(x, 0.45, 3), '#38bdf8', 1, 2, 0.4);
      for (const e of fresh(s.ev)) {
        at.set(x, y + 0.9, -1.2);
        if (e.k === 'coin') sparks.burst(at, '#ffd257', 8, 4);
        else if (e.k === 'air') sparks.burst(at, '#38bdf8', 20, 6);
        else if (e.k === 'heart') sparks.burst(at, '#ff5d7d', 20, 5);
        else if (e.k === 'hurt') (sparks.burst(at, '#ffb347', 34, 9, 4), shake.hit(0.9));
        else if (e.k === 'block' || e.k === 'miss')
          (sparks.burst(at, '#ffe08a', 14, 7), shake.hit(0.4));
        else if (e.k === 'land')
          (sparks.burst(at.set(x, 0.2, 0.6), land.ground, 20, 5), shake.hit(0.35));
        else if (e.k === 'near') sparks.burst(at, '#a5f3fc', 10, 5);
        else if (e.k === 'stage' && s.over) sparks.burst(at.set(x, 3, -4), '#facc15', 60, 10, 6);
      }
      sparks.update(dt);
      flakes?.step(dt * 3, time);
      if (rain) {
        rain.position.y = -((time / 45) % 16.6) * 0.5 + 2;
        rain.position.z = (z * 0.6) % 6;
      }

      // The camera hangs back and widens with speed.
      camX = damp(camX, x * 0.86, 8, dt);
      wide = damp(wide, 60 + (look.calm ? 0 : Math.min(18, s.v * 0.16) + (s.boost ? 8 : 0)), 4, dt);
      if (Math.abs(camera.fov - wide) > 0.05) {
        camera.fov = wide;
        camera.updateProjectionMatrix();
      }
      const tall = s.race === 'motorush' ? 2.6 : 3;
      camera.position.set(camX, tall + y * 0.45 + Math.max(0, view.at(z - 6.5, 0)!.y), 6.6);
      const look2 = view.at(z + 16, 0)!;
      camera.lookAt(camX * 0.55 + look2.x * 0.5, 1.15 + look2.y * 0.75, -13);
      shake.step(dt);
      back.position.x = -view.at(z + 60, 0)!.a * 60;
      sun.position.set(-14 + x, 26, 6);
      sun.target.position.set(x, 0, -10);
    };
  },
});
