import * as THREE from 'three';
import {
  FILTER_ART,
  type FaceBulge,
  type FaceFilterId,
  type FilterSlot,
  type WornFilters,
} from '@sampledge/contracts';
import { faceBulges } from '../camera-look';
import face from './canonical-face.json';
import { ball, drawn, group, material, mesh } from './kit';
import { FACE_HOLES } from './paint';
import { FilterRenderer } from './renderer';

/**
 * Makes the still pictures of the filters: the buttons in the panel, worn by a mannequin, and the
 * phone app's own pictures. Only `apps/web/scripts/render-filter-art.mjs` uses this; it is not
 * part of the app.
 */
const half = FILTER_ART.size / 2;
const [CX, CY] = FILTER_ART.centre;
const at = (i: number): [number, number] => [
  face.uvs[i * 2]! * 512,
  (1 - face.uvs[i * 2 + 1]!) * 512,
];

function mannequin() {
  const skin = '#c98f6b';
  const map = drawn(512, 512, (g) => {
    g.fillStyle = skin;
    g.fillRect(0, 0, 512, 512);
    const ring = (ids: number[], c: string) => {
      g.beginPath();
      ids.forEach((i, k) => (k ? g.lineTo(...at(i)) : g.moveTo(...at(i))));
      g.closePath();
      g.fillStyle = c;
      g.fill();
      return g;
    };
    ring([61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91], '#a85a50');
    ring(FACE_HOLES[0]!, '#7a3733');
    for (const [k, e] of [
      [1, 159],
      [2, 386],
    ] as const) {
      ring(FACE_HOLES[k]!, '#ffffff');
      g.save();
      g.clip();
      const [x] = at(e);
      const y = (at(e)[1] + at(k === 1 ? 145 : 374)[1]) / 2;
      for (const [r, c] of [
        [13, '#4a2c1a'],
        [6, '#0c0705'],
      ] as const) {
        g.fillStyle = c;
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      }
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x - 4, y - 4, 2.5, 0, 7);
      g.fill();
      g.restore();
    }
    g.strokeStyle = '#3a241a';
    g.lineCap = 'round';
    g.lineWidth = 11;
    for (const b of [
      [70, 63, 105, 66, 107],
      [300, 293, 334, 296, 336],
    ]) {
      g.beginPath();
      b.forEach((i, k) => (k ? g.lineTo(...at(i)) : g.moveTo(...at(i))));
      g.stroke();
    }
  });
  const front = new THREE.BufferGeometry();
  front.setAttribute('position', new THREE.Float32BufferAttribute(face.positions, 3));
  front.setAttribute('uv', new THREE.Float32BufferAttribute(face.uvs, 2));
  front.setIndex(face.triangles);
  front.computeVertexNormals();
  const m = material(skin, { rough: 0.62 });
  const hair = material('#2a1c17', { rough: 0.6, sheen: 1 });
  return group(
    mesh(front, material('#fff', { rough: 0.62, map })),
    mesh(ball(1, 40), m, [0, 1.6, -4.7], [0, 0, 0], [7.5, 9.8, 8.4]),
    mesh(ball(1, 40), hair, [0, 4.6, -5.4], [0, 0, 0], [8.2, 8.9, 8.9]),
    mesh(new THREE.CylinderGeometry(4, 4.8, 14, 32), m, [0, -12, -4.6]),
    mesh(ball(1), m, [7.6, 0.6, -3.4], [0, 0, 0.1], [1, 2.1, 1.3]),
    mesh(ball(1), m, [-7.6, 0.6, -3.4], [0, 0, -0.1], [1, 2.1, 1.3]),
  );
}

export class FilterArt extends FilterRenderer {
  private readonly bust = mannequin();

  private front(cam: THREE.Camera) {
    this.head.matrix.identity();
    this.head.matrixWorldNeedsUpdate = true;
    this.around.position.set(0, 0, 0);
    this.around.visible = true;
    const pos = this.liveFace.attributes.position as THREE.BufferAttribute;
    pos.copyArray(face.positions);
    pos.needsUpdate = true;
    this.liveFace.computeVertexNormals();
    this.frames = 1;
    this.brightness = 1;
    this.setLight(1);
    this.gl.setClearColor(0, 0);
    this.gl.clear();
    this.gl.render(this.paintScene, cam);
    this.gl.clearDepth();
    this.gl.render(this.scene, cam);
  }

  /** For the phone: only the filter, on nothing, as FILTER_ART describes. */
  picture(id: FaceFilterId, slot: FilterSlot, size: number, cells = 1): HTMLCanvasElement {
    this.wear({ [slot]: id } as WornFilters);
    if (this.shade) this.shade.visible = false;
    const cam = new THREE.OrthographicCamera(CX - half, CX + half, CY + half, CY - half, -200, 200);
    const cell = Math.floor(size / cells);
    this.gl.setSize(cell, cell, false);
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = cell * cells;
    const g = sheet.getContext('2d')!;
    for (let i = 0; i < cells * cells; i++) {
      this.parts.get(slot)?.update?.(i / (cells * cells));
      this.front(cam);
      g.drawImage(this.canvas, (i % cells) * cell, Math.floor(i / cells) * cell);
    }
    return sheet;
  }

  /** For the panel: worn by a mannequin. */
  button(id: FaceFilterId, slot: FilterSlot, size: number, shape: FaceBulge[] = []) {
    this.wear(slot === 'morph' ? {} : ({ [slot]: id } as WornFilters));
    this.parts.get(slot)?.update?.(0.3);
    const big = slot === 'head' || slot === 'scene';
    const r = big ? 17.5 : 12;
    const y = big ? 5.5 : 0.8;
    const cam = new THREE.OrthographicCamera(-r, r, y + r, y - r, -200, 200);
    cam.rotation.set(-0.04, slot === 'morph' ? 0 : 0.2, 0);
    this.gl.setSize(size * 2, size * 2, false);
    const back = new THREE.Scene();
    back.environment = this.scene.environment;
    back.environmentIntensity = 0.75;
    const sun = new THREE.DirectionalLight('#fff3e6', 2);
    sun.position.set(6, 14, 18);
    back.add(sun, this.bust);
    const c = document.createElement('canvas');
    c.width = c.height = size * 2;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    this.gl.setClearColor(0, 0);
    this.gl.clear();
    this.gl.render(back, cam);
    g.drawImage(this.canvas, 0, 0);
    this.front(cam);
    g.drawImage(this.canvas, 0, 0);
    if (shape.length) this.bend(g, size * 2, r, y, shape);
    const out = document.createElement('canvas');
    out.width = out.height = size;
    const o = out.getContext('2d')!;
    o.imageSmoothingQuality = 'high';
    o.drawImage(c, 0, 0, size, size);
    return out;
  }

  /** The shader's face shapes, on a still picture. */
  private bend(g: CanvasRenderingContext2D, n: number, r: number, y: number, shape: FaceBulge[]) {
    const pts = Array.from({ length: 468 }, (_, i) => ({
      x: (face.positions[i * 3]! + r) / (2 * r),
      y: (y + r - face.positions[i * 3 + 1]!) / (2 * r),
    }));
    const b = faceBulges(pts, n, n, shape);
    const from = g.getImageData(0, 0, n, n);
    const to = g.createImageData(n, n);
    for (let py = 0; py < n; py++)
      for (let px = 0; px < n; px++) {
        let sx = px;
        let sy = py;
        for (let i = 0; i < b.length; i += 4) {
          const dx = sx - b[i]!;
          const dy = sy - b[i + 1]!;
          const t = Math.hypot(dx, dy) / b[i + 2]!;
          if (t >= 1) continue;
          const k = 1 - b[i + 3]! * (1 - t * t) ** 2;
          sx = b[i]! + dx * k;
          sy = b[i + 1]! + dy * k;
        }
        const s = (Math.round(sy) * n + Math.round(sx)) * 4;
        to.data.set(from.data.subarray(s, s + 4), (py * n + px) * 4);
      }
    g.putImageData(to, 0, 0);
  }
}
