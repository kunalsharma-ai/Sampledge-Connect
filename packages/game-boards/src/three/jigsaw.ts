/**
 * The jigsaw in 3D: thick pieces cut from the picture that you lift off the tray and drop on the
 * board. Dragging happens here; where a piece may go is the app's to say.
 */
import type { Exhibit } from '../exhibit.js';
import type { One, Tools } from './exhibit.js';
import { THREE, canvasTexture, damp } from './kit.js';
import { daylight } from './parts.js';

type Show = Exhibit & { kind: 'jigsaw' };
/** Picture units to one unit of the scene. */
const U = 100;
const DEEP = 0.16;
/** How high a piece is held. */
const HOLD = 0.9;

/** Lines and curves of an outline ("M0,0L…C…Z") as a shape; y points up here. */
function outline(d: string): THREE.Shape {
  const s = new THREE.Shape();
  for (const [, op, rest] of d.matchAll(/([MLC])([^MLCZ]*)/g)) {
    const n = rest!.match(/-?\d*\.?\d+/g)!.map((x) => Number(x) / U);
    if (op === 'M') s.moveTo(n[0]!, -n[1]!);
    else if (op === 'L') s.lineTo(n[0]!, -n[1]!);
    else s.bezierCurveTo(n[0]!, -n[1]!, n[2]!, -n[3]!, n[4]!, -n[5]!);
  }
  return s;
}

export function jigsaw(t: Tools): One {
  const { st, p, o, sparks } = t;
  const { scene, camera, canvas } = st;
  // The table is the x-y plane seen from the front, a little from below: up is towards you.
  const { hemi } = daylight(scene, { sky: '#ffffff', ground: '#e8c79a', sun: '#fff3dd', power: 2.2, from: [-6, 7, 15], size: 15, map: 2048 }); // prettier-ignore
  hemi.intensity = 1.5;
  const table = p.one('plane', '#c98f5c', [0, 0, -0.5], [120, 90, 1], [0, 0, 0], { rough: 0.85 });
  scene.add(table);
  const room = new THREE.Group();
  scene.add(room);

  interface Bit {
    /** Turns and grows about the middle of its square. */
    g: THREE.Group;
    at: THREE.Vector3;
    size: number;
    turn: number;
    sides: THREE.MeshStandardMaterial;
    pop: number;
  }
  let bits: Bit[] = [];
  let show: Show | null = null;
  let made = '';
  let img = '';
  const face = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
  const ghost = new THREE.MeshStandardMaterial({ color: '#fff7ed', roughness: 0.9 });
  const glow = new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.5 });
  let mark: THREE.Mesh | null = null;
  let marked = -1;
  let held: { i: number; dx: number; dy: number; x: number; y: number; far: number } | null = null;
  let wide = 1;
  let tall = 1;
  const mid = new THREE.Vector2();

  const cell = () => ({ w: show!.w / show!.cols, h: show!.h / show!.rows });
  const home = (i: number) => {
    const { w, h } = cell();
    return { x: (i % show!.cols) * w, y: Math.floor(i / show!.cols) * h, s: 1 };
  };
  const build = (s: Show) => {
    for (const b of bits) {
      (b.g.children[0] as THREE.Mesh).geometry.dispose();
      b.sides.dispose();
    }
    room.clear();
    const w = s.w / U;
    const h = s.h / U;
    const base = new THREE.Group();
    base.add(
      p.one('box', '#e8782a', [w / 2, -h / 2, -0.32], [w + 0.5, h + 0.5, 0.3], [0, 0, 0], { rough: 0.45 }),
      p.one('box', '#8a5530', [(s.tray.x + s.tray.w / 2) / U, -(s.tray.y + s.tray.h / 2) / U, -0.36], [s.tray.w / U, s.tray.h / U, 0.2], [0, 0, 0], { rough: 0.8 }),
    ); // prettier-ignore
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(w, h), ghost);
    bed.position.set(w / 2, -h / 2, -0.16);
    bed.receiveShadow = true;
    // Thin lines where the pieces go.
    const grid = canvasTexture(1024, 768, (g) => {
      g.clearRect(0, 0, 1024, 768);
      g.strokeStyle = 'rgba(30,20,60,.22)';
      g.lineWidth = 2;
      for (let c = 1; c < s.cols; c++) (g.moveTo((c * 1024) / s.cols, 0), g.lineTo((c * 1024) / s.cols, 768)); // prettier-ignore
      for (let r = 1; r < s.rows; r++) (g.moveTo(0, (r * 768) / s.rows), g.lineTo(1024, (r * 768) / s.rows)); // prettier-ignore
      g.stroke();
    });
    const lines = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: grid, transparent: true })); // prettier-ignore
    lines.position.set(w / 2, -h / 2, -0.15);
    room.add(base, bed, lines);
    const cw = s.w / s.cols;
    const ch = s.h / s.rows;
    bits = s.paths.map((d, i) => {
      const geo = new THREE.ExtrudeGeometry(outline(d), { depth: DEEP, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.02, bevelOffset: -0.02, bevelSegments: 2, curveSegments: 5 }); // prettier-ignore
      // The picture lies over the whole board; each piece keeps its part of it.
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      const x0 = (i % s.cols) * cw;
      const y0 = Math.floor(i / s.cols) * ch;
      for (let k = 0; k < pos.count; k++)
        uv.setXY(k, (x0 + pos.getX(k) * U) / s.w, 1 - (y0 - pos.getY(k) * U) / s.h);
      geo.translate(-cw / 2 / U, ch / 2 / U, 0);
      const sides = new THREE.MeshStandardMaterial({ color: '#e9d8bd', roughness: 0.8 });
      const m = new THREE.Mesh(geo, [face, sides]);
      m.castShadow = m.receiveShadow = true;
      m.userData.i = i;
      const g = new THREE.Group();
      g.add(m);
      room.add(g);
      const spot = s.placed[i] ? home(i) : s.spots[i]!;
      return { g, at: middle(spot), size: spot.s, turn: -((s.rot[i] ?? 0) * Math.PI) / 2, sides, pop: 0 }; // prettier-ignore
    });
    mark = null;
    marked = -1;
    const right = Math.max(s.w, s.tray.x + s.tray.w);
    const low = Math.max(s.h, s.tray.y + s.tray.h);
    wide = right / U + 0.9;
    tall = low / U + 0.9;
    mid.set(right / 2 / U, -low / 2 / U);
  };
  const middle = (spot: { x: number; y: number; s: number }) => {
    const { w, h } = cell();
    return new THREE.Vector3((spot.x + (w * spot.s) / 2) / U, -(spot.y + (h * spot.s) / 2) / U, 0);
  };
  const paint = (s: Show) => {
    if (s.img === img) return;
    img = s.img ?? '';
    for (const m of [face, ghost]) {
      m.map?.dispose();
      m.map = null;
      m.needsUpdate = true;
    }
    if (!img) return;
    const pic = new Image();
    pic.onload = () => {
      if (img !== s.img) return;
      // Filled like the flat board does: the middle of the picture.
      const k = Math.max(1200 / pic.naturalWidth, 900 / pic.naturalHeight);
      const [w, h] = [pic.naturalWidth * k, pic.naturalHeight * k];
      const tex = canvasTexture(1200, 900, (g) => g.drawImage(pic, (1200 - w) / 2, (900 - h) / 2, w, h)); // prettier-ignore
      face.map = tex;
      face.needsUpdate = true;
      const pale = canvasTexture(600, 450, (g) => {
        g.fillStyle = '#fff7ed';
        g.fillRect(0, 0, 600, 450);
        g.globalAlpha = show?.ghost ?? 0;
        g.drawImage(tex.image as HTMLCanvasElement, 0, 0, 600, 450);
      });
      ghost.map = pale;
      ghost.color.set('#ffffff');
      ghost.needsUpdate = true;
    };
    pic.src = img;
  };
  let strength = -1;
  const pale = (s: Show) => {
    if (s.ghost === strength) return;
    strength = s.ghost;
    const src = face.map?.image as HTMLCanvasElement | undefined;
    const tex = ghost.map as THREE.CanvasTexture | null;
    if (!src || !tex) return;
    const g = (tex.image as HTMLCanvasElement).getContext('2d')!;
    g.globalAlpha = 1;
    g.fillStyle = '#fff7ed';
    g.fillRect(0, 0, 600, 450);
    g.globalAlpha = s.ghost;
    g.drawImage(src, 0, 0, 600, 450);
    tex.needsUpdate = true;
  };

  const ray = new THREE.Raycaster();
  const point = new THREE.Vector3();
  const aim = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera); // prettier-ignore
  };
  /** The place on the table under the finger, in the picture's units, at the height pieces are held. */
  const under = (z: number) => {
    ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), point);
    return { x: point.x * U, y: -point.y * U };
  };
  const loose = () => bits.filter((_b, i) => !show!.placed[i]).map((b) => b.g);
  const top = () => {
    const hit = ray.intersectObjects(loose(), true)[0];
    return hit ? (hit.object.userData.i as number) : -1;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!show?.open || held) return;
    aim(e);
    const i = top();
    if (i < 0) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const b = bits[i]!;
    const { w, h } = cell();
    const q = under(0);
    // It grows to full size around the finger.
    const dx = (q.x - b.at.x * U) / b.size + w / 2;
    const dy = (q.y + b.at.y * U) / b.size + h / 2;
    const f = under(HOLD);
    held = { i, dx, dy, x: f.x - dx, y: f.y - dy, far: 0 };
    canvas.style.cursor = 'grabbing';
    o.hold(true);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!show) return;
    aim(e);
    if (!held) {
      if (e.pointerType === 'mouse') canvas.style.cursor = show.open && top() >= 0 ? 'grab' : '';
      return;
    }
    const f = under(HOLD);
    const x = f.x - held.dx;
    const y = f.y - held.dy;
    held.far += Math.abs(x - held.x) + Math.abs(y - held.y);
    Object.assign(held, { x, y });
  });
  canvas.addEventListener('pointerup', () => {
    if (!held) return;
    const { i, x, y, far } = held;
    held = null;
    canvas.style.cursor = '';
    o.hold(false);
    o.drop(i, x, y, far);
  });
  canvas.addEventListener('pointercancel', () => {
    if (held) o.hold(false);
    held = null;
  });

  return {
    set(s) {
      if (s.kind !== 'jigsaw') return;
      const before = show;
      show = s;
      const key = JSON.stringify([s.cols, s.rows, s.paths, s.tray, s.w, s.h]);
      if (key !== made) {
        made = key;
        build(s);
      }
      paint(s);
      pale(s);
      bits.forEach((b, i) => {
        if (s.placed[i] && before && before.placed[i] === false && before.paths === s.paths) {
          b.pop = 1;
          if (!o.look.calm) sparks.burst(middle(home(i)).setZ(0.4), '#fde047', 18, 2.4, 0);
        }
      });
      if (s.hint !== marked) {
        if (mark) {
          room.remove(mark);
          mark.geometry.dispose();
          mark = null;
        }
        marked = s.hint ?? -1;
        if (s.hint !== null) {
          mark = new THREE.Mesh(new THREE.ShapeGeometry(outline(s.paths[s.hint]!), 5), glow);
          const at = home(s.hint);
          mark.position.set(at.x / U, -at.y / U, -0.13);
          room.add(mark);
        }
      }
    },
    step(dt, time) {
      if (!show) return;
      bits.forEach((b, i) => {
        const up = held?.i === i;
        const spot = up ? { x: held!.x, y: held!.y, s: 1 } : show!.placed[i] ? home(i) : show!.spots[i]!; // prettier-ignore
        const to = middle(spot);
        b.pop = Math.max(0, b.pop - dt * 2.5);
        const z = up ? HOLD - DEEP : show!.placed[i] ? -0.13 + Math.sin(b.pop * Math.PI) * 0.25 : 0; // prettier-ignore
        const quick = up ? 30 : 13;
        b.at.x = damp(b.at.x, to.x, quick, dt);
        b.at.y = damp(b.at.y, to.y, quick, dt);
        b.at.z = damp(b.at.z, z, up ? 16 : 10, dt);
        b.size = damp(b.size, spot.s, 14, dt);
        b.turn = damp(b.turn, -((show!.rot[i] ?? 0) * Math.PI) / 2, 12, dt);
        b.g.position.copy(b.at);
        b.g.scale.set(b.size, b.size, 1);
        // A held piece leans with the way it is going.
        b.g.rotation.set(up ? (to.y - b.at.y) * 0.25 : 0, up ? (to.x - b.at.x) * -0.25 : 0, b.turn);
        const hint = show!.hint === i;
        b.sides.color.set(hint ? '#facc15' : '#e9d8bd');
        if (hint && !up && !o.look.calm)
          b.g.position.z += 0.1 + Math.abs(Math.sin(time * 4)) * 0.25;
      });
      if (mark) glow.opacity = 0.35 + (o.look.calm ? 0.15 : Math.sin(time * 5) * 0.2);
      const lean = 0.3;
      const z = t.fit(wide * 1.07, tall * 1.05);
      camera.position.set(mid.x, mid.y - Math.sin(lean) * z, Math.cos(lean) * z);
      camera.lookAt(mid.x, mid.y - 0.1, 0);
    },
  };
}
