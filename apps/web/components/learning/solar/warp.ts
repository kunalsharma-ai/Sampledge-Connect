import { THREE } from '@sampledge/game-boards/three';

/**
 * Streaks of light that rush past during a flight (docs/solar-system.md → Drawing): decoration, drawn
 * straight onto the picture and faint in its middle, so that the world ahead stays clear.
 */
const VERT = /* glsl */ `
attribute vec4 streak; // angle, distance from the middle, place along the way, 1 at the tail
uniform float time;
uniform float strong;
uniform vec3 view; // middle x and y, width / height
varying float vK;
varying float vWarm;
void main() {
  float z = 1.0 - fract(streak.z + time * 0.85);
  z = max(0.05, z) + streak.w * (0.05 + 0.30 * strong);
  vec2 p = vec2(cos(streak.x) / view.z, sin(streak.x)) * streak.y * 0.32 / z;
  gl_Position = vec4(view.xy + p, 0.0, 1.0);
  vK = (1.0 - streak.w) * strong * smoothstep(0.28, 0.95, length(p * vec2(view.z, 1.0))) * smoothstep(1.0, 0.8, z);
  vWarm = fract(streak.z * 7.0);
}`;
const FRAG = /* glsl */ `
varying float vK;
varying float vWarm;
void main() {
  gl_FragColor = vec4(mix(vec3(0.55, 0.78, 1.0), vec3(0.90, 0.74, 1.0), vWarm), vK * 0.7);
}`;

export function createWarp(count: number) {
  const at = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) {
    const [a, r, z] = [Math.random() * 6.2832, 0.35 + Math.random() * 1.1, Math.random()];
    at.set([a, r, z, 0, a, r, z, 1], i * 8);
  }
  const view = { value: new THREE.Vector3(0, 0, 1) };
  const time = { value: 0 };
  const strong = { value: 0 };
  const lines = new THREE.LineSegments(
    new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3))
      .setAttribute('streak', new THREE.BufferAttribute(at, 4)),
    new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { time, strong, view },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  lines.frustumCulled = false;
  lines.renderOrder = 30;
  lines.visible = false;
  return {
    lines,
    /** `rush`: 0 = nothing, 1 = in the middle of a long flight. */
    frame(dt: number, rush: number, aspect: number, shift: readonly [number, number], host: HTMLElement) {
      strong.value = rush;
      lines.visible = rush > 0.02;
      if (!lines.visible) return;
      time.value += dt;
      view.value.set((shift[0] / host.clientWidth) * 2, (-shift[1] / host.clientHeight) * 2, aspect);
    },
    dispose() {
      lines.geometry.dispose();
      lines.material.dispose();
      lines.removeFromParent();
    },
  }; // prettier-ignore
}
