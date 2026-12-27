/** Mahjong Pairs in 3D (docs/games-sports.md → Mahjong Pairs): thick tiles stacked on green felt. */
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TILE_FACES, TILE_LAYOUTS, tileFree, type TilesState } from '@sampledge/contracts';
import { Sparks, THREE, canvasTexture, damp } from './kit.js';
import { daylight, skyTexture } from './parts.js';
import { news, type SceneDef } from './scene.js';
import { tileFace } from '../tiles.js';

const DEEP = 1.18; // a tile is 1 wide, this long and this thick
const THICK = 0.62;

export const tilesScene = (): SceneDef<TilesState> => ({
  background: '#0b3b34',
  fov: 34,
  build({ st, scene, camera, look }, first) {
    const spots = TILE_LAYOUTS[first.table];
    const wide = Math.max(...spots.map((t) => t.x)) / 2 + 1;
    const long = (Math.max(...spots.map((t) => t.y)) / 2 + 1) * DEEP;
    const at = spots.map((t) => new THREE.Vector3(t.x / 2 + 0.5 - wide / 2, (t.z + 0.5) * THICK, (t.y / 2) * DEEP + DEEP / 2 - long / 2)); // prettier-ignore
    const n = spots.length;
    scene.background = skyTexture(['#06251f', '#0b3b34', '#06251f']);
    const { sun, hemi } = daylight(scene, { sky: '#f4fff9', ground: '#0f5148', sun: '#ffeccb', power: 2.5, from: [-6, 15, 7], size: Math.max(wide, long) * 0.62 + 1, map: st.quality() === 'high' ? 2048 : 1024 }); // prettier-ignore
    sun.position.set(-6, 15, 7);
    hemi.intensity = 1.5;

    // The table: felt in a wooden rim.
    const felt = new THREE.Mesh(
      new THREE.BoxGeometry(wide + 5, 0.4, long + 4),
      new THREE.MeshStandardMaterial({ color: '#13705f', roughness: 0.95 }),
    );
    felt.position.y = -0.2;
    felt.receiveShadow = true;
    const rim = new THREE.MeshStandardMaterial({ color: '#7a4422', roughness: 0.45 });
    scene.add(felt);
    for (const k of [-1, 1]) {
      const a = new THREE.Mesh(new RoundedBoxGeometry(wide + 6.2, 0.8, 0.7, 3, 0.2), rim);
      a.position.set(0, 0, k * (long / 2 + 2.2));
      const b = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.8, long + 5, 3, 0.2), rim);
      b.position.set(k * (wide / 2 + 2.7), 0, 0);
      for (const m of [a, b]) ((m.castShadow = m.receiveShadow = true), scene.add(m));
    }

    // Tiles: an ivory half on a green half, and the picture on top.
    const top = new THREE.InstancedMesh(
      new RoundedBoxGeometry(0.97, THICK * 0.66, DEEP - 0.03, 3, 0.09).translate(0, THICK * 0.16, 0), // prettier-ignore
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.32 }),
      n,
    );
    const back = new THREE.InstancedMesh(
      new RoundedBoxGeometry(0.97, THICK * 0.42, DEEP - 0.03, 3, 0.09).translate(0, -THICK * 0.28, 0), // prettier-ignore
      new THREE.MeshStandardMaterial({ color: '#0f9f6e', roughness: 0.4 }),
      n,
    );
    for (const m of [top, back]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      scene.add(m);
    }
    const plane = new THREE.PlaneGeometry(0.8, DEEP - 0.2).rotateX(-Math.PI / 2);
    const faces = Array.from({ length: TILE_FACES }, (_, f) => {
      if (!first.faces.includes(f)) return null;
      const art = canvasTexture(172, 212, (g) => {
        g.translate(86, 106);
        tileFace(g, f, 164, 202);
      });
      art.anisotropy = 4;
      const m = new THREE.InstancedMesh(
        plane,
        new THREE.MeshStandardMaterial({ map: art, transparent: true, roughness: 0.5 }),
        n,
      );
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.renderOrder = 1;
      scene.add(m);
      return m;
    });
    const sparks = new Sparks(220, 0.2);
    scene.add(sparks.points);

    // Where the camera must stand for the whole table to fit.
    const corner = new THREE.Vector3();
    const aim = new THREE.Vector3(0, 0, -long * 0.09);
    let fitted = 0;
    const PITCH = 1.02;
    const seat = (d: number) => {
      camera.position.set(0, Math.sin(PITCH) * d, Math.cos(PITCH) * d + aim.z);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
    };
    const fit = () => {
      if (fitted === camera.aspect) return;
      fitted = camera.aspect;
      let [lo, hi] = [5, 70];
      for (let i = 0; i < 16; i++) {
        const d = (lo + hi) / 2;
        seat(d);
        let ok = true;
        for (const x of [-1, 1]) for (const z of [-1, 1]) {
          corner.set((x * (wide + 0.6)) / 2, z < 0 ? THICK * 2.5 : 0, (z * (long + 0.6)) / 2).project(camera);
          // The score line lies over the top of the picture.
          if (Math.abs(corner.x) > 0.97 || corner.y > 0.72 || corner.y < -0.95) ok = false;
        }
        if (ok) hi = d;
        else lo = d;
      }
      seat(hi);
    }; // prettier-ignore

    /** What moves: how high each tile is lifted, and tiles flying off. */
    const lift = new Float32Array(n);
    const nudge = new Float32Array(n);
    let was = [...first.faces];
    const off: { f: number; from: THREE.Vector3; k: number; way: number }[] = [];
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const fresh = news();
    let intro = look.calm ? 1 : 0;
    let last: TilesState = first;
    const open = (s: TilesState, i: number) => tileFree(spots, (j) => s.faces[j]! >= 0, i);

    const step: ReturnType<SceneDef<TilesState>['build']> = ({ s, dt, time, cursor }) => {
      fit();
      last = s;
      intro = Math.min(1, intro + dt * 0.9);
      const gone: number[] = [];
      s.faces.forEach((f, i) => {
        if (f < 0 && was[i]! >= 0) gone.push(i);
      });
      gone.forEach((i, q) => {
        if (!look.calm) off.push({ f: was[i]!, from: at[i]!, k: 0, way: q % 2 ? -1 : 1 });
        sparks.burst(
          corner.copy(at[i]!).setY(at[i]!.y + 0.5),
          q % 2 ? '#fde047' : '#a5f3fc',
          16,
          4,
        );
      });
      was = [...s.faces];
      for (const e of fresh(s.ev)) if (e.k === 'slip' && nudge[e.x] !== undefined) nudge[e.x] = 1;
      const count = new Array<number>(TILE_FACES).fill(0);
      let k = 0;
      const put = (f: number, color: string) => {
        dummy.updateMatrix();
        top.setMatrixAt(k, dummy.matrix);
        back.setMatrixAt(k, dummy.matrix);
        top.setColorAt(k, tint.set(color));
        k++;
        const face = faces[f];
        if (!face) return;
        dummy.translateY(THICK * 0.495 * dummy.scale.y);
        dummy.updateMatrix();
        face.setMatrixAt(count[f]!, dummy.matrix);
        face.setColorAt(count[f]!, tint.set(color === '#c9c2ad' ? '#b9b4a6' : '#ffffff'));
        count[f]!++;
      };
      s.faces.forEach((f, i) => {
        if (f < 0) return;
        const hot = s.pick === i;
        const hint = !!s.hint?.includes(i);
        const want = hot ? 0.42 : cursor === i ? 0.22 : hint && !look.calm ? 0.12 + Math.sin(time / 160) * 0.1 : 0; // prettier-ignore
        lift[i] = damp(lift[i]!, want, 14, dt || 0.016);
        nudge[i] = Math.max(0, nudge[i]! - dt * 3);
        // They drop in from the back row to the front as the game opens.
        const late = Math.max(0, Math.min(1, intro * 2.2 - (i / n) * 1.2));
        const fall = (1 - late) ** 2 * 6;
        const p = at[i]!;
        dummy.position.set(p.x + Math.sin(nudge[i]! * 22) * nudge[i]! * 0.09, p.y + lift[i]! + fall, p.z); // prettier-ignore
        dummy.rotation.set(0, fall * 0.12, 0);
        dummy.scale.setScalar(late > 0 ? 1 : 0.001);
        put(f, hot ? '#ffd86b' : cursor === i ? '#c7d2fe' : hint ? '#a5e3ff' : open(s, i) ? '#fffdf3' : '#c9c2ad'); // prettier-ignore
      });
      for (let i = off.length - 1; i >= 0; i--) {
        const o = off[i]!;
        o.k += dt * 1.7;
        if (o.k >= 1 || k >= n) {
          off.splice(i, 1);
          continue;
        }
        dummy.position.set(o.from.x + o.way * o.k * 0.8, o.from.y + Math.sin(o.k * 2.2) * 2.6, o.from.z - o.k * 0.6); // prettier-ignore
        dummy.rotation.set(o.k * 2.4, 0, o.way * o.k * 3.2);
        dummy.scale.setScalar(1 - o.k ** 3);
        put(o.f, '#fff3c4');
      }
      top.count = back.count = k;
      faces.forEach((m, f) => {
        if (!m) return;
        m.count = count[f]!;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      });
      top.instanceMatrix.needsUpdate = back.instanceMatrix.needsUpdate = true;
      if (top.instanceColor) top.instanceColor.needsUpdate = true;
      sparks.update(dt);
    };

    const ray = new THREE.Raycaster();
    const spot = new THREE.Vector2();
    const box = new THREE.Box3();
    const hit = new THREE.Vector3();
    const size = new THREE.Vector3(1, THICK, DEEP);
    step.pick = (x, y) => {
      ray.setFromCamera(spot.set(x * 2 - 1, 1 - y * 2), camera);
      let best: number | null = null;
      let near = Infinity;
      last.faces.forEach((f, i) => {
        if (f < 0 || !ray.ray.intersectBox(box.setFromCenterAndSize(at[i]!, size), hit)) return;
        const d = hit.distanceTo(camera.position);
        if (d < near) [near, best] = [d, i];
      });
      return best;
    };
    return step;
  },
});
