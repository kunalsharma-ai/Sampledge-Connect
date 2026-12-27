import { sunAt, whatIsAt } from '@sampledge/contracts';
import { THREE, createStage } from '../games/webgl/kit';
import { drawOver, paintMap } from './map-paint';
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

const spherePoint = (lat: number, lon: number, r = 1) => {
  const phi = (lon + 180) * RAD;
  const c = Math.cos(lat * RAD);
  return new THREE.Vector3(-Math.cos(phi) * c * r, Math.sin(lat * RAD) * r, Math.sin(phi) * c * r);
};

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
varying vec2 vMap;
varying vec3 vAt;
void main() {
  vec3 n = normalize(vAt);
  vec3 day = texture2D(map, vMap).rgb;
  float rim = max(dot(n, normalize(eye - n)), 0.0);
  vec3 lit = day * mix(0.62, 1.0, pow(rim, 0.45)) + vec3(0.10, 0.22, 0.45) * pow(1.0 - rim, 4.0);
  vec2 at = vec2(fract(atan(n.z, -n.x) / 6.28318531 + 1.0), 0.5 + asin(clamp(n.y, -1.0, 1.0)) / 3.14159265);
  vec3 lights = texture2D(night, at).rgb;
  vec3 dim = lights * 1.35 + day * 0.07;
  float light = smoothstep(-0.2, 0.12, dot(n, sun));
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
varying vec3 vN;
varying vec3 vP;
void main() {
  float edge = pow(clamp(dot(vN, normalize(vP - eye)) * 1.9, 0.0, 1.0), 3.0);
  gl_FragColor = vec4(0.32, 0.6, 1.0, edge * 0.62);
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
  let flight: { t: number; ms: number; from: number[]; to: number[]; hump: number } | null = null;
  let spinning = !!input.spin && !input.still;
  let gone = false;
  let idle = 0;
  let settle = 0;
  let baseStale = true;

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
  const over = layerCanvas(host);
  over.style.touchAction = input.small ? 'pan-y' : 'none';
  over.style.cursor = 'grab';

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
      uniforms: { eye: shared.eye },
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

  /** Pixels per degree at the point below the camera. */
  const scaleOf = (d: number) => (RAD * host.clientHeight) / 2 / (TAN * (d - 1));
  const distOf = (s: number) => 1 + (RAD * host.clientHeight) / 2 / (TAN * s);
  /** Far enough that the whole ball fits, whatever the shape of the screen. */
  const home = () => {
    const narrow = Math.min(1, host.clientWidth / Math.max(1, host.clientHeight));
    return 1 / Math.sin(Math.atan(TAN * narrow * (input.small ? 0.9 : 0.86)));
  };
  const near = 1.035;

  const place = () => {
    const p = spherePoint(lat, lon, dist);
    stage.camera.position.copy(p);
    stage.camera.up.set(0, 1, 0);
    stage.camera.lookAt(0, 0, 0);
    stage.camera.updateMatrixWorld();
    shared.eye.value.copy(p);
  };
  const v = new THREE.Vector3();
  const project = (la: number, lo: number): [number, number] | null => {
    v.copy(spherePoint(la, lo));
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
    const half = Math.atan(TAN * Math.hypot(1, stage.camera.aspect));
    const reach = Math.sin(half) * dist;
    const theta = (reach >= 1 ? Math.acos(1 / dist) : Math.asin(reach) - half) / RAD;
    const across = Math.sin(theta * RAD) / Math.cos(lat * RAD);
    if (input.small || theta > 48 || across >= 0.98 || Math.abs(lat) + theta > 88) {
      patch.visible = false;
      return;
    }
    const w = Math.min(340, (2.1 * Math.asin(across)) / RAD);
    const h = Math.min(170, theta * 2.1);
    const north = Math.min(90, lat + h / 2);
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
  };

  const frame = (dt: number) => {
    if (gone) return;
    if (!dist) {
      dist = home();
      // Arrive from space, with a last quarter turn.
      if (!input.still) {
        flight = {
          t: 0,
          ms: 1700,
          from: [lat, wrap(lon - 70), dist * 1.9],
          to: [lat, lon, dist],
          hump: 0,
        };
        dist *= 1.9;
      }
    }
    if (baseStale) paintBase();
    let moving = false;
    if (flight) {
      flight.t += dt * 1000;
      const raw = Math.min(1, flight.t / flight.ms);
      const k = ease(raw);
      const { from, to, hump } = flight;
      lat = from[0]! + (to[0]! - from[0]!) * k;
      lon = wrap(from[1]! + wrap(to[1]! - from[1]!) * k);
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
    if (!flight) dist = Math.max(near, Math.min(Math.max(home(), 3.4) * 1.15, dist));
    shared.dark.value += ((o.layers.night ? 1 : 0) - shared.dark.value) * Math.min(1, dt * 5);
    if (Math.abs((o.layers.night ? 1 : 0) - shared.dark.value) > 0.01) moving = true;
    if (o.layers.night) {
      const s = sunAt(new Date());
      shared.sun.value.copy(spherePoint(s[0], s[1]));
    }
    place();
    if (moving) {
      settle = 0;
      idle = 0;
    } else if (settle >= 0 && (settle += dt) > 0.12) {
      settle = -1;
      paintPatch();
    }
    const { w, h, ratio } = fit(over, host);
    const g = over.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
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
    });
    // Nothing moves: stop drawing until something does.
    if (!moving && settle < 0 && ++idle > 2) stage.setRunning(false);
  };
  const wake = (stale = false) => {
    if (gone) return;
    idle = 0;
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
        const at = spot(x, y);
        if (at) input.onPick(whatIsAt(input.world, ...at), at);
      },
      hover: (x, y) => {
        const at = spot(x, y);
        const s = at ? whatIsAt(input.world, ...at) : null;
        over.style.cursor = s && (s.code || s.area) ? 'pointer' : 'grab';
        input.onHover(s, x, y, at ?? undefined);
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

  const go = (to: number[]) => {
    speed = null;
    spinning = false;
    if (!dist) dist = home();
    if (input.still) [lat, lon, dist] = to as [number, number, number];
    else {
      const turn = Math.hypot(to[0]! - lat, wrap(to[1]! - lon));
      // Rise a little on long trips, so the ground doesn't rush by.
      flight = {
        t: 0,
        ms: 900 + Math.min(900, turn * 9),
        from: [lat, lon, dist],
        to,
        hump: Math.min(0.5, turn / 220),
      };
    }
    wake(true);
  };
  return {
    set(next) {
      const was = o;
      o = { ...o, ...next };
      night(o.pictures.night);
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
      const s = (Math.min(host.clientWidth, host.clientHeight) * 0.62) / to.span;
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
    redraw: () => {
      baseStale = true;
      wake(true);
    },
    dispose() {
      gone = true;
      ro.disconnect();
      drop();
      over.remove();
      stage.dispose();
      for (const t of [baseTex, patchTex, nightTex]) t.dispose();
    },
  };
}
