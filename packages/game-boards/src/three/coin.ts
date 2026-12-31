/**
 * The SampCoin in 3D (docs/sampcoin.md → The coin): a struck metal coin with SampConnect's mark
 * raised on both sides, a grooved edge and its name around the rim. It turns slowly, can be turned
 * by hand and stands still for people who asked for calm movement. Transparent behind it.
 */
import * as THREE from 'three';
import { disposeTree } from './kit.js';

const COLOURS = {
  gold: ['#ffbe35', '#f6a71c', '#ffdc7a', '#a8620a'],
  silver: ['#d6e4e9', '#b4c9d1', '#ffffff', '#5d757e'],
  rose: ['#f0a084', '#e58468', '#ffd2bd', '#8e3b28'],
} as const;

export interface CoinView {
  /** Two quick turns, e.g. when coins come in. */
  spin(): void;
  dispose(): void;
}

/** A studio in one picture: soft windows and dark gaps, so the metal has something to mirror. */
function studio(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const x = c.getContext('2d')!;
  const sky = x.createLinearGradient(0, 0, 0, 512);
  for (const [at, colour] of [
    [0, '#ffffff'],
    [0.42, '#d9d0c0'],
    [0.56, '#a08c6c'],
    [1, '#40301c'],
  ] as const)
    sky.addColorStop(at, colour);
  x.fillStyle = sky;
  x.fillRect(0, 0, 1024, 512);
  const boxes = (colour: string, all: [number, number, number, number][]) => {
    x.fillStyle = colour;
    for (const b of all) x.fillRect(...b);
  };
  boxes('#ffffff', [
    [90, 90, 150, 130],
    [430, 60, 70, 250],
    [640, 120, 200, 60],
    [900, 70, 60, 220],
  ]);
  boxes('#0d0906', [
    [270, 150, 60, 180],
    [560, 220, 50, 140],
    [860, 240, 30, 150],
  ]);
  return c;
}

/** What is struck into a side, as heights: fine rays and the words along the rim. */
function relief(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const f = c.getContext('2d')!;
  f.fillStyle = '#777';
  f.fillRect(0, 0, 1024, 1024);
  f.translate(512, 512);
  f.strokeStyle = '#8f8f8f';
  f.lineWidth = 2;
  for (let a = 0; a < 180; a++) {
    f.rotate(Math.PI / 90);
    f.beginPath();
    f.moveTo(0, -90);
    f.lineTo(0, -340);
    f.stroke();
  }
  f.fillStyle = '#fff';
  f.font = '500 74px system-ui, Arial, sans-serif';
  f.textAlign = 'center';
  f.textBaseline = 'middle';
  const ring = (text: string, middle: number, under: boolean) =>
    [...text].forEach((ch, k) => {
      f.save();
      f.rotate(middle + (k - (text.length - 1) / 2) * 0.158 * (under ? -1 : 1));
      f.translate(0, -424);
      if (under) f.rotate(Math.PI);
      f.fillText(ch, 0, 0);
      f.restore();
    });
  ring('SAMPCOIN', 0, false);
  ring('PLAY EARN', Math.PI, true);
  for (const a of [Math.PI / 2, -Math.PI / 2]) {
    f.save();
    f.rotate(a);
    f.beginPath();
    f.arc(0, -424, 17, 0, 7);
    f.fill();
    f.restore();
  }
  return c;
}

export function mountCoin(
  host: HTMLElement,
  o: { finish?: keyof typeof COLOURS; calm: boolean },
): CoinView {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.z = 8.2;

  const env = new THREE.CanvasTexture(studio());
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const light = pmrem.fromEquirectangular(env);
  scene.environment = light.texture;
  env.dispose();
  pmrem.dispose();

  const bump = new THREE.CanvasTexture(relief());
  bump.anisotropy = 8;
  const [rimC, faceC, markC, edgeC] = COLOURS[o.finish ?? 'gold'];
  const metal = (color: string, more: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ color, metalness: 1, envMapIntensity: 1.25, ...more });
  const rim = metal(rimC, { roughness: 0.2, side: THREE.DoubleSide });
  const face = metal(faceC, { bumpMap: bump, bumpScale: 3, roughness: 0.5, metalness: 0.82 });
  const mark = metal(markC, { roughness: 0.13 });
  const edge = metal(edgeC, { roughness: 0.3 });

  const coin = new THREE.Group();
  const profile = [
    [1.68, 0.13],
    [1.72, 0.2],
    [1.78, 0.235],
    [1.9, 0.235],
    [1.98, 0.19],
    [2, 0.12],
  ] as const;
  const outline = [...profile, ...[...profile].reverse().map(([x, y]) => [x, -y] as const)];
  const hoop = new THREE.Mesh(
    new THREE.LatheGeometry(
      outline.map(([x, y]) => new THREE.Vector2(x, y)),
      160,
    ),
    rim,
  );
  hoop.rotation.x = Math.PI / 2;
  coin.add(hoop);
  const k = 1 / 50;
  for (const side of [1, -1]) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.76, 96), face);
    disc.position.z = 0.14 * side;
    if (side < 0) disc.rotation.y = Math.PI;
    coin.add(disc);
    const people = new THREE.Group();
    people.position.z = 0.15 * side;
    if (side < 0) people.rotation.y = Math.PI;
    for (const [x, z] of [
      [14, 0],
      [-14, 0.045],
    ] as const) {
      const arms = new THREE.Mesh(new THREE.TorusGeometry(29 * k, 7 * k, 24, 80, Math.PI), mark);
      arms.rotation.z = Math.PI;
      arms.position.set(x * k, -6 * k, z);
      people.add(arms);
      for (const q of [1, -1]) {
        const end = new THREE.Mesh(new THREE.SphereGeometry(7 * k, 24, 16), mark);
        end.position.set((x + 29 * q) * k, -6 * k, z);
        people.add(end);
      }
      const head = new THREE.Mesh(new THREE.SphereGeometry(13 * k, 40, 24), mark);
      head.scale.z = 0.62;
      head.position.set((x > 0 ? 19 : -19) * k, 22 * k, z);
      people.add(head);
    }
    coin.add(people);
  }
  const grooves = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.03, 0.24), edge, 150);
  const at = new THREE.Object3D();
  for (let n = 0; n < 150; n++) {
    const a = (n / 150) * Math.PI * 2;
    at.position.set(2.003 * Math.cos(a), 2.003 * Math.sin(a), 0);
    at.rotation.z = a;
    at.updateMatrix();
    grooves.setMatrixAt(n, at.matrix);
  }
  coin.add(grooves);
  scene.add(coin);
  const key = new THREE.DirectionalLight('#ffffff', 3);
  key.position.set(-3, 4, 6);
  const fill = new THREE.DirectionalLight('#fff4dc', 2.6);
  fill.position.set(1.5, 1, 8);
  scene.add(key, fill);

  let turn = -0.45;
  let speed = 0.012;
  let extra = 0;
  let held: number | null = null;
  coin.rotation.set(0.16, turn, 0);

  const canvas = renderer.domElement;
  Object.assign(canvas.style, {
    display: 'block',
    width: '100%',
    height: '100%',
    // Sideways turns the coin; up and down still scrolls the page.
    touchAction: 'pan-y',
    cursor: 'grab',
  });
  const draw = () => renderer.render(scene, camera);
  const size = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  };
  const down = (e: PointerEvent) => {
    held = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (held === null) return;
    speed = (e.clientX - held) * 0.012;
    turn += speed;
    held = e.clientX;
    coin.rotation.y = turn;
    if (o.calm) draw();
  };
  const up = () => {
    held = null;
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  let raf = 0;
  let seen = true;
  let last = 0;
  const tick = (now: number) => {
    raf = 0;
    if (!seen || document.hidden) return;
    const f = Math.min(3, last ? (now - last) / 16.7 : 1);
    last = now;
    if (held === null) {
      speed += (0.011 - speed) * 0.03 * f;
      turn += (speed + extra) * f;
      extra *= 0.95 ** f;
    }
    coin.rotation.y = turn;
    coin.position.y = Math.sin(now / 1100) * 0.05;
    draw();
    raf = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (o.calm || raf || !seen || document.hidden) return;
    last = 0;
    raf = requestAnimationFrame(tick);
  };
  const ro = new ResizeObserver(size);
  ro.observe(host);
  const io = new IntersectionObserver(([e]) => {
    seen = !!e?.isIntersecting;
    wake();
  });
  io.observe(host);
  document.addEventListener('visibilitychange', wake);
  size();
  host.appendChild(canvas);
  wake();

  return {
    spin: () => {
      if (!o.calm) extra = 0.62;
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      seen = false;
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', wake);
      disposeTree(scene);
      bump.dispose();
      light.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
