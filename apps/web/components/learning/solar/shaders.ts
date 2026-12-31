/**
 * The light and surfaces of the solar system (docs/solar-system.md → Drawing). Colours go straight
 * from the maps to the screen, like on the hub's globe. `LOW` leaves out the costly parts.
 */
export const NOISE = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < OCTAVES; i++) {
    s += a * noise(p);
    p = p * 2.03 + 7.1;
    a *= 0.5;
  }
  return s;
}`;

export const BALL_VERT = /* glsl */ `
varying vec2 vMap;
varying vec3 vN;
varying vec3 vP;
varying vec3 vO;
void main() {
  vMap = uv;
  vO = normalize(position);
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** RINGS: density by distance from the centre, as a strip (x = 0 at the inner, 1 at the outer edge). */
export const BALL_FRAG = /* glsl */ `
uniform sampler2D map;
uniform sampler2D night;
uniform sampler2D ring;
uniform vec3 sun;
uniform vec3 centre;
uniform vec3 pole;
uniform vec2 ringAt;
uniform vec3 airTint;
uniform vec3 deepTint;
uniform vec3 midTint;
uniform float air;
uniform float hasMap;
uniform float hasNight;
uniform float hasClouds;
uniform float hasRing;
uniform float flow;
uniform float dust;
uniform float bump;
uniform float fill;
uniform float gain;
uniform float time;
varying vec2 vMap;
varying vec3 vN;
varying vec3 vP;
varying vec3 vO;
#ifdef ECLIPSE
// The Sun and what stands before it, with their radii, in Earth radii from the Earth's centre.
uniform vec4 sunAt;
uniform vec4 shadeAt;
uniform vec3 self;
uniform float blush;
/** The share of the Sun's disc that is still seen from a point: two circles, one before the other. */
float sunLeft(vec3 p) {
  vec3 s = sunAt.xyz - p;
  vec3 m = shadeAt.xyz - p;
  if (dot(s, m) < 0.0) return 1.0;
  float a = sunAt.w / length(s);
  float b = shadeAt.w / length(m);
  float d = length(normalize(s) - normalize(m));
  if (d >= a + b) return 1.0;
  if (d <= abs(b - a)) return b >= a ? 0.0 : 1.0 - (b * b) / (a * a);
  float x = acos(clamp((d * d + a * a - b * b) / (2.0 * d * a), -1.0, 1.0));
  float y = acos(clamp((d * d + b * b - a * a) / (2.0 * d * b), -1.0, 1.0));
  float kite = 0.5 * sqrt(max((-d + a + b) * (d + a - b) * (d - a + b) * (d + a + b), 0.0));
  return clamp(1.0 - (a * a * x + b * b * y - kite) / (3.14159265 * a * a), 0.0, 1.0);
}
#endif
${NOISE}
vec3 drawn(vec3 o) {
  // Clouds are pulled out along the wind.
  if (flow > 0.0) o = vec3(o.x, o.y * 5.0 + sin(atan(o.z, o.x) * 2.0) * 0.5, o.z) * 0.6;
  float big = fbm(o * 3.1 + 4.0);
  float fine = fbm(o * 11.0);
  return mix(deepTint, midTint, smoothstep(0.2, 0.8, big * 0.65 + fine * 0.4));
}
/** Drawn clouds: wet belts at the equator and in the temperate zones, clear deserts between. */
float cover(vec3 o) {
  float a = time * 0.004;
  o.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * o.xz;
  vec3 w = vec3(fbm(o * 2.6 + 7.0), fbm(o * 2.6 + 19.0), fbm(o * 2.6 + 31.0)) - 0.5;
  float f = fbm(vec3(o.x, o.y * 1.7, o.z) * 4.2 + w * 3.4 + time * 0.003);
  float y = abs(o.y);
  float wet = 0.10 * exp(-y * y * 60.0) - 0.10 * exp(-pow((y - 0.40) * 6.0, 2.0)) + 0.09 * exp(-pow((y - 0.82) * 5.0, 2.0));
  return smoothstep(0.47, 0.76, f + wet);
}
void main() {
  vec3 n = normalize(vN);
  vec3 eye = normalize(cameraPosition - vP);
  vec2 at = vMap;
  #ifndef LOW
  if (flow > 0.0) {
    // Bands slide past each other and curl at their edges.
    float lane = sin(at.y * 62.0) * 0.5 + sin(at.y * 23.0 + 1.0);
    float curl = fbm(vec3(vO.x * 9.0, vO.y * 30.0, vO.z * 9.0) + vec3(time * 0.05, 0.0, 0.0)) - 0.5;
    at.x += flow * (sin(time * 0.02 + lane) * 0.006 + curl * 0.004);
    at.y += flow * curl * 0.0026;
  }
  #endif
  vec3 c = hasMap > 0.5 ? texture2D(map, at).rgb : drawn(vO);
  #ifndef LOW
  if (bump > 0.0 && hasMap > 0.5) {
    // Bright and dark ground stands in for its height; it only shapes the light a little.
    float h = dot(c, vec3(0.333));
    float hx = dot(texture2D(map, at + vec2(0.0011, 0.0)).rgb, vec3(0.333)) - h;
    float hy = dot(texture2D(map, at + vec2(0.0, 0.0022)).rgb, vec3(0.333)) - h;
    vec3 east = normalize(cross(pole, n) + 1e-5);
    n = normalize(n - bump * (east * hx + cross(n, east) * hy));
  }
  #endif
  float up = dot(n, sun);
  float smoothUp = dot(normalize(vN), sun);
  float day = smoothstep(-0.02 - air * 0.12, 0.24 + air * 0.1, up);
  if (hasClouds > 0.5) {
    float k = cover(vO);
    #ifdef ECLIPSE
    // Thin, or they would hide the shadow on the ground.
    k *= 0.3;
    #endif
    float shade = cover(vO + sun * 0.012);
    vec3 halfway = normalize(sun + eye);
    float sea = smoothstep(0.02, 0.16, c.b - c.r) * (1.0 - k);
    #ifdef ECLIPSE
    shade *= 0.3;
    #endif
    c = mix(c * (1.0 - shade * 0.35), vec3(0.97, 0.98, 1.0), clamp(k * 1.05, 0.0, 1.0));
    c += sea * vec3(1.0, 0.92, 0.75) * pow(max(dot(normalize(vN), halfway), 0.0), 46.0) * 0.55;
  }
  if (dust > 0.0) {
    float storm = smoothstep(0.54, 0.8, fbm(vO * 2.6 + vec3(time * 0.012, 0.0, time * 0.008)));
    c = mix(c, vec3(0.80, 0.53, 0.34), storm * dust);
  }
  float dim = 1.0;
  if (hasRing > 0.5) {
    // The rings' shadow: follow the light back to their plane.
    vec3 p = vP - centre;
    float down = dot(sun, pole);
    float t = -dot(p, pole) / (abs(down) < 0.001 ? 0.001 : down);
    if (t > 0.0) {
      float r = (length(p + sun * t) - ringAt.x) / (ringAt.y - ringAt.x);
      if (r > 0.0 && r < 1.0) dim = 1.0 - texture2D(ring, vec2(r, 0.5)).a * 0.78;
    }
  }
  #ifdef ECLIPSE
  float left = sunLeft(self + vP - centre);
  // As an eye would see it: faint light on the Moon still looks bright, and on the ground the shadow stands out.
  dim *= mix(0.02, 1.0, blush > 0.0 ? pow(left, 0.4) : left * left);
  #endif
  vec3 lit = c * gain * (day * dim * (0.80 + 0.32 * max(up, 0.0)) + fill);
  if (hasNight > 0.5) {
    vec3 lamps = texture2D(night, vMap).rgb;
    lit += max(lamps - 0.05, 0.0) * vec3(1.35, 1.1, 0.75) * 1.5 * (1.0 - smoothstep(-0.12, 0.05, smoothUp));
  }
  #ifdef ECLIPSE
  // Red light that was bent round the Earth by its air reaches into the full shadow.
  lit += c * vec3(0.62, 0.17, 0.07) * blush * day * pow(1.0 - left, 6.0);
  #endif
  float rim = 1.0 - max(dot(normalize(vN), eye), 0.0);
  float glow = smoothstep(-0.35, 0.5, smoothUp);
  #ifdef ECLIPSE
  glow *= mix(0.25, 1.0, left);
  #endif
  lit += airTint * air * pow(rim, 2.6) * glow * 0.95;
  // Sunlight comes through the air redder at dusk.
  lit += vec3(0.75, 0.28, 0.08) * air * 0.22 * exp(-pow(smoothUp * 7.0, 2.0)) * (0.3 + rim);
  // Bright worlds keep their colour instead of turning white.
  lit = mix(lit, 0.72 + 0.28 * (1.0 - exp(-(lit - 0.72) / 0.28)), step(0.72, lit));
  gl_FragColor = vec4(lit, 1.0);
}`;

export const HALO_FRAG = /* glsl */ `
uniform vec3 sun;
uniform vec3 airTint;
uniform float air;
varying vec3 vN;
varying vec3 vP;
void main() {
  vec3 n = normalize(vN);
  float edge = pow(clamp(dot(n, normalize(vP - cameraPosition)) * 2.6, 0.0, 1.0), 2.4);
  float day = smoothstep(-0.45, 0.45, dot(n, sun));
  gl_FragColor = vec4(airTint, edge * day * air * 0.85);
}`;

export const RING_VERT = /* glsl */ `
varying vec3 vP;
varying float vR;
uniform vec2 ringAt;
uniform float size;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  vR = (length(position) * size - ringAt.x) / (ringAt.y - ringAt.x);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const RING_FRAG = /* glsl */ `
uniform sampler2D ring;
uniform vec3 sun;
uniform vec3 centre;
uniform vec3 pole;
uniform float ball;
uniform vec3 tint;
varying vec3 vP;
varying float vR;
void main() {
  if (vR < 0.0 || vR > 1.0) discard;
  vec4 r = texture2D(ring, vec2(vR, 0.5));
  // The planet's shadow falls across them.
  vec3 p = vP - centre;
  float along = dot(p, sun);
  float off = length(p - sun * along);
  float dark = along < 0.0 ? smoothstep(ball * 0.985, ball * 1.012, off) : 1.0;
  float side = dot(normalize(cameraPosition - vP), pole) * dot(sun, pole);
  float light = side > 0.0 ? 1.0 : 0.42;
  gl_FragColor = vec4(tint * r.rgb * (0.05 + dark * light * 1.12), r.a);
}`;

export const SUN_FRAG = /* glsl */ `
uniform sampler2D map;
uniform float hasMap;
uniform float time;
uniform float spots;
varying vec2 vMap;
varying vec3 vN;
varying vec3 vP;
varying vec3 vO;
${NOISE}
void main() {
  float mu = max(dot(normalize(vN), normalize(cameraPosition - vP)), 0.0);
  float boil = fbm(vO * 9.0 + vec3(0.0, time * 0.05, time * 0.03));
  float grain = noise(vO * 70.0 + time * 0.35);
  float heat = 0.62 + boil * 0.52 + (grain - 0.5) * 0.16;
  if (hasMap > 0.5) heat = mix(heat, dot(texture2D(map, vMap + (boil - 0.5) * 0.006).rgb, vec3(0.5, 0.35, 0.15)) * 1.25, 0.55);
  // Spots keep to two belts on both sides of the equator, as on the real Sun.
  float belt = exp(-pow((abs(vO.y) - 0.28) * 7.0, 2.0));
  float dark = fbm(vO * 9.5 + vec3(3.7, time * 0.004, 1.3)) + belt * 0.12;
  float s = smoothstep(0.70, 0.76, dark) * belt * spots;
  float core = smoothstep(0.76, 0.80, dark) * belt * spots;
  heat *= 1.0 - s * 0.55;
  // Bright loops where the magnetic field is strong.
  float loop = smoothstep(0.72, 0.95, fbm(vO * 6.0 + vec3(time * 0.03, 1.0, -time * 0.02)) + belt * 0.2);
  vec3 c = mix(vec3(0.72, 0.16, 0.01), vec3(1.0, 0.56, 0.10), smoothstep(0.25, 0.75, heat));
  c = mix(c, vec3(1.0, 0.92, 0.66), smoothstep(0.68, 1.12, heat));
  c = mix(c, vec3(0.20, 0.05, 0.02), core * 0.85);
  c += vec3(1.0, 0.8, 0.45) * loop * 0.35 * (1.0 - s);
  // The edge looks darker: there we see higher, cooler gas.
  c *= 0.64 + 0.48 * pow(mu, 0.55);
  gl_FragColor = vec4(c, 1.0);
}`;

export const CORONA_VERT = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xy;
  vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float s = length(modelMatrix[0].xyz);
  gl_Position = projectionMatrix * (c + vec4(position.xy * s, 0.0, 0.0));
}`;
/** The plane is five times as wide as the ball (radius 1 / 5 of it). */
export const CORONA_FRAG = /* glsl */ `
uniform float time;
uniform float power;
varying vec2 vAt;
${NOISE}
void main() {
  float r = length(vAt);
  float a = atan(vAt.y, vAt.x);
  vec3 ring = vec3(cos(a), sin(a), 0.0);
  float rays = fbm(ring * 3.4 + vec3(0.0, 0.0, time * 0.05 - r * 0.25));
  float fine = noise(ring * 17.0 + vec3(0.0, 0.0, time * 0.09 - r * 0.6));
  float out1 = max(r - 0.985, 0.0);
  float inner = exp(-out1 * 5.2) * 0.95;
  float outer = exp(-out1 * 1.35) * (0.10 + rays * rays * 1.05 + fine * 0.10);
  float k = (inner + outer * 0.85) * smoothstep(5.0, 2.6, r) * smoothstep(0.9, 1.0, r) * power;
  vec3 c = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.86, 0.60), clamp(inner * 1.1, 0.0, 1.0));
  gl_FragColor = vec4(c * k, k);
}`;

/** Loops of glowing gas on the edge of the Sun: they rise, shine and fall. */
export const LOOP_VERT = /* glsl */ `
uniform vec3 centre;
varying vec2 vMap;
varying float vEdge;
void main() {
  vMap = uv;
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  vEdge = 1.0 - abs(dot(normalize(p - centre), normalize(cameraPosition - centre)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
export const LOOP_FRAG = /* glsl */ `
uniform float time;
uniform float life;
varying vec2 vMap;
varying float vEdge;
${NOISE}
void main() {
  float run = fbm(vec3(vMap.x * 9.0 - time * 0.5, vMap.y * 4.0, time * 0.2));
  // Seen glowing only against dark space, at the edge.
  float k = smoothstep(0.32, 0.78, run + 0.10) * sin(life * 3.14159) * smoothstep(0.45, 0.95, vEdge);
  gl_FragColor = vec4(mix(vec3(1.0, 0.22, 0.05), vec3(1.0, 0.62, 0.30), run) * 0.8, k);
}`;

/** Milky Way band and faint clouds behind everything, in their real place in the sky. */
export const SKY_VERT = /* glsl */ `
varying vec3 vD;
void main() {
  vD = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
export const SKY_FRAG = /* glsl */ `
uniform vec3 north;
uniform vec3 core;
uniform float nebula;
uniform float time;
uniform vec3 mist1;
uniform vec3 mist2;
varying vec3 vD;
${NOISE}
void main() {
  vec3 d = normalize(vD);
  float lat = dot(d, north);
  float toCore = dot(d, core);
  float wide = 0.10 + 0.10 * smoothstep(0.55, 1.0, toCore);
  float cloud = fbm(d * 5.0 + 2.0);
  float band = exp(-pow(lat / wide, 2.0)) * (0.4 + 0.75 * smoothstep(-0.6, 1.0, toCore)) * (0.35 + cloud * 1.1);
  float lane = smoothstep(0.42, 0.68, fbm(d * vec3(9.0) + 11.0)) * exp(-pow(lat / 0.055, 2.0));
  band *= 1.0 - lane * 0.8;
  vec3 c = vec3(0.016, 0.022, 0.058);
  c += band * mix(vec3(0.16, 0.18, 0.27), vec3(0.34, 0.27, 0.22), smoothstep(0.3, 1.0, toCore)) * 1.5;
  // Drawn mist: it drifts, and its folds are darker, so that the planets stand out before it.
  float f1 = fbm(d * 2.3 + 21.0 + time * 0.007);
  float f2 = fbm(d * 2.0 - 13.0 - time * 0.005);
  float fold = 0.55 + 0.6 * cloud;
  c += nebula * fold * (smoothstep(0.34, 0.74, f1) * mist1 + smoothstep(0.36, 0.76, f2) * mist2) * 0.72;
  c += nebula * mix(mist1, mist2, f2) * pow(smoothstep(0.5, 0.8, f1 * f2 * 2.3), 2.0) * 0.35;
  gl_FragColor = vec4(c, 1.0);
}`;
export const STAR_VERT = /* glsl */ `
attribute float mag;
attribute vec3 tint;
uniform float dots;
uniform float time;
varying vec3 vC;
varying float vK;
void main() {
  vC = tint;
  float k = pow(2.512, -0.42 * (mag - 1.0));
  float twinkle = 1.0 + 0.10 * sin(time * 1.7 + position.x * 91.0 + position.y * 57.0);
  vK = clamp(k * 1.7, 0.34, 1.0) * twinkle;
  gl_PointSize = dots * clamp(1.9 + k * 3.4, 2.0, 8.0);
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
export const STAR_FRAG = /* glsl */ `
varying vec3 vC;
varying float vK;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float k = exp(-r * r * 3.6) * smoothstep(1.0, 0.75, r);
  gl_FragColor = vec4(mix(vC, vec3(1.0), 0.35 * exp(-r * r * 14.0)), k * vK);
}`;

/** The two scales, the same as `place()` in scale.ts: `real` 0 = overview, 1 = true to scale. */
export const SCALE = /* glsl */ `
uniform float real;
vec3 scaled(vec3 au) {
  float r = max(length(au), 1e-6);
  float shown = exp(mix(log(NEAR_UNIT) + SQUEEZE * log(r), log(REAL_UNIT) + log(r), real));
  return au / r * shown;
}`;
/** Paths, brighter just behind the planet. */
export const PATH_VERT = /* glsl */ `
attribute float phase;
uniform float now;
varying float vBehind;
${SCALE}
void main() {
  vBehind = fract(now - phase);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(scaled(position), 1.0);
}`;
export const PATH_FRAG = /* glsl */ `
uniform vec3 tint;
uniform float strong;
varying float vBehind;
void main() {
  float k = 0.20 + 0.8 * pow(1.0 - vBehind, 3.0);
  gl_FragColor = vec4(tint, k * strong);
}`;
/** Thousands of small bodies, each on its own ellipse. */
export const BELT_VERT = /* glsl */ `
attribute vec4 path;
attribute vec2 turn;
uniform float days;
uniform float dots;
uniform float reach;
varying float vK;
${SCALE}
void main() {
  float a = path.x;
  float e = path.y;
  float i = path.z;
  float node = path.w;
  float m = turn.y + days * 0.01720209895 / (a * sqrt(a));
  m = mod(m, 6.28318531);
  float x = m + e * sin(m);
  x -= (x - e * sin(x) - m) / (1.0 - e * cos(x));
  float p = a * (cos(x) - e);
  float q = a * sqrt(1.0 - e * e) * sin(x);
  float cw = cos(turn.x), sw = sin(turn.x), cn = cos(node), sn = sin(node), ci = cos(i), si = sin(i);
  vec3 v = vec3(p * (cw * cn - sw * sn * ci) - q * (sw * cn + cw * sn * ci),
    p * (cw * sn + sw * cn * ci) - q * (sw * sn - cw * cn * ci), p * sw * si + q * cw * si);
  vec4 view = modelViewMatrix * vec4(scaled(vec3(v.x, v.z, -v.y)), 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = dots * clamp(reach / max(-view.z, 0.001), 1.0, 3.4);
  vK = 0.35 + 0.65 * fract(turn.y * 7.3);
}`;
export const BELT_FRAG = /* glsl */ `
uniform vec3 tint;
uniform float strong;
varying float vK;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  gl_FragColor = vec4(tint * (0.65 + vK * 0.45), strong * vK * (1.0 - r * 0.6));
}`;

/** A comet's tails: dust curves behind it on its path, gas is blown straight away from the Sun. */
export const TAIL_VERT = /* glsl */ `
attribute vec4 grain;
uniform vec3 away;
uniform vec3 back;
uniform float size;
uniform float time;
uniform float dots;
uniform float soft;
varying float vK;
varying float vIon;
void main() {
  float ion = step(0.62, grain.w);
  float s = fract(grain.x + time * mix(0.05, 0.13, ion));
  vec3 side = normalize(cross(away, vec3(0.3, 0.9, 0.2)));
  vec3 over = cross(away, side);
  float spread = mix(0.17, 0.028, ion) * s + 0.012;
  float turn = grain.y * 6.2831853 + ion * s * 5.0;
  vec3 p = away * s * mix(0.78, 1.0, ion) + (side * cos(turn) + over * sin(turn)) * spread * sqrt(grain.z);
  p += back * s * s * 0.34 * (1.0 - ion);
  vec4 view = modelViewMatrix * vec4(p * size, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = dots * soft * mix(2.4, 1.7, ion) * (0.6 + s);
  vK = pow(1.0 - s, 1.5);
  vIon = ion;
}`;
export const TAIL_FRAG = /* glsl */ `
uniform float strong;
varying float vK;
varying float vIon;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  gl_FragColor = vec4(mix(vec3(1.0, 0.90, 0.72), vec3(0.42, 0.75, 1.0), vIon), vK * strong * (1.0 - r));
}`;

/** The glow of a spiral galaxy seen from any side: disk, arms, dust lanes, star nurseries. */
export const DISK_VERT = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
export const DISK_FRAG = /* glsl */ `
uniform vec4 arms[ARMS]; // distance, angle, 1 / tan(pitch), strength
uniform float strong;
varying vec2 vAt;
${NOISE}
void main() {
  float r = length(vAt);
  if (r > 16.5) discard;
  float b = atan(-vAt.x, vAt.y);
  float blur = fbm(vec3(vAt * 0.55, 3.0));
  float fine = fbm(vec3(vAt * 1.9, 9.0));
  float arm = 0.0;
  float lane = 0.0;
  float knots = 0.0;
  for (int i = 0; i < ARMS; i++) {
    float at = arms[i].y - log(r / arms[i].x) * arms[i].z;
    float off = mod(b - at + 3.14159, 6.28318) - 3.14159;
    float away = off * r / sqrt(1.0 + arms[i].z * arms[i].z) + (blur - 0.5) * 1.3;
    float w = 0.34 + r * 0.045;
    arm += arms[i].w * exp(-away * away / (w * w));
    float d = away + 0.42 + r * 0.01;
    lane += arms[i].w * exp(-d * d / (0.035 + r * 0.002));
    knots += arms[i].w * exp(-away * away / 0.10);
  }
  arm *= smoothstep(2.4, 4.2, r) * exp(-r * 0.10);
  float disk = exp(-r / 3.4);
  vec3 c = vec3(1.0, 0.83, 0.62) * disk * 0.75;
  c += mix(vec3(0.50, 0.63, 1.0), vec3(0.86, 0.90, 1.0), fine) * arm * (0.35 + fine * 1.05) * 1.05;
  c += vec3(1.0, 0.32, 0.56) * knots * smoothstep(0.60, 0.80, fbm(vec3(vAt * 2.7, 31.0))) * smoothstep(3.0, 4.5, r) * 0.95;
  c *= 1.0 - 0.72 * clamp(lane, 0.0, 1.0) * smoothstep(2.6, 4.0, r) * (0.45 + blur * 0.9);
  c *= smoothstep(16.0, 10.0, r);
  gl_FragColor = vec4(c * strong, 1.0);
}`;
