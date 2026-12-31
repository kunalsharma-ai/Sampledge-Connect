import { learnFile } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { bell, dice, glow, mix, smooth, type Mark, type Model } from './shade';

/**
 * A real picture turned into a shape in space: every spot of light keeps the colour and the place it
 * has in the picture, and gets the depth that fits what is known of its kind (docs/galaxy-explorer.md
 * → From a picture to a shape). Positions are in halves of the picture's longer side.
 */
export type Shape =
  /** A flat disc we see at a slant: middle, where its long side points, tilt from face-on in degrees, bulge, edge. */
  | {
      kind: 'disc';
      at: [number, number];
      long: number;
      tilt: number;
      bulge: number;
      edge: number;
      mate?: [x: number, y: number, r: number];
    }
  /** The same seen from its edge; `dust` is the dark ring. */
  | {
      kind: 'edge';
      at: [number, number];
      long: number;
      edge: number;
      round: number;
      dust?: [number, number];
    }
  | { kind: 'ball'; at: [number, number]; edge: number }
  /** A tube or egg of gas that points at us; `long` is its length against its width. */
  | { kind: 'shell'; at: [number, number]; r: number; long: number; thick: number }
  /** Two wings along a line. */
  | { kind: 'wings'; at: [number, number]; long: number; waist: number; open: number }
  /** A cloud of which we see one side; its warm-coloured or its bright parts lie in front. */
  | { kind: 'cloud'; deep: number; front: 'warm' | 'bright' };
export const SHAPES: Record<string, { shape: Shape; dark: number; gain?: number; yaw?: number; pitch?: number; half?: number; /** Strength of the dots seen from the side. */ side?: number }> = {
  andromeda: { shape: { kind: 'disc', at: [0, 0], long: 28, tilt: 74, bulge: 0.13, edge: 0.95 }, dark: 0.16, gain: 0.8, pitch: 0.5, yaw: 0.25 },
  whirlpool: { shape: { kind: 'disc', at: [-0.24, 0], long: 0, tilt: 20, bulge: 0.07, edge: 1.2 }, dark: 0.12, half: 1.1 },
  pinwheel: { shape: { kind: 'disc', at: [-0.06, -0.04], long: 0, tilt: 18, bulge: 0.05, edge: 1 }, dark: 0.08 },
  ngc1300: { shape: { kind: 'disc', at: [0, 0.03], long: 0, tilt: 35, bulge: 0.07, edge: 1 }, dark: 0.12 },
  sombrero: { shape: { kind: 'edge', at: [0.07, 0], long: -6, edge: 0.95, round: 0.5, dust: [0.66, 0.78] }, dark: 0.12 },
  cigar: { shape: { kind: 'edge', at: [0, 0.02], long: 23, edge: 0.75, round: 0.3 }, dark: 0.1 },
  m49: { shape: { kind: 'ball', at: [0, 0], edge: 1 }, dark: 0.05 },
  antennae: { shape: { kind: 'cloud', deep: 0.35, front: 'bright' }, dark: 0.05 },
  orion: { shape: { kind: 'cloud', deep: 0.6, front: 'warm' }, dark: 0.03 },
  pillars: { shape: { kind: 'cloud', deep: 0.6, front: 'warm' }, dark: 0.02 },
  cliffs: { shape: { kind: 'cloud', deep: 0.4, front: 'warm' }, dark: 0.02 },
  horsehead: { shape: { kind: 'cloud', deep: 0.42, front: 'warm' }, dark: 0.02 },
  ring: { shape: { kind: 'shell', at: [0.02, 0.06], r: 0.72, long: 1.35, thick: 0.9 }, dark: 0.1 },
  helix: { shape: { kind: 'shell', at: [0.05, 0.06], r: 0.6, long: 0.9, thick: 0.8 }, dark: 0.06 },
  'cats-eye': { shape: { kind: 'shell', at: [0, 0], r: 0.45, long: 1.2, thick: 0.8 }, dark: 0.06, side: 0.4 },
  crab: { shape: { kind: 'shell', at: [0, 0], r: 0.85, long: 1, thick: 1 }, dark: 0.04 },
  butterfly: { shape: { kind: 'wings', at: [0.08, 0.1], long: 59, waist: 0.06, open: 0.5 }, dark: 0.08, side: 0.6 },
}; // prettier-ignore
const RAD = Math.PI / 180;

async function load(id: string) {
  const img = new Image();
  img.decoding = 'async';
  img.src = learnFile(`/learn/galaxy/${id}.webp`);
  await img.decode();
  return img;
}

/**
 * The picture itself, sharp, on a thin sheet. `lift` gives the sheet its hills (clouds); for the
 * others it lies where the light is flat, or faces us, and fades as it is seen from the side.
 */
function sheet(
  img: HTMLImageElement,
  o: {
    solid: boolean;

    rim: [number, number];
    place: (x: number, y: number, out: number[]) => void;
    n: number;
  },
) {
  const map = new THREE.Texture(img);
  map.needsUpdate = true;
  map.anisotropy = 4;
  const [a, b] = [img.naturalWidth, img.naturalHeight].map(
    (v) => v / Math.max(img.naturalWidth, img.naturalHeight),
  ) as [number, number];
  const geo = new THREE.PlaneGeometry(2 * a, 2 * b, o.n, o.n);
  const at = geo.getAttribute('position') as THREE.BufferAttribute;
  const p = [0, 0, 0];
  for (let i = 0; i < at.count; i++) {
    o.place(at.getX(i), at.getY(i), p);
    at.setXYZ(i, p[0]!, p[1]!, p[2]!);
  }
  const u = {
    map: { value: map },
    gain: { value: 1 },
    rim: { value: new THREE.Vector2(...o.rim) },
    size: { value: new THREE.Vector2(a, b) },
  };
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthWrite: o.solid,
      side: THREE.DoubleSide,
      blending: o.solid ? THREE.NormalBlending : THREE.AdditiveBlending,
      vertexShader: `varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 v; uniform sampler2D map; uniform float gain; uniform vec2 rim;
void main() { vec2 q = abs(v * 2.0 - 1.0); float far = ${o.solid ? 'max(q.x, q.y)' : 'mix(max(q.x, q.y), length(q), 0.5)'};
  float k = gain * (1.0 - smoothstep(rim.x, rim.y, far)); vec3 c = texture2D(map, v).rgb;
  gl_FragColor = ${o.solid ? 'vec4(c, k)' : 'vec4(max(c - 0.03, 0.0) * 1.03 * k, 1.0)'}; }`,
    }),
  );
  mesh.renderOrder = -1;
  return { mesh, u, map };
}

/** The picture's own dots, `n` along its longer side. */
async function dotsOf(img: HTMLImageElement, n: number) {
  const k = n / Math.max(img.naturalWidth, img.naturalHeight);
  const [w, h] = [Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k)];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  return { w, h, data: g.getImageData(0, 0, w, h).data };
}

/** Soft hills and valleys that go through a cloud. */
const waves = (x: number, y: number) =>
  0.5 * Math.sin(x * 3.1 + 0.7 + Math.sin(y * 2.3) * 1.2) * Math.cos(y * 2.7 - 0.4) + 0.3 * Math.sin(x * 6.3 - y * 4.1 + 2) + 0.2 * Math.sin(x * 11 + y * 9.5); // prettier-ignore

const liftOf = (s: Shape & { kind: 'cloud' }, x: number, y: number, soft: number) =>
  ((soft - 0.35) * 1.25 + waves(x, y) * 0.35) * s.deep;

/** Where a spot of the picture stands in space: x to the right, y up, z towards us; for discs y is up from the disc. */
export function placeOf(s: Shape, x: number, y: number, lum: number, soft: number, d: () => number, out: number[]) {
  if (s.kind === 'cloud') {
    out[0] = x;
    out[1] = y;
    // Loose light in front of the sheet.
    out[2] = liftOf(s, x, y, soft) + 0.02 + 0.3 * d() ** 2;
    return true;
  }
  const [px, py] = [x - s.at[0], y - s.at[1]];
  if (s.kind === 'ball') {
    const r = Math.hypot(px, py);
    out[0] = px;
    out[1] = py;
    out[2] = bell(d) * (0.05 + r * 0.85);
    return true;
  }
  if (s.kind === 'shell') {
    const r = Math.hypot(px, py) / s.r;
    out[0] = px;
    out[1] = py;
    const wall = Math.sqrt(Math.max(0, 1 - Math.min(r, 0.999) ** 2));
    const body = wall * s.long * (1 - s.thick * d());
    // Outside the wall thin gas lies loosely all round.
    const loose = 0.06 + 0.5 * smooth(0.75, 1.1, r) * Math.max(0.2, 1.5 - r);
    out[2] = ((d() < 0.5 ? -1 : 1) * (r < 1 ? body : 0) + bell(d) * loose) * s.r;
    return true;
  }
  const [c, n] = [Math.cos(s.long * RAD), Math.sin(s.long * RAD)];
  const u = px * c + py * n;
  const v = -px * n + py * c;
  if (s.kind === 'wings') {
    const half = s.waist + Math.abs(u) * s.open;
    const k = Math.min(1, Math.abs(v) / half);
    const z = bell(d) * half * (0.35 + 0.65 * Math.sqrt(1 - k * k));
    out[0] = px;
    out[1] = py;
    out[2] = z;
    return true;
  }
  if (s.kind === 'edge') {
    // The same all round its axis, as a disc is: each spot goes to some place on its circle.
    const flat = Math.abs(v) < 0.07 + 0.02 * d();
    const most = Math.max(Math.abs(u) + 0.01, flat ? s.edge : Math.min(s.edge, Math.hypot(u, v) + s.round * 0.55));
    const r = mix(Math.abs(u), most, d() ** 1.7);
    out[0] = u;
    out[1] = v * (flat ? 0.55 : 1);
    out[2] = (d() < 0.5 ? -1 : 1) * Math.sqrt(Math.max(0, r * r - u * u));
    return Math.abs(u) < s.edge * 1.4;
  }
  // The bulge is a ball, so it is not pulled long like the slanted disc.
  const inner = Math.hypot(u, v);
  const slant = mix(1, 1 / Math.cos(s.tilt * RAD), smooth(s.bulge * 0.5, s.bulge * 1.25, Math.max(inner, Math.abs(v) * 2)));
  const z = v * slant;
  const r = Math.hypot(u, z);
  if (r > s.edge * 1.25) return false;
  out[0] = u;
  out[1] = bell(d) * (0.012 + 0.6 * s.bulge * Math.exp(-((r / s.bulge) ** 2) * 1.2) + 0.012 * lum);
  out[2] = -z;
  return true;
} // prettier-ignore

export async function createPhoto(id: string, name: string, light: boolean): Promise<Model> {
  const o = SHAPES[id]!;
  const s = o.shape;
  const n = light ? 250 : 560;
  const img = await load(id);
  const { w, h, data } = await dotsOf(img, n);
  const d = dice(id);
  // Smoothed brightness, for what lies in front.
  const cells = 28;
  const sum = new Float32Array(cells * cells * 2);
  const lumOf = (i: number) => (data[i]! * 0.3 + data[i + 1]! * 0.59 + data[i + 2]! * 0.11) / 255;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (Math.floor((y / h) * cells) * cells + Math.floor((x / w) * cells)) * 2;
      const i = (y * w + x) * 4;
      sum[k]! += s.kind === 'cloud' && s.front === 'warm' ? 0.35 + ((data[i]! - data[i + 2]!) / 255) * 1.1 : lumOf(i);
      sum[k + 1]!++;
    }
  const cell = (x: number, y: number) => {
    const k = (Math.max(0, Math.min(cells - 1, y)) * cells + Math.max(0, Math.min(cells - 1, x))) * 2;
    return sum[k]! / Math.max(1, sum[k + 1]!);
  };
  const softAt = (x: number, y: number) => {
    const [cx, cy] = [(x / w) * cells - 0.5, (y / h) * cells - 0.5];
    const [i, j] = [Math.floor(cx), Math.floor(cy)];
    const [fx, fy] = [smooth(0, 1, cx - i), smooth(0, 1, cy - j)];
    return mix(mix(cell(i, j), cell(i + 1, j), fx), mix(cell(i, j + 1), cell(i + 1, j + 1), fx), fy);
  };
  const flat = s.kind === 'disc';
  const at: number[] = [];
  const tint: number[] = [];
  const look: number[] = [];
  const p = [0, 0, 0];
  const long = Math.max(w, h) / 2;
  const slant = s.kind === 'disc' ? 1 / Math.cos(s.tilt * RAD) : 1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = lumOf(i);
      if (lum < o.dark || (s.kind === 'cloud' && d() > (light ? 0.35 : 0.14))) continue;
      const [fx, fy] = [(x + 0.5 + (d() - 0.5) * 0.9 - w / 2) / long, (h / 2 - y - 0.5 + (d() - 0.5) * 0.9) / long];
      if (!placeOf(s, fx, fy, lum, s.kind === 'cloud' ? softAt(x, y) : lum, d, p)) continue;
      // Towards the rim it fades, so that no straight cut of the picture shows.
      const rim = Math.max(Math.abs((x / w) * 2 - 1), Math.abs((y / h) * 2 - 1));
      const soft_ = (rim + Math.hypot((x / w) * 2 - 1, (y / h) * 2 - 1)) / 2;
      const fade = s.kind === 'cloud' ? 1 - 0.85 * smooth(0.86, 1, rim) : 1 - smooth(0.7, 0.96, soft_);
      if (fade < 0.02) continue;
      at.push(p[0]!, p[1]!, p[2]!);
      tint.push(data[i]!, data[i + 1]!, data[i + 2]!);
      look.push(((flat || s.kind === 'cloud' ? 2.9 : 8) / long) * Math.sqrt(slant), (s.kind === 'cloud' ? 0.2 * (1 - 0.8 * smooth(0.3, 0.75, lum)) : flat ? 0.5 : 0.13) * fade * smooth(o.dark, o.dark + 0.08, lum));
    }
  const dots = glow(new Float32Array(at), new Uint8Array(tint), new Float32Array(look));
  dots.u.gain!.value = o.gain ?? 1;
  const group = new THREE.Group();
  group.add(dots.points);
  const paper = sheet(img, {
    solid: s.kind === 'cloud', rim: s.kind === 'cloud' ? [0.8, 1] : s.kind === 'ball' ? [0.2, 0.95] : [0.72, 0.97],
    n: s.kind === 'cloud' ? (light ? 90 : 200) : 1,
        place(x, y, p) {
      if (s.kind === 'cloud') {
        p[0] = x;
        p[1] = y;
        p[2] = liftOf(s, x, y, softAt((x * long + w / 2), (h / 2 - y * long)));
      } else if (s.kind === 'disc') {
        const [c, k] = [Math.cos(s.long * RAD), Math.sin(s.long * RAD)];
        const [px, py] = [x - s.at[0], y - s.at[1]];
        p[0] = px * c + py * k;
        p[1] = 0;
        p[2] = -(-px * k + py * c) * slant;
      } else {
        const a = s.kind === 'edge' ? s.long * RAD : 0;
        const [px, py] = [x - s.at[0], y - s.at[1]];
        p[0] = px * Math.cos(a) + py * Math.sin(a);
        p[1] = -px * Math.sin(a) + py * Math.cos(a);
        p[2] = 0;
      }
    },
  });
  group.add(paper.mesh);
  let ring: ReturnType<typeof glow> | null = null;
  if (s.kind === 'edge' && s.dust) {
    const m = light ? 5000 : 26000;
    const da = new Float32Array(m * 3);
    const dt = new Uint8Array(m * 3);
    const dl = new Float32Array(m * 2);
    for (let i = 0; i < m; i++) {
      const a = d() * 6.2832;
      const r = mix(s.dust[0], s.dust[1], 0.5 + bell(d) * 0.5) + 0.012 * Math.sin(a * 9 + d());
      da.set([Math.cos(a) * r, bell(d) * 0.012, Math.sin(a) * r], i * 3);
      dt.set([44, 26, 17], i * 3);
      dl.set([0.02 + 0.02 * d(), 0.1], i * 2);
    }
    ring = glow(da, dt, dl, { dark: true, still: true });
    group.add(ring.points);
  }
  const pivot = new THREE.Vector3();
  const round = s.kind !== 'cloud';
  const middle = new THREE.Vector3(0, flat ? 0.1 : 0, 0);
  const name_: Mark[] = [{ at: middle, text: name, strong: true }];
  const see = new THREE.Vector3();
  const half = o.half ?? (round ? 0.92 : 0.78 * Math.max(0.72, Math.min(1, h / w)));
  return {
    group, yaw: o.yaw ?? (flat ? 0.5 : 0), pitch: o.pitch ?? (flat ? 0.75 : 0.04),
    ...(round ? {} : { side: 0.62 }), turns: round,
    frame: () => ({ pivot, half }),
    tick(time, camera) {
      dots.u.time!.value = time;
      const o_ = o.gain ?? 1;
      see.copy(camera.position).sub(pivot).normalize();
      if (s.kind === 'cloud') return;
      if (s.kind === 'disc') {
        // Seen from its edge a disc puts all its light on one line; the eye would be blinded.
        const k = Math.abs(see.y);
        dots.u.gain!.value = o_ * mix(0.42, 0.34, k);
        paper.u.gain.value = o_ * smooth(0.04, 0.5, k);
        return;
      }
      // What is the same all round turns its picture along with us.
      if (s.kind === 'edge') paper.mesh.rotation.y = Math.atan2(see.x, see.z);
      if (s.kind === 'ball') {
        // A ball looks the same from everywhere; the dots give it depth.
        paper.mesh.quaternion.copy(camera.quaternion);
        dots.u.gain!.value = 0.25;
        return;
      }
      const k = smooth(0.86, 0.985, s.kind === 'edge' ? Math.hypot(see.x, see.z) : Math.abs(see.z));
      paper.u.gain.value = o_ * k;
      dots.u.gain!.value = o_ * mix(o.side ?? 1, 0.06, k);
      if (ring) ring.u.gain!.value = 1 - k;
    },
    marks: () => name_,
    dispose: () => paper.map.dispose(),
  };
} // prettier-ignore
