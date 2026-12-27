/** Any world (src/world.ts) in 3D: a crowd of models per kind, light, sky and sparks. */
import type { GameRun } from '@sampledge/contracts';
import { Sparks, THREE, damp, starField } from './kit.js';
import { MODELS } from './models.js';
import { Crowd, Parts, bakedMats, daylight, drift, skyTexture } from './parts.js';
import { news, shaker, type SceneDef } from './scene.js';
import { WORLDS } from '../worlds.js';

export const worldScene = (): SceneDef<GameRun & { game?: string }> => ({
  background: '#0f172a',
  fov: 55,
  build({ st, scene, camera, look }, first) {
    const world = WORLDS[first.game!]!;
    const q = st.quality();
    const p = new Parts();
    const mats = bakedMats({ rough: 0.55, metal: 0.05 });
    const back = world.back(first);
    scene.background = skyTexture(back.sky);
    if (back.fog) scene.fog = new THREE.Fog(back.sky.at(-1)!, back.fog[0], back.fog[1]);
    const from = back.from ?? ([7, 16, 9] as const);
    const { hemi, sun } = daylight(scene, {
      sky: back.sky[0]!,
      ground: back.ground,
      sun: back.sun,
      power: back.power ?? 2.4,
      from,
      size: 17,
      map: q === 'high' ? 2048 : 1024,
    });
    hemi.intensity = back.fill ?? 1.4;
    if (back.stars) scene.add(starField(q === 'low' ? 500 : 1300, 180));
    const flakes = back.snow ? drift(q === 'low' ? 120 : 320, [34, 16, 44], '#ffffff', 0.2, 3) : null; // prettier-ignore
    if (flakes) scene.add(flakes.points);
    const crowds = new Map<string, Crowd>();
    const crowd = (m: string) => {
      let c = crowds.get(m);
      if (!c) {
        const make = MODELS[m];
        if (!make) throw new Error(`No model ${m}`);
        crowds.set(m, (c = new Crowd(make(p), 220, mats, q !== 'low')));
        scene.add(c.group);
      }
      return c;
    };
    const sparks = new Sparks(320, 0.42);
    scene.add(sparks.points);
    const shake = shaker(camera, look.calm);
    const fresh = news();
    const at = new THREE.Vector3();
    const eye = new THREE.Vector3();
    const goal = new THREE.Vector3();
    let started = false;
    return (f) => {
      const { s, dt, time } = f;
      for (const c of crowds.values()) c.begin();
      for (const t of world.things(f)) if (t.only !== '2d') crowd(t.m).put(t.x, t.y, t.z, t.ry ?? 0, t.s ?? 1, t.rz ?? 0, t.rx ?? 0, t.wide ?? 1, t.tall ?? 1); // prettier-ignore
      for (const c of crowds.values()) c.end();
      const v = world.camera(f);
      // The camera glides; on the first frame it is simply there.
      const rate = started ? 9 : 999;
      started = true;
      eye.set(damp(eye.x, v.x, rate, dt || 1), damp(eye.y, v.y, rate, dt || 1), damp(eye.z, v.z, rate, dt || 1)); // prettier-ignore
      goal.set(damp(goal.x, v.tx, rate, dt || 1), damp(goal.y, v.ty, rate, dt || 1), damp(goal.z, v.tz, rate, dt || 1)); // prettier-ignore
      camera.position.copy(eye);
      camera.lookAt(goal);
      if (v.fov && Math.abs(camera.fov - v.fov) > 0.1) {
        camera.fov = v.fov;
        camera.updateProjectionMatrix();
      }
      sun.target.position.copy(goal);
      sun.position.set(goal.x + from[0], goal.y + from[1], goal.z + from[2]);
      for (const e of fresh(s.ev)) {
        const b = world.bursts?.(e, s);
        if (!b) continue;
        sparks.burst(at.set(b.x, b.y, b.z), b.color, b.n ?? 14, b.speed ?? 5);
        if (b.shake) shake.hit(b.shake);
      }
      sparks.update(dt);
      if (flakes) {
        flakes.points.position.set(goal.x, goal.y - 6, goal.z);
        flakes.step(dt * 2, time);
      }
      shake.step(dt);
    };
  },
});
