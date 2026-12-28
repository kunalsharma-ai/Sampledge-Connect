/**
 * The camera effects pipeline for calls and Vibe Live: appearance (looks, light and colour,
 * touch-up and face shaping), then the background (blur or an image), then the worn face filters
 * (docs/camera-filters.md). One LiveKit track processor does them all, so they can be combined. Every frame is processed on this device with WebGL and the MediaPipe
 * models served from this app's own /vision folder; nothing is sent anywhere.
 */
import {
  BackgroundTransformer,
  ProcessorWrapper,
  type VideoTrackTransformer,
  type VideoTransformerInitOptions,
} from '@livekit/track-processors';
import {
  DEFAULT_CALL_APPEARANCE,
  FACE_FILTERS,
  NO_FILTERS,
  faceMorph,
  isNeutralAppearance,
  usesFaceShaping,
  wearsFilters,
  type CallAppearance,
  type WornFilters,
} from '@sampledge/contracts';
import {
  MAX_SHIFTS,
  bulged,
  faceBulges,
  faceWarps,
  lookParams,
  type FaceWarps,
  type Point3,
} from './camera-look';
import { QualityGovernor, watchBattery, type FilterLevel } from './filters/quality';
import type { FacePose, FilterRenderer } from './filters/renderer';

export type EffectsBackground =
  { mode: 'off' } | { mode: 'blur'; blurRadius: number } | { mode: 'image'; imagePath: string };

export interface EffectsOptions extends Record<string, unknown> {
  background: EffectsBackground;
  appearance: CallAppearance;
  /** Face filters worn now. */
  worn: WornFilters;
  /** Do less, to save the battery. */
  saver: boolean;
}

export const NO_EFFECTS: EffectsOptions = {
  background: { mode: 'off' },
  appearance: DEFAULT_CALL_APPEARANCE,
  worn: NO_FILTERS,
  saver: false,
};

export const effectsOff = (o: EffectsOptions) =>
  o.background.mode === 'off' && isNeutralAppearance(o.appearance) && !wearsFilters(o.worn);

const wearsModels = (w: WornFilters) => FACE_FILTERS.some((f) => f.slot !== 'morph' && w[f.slot]);

let visionPath = '/vision';
/** Where the face and person finders are served, when it isn't this app (the Jitsi page). */
export const setVisionPath = (path: string) => void (visionPath = path);
const vision = () => {
  const at = window.location.origin + visionPath;
  return {
    tasksVisionFileSet: at,
    modelAssetPath: `${at}/selfie_segmenter.tflite`,
    faceModel: `${at}/face_landmarker.task`,
  };
};

export const makeCanvas = (w: number, h: number): OffscreenCanvas | HTMLCanvasElement => {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

// ---------- the look shader ----------

const VERTEX = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_bright, u_contrast, u_sat, u_warm, u_gray, u_sepia, u_glow, u_vig;
uniform float u_low, u_sharp, u_smooth;
uniform float u_split, u_fade, u_tint;
uniform int u_shiftN, u_eyeN, u_bulgeN;
uniform vec4 u_bulge[4];
uniform vec4 u_shift[8];
uniform float u_shiftR[8];
uniform vec3 u_eye[2];
uniform float u_eyeK;
const vec3 LUM = vec3(0.299, 0.587, 0.114);

// Content near c is magnified by k at the centre, fading out at radius r.
vec2 magnify(vec2 p, vec2 c, float r, float k) {
  vec2 d = p - c;
  float t = length(d) / r;
  if (t >= 1.0) return p;
  return c + d * (1.0 - k * (1.0 - t * t));
}

// Face shapes: like magnify, with a softer edge; a negative k makes the part smaller.
vec2 bulge(vec2 p, vec4 b) {
  vec2 d = p - b.xy;
  float t = length(d) / b.z;
  if (t >= 1.0) return p;
  float q = 1.0 - t * t;
  return b.xy + d * (1.0 - b.w * q * q);
}

void main() {
  vec2 p = v_uv * u_res;
  for (int i = 0; i < 4; i++) if (i < u_bulgeN) p = bulge(p, u_bulge[i]);
  // Content near each point moves with it, fading out smoothly at its radius. Overlapping moves
  // are averaged so the picture stays continuous.
  vec2 move = vec2(0.0);
  float weight = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= u_shiftN) break;
    float t = length(p - u_shift[i].xy) / u_shiftR[i];
    if (t >= 1.0) continue;
    float w = (1.0 - t * t) * (1.0 - t * t);
    move += w * u_shift[i].zw;
    weight += w;
  }
  p -= move / max(1.0, weight);
  for (int i = 0; i < 2; i++) if (i < u_eyeN) p = magnify(p, u_eye[i].xy, u_eye[i].z, u_eyeK);
  vec2 uv = clamp(p / u_res, vec2(0.0), vec2(1.0));
  vec3 c0 = texture(u_tex, uv).rgb;
  vec3 c = c0;

  if (u_smooth > 0.0 || u_sharp > 0.0 || u_glow > 0.0) {
    vec2 px = max(1.0, u_res.y / 720.0) / u_res;
    vec3 sum = c0;
    float ws = 1.0;
    vec3 near = vec3(0.0);
    vec3 all = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 0.7854 + (i >= 8 ? 0.3927 : 0.0);
      float rad = i < 8 ? 2.5 : 5.5;
      vec3 s = texture(u_tex, uv + vec2(cos(a), sin(a)) * rad * px).rgb;
      if (i < 8) near += s;
      all += s;
      vec3 diff = s - c0;
      float w = exp(-dot(diff, diff) * 70.0);
      sum += s * w;
      ws += w;
    }
    if (u_smooth > 0.0) {
      float cb = 0.5 - 0.168736 * c0.r - 0.331264 * c0.g + 0.5 * c0.b;
      float cr = 0.5 + 0.5 * c0.r - 0.418688 * c0.g - 0.081312 * c0.b;
      float skin = (1.0 - smoothstep(0.08, 0.13, abs(cb - 0.40)))
                 * (1.0 - smoothstep(0.06, 0.11, abs(cr - 0.60)));
      c = mix(c0, sum / ws, u_smooth * mix(0.15, 1.0, skin));
    }
    if (u_sharp > 0.0) c += (c0 - near / 8.0) * u_sharp * 1.6;
    if (u_glow > 0.0) c = 1.0 - (1.0 - c) * (1.0 - all / 16.0 * u_glow * 0.55);
  }

  c = clamp(c, 0.0, 1.0);
  if (u_low > 0.0) c = pow(c, vec3(1.0 / (1.0 + u_low * 0.8)));
  c += u_bright * 0.25;
  c = (c - 0.5) * (1.0 + u_contrast * 0.6) + 0.5;
  c += vec3(0.08, 0.02, -0.08) * u_warm;
  c = mix(vec3(dot(c, LUM)), c, 1.0 + u_sat);
  c = mix(c, vec3(dot(c, LUM)), u_gray);
  vec3 sepia = vec3(dot(c, vec3(0.393, 0.769, 0.189)),
                    dot(c, vec3(0.349, 0.686, 0.168)),
                    dot(c, vec3(0.272, 0.534, 0.131)));
  c = mix(c, sepia, u_sepia);
  // Film colouring: teal in the shadows, orange in the light.
  c += mix(vec3(-0.07, 0.015, 0.075), vec3(0.085, 0.02, -0.07), smoothstep(0.15, 0.8, dot(c, LUM))) * u_split;
  c += vec3(0.07, -0.055, 0.05) * u_tint;
  c = mix(c, c * 0.8 + vec3(0.13, 0.12, 0.135), u_fade);
  c *= 1.0 - u_vig * 0.6 * smoothstep(0.3, 0.8, length(v_uv - 0.5));
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const UNIFORMS = [
  'u_tex',
  'u_res',
  'u_bright',
  'u_contrast',
  'u_sat',
  'u_warm',
  'u_gray',
  'u_sepia',
  'u_glow',
  'u_vig',
  'u_low',
  'u_sharp',
  'u_smooth',
  'u_split',
  'u_fade',
  'u_tint',
  'u_bulgeN',
  'u_bulge',
  'u_shiftN',
  'u_eyeN',
  'u_shift',
  'u_shiftR',
  'u_eye',
  'u_eyeK',
] as const;

/** Draws a frame with a look into a WebGL2 canvas. */
class LookRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private texture: WebGLTexture;
  private u = {} as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

  constructor(readonly canvas: OffscreenCanvas | HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      premultipliedAlpha: false,
    }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(s) ?? 'shader failed');
      return s;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? 'link failed');
    this.program = program;
    gl.useProgram(program);
    for (const n of UNIFORMS) this.u[n] = gl.getUniformLocation(program, n);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.u.u_tex, 0);
  }

  render(
    frame: VideoFrame,
    a: CallAppearance,
    warps: FaceWarps | null,
    bulges: number[] = [],
  ): VideoFrame {
    const { gl, u } = this;
    const w = frame.displayWidth;
    const h = frame.displayHeight;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);

    const p = lookParams(a);
    gl.uniform2f(u.u_res, w, h);
    gl.uniform1f(u.u_bright, p.brightness);
    gl.uniform1f(u.u_contrast, p.contrast);
    gl.uniform1f(u.u_sat, p.saturation);
    gl.uniform1f(u.u_warm, p.warmth);
    gl.uniform1f(u.u_gray, p.grayscale);
    gl.uniform1f(u.u_sepia, p.sepia);
    gl.uniform1f(u.u_glow, p.glow);
    gl.uniform1f(u.u_vig, p.vignette);
    gl.uniform1f(u.u_low, p.lowLight);
    gl.uniform1f(u.u_sharp, p.sharpness);
    gl.uniform1f(u.u_smooth, p.smoothing);
    gl.uniform1f(u.u_split, p.split);
    gl.uniform1f(u.u_fade, p.fade);
    gl.uniform1f(u.u_tint, p.tint);
    gl.uniform1i(u.u_bulgeN, bulges.length / 4);
    if (bulges.length) gl.uniform4fv(u.u_bulge, pad(bulges, 16));

    const shiftN = warps ? Math.min(MAX_SHIFTS, warps.radii.length) : 0;
    const eyeN = warps ? warps.eyes.length / 3 : 0;
    gl.uniform1i(u.u_shiftN, shiftN);
    gl.uniform1i(u.u_eyeN, eyeN);
    if (warps && shiftN) {
      gl.uniform4fv(u.u_shift, pad(warps.shifts, MAX_SHIFTS * 4));
      gl.uniform1fv(u.u_shiftR, pad(warps.radii, MAX_SHIFTS));
    }
    if (warps && eyeN) {
      gl.uniform3fv(u.u_eye, pad(warps.eyes, 6));
      gl.uniform1f(u.u_eyeK, warps.eyeScale);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return new VideoFrame(this.canvas, { timestamp: frame.timestamp });
  }

  dispose() {
    this.gl.deleteTexture(this.texture);
    this.gl.deleteProgram(this.program);
  }
}

const pad = (v: number[], n: number) => {
  const out = new Float32Array(n);
  out.set(v.slice(0, n));
  return out;
};

// ---------- face tracking ----------

type Landmarker = import('@mediapipe/tasks-vision').FaceLandmarker;

/**
 * Finds the face in frames (MediaPipe face landmarker, on the device): its 468 points and its pose
 * in space. Small movements are smoothed so nothing trembles; quick ones are followed at once.
 */
class FaceTracker {
  private landmarker: Landmarker | null = null;
  private points: Point3[] = [];
  private matrix: number[] = [];
  private lastSeen = 0;
  private lastTime = 0;
  private tick = 0;
  private closed = false;
  ready = false;
  failed = false;

  async load() {
    try {
      const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
      const v = vision();
      const files = await FilesetResolver.forVisionTasks(v.tasksVisionFileSet);
      // The CPU path finds faces reliably on every GPU and in every browser (the GPU path can
      // miss them on some drivers).
      const l = await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: v.faceModel, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFacialTransformationMatrixes: true,
      });
      if (this.closed) return l.close();
      this.landmarker = l;
      this.ready = true;
    } catch (e) {
      this.failed = true;
      console.warn('Face filters could not start on this device', e);
    }
  }

  /** Whether a face was found in the last moment. */
  get found() {
    return this.points.length > 0;
  }

  /** The face in this frame. Only every `every`th frame is looked at. */
  track(frame: VideoFrame, every: number): FacePose | null {
    if (!this.landmarker) return null;
    if (this.tick++ % every === 0) {
      try {
        // The model wants strictly rising times.
        this.lastTime = Math.max(this.lastTime + 1, performance.now());
        const res = this.landmarker.detectForVideo(frame, this.lastTime);
        const face = res.faceLandmarks[0];
        const pose = res.facialTransformationMatrixes[0]?.data;
        if (face && pose) {
          this.follow(face, pose);
          this.lastSeen = performance.now();
        }
      } catch {
        /* skip this frame */
      }
    }
    // No face for a moment (looked away, left the desk): nothing is drawn.
    if (performance.now() - this.lastSeen > 700) this.points = [];
    return this.points.length ? { points: this.points, matrix: this.matrix } : null;
  }

  private follow(face: Point3[], pose: number[]) {
    if (!this.points.length) {
      this.points = face.map((p) => ({ x: p.x, y: p.y, z: p.z }));
      this.matrix = [...pose];
      return;
    }
    // How far the nose and cheeks went, in face widths.
    const width = Math.hypot(face[454]!.x - face[234]!.x, face[454]!.y - face[234]!.y) || 1;
    const went =
      [1, 234, 454].reduce(
        (sum, i) =>
          sum + Math.hypot(face[i]!.x - this.points[i]!.x, face[i]!.y - this.points[i]!.y),
        0,
      ) /
      3 /
      width;
    const k = Math.min(1, 0.35 + went * 14);
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i]!;
      const q = face[i]!;
      p.x += (q.x - p.x) * k;
      p.y += (q.y - p.y) * k;
      p.z += (q.z - p.z) * k;
    }
    for (let i = 0; i < 16; i++) this.matrix[i]! += (pose[i]! - this.matrix[i]!) * k;
  }

  close() {
    this.closed = true;
    this.landmarker?.close();
    this.landmarker = null;
    this.ready = false;
  }
}

/** Points and pose as they are after a face shape changed the picture. */
function reshaped(pose: FacePose, bulges: number[], w: number, h: number): FacePose {
  if (!bulges.length) return pose;
  const points = pose.points.map((p) => {
    const q = bulged({ x: p.x * w, y: p.y * h }, bulges);
    return { x: q.x / w, y: q.y / h, z: p.z };
  });
  const span = (l: Point3[]) =>
    Math.hypot((l[454]!.x - l[234]!.x) * w, (l[454]!.y - l[234]!.y) * h);
  const k = span(pose.points) / (span(points) || 1);
  // Further away is smaller, at the same place in the picture.
  const matrix = Array.from(pose.matrix);
  for (const i of [12, 13, 14]) matrix[i]! *= k;
  return { points, matrix };
}

// ---------- the transformer ----------

function backgroundOptions(b: EffectsBackground) {
  return b.mode === 'blur'
    ? { imagePath: undefined, blurRadius: b.blurRadius, backgroundDisabled: false }
    : b.mode === 'image'
      ? { imagePath: b.imagePath, blurRadius: undefined, backgroundDisabled: false }
      : { imagePath: undefined, blurRadius: undefined, backgroundDisabled: true };
}

export class CameraEffectsTransformer implements VideoTrackTransformer<EffectsOptions> {
  transformer?: TransformStream;
  options: EffectsOptions;
  private input?: HTMLVideoElement;
  private look?: LookRenderer;
  private background?: BackgroundTransformer;
  private backgroundReady = false;
  private face?: FaceTracker;
  private filters?: FilterRenderer;
  private filtersLoading = false;
  private filtersFailed = false;
  private readonly governor = new QualityGovernor();
  private lowBattery = false;
  private busy = false;
  private disabled = false;

  constructor(options: EffectsOptions) {
    this.options = options;
  }

  async init({ outputCanvas, inputElement }: VideoTransformerInitOptions) {
    this.transformer = new TransformStream({
      transform: (frame, controller) => this.transform(frame, controller),
    });
    this.input = inputElement;
    this.disabled = false;
    this.busy = false;
    void watchBattery((low) => {
      this.lowBattery = low;
      this.setFloor();
    });
    try {
      this.look = new LookRenderer(outputCanvas);
    } catch {
      this.look = undefined;
    }
    await this.update(this.options);
  }

  async restart(opts: VideoTransformerInitOptions) {
    await this.destroy();
    await this.init(opts);
  }

  async update(next: EffectsOptions) {
    this.options = { ...this.options, ...next };
    const { background, appearance } = this.options;
    if (background.mode !== 'off') {
      if (!this.background && this.input) {
        const bg = new BackgroundTransformer({
          ...backgroundOptions(background),
          assetPaths: vision(),
        });
        this.background = bg;
        await bg.init({
          outputCanvas: makeCanvas(this.input.videoWidth || 640, this.input.videoHeight || 480),
          inputElement: this.input,
        });
        this.backgroundReady = true;
      } else if (this.background) {
        await this.background.update(backgroundOptions(background));
      }
    }
    this.setFloor();
    if (this.needsFace && !this.face) {
      this.face = new FaceTracker();
      void this.face.load();
    }
    if (wearsModels(this.options.worn)) {
      if (this.filters) this.filters.wear(this.options.worn);
      else void this.loadFilters();
    }
  }

  private get needsFace() {
    return usesFaceShaping(this.options.appearance) || wearsFilters(this.options.worn);
  }
  private setFloor() {
    this.governor.setFloor(this.options.saver || this.lowBattery ? 1 : 0);
  }

  /** The 3D part is only fetched when the first filter is put on. */
  private async loadFilters() {
    if (this.filtersLoading || this.filtersFailed) return;
    this.filtersLoading = true;
    try {
      const { FilterRenderer } = await import('./filters/renderer');
      if (this.disabled) return;
      const f = new FilterRenderer(makeCanvas(640, 480));
      f.wear(this.options.worn);
      this.filters = f;
    } catch (e) {
      this.filtersFailed = true;
      console.warn('Face filters could not start on this device', e);
    } finally {
      this.filtersLoading = false;
    }
  }

  async transform(frame: VideoFrame, controller: TransformStreamDefaultController<VideoFrame>) {
    if (this.disabled || frame.codedWidth === 0) {
      controller.enqueue(frame);
      return;
    }
    // Browsers without track processors (Safari, Firefox) don't wait for the last frame.
    if (this.busy) return frame.close();
    this.busy = true;
    const began = performance.now();
    let out: VideoFrame | null = frame;
    try {
      const { appearance, background, worn } = this.options;
      const { level } = this.governor;
      const w = frame.displayWidth;
      const h = frame.displayHeight;
      const pose = this.needsFace ? (this.face?.track(frame, level.every) ?? null) : null;
      const morph = faceMorph(worn);
      const bulges = pose && morph.length ? faceBulges(pose.points, w, h, morph) : [];

      if (this.look && (!isNeutralAppearance(appearance) || bulges.length)) {
        const warps =
          pose && usesFaceShaping(appearance)
            ? faceWarps(new Map(pose.points.entries()), w, h, appearance)
            : null;
        const next = this.look.render(frame, appearance, warps, bulges);
        frame.close();
        out = next;
      }
      if (background.mode !== 'off' && this.background && this.backgroundReady) {
        // The background step takes the frame and closes it. Its very first answer is the plain
        // camera picture, which would show the room: only the last one is used.
        let last: VideoFrame | null = null;
        await this.background.transform(out, {
          enqueue: (f: VideoFrame) => {
            last?.close();
            last = f;
          },
        } as unknown as TransformStreamDefaultController<VideoFrame>);
        out = last;
      }
      if (out && this.filters && !this.disabled && wearsModels(worn)) {
        const next = this.filters.render(
          out,
          pose && reshaped(pose, bulges, w, h),
          performance.now(),
          level.maxHeight,
        );
        out.close();
        out = next;
      }
    } catch (e) {
      console.warn('Camera effects skipped a frame', e);
    } finally {
      this.busy = false;
    }
    this.governor.frame(performance.now() - began, performance.now());
    if (out) controller.enqueue(out);
  }

  /** For the panels: are the filters and face shaping on, and is a face in view. */
  get faceStatus(): 'off' | 'loading' | 'unavailable' | 'searching' | 'found' {
    if (!this.needsFace || !this.face) return 'off';
    if (this.face.failed || this.filtersFailed) return 'unavailable';
    if (!this.face.ready || (wearsModels(this.options.worn) && !this.filters)) return 'loading';
    return this.face.found ? 'found' : 'searching';
  }
  /** How much the filters do right now (slow devices and low batteries do less). */
  get level(): FilterLevel {
    return this.governor.level;
  }

  async destroy() {
    this.disabled = true;
    this.face?.close();
    this.face = undefined;
    this.filters?.dispose();
    this.filters = undefined;
    const bg = this.background;
    this.background = undefined;
    this.backgroundReady = false;
    await bg?.destroy();
    this.look?.dispose();
    this.look = undefined;
  }
}

/** The LiveKit processor for my camera. */
export class CameraEffectsProcessor extends ProcessorWrapper<
  EffectsOptions,
  CameraEffectsTransformer
> {
  constructor(options: EffectsOptions) {
    super(new CameraEffectsTransformer(options), 'camera-effects');
  }
  get options() {
    return this.transformer.options;
  }
  get faceStatus() {
    return this.transformer.faceStatus;
  }
  get level() {
    return this.transformer.level;
  }
}

export const effectsSupported = () =>
  BackgroundTransformer.isSupported && ProcessorWrapper.isSupported;
