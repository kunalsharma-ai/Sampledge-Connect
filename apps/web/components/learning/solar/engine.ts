import { SOLAR_BODIES, SOLAR_ORBITS, learnDice, solarBody } from '@sampledge/contracts';
import { THREE, createStage } from '@sampledge/game-boards/three';
import {
  SKY_FROM, SKY_TO, axisOf, lengthOf, moonFrom, placeOf, toPlane, tripTimes, yearOf, type Vec,
} from '@/lib/solar-sky'; // prettier-ignore
import { ease, fit, gestures, layerCanvas } from '../map-engine';
import { colour, createBall, createMaps, place, type Ball } from './balls';
import { createDeep, type DeepView } from './deep';
import { ECLIPSE_TURN, type EclipseClock } from './eclipse';
import { NEAR_UNIT, REAL_UNIT, SQUEEZE, shownFar, shownMoon, shownPlace, shownSize } from './scale';
import {
  BELT_FRAG, BELT_VERT, PATH_FRAG, PATH_VERT, SKY_FRAG, SKY_VERT, STAR_FRAG, STAR_VERT,
} from './shaders'; // prettier-ignore
import { makeTail } from './tail';
import { SPACE_SKIES, type SpaceSkyId } from './skies';
import { createWarp } from './warp';
import { createInset, type Inset } from '../view-inset';

/**
 * The 3D solar system (docs/solar-system.md → The engine). Everything is placed around whatever the
 * camera looks at, so a planet far from the Sun stays sharp and steady even in the true scale. The
 * clock, the places, the leaning axes and the turning are real; what is only decoration is listed
 * under "What is real in this picture" on the screen.
 */
export interface SkyData {
  /** [right ascension °, declination °, magnitude, colour index] */
  stars: [number, number, number, number][];
  lines: { id: string; name: string; at: [number, number]; lines: [number, number][][] }[];
}
export interface SpaceOptions {
  paths: boolean;
  names: boolean;
  constellations: boolean;
  belts: boolean;
  /** Streaks, clouds of colour, twinkling. */
  effects: boolean;
  /** True to scale, or the overview. */
  real: boolean;
  /** Colours of the drawn mist between the stars. */
  sky: SpaceSkyId;
}
export type SpaceView = 'system' | DeepView;
export interface SpaceInput {
  host: HTMLElement;
  options: SpaceOptions;
  sky: () => SkyData | null;
  onPick: (id: string) => void;
  /** Zoomed out of the solar system or back into it. */
  onView: (v: SpaceView) => void;
  onTime: (ms: number, playing: boolean) => void;
  onLoading: (done: number, all: number) => void;
  onLost: () => void;
  /** Move without flights, and don't start the clock. */
  still: boolean;
  /** `auto` follows the device; `low` is for slower ones. */
  quality: 'auto' | 'low' | 'high';
}
export interface SpaceEngine {
  set(o: Partial<SpaceOptions>): void;
  /** Look at a body, `close` radii away; null = the whole system. */
  focus(id: string | null, close?: number): void;
  /** The system from so far out that this many AU fit in the picture. */
  reach(au: number): void;
  view(v: SpaceView, id?: string): void;
  compare(ids: string[]): void;
  /** The eclipse on screen and its own clock; `moment` sets it and lets it run or rest. */
  eclipse(): EclipseClock | null;
  moment(ms: number, run: boolean): void;
  zoom(f: number): void;
  turn(dx: number, dy: number): void;
  pan(dx: number, dy: number): void;
  reset(): void;
  time(ms: number): void;
  play(on: boolean): void;
  /** Seconds of space time in one second. */
  speed(rate: number): void;
  ground(id: string, on: boolean): void;
  /** What a drag does. */
  hand(mode: 'turn' | 'move'): void;
  /** A line between two bodies with words on it; null takes it away. */
  link(pair: { a: string; b: string; text: string } | null): void;
  light(): boolean;
  /** What floating panels cover: the picture's middle moves out of their way. */
  inset(i: Inset): void;
  dispose(): void;
}
const RAD = Math.PI / 180;
const DAY = 86_400_000;
const FOV = 42;
const TAN = Math.tan((FOV / 2) * RAD);
const PAGE_FONT = '-apple-system, "Segoe UI", Roboto, sans-serif';

/** Farther things that have a name but no ball: [name, AU, direction]. */
const VOYAGERS: { id: string; name: string; from: string; au: number; year: number; ra: number; dec: number }[] = [
  { id: 'voyager1', name: 'Voyager 1', from: '2026-11-18', au: 172.2, year: 3.57, ra: 258.2, dec: 12.3 },
  { id: 'voyager2', name: 'Voyager 2', from: '2026-11-18', au: 144.3, year: 3.23, ra: 301.5, dec: -59.6 },
]; // prettier-ignore

export function createSpace(input: SpaceInput): SpaceEngine {
  const { host } = input;
  let o = input.options;
  let view: SpaceView = 'system';
  let gone = false;
  const stage = createStage(host, {
    background: '#050816',
    fov: FOV,
    want: input.quality,
    frame: (dt) => frame(dt),
    after: () => names(),
    onLost: input.onLost,
  });
  stage.renderer.toneMapping = THREE.NoToneMapping;
  stage.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  stage.scene.background = colour('#050816');
  stage.canvas.style.position = 'absolute';
  stage.canvas.style.inset = '0';
  stage.canvas.setAttribute('aria-hidden', 'true');
  const light = stage.quality() === 'low';
  const over = layerCanvas(host);
  over.style.touchAction = 'none';
  over.style.cursor = 'grab';
  over.setAttribute('aria-hidden', 'true');
  const maps = createMaps(input.onLoading);
  const dots = { value: stage.renderer.getPixelRatio() };
  const inset = createInset(host);
  const warp = createWarp(light ? 110 : 300);
  stage.scene.add(warp.lines);

  // ─── the sky ──────────────────────────────────────────────────────────────
  const sky = new THREE.Group();
  const eq = (ra: number, dec: number) =>
    place(toPlane(Math.cos(ra * RAD) * Math.cos(dec * RAD), Math.sin(ra * RAD) * Math.cos(dec * RAD), Math.sin(dec * RAD))); // prettier-ignore
  const nebula = { value: o.effects ? 1 : 0 };
  const skyOf = (id: SpaceSkyId) => SPACE_SKIES.find((x) => x.id === id) ?? SPACE_SKIES[0]!;
  const mist = [colour(skyOf(o.sky).mist[0]), colour(skyOf(o.sky).mist[1])] as const;
  const starTime = { value: 0 };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.ShaderMaterial({
      defines: { OCTAVES: light ? 3 : 5 },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        north: { value: eq(192.86, 27.13) },
        core: { value: eq(266.4, -28.94) },
        nebula,
        time: starTime,
        mist1: { value: mist[0] },
        mist2: { value: mist[1] },
      },
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  sky.add(dome);
  const lineMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: 'varying vec3 vD; void main() { gl_FragColor = vec4(0.42, 0.62, 1.0, 0.34); }',
    transparent: true,
    depthWrite: false,
  });
  let lines: THREE.LineSegments | null = null;
  const signs: { name: string; at: THREE.Vector3 }[] = [];
  const paintSky = () => {
    const data = input.sky();
    if (!data || lines) return;
    const list = light ? data.stars.filter((s) => s[2] < 5.2) : data.stars;
    const g = new THREE.BufferGeometry();
    const at = new Float32Array(list.length * 3);
    const tint = new Float32Array(list.length * 3);
    list.forEach((s, i) => {
      const p = eq(s[0], s[1]);
      at.set([p.x, p.y, p.z], i * 3);
      // From blue-white to orange, as their measured colour says.
      const k = Math.max(-0.3, Math.min(1.8, s[3]));
      const warm = (k + 0.3) / 2.1;
      tint.set([0.68 + warm * 0.36, 0.78 + (0.5 - Math.abs(warm - 0.42)) * 0.3, 1.08 - warm * 0.62], i * 3); // prettier-ignore
    });
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    g.setAttribute(
      'mag',
      new THREE.BufferAttribute(
        Float32Array.from(list, (s) => s[2]),
        1,
      ),
    );
    const stars = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        uniforms: { dots, time: starTime },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    stars.frustumCulled = false;
    stars.renderOrder = -9;
    const pts: number[] = [];
    for (const c of data.lines) {
      signs.push({ name: c.name, at: eq(...c.at) });
      for (const l of c.lines)
        for (let i = 1; i < l.length; i++)
          for (const p of [l[i - 1]!, l[i]!]) pts.push(...eq(...p).toArray());
    }
    lines = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
      lineMat,
    );
    lines.frustumCulled = false;
    lines.renderOrder = -8;
    lines.visible = o.constellations;
    sky.add(stars, lines);
  };
  stage.scene.add(sky);

  // ─── the solar system ─────────────────────────────────────────────────────
  /** Holds what is measured from the Sun; it moves so that the camera's target is at zero. */
  const system = new THREE.Group();
  stage.scene.add(system);
  const real = { value: o.real ? 1 : 0 };
  const scaleDefs = { NEAR_UNIT: `${NEAR_UNIT}.0`, SQUEEZE, REAL_UNIT: `${REAL_UNIT}.0` };
  const balls = new Map<string, Ball>();
  const SHOWN = SOLAR_BODIES.filter((b) => b.kind !== 'comet' || b.id in SOLAR_ORBITS);
  for (const b of SHOWN) {
    if (b.kind !== 'star' && b.kind !== 'moon' && b.kind !== 'planet' && !(b.id in SOLAR_ORBITS) && b.id !== 'pluto') continue; // prettier-ignore
    const ball = createBall(b.id, maps, light);
    balls.set(b.id, ball);
    stage.scene.add(ball.group);
  }
  const roots = [...balls.keys()].filter((id) => !solarBody(id)!.parent && id !== 'sun');

  let now = Math.max(SKY_FROM, Math.min(SKY_TO, Date.now()));
  const paths = new Map<string, { line: THREE.Line; m: THREE.ShaderMaterial; year: number }>();
  const makePath = (id: string) => {
    const b = solarBody(id)!;
    const year = yearOf(id);
    const N = b.kind === 'comet' ? 700 : 361;
    const at = new Float32Array(N * 3);
    const phase = new Float32Array(N);
    const from = now;
    // Along a whole trip around now. Beyond the models' years the same path is used again.
    const times = tripTimes(id, from, N);
    for (let i = 0; i < N; i++) {
      const p = placeOf(id, times[i]!);
      at.set([p[0], p[2], -p[1]], i * 3);
      phase[i] = 0.5 + (times[i]! - from) / (year * DAY);
    }
    const m = new THREE.ShaderMaterial({
      defines: scaleDefs,
      vertexShader: PATH_VERT,
      fragmentShader: PATH_FRAG,
      uniforms: { real, now: { value: 0.5 }, tint: { value: colour(b.colour) }, strong: { value: 0 } }, // prettier-ignore
      transparent: true,
      depthWrite: false,
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
    const line = new THREE.Line(g, m);
    line.frustumCulled = false;
    line.userData.from = from;
    system.add(line);
    paths.set(id, { line, m, year });
  };
  for (const id of roots) makePath(id);

  const days = { value: 0 };
  const reach = { value: 1 };
  const belts = new THREE.Group();
  const belt = (n: number, seed: string, tint: string, one: (dice: () => number) => [a: number, e: number, i: number]) => {
    const dice = learnDice(seed);
    const path = new Float32Array(n * 4);
    const turn = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) {
      const [a, e, i] = one(dice);
      path.set([a, e, i * RAD, dice() * 6.2831], k * 4);
      turn.set([dice() * 6.2831, dice() * 6.2831], k * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('path', new THREE.BufferAttribute(path, 4));
    g.setAttribute('turn', new THREE.BufferAttribute(turn, 2));
    const p = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        defines: scaleDefs,
        vertexShader: BELT_VERT,
        fragmentShader: BELT_FRAG,
        uniforms: { real, days, dots, reach, tint: { value: colour(tint) }, strong: { value: 0.85 } },
        transparent: true,
        depthWrite: false,
      }),
    );
    p.frustumCulled = false;
    belts.add(p);
  }; // prettier-ignore
  /** Places where Jupiter's pull has swept the belt clean. */
  const GAPS = [2.502, 2.825, 2.958];
  belt(light ? 1400 : 5200, 'asteroids', '#cdb89c', (d) => {
    let a = 0;
    do a = 2.12 + d() * 1.2;
    while (GAPS.some((g) => Math.abs(a - g) < 0.022));
    return [a, d() * 0.2, Math.abs(d() + d() - 1) * 22];
  });
  belt(light ? 700 : 2600, 'kuiper', '#8fb0d6', (d) => [39.4 + d() * 8.6, d() * 0.14, Math.abs(d() + d() - 1) * 24]); // prettier-ignore
  system.add(belts);

  /** The edge of the Sun's wind, and the shell of comets far outside. */
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vN; varying vec3 vE; void main() { vN = normalize(mat3(modelViewMatrix) * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); vE = -normalize(p.xyz); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform float strong; varying vec3 vN; varying vec3 vE; void main() { float k = pow(1.0 - abs(dot(normalize(vN), vE)), 2.6); gl_FragColor = vec4(0.35, 0.62, 1.0, k * strong); }`,
      uniforms: { strong: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  system.add(bubble);
  const cloudDice = learnDice('oort');
  const shell = new Float32Array((light ? 1500 : 4500) * 3);
  for (let i = 0; i < shell.length; i += 3) {
    const z = cloudDice() * 2 - 1;
    const a = cloudDice() * 6.2831;
    const r = 2000 * 50 ** cloudDice();
    shell.set([r * Math.sqrt(1 - z * z) * Math.cos(a), r * z, r * Math.sqrt(1 - z * z) * Math.sin(a)], i); // prettier-ignore
  }
  const oort = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(shell, 3)),
    new THREE.ShaderMaterial({
      defines: scaleDefs,
      vertexShader: `uniform float real; uniform float dots; vec3 scaled(vec3 au) { float r = length(au); return au / r * exp(mix(log(NEAR_UNIT) + SQUEEZE * log(r), log(REAL_UNIT) + log(r), real)); } void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(scaled(position), 1.0); gl_PointSize = 1.6 * dots; }`,
      fragmentShader: `uniform float strong; void main() { gl_FragColor = vec4(0.62, 0.76, 1.0, strong); }`,
      uniforms: { real, dots, strong: { value: 0 } },
      transparent: true,
      depthWrite: false,
    }),
  );
  oort.frustumCulled = false;
  system.add(oort);

  /** Tails of the comets on their paths. */
  const tails = roots.filter((id) => solarBody(id)!.kind === 'comet').map((id) => ({ id, ...makeTail(light ? 500 : 1600, dots) })); // prettier-ignore
  for (const t of tails) stage.scene.add(t.points);

  /** Decoration: a small body that crosses the picture. */
  const streaks = Array.from({ length: 3 }, (_, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array([0.8, 0.9, 1, 1, 0.8, 0.9, 1, 0]), 4)); // prettier-ignore
    const line = new THREE.Line(
      g,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
    );
    line.frustumCulled = false;
    line.visible = false;
    stage.scene.add(line);
    return { line, wait: 2 + i * 4, t: 0, a: new THREE.Vector3(), d: new THREE.Vector3() };
  });

  const deep = createDeep(stage.scene, { light, dots, still: input.still, maps });

  // ─── camera ───────────────────────────────────────────────────────────────
  let target: string | null = null;
  let turnTo = 0.6;
  let lift = 0.42;
  let dist = 0;
  const shift = new THREE.Vector3();
  let spin: { x: number; y: number } | null = null;
  let flight: { t: number; ms: number; from: Vec; dist: number; to: number; turn: number; lift: number; turnEnd: number; liftEnd: number } | null = null; // prettier-ignore
  let mixing = false;
  let playing = !input.still;
  let rate = 10 * 86400;
  let time = 0;
  /** When the last flight ended. */
  let landed = -9;
  let lineup: string[] | null = null;
  let told = 0;

  const places = new Map<string, Vec>();
  const measure = () => {
    for (const id of roots) places.set(id, placeOf(id, now));
  };
  measure();
  /** Where something is in the scene, measured from the Sun. */
  const spot = (id: string | null): Vec => {
    if (!id || id === 'sun') return [0, 0, 0];
    const b = solarBody(id)!;
    if (!b.parent) return shownPlace(places.get(id) ?? placeOf(id, now), real.value);
    const p = spot(b.parent);
    const m = moonFrom(b, now);
    const k = shownMoon(id, lengthOf(m), real.value) / lengthOf(m);
    return [p[0] + m[0] * k, p[1] + m[2] * k, p[2] - m[1] * k];
  };
  const between = (p: { a: string; b: string }): Vec => {
    const [a, b] = [spot(p.a), spot(p.b)];
    return [0, 1, 2].map((i) => (a[i]! + b[i]!) / 2) as Vec;
  };
  let linked: { a: string; b: string; text: string } | null = null;
  /** The part of the picture's height that is free for a round thing. */
  const narrow = () => {
    const [w, h] = inset.free();
    return Math.min(h, w * 1.05) / Math.max(1, host.clientHeight);
  };
  /** A distance from which something of this size fills most of the picture. */
  const fitting = (r: number, part = 0.62) => r / Math.sin(Math.atan(TAN * narrow() * part));
  /** The whole system. Seen at a slant it is wide and low, so a wide screen shows it larger. */
  const wide = () => {
    const [w, h] = inset.free();
    const part = Math.min(h * 1.5, w) / Math.max(1, host.clientHeight);
    return shownFar(real.value > 0.5 ? 1.75 : 9.5, real.value) / Math.sin(Math.atan(TAN * part * 0.93)); // prettier-ignore
  };
  const ringed = (id: string) => (id === 'saturn' ? 1.9 : 1);
  const closeOn = (id: string) => fitting(shownSize(id, o.real ? 1 : 0) * ringed(id), 0.6);
  const nearest = () =>
    target ? shownSize(target, real.value) * 1.18 : shownFar(0.05, real.value);
  const farthest = () => shownFar(130_000, real.value) * 1.6;
  /** Follows the target; during a flight, between the old and the new one. */
  const centreOf = (): Vec => {
    const to = linked && !target ? between(linked) : spot(target);
    if (!flight) return to;
    const k = ease(Math.min(1, flight.t / flight.ms));
    return [0, 1, 2].map((i) => flight!.from[i]! + (to[i]! - flight!.from[i]!) * k) as Vec;
  };
  const fly = (id: string | null, to: number, turn = turnTo, up = lift) => {
    const from = centreOf().map((x, i) => x + shift.getComponent(i)) as Vec;
    shift.set(0, 0, 0);
    target = id;
    spin = null;
    if (input.still || !dist) {
      [dist, turnTo, lift, flight] = [to, turn, up, null];
    } else {
      const end = turnTo + Math.atan2(Math.sin(turn - turnTo), Math.cos(turn - turnTo));
      flight = { t: 0, ms: 2200, from, dist, to, turn: turnTo, lift, turnEnd: end, liftEnd: up };
    }
    wake();
  };
  /** From the sunny side, a little to one side so that the shadow shows its shape. */
  const sunny = (id: string): [turn: number, lift: number] => {
    if (id === 'sun') {
      // Where no planet stands in between.
      const inner = ['mercury', 'venus', 'earth', 'mars'].map(spot).map((q) => Math.atan2(q[2], q[0])); // prettier-ignore
      const free = (t: number) => Math.min(...inner.map((q) => 1 - Math.cos(t - q)));
      const turns = Array.from({ length: 36 }, (_, i) => (i / 18) * Math.PI);
      return [turns.sort((x, y) => free(y) - free(x))[0]!, 0.14];
    }
    const p = spot(solarBody(id)?.parent ?? id);
    const turn = Math.atan2(-p[2], -p[0]) + 0.75;
    if (id !== 'saturn') return [turn, 0.16];
    // Of Saturn's rings, the side that the Sun shines on.
    const pole = place(axisOf(id, now).north);
    const lit = Math.sign(pole.dot(v.set(-p[0], -p[1], -p[2])));
    const open = (up: number) => lit * pole.dot(v.set(Math.cos(turn) * Math.cos(up), Math.sin(up), Math.sin(turn) * Math.cos(up))); // prettier-ignore
    const lifts = Array.from({ length: 25 }, (_, i) => (i - 12) * 0.08);
    return [turn, lifts.sort((a, b) => Math.abs(open(a) - 0.33) - Math.abs(open(b) - 0.33) + (Math.abs(a) - Math.abs(b)) * 0.05)[0]!]; // prettier-ignore
  };

  const sunDir = new THREE.Vector3();
  const seen = new Map<string, { x: number; y: number; r: number; z: number }>();
  const busy = new Set<string>();
  const v = new THREE.Vector3();
  const place3 = () => {
    const c = stage.camera;
    c.position.set(Math.cos(turnTo) * Math.cos(lift), Math.sin(lift), Math.sin(turnTo) * Math.cos(lift)).multiplyScalar(dist).add(shift); // prettier-ignore
    c.up.set(0, 1, 0);
    c.lookAt(shift);
    c.near = Math.max(1e-7, dist * 0.004);
    c.far = Math.max(dist * 60, shownFar(60, real.value) * 3);
    if (view !== 'system') c.far = dist * 400;
    inset.apply(c);
    c.updateMatrixWorld();
  };
  /** Pixels for one unit at a distance. */
  const pixels = (d: number) => host.clientHeight / 2 / (TAN * Math.max(d, 1e-9));

  const aside = () => {
    const p = places.get(solarBody(target ?? '')?.parent ?? target ?? '');
    return p ? Math.atan2(-p[1], p[0]) : 0;
  };
  let measured = 0;
  let lastDt = 1 / 60;
  const frame = (dt: number) => {
    if (gone) return;
    paintSky();
    lastDt = dt;
    time += dt;
    inset.tick(dt, input.still);
    dots.value = stage.renderer.getPixelRatio();
    starTime.value = o.effects && !input.still ? time : 0;
    nebula.value += ((o.effects ? 1 : 0.25) - nebula.value) * Math.min(1, dt * 3);
    for (const [i, c] of mist.entries()) c.lerp(colour(skyOf(o.sky).mist[i]!), input.still ? 1 : Math.min(1, dt * 2)); // prettier-ignore
    const rush =
      flight && o.effects ? Math.min(1, Math.abs(Math.log(flight.to / flight.dist)) / 2.2) : 0;
    warp.frame(
      dt,
      rush * Math.sin(Math.min(1, flight ? flight.t / flight.ms : 0) * Math.PI),
      stage.camera.aspect,
      inset.shift(),
      host,
    );
    if (!dist) {
      dist = wide() * (input.still ? 1 : 3.4);
      if (!input.still) {
        flight = { t: 0, ms: 3800, from: [0, 0, 0], dist, to: wide(), turn: turnTo + 1.5, lift: 0.95, turnEnd: turnTo, liftEnd: 0.4 }; // prettier-ignore
      }
    }
    if (playing && view === 'system') {
      const next = now + dt * 1000 * rate;
      now = Math.max(SKY_FROM, Math.min(SKY_TO, next));
      if (now !== next) playing = false;
    }
    if (time - told > 0.2) {
      told = time;
      input.onTime(now, playing);
    }
    if (mixing) {
      const goal = o.real ? 1 : 0;
      const was = nearest();
      real.value += Math.sign(goal - real.value) * Math.min(Math.abs(goal - real.value), dt * (input.still ? 99 : 0.7)); // prettier-ignore
      // Stay as close, measured in the thing we look at.
      if (!flight) dist *= nearest() / was;
      if (real.value === goal) mixing = false;
    }
    if (measured !== now) {
      const was = aside();
      measured = now;
      measure();
      // Goes round with the planet, so that its sunny side stays in view.
      const by = aside() - was;
      if (target && view === 'system') turnTo += Math.atan2(Math.sin(by), Math.cos(by));
    }
    if (flight) {
      flight.t += dt * 1000;
      const raw = Math.min(1, flight.t / flight.ms);
      const k = ease(raw);
      dist = Math.exp(Math.log(flight.dist) * (1 - k) + Math.log(flight.to) * k);
      turnTo = flight.turn + (flight.turnEnd - flight.turn) * k;
      lift = flight.lift + (flight.liftEnd - flight.lift) * k;
      if (raw >= 1) {
        flight = null;
        landed = time;
      }
    } else if (spin) {
      turnTo += spin.x * dt;
      lift += spin.y * dt;
      const k = Math.exp(-3.2 * dt);
      spin = { x: spin.x * k, y: spin.y * k };
      if (Math.hypot(spin.x, spin.y) < 0.01) spin = null;
    } else if (view !== 'system' && view !== 'eclipse' && !input.still) turnTo += dt * 0.022;
    lift = Math.max(-1.45, Math.min(1.45, lift));

    const isSystem = view === 'system';
    system.visible = isSystem && !lineup;
    dome.visible = view !== 'galaxy';
    // These figures only look like this from here.
    if (lines) lines.visible = isSystem && o.constellations;
    for (const b of balls.values()) b.group.visible = isSystem;
    for (const t of tails) t.points.visible = isSystem && !lineup;
    if (!isSystem) {
      place3();
      deep.frame(dt, time, dist, stage.camera);
      return;
    }
    if (!flight) dist = Math.max(nearest(), Math.min(farthest(), dist));
    // Far enough out, the Sun is one star of the Milky Way.
    if (!flight && !lineup && dist > farthest() * 0.94) {
      input.onView('galaxy');
      return api.view('galaxy');
    }
    place3();
    const c = centreOf();
    system.position.set(-c[0], -c[1], -c[2]);
    seen.clear();
    busy.clear();
    if (lineup) return drawLineup();
    const px = pixels(1);
    for (const [id, ball] of balls) {
      const b = solarBody(id)!;
      const p = id === 'sun' ? [0, 0, 0] : spot(id);
      const at = [p[0]! - c[0], p[1]! - c[1], p[2]! - c[2]] as Vec;
      const size = shownSize(id, real.value);
      const away = v.set(...at).distanceTo(stage.camera.position);
      const r = size * (px / Math.max(away, 1e-9));
      // Moons only near their planet; balls smaller than a dot are drawn as a marker.
      const lost = b.parent ? r < 0.9 : r < 0.35;
      ball.group.visible = !lost;
      const lit = b.parent ? spot(b.parent) : p;
      sunDir.set(-lit[0]!, -lit[1]!, -lit[2]!).normalize();
      if (!lost) {
        const axis = axisOf(id, now);
        ball.set({ size, at, axis, turn: turning(id, axis.spin), sun: sunDir, time });
        const key = ball.need(r * 2 * stage.renderer.getPixelRatio());
        if (key) busy.add(key);
      }
      v.project(stage.camera);
      if (v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2)
        seen.set(id, { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight, r, z: away }); // prettier-ignore
    }
    const aim = target ? seen.get(target) : null;
    for (const [id, s] of seen) {
      // Nothing large may stand before what we look at, and nothing behind a ball gets a name.
      const over = aim && id !== target && s.z < aim.z && s.r > aim.r * 0.12 && Math.hypot(s.x - aim.x, s.y - aim.y) < s.r + aim.r; // prettier-ignore
      if (over) balls.get(id)!.group.visible = false;
      const behind = [...seen].some(([k, t]) => k !== id && t.z < s.z && t.r > 3 && Math.hypot(t.x - s.x, t.y - s.y) < t.r); // prettier-ignore
      if (over || behind) seen.delete(id);
    }
    maps.trim(busy);
    days.value = (now - Date.UTC(2000, 0, 1)) / DAY;
    reach.value = shownFar(3, real.value) * 1.5;
    belts.visible = o.belts;
    for (const [id, p] of paths) {
      const b = solarBody(id)!;
      const main = b.kind === 'planet';
      p.line.visible = o.paths;
      p.m.uniforms.now!.value = 0.5 + (now - (p.line.userData.from as number)) / (p.year * DAY);
      p.m.uniforms.strong!.value = (id === target ? 1 : main ? 0.75 : 0.34) * Math.min(1, Math.max(0.12, dist / (shownSize(target ?? 'sun', real.value) * 14))); // prettier-ignore
    }
    const edge = shownFar(120, real.value);
    bubble.scale.setScalar(edge);
    (bubble.material as THREE.ShaderMaterial).uniforms.strong!.value = o.belts ? fade(dist, edge * 0.5, edge * 1.3) * (1 - fade(dist, edge * 12, edge * 40)) * 0.55 : 0; // prettier-ignore
    (oort.material as THREE.ShaderMaterial).uniforms.strong!.value = o.belts ? fade(dist, shownFar(500, real.value), shownFar(6000, real.value)) * 0.5 : 0; // prettier-ignore
    for (const t of tails) t.move(places.get(t.id)!, spot(t.id), c, real.value, time);
    for (const s of streaks) cross(s, dt);
  };
  const fade = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));
  /** At high speed the balls would only flicker: then they turn at a speed the eye can follow. */
  const turns = new Map<string, number>();
  const turning = (id: string, spinDeg: number) => {
    const b = solarBody(id);
    const hours = Math.abs(b?.spin ?? (b?.period ?? 1) * 24);
    const perSecond = playing ? ((rate / 3600) * 360) / hours : 0;
    const shown =
      perSecond > 50
        ? (turns.get(id) ?? spinDeg * RAD) +
          (Math.sign(b?.spin ?? 1) || 1) * (id === target ? 14 : 50) * RAD * lastDt
        : spinDeg * RAD;
    turns.set(id, shown);
    return shown;
  };
  const cross = (s: (typeof streaks)[number], dt: number) => {
    const on = o.effects && !input.still && !light;
    if (!on || (s.wait -= dt) > 0) return void (s.line.visible = false);
    if (!s.line.visible) {
      s.line.visible = true;
      s.t = 0;
      const c = stage.camera;
      const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
      const ahead = c.getWorldDirection(new THREE.Vector3());
      s.a.copy(c.position).addScaledVector(ahead, dist * 1.6).addScaledVector(right, (Math.random() - 0.5) * dist * 1.4).addScaledVector(up, (0.1 + Math.random() * 0.5) * dist); // prettier-ignore
      s.d.copy(right).multiplyScalar(Math.random() < 0.5 ? -1 : 1).addScaledVector(up, -0.35 - Math.random() * 0.4).normalize().multiplyScalar(dist * 0.95); // prettier-ignore
    }
    s.t += dt;
    const k = s.t / 1.1;
    const at = (s.line.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array; // prettier-ignore
    const head = s.a.clone().addScaledVector(s.d, k);
    const tail = s.a.clone().addScaledVector(s.d, Math.max(0, k - 0.22));
    at.set([head.x, head.y, head.z, tail.x, tail.y, tail.z]);
    s.line.geometry.getAttribute('position').needsUpdate = true;
    (s.line.material as THREE.LineBasicMaterial).opacity =
      Math.sin(Math.min(1, k) * Math.PI) * 0.75;
    if (k >= 1) {
      s.line.visible = false;
      s.wait = 5 + Math.random() * 9;
    }
  };

  /** Planets side by side, all at the same scale. */
  const drawLineup = () => {
    const ids = lineup!;
    const most = Math.max(...ids.map((id) => solarBody(id)!.radius));
    const gap = most * 0.35;
    const width = (id: string) => solarBody(id)!.radius * (id === 'saturn' ? 2.35 : 1);
    let x = 0;
    const at = ids.map((id) => {
      const w = Math.max(width(id), most * 0.16);
      const here = x + w;
      x = here + w + gap;
      return here;
    });
    const mid = (x - gap) / 2;
    const k = 10 / most;
    system.visible = false;
    for (const b of balls.values()) b.group.visible = false;
    for (const s of streaks) s.line.visible = false;
    const c = stage.camera;
    const [fw, fh] = inset.free();
    const across = (TAN * fw) / Math.max(1, host.clientHeight);
    dist = Math.max((((x - gap) / 2) * k * 1.12) / across, (11.5 * host.clientHeight) / (TAN * fh));
    c.position.set(0, dist * 0.09, dist);
    c.lookAt(0, 0, 0);
    c.near = dist * 0.05;
    c.far = dist * 4;
    inset.apply(c);
    c.updateMatrixWorld();
    sunDir.set(-0.62, 0.34, 0.75).normalize();
    ids.forEach((id, i) => {
      const ball = balls.get(id);
      if (!ball) return;
      const b = solarBody(id)!;
      const size = b.radius * k;
      const p: Vec = [(at[i]! - mid) * k, 0, 0];
      ball.group.visible = true;
      const lean = (b.lean ?? 0) * RAD;
      const axis = { north: [Math.sin(lean) * 0.92, -0.25, Math.cos(lean)] as Vec, node: [Math.cos(lean), 0, -Math.sin(lean)] as Vec, spin: 0 }; // prettier-ignore
      const n = new THREE.Vector3(...axis.north).normalize();
      const q = new THREE.Vector3(...axis.node);
      q.addScaledVector(n, -q.dot(n)).normalize();
      ball.set({ size, at: p, axis: { north: n.toArray() as Vec, node: q.toArray() as Vec, spin: 0 }, turn: input.still ? 0 : time * 0.25 * (Math.sign(b.spin ?? 1) || 1), sun: sunDir, time }); // prettier-ignore
      const key = ball.need(size * 2 * pixels(dist) * stage.renderer.getPixelRatio());
      if (key) busy.add(key);
      v.set(p[0], -size * (id === 'saturn' ? 1.25 : 1), 0).project(c);
      seen.set(id, { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight, r: 0, z: 1 }); // prettier-ignore
    });
  };

  // ─── names ────────────────────────────────────────────────────────────────
  let hover: string | null = null;
  const names = () => {
    if (gone) return;
    const { w, h, ratio } = fit(over, host);
    const g = over.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.textBaseline = 'middle';
    const edge = inset.covered();
    const taken: [number, number, number, number][] = [];
    /** Writes a name where nothing else stands; gives up rather than cover something. */
    const write = (text: string, x: number, y: number, look: { size: number; weight: number; fill: string; r?: number; must?: boolean; under?: boolean }) => {
      g.font = `${look.weight} ${look.size}px ${PAGE_FONT}`;
      const tw = g.measureText(text).width;
      const r = Math.min(look.r ?? 0, 400) + 7;
      const spots: [number, number][] = look.under
        ? [16, 36].map((d) => [Math.max(x - tw / 2, 9 + edge.left), y + d])
        : [[x + r, y], [x - tw / 2, y - r - look.size * 0.6], [x - r - tw, y], [x - tw / 2, y + r + look.size * 0.6]];
      for (const [tx, ty] of spots) {
        const box: [number, number, number, number] = [tx - 4, ty - look.size * 0.72, tx + tw + 4, ty + look.size * 0.72];
        if (box[0] < 4 + edge.left || box[2] > w - 4 - edge.right || box[1] < 4 + edge.top || box[3] > h - 4 - edge.bottom) continue;
        if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
        taken.push(box);
        g.shadowColor = 'rgba(2,5,18,.95)';
        g.shadowBlur = 5;
        g.fillStyle = look.fill;
        g.fillText(text, tx, ty);
        g.shadowBlur = 0;
        return true;
      }
      return false;
    }; // prettier-ignore
    if (view !== 'system') {
      for (const l of deep.labels(stage.camera, w, h)) {
        if (l.dot) dot(g, l.x, l.y, l.fill);
        if (o.names) write(l.text, l.x, l.y, { size: l.size ?? 13, weight: 600, fill: l.fill, r: l.r ?? 4 }); // prettier-ignore
      }
      return;
    }
    if (lineup) {
      for (const id of lineup) {
        const s = seen.get(id);
        const b = solarBody(id)!;
        if (s) write(b.name, s.x, s.y, { size: 14, weight: 650, fill: b.colour, under: true });
      }
      return;
    }
    if (linked) {
      const c = centreOf();
      const ends = [linked.a, linked.b].map((id) => {
        const p = spot(id);
        v.set(p[0] - c[0], p[1] - c[1], p[2] - c[2]).project(stage.camera);
        return v.z < 1 ? [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h] : null;
      });
      const [a, b] = ends;
      if (a && b) {
        g.strokeStyle = '#48e0d0';
        g.lineWidth = 1.6;
        g.setLineDash([7, 6]);
        g.beginPath();
        g.moveTo(a[0]!, a[1]!);
        g.lineTo(b[0]!, b[1]!);
        g.stroke();
        g.setLineDash([]);
        write(linked.text, (a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2 + 10, { size: 14, weight: 700, fill: '#48e0d0', under: true }); // prettier-ignore
      }
    }
    // A breath of its own colour round each planet of the overview, and rings on arrival: signs, not light.
    if (o.effects && !target && !linked)
      for (const p of SOLAR_BODIES) {
        const s = p.kind === 'planet' && seen.get(p.id);
        if (!s || s.r > 40) continue;
        const r = s.r * 2 + 13 + (input.still ? 0 : Math.sin(time * 1.6 + p.radius) * 3);
        const halo = g.createRadialGradient(s.x, s.y, Math.max(1, s.r), s.x, s.y, r);
        halo.addColorStop(0, `${p.colour}80`);
        halo.addColorStop(1, `${p.colour}00`);
        g.fillStyle = halo;
        g.beginPath();
        g.arc(s.x, s.y, r, 0, 7);
        g.arc(s.x, s.y, Math.max(1, s.r), 0, 7, true);
        g.fill();
      }
    const aim = target && !input.still && o.effects ? seen.get(target) : null;
    if (aim && time - landed < 1.6)
      for (const wait of [0, 0.35]) {
        const k = (time - landed - wait) / 1.2;
        if (k <= 0 || k >= 1) continue;
        g.globalAlpha = (1 - k) ** 2 * 0.8;
        g.strokeStyle = solarBody(target!)!.colour;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(aim.x, aim.y, aim.r * (1.04 + k * 0.7), 0, 7);
        g.stroke();
        g.globalAlpha = 1;
      }
    // The balls themselves are taken: no name crosses a planet.
    for (const [, s] of seen)
      if (s.r > 8) taken.push([s.x - s.r * 0.8, s.y - s.r * 0.8, s.x + s.r * 0.8, s.y + s.r * 0.8]);
    for (const [, s] of seen)
      if (s.r <= 8) taken.push([s.x - s.r - 3, s.y - s.r - 3, s.x + s.r + 3, s.y + s.r + 3]);
    const rank = (id: string) => {
      const b = solarBody(id)!;
      return id === target ? 0 : id === hover ? 1 : b.kind === 'star' ? 2 : b.kind === 'planet' ? 3 : b.parent === target || b.parent === solarBody(target ?? '')?.parent ? 4 : b.kind === 'dwarf' ? 5 : 6; // prettier-ignore
    };
    const list = [...seen].sort((a, b) => rank(a[0]) - rank(b[0]));
    for (const [id, s] of list) {
      const b = solarBody(id)!;
      const near =
        b.parent && (b.parent === target || b.parent === solarBody(target ?? '')?.parent);
      if (b.parent && s.r < 0.9 && !(near && spread(b.parent, s) > 14)) continue;
      const tiny = s.r < 2.4;
      if (tiny) dot(g, s.x, s.y, b.colour);
      if (id === hover && !tiny) ringRound(g, s, b.colour);
      if (!o.names && id !== hover) continue;
      const strong = b.kind === 'planet' || b.kind === 'star' || id === target;
      if (id === target && s.r > 60) continue;
      write(b.name, s.x, s.y, { size: strong ? 13.5 : 11.5, weight: strong ? 650 : 500, fill: strong ? '#f5f7ff' : '#b9c5e6', r: s.r }); // prettier-ignore
    }
    if (o.belts && o.names) {
      for (const p of VOYAGERS) {
        const au = p.au + ((now - Date.parse(p.from)) / DAY / 365.25) * p.year;
        if (au < 5) continue;
        const d = eq(p.ra, p.dec).multiplyScalar(shownFar(au, real.value)).add(system.position);
        if (fade(dist, shownFar(25, real.value), shownFar(60, real.value)) < 1 || dist > shownFar(4000, real.value)) continue; // prettier-ignore
        mark(d, p.name, '#48e0d0');
      }
      const label = (au: number, text: string, from: number, to: number, fill: string) => {
        if (dist < shownFar(from, real.value) || dist > shownFar(to, real.value)) return;
        const side = new THREE.Vector3(Math.cos(turnTo + 1.9), 0, Math.sin(turnTo + 1.9));
        mark(side.multiplyScalar(shownFar(au, real.value)).add(system.position), text, fill, false);
      };
      label(2.7, 'Asteroid belt', 3, 40, '#cdb89c');
      label(44, 'Kuiper Belt', 30, 500, '#8fb0d6');
      label(120, 'Heliopause', 90, 1500, '#9bb8ff');
      label(30000, 'Oort Cloud (predicted)', 5000, 1e9, '#c4d6ff');
    }
    if (o.constellations && o.names)
      for (const s of signs) {
        v.copy(s.at).multiplyScalar(stage.camera.far * 0.5).add(stage.camera.position).project(stage.camera); // prettier-ignore
        if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1)
          write(s.name, ((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h, { size: 11, weight: 500, fill: '#8db2ff', r: 0 }); // prettier-ignore
      }
    function mark(at: THREE.Vector3, text: string, fill: string, point = true) {
      v.copy(at).project(stage.camera);
      if (v.z >= 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return;
      const [x, y] = [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
      if (point) dot(g, x, y, fill);
      write(text, x, y, { size: 11.5, weight: 600, fill, r: 3 });
    }
  };
  const spread = (parent: string, s: { x: number; y: number }) => {
    const p = seen.get(parent);
    return p ? Math.hypot(p.x - s.x, p.y - s.y) - p.r : 0;
  };
  const dot = (g: CanvasRenderingContext2D, x: number, y: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, 2.6, 0, 7);
    g.fill();
    g.strokeStyle = fill;
    g.globalAlpha = 0.45;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(x, y, 6, 0, 7);
    g.stroke();
    g.globalAlpha = 1;
  };
  const ringRound = (g: CanvasRenderingContext2D, s: { x: number; y: number; r: number }, c: string) => {
    g.strokeStyle = c;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(s.x, s.y, s.r + 5, 0, 7);
    g.stroke();
  }; // prettier-ignore

  // ─── hands ────────────────────────────────────────────────────────────────
  const hit = (x: number, y: number): string | null => {
    if (view !== 'system') return deep.hit(x, y, stage.camera, host.clientWidth, host.clientHeight);
    let best: string | null = null;
    let score = Infinity;
    for (const [id, s] of seen) {
      if (lineup) continue;
      const b = solarBody(id)!;
      if (b.parent && s.r < 0.9 && spread(b.parent, s) < 14) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d > Math.max(s.r, 20)) continue;
      const k = d < s.r ? s.z / 1e6 : d;
      if (k < score) [best, score] = [id, k];
    }
    return best;
  };
  const wake = () => {
    if (!gone) stage.setRunning(true);
  };
  const push = (dx: number, dy: number) => {
    const k = 1 / pixels(dist);
    const c = stage.camera;
    shift.addScaledVector(v.setFromMatrixColumn(c.matrixWorld, 0), -dx * k);
    shift.addScaledVector(v.setFromMatrixColumn(c.matrixWorld, 1), dy * k);
    if (shift.length() > dist * 1.6) shift.setLength(dist * 1.6);
  };
  let panning = false;
  let moving = false;
  const watch = (e: PointerEvent) => (panning = moving || e.shiftKey);
  over.addEventListener('pointerdown', watch, true);
  const drop = gestures(
    over,
    {
      down: () => {
        spin = null;
        flight = null;
        over.style.cursor = 'grabbing';
        wake();
      },
      drag: (dx, dy) => {
        if (lineup) return;
        if (panning) return push(dx, dy);
        turnTo += dx * 0.0052;
        lift += dy * 0.0046;
      },
      throw: (x, y) => {
        over.style.cursor = 'grab';
        if (!input.still && !panning && !lineup) spin = { x: x * 0.004, y: y * 0.003 };
      },
      zoom: (f) => {
        flight = null;
        api.zoom(f);
      },
      tap: (x, y) => {
        over.style.cursor = 'grab';
        const id = hit(x, y);
        if (id) input.onPick(id);
      },
      hover: (x, y) => {
        hover = hit(x, y);
        over.style.cursor = hover ? 'pointer' : 'grab';
      },
      leave: () => (hover = null),
    },
    { wheel: true },
  );

  const api: SpaceEngine = {
    set(next) {
      const was = o;
      o = { ...o, ...next };
      if (was.real !== o.real) {
        mixing = true;
        if (!target) flight = null;
      }
      if (lines) lines.visible = o.constellations;
      wake();
    },
    focus(id, close = 1) {
      lineup = null;
      if (view !== 'system') api.view('system');
      if (!id) return fly(null, wide(), turnTo, 0.42);
      if (!balls.has(id)) return;
      fly(id, closeOn(id) * close, ...sunny(id));
    },
    reach(au) {
      lineup = null;
      if (view !== 'system') api.view('system');
      fly(null, Math.min(farthest() * 0.9, fitting(shownFar(au, real.value), 0.8)), turnTo, 0.5);
    },
    view(next, id) {
      lineup = null;
      const was = view;
      view = next;
      shift.set(0, 0, 0);
      spin = null;
      flight = null;
      const start = deep.show(next === 'system' ? null : next, id);
      if (next === 'system') {
        target = null;
        dist = was === 'galaxy' && !input.still ? farthest() * 0.6 : wide() * 1.6;
        lift = 0.42;
        if (!input.still) fly(null, wide());
        else dist = wide();
      } else if (start) {
        const to = fitting(start.size, 0.9);
        dist =
          was === next || input.still
            ? to
            : was === 'system' && next === 'galaxy'
              ? start.near
              : to * 2.2;
        lift = start.lift;
        if (next === 'eclipse') turnTo = ECLIPSE_TURN;
        if (dist !== to)
          flight = { t: 0, ms: next === 'galaxy' ? 4200 : 1800, from: [0, 0, 0], dist, to, turn: turnTo, lift, turnEnd: turnTo + (next === 'eclipse' ? 0 : 0.35), liftEnd: start.lift }; // prettier-ignore
      }
      wake();
    },
    eclipse: () => (view === 'eclipse' ? deep.clock() : null),
    moment(ms, run) {
      const c = deep.clock();
      if (!c) return;
      c.ms = Math.max(c.from, Math.min(c.to, ms));
      c.run = run;
      wake();
    },
    compare(ids) {
      if (view !== 'system') api.view('system');
      lineup = ids;
      flight = null;
      wake();
    },
    zoom(f) {
      if (lineup) return;
      const to = dist / f;
      if (view === 'system') dist = Math.max(nearest(), Math.min(farthest(), to));
      else {
        const [a, b] = deep.range();
        // Back into the solar system.
        if (view === 'galaxy' && to < a) {
          input.onView('system');
          return api.view('system');
        }
        dist = Math.max(a, Math.min(b, to));
      }
      wake();
    },
    turn(dx, dy) {
      turnTo += dx;
      lift += dy;
      wake();
    },
    pan(dx, dy) {
      push(dx, dy);
      wake();
    },
    reset() {
      if (view !== 'system') return api.view(view, deep.current());
      if (lineup) return;
      if (target) api.focus(target);
      else fly(null, wide(), 0.6, 0.42);
    },
    time(ms) {
      now = Math.max(SKY_FROM, Math.min(SKY_TO, ms));
      input.onTime(now, playing);
      wake();
    },
    play(on) {
      playing = on;
      input.onTime(now, playing);
    },
    speed(r) {
      rate = r;
    },
    ground: (id, on) => balls.get(id)?.ground(on),
    hand(mode) {
      moving = mode === 'move';
    },
    link(pair) {
      const same = pair && linked && pair.a === linked.a && pair.b === linked.b;
      if (same || !pair === !linked) {
        linked = pair;
        if (same || !pair) return wake();
      }
      // Both ends in the picture, seen from well above, with the camera between them.
      const from = centreOf().map((x, i) => x + shift.getComponent(i)) as Vec;
      linked = pair;
      if (!pair || view !== 'system') return wake();
      const [a, b] = [spot(pair.a), spot(pair.b)];
      const size = lengthOf([a[0] - b[0], a[1] - b[1], a[2] - b[2]]) / 2;
      const big = Math.max(...[pair.a, pair.b].map((id) => shownSize(id, real.value)));
      fly(null, fitting(size + big * 1.6, 0.74), turnTo, 0.75);
      if (flight) flight.from = from;
    },
    light: () => light,
    inset(i) {
      const was = narrow();
      if (!inset.set(i) || !dist) return;
      // As large in the free part as it was before.
      const by = was / narrow();
      if (flight) flight.to *= by;
      else if (input.still) dist *= by;
      else if (!lineup && view === 'system' && Math.abs(by - 1) > 0.02) {
        const from = centreOf();
        flight = { t: 0, ms: 600, from, dist, to: dist * by, turn: turnTo, lift, turnEnd: turnTo, liftEnd: lift }; // prettier-ignore
      }
      wake();
    },
    dispose() {
      gone = true;
      drop();
      over.removeEventListener('pointerdown', watch, true);
      over.remove();
      warp.dispose();
      deep.dispose();
      for (const b of balls.values()) b.dispose();
      maps.dispose();
      stage.dispose();
    },
  };
  return api;
}
