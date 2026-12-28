import * as THREE from 'three';
import { assetUrl } from './pack';

/** How a piece is drawn (catalog.json, written by scripts/avatar3d). */
export interface PieceLook {
  /** Texture as made. */
  map?: string;
  /** Grey texture that takes a colour; `avg` is its average brightness (linear). */
  dye?: string;
  avg?: number;
  normal?: string;
  rough?: number;
  metal?: number;
  /** 'mask': cut out by the texture's alpha (hair, lace). */
  alpha?: 'mask';
  double?: boolean;
  fine?: boolean;
  kind?: 'cloth' | 'hair' | 'fur' | 'leather' | 'metal' | 'glass' | 'plain';
  /** Pictures repeat along the cloth (`uv1`, decimetres). */
  tiled?: boolean;
  /** The grey picture's alpha says where the colour goes: shirts under suits keep theirs. */
  keep?: boolean;
}
/** Decimetres of cloth that one fabric picture and one print picture cover. */
const FABRIC_DM = 4;
const PRINT_DM = 2;

export class Textures {
  private cache = new Map<string, Promise<THREE.Texture>>();
  private loader = new THREE.TextureLoader();
  constructor(
    readonly base: string,
    readonly anisotropy: number,
  ) {}
  get(name: string, srgb = true) {
    const key = `${name}:${srgb}`;
    let t = this.cache.get(key);
    if (!t) {
      t = this.loader.loadAsync(assetUrl(`${this.base}/${name}.webp`)).then((x) => {
        x.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        x.anisotropy = this.anisotropy;
        x.wrapS = x.wrapT = THREE.RepeatWrapping;
        if (name.startsWith('fab-')) x.repeat.setScalar(1 / FABRIC_DM);
        return x;
      });
      t.catch(() => this.cache.delete(key));
      this.cache.set(key, t);
    }
    return t;
  }
  dispose() {
    for (const t of this.cache.values()) t.then((x) => x.dispose()).catch(() => {});
    this.cache.clear();
  }
}

/** Colour that makes a grey texture of brightness `avg` come out as `hex`. */
export function dyeColor(hex: string, avg = 0.5) {
  const c = new THREE.Color(hex);
  const k = 1 / Math.max(avg, 0.05);
  // Leave some headroom so folds and highlights stay visible on pale cloth.
  return c.multiplyScalar(Math.min(k, 3));
}

/** Adds steps to a standard material's shader. `key` keeps differently patched ones apart. */
function patch(
  m: THREE.Material,
  key: string,
  uniforms: Record<string, { value: unknown }>,
  steps: { vertex?: [string, string][]; fragment: [string, string][] },
) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    for (const [at, code] of steps.vertex ?? [])
      s.vertexShader = s.vertexShader.replace(`#include <${at}>`, code);
    for (const [at, code] of steps.fragment)
      s.fragmentShader = s.fragmentShader.replace(`#include <${at}>`, code);
  };
  m.customProgramCacheKey = () => key;
}

/**
 * Clothes in layers: each is drawn as if this many metres nearer to the viewer, without moving,
 * so what lies under it never shows through where the two touch.
 */
export function layer(m: THREE.Material, metres: number) {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.nearer = { value: metres };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float nearer;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 q = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + nearer, -0.02), 1.0);
          gl_Position.z = q.z / q.w * gl_Position.w;
        }`,
      );
  };
  m.customProgramCacheKey = () => `${key}:layer`;
  return m;
}

/** What is painted on the skin (masks made by scripts/avatar3d/faces.py). */
export interface SkinPaint {
  lips: string | null;
  blush: number;
  shadow: string | null;
  liner: number;
  freckles: number;
  /** Shadow of beard, scalp and moustache hair, 0 to 1, in the colour of the hair. */
  stubble: [beard: number, scalp: number, lip: number];
  hair: string;
  bindi: string | null;
}

/**
 * Skin lets light travel: the edge of a shadow goes warm and ears and nostrils glow a little.
 * A small wrapped, red-weighted term added to the standard material does this cheaply on phones.
 */
export function skinMaterial(
  map: THREE.Texture,
  masks: THREE.Texture[],
  tint: THREE.Color,
  tone: string,
  paint: SkinPaint,
) {
  const m = new THREE.MeshPhysicalMaterial({
    map,
    color: tint,
    roughness: 0.52,
    metalness: 0,
    sheen: 0.25,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color('#ffb59a'),
    specularIntensity: 0.55,
  });
  const c = (x: string | null) => ({ value: new THREE.Color(x ?? '#000000') });
  patch(
    m,
    'skin3d',
    {
      paintA: { value: masks[0] },
      paintB: { value: masks[1] },
      paintC: { value: masks[2] },
      toneC: c(tone),
      lipsC: c(paint.lips),
      shadowC: c(paint.shadow),
      hairC: c(paint.hair),
      bindiC: c(paint.bindi),
      makeUp: {
        value: new THREE.Vector4(
          paint.lips ? 0.85 : 0,
          paint.blush,
          paint.shadow ? 0.6 : 0,
          paint.liner,
        ),
      },
      growth: { value: new THREE.Vector4(...paint.stubble, paint.freckles) },
      bindiOn: { value: paint.bindi ? 1 : 0 },
    },
    {
      fragment: [
        [
          'common',
          `#include <common>
          uniform sampler2D paintA, paintB, paintC;
          uniform vec3 toneC, lipsC, shadowC, hairC, bindiC;
          uniform vec4 makeUp, growth;
          uniform float bindiOn;`,
        ],
        [
          'map_fragment',
          `#include <map_fragment>
          {
            vec3 a = texture2D(paintA, vMapUv).rgb, b = texture2D(paintB, vMapUv).rgb, c = texture2D(paintC, vMapUv).rgb;
            const vec3 lw = vec3(0.3, 0.6, 0.1);
            float shade = clamp(dot(diffuseColor.rgb, lw) / max(dot(toneC, lw), 0.01), 0.35, 1.5);
            vec3 k = diffuseColor.rgb;
            k *= mix(vec3(1.0), vec3(0.62, 0.44, 0.33), b.r * growth.w);
            k = mix(k, k * vec3(1.18, 0.62, 0.6), a.g * makeUp.y);
            k = mix(k, shadowC * shade, a.b * makeUp.z);
            k = mix(k, lipsC * mix(shade, 1.0, 0.3) * 1.12, a.r * makeUp.x);
            k *= 1.0 - 0.9 * c.r * makeUp.w;
            float grown = max(max(b.g * growth.x, b.b * growth.y), c.g * growth.z);
            k = mix(k, mix(hairC, k, 0.25), grown * 0.72);
            k = mix(k, bindiC, c.b * bindiOn);
            diffuseColor.rgb = k;
          }`,
        ],
        [
          'lights_fragment_end',
          `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          {
            vec3 L = directionalLights[0].direction;
            float d = dot(normal, L);
            float wrap = clamp((d + 0.45) / 1.45, 0.0, 1.0) - clamp(d, 0.0, 1.0);
            reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color
              * wrap * vec3(0.3, 0.12, 0.08) * RECIPROCAL_PI;
          }
          #endif`,
        ],
      ],
    },
  );
  return m;
}

/** Soft strands at any distance, from the picture's alpha and the screen's own multisampling. */
const STRANDS = `diffuseColor.a = clamp((diffuseColor.a - 0.45) / max(fwidth(diffuseColor.a), 0.0001) + 0.5, 0.0, 1.0);
        #include <alphatest_fragment>`;

export function pieceMaterial(
  look: PieceLook,
  t: { map: THREE.Texture | null; normal: THREE.Texture | null; print?: THREE.Texture | null },
  color: string | null,
  second: string | null = null,
) {
  const hair = look.kind === 'hair';
  const dyed = !!color && !!look.dye;
  const m = new THREE.MeshPhysicalMaterial({
    map: t.map,
    normalMap: t.normal,
    color: color ? (dyed ? dyeColor(color, look.avg) : new THREE.Color(color)) : '#ffffff',
    roughness: look.rough ?? (hair ? 0.58 : 0.85),
    metalness: look.metal ?? 0,
    side: look.double || hair ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (look.kind === 'cloth') {
    m.sheen = 0.35;
    m.sheenRoughness = 0.6;
    m.sheenColor = m.color.clone().lerp(new THREE.Color('#ffffff'), 0.4);
  }
  if (look.kind === 'fur') {
    m.roughness = 0.72;
    m.specularIntensity = 0.35;
    m.alphaTest = 0.02;
    m.alphaToCoverage = true;
    patch(m, 'fur3d', {}, {
      vertex: [
        ['common', '#include <common>\nattribute vec2 fur;\nvarying vec2 vFur;'],
        ['begin_vertex', '#include <begin_vertex>\nvFur = fur;'],
      ],
      fragment: [
        ['common', '#include <common>\nvarying vec2 vFur;'],
        [
          'map_fragment',
          `vec2 strand = texture2D(map, vMapUv).rg;
          diffuseColor.rgb = diffuse * strand.g * mix(0.42, 1.12, vFur.x);
          float reach = strand.r - vFur.x * 0.92 - (1.0 - vFur.y) * 0.75;
          diffuseColor.a = clamp(reach / max(fwidth(strand.r), 0.02) + 0.5, 0.0, 1.0);`,
        ],
      ],
    }); // prettier-ignore
    return m;
  }
  if (hair) {
    m.anisotropy = 0.6;
    m.specularIntensity = 0.6;
  }
  if (look.kind === 'glass') {
    m.transparent = true;
    m.opacity =
      new THREE.Color(color ?? '#ffffff').getHSL({ h: 0, s: 0, l: 0 }).l < 0.45 ? 0.82 : 0.2;
    m.depthWrite = false;
    m.roughness = 0.05;
    m.clearcoat = 1;
  }
  if (look.fine) {
    // Brows and lashes: a few pixels wide, so they blend instead of being cut out.
    m.transparent = true;
    m.depthWrite = false;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.roughness = 0.9;
    m.specularIntensity = 0.2;
    return m;
  }
  const cut = look.alpha === 'mask';
  if (cut) {
    m.alphaTest = 0.02;
    m.alphaToCoverage = true;
  }
  const print = dyed ? (t.print ?? null) : null;
  const keep = dyed && !!look.keep;
  if (!cut && !print && !keep) return m;
  patch(
    m,
    `piece3d${cut ? 'c' : ''}${print ? 'p' : ''}${keep ? 'k' : ''}`,
    { printMap: { value: print }, secondC: { value: dyeColor(second ?? '#ffffff', look.avg) } },
    {
      vertex: print
        ? [
            ['common', '#include <common>\nattribute vec2 uv1;\nvarying vec2 vPrint;'],
            ['begin_vertex', `#include <begin_vertex>\nvPrint = uv1 / ${PRINT_DM}.0;`],
          ]
        : [],
      fragment: [
        [
          'common',
          `#include <common>
          uniform sampler2D printMap;
          uniform vec3 secondC;
          ${print ? 'varying vec2 vPrint;' : ''}`,
        ],
        [
          'map_fragment',
          `vec4 cloth = texture2D(map, vMapUv);
          vec3 dye = diffuse;
          ${print ? 'dye = mix(dye, secondC, texture2D(printMap, vPrint).g);' : ''}
          ${
            keep
              ? 'diffuseColor.rgb = mix(cloth.rgb, cloth.rgb * dye, cloth.a);'
              : 'diffuseColor.rgb = cloth.rgb * dye; diffuseColor.a *= cloth.a;'
          }`,
        ],
        ['alphatest_fragment', cut ? STRANDS : '#include <alphatest_fragment>'],
      ],
    },
  );
  return m;
}
