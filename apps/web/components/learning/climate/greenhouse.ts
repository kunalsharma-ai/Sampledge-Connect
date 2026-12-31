import { learnFile } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { dice, glow, smooth, type Model } from '../galaxy/shade';
import { earthBall } from '../ocean/globe';

/**
 * The greenhouse effect as a drawing: yellow light comes in, red heat goes out, and gas in the air
 * sends part of it back. How often that happens is made for the eye, not measured.
 */
const TRAIL = 9;
export const AIR = 1.24;
/** The chance that heat on its way out is sent back once more. */
export const backChance = (t: number) => 0.72 * smooth(0.08, 0.5, t) + 0.16 * smooth(0.66, 1, t);

export async function createGreenhouse(light: boolean, sharp: number): Promise<Model> {
  const photo = await new THREE.TextureLoader().loadAsync(learnFile(`/learn/img/satellite-${light ? 2048 : 4096}.webp`)); // prettier-ignore
  photo.wrapS = THREE.RepeatWrapping;
  photo.colorSpace = THREE.NoColorSpace;
  photo.anisotropy = sharp;
  const d = dice('greenhouse');
  const group = new THREE.Group();
  const SUN = new THREE.Vector3(1, 0.42, 0.75).normalize();
  const u = {
    photo: { value: photo },
    sun: { value: SUN },
    part: { value: 0 },
    time: { value: 0 },
  };
  const ball = new THREE.Mesh(earthBall(128, 64), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: 'varying vec2 at; varying vec3 n; varying vec3 e; void main(){ at = uv; n = normalize(position); e = (inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz - position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D photo; uniform vec3 sun; uniform float part; varying vec2 at; varying vec3 n; varying vec3 e;
      void main(){ vec3 c = texture2D(photo, at).rgb; float g = dot(c, vec3(0.3, 0.55, 0.15));
        // Without the gases: a frozen ball. Drawn.
        float cold = 1.0 - smoothstep(0.06, 0.42, part + abs(n.y) * -0.14 + 0.03);
        vec3 ice = vec3(0.70, 0.83, 0.95) * (0.72 + 0.6 * sqrt(g));
        c = mix(pow(c, vec3(0.85)) * 1.15, ice, cold * 0.92);
        float hot = smoothstep(0.68, 1.0, part);
        float day = smoothstep(-0.25, 0.7, dot(n, sun));
        vec3 v = normalize(e); float rim = pow(1.0 - max(0.0, dot(n, v)), 2.6);
        vec3 glow = mix(vec3(0.25, 0.55, 1.0), vec3(1.0, 0.42, 0.18), smoothstep(0.35, 1.0, part));
        c = c * (0.16 + 0.98 * day) + glow * rim * (0.25 + 0.4 * part) + c * vec3(0.32, 0.05, -0.05) * hot * 0.55;
        gl_FragColor = vec4(c, 1.0); }`,
  })); // prettier-ignore
  const air = new THREE.Mesh(new THREE.SphereGeometry(AIR, 64, 48), new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 n; varying vec3 e; void main(){ n = normalize(position); e = (inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz - position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float part; varying vec3 n; varying vec3 e; void main(){ float k = -dot(n, normalize(e)); k = smoothstep(0.0, 0.62, k);
      vec3 c = mix(vec3(0.16, 0.42, 0.9), vec3(0.95, 0.36, 0.14), smoothstep(0.4, 1.0, part)); gl_FragColor = vec4(c * k * (0.10 + 0.42 * part), 1.0); }`,
  })); // prettier-ignore
  group.add(ball, air);

  // The gas itself: more of it with every step.
  const many = light ? 900 : 2600;
  const gasAt = new Float32Array(many * 3);
  const gasTint = new Uint8Array(many * 3);
  const gasLook = new Float32Array(many * 2);
  for (let i = 0; i < many; i++) {
    const z = d() * 2 - 1;
    const a = d() * 6.2832;
    const r = 1.05 + 0.16 * d();
    const s = Math.sqrt(1 - z * z) * r;
    gasAt.set([s * Math.cos(a), z * r, s * Math.sin(a)], i * 3);
    gasTint.set([215, 175, 255], i * 3);
    gasLook.set([0.013, 0.75], i * 2);
  }
  const gas = glow(gasAt, gasTint, gasLook);
  gas.points.material.depthTest = true;
  group.add(gas.points);

  const n = light ? 90 : 200;
  const dots = n * TRAIL;
  const at = new Float32Array(dots * 3);
  const tint = new Uint8Array(dots * 3);
  const look = new Float32Array(dots * 2);
  const rays = glow(at, tint, look, { still: true });
  rays.points.material.depthTest = true;
  group.add(rays.points);
  const tintOf = rays.points.geometry.attributes.tint as THREE.BufferAttribute;
  /** One bit of light: where it is, where it goes, and what it is now. */
  const list = Array.from({ length: n }, (_, i) => ({
    at: new THREE.Vector3(0, 9, 0), go: new THREE.Vector3(), heat: i % 5 < 3, turn: AIR, wait: d() * 3,
    way: Array.from({ length: TRAIL }, () => new THREE.Vector3(0, 99, 0)),
  })); // prettier-ignore
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const born = (p: (typeof list)[number], heat: boolean, from?: THREE.Vector3) => {
    p.heat = heat;
    if (!heat) {
      // Lands somewhere on the side that has day.
      do side.set(d() * 2 - 1, d() * 2 - 1, d() * 2 - 1); while (side.lengthSq() > 1 || side.dot(SUN) < 0.25 * side.length()); // prettier-ignore
      side.normalize();
      p.at.copy(side).addScaledVector(SUN, 2.1 + d() * 0.6);
      p.go.copy(SUN).negate();
    } else {
      if (from) up.copy(from).normalize();
      else {
        do up.set(d() * 2 - 1, d() * 2 - 1, d() * 2 - 1); while (up.lengthSq() > 1); // prettier-ignore
        up.normalize();
      }
      p.at.copy(up).multiplyScalar(1.005);
      side.set(d() - 0.5, d() - 0.5, d() - 0.5);
      p.go.copy(up).addScaledVector(side, 0.9).normalize();
      p.turn = 1.06 + 0.15 * d();
    }
    for (const w of p.way) w.copy(p.at);
  };
  let last = 0;
  let count = 0;
  const pivot = new THREE.Vector3();
  return {
    group,
    yaw: 0.25,
    pitch: 0.2,
    closest: 1.6,
    turns: false,
    frame: () => ({ pivot, half: 1.62 }),
    set: (t) => void (u.part.value = t),
    tick(time) {
      const dt = Math.min(0.05, Math.max(0, time - last));
      last = time;
      u.time.value = time;
      gas.points.geometry.setDrawRange(0, Math.round(many * smooth(0, 1.05, u.part.value)));
      // A step of the trail every other frame keeps it long.
      const mark = dt > 0 && ++count % 2 === 0;
      const back = backChance(u.part.value);
      list.forEach((p, i) => {
        if ((p.wait -= dt) > 0) return;
        if (mark) {
          const w = p.way.pop()!;
          p.way.unshift(w.copy(p.at));
        }
        p.at.addScaledVector(p.go, dt * (p.heat ? 0.55 : 1.15));
        const r = p.at.length();
        if (!p.heat && r < 1.005) born(p, true, p.at);
        else if (p.heat && p.go.dot(p.at) > 0 && r > p.turn) {
          if (d() < back) {
            up.copy(p.at).normalize();
            side.set(d() - 0.5, d() - 0.5, d() - 0.5);
            p.go.copy(up).negate().addScaledVector(side, 0.7).normalize();
          }
          p.turn = 99;
        } else if (p.heat && p.go.dot(p.at) < 0 && r < 1.005) born(p, true, p.at);
        else if (r > 3.4) {
          born(p, i % 5 < 2 && d() < 0.7);
          p.wait = d() * 0.6;
        }
        for (let k = 0; k < TRAIL; k++) {
          const q = i * TRAIL + k;
          const w = k ? p.way[k - 1]! : p.at;
          at.set([w.x, w.y, w.z], q * 3);
          tint.set(p.heat ? [255, 92, 48] : [255, 224, 110], q * 3);
          look.set([0.05 * (1 - k / (TRAIL + 3)), (1 - k / TRAIL) * 0.95], q * 2);
        }
      });
      rays.at.needsUpdate = true;
      tintOf.needsUpdate = true;
      rays.points.geometry.attributes.look!.needsUpdate = true;
    },
    marks: () => [
      { at: SUN.clone().multiplyScalar(1.75), text: 'Sunlight', strong: true },
      { at: new THREE.Vector3(-1.4, 0.75, 0.3), text: 'Heat going out', strong: true },
      ...(u.part.value > 0.2 ? [{ at: new THREE.Vector3(-0.35, 1.2, 0.35), text: 'Gases send heat back', strong: true }] : []),
    ], // prettier-ignore
    dispose: () => photo.dispose(),
  };
}
