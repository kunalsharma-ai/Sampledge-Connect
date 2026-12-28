import { learnDice } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { lengthOf, type Vec } from '@/lib/solar-sky';
import { shownFar } from './scale';
import { TAIL_FRAG, TAIL_VERT } from './shaders';

/** The two tails of a comet: gas straight away from the Sun, dust in a curve behind. */
export function makeTail(n: number, dots: { value: number }, soft = 1) {
  const dice = learnDice('tail');
  const g = new THREE.BufferGeometry();
  const grain = Float32Array.from({ length: n * 4 }, () => dice());
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('grain', new THREE.BufferAttribute(grain, 4));
  const uniforms = {
    away: { value: new THREE.Vector3(1, 0, 0) },
    back: { value: new THREE.Vector3(0, 0, 1) },
    size: { value: 1 },
    time: { value: 0 },
    strong: { value: 0 },
    dots,
    soft: { value: soft },
  };
  const points = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      vertexShader: TAIL_VERT,
      fragmentShader: TAIL_FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  points.frustumCulled = false;
  return {
    points,
    uniforms,
    /** A tail grows as the comet comes near the Sun, and is gone beyond about 4 AU. */
    move(au: Vec, at: Vec, centre: Vec, real: number, time: number) {
      const r = lengthOf(au);
      const k = Math.max(0, Math.min(1, (4 - r) / 3.2));
      points.position.set(at[0] - centre[0], at[1] - centre[1], at[2] - centre[2]);
      uniforms.away.value.set(...at).normalize();
      uniforms.back.value.set(at[2], 0, -at[0]).normalize();
      uniforms.size.value = Math.max(0.001, (shownFar(r + 0.4, real) - shownFar(r, real)) * (0.35 + k * 1.6));
      uniforms.time.value = time;
      uniforms.strong.value = k * 0.6;
      points.visible &&= k > 0;
    },
  }; // prettier-ignore
}
