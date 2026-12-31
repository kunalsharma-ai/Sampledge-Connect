import { sunAt, whatIsAt } from '@sampledge/contracts';
import { THREE, createStage } from '@sampledge/game-boards/three';
import { createFx, createSlab, spherePoint, type Slab } from './globe-fx';
import { createDots } from './globe-dots';
import { createMarks } from './globe-marks';
import { drawDots, nearDot, type Shown } from './map-dots';
import { drawOver, paintMap, type Project } from './map-paint';
import { createInset } from './view-inset';
import {
  ease,
  fit,
  gestures,
  layerCanvas,
  wrap,
  type EngineInput,
  type EngineOptions,
  type MapEngine,
} from './map-engine';

/**
 * The 3D globe (docs/learning-hub.md → The map). Its surface is the painted map; when the view
 * settles close to the ground, a sharp patch is painted for just the part on screen, so borders
 * stay crisp without keeping a huge world picture in memory. Loaded only when a globe opens, and
 * it stops drawing when nothing moves.
 */
const FOV = 35;
const TAN = Math.tan((FOV / 2) * (Math.PI / 180));
const RAD = Math.PI / 180;

const VERT = /* glsl */ `
varying vec2 vMap;
varying vec3 vAt;
void main() {
  vMap = uv;
  vAt = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG = /* glsl */ `
uniform sampler2D map;
uniform sampler2D night;
uniform vec3 sun;
uniform vec3 eye;
uniform float dark;
uniform float photo;
uniform float near;
varying vec2 vMap;
varying vec3 vAt;
void main() {
  vec3 n = normalize(vAt);
  vec3 day = texture2D(map, vMap).rgb;
  float rim = max(dot(n, normalize(eye - n)), 0.0);
  vec3 lit = day * mix(0.62, 1.0, pow(rim, 0.45)) + vec3(0.10, 0.22, 0.45) * pow(1.0 - rim, 4.0);
  vec2 at = vec2(fract(atan(n.z, -n.x) / 6.28318531 + 1.0), 0.5 + asin(clamp(n.y, -1.0, 1.0)) / 3.14159265);
  vec3 lights = texture2D(night, at).rgb;
  vec3 dim = lights * 1.35 + day * mix(0.07, 0.34, near);
  float high = dot(n, sun);
  float light = smoothstep(-0.2, 0.12, high);
  // Only where the sun is real: its light on the sea, and the red of sunrise and sunset.
  float sea = photo * smoothstep(0.02, 0.1, day.b - max(day.r, day.g * 0.92)) * (1.0 - smoothstep(0.35, 0.6, day.r));
  float shine = max(dot(n, normalize(normalize(eye - n) + sun)), 0.0);
  lit += vec3(1.0, 0.9, 0.72) * sea * dark * light * (pow(shine, 220.0) * 0.55 + pow(shine, 24.0) * 0.16);
  float low = smoothstep(-0.14, 0.02, high) * (1.0 - smoothstep(0.02, 0.26, high)) * dark;
  lit = mix(lit, lit * vec3(1.28, 0.88, 0.66) + vec3(0.05, 0.015, 0.0), low * 0.7);
  gl_FragColor = vec4(mix(lit, mix(dim, lit, light), dark), 1.0);
}`;
const AIR_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vP;
void main() {
  vN = normalize(normal);
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const AIR_FRAG = /* glsl */ `
uniform vec3 eye;
uniform vec3 sun;
uniform float dark;
varying vec3 vN;
varying vec3 vP;
void main() {
  float edge = pow(clamp(dot(vN, normalize(vP - eye)) * 1.9, 0.0, 1.0), 3.0);
  // The air shines where the sun lights it, and turns red where the sun is low.
  float high = dot(vN, sun);
  float lit = mix(1.0, 0.12 + 1.05 * smoothstep(-0.3, 0.35, high), dark);
  float low = dark * smoothstep(-0.35, -0.05, high) * (1.0 - smoothstep(-0.05, 0.3, high));
  gl_FragColor = vec4(mix(vec3(0.32, 0.6, 1.0), vec3(1.0, 0.55, 0.3), low * 0.65), edge * 0.62 * lit);
}`;

export function createGlobe(input: EngineInput): MapEngine {
  const { host } = input;
  let o: EngineOptions = input.options;
  let hover: string | null = null;
  // Nobody's country is "the start": the globe opens on the side where it is midday now.
  let lat = 15;
  let lon = sunAt(new Date())[1];
  let dist = 0;
  let speed: { x: number; y: number } | null = null;
  let flight: {
    t: number;
    ms: number;
    from: number[];
    to: number[];
    hump: number;
    /** Along the shortest way over the ground, not along the map. */
    a: THREE.Vector3;
    b: THREE.Vector3;
    turn: number;
  } | null = null;
  const setFlight = (from: number[], to: number[], ms: number, hump: number, spin = false) => {
    const a = spherePoint(from[0]!, from[1]!);
    const b = spherePoint(to[0]!, to[1]!);
    flight = { t: 0, ms, from, to, hump, a, b, turn: spin ? 0 : a.angleTo(b) };
  };
  /** How far the camera leans back to show the ground from the side, in radians. */
  let tilt = 0;
  let spinning = !!input.spin && !input.still;
  let gone = false;
  let idle = 0;
  /** The names and lines above the globe have to be drawn again. */
  let dirty = true;
  let sinceTrails = 99;
  let settle = 0;
  let baseStale = true;
  let time = 0;

  const stage = createStage(host, {
    background: '#030817',
    fov: FOV,
    frame: (dt) => frame(dt),
    onLost: input.onLost,
  });
  stage.renderer.toneMapping = THREE.NoToneMapping;
  stage.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  (stage.scene.background as THREE.Color).setRGB(3 / 255, 8 / 255, 23 / 255);
  stage.canvas.style.position = 'absolute';
  stage.canvas.style.inset = '0';
  stage.canvas.setAttribute('aria-hidden', 'true');
  stage.camera.near = 0.005;
  stage.camera.far = 60;
  const inset = createInset(host);
  const over = layerCanvas(host);
  over.style.touchAction = input.small ? 'pan-y' : 'none';
  over.style.cursor = 'grab';

  const effects = input.still ? 'off' : (input.effects ?? 'rich');
  const light = stage.quality() === 'low';
  const plain = (t: THREE.Texture) => {
    // The shader passes picture colours straight through.
    t.colorSpace = THREE.NoColorSpace;
    return t;
  };
  const canvasOf = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  const baseCanvas = input.small || light ? canvasOf(2048, 1024) : canvasOf(4096, 2048);
  const baseTex = plain(new THREE.CanvasTexture(baseCanvas));
  baseTex.anisotropy = 8;
  baseTex.wrapS = THREE.RepeatWrapping;
  const size = light ? 1024 : 2048;
  const patchCanvas = canvasOf(size, size);
  const patchTex = plain(new THREE.CanvasTexture(patchCanvas));
  patchTex.generateMipmaps = false;
  patchTex.minFilter = THREE.LinearFilter;
  const nightTex = plain(new THREE.Texture());
  nightTex.generateMipmaps = false;
  nightTex.minFilter = THREE.LinearFilter;
  const shared = {
    night: { value: nightTex },
    sun: { value: new THREE.Vector3(1, 0, 0) },
    eye: { value: new THREE.Vector3() },
    dark: { value: 0 },
    photo: { value: 0 },
    /** Close to the ground the night is lighter, or there would be nothing to see. */
    near: { value: 0 },
  };
  const surface = (map: THREE.Texture) =>
    new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { ...shared, map: { value: map } },
    });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 80), surface(baseTex));
  const patch = new THREE.Mesh(new THREE.BufferGeometry(), surface(patchTex));
  (patch.material as THREE.ShaderMaterial).depthTest = false;
  patch.renderOrder = 1;
  patch.visible = false;
  const air = new THREE.Mesh(
    new THREE.SphereGeometry(1.09, 64, 48),
    new THREE.ShaderMaterial({
      vertexShader: AIR_VERT,
      fragmentShader: AIR_FRAG,
      uniforms: { eye: shared.eye, sun: shared.sun, dark: shared.dark },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const starAt = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) {
    const p = spherePoint(Math.asin(Math.random() * 2 - 1) / RAD, Math.random() * 360 - 180, 30);
    starAt.set([p.x, p.y, p.z], i * 3);
  }
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(starAt, 3)),
    new THREE.PointsMaterial({
      size: 1.6,
      sizeAttenuation: false,
      color: '#b9cdf5',
      transparent: true,
      opacity: 0.75,
    }),
  );
  stage.scene.add(stars, air, ball, patch);
  const fx = createFx(stage.scene, {
    light: effects !== 'rich',
    still: effects === 'off',
    small: !!input.small,
    // Never over a map that people read for its colours.
    clouds: () => (o.style === 'satellite' || o.style === 'terrain') && o.clouds,
  });
  const marks = input.small ? null : createMarks(stage.scene, input.data().countries, effects === 'off'); // prettier-ignore
  const dots = input.small ? null : createDots(stage.scene, effects === 'off');
  /** The points on screen, to press. */
  let shown: Shown[] = [];
  const patchAt = { value: new THREE.Vector4() };
  const ground = { map: { value: baseTex }, patch: { value: patchTex }, patchAt };
  let slab: Slab | null = null;
  let regionSlab: Slab | null = null;
  let raisedFor = '';
  let regionFor = '';
  const span = (b: readonly number[]) => Math.max(b[2]! - b[0]!, b[3]! - b[1]!) * RAD;
  /** Lift the chosen country, and its chosen region a little higher. */
  const raise = () => {
    const data = input.data();
    const key = input.small ? '' : `${o.selected ?? ''}${o.colours.join()}`;
    if (key !== raisedFor) {
      raisedFor = key;
      regionFor = '';
      slab?.dispose();
      regionSlab?.dispose();
      slab = regionSlab = null;
      const shapes = o.selected ? input.world.shapes.filter((x) => x.code === o.selected) : [];
      if (shapes[0]) {
        slab = createSlab(shapes, ground, o.colours, {
          height: Math.max(0.0014, Math.min(0.03, span(shapes[0].main) * 0.06)),
          still: effects === 'off',
          size: light ? 1024 : 2048,
        });
        if (slab) stage.scene.add(slab.group);
      }
      const c = data.countries.find((x) => x.code === o.selected);
      const from = c?.capitals[0]?.at ?? c?.at;
      fx.setBeacon(input.small ? null : (o.marker?.at ?? from ?? null), o.colours[1]);
      if (c && from) {
        const near = c.borders
          .map((b) => data.countries.find((x) => x.code === b))
          .map((x) => x?.capitals[0]?.at ?? x?.at)
          .filter((x): x is [number, number] => !!x);
        fx.setTrails(near.slice(0, 14).map((to) => [from, to]), o.colours); // prettier-ignore
      } else sinceTrails = 99;
    }
    const shapes = slab && data.regions?.code === o.selected ? data.regions?.world?.shapes : null;
    const mine = o.region && shapes ? shapes.filter((x) => x.code === o.region) : [];
    const id = mine.length ? `${o.region}${o.regionColours.join()}` : '';
    if (id !== regionFor) {
      regionFor = id;
      regionSlab?.dispose();
      regionSlab = null;
      if (mine[0]) {
        regionSlab = createSlab(mine, ground, o.regionColours, {
          base: 0.0006 + slab!.height,
          height: Math.max(0.0009, Math.min(0.014, span(mine[0].main) * 0.07)),
          still: effects === 'off',
        });
        if (regionSlab) stage.scene.add(regionSlab.group);
      }
    }
  };
  /** Trails between countries far apart, new ones every little while. */
  const wander = () => {
    const list = input.data().countries.filter((c) => (c.pop?.v ?? 0) > 3e6);
    if (list.length < 9) return;
    const any = () => list[Math.floor(Math.random() * list.length)]!.at;
    fx.setTrails(Array.from({ length: input.small ? 9 : 15 }, () => [any(), any()]));
    sinceTrails = 0;
  };

  /** Pixels per degree at the point below the camera. */
  const scaleOf = (d: number) => (RAD * host.clientHeight) / 2 / (TAN * (d - 1));
  const distOf = (s: number) => 1 + (RAD * host.clientHeight) / 2 / (TAN * s);
  /** Far enough that the whole ball fits, whatever the shape of the screen. */
  const home = () => {
    const narrow = Math.min(...inset.free()) / Math.max(1, host.clientHeight);
    return 1 / Math.sin(Math.atan(TAN * narrow * (input.small ? 0.9 : 0.86)));
  };
  const near = 1.035;

  const place = () => {
    const at = spherePoint(lat, lon);
    const north = spherePoint(lat + 0.01, lon)
      .sub(at)
      .normalize();
    const p = at
      .clone()
      .addScaledVector(at, (dist - 1) * Math.cos(tilt))
      .addScaledVector(north, -(dist - 1) * Math.sin(tilt));
    // Never into the ground, however far it leans.
    if (p.length() < near) p.setLength(near);
    stage.camera.position.copy(p);
    stage.camera.up.copy(north);
    stage.camera.lookAt(at);
    inset.apply(stage.camera);
    stage.camera.updateMatrixWorld();
    shared.eye.value.copy(p);
  };
  const v = new THREE.Vector3();
  const project = (la: number, lo: number, r = 1): [number, number] | null => {
    v.copy(spherePoint(la, lo, r));
    // In front of the horizon?
    if (v.dot(shared.eye.value) < 1.002) return null;
    v.project(stage.camera);
    return [((v.x + 1) / 2) * host.clientWidth, ((1 - v.y) / 2) * host.clientHeight];
  };
  const ray = new THREE.Raycaster();
  const unit = new THREE.Sphere(new THREE.Vector3(), 1);
  const spot = (x: number, y: number): [number, number] | null => {
    ray.setFromCamera(
      new THREE.Vector2((x / host.clientWidth) * 2 - 1, 1 - (y / host.clientHeight) * 2),
      stage.camera,
    );
    const p = ray.ray.intersectSphere(unit, new THREE.Vector3());
    return p
      ? [Math.asin(Math.max(-1, Math.min(1, p.y))) / RAD, wrap(Math.atan2(p.z, -p.x) / RAD - 180)]
      : null;
  };

  const look = () => ({
    paths: input.paths,
    pictures: o.pictures,
    style: o.style,
    layers: o.layers,
    dark: o.dark,
  });
  const paintBase = () => {
    baseStale = false;
    paintMap(
      baseCanvas.getContext('2d')!,
      baseCanvas.width,
      baseCanvas.height,
      { west: -180, north: 90, w: 360, h: 180 },
      { ...look(), line: baseCanvas.width / 2048 },
    );
    baseTex.needsUpdate = true;
  };
  /** Paint the part on screen sharply, once the view rests. */
  const paintPatch = () => {
    // Where the middle is moved aside, the far side reaches farther.
    const [sx, sy] = inset.shift();
    const up = 1 + (2 * Math.abs(sy)) / Math.max(1, host.clientHeight);
    const side = stage.camera.aspect * (1 + (2 * Math.abs(sx)) / Math.max(1, host.clientWidth));
    const half = Math.atan(TAN * Math.hypot(up, side));
    const reach = Math.sin(half) * dist;
    const lean = 1 + tilt * 1.5;
    const theta = (lean * (reach >= 1 ? Math.acos(1 / dist) : Math.asin(reach) - half)) / RAD;
    const across = Math.sin(theta * RAD) / Math.cos(lat * RAD);
    if (input.small || theta > 48 || across >= 0.98 || Math.abs(lat) + theta > 88) {
      patch.visible = false;
      patchAt.value.z = 0;
      return;
    }
    const w = Math.min(340, (2.1 * Math.asin(across)) / RAD);
    const h = Math.min(170, theta * 2.1);
    const north = Math.min(90, lat + h / 2 + theta * tilt * 0.4);
    const west = lon - w / 2;
    const px = size / Math.max(1, Math.max(host.clientWidth, host.clientHeight));
    paintMap(
      patchCanvas.getContext('2d')!,
      size,
      size,
      { west, north, w, h },
      {
        ...look(),
        line: Math.max(0.8, px * 0.95),
      },
    );
    patchTex.needsUpdate = true;
    patch.geometry.dispose();
    patch.geometry = new THREE.SphereGeometry(
      1,
      64,
      64,
      (west + 180) * RAD,
      w * RAD,
      (90 - north) * RAD,
      h * RAD,
    );
    patch.visible = true;
    patchAt.value.set(west, north, w, h);
  };

  const frame = (dt: number) => {
    if (gone) return;
    if (!dist) {
      dist = home();
      // Arrive from space, with a last quarter turn.
      if (!input.still) {
        setFlight([lat, wrap(lon - 150), dist * 2.6], [lat, lon, dist], 2600, 0, true);
        dist *= 2.6;
      }
    }
    if (baseStale) paintBase();
    let moving = inset.tick(dt, !!input.still);
    if (flight) {
      flight.t += dt * 1000;
      const raw = Math.min(1, flight.t / flight.ms);
      const k = ease(raw);
      const { from, to, hump, a, b, turn } = flight;
      if (turn > 0.02 && turn < 3.1) {
        const p = a
          .clone()
          .multiplyScalar(Math.sin((1 - k) * turn))
          .addScaledVector(b, Math.sin(k * turn))
          .normalize();
        lat = Math.asin(p.y) / RAD;
        lon = wrap(Math.atan2(p.z, -p.x) / RAD - 180);
      } else {
        lat = from[0]! + (to[0]! - from[0]!) * k;
        lon = wrap(from[1]! + wrap(to[1]! - from[1]!) * k);
      }
      dist =
        1 + (from[2]! - 1) * ((to[2]! - 1) / (from[2]! - 1)) ** k + Math.sin(raw * Math.PI) * hump;
      if (raw >= 1) flight = null;
      moving = true;
    } else if (speed) {
      const s = scaleOf(dist);
      lon = wrap(lon - (speed.x * dt) / s / Math.max(0.3, Math.cos(lat * RAD)));
      lat += (speed.y * dt) / s;
      const drop = Math.exp(-3 * dt);
      speed = { x: speed.x * drop, y: speed.y * drop };
      if (Math.hypot(speed.x, speed.y) < 6) speed = null;
      moving = true;
    } else if (spinning) {
      lon = wrap(lon + dt * 4);
      moving = true;
    }
    lat = Math.max(-85, Math.min(85, lat));
    // Lean back over a chosen country once it is close.
    const closeness = Math.max(0, Math.min(1, (3 - dist) / 1.2));
    const lean = slab && effects !== 'off' ? 0.62 * closeness * closeness * (3 - 2 * closeness) : 0;
    if (Math.abs(lean - tilt) > 0.002) {
      tilt += (lean - tilt) * Math.min(1, dt * 4.5);
      moving = true;
    } else tilt = lean;
    if (!flight) dist = Math.max(near, Math.min(Math.max(home(), 3.4) * 1.15, dist));
    shared.dark.value += ((o.layers.night ? 1 : 0) - shared.dark.value) * Math.min(1, dt * 5);
    if (Math.abs((o.layers.night ? 1 : 0) - shared.dark.value) > 0.01) moving = true;
    if (o.layers.night) {
      const s = sunAt(new Date(o.when ?? Date.now()));
      shared.sun.value.copy(spherePoint(s[0], s[1]));
    }
    place();
    fx.frame(dt, dist, stage.camera.position);
    shared.near.value = Math.max(0, Math.min(1, (2.2 - dist) / 1));
    shared.photo.value = o.style === 'satellite' ? 1 : 0;
    dots?.frame(dt, dist, stage.renderer.getPixelRatio());
    if (marks?.frame(dt, dist, stage.renderer.getPixelRatio(), o.layers)) moving = true;
    time += dt;
    for (const x of [slab, regionSlab]) {
      if (!x) continue;
      const was = x.up;
      x.tick(dt, time);
      if (x.up !== was) dirty = true;
    }
    if (!o.selected && effects !== 'off' && (sinceTrails += dt) > 14) wander();
    if (moving) {
      dirty = true;
      settle = 0;
      idle = 0;
    } else if (settle >= 0 && (settle += dt) > 0.12) {
      settle = -1;
      paintPatch();
    }
    if (!dirty && !(settle >= 0)) {
      // Only the effects move: the names stay as they are.
      if (effects === 'off' && ++idle > 2) stage.setRunning(false);
      return;
    }
    dirty = false;
    const { w, h, ratio } = fit(over, host);
    const g = over.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const raised: Project | undefined = slab
      ? (la, lo) => project(la, lo, 1.0007 + slab!.height * slab!.up)
      : undefined;
    drawOver(g, w, h, project, input.data(), {
      layers: o.layers,
      scale: scaleOf(dist),
      hover,
      selected: o.selected,
      region: o.region,
      hoverRegion: o.hoverRegion,
      marker: o.marker,
      style: o.style,
      dark: true,
      outlines: true,
      small: input.small,
      covered: inset.covered(),
      raised,
      raisedRegion: regionSlab
        ? (la, lo) =>
            project(la, lo, 1.0007 + slab!.height * slab!.up + regionSlab!.height * regionSlab!.up)
        : undefined,
    });
    if (dots) shown = drawDots(g, project, dots.seen(dist), o.dot, true);
    // Nothing moves: stop drawing until something does.
    if (!moving && settle < 0 && effects === 'off' && ++idle > 2) stage.setRunning(false);
  };
  const wake = (stale = false) => {
    if (gone) return;
    idle = 0;
    dirty = true;
    if (stale) settle = 0;
    stage.setRunning(true);
  };

  const drop = gestures(
    over,
    {
      down: () => {
        spinning = false;
        speed = null;
        flight = null;
        over.style.cursor = 'grabbing';
      },
      drag: (dx, dy) => {
        const s = scaleOf(dist);
        lon = wrap(lon - dx / s / Math.max(0.3, Math.cos(lat * RAD)));
        lat += dy / s;
        wake(true);
      },
      throw: (x, y) => {
        if (!input.still) speed = { x, y };
        wake(true);
      },
      zoom: (f) => {
        spinning = false;
        flight = null;
        dist = Math.max(near, 1 + (dist - 1) / f);
        wake(true);
      },
      tap: (x, y) => {
        over.style.cursor = 'grab';
        const dot = nearDot(shown, x, y);
        if (dot) return input.onDot?.(dot.id);
        const at = spot(x, y);
        if (!at) return;
        const found = whatIsAt(input.world, ...at);
        // Small islands are hard to hit: their marker, pressed at sea, opens them too.
        const mark = found.code || found.area ? null : marks?.near(x, y, project, o.layers, dist);
        input.onPick(mark ? { code: mark, area: null } : found, at);
      },
      hover: (x, y) => {
        const at = spot(x, y);
        let s = at ? whatIsAt(input.world, ...at) : null;
        const mark = s && !s.code && !s.area ? marks?.near(x, y, project, o.layers, dist) : null;
        if (mark) s = { code: mark, area: null };
        const dot = nearDot(shown, x, y);
        over.style.cursor = dot || (s && (s.code || s.area)) ? 'pointer' : 'grab';
        input.onHover(s, x, y, at ?? undefined, dot);
        if ((s?.code ?? null) !== hover) {
          hover = s?.code ?? null;
          wake();
        }
      },
      leave: () => {
        input.onHover(null, 0, 0);
        hover = null;
        wake();
      },
    },
    { wheel: !input.small },
  );
  const ro = new ResizeObserver(() => wake(true));
  ro.observe(host);
  const night = (img?: HTMLImageElement) => {
    if (!img || nightTex.image === img) return;
    nightTex.image = img;
    nightTex.needsUpdate = true;
  };
  night(o.pictures.night);
  fx.setTheme(o.sky);
  dots?.set(o.dots);
  raise();

  const go = (to: number[]) => {
    to = [Math.max(-84, Math.min(84, to[0]!)), wrap(to[1]!), to[2]!];
    speed = null;
    spinning = false;
    if (!dist) dist = home();
    if (input.still) [lat, lon, dist] = to as [number, number, number];
    else {
      const turn = Math.hypot(to[0]! - lat, wrap(to[1]! - lon));
      // Rise a little on long trips, so the ground doesn't rush by.
      setFlight([lat, lon, dist], to, 1250 + Math.min(1500, turn * 13), Math.min(0.75, turn / 150));
    }
    wake(true);
  };
  return {
    set(next) {
      const was = o;
      o = { ...o, ...next };
      night(o.pictures.night);
      if (was.sky !== o.sky) fx.setTheme(o.sky);
      if (was.dots !== o.dots) dots?.set(o.dots);
      raise();
      const inked =
        was.style !== o.style ||
        was.dark !== o.dark ||
        was.pictures !== o.pictures ||
        was.layers.borders !== o.layers.borders ||
        was.layers.nature !== o.layers.nature;
      if (inked) baseStale = true;
      wake(inked);
    },
    fly(to) {
      if (!to) return go([15, lon, home()]);
      const s = (Math.min(...inset.free()) * 0.62) / to.span;
      go([to.at[0], to.at[1], Math.max(near + 0.01, Math.min(home(), distOf(s)))]);
    },
    zoom(f) {
      go([lat, lon, Math.max(near, Math.min(home() * 1.1, 1 + (dist - 1) / f))]);
    },
    nudge(dx, dy) {
      const s = scaleOf(dist);
      go([
        lat - (dy * host.clientHeight) / s,
        lon + (dx * Math.min(host.clientWidth, host.clientHeight)) / s,
        dist,
      ]);
    },
    centre: () => [lat, lon],
    inset(i) {
      const was = home();
      if (!inset.set(i)) return;
      if (dist && !flight && !input.still) {
        // The whole globe stays whole, and a country stays as large in the free part.
        const to = 1 + ((dist - 1) * (home() - 1)) / (was - 1);
        if (Math.abs(to - dist) > 0.02 && !spinning)
          setFlight([lat, lon, dist], [lat, lon, to], 600, 0); // prettier-ignore
        else dist = to;
      } else if (flight && Math.abs(flight.to[2]! - was) < 0.01) flight.to[2] = home();
      wake(true);
    },
    redraw: () => {
      baseStale = true;
      wake(true);
    },
    dispose() {
      gone = true;
      ro.disconnect();
      drop();
      over.remove();
      slab?.dispose();
      regionSlab?.dispose();
      fx.dispose();
      marks?.dispose();
      dots?.dispose();
      stage.dispose();
      for (const t of [baseTex, patchTex, nightTex]) t.dispose();
    },
  };
}
