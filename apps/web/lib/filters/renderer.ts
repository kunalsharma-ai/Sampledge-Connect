import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { FaceFilterId, FilterSlot, WornFilters } from '@sampledge/contracts';
import type { Point3 } from '../camera-look';
import face from './canonical-face.json';
import { GLASSES } from './glasses';
import { HAT_SHADE, HEADWEAR } from './head';
import { dispose } from './kit';
import { FACE_HOLES, FACE_PAINT, drawHatShade, paintTexture } from './paint';
import { SCENES } from './scenes';

/** The camera MediaPipe's face pose is made for. */
const FOV = 63;
const LOOP_MS = 4000;

export interface FacePose {
  /** All 468 points, 0..1 across the frame, z in frame widths. */
  points: Point3[];
  /** Canonical face (cm) to camera space, column by column. */
  matrix: ArrayLike<number>;
}

interface Part {
  id: FaceFilterId;
  /** Follows the head's place and turn. */
  onHead?: THREE.Object3D;
  /** Follows the head's place only. */
  around?: THREE.Object3D;
  /** Painted on the face mesh. */
  paint?: THREE.Mesh;
  update?: (t: number) => void;
}

/** Draws nothing but hides what is behind it: the wearer's own head. */
const hider = () => new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });

function faceGeometry(holes = false) {
  const inHole = (i: number) => {
    const t = face.triangles.slice(i, i + 3);
    return FACE_HOLES.some((ring) => t.every((k) => ring.includes(k)));
  };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(face.positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(face.uvs, 2));
  g.setIndex(holes ? face.triangles.filter((_, i) => !inHole(i - (i % 3))) : face.triangles);
  g.computeVertexNormals();
  return g;
}

/**
 * Draws the worn filters over camera frames with three.js: face paint on the live face mesh, then
 * 3D models placed by the face's pose, with the wearer's own head hiding what is behind it.
 */
export class FilterRenderer {
  protected readonly gl: THREE.WebGLRenderer;
  private readonly photo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly photoScene = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  protected readonly paintScene = new THREE.Scene();
  private readonly paintCamera = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
  protected readonly liveFace = faceGeometry(true);

  protected readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 1000);
  protected readonly head = new THREE.Group();
  protected readonly around = new THREE.Group();
  private readonly lights: { light: THREE.Light; base: number }[] = [];
  private readonly frameTexture = new THREE.Texture();

  protected readonly parts = new Map<FilterSlot, Part>();
  protected shade: THREE.Mesh | null = null;
  private environment: THREE.Texture;
  protected brightness = 1;
  private readonly meter = document.createElement('canvas');
  protected frames = 0;

  constructor(readonly canvas: OffscreenCanvas | HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.gl.autoClear = false;
    this.gl.toneMapping = THREE.NeutralToneMapping;
    this.gl.setPixelRatio(1);
    this.meter.width = this.meter.height = 8;

    // The camera picture goes through untouched: no tone mapping, no colour conversion.
    this.frameTexture.colorSpace = THREE.NoColorSpace;
    this.frameTexture.generateMipmaps = false;
    this.frameTexture.minFilter = THREE.LinearFilter;
    this.photo = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { map: { value: this.frameTexture } },
        vertexShader:
          'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader:
          'uniform sampler2D map; varying vec2 u; void main(){ gl_FragColor = vec4(texture2D(map, u).rgb, 1.); }',
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.photo.frustumCulled = false;
    this.photoScene.add(this.photo);

    const pmrem = new THREE.PMREMGenerator(this.gl);
    this.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    pmrem.dispose();
    this.scene.environment = this.environment;
    this.paintScene.environment = this.environment;
    const lamp = (s: THREE.Scene, l: THREE.Light, p?: [number, number, number]) => {
      if (p) l.position.set(...p);
      s.add(l);
      this.lights.push({ light: l, base: l.intensity });
    };
    lamp(this.scene, new THREE.DirectionalLight('#fff6ea', 1.7), [6, 22, 18]);
    lamp(this.scene, new THREE.DirectionalLight('#dbe6ff', 0.5), [-14, 4, 10]);
    lamp(this.paintScene, new THREE.DirectionalLight('#fff', 1.15), [0.3, 0.9, 1.6]);
    lamp(this.paintScene, new THREE.AmbientLight('#fff', 0.9));

    // The face and a rounded back of the head, a little smaller than a real one so hair fits.
    const own = hider();
    const f = new THREE.Mesh(faceGeometry(), own);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 30), own);
    skull.position.set(0, 2, -4.9);
    skull.scale.set(7.35, 9.9, 8.6);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.4, 12, 24), own);
    neck.position.set(0, -11, -5);
    for (const m of [f, skull, neck]) m.renderOrder = -1;
    this.head.add(f, skull, neck);
    this.head.matrixAutoUpdate = false;
    this.scene.add(this.head, this.around);
  }

  /** Puts filters on and takes off what is no longer worn. Building a model takes a moment. */
  wear(worn: WornFilters) {
    for (const slot of ['glasses', 'head', 'face', 'scene'] as const) {
      const id = worn[slot];
      const old = this.parts.get(slot);
      if (old?.id === id) continue;
      if (old) {
        for (const o of [old.onHead, old.around, old.paint])
          if (o) {
            o.removeFromParent();
            // The painted mesh shares the live face; only its material is its own.
            if (o === old.paint) {
              const m = old.paint.material as THREE.MeshStandardMaterial;
              m.map?.dispose();
              m.dispose();
            } else dispose(o);
          }
        this.parts.delete(slot);
      }
      if (!id) continue;
      const part = this.build(slot, id);
      if (!part) continue;
      if (part.onHead) this.head.add(part.onHead);
      if (part.around) this.around.add(part.around);
      if (part.paint) this.paintScene.add(part.paint);
      part.update?.(0);
      this.parts.set(slot, part);
    }
    const shaded = !!worn.head && HAT_SHADE.has(worn.head);
    if (shaded && !this.shade) {
      this.shade = this.painted(drawHatShade, 1, 0);
      this.shade.renderOrder = 2;
      this.paintScene.add(this.shade);
    }
    if (this.shade) this.shade.visible = shaded;
  }

  protected painted(draw: (g: CanvasRenderingContext2D) => void, rough: number, metal: number) {
    const m = new THREE.Mesh(
      this.liveFace,
      new THREE.MeshStandardMaterial({
        map: paintTexture(draw),
        transparent: true,
        roughness: rough,
        metalness: metal,
        envMapIntensity: metal ? 1.1 : 0.35,
      }),
    );
    m.frustumCulled = false;
    return m;
  }

  private build(slot: FilterSlot, id: FaceFilterId): Part | null {
    if (slot === 'scene') {
      const s = SCENES[id]?.();
      return s ? { id, around: s.root, update: s.update } : null;
    }
    if (slot === 'face') {
      const p = FACE_PAINT[id];
      if (!p) return null;
      return {
        id,
        paint: p.draw ? this.painted(p.draw, p.rough ?? 0.75, p.metal ?? 0) : undefined,
        onHead: p.parts?.(),
      };
    }
    const g = (slot === 'glasses' ? GLASSES : HEADWEAR)[id]?.();
    return g ? { id, onHead: g, update: g.userData.update as Part['update'] } : null;
  }

  /** Dark rooms darken the models too, so they don't look pasted on. */
  private measure(frame: VideoFrame) {
    if (this.frames++ % 24) return;
    const g = this.meter.getContext('2d', { willReadFrequently: true });
    if (!g) return;
    g.drawImage(frame, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11;
    const seen = sum / 64 / 255;
    this.setLight(THREE.MathUtils.clamp(0.42 + seen * 1.25, 0.45, 1.15));
  }
  protected setLight(k: number) {
    this.brightness += (k - this.brightness) * (this.frames <= 1 ? 1 : 0.35);
    for (const l of this.lights) l.light.intensity = l.base * this.brightness;
    this.scene.environmentIntensity = this.paintScene.environmentIntensity = this.brightness * 0.75;
  }

  /**
   * One finished frame. Without a face in view the picture passes with nothing on it.
   * On slow devices `maxHeight` makes the result smaller.
   */
  render(frame: VideoFrame, pose: FacePose | null, now: number, maxHeight = 0): VideoFrame {
    const short = Math.min(frame.displayWidth, frame.displayHeight);
    const k = maxHeight && short > maxHeight ? maxHeight / short : 1;
    const w = Math.round((frame.displayWidth * k) / 2) * 2;
    const h = Math.round((frame.displayHeight * k) / 2) * 2;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.gl.setSize(w, h, false);
      // The texture's storage has a fixed size: a turned phone needs a new one.
      this.frameTexture.dispose();
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.paintCamera.right = w;
      this.paintCamera.bottom = -h;
      this.paintCamera.updateProjectionMatrix();
    }
    this.measure(frame);
    this.frameTexture.image = frame;
    this.frameTexture.needsUpdate = true;
    this.gl.clear();
    this.gl.render(this.photoScene, this.flat);
    if (pose) this.draw(pose, w, h, now);
    return new VideoFrame(this.canvas, { timestamp: frame.timestamp });
  }

  private draw(pose: FacePose, w: number, h: number, now: number) {
    const t = (now % LOOP_MS) / LOOP_MS;
    for (const p of this.parts.values()) p.update?.(t);
    if (this.parts.get('face')?.paint || this.shade?.visible) {
      const pos = this.liveFace.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const p = pose.points[i]!;
        pos.setXYZ(i, p.x * w, -p.y * h, -p.z * w);
      }
      pos.needsUpdate = true;
      this.liveFace.computeVertexNormals();
      this.gl.clearDepth();
      this.gl.render(this.paintScene, this.paintCamera);
    }
    this.head.matrix.fromArray(pose.matrix);
    this.head.matrixWorldNeedsUpdate = true;
    this.around.position.setFromMatrixPosition(this.head.matrix);
    this.gl.clearDepth();
    this.gl.render(this.scene, this.camera);
  }

  dispose() {
    this.wear({});
    dispose(this.head);
    dispose(this.paintScene);
    this.photo.geometry.dispose();
    this.photo.material.dispose();
    this.frameTexture.dispose();
    this.environment.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
