import { SOLAR_RINGS, learnFile, solarBody } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import type { Axis, Vec } from '@/lib/solar-sky';
import type { Shade } from './eclipse';
import { SOLAR_MAPS } from './maps';
import {
  BALL_FRAG, BALL_VERT, CORONA_FRAG, CORONA_VERT, HALO_FRAG, LOOP_FRAG, LOOP_VERT, RING_FRAG,
  RING_VERT, SUN_FRAG,
} from './shaders'; // prettier-ignore

/** The Sun, planets, moons and small worlds as 3D balls (docs/solar-system.md → Drawing). */

/** `small` for the overview, `large` once somebody comes close. */
export type MapSize = 'small' | 'large';
export const mapFile = (name: string, size: MapSize) =>
  learnFile(`/learn/solar/${name}-${size}.webp`);

/** Downloads each picture once, tells how far it is, and lets the least used large ones go. */
export function createMaps(onProgress: (done: number, all: number) => void) {
  const kept = new Map<string, { tex: THREE.Texture; used: number; ready: boolean }>();
  const loader = new THREE.TextureLoader();
  let asked = 0;
  let done = 0;
  let clock = 0;
  const LARGE = 6;
  return {
    get(name: string, size: MapSize | null, then: (t: THREE.Texture) => void) {
      const key = size ? `${name}-${size}` : name;
      const have = kept.get(key);
      if (have) {
        have.used = ++clock;
        if (have.ready) then(have.tex);
        else have.tex.userData.then.push(then);
        return;
      }
      onProgress(done, ++asked);
      const settle = () => onProgress(++done, asked);
      const tex = loader.load(
        size ? mapFile(name, size) : learnFile(`/learn/solar/${name}.webp`),
        (t) => {
          const row = kept.get(key);
          if (!row) return t.dispose();
          row.ready = true;
          for (const f of t.userData.then as ((t: THREE.Texture) => void)[]) f(t);
          t.userData.then = [];
          settle();
        },
        undefined,
        () => {
          // The ball keeps the look it has; the next visit tries again.
          kept.delete(key);
          settle();
        },
      );
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      tex.userData.then = [then];
      kept.set(key, { tex, used: ++clock, ready: false });
    },
    /** Frees large maps nobody looked at for the longest time. `busy` are on screen. */
    trim(busy: Set<string>) {
      const large = [...kept].filter(([k, v]) => k.endsWith('-large') && v.ready);
      const spare = large.filter(([k]) => !busy.has(k)).sort((a, b) => a[1].used - b[1].used);
      for (const [k, v] of spare.slice(0, Math.max(0, large.length - LARGE))) {
        v.tex.dispose();
        kept.delete(k);
      }
    },
    dispose() {
      for (const { tex } of kept.values()) tex.dispose();
      kept.clear();
    },
  };
}
export type Maps = ReturnType<typeof createMaps>;

/** A strip of the rings' thickness, from their real distances. Saturn's comes as a picture. */
function ringStrip(id: string): THREE.DataTexture {
  const { bands } = SOLAR_RINGS[id]!;
  const [from, to] = [bands[0]![0], bands.at(-1)![1]];
  const W = 1024;
  const px = new Uint8Array(W * 4);
  for (let x = 0; x < W; x++) {
    const km = from + ((x + 0.5) / W) * (to - from);
    const band = bands.find((b) => km >= b[0] && km < b[1]);
    px.set([217, 212, 206, Math.round((band?.[2] ?? 0) * 255)], x * 4);
  }
  const t = new THREE.DataTexture(px, W, 1);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
let blank: THREE.DataTexture | null = null;
const empty = () => {
  if (!blank) {
    blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    blank.needsUpdate = true;
  }
  return blank;
};
/** Where the picture of Saturn's rings begins and ends, in km from the centre. */
const RING_FILE: [number, number] = [74794, 137035];
/** Worlds whose ground is hidden: the map to show without the clouds. */
export const VEILED: Record<string, string> = { venus: 'venus-surface', titan: 'titan' };
const colour = (hex: string) => {
  const c = new THREE.Color();
  c.setStyle(hex, THREE.LinearSRGBColorSpace);
  return c;
};

interface Style {
  air?: number;
  tint?: string;
  flow?: number;
  dust?: number;
  bump?: number;
  /** How brightly its map is shown; very pale maps need less. */
  gain?: number;
}
const STYLE: Record<string, Style> = {
  mercury: { bump: 2.2 },
  venus: { air: 1, tint: '#ffdf9e', flow: 0.5 },
  earth: { air: 1, tint: '#5aa9ff', bump: 0.9 },
  mars: { air: 0.45, tint: '#ffb48a', dust: 0.55, bump: 1.6 },
  jupiter: { air: 0.3, tint: '#ffd9b0', flow: 1 },
  saturn: { air: 0.35, tint: '#ffe9b8', flow: 0.6, gain: 0.94 },
  uranus: { air: 0.75, tint: '#8fd8e6', flow: 0.3, gain: 0.8 },
  neptune: { air: 0.75, tint: '#7fa8ff', flow: 0.8 },
  pluto: { air: 0.16, tint: '#9fc4ff', bump: 1 },
  titan: { air: 0.9, tint: '#ffb950', flow: 0.2 },
  moon: { bump: 2.2 },
};

export interface Ball {
  id: string;
  group: THREE.Group;
  /** Radius in units, where it is, its axis, the light, and how many seconds have passed. */
  set(o: { size: number; at: Vec; axis: Axis; turn: number; sun: THREE.Vector3; time: number }): void;
  /** Ask for the map that fits this many pixels across. */
  need(pixels: number): string | null;
  /** Venus and Titan without what hides their ground. */
  ground(on: boolean): void;
  dispose(): void;
} // prettier-ignore

const place = (v: Vec) => new THREE.Vector3(v[0], v[2], -v[1]);

/** `shade`: something may stand before the Sun (eclipse.ts). */
export function createBall(id: string, maps: Maps, light: boolean, shade?: Shade): Ball {
  const b = solarBody(id)!;
  const style = STYLE[id] ?? {};
  const group = new THREE.Group();
  const [wide, high] = light ? [48, 32] : b.kind === 'moon' ? [64, 44] : [112, 72];
  const shape = new THREE.SphereGeometry(1, wide, high);
  const time = { value: 0 };
  const sun = { value: new THREE.Vector3(1, 0, 0) };
  const centre = { value: new THREE.Vector3() };
  const pole = { value: new THREE.Vector3(0, 1, 0) };
  const defines = {
    OCTAVES: light ? 3 : 5,
    ...(light ? { LOW: '' } : {}),
    ...(shade ? { ECLIPSE: '' } : {}),
  };
  const off = () => ({ value: empty() as THREE.Texture });
  const rings = SOLAR_RINGS[id];
  const strip = rings ? { value: ringStrip(id) as THREE.Texture } : null;
  const edges = (id === 'saturn' ? RING_FILE : rings ? [rings.bands[0]![0], rings.bands.at(-1)![1]] : [0, 1]).map((km) => km / b.radius) as [number, number]; // prettier-ignore
  const ringAt = { value: new THREE.Vector2(...edges) };
  const isSun = b.kind === 'star';

  const body = new THREE.ShaderMaterial(
    isSun
      ? {
          defines,
          vertexShader: BALL_VERT,
          fragmentShader: SUN_FRAG,
          uniforms: { map: off(), hasMap: { value: 0 }, time, spots: { value: 1 } },
        }
      : {
          defines,
          vertexShader: BALL_VERT,
          fragmentShader: BALL_FRAG,
          uniforms: {
            map: off(), night: off(), ring: strip ?? off(),
            sun, centre, pole, ringAt, time,
            airTint: { value: colour(style.tint ?? b.colour) },
            deepTint: { value: colour(b.deep).lerp(colour(b.colour), id in VEILED ? 0.72 : 0) }, midTint: { value: colour(b.colour) },
            air: { value: style.air ?? 0 }, hasMap: { value: 0 }, hasNight: { value: 0 },
            hasClouds: { value: id === 'earth' ? 1 : 0 }, hasRing: { value: id === 'saturn' ? 1 : 0 },
            flow: { value: light && !(id in VEILED) ? 0 : (style.flow ?? 0) }, dust: { value: light ? 0 : (style.dust ?? 0) },
            bump: { value: light ? 0 : (style.bump ?? (b.kind === 'moon' && !(id in VEILED) ? 1.4 : 0)) },
            fill: { value: 0.035 }, gain: { value: style.gain ?? 1 }, ...shade,
          },
        }, // prettier-ignore
  );
  const u = body.uniforms;
  const mesh = new THREE.Mesh(shape, body);
  mesh.name = id;
  // Fast spinners are wider at the equator, and Haumea is stretched to an egg.
  if (id === 'haumea') mesh.scale.set(1.36, 0.69, 1.09);
  else if (b.across && b.kind === 'planet')
    mesh.scale.set(b.across / 2 / b.radius, (b.radius / (b.across / 2)) ** 2, b.across / 2 / b.radius); // prettier-ignore
  if (id === 'phobos' || id === 'deimos' || b.kind === 'comet') mesh.scale.set(1.2, 0.83, 0.98);
  if (id === 'vesta') mesh.scale.set(1.09, 0.85, 1.06);
  const spinner = new THREE.Group();
  spinner.add(mesh);
  group.add(spinner);

  if (!isSun && (style.air ?? 0) > 0.2) {
    const halo = new THREE.Mesh(
      light ? new THREE.SphereGeometry(1.05, 40, 28) : new THREE.SphereGeometry(1.05, 72, 48),
      new THREE.ShaderMaterial({
        vertexShader: BALL_VERT,
        fragmentShader: HALO_FRAG,
        uniforms: { sun, airTint: u.airTint!, air: u.air! },
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    halo.scale.copy(mesh.scale);
    spinner.add(halo);
  }
  if (rings && strip) {
    const flat = new THREE.RingGeometry(ringAt.value.x, ringAt.value.y, light ? 96 : 220, 1);
    flat.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      flat,
      new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        uniforms: {
          ring: strip, ringAt, sun, centre, pole, size: { value: 1 },
          ball: { value: 1 }, tint: { value: colour(rings.tint) },
        }, // prettier-ignore
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
      }),
    );
    ring.renderOrder = 2;
    group.add(ring);
    group.userData.ring = ring;
  }
  const loops: { m: THREE.ShaderMaterial; at: number; span: number }[] = [];
  let corona: THREE.ShaderMaterial | null = null;
  if (isSun) {
    corona = new THREE.ShaderMaterial({
      defines,
      vertexShader: CORONA_VERT,
      fragmentShader: CORONA_FRAG,
      uniforms: { time, power: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcColorFactor,
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), corona);
    glow.renderOrder = 3;
    glow.frustumCulled = false;
    group.add(glow);
    for (let i = 0; i < (light ? 3 : 8); i++) {
      const wideness = 0.08 + ((i * 37) % 10) / 70;
      const m = new THREE.ShaderMaterial({
        defines,
        vertexShader: LOOP_VERT,
        fragmentShader: LOOP_FRAG,
        uniforms: { time, centre, life: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(wideness, wideness * 0.1, 8, 40, Math.PI),
        m,
      );
      const [lat, lon] = [(((i * 53) % 60) - 30) * (Math.PI / 180), i * 2.4];
      const out = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)); // prettier-ignore
      arc.position.copy(out).multiplyScalar(0.985);
      arc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
      arc.rotateY(i * 1.3);
      spinner.add(arc);
      loops.push({ m, at: i * 5.3, span: 17 + ((i * 7) % 9) });
    }
  }

  const put = (slot: 'map' | 'night', has: string) => (t: THREE.Texture) => {
    if (!u[slot]) return;
    u[slot].value = t;
    if (u[has]) u[has].value = 1;
  };
  let have: MapSize | null = null;
  let bare = false;
  const load = (size: MapSize) => {
    have = size;
    if (bare || !(id in VEILED)) maps.get(VEILED[id] ?? id, size, put('map', 'hasMap'));
    if (id === 'saturn') maps.get('saturn-rings', null, (t) => (strip!.value = t));
    if (id === 'earth') {
      maps.get('earth-night', size, put('night', 'hasNight'));
    }
  };
  const basis = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  return {
    id,
    group,
    set({ size, at, axis, turn, sun: towards, time: seconds }) {
      group.position.set(...at);
      group.scale.setScalar(size);
      const north = place(axis.north);
      const node = place(axis.node);
      pole.value.copy(north);
      basis.makeBasis(node, north, node.clone().cross(north));
      quat.setFromRotationMatrix(basis);
      group.quaternion.copy(quat);
      spinner.rotation.y = turn;
      sun.value.copy(towards);
      centre.value.set(...at);
      time.value = seconds;
      const ring = group.userData.ring as THREE.Mesh | undefined;
      // Distances in the shaders are in units of the scene; the strip is measured in radii.
      if (ring) {
        ringAt.value.set(edges[0] * size, edges[1] * size);
        const r = (ring.material as THREE.ShaderMaterial).uniforms;
        r.size!.value = size;
        r.ball!.value = size;
      }
      for (const l of loops) l.m.uniforms.life!.value = ((seconds + l.at) % l.span) / l.span;
    },
    need(pixels) {
      if (!((VEILED[id] ?? id) in SOLAR_MAPS) || pixels < 5) return null;
      const size: MapSize = pixels > 190 ? 'large' : 'small';
      if (!have || (size === 'large' && have === 'small')) load(size);
      return have === 'large' ? `${id}-large` : null;
    },
    ground(on) {
      if (!(id in VEILED) || on === bare) return;
      bare = on;
      u.air!.value = on ? 0.15 : style.air!;
      u.flow!.value = on ? 0 : style.flow!;
      u.bump!.value = on && !light && id === 'venus' ? 1.6 : 0;
      if (!on) u.hasMap!.value = 0;
      load(have ?? 'small');
    },
    dispose() {
      group.traverse((x) => {
        const m = x as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose();
      });
      if (strip && id !== 'saturn') strip.value.dispose();
    },
  };
}
export { colour, place };
